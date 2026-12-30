import { describe, expect, it } from "vitest";
import type { HevyWorkout } from "@/lib/hevy/types";
import { addDays, addWeeks } from "./calendar";
import { rateWeek } from "./ratings";
import { defaultRules, sampleSeasons, sampleWorkouts } from "./sample";
import { scoreWeeks, toSessions, type Tally, type WeekCard } from "./score";
import {
  describeRules,
  isSeasonOpen,
  judgeWeek,
  parseRules,
  RULE_NUMBERS,
  scoreSeason,
  seasonEnd,
  usualVolume,
  type Season,
  type SeasonRules,
} from "./season";
import { talkSeason } from "./season-talk";
import { HEATS } from "./trash-talk";

const WEEK = "2026-12-07";
const RULES = defaultRules(WEEK);
const FULL_WEEK = { from: WEEK, to: addDays(WEEK, 6), isPartial: false };

/** A trained week that scores zero under the default rules. */
function card(week: string, change: Partial<Tally> = {}): WeekCard {
  return {
    week,
    status: "scored",
    score: 100,
    strength: 1,
    work: 1,
    showUp: 1,
    sessions: 3,
    usualSessions: 3,
    sets: 30,
    usualSets: 30,
    topLift: null,
    trainedLegs: true,
    tally: {
      days: [0, 2, 4].map((day) => addDays(week, day)),
      volumeKg: 10_000,
      sets: 30,
      areas: { legs: 10, push: 10, pull: 10, core: 0 },
      unknownSets: 0,
      ratedSets: 0,
      hardSets: 0,
      ...change,
    },
  };
}

const history = (week = WEEK) =>
  Array.from({ length: 8 }, (_, index) => card(addWeeks(week, index - 8)));

const EMPTY: Partial<Tally> = {
  days: [],
  volumeKg: 0,
  sets: 0,
  areas: { legs: 0, push: 0, pull: 0, core: 0 },
};

function points(
  change: Partial<Tally>,
  rules: Partial<SeasonRules> = {},
  span = FULL_WEEK,
  before = history(),
) {
  const items = judgeWeek(
    { ...RULES, ...rules },
    WEEK,
    [...before, card(WEEK, change)],
    span,
  );
  const of = (id: string) => items.find((item) => item.id === id);
  return { items, of, total: items.reduce((sum, item) => sum + item.points, 0) };
}

const days = (count: number) =>
  Array.from({ length: count }, (_, index) => addDays(WEEK, index));

describe("weekly points", () => {
  it("gives nothing for a week that meets every rule exactly", () => {
    expect(points({}).total).toBe(0);
  });

  it("takes one per missed workout and pays for extras up to the cap", () => {
    expect(points({ days: days(2) }).of("workouts")?.points).toBe(-1);
    expect(points({ days: days(1) }).of("workouts")?.points).toBe(-2);
    expect(points({ days: days(4) }).of("workouts")?.points).toBe(1);
    expect(points({ days: days(5) }).of("workouts")?.points).toBe(2);
    expect(points({ days: days(7) }).of("workouts")?.points).toBe(2);
  });

  it.each([
    [116, 2],
    [115, 1],
    [106, 1],
    [105, 0],
    [95, 0],
    [94, -1],
    [85, -1],
    [84, -2],
  ])("scores volume at %i%% of normal as %i", (percent, expected) => {
    expect(points({ volumeKg: percent * 100 }).of("volume")?.points).toBe(expected);
  });

  it("does not judge volume without three trained weeks behind it", () => {
    const result = points({ volumeKg: 1 }, {}, FULL_WEEK, history().slice(-2));
    expect(result.of("volume")).toMatchObject({ points: 0 });
    expect(result.of("volume")?.reason).toContain("too little history");
  });

  it("does not let a week off lower the normal", () => {
    const cards = history();
    cards[6] = card(cards[6].week, EMPTY);
    expect(usualVolume(cards, WEEK)).toBe(10_000);
  });

  it("takes five for no leg work and two for each other skipped area", () => {
    const areas = { legs: 10, push: 10, pull: 10, core: 0 };
    expect(points({ areas: { ...areas, legs: 0 } }).total).toBe(-5);
    expect(points({ areas: { ...areas, pull: 0 } }).total).toBe(-2);
    expect(points({ areas: { ...areas, push: 0, pull: 0 } }).total).toBe(-4);
  });

  it("only charges areas that are part of the goal", () => {
    const upperOnly = { legs: 0, push: 10, pull: 10, core: 0 };
    const legsOnly = { legs: 30, push: 0, pull: 0, core: 0 };
    expect(points({ areas: upperOnly }, { goal: "upper" }).total).toBe(0);
    expect(points({ areas: legsOnly }, { goal: "lower" }).total).toBe(0);
    expect(points({ areas: legsOnly }, { goal: "upper" }).total).toBe(-3);
  });

  it("counts core only when the pair asked for it", () => {
    expect(points({}, { countCore: true }).of("core")?.points).toBe(-2);
    expect(points({}).of("core")).toBeUndefined();
  });

  it("never charges a skipped area when an unknown exercise could explain it", () => {
    const result = points({
      areas: { legs: 0, push: 20, pull: 0, core: 0 },
      unknownSets: 4,
    });
    expect(result.total).toBe(0);
    expect(result.of("legs")?.reason).toContain("4 sets of unknown exercises");
  });

  it("charges effort only when the logged sets prove it was low", () => {
    // 20 of 30 sets are known to be easy.
    expect(points({ ratedSets: 20, hardSets: 0 }).of("effort")?.points).toBe(-2);
    // 15 easy sets leave exactly half that could have been hard.
    expect(points({ ratedSets: 15, hardSets: 0 }).of("effort")?.points).toBe(0);
    expect(points({ ratedSets: 30, hardSets: 15 }).of("effort")?.points).toBe(0);
    expect(points({ ratedSets: 30, hardSets: 14 }).of("effort")?.points).toBe(-2);
    expect(points({ ratedSets: 0 }).of("effort")).toMatchObject({
      points: 0,
      reason: "Effort not logged",
    });
    expect(points({ ratedSets: 4, hardSets: 0 }).of("effort")?.reason).toContain(
      "RPE logged on 4 of 30 sets",
    );
  });

  it("charges an empty week for workouts and legs only", () => {
    const result = points(EMPTY);
    expect(result.items.map((item) => item.id)).toEqual(["workouts", "legs"]);
    expect(result.total).toBe(-8);
    expect(points(EMPTY, { goal: "upper" }).total).toBe(-3);
  });

  it("never scores a trained week below an empty one", () => {
    const result = points({
      days: days(1),
      volumeKg: 500,
      sets: 3,
      areas: { legs: 0, push: 3, pull: 0, core: 0 },
      ratedSets: 3,
    });
    expect(result.of("floor")?.points).toBe(5);
    expect(result.total).toBe(-8);
  });

  it("only counts workouts in a part week, against a smaller goal", () => {
    const span = { from: addDays(WEEK, 3), to: addDays(WEEK, 6), isPartial: true };
    // Four days of a goal of three is one workout. Monday was before the start.
    const result = points({ days: [WEEK], areas: EMPTY.areas }, {}, span);
    expect(result.items).toEqual([
      { id: "workouts", points: -1, reason: "0 of 1 workout" },
    ]);
    expect(points({ days: [addDays(WEEK, 4)] }, {}, span).total).toBe(0);
  });

  it("uses whatever numbers the pair agreed", () => {
    expect(points({ days: days(1) }, { missed: 3 }).of("workouts")?.points).toBe(-6);
    expect(points({ days: days(7) }, { extraCap: 4 }).of("workouts")?.points).toBe(4);
    expect(points({ volumeKg: 11_000 }, { volume: 5 }).of("volume")?.points).toBe(3);
    const free = points(EMPTY, { missed: 0, noLegs: 0 });
    expect(free.total).toBe(0);
    expect(free.items.some((item) => Object.is(item.points, -0))).toBe(false);
  });
});

describe("what the log says", () => {
  const log = (sets: HevyWorkout["exercises"], day = WEEK): HevyWorkout => ({
    id: day,
    title: "Workout",
    start_time: `${day}T12:00:00Z`,
    updated_at: `${day}T13:00:00Z`,
    exercises: sets,
  });
  const tallyOf = (...workouts: HevyWorkout[]) =>
    scoreWeeks(toSessions(workouts, "UTC"), WEEK, addDays(WEEK, 6))[0].tally!;

  it("leaves out warm-ups and reads RPE 7 as three reps in reserve", () => {
    const set = { weight_kg: 100, reps: 5 };
    const tally = tallyOf(
      log([
        {
          title: "Squat (Barbell)",
          sets: [
            { ...set, type: "warmup", rpe: 10 },
            { ...set, type: "normal", rpe: 7 },
            { ...set, type: "normal", rpe: 6.5 },
            { ...set, type: "normal", rpe: null },
            { ...set, type: "failure" },
          ],
        },
        { title: "Thing I made up", sets: [{ ...set, type: "normal" }] },
      ]),
    );
    expect(tally).toMatchObject({
      sets: 5,
      ratedSets: 3,
      hardSets: 2,
      volumeKg: 2500,
      unknownSets: 1,
      areas: { legs: 4, push: 0, pull: 0, core: 0 },
    });
  });

  it("counts two workouts in a day once", () => {
    const sets = [
      {
        title: "Squat (Barbell)",
        sets: [{ type: "normal" as const, weight_kg: 1, reps: 1 }],
      },
    ];
    const evening = { ...log(sets), id: "b", start_time: `${WEEK}T19:00:00Z` };
    expect(tallyOf(log(sets), evening).days).toEqual([WEEK]);
  });
});

describe("seasons", () => {
  const season = (change: Partial<SeasonRules> = {}): Season => {
    const rules = { ...RULES, months: 1, ...change };
    return { id: 1, versions: [{ from: WEEK, rules }], pending: null };
  };
  const side = (today: string, cards: WeekCard[], syncedDay = today) => ({
    cards,
    today,
    syncedDay,
  });
  const run = (weeks: number, change: Partial<Tally> = {}) => [
    ...history(),
    ...Array.from({ length: weeks }, (_, index) => card(addWeeks(WEEK, index), change)),
  ];

  it("ends the day before the same date, months later", () => {
    expect(seasonEnd({ ...RULES, startDay: "2026-12-07", months: 3 })).toBe(
      "2027-03-06",
    );
    expect(seasonEnd({ ...RULES, startDay: "2026-11-30", months: 3 })).toBe(
      "2027-02-27",
    );
  });

  it("keeps the open week out of the total", () => {
    const today = addDays(WEEK, 9);
    const idle = side(today, [
      ...history(),
      card(WEEK),
      card(addWeeks(WEEK, 1), EMPTY),
    ]);
    const score = scoreSeason(season(), idle, idle)!;
    expect(score.phase).toBe("live");
    expect(score.you.weeks.map((week) => week.isClosed)).toEqual([true, false]);
    expect(score.you.weeks[1].points).toBe(-8);
    expect(score.you.total).toBe(0);
    expect(score.daysLeft).toBe(22);
  });

  it("waits for both logs before naming a winner", () => {
    const today = "2027-01-08";
    const strong = run(5, { days: days(0) });
    const you = side(today, run(5));
    expect(scoreSeason(season(), you, side(today, strong, "2027-01-02"))?.phase).toBe(
      "checking",
    );
    const final = scoreSeason(season(), you, side(today, strong))!;
    expect(final).toMatchObject({ phase: "final", winner: "you", daysLeft: 0 });
  });

  it("calls level totals a draw", () => {
    const you = side("2027-01-08", run(5));
    expect(scoreSeason(season(), you, you)?.winner).toBe("draw");
  });

  it("closes each lifter's week in their own time zone", () => {
    const sunday = addDays(WEEK, 6);
    const score = scoreSeason(
      season(),
      side(addDays(sunday, 1), run(1)),
      side(sunday, run(1)),
    )!;
    expect(score.you.weeks[0].isClosed).toBe(true);
    expect(score.rival.weeks[0].isClosed).toBe(false);
  });

  it("starts and ends mid-week with part weeks", () => {
    const startDay = addDays(WEEK, 3);
    const today = "2027-01-20";
    const score = scoreSeason(
      season({ startDay }),
      side(today, run(6)),
      side(today, run(6)),
    )!;
    expect(score.endDay).toBe("2027-01-09");
    expect(score.you.weeks.map((week) => week.isPartial)).toEqual([
      true,
      false,
      false,
      false,
      true,
    ]);
    expect(score.you.weeks[0].from).toBe(startDay);
  });

  it("applies changed rules only from the week they start", () => {
    const changed = season();
    const first = changed.versions[0].rules;
    changed.versions.push({
      from: addWeeks(WEEK, 1),
      rules: { ...first, workoutGoal: 5 },
    });
    const you = side(addDays(WEEK, 15), run(2));
    const score = scoreSeason(changed, you, you)!;
    expect(score.you.weeks.map((week) => week.points)).toEqual([0, -2, -10]);
  });

  it("is open until its last day, and while rules wait for an answer", () => {
    expect(isSeasonOpen(season(), "2027-01-06")).toBe(true);
    expect(isSeasonOpen(season(), "2027-01-07")).toBe(false);
    expect(isSeasonOpen({ id: 1, versions: [], pending: null }, "2099-01-01")).toBe(
      true,
    );
  });
});

describe("the season form", () => {
  const today = "2026-12-01";
  const form = (change: Record<string, string> = {}) => {
    const data = new FormData();
    const values: Record<string, string> = {
      startDay: WEEK,
      months: "3",
      goal: "full",
      forfeit: "Loser buys the shake",
      ...Object.fromEntries(
        Object.entries(RULE_NUMBERS).map(([key, { start }]) => [key, String(start)]),
      ),
      ...change,
    };
    for (const [key, value] of Object.entries(values)) data.set(key, value);
    return data;
  };

  it("reads the defaults back", () => {
    expect(parseRules(form(), { today, canType: true })).toEqual(RULES);
  });

  it.each([
    [{ workoutGoal: "9" }, "invalid"],
    [{ noLegs: "-5" }, "invalid"],
    [{ missed: "1.5" }, "invalid"],
    [{ missed: "" }, "invalid"],
    [{ goal: "constructor" }, "invalid"],
    [{ months: "12" }, "invalid"],
    [{ startDay: "2026-11-30" }, "date"],
    [{ startDay: "2027-02-31" }, "date"],
    [{ startDay: "2028-01-01" }, "date"],
    [{ forfeit: "Something else" }, "forfeit"],
    [{ ownForfeit: "x".repeat(81) }, "forfeit"],
    [{ ownForfeit: "Loser pays $20" }, "money"],
    [{ ownForfeit: "Loser owes 20 bucks" }, "money"],
  ])("refuses %o", (change, error) => {
    expect(
      parseRules(form(change as Record<string, string>), { today, canType: true }),
    ).toEqual({ error });
  });

  it("only takes a typed forfeit from lifters who know each other", () => {
    const typed = form({ ownForfeit: "  Loser sings   on leg day " });
    expect(parseRules(typed, { today, canType: true })).toMatchObject({
      forfeit: "Loser sings on leg day",
    });
    expect(parseRules(typed, { today, canType: false })).toMatchObject({
      forfeit: "Loser buys the shake",
    });
  });

  it("keeps the start of a season that has begun", () => {
    expect(
      parseRules(form({ startDay: "2026-12-09" }), {
        today: "2026-12-20",
        canType: true,
        lockedStart: WEEK,
      }),
    ).toMatchObject({ startDay: WEEK });
  });

  it("explains only the rules that apply", () => {
    expect(describeRules(RULES).join(" ")).toContain("No push or no pull work");
    expect(describeRules({ ...RULES, goal: "upper" }).join(" ")).not.toContain("leg");
  });
});

describe("ratings", () => {
  const sessions = (who: "you" | "rival") =>
    toSessions(sampleWorkouts(who, new Date("2026-12-29T12:00:00Z")), "UTC");

  it("rates every attribute from 0 to 99, with an average", () => {
    for (const who of ["you", "rival"] as const) {
      const { overall, ...rest } = rateWeek(sessions(who), "2026-12-28");
      const values = Object.values(rest) as number[];
      expect(values.every((value) => value > 0 && value <= 99)).toBe(true);
      expect(overall).toBe(
        Math.round(values.reduce((sum, value) => sum + value, 0) / values.length),
      );
    }
  });

  it("says nothing without enough weeks or workouts", () => {
    const log = sessions("you");
    const recent = log.filter((entry) => entry.week >= "2026-12-14");
    for (const thin of [[], recent]) {
      expect(new Set(Object.values(rateWeek(thin, "2026-12-28")))).toEqual(
        new Set([null]),
      );
    }
    expect(rateWeek(log, "2030-01-07").overall).toBeNull();
  });

  it("leaves out what the log cannot show, and the overall below four ratings", () => {
    const cardio = Array.from({ length: 24 }, (_, index) => ({
      day: addDays("2026-11-02", index * 2),
      week: addWeeks("2026-11-02", Math.floor((index * 2) / 7)),
      sets: 1,
      trainedLegs: false,
      lifts: [],
      volumeKg: 0,
      highReps: 0,
      areas: { legs: 0, push: 0, pull: 0, core: 0 },
      unknownSets: 0,
      ratedSets: 0,
      hardSets: 0,
    }));
    expect(rateWeek(cardio, "2026-12-21")).toMatchObject({
      strength: null,
      progress: null,
      balance: null,
      consistency: 99,
      overall: null,
    });
  });

  it("puts the documented marks where the text says", () => {
    const weekly = (kg: number, late = kg) =>
      Array.from({ length: 36 }, (_, index) => {
        const week = addWeeks("2026-10-05", Math.floor(index / 3));
        const best = index < 18 ? kg : late;
        return {
          day: addDays(week, (index % 3) * 2),
          week,
          sets: 80 / 3,
          trainedLegs: true,
          lifts: [
            { id: "s", title: "Squat (Barbell)", best },
            { id: "d", title: "Deadlift (Barbell)", best },
          ],
          volumeKg: 0,
          highReps: 50 / 3,
          areas: { legs: 9, push: 9, pull: 9, core: 0 },
          unknownSets: 0,
          ratedSets: 0,
          hardSets: 0,
        };
      });
    expect(rateWeek(weekly(20), "2026-12-28")).toMatchObject({
      strength: 40,
      volume: 99,
      consistency: 99,
      endurance: 40,
      progress: 50,
      balance: 99,
    });
    expect(rateWeek(weekly(100, 110), "2026-12-28").progress).toBe(99);
    expect(rateWeek(weekly(400), "2026-12-28").strength).toBe(99);
  });
});

describe("sample season", () => {
  it("has a finished season, a live one and something true to say, on any day", () => {
    for (let day = 0; day < 28; day += 3) {
      const now = new Date(Date.parse("2026-12-29T12:00:00Z") + day * 86_400_000);
      const today = now.toISOString().slice(0, 10);
      const side = (who: "you" | "rival") => ({
        cards: scoreWeeks(
          toSessions(sampleWorkouts(who, now), "UTC"),
          addWeeks(WEEK, -30),
          today,
        ),
        today,
        syncedDay: today,
      });
      const [last, open] = sampleSeasons(today).map((season) =>
        scoreSeason(season, side("you"), side("rival"))!,
      );
      expect(last.phase).toBe("final");
      expect(open.phase).toBe("live");
      for (const heat of HEATS) {
        const talk = talkSeason(open, { you: "A", rival: "B" }, heat);
        expect(talk?.line).toBeTruthy();
        expect(talk?.line).not.toMatch(/undefined|NaN|null|0 weeks/);
      }
    }
  });
});
