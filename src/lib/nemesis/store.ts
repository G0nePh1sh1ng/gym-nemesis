import "server-only";
import { createHash, randomBytes } from "node:crypto";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { seal, unseal } from "@/lib/hevy/crypto";
import type { HevyTokens } from "@/lib/hevy/oauth";
import type { MatchProfile, WeightClass } from "./matching";
import { addWeeks, weekOf } from "./calendar";
import type { WeekCard } from "./score";
import { isSeasonOpen, seasonEnd, type Season, type SeasonRules } from "./season";

export interface Member {
  userId: string;
  ringName: string | null;
  timeZone: string;
  weightClass: WeightClass | null;
  /** True only after the member agreed to share weekly cards with a rival. */
  sharing: boolean;
  /** True if they agreed to the current list, which added ratings and challenges. */
  sharesRatings: boolean;
  /** False when they only want a rival they invite themselves. */
  matching: boolean;
  profile: MatchProfile | null;
  /** First week with any training in the synced history. */
  firstWeek: string | null;
  syncedAt: number;
  /** When Hevy stopped accepting the connection, or null while it works. */
  lostAt: number | null;
}

export interface Rivalry {
  id: number;
  rivalId: string;
  sinceWeek: string;
  /** True when one invited the other, so they know each other. */
  invited: boolean;
}

export interface Invite {
  token: string;
  expiresAt: number;
}

/** Raise this whenever a rival gets to see something new, so everyone is asked again. */
const SHARE_TERMS = 2;
const INVITE_LIFE_MS = 7 * 86_400_000;
/**
 * Hevy answers a removed app and a refresh token that was already used in the same way.
 * So a refusal pauses a member, and only this long without a new sign-in deletes them.
 */
export const LOST_DAYS = 7;
/** The privacy page names this number too. */
const DELETION_LOG_DAYS = 90;
const DAY_MS = 86_400_000;

const SCHEMA = `
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA secure_delete = ON;
  CREATE TABLE IF NOT EXISTS members (
    user_id TEXT PRIMARY KEY,
    tokens TEXT NOT NULL,
    ring_name TEXT,
    time_zone TEXT NOT NULL DEFAULT 'UTC',
    weight_class TEXT,
    sharing_since INTEGER,
    profile TEXT,
    first_week TEXT,
    synced_at INTEGER NOT NULL DEFAULT 0
  ) STRICT;
  CREATE TABLE IF NOT EXISTS week_cards (
    user_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
    week TEXT NOT NULL,
    card TEXT NOT NULL,
    PRIMARY KEY (user_id, week)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS rivalries (
    id INTEGER PRIMARY KEY,
    left_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
    right_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
    since_week TEXT NOT NULL,
    ended INTEGER NOT NULL DEFAULT 0
  ) STRICT;
  CREATE TABLE IF NOT EXISTS seasons (
    id INTEGER PRIMARY KEY,
    rivalry_id INTEGER NOT NULL REFERENCES rivalries(id) ON DELETE CASCADE,
    versions TEXT NOT NULL DEFAULT '[]',
    pending TEXT,
    pending_by TEXT
  ) STRICT;
  CREATE TABLE IF NOT EXISTS invites (
    user_id TEXT PRIMARY KEY REFERENCES members(user_id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    token TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  ) STRICT;
`;

/** Columns added after the first release. Existing rows keep the default. */
const ADDED_COLUMNS = [
  ["members", "share_terms", "INTEGER NOT NULL DEFAULT 1"],
  ["members", "matching", "INTEGER NOT NULL DEFAULT 1"],
  ["rivalries", "invited", "INTEGER NOT NULL DEFAULT 0"],
  ["members", "lost_at", "INTEGER"],
  ["members", "connected_at", "INTEGER NOT NULL DEFAULT 0"],
] as const;

/**
 * Holds weekly score cards, never workouts. Deleting a member removes every row that
 * came from their Hevy account in one step.
 */
export class NemesisStore {
  private readonly db: DatabaseSync;
  /** Names who was deleted, by hash, so restoring a backup cannot bring them back. */
  private readonly deletionLog: string | null;

  constructor(path: string) {
    this.deletionLog = path === ":memory:" ? null : `${resolve(path)}.deleted`;
    if (path !== ":memory:") {
      mkdirSync(dirname(resolve(path)), { recursive: true });
    }
    this.db = new DatabaseSync(path);
    this.db.exec(SCHEMA);
    for (const [table, column, type] of ADDED_COLUMNS) {
      const columns = this.db.prepare(`PRAGMA table_info(${table})`).all();
      if (!columns.some((entry) => entry.name === column)) {
        this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
      }
    }
    this.repeatDeletions();
    this.deleteLost();
  }

  /** Throws if the database cannot be read. */
  check(): void {
    this.db.prepare("SELECT 1 FROM members LIMIT 1").get();
  }

  saveLogin(userId: string, tokens: HevyTokens): void {
    this.db
      .prepare(
        `INSERT INTO members (user_id, tokens, connected_at) VALUES (?, ?, ?)
         ON CONFLICT (user_id) DO UPDATE SET tokens = excluded.tokens,
         connected_at = excluded.connected_at, lost_at = NULL`,
      )
      .run(userId, seal(JSON.stringify(tokens)), Date.now());
  }

  /** Drops the tokens, which no longer work, and hides the member from their rival. */
  markLost(userId: string): void {
    this.db
      .prepare(
        "UPDATE members SET tokens = '', lost_at = COALESCE(lost_at, ?) WHERE user_id = ?",
      )
      .run(Date.now(), userId);
  }

  /** Deletes everyone who has been without a connection for too long. */
  deleteLost(): void {
    this.db
      .prepare("SELECT user_id FROM members WHERE lost_at <= ?")
      .all(Date.now() - LOST_DAYS * DAY_MS)
      .forEach((row) => this.deleteMember(String(row.user_id)));
  }

  getTokens(userId: string): HevyTokens | null {
    const row = this.db
      .prepare("SELECT tokens FROM members WHERE user_id = ?")
      .get(userId);
    const plain = row ? unseal(String(row.tokens)) : null;
    return plain ? (JSON.parse(plain) as HevyTokens) : null;
  }

  getMember(userId: string): Member | null {
    const row = this.db.prepare("SELECT * FROM members WHERE user_id = ?").get(userId);
    return row ? toMember(row) : null;
  }

  saveEntry(
    userId: string,
    entry: {
      ringName: string;
      timeZone: string;
      weightClass: WeightClass | null;
      sharing: boolean;
      matching: boolean;
    },
  ): void {
    this.db
      .prepare(
        `UPDATE members SET ring_name = ?, time_zone = ?, weight_class = ?,
         sharing_since = CASE WHEN ? THEN COALESCE(sharing_since, ?) END,
         matching = ?, share_terms = ?
         WHERE user_id = ?`,
      )
      .run(
        entry.ringName,
        entry.timeZone,
        entry.weightClass,
        entry.sharing ? 1 : 0,
        Date.now(),
        entry.matching ? 1 : 0,
        SHARE_TERMS,
        userId,
      );
    if (!entry.sharing) {
      this.stopSharing(userId);
    }
  }

  stopSharing(userId: string): void {
    this.revokeInvite(userId);
    this.db
      .prepare("UPDATE members SET sharing_since = NULL WHERE user_id = ?")
      .run(userId);
    this.endRivalry(userId);
  }

  saveSync(
    userId: string,
    sync: { cards: WeekCard[]; profile: MatchProfile; firstWeek: string | null },
  ): void {
    const insert = this.db.prepare(
      `INSERT INTO week_cards (user_id, week, card) VALUES (?, ?, ?)
       ON CONFLICT (user_id, week) DO UPDATE SET card = excluded.card`,
    );
    this.transaction(() => {
      for (const card of sync.cards) {
        insert.run(userId, card.week, JSON.stringify(card));
      }
      this.db
        .prepare(
          "UPDATE members SET profile = ?, first_week = ?, synced_at = ? WHERE user_id = ?",
        )
        .run(JSON.stringify(sync.profile), sync.firstWeek, Date.now(), userId);
    });
  }

  getCards(userId: string): WeekCard[] {
    return this.db
      .prepare("SELECT card FROM week_cards WHERE user_id = ? ORDER BY week")
      .all(userId)
      .map((row) => JSON.parse(String(row.card)) as WeekCard);
  }

  getRivalry(userId: string): Rivalry | null {
    const row = this.db
      .prepare(
        `SELECT id, since_week, invited,
           CASE WHEN left_id = ?1 THEN right_id ELSE left_id END AS rival_id
         FROM rivalries WHERE ended = 0 AND (left_id = ?1 OR right_id = ?1)`,
      )
      .get(userId);
    return row
      ? {
          id: Number(row.id),
          rivalId: String(row.rival_id),
          sinceWeek: String(row.since_week),
          invited: row.invited === 1,
        }
      : null;
  }

  /** Members who agreed to share, have no rival, and have not met this one before. */
  getCandidates(userId: string): Array<{ userId: string; profile: MatchProfile }> {
    return this.db
      .prepare(
        `SELECT user_id, profile FROM members m
         WHERE user_id <> ?1 AND sharing_since IS NOT NULL AND matching = 1 AND profile IS NOT NULL
           AND lost_at IS NULL
           AND ring_name IS NOT NULL
           AND NOT EXISTS (
             SELECT 1 FROM rivalries r
             WHERE (r.ended = 0 AND (r.left_id = m.user_id OR r.right_id = m.user_id))
                OR (r.left_id = ?1 AND r.right_id = m.user_id)
                OR (r.right_id = ?1 AND r.left_id = m.user_id)
           )
         ORDER BY user_id`,
      )
      .all(userId)
      .map((row) => ({
        userId: String(row.user_id),
        profile: JSON.parse(String(row.profile)) as MatchProfile,
      }));
  }

  startRivalry(leftId: string, rightId: string, sinceWeek: string): void {
    this.transaction(() => {
      if (this.getRivalry(leftId) || this.getRivalry(rightId)) {
        return;
      }
      this.db
        .prepare(
          "INSERT INTO rivalries (left_id, right_id, since_week) VALUES (?, ?, ?)",
        )
        .run(leftId, rightId, sinceWeek);
    });
  }

  endRivalry(userId: string): void {
    this.db
      .prepare(
        "UPDATE rivalries SET ended = 1 WHERE ended = 0 AND (left_id = ?1 OR right_id = ?1)",
      )
      .run(userId);
    this.db.exec(
      "DELETE FROM seasons WHERE rivalry_id IN (SELECT id FROM rivalries WHERE ended = 1)",
    );
  }

  /** Seasons of the current rivalry, oldest first. */
  getSeasons(userId: string): Season[] {
    const rivalry = this.getRivalry(userId);
    return rivalry
      ? this.db
          .prepare("SELECT * FROM seasons WHERE rivalry_id = ? ORDER BY id")
          .all(rivalry.id)
          .map((row) => ({
            id: Number(row.id),
            versions: JSON.parse(String(row.versions)) as Season["versions"],
            pending:
              row.pending === null
                ? null
                : {
                    rules: JSON.parse(String(row.pending)) as SeasonRules,
                    byYou: row.pending_by === userId,
                    key: hash(String(row.pending)),
                  },
          }))
      : [];
  }

  /**
   * Offers a new season, or a change to the one that is open. Nothing applies until
   * the other lifter accepts. One offer can wait at a time.
   */
  offerRules(userId: string, rules: SeasonRules, today: string): boolean {
    return this.transaction(() => {
      const rivalry = this.getRivalry(userId);
      const open = this.getSeasons(userId).findLast((season) =>
        isSeasonOpen(season, today),
      );
      if (!rivalry || open?.pending) {
        return false;
      }
      const pending = JSON.stringify(rules);
      if (open) {
        this.db
          .prepare("UPDATE seasons SET pending = ?, pending_by = ? WHERE id = ?")
          .run(pending, userId, open.id);
      } else {
        this.db
          .prepare(
            "INSERT INTO seasons (rivalry_id, pending, pending_by) VALUES (?, ?, ?)",
          )
          .run(rivalry.id, pending, userId);
      }
      return true;
    });
  }

  /**
   * Accepts the rules the lifter was shown, named by `key`. A change to a season that
   * has begun counts from next Monday, so points already fought for stay as they were.
   */
  acceptRules(
    userId: string,
    key: string,
    today: string,
  ): "accepted" | "gone" | "late" {
    return this.transaction(() => {
      const season = this.getSeasons(userId).find(
        (entry) => entry.pending && !entry.pending.byYou && entry.pending.key === key,
      );
      if (!season?.pending) {
        return "gone";
      }
      const { rules } = season.pending;
      const began = season.versions[0]?.rules.startDay;
      const hasBegun = began !== undefined && began <= today;
      if ((!hasBegun && rules.startDay < today) || seasonEnd(rules) < today) {
        return "late";
      }
      const versions = hasBegun
        ? [
            ...season.versions.filter((entry) => entry.from <= weekOf(today)),
            { from: addWeeks(weekOf(today), 1), rules },
          ]
        : [{ from: weekOf(rules.startDay), rules }];
      this.db
        .prepare(
          "UPDATE seasons SET versions = ?, pending = NULL, pending_by = NULL WHERE id = ?",
        )
        .run(JSON.stringify(versions), season.id);
      return "accepted";
    });
  }

  /** Either lifter can turn down or take back rules that were never accepted. */
  dropRules(userId: string, key: string): void {
    this.transaction(() => {
      const season = this.getSeasons(userId).find(
        (entry) => entry.pending?.key === key,
      );
      if (season) {
        this.db
          .prepare(
            season.versions.length > 0
              ? "UPDATE seasons SET pending = NULL, pending_by = NULL WHERE id = ?"
              : "DELETE FROM seasons WHERE id = ?",
          )
          .run(season.id);
      }
    });
  }

  /** Replaces any earlier link and stops matching, so the place is kept free. */
  createInvite(userId: string): void {
    const token = randomBytes(32).toString("base64url");
    this.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO invites (user_id, token_hash, token, expires_at)
           VALUES (?, ?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET
           token_hash = excluded.token_hash, token = excluded.token,
           expires_at = excluded.expires_at`,
        )
        .run(userId, hash(token), seal(token), Date.now() + INVITE_LIFE_MS);
      this.db.prepare("UPDATE members SET matching = 0 WHERE user_id = ?").run(userId);
    });
  }

  getInvite(userId: string): Invite | null {
    const row = this.db
      .prepare("SELECT token, expires_at FROM invites WHERE user_id = ?")
      .get(userId);
    const token = row ? unseal(String(row.token)) : null;
    return row && token && Number(row.expires_at) > Date.now()
      ? { token, expiresAt: Number(row.expires_at) }
      : null;
  }

  revokeInvite(userId: string): void {
    this.db.prepare("DELETE FROM invites WHERE user_id = ?").run(userId);
  }

  /** The member behind a link that still works, if they still share and are free. */
  findInviter(token: string): Member | null {
    const row = this.db
      .prepare("SELECT user_id FROM invites WHERE token_hash = ? AND expires_at > ?")
      .get(hash(token), Date.now());
    const member = row ? this.getMember(String(row.user_id)) : null;
    return member?.sharing &&
      member.sharesRatings &&
      member.lostAt === null &&
      !this.getRivalry(member.userId)
      ? member
      : null;
  }

  /** Accepting is the guest's agreement to share, and uses up the link. */
  acceptInvite(userId: string, token: string, sinceWeek: string): boolean {
    return this.transaction(() => {
      const inviter = this.findInviter(token);
      if (!inviter || inviter.userId === userId || this.getRivalry(userId)) {
        return false;
      }
      this.db
        .prepare(
          `UPDATE members SET sharing_since = COALESCE(sharing_since, ?),
           share_terms = ?, matching = 0 WHERE user_id = ?`,
        )
        .run(Date.now(), SHARE_TERMS, userId);
      this.db
        .prepare(
          `INSERT INTO rivalries (left_id, right_id, since_week, invited)
           VALUES (?, ?, ?, 1)`,
        )
        .run(inviter.userId, userId, sinceWeek);
      this.revokeInvite(inviter.userId);
      this.revokeInvite(userId);
      return true;
    });
  }

  deleteMember(userId: string): void {
    // Written first, so a crash in between still ends with the member deleted.
    if (this.deletionLog) {
      appendFileSync(this.deletionLog, `${Date.now()} ${hash(userId)}\n`);
    }
    this.db.prepare("DELETE FROM members WHERE user_id = ?").run(userId);
    // Empties the write-ahead log, so deleted rows do not linger in it.
    this.db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  }

  /** After a restored backup, deletes again whoever left since it was made. */
  private repeatDeletions(): void {
    if (!this.deletionLog || !existsSync(this.deletionLog)) {
      return;
    }
    const deletedAt = new Map<string, number>();
    const lines = readFileSync(this.deletionLog, "utf8").split("\n").filter(Boolean);
    // No backup is kept nearly this long, so older entries have done their job.
    const recent = lines.filter(
      (line) =>
        Date.now() - Number(line.split(" ")[0]) < DELETION_LOG_DAYS * 86_400_000,
    );
    if (recent.length < lines.length) {
      writeFileSync(this.deletionLog, recent.map((line) => `${line}\n`).join(""));
    }
    for (const line of recent) {
      const [time, key] = line.split(" ");
      deletedAt.set(key, Number(time));
    }
    const members = this.db.prepare("SELECT user_id, connected_at FROM members").all();
    for (const { user_id, connected_at } of members) {
      const time = deletedAt.get(hash(String(user_id)));
      // Someone who signed in again after leaving is a member again.
      if (time !== undefined && Number(connected_at) <= time) {
        this.db.prepare("DELETE FROM members WHERE user_id = ?").run(user_id);
      }
    }
  }

  close(): void {
    this.db.close();
  }

  private transaction<T>(work: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
}

/** Links are looked up by hash, so the lookup never compares the secret itself. */
function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function toMember(row: Record<string, unknown>): Member {
  return {
    userId: String(row.user_id),
    ringName: row.ring_name === null ? null : String(row.ring_name),
    timeZone: String(row.time_zone),
    weightClass: row.weight_class as WeightClass | null,
    sharing: row.sharing_since !== null,
    sharesRatings: row.sharing_since !== null && Number(row.share_terms) >= SHARE_TERMS,
    matching: row.matching === 1,
    profile:
      row.profile === null ? null : (JSON.parse(String(row.profile)) as MatchProfile),
    firstWeek: row.first_week === null ? null : String(row.first_week),
    syncedAt: Number(row.synced_at),
    lostAt: row.lost_at === null ? null : Number(row.lost_at),
  };
}

const globalStore = globalThis as { nemesisStore?: NemesisStore };

export function getStore(): NemesisStore {
  if (!globalStore.nemesisStore) {
    const store = new NemesisStore(
      process.env.DATABASE_PATH?.trim() || "./data/nemesis.db",
    );
    process.once("exit", () => store.close());
    globalStore.nemesisStore = store;
  }
  return globalStore.nemesisStore;
}
