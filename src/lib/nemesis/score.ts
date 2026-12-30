import { estimateOneRepMax } from "@/lib/analytics/metrics";
import type { HevyWorkout } from "@/lib/hevy/types";
import { areasOf, type Area } from "./areas";
import { addWeeks, daysBetween, localDay, weekOf } from "./calendar";
import { rateWeek, type Ratings } from "./ratings";

/** How many earlier weeks count as "your normal". */
export const BASELINE_WEEKS = 8;
const MIN_BASELINE_WEEKS = 3;
const MIN_BASELINE_SESSIONS = 4;
/** Epley drifts on long sets, so only sets this short count towards strength. */
const MAX_STRENGTH_REPS = 12;

/** One percent stronger than usual is worth four percent of the strength share. */
const STRENGTH_GAIN = 4;
const STRENGTH_RANGE = [0.6, 1.4] as const;
/** Caps. Training far beyond your normal earns nothing extra. */
const WORK_CAP = 1.2;
const SHOW_UP_CAP = 1.15;
const WEIGHTS = { strength: 0.5, work: 0.25, showUp: 0.25 } as const;

export interface Lift {
  id: string;
  title: string;
  best: number;
}

export interface Session {
  day: string;
  week: string;
  sets: number;
  trainedLegs: boolean;
  lifts: Lift[];
  /** Weight times reps over the working sets. */
  volumeKg: number;
  /** Reps done in sets of ten or more. */
  highReps: number;
  /** Working sets by area. A set can count for two, such as a clean. */
  areas: Record<Area, number>;
  /** Working sets of exercises whose name says nothing. */
  unknownSets: number;
  /** Working sets with an RPE, or marked as taken to failure. */
  ratedSets: number;
  /** Rated sets that stopped within three reps of failure. */
  hardSets: number;
}

export type WeekStatus =
  /** Scored against a real baseline. */
  | "scored"
  /** Had a baseline and trained zero times. Scores zero. */
  | "no_show"
  /** The current week, before its first workout. */
  | "waiting"
  /** Not enough recent history to know what normal looks like. */
  | "calibrating";

/** What season points are counted from. A rival sees the points and their reasons. */
export interface Tally {
  /** The dates trained. Two workouts in a day are one date. */
  days: string[];
  volumeKg: number;
  sets: number;
  areas: Record<Area, number>;
  unknownSets: number;
  ratedSets: number;
  hardSets: number;
}

/** Everything that is stored about a week of training. */
export interface WeekCard {
  week: string;
  status: WeekStatus;
  /** 100 means a normal week for this lifter. */
  score: number;
  strength: number;
  work: number;
  showUp: number;
  sessions: number;
  usualSessions: number;
  sets: number;
  usualSets: number;
  topLift: { title: string; changePct: number } | null;
  trainedLegs: boolean;
  /** Ratings going into this week. Missing on cards saved before ratings existed. */
  ratings?: Ratings;
  tally?: Tally;
}

const HIGH_REPS = 10;
/** RPE 7 is three reps in reserve, because reps in reserve are 10 minus RPE. */
const HARD_RPE = 7;

const LEG_PATTERN =
  /squat|leg press|deadlift|lunge|leg curl|leg extension|calf|hip thrust|glute|step[- ]?up|hack|good morning/i;
export function toSessions(workouts: HevyWorkout[], timeZone: string): Session[] {
  const sessions: Session[] = [];

  for (const workout of workouts) {
    const start = new Date(workout.start_time);
    if (Number.isNaN(start.getTime())) {
      continue;
    }

    const lifts = new Map<string, Lift>();
    let sets = 0;
    let trainedLegs = false;
    let volumeKg = 0;
    let highReps = 0;
    let unknownSets = 0;
    let ratedSets = 0;
    let hardSets = 0;
    const areas = { legs: 0, push: 0, pull: 0, core: 0 };

    for (const exercise of workout.exercises ?? []) {
      const workingSets = exercise.sets.filter((set) => set.type !== "warmup");
      if (workingSets.length === 0) {
        continue;
      }
      sets += workingSets.length;
      trainedLegs ||= LEG_PATTERN.test(exercise.title);
      const trained = areasOf(exercise.title);
      if (trained === null) {
        unknownSets += workingSets.length;
      }
      for (const area of trained ?? []) {
        areas[area] += workingSets.length;
      }
      for (const set of workingSets) {
        highReps += set.reps !== null && set.reps >= HIGH_REPS ? set.reps : 0;
        const rpe = set.type === "failure" ? 10 : set.rpe;
        if (typeof rpe === "number") {
          ratedSets += 1;
          hardSets += rpe >= HARD_RPE ? 1 : 0;
        }
      }

      // Assisted load runs backwards: more kilograms means an easier set.
      if (/assisted/i.test(exercise.title)) {
        continue;
      }
      const id = exercise.exercise_template_id ?? exercise.title.toLowerCase();
      for (const set of workingSets) {
        volumeKg += Math.max(0, set.weight_kg ?? 0) * Math.max(0, set.reps ?? 0);
        if (
          set.weight_kg === null ||
          set.reps === null ||
          set.reps > MAX_STRENGTH_REPS
        ) {
          continue;
        }
        const max = estimateOneRepMax(set.weight_kg, set.reps);
        if (max !== null && max > (lifts.get(id)?.best ?? 0)) {
          lifts.set(id, { id, title: exercise.title, best: max });
        }
      }
    }

    if (sets === 0) {
      continue;
    }
    const day = localDay(start, timeZone);
    sessions.push({
      day,
      week: weekOf(day),
      sets,
      trainedLegs,
      lifts: [...lifts.values()],
      volumeKg,
      highReps,
      areas,
      unknownSets,
      ratedSets,
      hardSets,
    });
  }

  return sessions.sort((left, right) => left.day.localeCompare(right.day));
}

/**
 * Scores one week against the lifter's own previous eight weeks.
 * Pass `today` so the current week is judged on the days that have happened, and
 * `firstWeek` when `sessions` is only the recent part of a longer history.
 */
export function scoreWeek(
  sessions: Session[],
  week: string,
  today: string,
  firstWeek = sessions[0]?.week,
): WeekCard {
  const from = addWeeks(week, -BASELINE_WEEKS);
  const before = sessions.filter((entry) => entry.week >= from && entry.week < week);
  const during = sessions.filter((entry) => entry.week === week);
  const knownWeeks = firstWeek
    ? Math.min(BASELINE_WEEKS, Math.max(0, daysBetween(firstWeek, week) / 7))
    : 0;

  const sets = sum(during.map((entry) => entry.sets));
  const card: WeekCard = {
    week,
    status: "calibrating",
    score: 0,
    strength: 0,
    work: 0,
    showUp: 0,
    sessions: during.length,
    usualSessions: 0,
    sets,
    usualSets: 0,
    topLift: null,
    trainedLegs: during.some((entry) => entry.trainedLegs),
  };
  if (knownWeeks < MIN_BASELINE_WEEKS || before.length < MIN_BASELINE_SESSIONS) {
    return card;
  }

  card.usualSessions = round(before.length / knownWeeks, 1);
  card.usualSets = Math.round(sum(before.map((entry) => entry.sets)) / knownWeeks);

  const isLive = weekOf(today) === week;
  if (during.length === 0) {
    card.status = isLive ? "waiting" : "no_show";
    return card;
  }

  const elapsed = isLive ? (daysBetween(week, today) + 1) / 7 : 1;
  const changes = strengthChanges(during, before);
  const average = changes.length
    ? sum(changes.map((entry) => entry.change)) / changes.length
    : 0;

  card.status = "scored";
  card.strength = clamp(1 + average * STRENGTH_GAIN, ...STRENGTH_RANGE);
  card.work = Math.min(
    WORK_CAP,
    sets / ((sum(before.map((entry) => entry.sets)) / knownWeeks) * elapsed),
  );
  card.showUp = Math.min(
    SHOW_UP_CAP,
    during.length / ((before.length / knownWeeks) * elapsed),
  );
  card.score = round(
    100 *
      (card.strength * WEIGHTS.strength +
        card.work * WEIGHTS.work +
        card.showUp * WEIGHTS.showUp),
    1,
  );
  const top = changes.sort((left, right) => right.change - left.change)[0];
  card.topLift = top
    ? { title: top.title, changePct: round(top.change * 100, 1) }
    : null;
  return card;
}

/** Best of the week against the median session best of the baseline, lift by lift. */
function strengthChanges(during: Session[], before: Session[]) {
  const best = new Map<string, Lift>();
  for (const lift of during.flatMap((entry) => entry.lifts)) {
    if (lift.best > (best.get(lift.id)?.best ?? 0)) {
      best.set(lift.id, lift);
    }
  }

  const changes: Array<{ title: string; change: number }> = [];
  for (const lift of best.values()) {
    const history = before
      .flatMap((entry) => entry.lifts)
      .filter((entry) => entry.id === lift.id)
      .map((entry) => entry.best);
    if (history.length >= 2) {
      changes.push({ title: lift.title, change: lift.best / median(history) - 1 });
    }
  }
  return changes;
}

export function scoreWeeks(
  sessions: Session[],
  from: string,
  today: string,
  firstWeek?: string,
): WeekCard[] {
  const cards: WeekCard[] = [];
  for (let week = from; week <= weekOf(today); week = addWeeks(week, 1)) {
    cards.push({
      ...scoreWeek(sessions, week, today, firstWeek),
      ratings: rateWeek(sessions, week, firstWeek),
      tally: tallyWeek(sessions, week),
    });
  }
  return cards;
}

function tallyWeek(sessions: Session[], week: string): Tally {
  const during = sessions.filter((entry) => entry.week === week);
  const total = (pick: (entry: Session) => number) => sum(during.map(pick));
  return {
    days: [...new Set(during.map((entry) => entry.day))],
    volumeKg: Math.round(total((entry) => entry.volumeKg)),
    sets: total((entry) => entry.sets),
    areas: {
      legs: total((entry) => entry.areas.legs),
      push: total((entry) => entry.areas.push),
      pull: total((entry) => entry.areas.pull),
      core: total((entry) => entry.areas.core),
    },
    unknownSets: total((entry) => entry.unknownSets),
    ratedSets: total((entry) => entry.ratedSets),
    hardSets: total((entry) => entry.hardSets),
  };
}

export function median(values: number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}
