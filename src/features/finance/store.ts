import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Pool } from 'pg'
import { applyOperation, initialState, parseOperation, project } from './model'
import type { FinanceState, Persona } from './model'

export const FINANCE_COOKIE = 'mist_finance'

export function financeSessionId(value?: string) {
  return value && /^[a-f0-9]{64}$/.test(value) ? value : null
}

export function newFinanceSessionId() {
  return randomBytes(32).toString('hex')
}

let localDb: DatabaseSync | undefined
let onlineDb: Pool | undefined
let onlineSchema: Promise<void> | undefined
const schema = `
  CREATE TABLE IF NOT EXISTS mist_finance_sessions (
    session_id TEXT NOT NULL,
    persona TEXT NOT NULL,
    state TEXT NOT NULL,
    PRIMARY KEY (session_id, persona)
  );
  CREATE TABLE IF NOT EXISTS mist_finance_projections (
    projection_id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL
  );
`
const sessionStateQuery = 'SELECT state FROM mist_finance_sessions WHERE session_id=$1 AND persona=$2'

function localDatabase() {
  if (localDb) return localDb
  if (process.env.VERCEL) throw new Error('Finance persistence requires DATABASE_URL on Vercel.')
  const directory = path.resolve(/* turbopackIgnore: true */ process.env.MIST_DATA_DIR ?? '.mist-data')
  mkdirSync(directory, { recursive: true })
  localDb = new DatabaseSync(path.join(directory, 'finance.sqlite'))
  localDb.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;')
  localDb.exec(schema)
  return localDb
}

async function prepareOnlineSchema(db: Pool) {
  const connection = await db.connect()
  try {
    await connection.query('BEGIN')
    await connection.query('SELECT pg_advisory_xact_lock($1::bigint)', [78_022_302])
    await connection.query(schema)
    await connection.query(`
      ALTER TABLE mist_finance_sessions ENABLE ROW LEVEL SECURITY;
      ALTER TABLE mist_finance_projections ENABLE ROW LEVEL SECURITY;
    `)
    await connection.query('COMMIT')
  } catch (error) {
    await connection.query('ROLLBACK')
    throw error
  } finally {
    connection.release()
  }
}

async function onlineDatabase(connectionString: string) {
  onlineDb ??= new Pool({ connectionString, max: 4, connectionTimeoutMillis: 5000 })
  onlineSchema ??= prepareOnlineSchema(onlineDb).catch((error) => {
    onlineSchema = undefined
    throw error
  })
  await onlineSchema
  return onlineDb
}

async function operate(sessionId: string, persona: Persona, payload?: unknown) {
  const operation = payload === undefined ? null : parseOperation(payload)
  if (!operation) {
    const current = await readStoredState(sessionStateQuery, sessionId, persona)
    if (current) return current
  }
  const transform = (state: FinanceState) => operation
    ? applyOperation(state, operation, randomUUID(), new Date().toISOString())
    : state
  const createState = () => initialState(persona, randomUUID())

  if (process.env.DATABASE_URL) {
    const db = await onlineDatabase(process.env.DATABASE_URL)
    const connection = await db.connect()
    try {
      await connection.query('BEGIN')
      await connection.query(
        'INSERT INTO mist_finance_sessions VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
        [sessionId, persona, JSON.stringify(createState())],
      )
      const result = await connection.query<{ state: string }>(
        sessionStateQuery + ' FOR UPDATE',
        [sessionId, persona],
      )
      const state = JSON.parse(result.rows[0].state) as FinanceState
      const next = transform(state)
      if (state !== next) {
        await connection.query('UPDATE mist_finance_sessions SET state=$3 WHERE session_id=$1 AND persona=$2', [
          sessionId, persona, JSON.stringify(next),
        ])
      }
      await connection.query('COMMIT')
      return next
    } catch (error) {
      await connection.query('ROLLBACK')
      throw error
    } finally {
      connection.release()
    }
  }

  const db = localDatabase()
  db.exec('BEGIN IMMEDIATE')
  try {
    const current = db.prepare('SELECT state FROM mist_finance_sessions WHERE session_id=? AND persona=?').get(sessionId, persona)
    const state = current ? JSON.parse(String(current.state)) as FinanceState : createState()
    const next = transform(state)
    if (!current || state !== next) db.prepare('INSERT OR REPLACE INTO mist_finance_sessions VALUES (?, ?, ?)').run(sessionId, persona, JSON.stringify(next))
    db.exec('COMMIT')
    return next
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

async function readStoredState(sql: string, identity: string, persona: Persona) {
  const row = process.env.DATABASE_URL
    ? (await onlineDatabase(process.env.DATABASE_URL)).query<{ state: string }>(sql, [identity, persona]).then((result) => result.rows[0])
    : localDatabase().prepare(sql.replace('$1', '?').replace('$2', '?')).get(identity, persona)
  const result = await row
  return result ? JSON.parse(String(result.state)) as FinanceState : null
}

async function readProgress(sql: string, identity: string, persona: Persona) {
  const state = await readStoredState(sql, identity, persona)
  if (!state) return null
  const { saved, target } = project(state)
  return { saved, target }
}

export function readFinanceProgress(sessionId: string, persona: Persona) {
  return readProgress(sessionStateQuery, sessionId, persona)
}

export function financeProjectionId(sessionId: string) {
  return createHash('sha256').update('mist-finance-projection:').update(sessionId).digest('hex')
}

export async function registerFinanceProjection(sessionId: string) {
  if (!financeSessionId(sessionId)) throw new Error('Invalid finance session.')
  const projectionId = financeProjectionId(sessionId)
  if (process.env.DATABASE_URL) {
    const db = await onlineDatabase(process.env.DATABASE_URL)
    await db.query('INSERT INTO mist_finance_projections VALUES ($1, $2) ON CONFLICT DO NOTHING', [projectionId, sessionId])
  } else {
    localDatabase().prepare('INSERT OR IGNORE INTO mist_finance_projections VALUES (?, ?)').run(projectionId, sessionId)
  }
  return projectionId
}

export function readFinanceProgressByProjectionId(projectionId: string, persona: Persona) {
  if (!/^[a-f0-9]{64}$/.test(projectionId)) return Promise.resolve(null)
  return readProgress(`
    SELECT s.state FROM mist_finance_projections p
    JOIN mist_finance_sessions s ON s.session_id=p.session_id
    WHERE p.projection_id=$1 AND s.persona=$2
  `, projectionId, persona)
}

export async function financeSnapshot(sessionId: string, persona: Persona, payload?: unknown) {
  const state = await operate(sessionId, persona, payload)
  const { persona: owner, scenarioId, goalId, accountId, plan, approvedPlan, blend, events, product } = state
  return { owner, scenarioId, goalId, accountId, plan, approvedPlan, blend, events, product, financials: project(state) }
}

export type FinanceSnapshot = Awaited<ReturnType<typeof financeSnapshot>>
