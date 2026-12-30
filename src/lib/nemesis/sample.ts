import type { HevyWorkout, HevyWorkoutExercise } from "@/lib/hevy/types";
import { addDays, addWeeks, localDay, weekOf } from "./calendar";
import { RULE_NUMBERS, type RuleNumber, type Season, type SeasonRules } from "./season";

/** Fictional lifters. Their logs are generated in Hevy's own workout format. */
export const SAMPLE_YOU = "Rep Van Winkle";
export const SAMPLE_RIVAL = "Brock Bottom";
export const SAMPLE_WEEKS = 74;

interface Persona {
  seed: number;
  /** Chance of doing each planned session. */
  reliability: number;
  /** Weeks before now that were skipped entirely. */
  missedWeeks: number[];
  /** Weekdays trained, Monday first, and the workout done on each. */
  plan: Array<{ day: number; workout: keyof typeof WORKOUTS }>;
  start: number;
  yearlyGain: number;
}

const WORKOUTS = {
  push: [
    ["79D0BB3A", "Bench Press (Barbell)", 80, 6, 4],
    ["7B8D84E8", "Overhead Press (Barbell)", 47.5, 6, 3],
    ["sample-dip", "Chest Dip (Weighted)", 15, 9, 3],
  ],
  pull: [
    ["55E6546F", "Bent Over Row (Barbell)", 70, 8, 4],
    ["6A6C31A5", "Lat Pulldown (Cable)", 62.5, 10, 3],
    ["A5AC6449", "Bicep Curl (Barbell)", 32.5, 10, 3],
  ],
  legs: [
    ["D04AC939", "Squat (Barbell)", 105, 5, 4],
    ["C6272009", "Deadlift (Barbell)", 135, 4, 3],
    ["C7973E0E", "Leg Press (Machine)", 170, 10, 3],
  ],
  arms: [
    ["79D0BB3A", "Bench Press (Barbell)", 75, 8, 3],
    ["A5AC6449", "Bicep Curl (Barbell)", 30, 12, 4],
  ],
} as const;

const YOU: Persona = {
  seed: 11,
  reliability: 0.88,
  missedWeeks: [9, 23, 37, 52],
  plan: [
    { day: 0, workout: "push" },
    { day: 1, workout: "legs" },
    { day: 3, workout: "pull" },
    { day: 5, workout: "arms" },
  ],
  start: 0.92,
  yearlyGain: 0.12,
};

const RIVAL: Persona = {
  seed: 47,
  reliability: 0.83,
  missedWeeks: [5, 18, 30, 31, 45],
  plan: [
    { day: 0, workout: "legs" },
    { day: 2, workout: "push" },
    { day: 4, workout: "pull" },
  ],
  start: 0.96,
  yearlyGain: 0.09,
};

export function sampleWorkouts(who: "you" | "rival", now: Date): HevyWorkout[] {
  const persona = who === "you" ? YOU : RIVAL;
  const today = localDay(now, "UTC");
  const thisWeek = weekOf(today);
  const workouts: HevyWorkout[] = [];

  for (let ago = SAMPLE_WEEKS; ago >= 0; ago -= 1) {
    if (persona.missedWeeks.includes(ago)) {
      continue;
    }
    const week = addWeeks(thisWeek, -ago);
    const progress = 1 + persona.yearlyGain * ((SAMPLE_WEEKS - ago) / 52);
    const form = 1 + (noise(persona.seed, ago, 0) - 0.5) * 0.06;

    for (const [slot, planned] of persona.plan.entries()) {
      const day = addDays(week, planned.day);
      if (day > today || noise(persona.seed, ago, slot + 1) > persona.reliability) {
        continue;
      }
      const load = persona.start * progress * form;
      const id = `sample-${who}-${day}`;
      workouts.push({
        id,
        title: planned.workout,
        start_time: `${day}T06:30:00Z`,
        end_time: `${day}T07:35:00Z`,
        updated_at: `${day}T07:35:00Z`,
        exercises: WORKOUTS[planned.workout].map(
          ([templateId, title, weight, reps, sets], index): HevyWorkoutExercise => ({
            title,
            exercise_template_id: templateId,
            sets: Array.from({ length: sets }, (_, set) => ({
              type: "normal" as const,
              weight_kg: Math.round((weight * load) / 1.25) * 1.25,
              reps,
              // Like most people, they only log how hard a set was some of the time.
              rpe:
                noise(persona.seed + set, ago, slot * 3 + index + 9) < 0.6
                  ? 6 + Math.round(noise(persona.seed, ago, 20) * 2) / 2 + set * 0.5
                  : null,
            })),
          }),
        ),
      });
    }
  }
  return workouts;
}

/** The starting point for the season form, and the rules both sample lifters agreed. */
export function defaultRules(startDay: string): SeasonRules {
  const numbers = Object.fromEntries(
    Object.entries(RULE_NUMBERS).map(([key, { start }]) => [key, start]),
  ) as Record<RuleNumber, number>;
  return {
    ...numbers,
    startDay,
    months: 3,
    goal: "full",
    countCore: false,
    forfeit: "Loser buys the shake",
  };
}

/** One finished season and one under way, whatever day the sample is opened. */
export function sampleSeasons(today: string): Season[] {
  const season = (id: number, weeksAgo: number, change: Partial<SeasonRules>) => {
    const from = addWeeks(weekOf(today), -weeksAgo);
    const rules = { ...defaultRules(from), ...change };
    return { id, versions: [{ from, rules }], pending: null };
  };
  return [
    season(1, 14, {
      months: 1,
      forfeit: "Winner picks the loser's gym playlist for a week",
    }),
    season(2, 7, {}),
  ];
}

/** Repeatable noise between 0 and 1, so the sample never changes between visits. */
function noise(seed: number, week: number, slot: number): number {
  const value = Math.sin(seed * 127.1 + week * 311.7 + slot * 74.7) * 43758.5453;
  return value - Math.floor(value);
}
