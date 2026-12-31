import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { defaultRules } from "./sample";
import { NemesisStore } from "./store";

const WEEK = "2026-12-28";
const TODAY = "2026-12-30";
const START = "2027-01-04";

let store: NemesisStore;

function add(target: NemesisStore, userId: string, matching = false) {
  target.saveLogin(userId, { accessToken: "a", refreshToken: "r", expiresAt: 0 });
  target.saveEntry(userId, {
    ringName: `Captain ${userId}`,
    timeZone: "UTC",
    weightClass: null,
    sharing: true,
    matching,
  });
}

beforeEach(() => {
  vi.stubEnv("SESSION_ENCRYPTION_KEY", Buffer.alloc(32, 3).toString("base64"));
  vi.useFakeTimers({ now: new Date(`${TODAY}T12:00:00Z`), toFake: ["Date"] });
  store = new NemesisStore(":memory:");
  for (const id of ["ann", "bob", "cat"]) add(store, id);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("invites", () => {
  const link = (userId: string) => {
    store.createInvite(userId);
    return store.getInvite(userId)!.token;
  };

  it("pairs the two people once, and then the link is spent", () => {
    const token = link("ann");
    expect(token).toMatch(/^[\w-]{43}$/);
    expect(store.findInviter(token)?.userId).toBe("ann");
    expect(store.acceptInvite("bob", token, WEEK)).toBe(true);
    expect(store.getRivalry("ann")).toMatchObject({ rivalId: "bob", invited: true });
    expect(store.acceptInvite("cat", token, WEEK)).toBe(false);
    expect(store.getInvite("ann")).toBeNull();
  });

  it("stops working when cancelled, replaced, a week old or no longer sharing", () => {
    const cancelled = link("ann");
    store.revokeInvite("ann");
    expect(store.acceptInvite("bob", cancelled, WEEK)).toBe(false);

    const replaced = link("ann");
    const current = link("ann");
    expect(store.findInviter(replaced)).toBeNull();
    expect(store.findInviter(current)).not.toBeNull();

    store.stopSharing("ann");
    expect(store.findInviter(current)).toBeNull();

    const old = link("bob");
    vi.setSystemTime(Date.now() + 7 * 86_400_000);
    expect(store.acceptInvite("cat", old, WEEK)).toBe(false);
    expect(store.getInvite("bob")).toBeNull();
  });

  it("refuses your own link and anyone who has a rival", () => {
    const token = link("ann");
    expect(store.acceptInvite("ann", token, WEEK)).toBe(false);
    store.startRivalry("bob", "cat", WEEK);
    expect(store.acceptInvite("bob", token, WEEK)).toBe(false);
    expect(store.getRivalry("ann")).toBeNull();
  });

  it("keeps someone who is inviting out of matching", () => {
    add(store, "ann", true);
    store.createInvite("ann");
    expect(store.getMember("ann")?.matching).toBe(false);
  });
});

describe("season rules", () => {
  const rules = defaultRules(START);
  const key = (userId: string) => store.getSeasons(userId).at(-1)!.pending!.key;

  beforeEach(() => store.startRivalry("ann", "bob", WEEK));

  it("counts only once the other lifter accepts exactly what was offered", () => {
    expect(store.offerRules("ann", rules, TODAY)).toBe(true);
    expect(store.offerRules("bob", rules, TODAY)).toBe(false);
    expect(store.acceptRules("ann", key("ann"), TODAY)).toBe("gone");
    expect(store.acceptRules("cat", key("ann"), TODAY)).toBe("gone");
    expect(store.acceptRules("bob", "other", TODAY)).toBe("gone");
    expect(store.getSeasons("bob")[0].versions).toEqual([]);

    expect(store.acceptRules("bob", key("bob"), TODAY)).toBe("accepted");
    expect(store.getSeasons("ann")).toMatchObject([
      { versions: [{ from: START, rules }], pending: null },
    ]);
  });

  it("changes a running season from next Monday, and only if both agree", () => {
    store.offerRules("ann", rules, TODAY);
    store.acceptRules("bob", key("bob"), TODAY);
    const later = "2027-01-13";
    const harder = { ...rules, workoutGoal: 5 };
    store.offerRules("bob", harder, later);
    expect(store.getSeasons("ann")[0].versions).toHaveLength(1);
    store.dropRules("ann", key("ann"));
    expect(store.getSeasons("ann")[0]).toMatchObject({ pending: null });
    expect(store.getSeasons("ann")[0].versions).toHaveLength(1);

    store.offerRules("bob", harder, later);
    expect(store.acceptRules("ann", key("ann"), later)).toBe("accepted");
    expect(store.getSeasons("ann")[0].versions).toEqual([
      { from: START, rules },
      { from: "2027-01-18", rules: harder },
    ]);
  });

  it("will not accept a start that has passed", () => {
    store.offerRules("ann", rules, TODAY);
    expect(store.acceptRules("bob", key("bob"), "2027-01-05")).toBe("late");
    store.dropRules("ann", key("ann"));
    expect(store.getSeasons("ann")).toEqual([]);
  });

  it("goes when the rivalry ends or either lifter leaves", () => {
    store.offerRules("ann", rules, TODAY);
    store.endRivalry("bob");
    store.startRivalry("ann", "cat", WEEK);
    expect(store.getSeasons("ann")).toEqual([]);
    store.offerRules("ann", rules, TODAY);
    store.deleteMember("cat");
    expect(store.getSeasons("ann")).toEqual([]);
  });
});

it("does not bring back someone who left when an older backup is restored", () => {
  const folder = mkdtempSync(join(tmpdir(), "nemesis-"));
  const path = join(folder, "live.db");
  const backup = join(folder, "backup.db");
  let live = new NemesisStore(path);
  for (const id of ["gone", "back", "stays"]) add(live, id);
  live.close();
  cpSync(path, backup);

  vi.setSystemTime(Date.now() + 60_000);
  live = new NemesisStore(path);
  live.deleteMember("gone");
  live.deleteMember("back");
  vi.setSystemTime(Date.now() + 60_000);
  add(live, "back");
  live.close();
  cpSync(path, join(folder, "newer.db"));

  const names = () => {
    const opened = new NemesisStore(path);
    const found = ["gone", "back", "stays"].filter((id) => opened.getMember(id));
    opened.close();
    return found;
  };
  expect(names()).toEqual(["back", "stays"]);
  cpSync(backup, path);
  expect(names()).toEqual(["stays"]);
  rmSync(folder, { recursive: true });
});

it("upgrades a database from before ratings, and asks before sharing more", () => {
  const folder = mkdtempSync(join(tmpdir(), "nemesis-"));
  const path = join(folder, "old.db");
  const old = new DatabaseSync(path);
  old.exec(`
    CREATE TABLE members (user_id TEXT PRIMARY KEY, tokens TEXT NOT NULL, ring_name TEXT,
      time_zone TEXT NOT NULL DEFAULT 'UTC', weight_class TEXT, sharing_since INTEGER,
      profile TEXT, first_week TEXT, synced_at INTEGER NOT NULL DEFAULT 0) STRICT;
    CREATE TABLE rivalries (id INTEGER PRIMARY KEY,
      left_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
      right_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
      since_week TEXT NOT NULL, ended INTEGER NOT NULL DEFAULT 0) STRICT;
    INSERT INTO members (user_id, tokens, ring_name, sharing_since) VALUES
      ('old', 'x', 'Captain Leg Day', 5), ('two', 'x', 'Big Last Rep', 5);
    INSERT INTO rivalries (left_id, right_id, since_week) VALUES ('old', 'two', '${WEEK}');
  `);
  old.close();
  for (let opened = 0; opened < 2; opened += 1) {
    const upgraded = new NemesisStore(path);
    expect(upgraded.getMember("old")).toMatchObject({
      ringName: "Captain Leg Day",
      sharing: true,
      sharesRatings: false,
      matching: true,
    });
    expect(upgraded.getRivalry("old")).toMatchObject({
      rivalId: "two",
      invited: false,
    });
    upgraded.close();
  }
  rmSync(folder, { recursive: true });
});
