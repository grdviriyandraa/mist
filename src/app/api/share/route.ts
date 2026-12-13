import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { NextRequest, NextResponse } from "next/server";
import { Pool } from "pg";
import { isPersona } from "@/components/content";
import { FINANCE_COOKIE, financeSessionId } from "@/features/finance/store";

export const runtime = "nodejs";

const table = "CREATE TABLE IF NOT EXISTS mist_share_cards (token TEXT PRIMARY KEY, owner_id TEXT NOT NULL, persona TEXT NOT NULL)";
const headers = { "Cache-Control": "no-store" };
let local: DatabaseSync | undefined;
let online: Promise<Pool> | undefined;

function database() {
  if (local) return local;
  if (process.env.VERCEL) throw new Error("Share cards require DATABASE_URL on Vercel.");
  const directory = resolve(/* turbopackIgnore: true */ process.env.MIST_DATA_DIR ?? ".mist-data");
  mkdirSync(directory, { recursive: true });
  local = new DatabaseSync(resolve(directory, "shares.sqlite"));
  local.exec(table);
  return local;
}

function pool(url: string) {
  if (!online) {
    const client = new Pool({ connectionString: url, max: 2, connectionTimeoutMillis: 5000 });
    online = client.query(`
      SELECT pg_advisory_xact_lock(78022303);
      ${table};
      ALTER TABLE mist_share_cards ENABLE ROW LEVEL SECURITY;
    `).then(() => client).catch((error) => {
      online = undefined;
      void client.end();
      throw error;
    });
  }
  return online;
}

function response(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers });
}

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token") ?? "";
  if (!/^[0-9a-f-]{36}$/.test(token)) return response({ error: "missing" }, 404);
  try {
    const url = process.env.DATABASE_URL;
    const row = url
      ? (await (await pool(url)).query<{ persona: string }>("SELECT persona FROM mist_share_cards WHERE token = $1", [token])).rows[0]
      : database().prepare("SELECT persona FROM mist_share_cards WHERE token = ?").get(token);
    if (typeof row?.persona !== "string" || !isPersona(row.persona)) return response({ error: "missing" }, 404);
    return response({ persona: row.persona });
  } catch {
    return response({ error: "unavailable" }, 503);
  }
}

export async function POST(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return response({ error: "invalid" }, 403);
  const owner = financeSessionId(request.cookies.get(FINANCE_COOKIE)?.value);
  if (!owner) return response({ error: "session" }, 401);
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object") return response({ error: "invalid" }, 400);
    const url = process.env.DATABASE_URL;
    if ("persona" in body && typeof body.persona === "string" && isPersona(body.persona)) {
      const token = randomUUID();
      if (url) await (await pool(url)).query("INSERT INTO mist_share_cards VALUES ($1, $2, $3)", [token, owner, body.persona]);
      else database().prepare("INSERT INTO mist_share_cards VALUES (?, ?, ?)").run(token, owner, body.persona);
      return response({ token }, 201);
    }
    if ("revoke" in body && typeof body.revoke === "string" && /^[0-9a-f-]{36}$/.test(body.revoke)) {
      if (url) await (await pool(url)).query("DELETE FROM mist_share_cards WHERE token = $1 AND owner_id = $2", [body.revoke, owner]);
      else database().prepare("DELETE FROM mist_share_cards WHERE token = ? AND owner_id = ?").run(body.revoke, owner);
      return response({ revoked: true });
    }
    return response({ error: "invalid" }, 400);
  } catch (error) {
    return error instanceof SyntaxError ? response({ error: "invalid" }, 400) : response({ error: "unavailable" }, 503);
  }
}
