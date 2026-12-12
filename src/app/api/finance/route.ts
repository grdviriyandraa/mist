import { NextRequest, NextResponse } from 'next/server'
import { FinanceError, isPersona } from '@/features/finance/model'
import { FINANCE_COOKIE, financeSessionId, financeSnapshot, newFinanceSessionId } from '@/features/finance/store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const headers = { 'Cache-Control': 'no-store' }

async function handler(request: NextRequest, write: boolean) {
  const persona = request.nextUrl.searchParams.get('persona') ?? 'raka'
  if (!isPersona(persona)) return NextResponse.json({ error: 'unknown_persona' }, { status: 400, headers })
  const current = financeSessionId(request.cookies.get(FINANCE_COOKIE)?.value)
  const sessionId = current ?? newFinanceSessionId()
  try {
    if (write && !request.headers.get('content-type')?.startsWith('application/json')) {
      throw new FinanceError('invalid_request', 415)
    }
    if (write && request.headers.get('sec-fetch-site') === 'cross-site') throw new FinanceError('invalid_request', 403)
    const payload: unknown = write ? await request.json() : undefined
    const state = await financeSnapshot(sessionId, persona, payload)
    const response = NextResponse.json(state, { headers })
    if (!current) response.cookies.set(FINANCE_COOKIE, sessionId, {
      httpOnly: true, sameSite: 'lax', secure: request.nextUrl.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https',
      maxAge: 60 * 60 * 24 * 7, path: '/',
    })
    return response
  } catch (error) {
    if (error instanceof FinanceError) return NextResponse.json({ error: error.code }, { status: error.status, headers })
    if (error instanceof SyntaxError) return NextResponse.json({ error: 'invalid_request' }, { status: 400, headers })
    console.error('Finance storage operation failed.', error instanceof Error ? error.name : 'unknown')
    return NextResponse.json({ error: 'unavailable' }, { status: 503, headers })
  }
}

export function GET(request: NextRequest) {
  return handler(request, false)
}

export function POST(request: NextRequest) {
  return handler(request, true)
}
