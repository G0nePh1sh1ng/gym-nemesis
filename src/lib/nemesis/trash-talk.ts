import type { Bout, Round } from "./fight";
import type { WeekCard } from "./score";

export const HEATS = ["friendly", "spicy", "unhinged"] as const;
export type Heat = (typeof HEATS)[number];

export interface TrashTalk {
  headline: string;
  /** Said by the winner, to the loser. */
  lines: string[];
  /** Offered to the loser, free of charge. */
  excuse: string | null;
}

interface Corner {
  name: string;
  cards: WeekCard[];
  wins: number;
  average: number;
}

interface Scene {
  winner: Corner;
  loser: Corner;
  bout: Bout;
  isGhost: boolean;
  /** The ghost won, so past you is talking. */
  ghostSpeaks: boolean;
}

/**
 * Every joke is about something the log really shows. A line only enters the pool
 * when its fact is true, and no line mentions bodies, injuries, food or weight.
 */
interface Line {
  when: (scene: Scene) => boolean;
  say: Record<Heat, (scene: Scene) => string>;
}

const total = (corner: Corner, pick: (card: WeekCard) => number) =>
  corner.cards.reduce((sum, card) => sum + pick(card), 0);
const sessions = (corner: Corner) => total(corner, (card) => card.sessions);
const noShows = (corner: Corner) =>
  corner.cards.filter((card) => card.status === "no_show").length;
const gap = (scene: Scene) =>
  Math.round((scene.winner.average - scene.loser.average) * 10) / 10;
const count = (value: number, noun: string) =>
  `${value} ${noun}${value === 1 ? "" : "s"}`;
const bestLift = (corner: Corner) =>
  corner.cards
    .flatMap((card) => (card.topLift ? [card.topLift] : []))
    .sort((left, right) => right.changePct - left.changePct)[0];
const liftName = (title: string) => title.replace(/\s*\(.*\)\s*$/, "").toLowerCase();
const usual = (corner: Corner) =>
  Math.round(total(corner, (card) => card.usualSessions));

const LINES: Line[] = [
  {
    when: ({ loser, bout }) => bout.period === "week" && noShows(loser) > 0,
    say: {
      friendly: () =>
        "Zero workouts logged. I warmed up, looked around and won by standing there.",
      spicy: () =>
        "Zero workouts. I have had tougher competition from a wet floor sign.",
      unhinged: () =>
        "Zero workouts. The bar asked about you. I told it you moved to a farm upstate.",
    },
  },
  {
    when: ({ loser, bout }) => bout.period !== "week" && noShows(loser) > 0,
    say: {
      friendly: ({ loser }) =>
        `You skipped ${count(noShows(loser), "whole week")}. I sent the gym a thank-you card.`,
      spicy: ({ loser }) =>
        `${count(noShows(loser), "week")} with nothing logged. Your gym membership is a subscription to guilt.`,
      unhinged: ({ loser }) =>
        `${count(noShows(loser), "week")} missing. I filed a report. They asked for a recent photo of you at the gym and nobody had one.`,
    },
  },
  {
    when: ({ loser }) =>
      sessions(loser) > 0 && !loser.cards.some((card) => card.trainedLegs),
    say: {
      friendly: ({ loser }) =>
        `${count(sessions(loser), "workout")} and not one leg day. I am sure they are down there somewhere.`,
      spicy: ({ loser }) =>
        `${count(sessions(loser), "workout")}, no legs. Bold of you to walk away from this.`,
      unhinged: ({ loser }) =>
        `${count(sessions(loser), "workout")} and your legs were left on read for all of them. They have started a group chat without you.`,
    },
  },
  {
    when: ({ winner }) => (bestLift(winner)?.changePct ?? 0) >= 2,
    say: {
      friendly: ({ winner }) => {
        const lift = bestLift(winner)!;
        return `My ${liftName(lift.title)} is up ${lift.changePct}% on my normal. Just thought you would want to know. Repeatedly.`;
      },
      spicy: ({ winner }) => {
        const lift = bestLift(winner)!;
        return `${lift.changePct}% over my usual ${liftName(lift.title)}. I would explain how, but you would have to write it down, and we both know how you log.`;
      },
      unhinged: ({ winner }) => {
        const lift = bestLift(winner)!;
        return `My ${liftName(lift.title)} went up ${lift.changePct}%. I am having the number engraved on a small brass plaque. It will hang over your favorite bench.`;
      },
    },
  },
  {
    when: ({ loser }) => {
      const lift = bestLift(loser);
      return lift !== undefined && lift.changePct < 0;
    },
    say: {
      friendly: ({ loser }) => {
        const lift = bestLift(loser)!;
        return `Your best lift was ${liftName(lift.title)}, ${Math.abs(lift.changePct)}% under your normal. That was the good one.`;
      },
      spicy: ({ loser }) => {
        const lift = bestLift(loser)!;
        return `Your strongest showing was ${liftName(lift.title)} at ${Math.abs(lift.changePct)}% below normal. Strongest is doing a lot of work there. More than you did.`;
      },
      unhinged: ({ loser }) => {
        const lift = bestLift(loser)!;
        return `${liftName(lift.title)}, down ${Math.abs(lift.changePct)}%, was your highlight. They will not be using it in the documentary.`;
      },
    },
  },
  {
    when: ({ loser }) =>
      sessions(loser) > 0 &&
      sessions(loser) <= Math.min(usual(loser) - 1, usual(loser) * 0.85),
    say: {
      friendly: ({ loser }) =>
        `You usually manage about ${usual(loser)} workouts. This time, ${sessions(loser)}. The other ${usual(loser) - sessions(loser)} say hi.`,
      spicy: ({ loser }) =>
        `${sessions(loser)} out of your usual ${usual(loser)} workouts. You lost to me and to your own calendar.`,
      unhinged: ({ loser }) =>
        `${sessions(loser)} of ${usual(loser)} workouts. I held a small service for the ones we lost. You were late to that too.`,
    },
  },
  {
    when: ({ winner, loser }) =>
      sessions(loser) > sessions(winner) && sessions(winner) > 0,
    say: {
      friendly: ({ winner, loser }) =>
        `You trained ${sessions(loser)} times, I trained ${sessions(winner)}, and I still won. Efficient of me.`,
      spicy: ({ winner, loser }) =>
        `You needed ${count(sessions(loser), "workout")} to lose to ${sessions(winner)} of mine. That is commitment to the bit.`,
      unhinged: ({ winner, loser }) =>
        `${sessions(loser)} workouts to my ${sessions(winner)}, and you lost. Scientists have asked to study the drive home.`,
    },
  },
  {
    when: (scene) => gap(scene) >= 15,
    say: {
      friendly: (scene) =>
        `${gap(scene)} points clear. I checked the math twice, once for fun.`,
      spicy: (scene) =>
        `${gap(scene)} points. You lost this one from another zip code.`,
      unhinged: (scene) =>
        `${gap(scene)} points. From up here you look like a rounding error with a shaker bottle.`,
    },
  },
  {
    when: (scene) => gap(scene) < 5 && gap(scene) > 0,
    say: {
      friendly: (scene) =>
        `Only ${gap(scene)} points in it. One more set would have done it. One.`,
      spicy: (scene) =>
        `${gap(scene)} points. You lost by roughly the set you called "basically done".`,
      unhinged: (scene) =>
        `${gap(scene)} points. Think of the one set you skipped. Think of it at 3 a.m. It thinks of you.`,
    },
  },
  {
    when: ({ bout, winner }) => bout.period !== "week" && winner.wins >= 2,
    say: {
      friendly: ({ bout, winner, loser }) =>
        `${winner.wins} to ${loser.wins} over ${bout.label}. I am keeping the belt somewhere you can see it.`,
      spicy: ({ bout, winner, loser }) =>
        `${bout.label}: ${winner.wins} to ${loser.wins}. At this point I am less your nemesis and more your landlord.`,
      unhinged: ({ bout, winner, loser }) =>
        `${bout.label} ${bout.isFinal ? "finished" : "stands at"} ${winner.wins} to ${loser.wins}. Historians will call it a period of great unrest. Mostly you, resting.`,
    },
  },
  {
    when: ({ ghostSpeaks }) => ghostSpeaks,
    say: {
      friendly: () =>
        "You had weeks to get ahead of me, and I have not trained since. I am in the past.",
      spicy: () =>
        "I am you with less experience and older shoes, and I am still winning.",
      unhinged: () =>
        "You are being haunted by someone who thought your current numbers would be higher. I had such plans for us.",
    },
  },
  {
    when: ({ isGhost, ghostSpeaks }) => isGhost && !ghostSpeaks,
    say: {
      friendly: () => "I beat my past self, who had every chance to see this coming.",
      spicy: () => "Past me called, asking for the excuses back.",
      unhinged: () =>
        "I have defeated my own ghost. Legally I believe I now own the gym.",
    },
  },
  {
    when: () => true,
    say: {
      friendly: ({ winner, loser }) =>
        `${winner.average} to ${loser.average}. Good effort. Please do it again, exactly like that.`,
      spicy: ({ winner, loser }) =>
        `${winner.average} to ${loser.average}. I would say good game, but I would like to stay honest.`,
      unhinged: ({ winner, loser }) =>
        `${winner.average} to ${loser.average}. I have had it printed on a towel. I will be leaving it on your machine.`,
    },
  },
];

/** For lifters without a first fight yet. The facts are this week's, like everywhere else. */
export function talkBeforeFight(card: WeekCard | null, heat: Heat): string[] {
  const done = card?.sessions ?? 0;
  if (done === 0) {
    return {
      friendly: [
        "Nothing logged this week. I am not worried about you, and that should worry you.",
      ],
      spicy: [
        "Nothing logged this week. I have been matched against an empty chair, and the chair has better posture.",
      ],
      unhinged: [
        "Nothing logged this week. I have written your retirement speech and I am stuck, because it needs a verb.",
      ],
    }[heat];
  }
  const sets = count(card!.sets, "set");
  const workouts = count(done, "workout");
  return {
    friendly: [
      `${workouts} and ${sets} this week. A lovely start. I will be needing a month of that.`,
    ],
    spicy: [
      `${workouts}, ${sets}. I have seen longer commitments to a parking space. Come back when you have a normal for me to ruin.`,
    ],
    unhinged: [
      `${workouts} and ${sets}. I wrote your name on my mirror in chalk. I am leaving room for the losses.`,
    ],
  }[heat];
}

const EXCUSES = [
  "The plates in this gym are heavier than normal plates. Everyone says so.",
  "Somebody was curling in the squat rack and I am a polite person.",
  "It was a strategic deload. The strategy is private.",
  "Mercury was in the smith machine.",
  "My headphones died, and so did my will to continue.",
  "I was letting you win so you would keep coming back.",
  "I did the workout. I did it in my heart.",
  "The app must have missed the really good set.",
];

export function talkTrash(
  bout: Bout,
  names: { you: string; rival: string },
  options: { heat: Heat; isGhost: boolean },
): TrashTalk {
  if (bout.winner === "draw" || bout.winner === "void") {
    return {
      headline: bout.isFinal
        ? "Nobody wins. Everybody is annoyed."
        : "Dead level. Somebody blink.",
      lines: [
        bout.isFinal
          ? `${bout.youAverage} to ${bout.rivalAverage}. The judges have gone home and taken the belt with them.`
          : `${bout.youAverage} to ${bout.rivalAverage} on average. The belt is in a locker and nobody has the code.`,
      ],
      excuse: null,
    };
  }

  const you: Corner = {
    name: names.you,
    cards: bout.rounds.map((round) => round.you),
    wins: bout.youWins,
    average: bout.youAverage,
  };
  const rival: Corner = {
    name: names.rival,
    cards: bout.rounds.map((round) => round.rival),
    wins: bout.rivalWins,
    average: bout.rivalAverage,
  };
  const youWon = bout.winner === "you";
  const scene: Scene = {
    winner: youWon ? you : rival,
    loser: youWon ? rival : you,
    bout,
    isGhost: options.isGhost,
    ghostSpeaks: options.isGhost && !youWon,
  };

  const random = seededRandom(`${bout.period}:${bout.key}:${names.you}:${names.rival}`);
  const eligible = LINES.slice(0, -1).filter((line) => line.when(scene));
  const picked = shuffle(eligible, random).slice(0, 3);
  if (picked.length < 2) {
    picked.push(LINES[LINES.length - 1]);
  }

  return {
    headline: headline(scene),
    lines: picked.map((line) => line.say[options.heat](scene)),
    excuse: EXCUSES[Math.floor(random() * EXCUSES.length)],
  };
}

function headline(scene: Scene): string {
  const { winner, loser, bout } = scene;
  if (bout.period === "week" && noShows(loser) > 0) {
    return `${winner.name} wins. ${loser.name} did not turn up.`;
  }
  const size = gap(scene);
  const verb =
    size >= 25
      ? "flattens"
      : size >= 12
        ? "beats"
        : size >= 4
          ? "edges out"
          : "scrapes past";
  const open = bout.isFinal ? "" : " so far";
  return `${winner.name} ${verb} ${loser.name}${open}`;
}

/** A plain sentence saying what decided a week, for the round-by-round list. */
export function decidingFactor(round: Round): string {
  if (round.winner === "void") {
    return "Not scored. Someone was still setting a baseline.";
  }
  if (round.you.status === "no_show" && round.rival.status === "no_show") {
    return "Nobody trained. Shame is shared.";
  }
  if (round.you.status === "no_show" || round.rival.status === "no_show") {
    return "Decided by one person turning up.";
  }
  if (round.winner === "draw") {
    return "Too close to call.";
  }
  const parts = [
    {
      label: "Strength against own normal",
      gap: (round.you.strength - round.rival.strength) * 2,
    },
    { label: "Work done", gap: round.you.work - round.rival.work },
    { label: "Turning up", gap: round.you.showUp - round.rival.showUp },
  ];
  const direction = round.winner === "you" ? 1 : -1;
  parts.sort((left, right) => (right.gap - left.gap) * direction);
  return `${parts[0].label} decided it.`;
}

/** Stable per bout, so a report reads the same every time it is opened. */
function seededRandom(seed: string): () => number {
  let state = 2166136261;
  for (const character of seed) {
    state = Math.imul(state ^ character.charCodeAt(0), 16777619);
  }
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}
