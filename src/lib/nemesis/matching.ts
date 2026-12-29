import { addWeeks, weekOf } from "./calendar";
import type { Session } from "./score";

export const WEIGHT_CLASSES = [
  { id: "u60", label: "Under 60 kg / 132 lb" },
  { id: "60-75", label: "60 to 75 kg / 132 to 165 lb" },
  { id: "75-90", label: "75 to 90 kg / 165 to 198 lb" },
  { id: "90-105", label: "90 to 105 kg / 198 to 231 lb" },
  { id: "105+", label: "Over 105 kg / 231 lb" },
] as const;

export type WeightClass = (typeof WEIGHT_CLASSES)[number]["id"];

/** Used to find a fair rival. Never shown to anybody. */
export interface MatchProfile {
  /** Best estimated one-rep max per exercise over the last 12 weeks, in kg. */
  lifts: Record<string, number>;
  sessionsPerWeek: number;
  weightClass: WeightClass | null;
}

const PROFILE_WEEKS = 12;
const MAX_PROFILE_LIFTS = 12;
const MIN_SHARED_LIFTS = 2;
/** Beyond this it would be a mugging, not a rivalry. */
export const MAX_MISMATCH = 0.4;

export function buildMatchProfile(
  sessions: Session[],
  today: string,
  weightClass: WeightClass | null,
): MatchProfile {
  const from = addWeeks(weekOf(today), -PROFILE_WEEKS);
  const recent = sessions.filter((session) => session.week >= from);
  const lifts = new Map<string, { best: number; count: number }>();
  for (const lift of recent.flatMap((session) => session.lifts)) {
    const known = lifts.get(lift.id);
    lifts.set(lift.id, {
      best: Math.max(lift.best, known?.best ?? 0),
      count: (known?.count ?? 0) + 1,
    });
  }

  const regulars = [...lifts.entries()]
    .filter(([, lift]) => lift.count >= 2)
    .sort(([, left], [, right]) => right.count - left.count)
    .slice(0, MAX_PROFILE_LIFTS);
  return {
    // Rounded, because matching needs a rough size and nothing finer.
    lifts: Object.fromEntries(
      regulars.map(([id, lift]) => [
        id,
        Math.max(2.5, Math.round(lift.best / 2.5) * 2.5),
      ]),
    ),
    sessionsPerWeek: Math.round((recent.length / PROFILE_WEEKS) * 10) / 10,
    weightClass,
  };
}

/**
 * How unfair a pairing would be. Zero is a mirror. Null means the two lifters share
 * too few exercises to compare at all.
 */
export function mismatch(left: MatchProfile, right: MatchProfile): number | null {
  const shared = Object.keys(left.lifts).filter((id) => id in right.lifts);
  if (shared.length < MIN_SHARED_LIFTS) {
    return null;
  }

  // Log ratios treat "twice as strong" and "half as strong" as the same distance.
  const strength =
    shared.reduce(
      (total, id) => total + Math.abs(Math.log(left.lifts[id] / right.lifts[id])),
      0,
    ) / shared.length;
  const frequency = Math.abs(left.sessionsPerWeek - right.sessionsPerWeek) * 0.03;
  return strength + frequency + weightGap(left.weightClass, right.weightClass) * 0.08;
}

function weightGap(left: WeightClass | null, right: WeightClass | null): number {
  if (!left || !right) {
    return 0;
  }
  const index = (id: WeightClass) =>
    WEIGHT_CLASSES.findIndex((entry) => entry.id === id);
  return Math.abs(index(left) - index(right));
}

export function findNemesis<T extends { profile: MatchProfile }>(
  lifter: MatchProfile,
  candidates: T[],
): T | null {
  let best: { candidate: T; gap: number } | null = null;
  for (const candidate of candidates) {
    const gap = mismatch(lifter, candidate.profile);
    if (gap !== null && gap <= MAX_MISMATCH && (!best || gap < best.gap)) {
      best = { candidate, gap };
    }
  }
  return best?.candidate ?? null;
}
