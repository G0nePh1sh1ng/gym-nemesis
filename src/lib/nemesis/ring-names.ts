/**
 * Rivals are strangers, so ring names are picked from lists instead of typed.
 * That keeps real names private and leaves nothing to moderate.
 */
export const RING_FIRST = [
  "Captain",
  "Count",
  "Baron",
  "Doctor",
  "Professor",
  "Sergeant",
  "Lady",
  "Lord",
  "Coach",
  "Agent",
  "Big",
  "The Mighty",
] as const;

export const RING_LAST = [
  "Quarter Squat",
  "Chalk Cloud",
  "Leg Day",
  "Last Rep",
  "Rest Timer",
  "Smith Machine",
  "Deadlift",
  "Shaker Bottle",
  "Foam Roller",
  "Plate Thief",
  "Half Rack",
  "Warm-up Set",
] as const;

export function parseRingName(first: unknown, last: unknown): string | null {
  const validFirst = RING_FIRST.find((entry) => entry === first);
  const validLast = RING_LAST.find((entry) => entry === last);
  return validFirst && validLast ? `${validFirst} ${validLast}` : null;
}
