import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Pool } from "pg";
import type { AvatarPresence, FurnitureEditPresence, GoalProposal, RoomMember, RoomMessage, SharedFurniture } from "./contracts";
import type { RoomTemplate } from "../../game/world";

export type StoredMember = Omit<RoomMember, "online" | "editing"> & {
  seenAt: number;
  shared?: boolean;
  financeId?: string;
  avatar?: AvatarPresence;
  editing?: { presence: FurnitureEditPresence; expiresAt: number };
};

type Invite = { hash: string; expiresAt: number };

export type StoredRoom = {
  id: string;
  revision: number;
  template?: RoomTemplate;
  expiresAt: number;
  invite?: Invite;
  members: StoredMember[];
  furniture: SharedFurniture[];
  messages: RoomMessage[];
  operations: string[];
  goalProposal?: GoalProposal;
};

export type StoreState = {
  sessions: Record<string, { id: string; expiresAt: number }>;
  rooms: Record<string, StoredRoom>;
};

let database: DatabaseSync | undefined;
let pool: Promise<Pool> | undefined;
let ready: Promise<unknown> | undefined;

function sqlite() {
  if (database) return database;
  const directory = resolve(/* turbopackIgnore: true */ process.env.MIST_DATA_DIR ?? ".mist-data");
  mkdirSync(directory, { recursive: true });
  database = new DatabaseSync(join(directory, "collaboration.sqlite"));
  database.exec(`
    PRAGMA busy_timeout = 4000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS mist_collaboration_state (
      id INTEGER PRIMARY KEY CHECK (id = 1), state TEXT NOT NULL
    );
    INSERT OR IGNORE INTO mist_collaboration_state (id, state)
    VALUES (1, '{"sessions":{},"rooms":{}}');
  `);
  return database;
}

function loadLocal(db: DatabaseSync): StoreState {
  const row = db.prepare("SELECT state FROM mist_collaboration_state WHERE id = 1").get();
  if (typeof row?.state !== "string") throw new Error("Missing local collaboration state");
  return JSON.parse(row.state) as StoreState;
}

async function postgres() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    if (process.env.VERCEL === "1") throw new Error("Configure the hosted collaboration store");
    return undefined;
  }
  pool ??= import("pg").then(({ Pool }) => new Pool({ connectionString: url, max: 3, connectionTimeoutMillis: 5000 }));
  const database = await pool;
  ready ??= database.query(`
    SELECT pg_advisory_xact_lock(78022301);
    CREATE TABLE IF NOT EXISTS mist_collaboration_state (
      id INTEGER PRIMARY KEY CHECK (id = 1), state JSONB NOT NULL
    );
    ALTER TABLE mist_collaboration_state ENABLE ROW LEVEL SECURITY;
    INSERT INTO mist_collaboration_state (id, state) VALUES (1, '{"sessions":{},"rooms":{}}')
    ON CONFLICT (id) DO NOTHING;
  `).catch((error: unknown) => {
    ready = undefined;
    throw error;
  });
  await ready;
  return database;
}

export async function readStore<T>(read: (state: StoreState) => T): Promise<T> {
  const hosted = await postgres();
  const state = hosted
    ? (await hosted.query<{ state: StoreState }>("SELECT state FROM mist_collaboration_state WHERE id = 1")).rows[0].state
    : loadLocal(sqlite());
  return read(state);
}

export async function updateStore<T>(update: (state: StoreState) => T): Promise<T> {
  const hosted = await postgres();
  if (hosted) {
    const client = await hosted.connect();
    try {
      await client.query("BEGIN");
      const { rows } = await client.query<{ state: StoreState }>(
        "SELECT state FROM mist_collaboration_state WHERE id = 1 FOR UPDATE",
      );
      const { state } = rows[0];
      const result = update(state);
      await client.query("UPDATE mist_collaboration_state SET state = $1 WHERE id = 1", [JSON.stringify(state)]);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  const db = sqlite();
  db.exec("BEGIN IMMEDIATE");
  try {
    const state = loadLocal(db);
    const result = update(state);
    db.prepare("UPDATE mist_collaboration_state SET state = ? WHERE id = 1").run(JSON.stringify(state));
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
