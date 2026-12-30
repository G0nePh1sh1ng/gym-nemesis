import { AREAS, type Area } from "./areas";
import { addDays, addWeeks, daysBetween, weekOf } from "./calendar";
import type { Winner } from "./fight";
import { median, type Tally, type WeekCard } from "./score";

export const GOALS = {
  full: { label: "Full body", areas: ["legs", "push", "pull"] },
  upper: { label: "Upper body", areas: ["push", "pull"] },
  lower: { label: "Lower body", areas: ["legs"] },
} as const satisfies Record<string, { label: string; areas: readonly Area[] }>;
export type Goal = keyof typeof GOALS;

export const SEASON_MONTHS = [1, 2, 3, 4, 6] as const;

/** Every number a pair can set, with its default and limits. */
export const RULE_NUMBERS = {
  workoutGoal: { label: "Workouts a week", start: 3, min: 1, max: 6 },
  missed: { label: "Points lost per missed workout", start: 1, min: 0, max: 5 },
  extra: { label: "Points won per extra workout", start: 1, min: 0, max: 5 },
  extraCap: {
    label: "Most points a week from extra workouts",
    start: 2,
    min: 0,
    max: 5,
  },
  volume: { label: "Most points won or lost on volume", start: 2, min: 0, max: 5 },
  noLegs: { label: "Points lost for no leg work", start: 5, min: 0, max: 10 },
  skipped: { label: "Points lost per other skipped area", start: 2, min: 0, max: 10 },
  effort: { label: "Points lost for too few hard sets", start: 2, min: 0, max: 10 },
  hardShare: {
    label: "Hard sets needed, as % of all sets",
    start: 50,
    min: 10,
    max: 100,
  },
} as const;
export type RuleNumber = keyof typeof RULE_NUMBERS;

export type SeasonRules = Record<RuleNumber, number> & {
  startDay: string;
  months: number;
  goal: Goal;
  /** Core is easy to leave unlogged, so it only counts if the pair asks for it. */
  countCore: boolean;
  forfeit: string;
};

export interface Season {
  id: number;
  /** Agreed rules, oldest first. Each applies to weeks from `from` onwards. */
  versions: Array<{ from: string; rules: SeasonRules }>;
  /** Rules one lifter has offered and the other has not answered. */
  pending: { rules: SeasonRules; byYou: boolean; key: string } | null;
}

export type ItemId = "workouts" | "volume" | Area | "effort" | "floor";

export interface PointItem {
  id: ItemId;
  points: number;
  reason: string;
}

export interface SeasonWeek {
  week: string;
  from: string;
  to: string;
  /** False while the week, or the reading of it from Hevy, is unfinished. */
  isClosed: boolean;
  isPartial: boolean;
  items: PointItem[];
  points: number;
}

/** One lifter's cards, and the last day their log is known to be complete to. */
export interface Side {
  cards: WeekCard[];
  today: string;
  syncedDay: string;
}

export interface SeasonScore {
  phase: "upcoming" | "live" | "checking" | "final";
  startDay: string;
  endDay: string;
  daysLeft: number;
  you: { total: number; weeks: SeasonWeek[] };
  rival: { total: number; weeks: SeasonWeek[] };
  winner: Winner;
}

/** Usual volume needs this many trained weeks out of the last eight. */
const NORMAL_WEEKS = 8;
const MIN_NORMAL_WEEKS = 3;

export function currentRules(season: Season): SeasonRules | null {
  return season.versions.at(-1)?.rules ?? null;
}

export function seasonEnd({ startDay, months }: SeasonRules): string {
  const [year, month, day] = startDay.split("-").map(Number);
  const lastOfMonth = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate();
  const next = new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastOfMonth)));
  return addDays(next.toISOString().slice(0, 10), -1);
}

/** True while a season is running or waiting to start, so no second one can begin. */
export function isSeasonOpen(season: Season, today: string): boolean {
  const rules = currentRules(season);
  return !rules || seasonEnd(rules) >= today;
}

export function scoreSeason(
  season: Season,
  you: Side,
  rival: Side,
): SeasonScore | null {
  const rules = currentRules(season);
  if (!rules) {
    return null;
  }
  const endDay = seasonEnd(rules);
  const corner = (side: Side) => {
    const weeks = scoreSeasonWeeks(season, side);
    const closed = weeks.filter((week) => week.isClosed);
    return { total: closed.reduce((sum, week) => sum + week.points, 0), weeks };
  };
  const corners = { you: corner(you), rival: corner(rival) };
  const isOver = you.today > endDay && rival.today > endDay;
  // A result waits until both logs have been read after the last day.
  const isKnown = you.syncedDay > endDay && rival.syncedDay > endDay;
  const gap = corners.you.total - corners.rival.total;
  return {
    phase:
      you.today < rules.startDay
        ? "upcoming"
        : !isOver
          ? "live"
          : isKnown
            ? "final"
            : "checking",
    startDay: rules.startDay,
    endDay,
    daysLeft: Math.max(0, daysBetween(you.today, endDay) + 1),
    ...corners,
    winner: gap === 0 ? "draw" : gap > 0 ? "you" : "rival",
  };
}

/** Weeks from the start of the season to today, oldest first. */
function scoreSeasonWeeks(season: Season, side: Side): SeasonWeek[] {
  const { startDay } = season.versions[0].rules;
  const endDay = seasonEnd(currentRules(season)!);
  const last = side.today < endDay ? side.today : endDay;
  const weeks: SeasonWeek[] = [];
  for (let week = weekOf(startDay); week <= last; week = addWeeks(week, 1)) {
    const from = week < startDay ? startDay : week;
    const sunday = addDays(week, 6);
    const to = sunday > endDay ? endDay : sunday;
    const rules = season.versions.findLast((entry) => entry.from <= week)!.rules;
    const isPartial = daysBetween(from, to) < 6;
    const items = judgeWeek(rules, week, side.cards, { from, to, isPartial });
    weeks.push({
      week,
      from,
      to,
      isClosed: side.today > to && side.syncedDay > to,
      isPartial,
      items,
      points: items.reduce((sum, item) => sum + item.points, 0),
    });
  }
  return weeks;
}

/**
 * Points for one week. A partial first or last week only counts workouts, against a
 * goal cut down to its days. A week with no training costs the missed workouts and
 * the missing leg work and nothing else, and no trained week can score below that.
 */
export function judgeWeek(
  rules: SeasonRules,
  week: string,
  cards: WeekCard[],
  span: { from: string; to: string; isPartial: boolean },
): PointItem[] {
  const tally = cards.find((card) => card.week === week)?.tally ?? EMPTY_TALLY;
  const days = tally.days.filter((day) => day >= span.from && day <= span.to).length;
  const length = daysBetween(span.from, span.to) + 1;
  const goal = span.isPartial
    ? Math.floor((rules.workoutGoal * length) / 7)
    : rules.workoutGoal;

  const items: PointItem[] = [judgeWorkouts(rules, days, goal)];
  if (span.isPartial) {
    return items;
  }

  const areas: Area[] = [...GOALS[rules.goal].areas];
  const needsLegs = areas.includes("legs");
  if (days === 0) {
    if (needsLegs) {
      items.push({ id: "legs", points: cost(rules.noLegs), reason: "No leg work" });
    }
    return items;
  }

  items.push(judgeVolume(rules, week, cards, tally));
  if (rules.countCore) {
    areas.push("core");
  }
  for (const area of areas) {
    items.push(judgeArea(rules, area, tally));
  }
  items.push(judgeEffort(rules, tally));

  const blank = cost(rules.missed * goal) + (needsLegs ? cost(rules.noLegs) : 0);
  const total = items.reduce((sum, item) => sum + item.points, 0);
  if (total < blank) {
    items.push({
      id: "floor",
      points: blank - total,
      reason: "Turning up never scores worse than staying home",
    });
  }
  return items;
}

function judgeWorkouts(rules: SeasonRules, days: number, goal: number): PointItem {
  const reason = `${days} of ${goal} ${goal === 1 ? "workout" : "workouts"}`;
  if (days < goal) {
    return { id: "workouts", points: cost(rules.missed * (goal - days)), reason };
  }
  const extra = days - goal;
  return {
    id: "workouts",
    points: Math.min(rules.extraCap, rules.extra * extra),
    reason: extra > 0 ? `${reason}, ${extra} extra` : reason,
  };
}

/** Within 5% of normal is level, to 15% is half the points rounded up, then all. */
function judgeVolume(
  rules: SeasonRules,
  week: string,
  cards: WeekCard[],
  tally: Tally,
): PointItem {
  const normal = usualVolume(cards, week);
  if (normal === null) {
    return { id: "volume", points: 0, reason: "Volume: too little history to judge" };
  }
  const percent = Math.round((tally.volumeKg / normal) * 100);
  const distance = Math.abs(percent - 100);
  const size =
    distance <= 5 ? 0 : distance <= 15 ? Math.ceil(rules.volume / 2) : rules.volume;
  return {
    id: "volume",
    points: percent > 100 ? size : cost(size),
    reason: `Volume ${percent}% of normal`,
  };
}

/** The middle of the weeks trained in the last eight, so a week off does not lower it. */
export function usualVolume(cards: WeekCard[], week: string): number | null {
  const from = addWeeks(week, -NORMAL_WEEKS);
  const volumes = cards
    .filter((card) => card.week >= from && card.week < week)
    .flatMap((card) => (card.tally?.volumeKg ? [card.tally.volumeKg] : []));
  return volumes.length >= MIN_NORMAL_WEEKS ? median(volumes) : null;
}

function judgeArea(rules: SeasonRules, area: Area, tally: Tally): PointItem {
  const name = area === "legs" ? "leg" : area;
  const sets = tally.areas[area];
  if (sets > 0) {
    return { id: area, points: 0, reason: `${count(sets, `${name} set`)}` };
  }
  if (tally.unknownSets > 0) {
    return {
      id: area,
      points: 0,
      reason: `No ${name} work seen, but ${count(tally.unknownSets, "set")} of unknown exercises, so not charged`,
    };
  }
  return {
    id: area,
    points: cost(area === "legs" ? rules.noLegs : rules.skipped),
    reason: `No ${name} work`,
  };
}

/** Sets with no RPE are taken as hard, so leaving it out can never cost points. */
function judgeEffort(rules: SeasonRules, tally: Tally): PointItem {
  const { sets, ratedSets, hardSets } = tally;
  const logged = `RPE logged on ${ratedSets} of ${count(sets, "set")}`;
  if (ratedSets === 0) {
    return { id: "effort", points: 0, reason: "Effort not logged" };
  }
  const share = (hardSets + sets - ratedSets) / sets;
  const isLow = share * 100 < rules.hardShare;
  return {
    id: "effort",
    points: isLow ? cost(rules.effort) : 0,
    reason: `${isLow ? "Too few hard sets" : "Enough hard sets"}: ${hardSets} of ${ratedSets} rated. ${logged}`,
  };
}

const EMPTY_TALLY: Tally = {
  days: [],
  volumeKg: 0,
  sets: 0,
  areas: { legs: 0, push: 0, pull: 0, core: 0 },
  unknownSets: 0,
  ratedSets: 0,
  hardSets: 0,
};

/** Avoids -0, which would print as "-0". */
function cost(points: number): number {
  return points === 0 ? 0 : -points;
}

function count(value: number, noun: string): string {
  return `${value} ${noun}${value === 1 ? "" : "s"}`;
}

export const FORFEITS = [
  "Loser buys the shake",
  "Winner picks the loser's gym playlist for a week",
  "Loser re-racks the winner's plates for a week",
  "Loser trains in the winner's colors",
  "Loser names their next workout after the winner",
] as const;
export const MAX_FORFEIT_LENGTH = 80;
const MONEY =
  /[$€£¥₹]|\b(?:usd|eur|gbp|dollars?|euros?|bucks|quid|cash|money|venmo|paypal|zelle|crypto|bitcoin|btc)\b/i;

export type RulesError = "invalid" | "date" | "forfeit" | "money";

/**
 * Reads the season form. `lockedStart` is set when changing a season that has begun.
 * Typed forfeits are only for lifters who invited each other: matched rivals are
 * strangers, and picking from a list leaves nothing to moderate.
 */
export function parseRules(
  form: FormData,
  options: { today: string; canType: boolean; lockedStart?: string },
): SeasonRules | { error: RulesError } {
  const numbers = {} as Record<RuleNumber, number>;
  for (const key of Object.keys(RULE_NUMBERS) as RuleNumber[]) {
    const { min, max } = RULE_NUMBERS[key];
    const raw = String(form.get(key) ?? "");
    const value = Number(raw);
    if (!/^\d+$/.test(raw) || value < min || value > max) {
      return { error: "invalid" };
    }
    numbers[key] = value;
  }
  const goal = String(form.get("goal"));
  const months = SEASON_MONTHS.find((entry) => String(entry) === form.get("months"));
  if (!Object.hasOwn(GOALS, goal) || !months) {
    return { error: "invalid" };
  }

  const startDay = options.lockedStart ?? String(form.get("startDay") ?? "");
  if (!isDay(startDay)) {
    return { error: "date" };
  }
  const latest = addDays(options.today, 92);
  if (!options.lockedStart && (startDay < options.today || startDay > latest)) {
    return { error: "date" };
  }

  const own = String(form.get("ownForfeit") ?? "")
    .replace(/\s+/g, " ")
    .trim();
  let forfeit: string | undefined = FORFEITS.find(
    (entry) => entry === form.get("forfeit"),
  );
  if (options.canType && own) {
    if (own.length > MAX_FORFEIT_LENGTH) return { error: "forfeit" };
    if (MONEY.test(own)) return { error: "money" };
    forfeit = own;
  }
  if (!forfeit) {
    return { error: "forfeit" };
  }

  const rules: SeasonRules = {
    ...numbers,
    startDay,
    months,
    goal: goal as Goal,
    countCore: form.get("countCore") === "yes",
    forfeit,
  };
  return seasonEnd(rules) < options.today ? { error: "date" } : rules;
}

function isDay(value: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
    addDays(value, 0) === value
  );
}

/** The rules in plain words, so both lifters agree to the same thing. */
export function describeRules(rules: SeasonRules): string[] {
  const { areas } = GOALS[rules.goal];
  const others: Area[] = AREAS.filter(
    (area) =>
      area !== "legs" &&
      ((areas as readonly Area[]).includes(area) ||
        (area === "core" && rules.countCore)),
  );
  const half = Math.ceil(rules.volume / 2);
  const hasLegs = (areas as readonly Area[]).includes("legs");
  return [
    `Workouts: goal of ${rules.workoutGoal} a week, ${lose(rules.missed)} for each one missed, ${win(rules.extra)} for each extra, up to ${rules.extraCap} a week. Two workouts in a day count as one.`,
    ...(rules.volume > 0
      ? [
          `Volume against your own normal: within 5% is 0, up to 15% over or under is ${half}, and beyond that ${rules.volume}, won or lost.`,
        ]
      : []),
    ...(hasLegs ? [`No leg work in a week: ${lose(rules.noLegs)}.`] : []),
    ...(others.length > 0
      ? [
          `No ${others.join(" or no ")} work in a week: ${lose(rules.skipped)}${others.length > 1 ? " each" : ""}.`,
        ]
      : []),
    `Fewer than ${rules.hardShare}% of sets within 3 reps of failure: ${lose(rules.effort)}. This uses the RPE you log. Sets without it never cost points.`,
  ];
}

const plural = (points: number) => `${points} ${points === 1 ? "point" : "points"}`;
const lose = (points: number) => (points ? `lose ${plural(points)}` : "no points lost");
const win = (points: number) => (points ? `win ${plural(points)}` : "no points won");
