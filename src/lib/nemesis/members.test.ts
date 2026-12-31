import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { HevyWorkout } from "@/lib/hevy/types";
import { ConnectionEndedError } from "@/lib/hevy/oauth";
import { ensureRival, latestWorkouts, syncMember } from "./members";
import { sampleWorkouts } from "./sample";
import { NemesisStore } from "./store";

const now = new Date("2026-12-29T12:00:00Z");

/** Serves each user's workouts by access token, as Hevy's events endpoint does. */
function fakeHevy(logs: Record<string, HevyWorkout[]>) {
  const refreshed: string[] = [];
  const revoked = new Set<string>();
  const fetchMock = vi.fn(async (input: URL | string, init?: RequestInit) => {
    const url = new URL(input);
    if (url.pathname === "/api/token") {
      const token = new URLSearchParams(String(init?.body)).get("refresh_token")!;
      const user = token.split(":")[0];
      if (revoked.has(user) || refreshed.includes(token)) {
        return Response.json({ error: "invalid_grant" }, { status: 400 });
      }
      refreshed.push(token);
      return Response.json({
        access_token: user,
        refresh_token: `${user}:${refreshed.length}`,
        expires_in: 3600,
      });
    }
    const user = new Headers(init?.headers)
      .get("authorization")!
      .replace("Bearer ", "");
    if (revoked.has(user) || !(user in logs)) {
      return new Response(null, { status: 401 });
    }
    const since = url.searchParams.get("since")!;
    const page = Number(url.searchParams.get("page"));
    const events = logs[user]
      .filter((workout) => workout.updated_at >= since)
      .toReversed()
      .map((workout) => ({ type: "updated", workout }));
    return Response.json({
      page,
      page_count: Math.ceil(events.length / 10),
      events: events.slice((page - 1) * 10, page * 10),
    });
  });
  vi.stubGlobal("fetch", fetchMock);
  return { fetchMock, refreshed, revoked };
}

describe("members", () => {
  let store: NemesisStore;

  beforeEach(() => {
    vi.stubEnv("APP_URL", "https://nemesis.example");
    vi.stubEnv("HEVY_CLIENT_ID", "id");
    vi.stubEnv("HEVY_CLIENT_SECRET", "secret");
    vi.stubEnv("SESSION_ENCRYPTION_KEY", Buffer.alloc(32, 3).toString("base64"));
    vi.useFakeTimers({ now, toFake: ["Date"] });
    store = new NemesisStore(":memory:");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  function join(userId: string, sharing = true, expiresIn = 3_600_000) {
    store.saveLogin(userId, {
      accessToken: userId,
      refreshToken: `${userId}:start`,
      expiresAt: Date.now() + expiresIn,
    });
    store.saveEntry(userId, {
      ringName: `Captain ${userId}`,
      timeZone: "UTC",
      weightClass: null,
      sharing,
      matching: true,
    });
  }

  it("reads a full history once, then only the recent part, with equal scores", async () => {
    const { fetchMock } = fakeHevy({ ann: sampleWorkouts("you", now) });
    join("ann");
    await syncMember(store, "ann", { now });
    const first = store.getCards("ann");
    const fullReads = fetchMock.mock.calls.length;
    expect(first).toHaveLength(75);

    await syncMember(store, "ann", { now });
    expect(fetchMock.mock.calls.length).toBe(fullReads);

    await syncMember(store, "ann", { now, force: true });
    expect(fetchMock.mock.calls.length - fullReads).toBeLessThan(fullReads / 3);
    expect(store.getCards("ann")).toEqual(first);
  });

  it("matches two people who agreed, once, and never the same pair again", async () => {
    fakeHevy({ ann: sampleWorkouts("you", now), bob: sampleWorkouts("rival", now) });
    join("ann");
    join("bob", false);
    await syncMember(store, "ann", { now });
    await syncMember(store, "bob", { now });
    ensureRival(store, "ann", now);
    expect(store.getRivalry("ann")).toBeNull();

    join("bob", true);
    ensureRival(store, "ann", now);
    expect(store.getRivalry("ann")?.rivalId).toBe("bob");
    expect(store.getRivalry("bob")?.rivalId).toBe("ann");

    store.stopSharing("bob");
    expect(store.getRivalry("ann")).toBeNull();
    join("bob", true);
    ensureRival(store, "ann", now);
    expect(store.getRivalry("ann")).toBeNull();
  });

  it("refreshes an expired token once when two syncs start together", async () => {
    const { refreshed } = fakeHevy({ ann: sampleWorkouts("you", now) });
    join("ann", true, -1);
    await Promise.all([
      syncMember(store, "ann", { now }),
      syncMember(store, "ann", { now, force: true }),
    ]);
    expect(refreshed).toEqual(["ann:start"]);
    expect(store.getTokens("ann")?.refreshToken).toBe("ann:1");
  });

  it("pauses a member Hevy refuses, and deletes them only after a week", async () => {
    const { revoked } = fakeHevy({
      ann: sampleWorkouts("you", now),
      bob: sampleWorkouts("rival", now),
    });
    join("ann");
    join("bob");
    await syncMember(store, "ann", { now });
    await syncMember(store, "bob", { now });
    ensureRival(store, "ann", now);
    const cards = store.getCards("bob");

    revoked.add("bob");
    const refused = () => syncMember(store, "bob", { now, force: true });
    await expect(refused()).rejects.toBeInstanceOf(ConnectionEndedError);
    expect(store.getMember("bob")?.lostAt).toBe(now.getTime());
    expect(store.getTokens("bob")).toBeNull();
    expect(store.getCards("bob")).toEqual(cards);
    await expect(refused()).rejects.toBeInstanceOf(ConnectionEndedError);

    // Signing in again picks up where it stopped.
    revoked.delete("bob");
    vi.setSystemTime(now.getTime() + 6 * 86_400_000);
    store.deleteLost();
    store.saveLogin("bob", {
      accessToken: "bob",
      refreshToken: "bob:new",
      expiresAt: Date.now() + 3_600_000,
    });
    await refused();
    expect(store.getRivalry("ann")?.rivalId).toBe("bob");

    store.markLost("bob");
    vi.setSystemTime(Date.now() + 7 * 86_400_000);
    store.deleteLost();
    expect(store.getMember("bob")).toBeNull();
    expect(store.getCards("bob")).toEqual([]);
    expect(store.getRivalry("ann")).toBeNull();
    expect(store.getMember("ann")).not.toBeNull();
  });

  it("keeps saved scores when Hevy is only having a bad day", async () => {
    fakeHevy({ ann: sampleWorkouts("you", now) });
    join("ann");
    await syncMember(store, "ann", { now });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 429 })),
    );
    await expect(syncMember(store, "ann", { now, force: true })).rejects.toThrow("429");
    expect(store.getCards("ann")).toHaveLength(75);

    // An unclear answer to a token refresh is not a refusal either.
    const unclear = [
      () => Promise.reject(new TypeError("fetch failed")),
      () => Promise.resolve(new Response("<html>", { status: 502 })),
      () =>
        Promise.resolve(Response.json({ error: "invalid_client" }, { status: 401 })),
    ];
    for (const answer of unclear) {
      join("ann", true, -1);
      vi.stubGlobal("fetch", vi.fn(answer));
      await expect(syncMember(store, "ann", { now, force: true })).rejects.not.toThrow(
        ConnectionEndedError,
      );
      expect(store.getMember("ann")?.lostAt).toBeNull();
      expect(store.getTokens("ann")?.refreshToken).toBe("ann:start");
    }
  });

  it("adds ratings to older cards once, without touching their scores", async () => {
    const { fetchMock } = fakeHevy({ ann: sampleWorkouts("you", now) });
    join("ann");
    await syncMember(store, "ann", { now });
    const full = store.getCards("ann");
    const old = full.map((card, index) => {
      const { ratings, tally, ...rest } = card;
      expect(ratings && tally).toBeTruthy();
      return index === 5 ? { ...rest, score: 1 } : rest;
    });
    store.saveSync("ann", {
      cards: old,
      profile: store.getMember("ann")!.profile!,
      firstWeek: store.getMember("ann")!.firstWeek,
    });
    // saveSync keeps rows it is not given, so check the ratings really went.
    expect(store.getCards("ann")[5].ratings).toBeUndefined();

    await syncMember(store, "ann", { now });
    expect(store.getCards("ann")[5]).toEqual({ ...full[5], score: 1 });
    expect(store.getCards("ann")[40]).toEqual(full[40]);
    const reads = fetchMock.mock.calls.length;
    await syncMember(store, "ann", { now });
    expect(fetchMock.mock.calls.length).toBe(reads);
  });

  it("uses the newest version of a workout and drops deleted ones", () => {
    const [first, second] = sampleWorkouts("you", now);
    const result = latestWorkouts([
      { type: "updated", workout: { ...first, title: "new" } },
      { type: "deleted", id: second.id },
      { type: "updated", workout: first },
      { type: "updated", workout: second },
    ]);
    expect(result.map((entry) => entry.title)).toEqual(["new"]);
  });
});
