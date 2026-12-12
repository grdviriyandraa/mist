import { randomBytes, randomUUID } from 'node:crypto'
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
  )
`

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

async function onlineDatabase(connectionString: string) {
  onlineDb ??= new Pool({ connectionString, max: 4, connectionTimeoutMillis: 5000 })
  onlineSchema ??= onlineDb.query(schema).then(() => undefined).catch((error) => {
    onlineSchema = undefined
    throw error
  })
  await onlineSchema
  return onlineDb
}

async function operate(sessionId: string, persona: Persona, payload?: unknown) {
  const operation = payload === undefined ? null : parseOperation(payload)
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
        'SELECT state FROM mist_finance_sessions WHERE session_id=$1 AND persona=$2 FOR UPDATE',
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

export async function readFinanceProgress(sessionId: string, persona: Persona) {
  const sql = 'SELECT state FROM mist_finance_sessions WHERE session_id=$1 AND persona=$2'
  const row = process.env.DATABASE_URL
    ? (await onlineDatabase(process.env.DATABASE_URL)).query<{ state: string }>(sql, [sessionId, persona]).then((result) => result.rows[0])
    : localDatabase().prepare(sql.replace('$1', '?').replace('$2', '?')).get(sessionId, persona)
  const result = await row
  if (!result) return null
  const { saved, target } = project(JSON.parse(String(result.state)) as FinanceState)
  return { saved, target }
}

export async function financeSnapshot(sessionId: string, persona: Persona, payload?: unknown) {
  const state = await operate(sessionId, persona, payload)
  const { persona: owner, scenarioId, goalId, accountId, plan, approvedPlan, blend, events } = state
  return { owner, scenarioId, goalId, accountId, plan, approvedPlan, blend, events, financials: project(state) }
}

export type FinanceSnapshot = Awaited<ReturnType<typeof financeSnapshot>>
