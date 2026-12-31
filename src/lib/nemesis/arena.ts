import "server-only";
import { redirect } from "next/navigation";
import { isDemoMode } from "@/lib/hevy/config";
import { HevyApiError } from "@/lib/hevy/api-client";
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
import type { Ratings } from "./ratings";
import {
  SAMPLE_RIVAL,
  SAMPLE_WEEKS,
  SAMPLE_YOU,
  sampleSeasons,
  sampleWorkouts,
} from "./sample";
import { scoreWeeks, toSessions, type WeekCard } from "./score";
import {
  currentRules,
  isSeasonOpen,
  scoreSeason,
  type Season,
  type SeasonRules,
  type SeasonScore,
  type Side,
} from "./season";
import { talkSeason, type SeasonTalk } from "./season-talk";
import { getStore, LOST_DAYS, type Member, type NemesisStore } from "./store";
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

export interface SeasonView {
  /** Null until the first rules are accepted. */
  score: SeasonScore | null;
  rules: SeasonRules | null;
  pending: Season["pending"];
  talk: SeasonTalk | null;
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
  ratings: { you: Ratings | null; rival: Ratings | null };
  /** Who still has to agree to share ratings and seasons, if anyone. */
  unagreed: "you" | "rival" | null;
  /** Only set while facing a rival. */
  seasons: {
    open: SeasonView | null;
    last: SeasonView | null;
    today: string;
    /** Only lifters who know each other can type their own forfeit. */
    canType: boolean;
  } | null;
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

/** Null unless there is a rival and both have agreed to share what a season shows. */
export function getSeasonPartner(
  store: NemesisStore,
  member: Member,
): { rival: Member; canType: boolean } | null {
  const rivalry = store.getRivalry(member.userId);
  const rival = rivalry ? store.getMember(rivalry.rivalId) : null;
  return rivalry &&
    rival?.sharesRatings &&
    rival.lostAt === null &&
    member.sharesRatings
    ? { rival, canType: rivalry.invited }
    : null;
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
  store.deleteLost();
  let notice: string | null = null;
  try {
    await syncMember(store, member.userId, { now });
  } catch (error) {
    if (error instanceof ConnectionEndedError) {
      redirect("/connect?error=connection_lost");
    }
    console.error("Sync failed:", error instanceof Error ? error.message : "unknown");
    const isLimited = error instanceof HevyApiError && error.status === 429;
    const why = isLimited
      ? "Hevy is limiting how fast we can read right now."
      : "Hevy could not be reached just now.";
    notice =
      member.syncedAt > 0
        ? `${why} These are your last saved scores.`
        : `${why} Your workouts have not been read yet. Reload this page in ${isLimited ? "five minutes" : "a minute"}.`;
  }

  ensureRival(store, member.userId, now);
  let rivalry = store.getRivalry(member.userId);
  if (rivalry) {
    try {
      await syncMember(store, rivalry.rivalId, { now });
    } catch {
      // A rival's connection problem is theirs. Their saved cards still count, unless
      // Hevy refused the connection, which hides them until they sign in again.
    }
    rivalry = store.getRivalry(member.userId);
  }
  const rival = rivalry ? store.getMember(rivalry.rivalId) : null;
  const isRivalPaused = rival !== null && rival.lostAt !== null;
  if (isRivalPaused) {
    notice ??= `${rival.ringName} has lost their connection to Hevy, so the fight is paused. It picks up where it stopped if they reconnect within ${LOST_DAYS} days.`;
  }

  const side = (lifter: Member): Side => ({
    cards: store.getCards(lifter.userId),
    today: localDay(now, lifter.timeZone),
    syncedDay: localDay(new Date(lifter.syncedAt), lifter.timeZone),
  });
  // Read again, because the sync above changed when it was last synced.
  const you = side(store.getMember(member.userId) ?? member);
  const partner = getSeasonPartner(store, member);
  return assemble(query, {
    isSample: false,
    today: you.today,
    you: { name: member.ringName, cards: you.cards },
    rival:
      rivalry && rival?.sharing && rival.ringName && !isRivalPaused
        ? {
            name: rival.ringName,
            cards: store
              .getCards(rival.userId)
              .filter((card) => card.week >= rivalry.sinceWeek),
            since: rivalry.sinceWeek,
          }
        : null,
    unagreed: partner ? null : member.sharesRatings ? "rival" : "you",
    seasons: partner
      ? {
          list: store.getSeasons(member.userId),
          you,
          rival: side(partner.rival),
          canType: partner.canType,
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
  unagreed: "you" | "rival" | null;
  seasons: { list: Season[]; you: Side; rival: Side; canType: boolean } | null;
}

function sampleCorners(now: Date): Corners {
  const today = localDay(now, "UTC");
  const from = addWeeks(weekOf(today), -SAMPLE_WEEKS);
  const cards = (who: "you" | "rival") =>
    scoreWeeks(toSessions(sampleWorkouts(who, now), "UTC"), from, today);
  const you = cards("you");
  const rival = cards("rival");
  const side = (own: WeekCard[]): Side => ({ cards: own, today, syncedDay: today });
  return {
    isSample: true,
    today,
    you: { name: SAMPLE_YOU, cards: you },
    rival: { name: SAMPLE_RIVAL, cards: rival, since: from },
    unagreed: null,
    seasons: {
      list: sampleSeasons(today),
      you: side(you),
      rival: side(rival),
      canType: true,
    },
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
  const ratingsOf = (cards: WeekCard[] | undefined) =>
    cards?.findLast((card) => card.week <= currentWeek)?.ratings ?? null;
  const isVsRival = opponent === "rival" && corners.rival !== null;
  const unagreed = isVsRival ? corners.unagreed : null;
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
    ratings: {
      you: ratingsOf(corners.you.cards),
      rival: unagreed ? null : ratingsOf(opponentCards),
    },
    unagreed,
    seasons:
      isVsRival && corners.seasons
        ? viewSeasons(corners.seasons, query.heat, {
            you: corners.you.name,
            rival: rivalName,
          })
        : null,
  };
}

function viewSeasons(
  { list, you, rival, canType }: NonNullable<Corners["seasons"]>,
  heat: Heat,
  names: { you: string; rival: string },
): NonNullable<Arena["seasons"]> {
  const view = (season: Season | undefined): SeasonView | null => {
    if (!season) return null;
    const score = scoreSeason(season, you, rival);
    return {
      score,
      rules: currentRules(season),
      pending: season.pending,
      talk: score ? talkSeason(score, names, heat) : null,
    };
  };
  const isOpen = (season: Season) => isSeasonOpen(season, you.today);
  return {
    open: view(list.findLast(isOpen)),
    last: view(list.findLast((season) => !isOpen(season))),
    today: you.today,
    canType,
  };
}
