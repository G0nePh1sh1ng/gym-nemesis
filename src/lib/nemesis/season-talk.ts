import type { ItemId, SeasonScore } from "./season";
import type { Heat } from "./trash-talk";

export interface SeasonTalk {
  speaker: "you" | "rival" | "judges";
  line: string;
}

type Facts = { loser: string; weeks: number; gap: number };
type Say = Record<Heat, (facts: Facts) => string>;

const times = (weeks: number) => (weeks === 1 ? "one week" : `${weeks} weeks`);

/** Keyed by whatever has cost the lifter behind the most points. */
const COSTLIEST: Partial<Record<ItemId, Say>> = {
  legs: {
    friendly: ({ loser, weeks }) =>
      `${times(weeks)} with no leg work, ${loser}. The squat rack asked if it did something wrong.`,
    spicy: ({ loser, weeks }) =>
      `${times(weeks)} with no leg work. You are not losing to me, ${loser}. You are losing to a staircase.`,
    unhinged: ({ loser, weeks }) =>
      `${times(weeks)} with no leg work. The leg press has your picture up, ${loser}. Under "missing".`,
  },
  workouts: {
    friendly: ({ loser, weeks }) =>
      `You came up short on workouts in ${times(weeks)}, ${loser}. You picked the goal. I was there.`,
    spicy: ({ loser, weeks }) =>
      `Short on workouts in ${times(weeks)}. The goal was not a suggestion, ${loser}.`,
    unhinged: ({ loser, weeks }) =>
      `Short on workouts in ${times(weeks)}. ${loser}, your gym bag has filed a missing person report.`,
  },
  volume: {
    friendly: ({ loser, weeks }) =>
      `Under your own normal volume in ${times(weeks)}, ${loser}. Normal was your idea.`,
    spicy: ({ loser, weeks }) =>
      `Below your own normal in ${times(weeks)}. Even your average is embarrassed, ${loser}.`,
    unhinged: ({ loser, weeks }) =>
      `Below normal in ${times(weeks)}. ${loser}, your old numbers have asked for a different owner.`,
  },
  effort: {
    friendly: ({ loser, weeks }) =>
      `Too many easy sets in ${times(weeks)}, ${loser}. You wrote the RPE down yourself. I respect the honesty.`,
    spicy: ({ loser, weeks }) =>
      `Too few hard sets in ${times(weeks)}. That was a warm-up with paperwork, ${loser}.`,
    unhinged: ({ loser, weeks }) =>
      `Too few hard sets in ${times(weeks)}. ${loser}, the bar thought you were just dusting it.`,
  },
  push: skipped("push"),
  pull: skipped("pull"),
  core: skipped("core"),
};

function skipped(area: string): Say {
  return {
    friendly: ({ loser, weeks }) =>
      `No ${area} work in ${times(weeks)}, ${loser}. It was on the list. We both signed the list.`,
    spicy: ({ loser, weeks }) =>
      `${times(weeks)} without ${area} work. Full marks for confidence, ${loser}. None for ${area}.`,
    unhinged: ({ loser, weeks }) =>
      `${times(weeks)} without ${area} work. ${loser}, half the gym thinks you are a rumor.`,
  };
}

const CLEAN: Say = {
  friendly: ({ loser, gap }) =>
    `${gap} ahead and you have barely put a foot wrong, ${loser}. Annoying, isn't it?`,
  spicy: ({ loser, gap }) =>
    `${gap} ahead. You did it all right, ${loser}. I did it more.`,
  unhinged: ({ loser, gap }) =>
    `${gap} ahead of a spotless season. ${loser}, I am the reason perfect needs a second place.`,
};

/** One line from whoever leads, about the thing that really cost the other the most. */
export function talkSeason(
  score: SeasonScore,
  names: { you: string; rival: string },
  heat: Heat,
): SeasonTalk | null {
  const closed = score.you.weeks.filter((week) => week.isClosed).length;
  if (score.phase === "upcoming" || score.phase === "checking" || closed === 0) {
    return null;
  }
  if (score.winner !== "you" && score.winner !== "rival") {
    return {
      speaker: "judges",
      line:
        score.phase === "final"
          ? "Level after all that. Nobody owes anything except an explanation."
          : "Dead level. One of you is about to find an extra gear or an excuse.",
    };
  }

  const behind = score.winner === "you" ? "rival" : "you";
  const costs = new Map<ItemId, { points: number; weeks: number }>();
  for (const item of score[behind].weeks
    .filter((week) => week.isClosed)
    .flatMap((week) => week.items)) {
    if (item.points < 0) {
      const known = costs.get(item.id) ?? { points: 0, weeks: 0 };
      costs.set(item.id, {
        points: known.points + item.points,
        weeks: known.weeks + 1,
      });
    }
  }
  const worst = [...costs].sort(([, a], [, b]) => a.points - b.points)[0];
  const say = (worst && COSTLIEST[worst[0]]) ?? CLEAN;
  return {
    speaker: score.winner,
    line: capitalize(
      say[heat]({
        loser: names[behind],
        weeks: worst?.[1].weeks ?? 0,
        gap: Math.abs(score.you.total - score.rival.total),
      }),
    ),
  };
}

function capitalize(text: string): string {
  return text[0].toUpperCase() + text.slice(1);
}
