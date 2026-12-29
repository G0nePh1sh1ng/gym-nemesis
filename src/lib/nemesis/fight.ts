import { addWeeks, monthLabel, monthOf, weekLabel, yearOf } from "./calendar";
import type { WeekCard } from "./score";

export type Winner = "you" | "rival" | "draw" | "void";
export type Period = "week" | "month" | "year";

/** Scores this close are called a draw, because the inputs are estimates. */
export const DRAW_MARGIN = 1;

export interface Round {
  week: string;
  you: WeekCard;
  rival: WeekCard;
  winner: Winner;
}

export interface Bout {
  period: Period;
  key: string;
  label: string;
  rounds: Round[];
  youWins: number;
  rivalWins: number;
  draws: number;
  youAverage: number;
  rivalAverage: number;
  winner: Winner;
  /** False while the month or year still has weeks to fight. */
  isFinal: boolean;
}

export function decideRound(you: WeekCard, rival: WeekCard): Winner {
  const counts = (card: WeekCard) =>
    card.status === "scored" || card.status === "no_show";
  if (!counts(you) || !counts(rival)) {
    return "void";
  }
  const gap = you.score - rival.score;
  if (Math.abs(gap) < DRAW_MARGIN) {
    return "draw";
  }
  return gap > 0 ? "you" : "rival";
}

/** Finished weeks only. The week in progress never counts until it is over. */
export function buildRounds(
  you: WeekCard[],
  rival: WeekCard[],
  currentWeek: string,
  since = "",
): Round[] {
  const rivalWeeks = new Map(rival.map((card) => [card.week, card]));
  return you.flatMap((card) => {
    const other = rivalWeeks.get(card.week);
    if (!other || card.week >= currentWeek || card.week < since) {
      return [];
    }
    return [
      { week: card.week, you: card, rival: other, winner: decideRound(card, other) },
    ];
  });
}

export function periodKey(period: Period, week: string): string {
  return period === "week" ? week : period === "month" ? monthOf(week) : yearOf(week);
}

/** Bouts of one period, oldest first. Weeks nobody could be scored in are left out. */
export function buildBouts(
  rounds: Round[],
  period: Period,
  currentWeek: string,
): Bout[] {
  const groups = new Map<string, Round[]>();
  for (const round of rounds) {
    if (round.winner === "void") {
      continue;
    }
    const key = periodKey(period, round.week);
    groups.set(key, [...(groups.get(key) ?? []), round]);
  }

  return [...groups.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, group]) => {
      const youWins = group.filter((round) => round.winner === "you").length;
      const rivalWins = group.filter((round) => round.winner === "rival").length;
      const youAverage = average(group.map((round) => round.you.score));
      const rivalAverage = average(group.map((round) => round.rival.score));
      return {
        period,
        key,
        label:
          period === "week"
            ? weekLabel(key)
            : period === "month"
              ? monthLabel(key)
              : key,
        rounds: group,
        youWins,
        rivalWins,
        draws: group.length - youWins - rivalWins,
        youAverage,
        rivalAverage,
        winner: decideBout(youWins, rivalWins, youAverage, rivalAverage),
        isFinal: period === "week" || periodKey(period, currentWeek) !== key,
      };
    });
}

/** Most weeks won takes it. Level on weeks, the better average score takes it. */
function decideBout(
  youWins: number,
  rivalWins: number,
  youAverage: number,
  rivalAverage: number,
): Winner {
  if (youWins !== rivalWins) {
    return youWins > rivalWins ? "you" : "rival";
  }
  if (Math.abs(youAverage - rivalAverage) < DRAW_MARGIN) {
    return "draw";
  }
  return youAverage > rivalAverage ? "you" : "rival";
}

export function currentStreak(
  rounds: Round[],
): { side: "you" | "rival"; weeks: number } | null {
  const decided = rounds.filter((round) => round.winner !== "void");
  const side = decided.at(-1)?.winner;
  if (side !== "you" && side !== "rival") {
    return null;
  }
  let weeks = 0;
  for (let index = decided.length - 1; index >= 0; index -= 1) {
    if (decided[index].winner !== side) {
      break;
    }
    weeks += 1;
  }
  return { side, weeks };
}

const GHOST_LAGS = [12, 8, 4] as const;

export interface Ghost {
  lagWeeks: number;
  cards: WeekCard[];
}

/**
 * The ghost is you, a few weeks ago: its card for this week is the card you really
 * earned back then. Returns null until there is enough history to raise one.
 */
export function summonGhost(cards: WeekCard[], currentWeek: string): Ghost | null {
  const usable = new Set(
    cards
      .filter((card) => card.status === "scored" || card.status === "no_show")
      .map((card) => card.week),
  );
  const lastWeek = addWeeks(currentWeek, -1);
  const lagWeeks = GHOST_LAGS.find((lag) => usable.has(addWeeks(lastWeek, -lag)));
  if (!lagWeeks) {
    return null;
  }
  return {
    lagWeeks,
    cards: cards.map((card) => ({ ...card, week: addWeeks(card.week, lagWeeks) })),
  };
}

function average(values: number[]): number {
  return (
    Math.round(
      (values.reduce((total, value) => total + value, 0) / values.length) * 10,
    ) / 10
  );
}
