import "server-only";
import { HevyApiError, syncWorkoutEvents } from "@/lib/hevy/api-client";
import { ConnectionEndedError, refreshTokens } from "@/lib/hevy/oauth";
import type { HevyWorkout, WorkoutEvent } from "@/lib/hevy/types";
import { addWeeks, localDay, weekOf } from "./calendar";
import { buildMatchProfile, findNemesis } from "./matching";
import { RATING_WEEKS } from "./ratings";
import { scoreWeeks, toSessions } from "./score";
import type { NemesisStore } from "./store";

/** A year of fights, plus the oldest ghost, plus that ghost's own baseline. */
const HISTORY_WEEKS = 74;
const PROFILE_WEEKS = 12;
const FRESH_FOR_MS = 10 * 60_000;
const REFRESH_EARLY_MS = 2 * 60_000;

const inFlight = new Map<string, Promise<void>>();

/**
 * Brings a member's score cards up to date. Workouts are read, scored and dropped.
 * Throws ConnectionEndedError if Hevy no longer accepts the connection. The member is
 * then paused, not deleted, because Hevy's answer does not say why.
 */
export function syncMember(
  store: NemesisStore,
  userId: string,
  options: { force?: boolean; now?: Date } = {},
): Promise<void> {
  // One sync per member at a time, because a refresh token only works once.
  const running = inFlight.get(userId);
  if (running) {
    return running;
  }
  const work = runSync(store, userId, options).finally(() => inFlight.delete(userId));
  inFlight.set(userId, work);
  return work;
}

async function runSync(
  store: NemesisStore,
  userId: string,
  { force = false, now = new Date() }: { force?: boolean; now?: Date },
): Promise<void> {
  const member = store.getMember(userId);
  if (!member?.ringName) {
    return;
  }
  if (member.lostAt !== null) {
    throw new ConnectionEndedError();
  }
  const stored = store.getCards(userId);
  const today = localDay(now, member.timeZone);
  const thisWeek = weekOf(today);
  const oldest = addWeeks(thisWeek, -HISTORY_WEEKS);
  // Cards saved before ratings existed get them added once, from the full history.
  const lacksRatings = stored.some((card) => card.week >= oldest && !card.ratings);
  if (!force && !lacksRatings && now.getTime() - member.syncedAt < FRESH_FOR_MS) {
    return;
  }

  const lastStored = stored.at(-1)?.week;
  // Weeks before last week are final. Later edits in Hevy do not rewrite old fights.
  const firstToScore = lastStored
    ? [addWeeks(thisWeek, -1), lastStored].sort()[0]
    : oldest;
  const readFrom =
    lastStored && !lacksRatings
      ? [
          addWeeks(firstToScore, -RATING_WEEKS),
          addWeeks(thisWeek, -PROFILE_WEEKS),
        ].sort()[0]
      : oldest;

  const workouts = await readWorkouts(store, userId, readFrom);
  const sessions = toSessions(workouts, member.timeZone).filter(
    (session) => session.week >= readFrom && session.day <= today,
  );
  const firstWeek = member.firstWeek ?? sessions[0]?.week ?? null;

  const finished = new Map(
    stored.filter((card) => card.week < firstToScore).map((card) => [card.week, card]),
  );
  store.saveSync(userId, {
    cards: scoreWeeks(
      sessions,
      lacksRatings ? oldest : firstToScore,
      today,
      firstWeek ?? undefined,
    ).map((card) => {
      const { ratings, tally } = card;
      const old = finished.get(card.week);
      return old ? { ...old, ratings, tally } : card;
    }),
    profile: buildMatchProfile(sessions, today, member.weightClass),
    firstWeek,
  });
}

async function readWorkouts(
  store: NemesisStore,
  userId: string,
  since: string,
): Promise<HevyWorkout[]> {
  // A day early, so no time zone can push a Monday workout out of range.
  const from = new Date(Date.parse(`${since}T00:00:00Z`) - 86_400_000).toISOString();
  const read = async (force: boolean) =>
    (await syncWorkoutEvents(await getAccessToken(store, userId, force), from)).events;

  try {
    return latestWorkouts(await read(false));
  } catch (error) {
    if (error instanceof HevyApiError && error.status === 401) {
      return latestWorkouts(await read(true));
    }
    throw error;
  }
}

/** Events arrive newest first, so the first mention of a workout is the current one. */
export function latestWorkouts(events: WorkoutEvent[]): HevyWorkout[] {
  const seen = new Set<string>();
  const workouts: HevyWorkout[] = [];
  for (const event of events) {
    const id = event.type === "updated" ? event.workout.id : event.id;
    if (seen.has(id)) {
      continue;
    }
    seen.add(id);
    if (event.type === "updated") {
      workouts.push(event.workout);
    }
  }
  return workouts;
}

async function getAccessToken(
  store: NemesisStore,
  userId: string,
  force: boolean,
): Promise<string> {
  const tokens = store.getTokens(userId);
  if (!tokens) {
    throw new Error("The saved Hevy connection could not be read. Connect again.");
  }
  if (!force && tokens.expiresAt - Date.now() > REFRESH_EARLY_MS) {
    return tokens.accessToken;
  }
  try {
    const fresh = await refreshTokens(tokens.refreshToken);
    store.saveLogin(userId, fresh);
    return fresh.accessToken;
  } catch (error) {
    if (error instanceof ConnectionEndedError) {
      store.markLost(userId);
    }
    throw error;
  }
}

/** Pairs a member with the closest free lifter. Both must have agreed to share. */
export function ensureRival(
  store: NemesisStore,
  userId: string,
  now = new Date(),
): void {
  const member = store.getMember(userId);
  if (
    !member?.sharing ||
    !member.matching ||
    !member.profile ||
    member.lostAt !== null ||
    store.getRivalry(userId)
  ) {
    return;
  }
  const match = findNemesis(member.profile, store.getCandidates(userId));
  if (match) {
    store.startRivalry(userId, match.userId, weekOf(localDay(now, member.timeZone)));
  }
}
