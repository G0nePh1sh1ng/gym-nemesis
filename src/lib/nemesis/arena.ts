import "server-only";
import { redirect } from "next/navigation";
import { isDemoMode } from "@/lib/hevy/config";
import { ConnectionEndedError } from "@/lib/hevy/oauth";
import { getSessionUserId } from "@/lib/hevy/session";
import { addWeeks, localDay, weekOf } from "./calendar";
import {
  buildBouts,
  buildRounds,
  currentStreak,
  summonGhost,
  type Bout,
  type Period,
  type Round,
} from "./fight";
import { ensureRival, syncMember } from "./members";
import { SAMPLE_RIVAL, SAMPLE_WEEKS, SAMPLE_YOU, sampleWorkouts } from "./sample";
import { scoreWeeks, toSessions, type WeekCard } from "./score";
import { getStore, type Member } from "./store";
import { HEATS, talkTrash, type Heat, type TrashTalk } from "./trash-talk";

export type Opponent = "rival" | "ghost";
type SearchParams = Record<string, string | string[] | undefined>;

export interface ArenaQuery {
  sample: boolean;
  vs: Opponent | null;
  period: Period;
  at: string | null;
  heat: Heat;
}

export interface Arena {
  isSample: boolean;
  you: string;
  rival: string;
  opponent: Opponent;
  /** Which opponents exist right now, for the switcher. */
  available: Opponent[];
  sharing: boolean;
  ghostLagWeeks: number | null;
  bout: Bout | null;
  previousKey: string | null;
  nextKey: string | null;
  talk: TrashTalk | null;
  rounds: Round[];
  live: { you: WeekCard; rival: WeekCard | null } | null;
  streak: ReturnType<typeof currentStreak>;
  notice: string | null;
}

export function parseArenaQuery(params: SearchParams): ArenaQuery {
  const one = (name: string) => {
    const value = params[name];
    return Array.isArray(value) ? value[0] : value;
  };
  const vs = one("vs");
  const period = one("period");
  const heat = HEATS.find((entry) => entry === one("heat"));
  return {
    sample: isDemoMode() || one("sample") === "1",
    vs: vs === "rival" || vs === "ghost" ? vs : null,
    period: period === "month" || period === "year" ? period : "week",
    at: one("at") ?? null,
    heat: heat ?? "spicy",
  };
}

export function arenaHref(
  path: "/arena" | "/api/card",
  query: ArenaQuery,
  change: Partial<ArenaQuery> = {},
): string {
  const next = { ...query, ...change };
  const params = new URLSearchParams();
  if (next.sample && !isDemoMode()) params.set("sample", "1");
  if (next.vs) params.set("vs", next.vs);
  params.set("period", next.period);
  if (next.at) params.set("at", next.at);
  params.set("heat", next.heat);
  return `${path}?${params}`;
}

export async function getCurrentMember(): Promise<Member | null> {
  if (isDemoMode()) {
    return null;
  }
  const userId = await getSessionUserId();
  return userId ? getStore().getMember(userId) : null;
}

/** Call after `connection()`, because the result depends on today's date. */
export async function loadArena(query: ArenaQuery): Promise<Arena> {
  const now = new Date();
  if (query.sample) {
    return assemble(query, sampleCorners(now));
  }

  const member = await getCurrentMember();
  if (!member) {
    redirect("/connect");
  }
  if (!member.ringName) {
    redirect("/join");
  }

  const store = getStore();
  let notice: string | null = null;
  try {
    await syncMember(store, member.userId, { now });
  } catch (error) {
    if (error instanceof ConnectionEndedError) {
      redirect("/connect?error=connection_ended");
    }
    console.error("Sync failed:", error instanceof Error ? error.message : "unknown");
    notice = "Hevy could not be reached just now, so these are your last saved scores.";
  }

  ensureRival(store, member.userId, now);
  let rivalry = store.getRivalry(member.userId);
  if (rivalry) {
    try {
      await syncMember(store, rivalry.rivalId, { now });
    } catch {
      // A rival's connection problem is theirs. Their saved cards still count, and if
      // Hevy ended their connection the rivalry is gone when it is read again.
    }
    rivalry = store.getRivalry(member.userId);
  }
  const rival = rivalry ? store.getMember(rivalry.rivalId) : null;

  return assemble(query, {
    isSample: false,
    today: localDay(now, member.timeZone),
    you: { name: member.ringName, cards: store.getCards(member.userId) },
    rival:
      rivalry && rival?.sharing && rival.ringName
        ? {
            name: rival.ringName,
            cards: store
              .getCards(rival.userId)
              .filter((card) => card.week >= rivalry.sinceWeek),
            since: rivalry.sinceWeek,
          }
        : null,
    sharing: member.sharing,
    notice,
  });
}

interface Corners {
  isSample: boolean;
  today: string;
  you: { name: string; cards: WeekCard[] };
  rival: { name: string; cards: WeekCard[]; since: string } | null;
  sharing: boolean;
  notice: string | null;
}

function sampleCorners(now: Date): Corners {
  const today = localDay(now, "UTC");
  const from = addWeeks(weekOf(today), -SAMPLE_WEEKS);
  const cards = (who: "you" | "rival") =>
    scoreWeeks(toSessions(sampleWorkouts(who, now), "UTC"), from, today);
  return {
    isSample: true,
    today,
    you: { name: SAMPLE_YOU, cards: cards("you") },
    rival: { name: SAMPLE_RIVAL, cards: cards("rival"), since: from },
    sharing: true,
    notice: null,
  };
}

function assemble(query: ArenaQuery, corners: Corners): Arena {
  const currentWeek = weekOf(corners.today);
  const ghost = summonGhost(corners.you.cards, currentWeek);
  const available: Opponent[] = [];
  if (corners.rival) available.push("rival");
  if (ghost) available.push("ghost");

  const roundsAgainst = (opponent: Opponent) =>
    opponent === "rival"
      ? buildRounds(
          corners.you.cards,
          corners.rival?.cards ?? [],
          currentWeek,
          corners.rival?.since,
        )
      : buildRounds(corners.you.cards, ghost?.cards ?? [], currentWeek);

  // A brand new rivalry has no finished week yet, so the ghost keeps the page alive.
  const hasFight = (opponent: Opponent) =>
    roundsAgainst(opponent).some((round) => round.winner !== "void");
  const opponent =
    query.vs && available.includes(query.vs)
      ? query.vs
      : (available.find(hasFight) ?? available[0] ?? "ghost");

  const rounds = roundsAgainst(opponent);
  const bouts = buildBouts(rounds, query.period, currentWeek);
  const found = bouts.findIndex((bout) => bout.key === query.at);
  const index = found >= 0 ? found : bouts.length - 1;
  const bout = bouts[index] ?? null;
  const rivalName =
    opponent === "rival" && corners.rival
      ? corners.rival.name
      : ghost
        ? `You, ${ghost.lagWeeks} weeks ago`
        : "Your ghost";

  const opponentCards = opponent === "rival" ? corners.rival?.cards : ghost?.cards;
  const liveYou = corners.you.cards.find((card) => card.week === currentWeek);
  return {
    isSample: corners.isSample,
    you: corners.you.name,
    rival: rivalName,
    opponent,
    available,
    sharing: corners.sharing,
    ghostLagWeeks: ghost?.lagWeeks ?? null,
    bout,
    previousKey: bouts[index - 1]?.key ?? null,
    nextKey: bouts[index + 1]?.key ?? null,
    talk: bout
      ? talkTrash(
          bout,
          {
            you: corners.you.name,
            rival: opponent === "ghost" ? "Past You" : rivalName,
          },
          { heat: query.heat, isGhost: opponent === "ghost" },
        )
      : null,
    rounds,
    live: liveYou
      ? {
          you: liveYou,
          rival: opponentCards?.find((card) => card.week === currentWeek) ?? null,
        }
      : null,
    streak: currentStreak(rounds),
    notice: corners.notice,
  };
}
