import { describe, expect, it } from "vitest";
import type { HevyWorkout } from "@/lib/hevy/types";
import { addDays, addWeeks, localDay, monthOf, weekOf, yearOf } from "./calendar";
import {
  buildBouts,
  buildRounds,
  currentStreak,
  decideRound,
  summonGhost,
} from "./fight";
import {
  buildMatchProfile,
  findNemesis,
  mismatch,
  type MatchProfile,
} from "./matching";
import { RATING_WEEKS } from "./ratings";
import { sampleWorkouts } from "./sample";
import { scoreWeek, scoreWeeks, toSessions, type WeekCard } from "./score";
import { HEATS, talkBeforeFight, talkTrash } from "./trash-talk";

const TODAY = "2026-12-29";
const THIS_WEEK = "2026-12-28";

function workout(
  day: string,
  weight = 100,
  sets = 3,
  title = "Squat (Barbell)",
): HevyWorkout {
  return {
    id: `${day}-${title}`,
    title: "Workout",
    start_time: `${day}T12:00:00Z`,
    updated_at: `${day}T13:00:00Z`,
    exercises: [
      {
        title,
        exercise_template_id: title,
        sets: Array.from({ length: sets }, () => ({
          type: "normal" as const,
          weight_kg: weight,
          reps: 5,
        })),
      },
    ],
  };
}

/** Three identical workouts a week for `weeks` weeks before `week`. */
function steady(week: string, weeks: number, weight = 100): HevyWorkout[] {
  return Array.from({ length: weeks }, (_, index) =>
    addWeeks(week, -(index + 1)),
  ).flatMap((start) => [0, 2, 4].map((day) => workout(addDays(start, day), weight)));
}

function card(week: string, score: number, change: Partial<WeekCard> = {}): WeekCard {
  return {
    week,
    status: "scored",
    score,
    strength: 1,
    work: 1,
    showUp: 1,
    sessions: 3,
    usualSessions: 3,
    sets: 30,
    usualSets: 30,
    topLift: { title: "Squat (Barbell)", changePct: 1 },
    trainedLegs: true,
    ...change,
  };
}

describe("calendar", () => {
  it("starts weeks on Monday and gives a week to the month of its Thursday", () => {
    expect(weekOf("2026-12-28")).toBe("2026-12-28");
    expect(weekOf("2027-01-03")).toBe("2026-12-28");
    expect(monthOf("2026-12-28")).toBe("2026-12");
    expect(yearOf("2026-12-28")).toBe("2026");
  });

  it("uses the lifter's own time zone", () => {
    const lateSunday = new Date("2026-12-28T04:00:00Z");
    expect(localDay(lateSunday, "America/Los_Angeles")).toBe("2026-12-27");
    expect(localDay(lateSunday, "UTC")).toBe("2026-12-28");
  });
});

describe("scoreWeek", () => {
  const week = "2026-12-14";

  it("gives 100 for exactly a normal week, whatever the weight on the bar", () => {
    for (const weight of [40, 200]) {
      const log = [...steady(week, 8, weight), ...steady(addWeeks(week, 1), 1, weight)];
      expect(scoreWeek(toSessions(log, "UTC"), week, TODAY).score).toBe(100);
    }
  });

  it("rewards strength over your own normal", () => {
    const log = [...steady(week, 8, 100), ...steady(addWeeks(week, 1), 1, 105)];
    const result = scoreWeek(toSessions(log, "UTC"), week, TODAY);
    expect(result.score).toBe(110);
    expect(result.topLift).toEqual({ title: "Squat (Barbell)", changePct: 5 });
  });

  it("stops paying for work far beyond normal", () => {
    const extra = Array.from({ length: 7 }, (_, day) =>
      workout(addDays(week, day), 100, 20),
    );
    const result = scoreWeek(
      toSessions([...steady(week, 8), ...extra], "UTC"),
      week,
      TODAY,
    );
    expect(result.work).toBe(1.2);
    expect(result.showUp).toBe(1.15);
  });

  it("marks a skipped week, but not after a long break", () => {
    expect(scoreWeek(toSessions(steady(week, 8), "UTC"), week, TODAY)).toMatchObject({
      status: "no_show",
      score: 0,
    });
    const oldLog = toSessions(steady(addWeeks(week, -10), 8), "UTC");
    expect(scoreWeek(oldLog, week, TODAY).status).toBe("calibrating");
  });

  it("waits for a baseline and never shames an unfinished week", () => {
    expect(scoreWeek(toSessions(steady(week, 2), "UTC"), week, TODAY).status).toBe(
      "calibrating",
    );
    const log = toSessions(steady(THIS_WEEK, 8), "UTC");
    expect(scoreWeek(log, THIS_WEEK, TODAY).status).toBe("waiting");
  });

  it("ignores warm-ups, long sets and assisted weight for strength", () => {
    const messy = workout("2026-12-15");
    messy.exercises![0].sets = [
      { type: "warmup", weight_kg: 300, reps: 5 },
      { type: "normal", weight_kg: 100, reps: 5 },
      { type: "normal", weight_kg: 90, reps: 30 },
    ];
    const assisted = workout("2026-12-16", 40, 3, "Pull Up (Assisted)");
    const sessions = toSessions([messy, assisted], "UTC");
    expect(sessions[0].sets).toBe(2);
    expect(sessions[0].lifts[0].best).toBeCloseTo(116.67, 1);
    expect(sessions[1].lifts).toEqual([]);
  });

  it("scores the same from a recent slice as from the whole history", () => {
    const full = toSessions(
      sampleWorkouts("you", new Date(`${TODAY}T12:00:00Z`)),
      "UTC",
    );
    const from = addWeeks(THIS_WEEK, -1);
    const slice = full.filter(
      (session) => session.week >= addWeeks(from, -RATING_WEEKS),
    );
    expect(scoreWeeks(slice, from, TODAY, full[0].week)).toEqual(
      scoreWeeks(full, from, TODAY),
    );
  });
});

describe("fights", () => {
  const weeks = ["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21"];

  it("calls close scores a draw and voids unscored weeks", () => {
    expect(decideRound(card("w", 100), card("w", 100.9))).toBe("draw");
    expect(decideRound(card("w", 100), card("w", 101))).toBe("rival");
    expect(decideRound(card("w", 100), card("w", 0, { status: "calibrating" }))).toBe(
      "void",
    );
  });

  it("decides a month on weeks won, then on average", () => {
    const you = weeks.map((week, index) => card(week, [110, 110, 90, 90][index]));
    const rival = weeks.map((week) => card(week, 98));
    const [month] = buildBouts(
      buildRounds(you, rival, THIS_WEEK),
      "month",
      "2027-01-04",
    );
    expect(month).toMatchObject({
      youWins: 2,
      rivalWins: 2,
      winner: "you",
      isFinal: true,
    });
  });

  it("leaves out the current week and weeks before the match", () => {
    const all = [...weeks, THIS_WEEK].map((week) => card(week, 100));
    const rounds = buildRounds(all, all, THIS_WEEK, "2026-12-14");
    expect(rounds.map((round) => round.week)).toEqual(["2026-12-14", "2026-12-21"]);
  });

  it("raises the ghost from the oldest usable history", () => {
    const long = Array.from({ length: 20 }, (_, index) =>
      card(addWeeks(THIS_WEEK, index - 19), index),
    );
    const ghost = summonGhost(long, THIS_WEEK)!;
    expect(ghost.lagWeeks).toBe(12);
    expect(ghost.cards.find((entry) => entry.week === THIS_WEEK)?.score).toBe(7);
    expect(summonGhost(long.slice(-3), THIS_WEEK)).toBeNull();
  });

  it("counts a streak from the latest round", () => {
    const you = weeks.map((week, index) => card(week, index === 0 ? 50 : 120));
    const rounds = buildRounds(
      you,
      weeks.map((week) => card(week, 100)),
      THIS_WEEK,
    );
    expect(currentStreak(rounds)).toEqual({ side: "you", weeks: 3 });
  });
});

describe("matching", () => {
  const profile = (
    bench: number,
    squat: number,
    extra: Partial<MatchProfile> = {},
  ) => ({
    lifts: { bench, squat },
    sessionsPerWeek: 3,
    weightClass: null,
    ...extra,
  });

  it("picks the closest lifter and refuses a mugging", () => {
    const close = { id: "close", profile: profile(85, 125) };
    const far = { id: "far", profile: profile(100, 150) };
    expect(findNemesis(profile(80, 120), [far, close])?.id).toBe("close");
    expect(findNemesis(profile(40, 50), [far])).toBeNull();
  });

  it("is symmetric, uses weight class, and needs two shared lifts", () => {
    const left = profile(80, 120, { weightClass: "60-75" });
    const right = profile(90, 120, { weightClass: "90-105" });
    expect(mismatch(left, right)).toBeCloseTo(mismatch(right, left)!);
    expect(mismatch(left, right)!).toBeGreaterThan(
      mismatch(left, { ...right, weightClass: "60-75" })!,
    );
    expect(mismatch(left, { ...right, lifts: { bench: 90 } })).toBeNull();
  });

  it("only keeps lifts done more than once", () => {
    const sessions = toSessions(
      [...steady(THIS_WEEK, 4), workout("2026-12-22", 60, 3, "Bench Press (Barbell)")],
      "UTC",
    );
    expect(Object.keys(buildMatchProfile(sessions, TODAY, null).lifts)).toEqual([
      "Squat (Barbell)",
    ]);
  });
});

describe("sample fight and trash talk", () => {
  const corners = (now: Date) => {
    const today = localDay(now, "UTC");
    const cards = (who: "you" | "rival") =>
      scoreWeeks(
        toSessions(sampleWorkouts(who, now), "UTC"),
        addWeeks(weekOf(today), -74),
        today,
      );
    return { you: cards("you"), rival: cards("rival"), week: weekOf(today) };
  };

  it("has a real contest on any judging day", () => {
    for (let day = 0; day < 40; day += 3) {
      const now = new Date(Date.parse("2026-12-29T12:00:00Z") + day * 86_400_000);
      const { you, rival, week } = corners(now);
      const rounds = buildRounds(you, rival, week);
      const wins = (side: string) =>
        rounds.filter((round) => round.winner === side).length;
      expect(wins("you")).toBeGreaterThan(12);
      expect(wins("rival")).toBeGreaterThan(12);
    }
  });

  it("always has something finished to say, at every heat and period", () => {
    const { you, rival, week } = corners(new Date("2026-12-29T12:00:00Z"));
    const ghost = summonGhost(you, week)!;
    for (const [other, isGhost] of [
      [rival, false],
      [ghost.cards, true],
    ] as const) {
      const rounds = buildRounds(you, other, week);
      for (const period of ["week", "month", "year"] as const) {
        for (const bout of buildBouts(rounds, period, week)) {
          for (const heat of HEATS) {
            const talk = talkTrash(bout, { you: "A", rival: "B" }, { heat, isGhost });
            const text = [talk.headline, ...talk.lines].join(" ");
            expect(talk.lines.length).toBeGreaterThan(0);
            expect(text).not.toMatch(/undefined|NaN|null|\b0 workouts, no legs/);
            expect(talk).toEqual(
              talkTrash(bout, { you: "A", rival: "B" }, { heat, isGhost }),
            );
          }
        }
      }
    }
  });

  it("only mentions a missed leg day when it happened", () => {
    const week = "2026-12-14";
    const talkFor = (trainedLegs: boolean) => {
      const rounds = buildRounds(
        [card(week, 120)],
        [card(week, 90, { trainedLegs })],
        THIS_WEEK,
      );
      return talkTrash(
        buildBouts(rounds, "week", THIS_WEEK)[0],
        { you: "A", rival: "B" },
        { heat: "spicy", isGhost: false },
      ).lines.join(" ");
    };
    expect(talkFor(false)).toContain("no legs");
    expect(talkFor(true)).not.toContain("legs");
  });
});

describe("before the first fight", () => {
  it("has something true to say to a new lifter at every heat", () => {
    const card = { sessions: 1, sets: 14 } as WeekCard;
    for (const heat of HEATS) {
      expect(talkBeforeFight(card, heat).join(" ")).toContain("1 workout");
      expect(talkBeforeFight(card, heat).join(" ")).toContain("14 sets");
      expect(talkBeforeFight(null, heat).join(" ")).toContain("Nothing logged");
    }
  });
});
