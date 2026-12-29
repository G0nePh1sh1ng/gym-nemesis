import "server-only";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { seal, unseal } from "@/lib/hevy/crypto";
import type { HevyTokens } from "@/lib/hevy/oauth";
import type { MatchProfile, WeightClass } from "./matching";
import type { WeekCard } from "./score";

export interface Member {
  userId: string;
  ringName: string | null;
  timeZone: string;
  weightClass: WeightClass | null;
  /** True only after the member agreed to share weekly cards with a rival. */
  sharing: boolean;
  profile: MatchProfile | null;
  /** First week with any training in the synced history. */
  firstWeek: string | null;
  syncedAt: number;
}

export interface Rivalry {
  id: number;
  rivalId: string;
  sinceWeek: string;
}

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
`;

/**
 * Holds weekly score cards, never workouts. Deleting a member removes every row that
 * came from their Hevy account in one step.
 */
export class NemesisStore {
  private readonly db: DatabaseSync;

  constructor(path: string) {
    if (path !== ":memory:") {
      mkdirSync(dirname(resolve(path)), { recursive: true });
    }
    this.db = new DatabaseSync(path);
    this.db.exec(SCHEMA);
  }

  saveLogin(userId: string, tokens: HevyTokens): void {
    this.db
      .prepare(
        `INSERT INTO members (user_id, tokens) VALUES (?, ?)
         ON CONFLICT (user_id) DO UPDATE SET tokens = excluded.tokens`,
      )
      .run(userId, seal(JSON.stringify(tokens)));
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
    },
  ): void {
    this.db
      .prepare(
        `UPDATE members SET ring_name = ?, time_zone = ?, weight_class = ?,
         sharing_since = CASE WHEN ? THEN COALESCE(sharing_since, ?) END
         WHERE user_id = ?`,
      )
      .run(
        entry.ringName,
        entry.timeZone,
        entry.weightClass,
        entry.sharing ? 1 : 0,
        Date.now(),
        userId,
      );
  }

  stopSharing(userId: string): void {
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
        `SELECT id, since_week,
           CASE WHEN left_id = ?1 THEN right_id ELSE left_id END AS rival_id
         FROM rivalries WHERE ended = 0 AND (left_id = ?1 OR right_id = ?1)`,
      )
      .get(userId);
    return row
      ? {
          id: Number(row.id),
          rivalId: String(row.rival_id),
          sinceWeek: String(row.since_week),
        }
      : null;
  }

  /** Members who agreed to share, have no rival, and have not met this one before. */
  getCandidates(userId: string): Array<{ userId: string; profile: MatchProfile }> {
    return this.db
      .prepare(
        `SELECT user_id, profile FROM members m
         WHERE user_id <> ?1 AND sharing_since IS NOT NULL AND profile IS NOT NULL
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
  }

  deleteMember(userId: string): void {
    this.db.prepare("DELETE FROM members WHERE user_id = ?").run(userId);
    // Empties the write-ahead log, so deleted rows do not linger in it.
    this.db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  }

  private transaction(work: () => void): void {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      work();
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
}

function toMember(row: Record<string, unknown>): Member {
  return {
    userId: String(row.user_id),
    ringName: row.ring_name === null ? null : String(row.ring_name),
    timeZone: String(row.time_zone),
    weightClass: row.weight_class as WeightClass | null,
    sharing: row.sharing_since !== null,
    profile:
      row.profile === null ? null : (JSON.parse(String(row.profile)) as MatchProfile),
    firstWeek: row.first_week === null ? null : String(row.first_week),
    syncedAt: Number(row.synced_at),
  };
}

const globalStore = globalThis as { nemesisStore?: NemesisStore };

export function getStore(): NemesisStore {
  globalStore.nemesisStore ??= new NemesisStore(
    process.env.DATABASE_PATH?.trim() || "./data/nemesis.db",
  );
  return globalStore.nemesisStore;
}
