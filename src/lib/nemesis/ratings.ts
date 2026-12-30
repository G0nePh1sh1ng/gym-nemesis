import { addWeeks, daysBetween } from "./calendar";
import { median, type Session } from "./score";

/** Ratings look at this many finished weeks, so they change once a week, on Monday. */
export const RATING_WEEKS = 12;
const HALF = RATING_WEEKS / 2;
const MIN_WEEKS = 4;
const MIN_SESSIONS = 6;
const MIN_RATED = 4;
const MIN_GROUPED_SETS = 30;
const FULL_WEEK_DAYS = 3;
const TOP = 99;

export const ATTRIBUTES = [
  {
    id: "strength",
    label: "Strength",
    how: "Your best estimated max on the barbell squat, bench press, deadlift, overhead press and bent over row, averaged over the ones you do. An empty 20 kg bar rates 40. 99 takes 200, 150, 240, 95 and 130 kg. Needs two of the five.",
  },
  {
    id: "volume",
    label: "Volume",
    how: "Working sets a week. 10 sets rate 40 and 80 or more rate 99.",
  },
  {
    id: "consistency",
    label: "Consistency",
    how: "Days trained each week, counting up to three. Three days every week rates 99.",
  },
  {
    id: "endurance",
    label: "Endurance",
    how: "Reps a week from sets of 10 or more. 50 reps rate 40 and 400 or more rate 99.",
  },
  {
    id: "progress",
    label: "Progress",
    how: "Your usual best on each lift over the last six weeks against the six before. No change rates 50, 10% up rates 99 and 10% down rates 0. Needs two lifts done at least twice in both halves.",
  },
  {
    id: "balance",
    label: "Balance",
    how: "How evenly your sets split between push, pull and legs, judged by exercise name. An even split rates 99 and only ever training one rates 0.",
  },
] as const;

export type Attribute = (typeof ATTRIBUTES)[number]["id"];

/** 0 to 99 on fixed scales. Null means there is not enough logged to say. */
export type Ratings = Record<Attribute, number | null> & { overall: number | null };

/** Estimated max in kg that rates 99, by Hevy's own exercise titles. */
const MAIN_LIFTS: Record<string, number> = {
  "squat (barbell)": 200,
  "bench press (barbell)": 150,
  "deadlift (barbell)": 240,
  "overhead press (barbell)": 95,
  "bent over row (barbell)": 130,
};
const EMPTY_BAR_KG = 20;

/**
 * Rates a lifter on the twelve finished weeks before `week`. The scales are set by
 * hand and never by comparing users, which Hevy's terms do not allow.
 */
export function rateWeek(
  sessions: Session[],
  week: string,
  firstWeek = sessions[0]?.week,
): Ratings {
  const from = addWeeks(week, -RATING_WEEKS);
  const recent = sessions.filter((entry) => entry.week >= from && entry.week < week);
  const weeks = firstWeek
    ? Math.min(RATING_WEEKS, Math.max(0, daysBetween(firstWeek, week) / 7))
    : 0;
  if (weeks < MIN_WEEKS || recent.length < MIN_SESSIONS) {
    return {
      strength: null,
      volume: null,
      consistency: null,
      endurance: null,
      progress: null,
      balance: null,
      overall: null,
    };
  }

  const total = (pick: (entry: Session) => number) =>
    recent.reduce((sum, entry) => sum + pick(entry), 0);
  const rated: Record<Attribute, number | null> = {
    strength: rateStrength(recent),
    volume: scale(total((entry) => entry.sets) / weeks, 10, 80),
    consistency: rateConsistency(recent, weeks),
    endurance: scale(total((entry) => entry.highReps) / weeks, 50, 400),
    progress: rateProgress(recent, addWeeks(week, -HALF)),
    balance: rateBalance(recent),
  };
  const known = Object.values(rated).filter((value) => value !== null);
  return {
    ...rated,
    overall: known.length >= MIN_RATED ? Math.round(mean(known)) : null,
  };
}

/** `low` rates 40, `high` rates 99, and below `low` it falls evenly to zero. */
function scale(value: number, low: number, high: number): number {
  return toRating(
    value < low ? (40 * value) / low : 40 + ((TOP - 40) * (value - low)) / (high - low),
  );
}

function rateStrength(sessions: Session[]): number | null {
  const best = new Map<string, number>();
  for (const lift of sessions.flatMap((entry) => entry.lifts)) {
    const name = lift.title.trim().toLowerCase();
    if (Object.hasOwn(MAIN_LIFTS, name)) {
      best.set(name, Math.max(lift.best, best.get(name) ?? 0));
    }
  }
  return best.size < 2
    ? null
    : toRating(
        mean([...best].map(([name, kg]) => scale(kg, EMPTY_BAR_KG, MAIN_LIFTS[name]))),
      );
}

function rateConsistency(sessions: Session[], weeks: number): number {
  const days = new Map<string, Set<string>>();
  for (const { week, day } of sessions) {
    days.set(week, (days.get(week) ?? new Set()).add(day));
  }
  const earned = [...days.values()].reduce(
    (sum, week) => sum + Math.min(FULL_WEEK_DAYS, week.size) / FULL_WEEK_DAYS,
    0,
  );
  return toRating((TOP * earned) / weeks);
}

function rateProgress(sessions: Session[], middle: string): number | null {
  const bests = new Map<string, { before: number[]; after: number[] }>();
  for (const entry of sessions) {
    for (const lift of entry.lifts) {
      const known = bests.get(lift.id) ?? { before: [], after: [] };
      (entry.week < middle ? known.before : known.after).push(lift.best);
      bests.set(lift.id, known);
    }
  }
  const changes = [...bests.values()]
    .filter(({ before, after }) => before.length >= 2 && after.length >= 2)
    .map(({ before, after }) => median(after) / median(before) - 1);
  return changes.length < 2 ? null : toRating(50 + mean(changes) * 490);
}

function rateBalance(sessions: Session[]): number | null {
  const groups = (["push", "pull", "legs"] as const).map((group) =>
    sessions.reduce((sum, entry) => sum + entry.areas[group], 0),
  );
  const total = groups.reduce((sum, sets) => sum + sets, 0);
  if (total < MIN_GROUPED_SETS) {
    return null;
  }
  const even = groups.reduce((sum, sets) => sum + Math.min(1 / 3, sets / total), 0);
  return toRating((TOP * (even - 1 / 3)) / (2 / 3));
}

function toRating(value: number): number {
  return Math.min(TOP, Math.max(0, Math.round(value)));
}

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
