export type Persona = 'raka' | 'naya' | 'dimas'
export type Outcome = 'settled' | 'pending' | 'failed'
export type EventKind = 'fund' | 'pay' | 'save'
export type Style = 'growth' | 'stability' | 'balanced' | 'business'
export type IncomeSource = 'external' | 'salary' | 'allowance' | 'project'
export type ProductId = 'reserve' | 'flexible' | 'housing'
export interface ProductChoice {
  id: ProductId
  months: number
  immediateAccess: boolean
}

export interface Plan {
  version: number
  income: number
  expenses: number
  buffer: number
  contribution: number
  target: number
}

export interface LedgerEvent {
  id: string
  kind: EventKind
  status: Outcome | 'reversed'
  amount: number
  billId?: string
  source?: IncomeSource
  planVersion?: number
  createdAt: string
  settledAt?: string
  reversedAt?: string
}

export interface FinanceState {
  persona: Persona
  scenarioId: string
  goalId: string
  accountId: string
  opening: number
  plan: Plan
  approvedPlan: Plan | null
  blend: Style | 'skip' | null
  product?: ProductChoice
  events: LedgerEvent[]
  operations: Record<string, string>
}

export const personas = {
  raka: { name: 'Raka', opening: 600_000, income: 6_000_000, expenses: 4_200_000, buffer: 600_000, contribution: 500_000, target: 10_000_000, funding: 2_000_000, source: 'external' },
  naya: { name: 'Naya', opening: 500_000, income: 5_500_000, expenses: 4_300_000, buffer: 500_000, contribution: 700_000, target: 30_000_000, funding: 2_200_000, source: 'salary' },
  dimas: { name: 'Dimas', opening: 500_000, income: 4_800_000, expenses: 3_500_000, buffer: 500_000, contribution: 400_000, target: 6_000_000, funding: 1_900_000, source: 'project' },
} as const

export const demoRent = 1_200_000
export const maxFinanceAmount = 100_000_000_000

export const bills = [
  { id: 'rent', idLabel: 'Sewa kamar', enLabel: 'Room rent', idDetail: 'Kebutuhan bulanan', enDetail: 'Monthly essential', amount: demoRent, mandatory: true },
  { id: 'essentials', idLabel: 'Kebutuhan harian', enLabel: 'Daily essentials', idDetail: 'Pembayaran QRIS simulasi', enDetail: 'Simulated QRIS payment', amount: 300_000, mandatory: true },
  { id: 'split', idLabel: 'Porsi pengeluaran bersama', enLabel: 'Shared expense portion', idDetail: 'Porsi individual dari pengeluaran Rp800.000', enDetail: 'Individual portion of an Rp800,000 expense', amount: 400_000, mandatory: false },
] as const

export const vectors: Record<Style, [number, number, number, number]> = {
  growth: [90, 45, 40, 45],
  stability: [40, 95, 60, 20],
  balanced: [60, 65, 90, 35],
  business: [80, 45, 40, 95],
}

export const products = {
  reserve: { minMonths: 0, immediateAccess: true },
  flexible: { minMonths: 3, immediateAccess: false },
  housing: { minMonths: 24, immediateAccess: false },
} satisfies Record<ProductId, { minMonths: number; immediateAccess: boolean }>

export function suitableProduct({ id, months, immediateAccess }: ProductChoice) {
  const product = products[id]
  return months >= product.minMonths && (!immediateAccess || product.immediateAccess)
}

export function capacity(balance: number, obligations: number, essentials: number, buffer: number, desired: number) {
  const available = balance - obligations - essentials - buffer
  return {
    saving: Math.max(0, Math.min(desired, available)),
    shortfall: Math.max(0, -available),
  }
}

export type GoalPriority = 'primary' | 'secondary'

export function allocateGoalPreview(feasible: number, desired: Record<GoalPriority, number>, priority: GoalPriority) {
  const rupiah = (value: number) => Number.isFinite(value) ? Math.trunc(Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, value))) : 0
  const limit = rupiah(feasible)
  const remainingGoal = priority === 'primary' ? 'secondary' : 'primary'
  const first = Math.min(limit, rupiah(desired[priority]))
  const second = Math.min(limit - first, rupiah(desired[remainingGoal]))
  const allocations = { primary: 0, secondary: 0 }
  allocations[priority] = first
  allocations[remainingGoal] = second
  return { allocations, unallocated: limit - first - second }
}

export function matchBlend(profile: number[]) {
  if (profile.length !== 4 || profile.some((value) => !Number.isFinite(value) || value < 0 || value > 100)) {
    throw new FinanceError('invalid_profile')
  }
  return Object.entries(vectors).map(([style, vector]) => ({
    style: style as Style,
    similarity: 100 - vector.reduce((sum, value, index) => sum + Math.abs(value - profile[index]), 0) / 4,
  })).sort((first, second) => second.similarity - first.similarity)
}

export function initialState(persona: Persona, id: string): FinanceState {
  const fixture = personas[persona]
  return {
    persona,
    scenarioId: `${persona}-${id}-scenario`,
    goalId: `${persona}-${id}-goal`,
    accountId: `${persona}-${id}-account`,
    opening: fixture.opening,
    plan: {
      version: 1,
      income: fixture.income,
      expenses: fixture.expenses,
      buffer: fixture.buffer,
      contribution: fixture.contribution,
      target: fixture.target,
    },
    approvedPlan: null,
    blend: null,
    events: [],
    operations: {},
  }
}

export function project(state: FinanceState) {
  const settled = state.events.filter((event) => event.status === 'settled')
  const total = (kind: EventKind) => settled.filter((event) => event.kind === kind).reduce((sum, event) => sum + event.amount, 0)
  const paidBills = settled.flatMap((event) => event.billId ? [event.billId] : [])
  const outstanding = bills.filter((bill) => bill.mandatory && !paidBills.includes(bill.id)).reduce((sum, bill) => sum + bill.amount, 0)
  const saved = total('save')
  const funded = total('fund')
  const confirmedProjectReceipts = settled
    .filter((event) => event.kind === 'fund' && event.source === 'project')
    .reduce((sum, event) => sum + event.amount, 0)
  const balance = state.opening + funded - total('pay') - saved
  const plan = state.approvedPlan ?? state.plan
  const executable = capacity(balance, outstanding, 0, plan.buffer, Math.max(0, plan.contribution - saved))
  return {
    balance, saved, funded, confirmedProjectReceipts, outstanding, paidBills, buffer: plan.buffer, target: plan.target,
    executable, progress: Math.max(0, Math.min(1, saved / plan.target)),
  }
}

export class FinanceError extends Error {
  constructor(public readonly code: string, public readonly status = 400) {
    super(code)
  }
}

export function isPersona(value: unknown): value is Persona {
  return value === 'raka' || value === 'naya' || value === 'dimas'
}

type Operation =
  | { type: 'approve'; key: string; expectedVersion: number; plan: Omit<Plan, 'version'> }
  | { type: 'blend'; key: string; style: Style | 'skip' }
  | { type: 'product'; key: string; choice: ProductChoice }
  | { type: 'fund'; key: string; amount: number; outcome: Outcome; source: IncomeSource }
  | { type: 'pay'; key: string; billId: string; outcome: Outcome }
  | { type: 'save'; key: string; amount: number; outcome: Outcome }
  | { type: 'resolve'; key: string; id: string; outcome: 'settled' | 'failed' }
  | { type: 'reverse'; key: string; id: string }
  | { type: 'reset'; key: string }

export type FinanceOperation = Operation extends infer Item ? Item extends Operation ? Omit<Item, 'key'> : never : never

const validId = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{8,72}$/.test(value)
function integer(value: unknown, min = 0): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= maxFinanceAmount
}
function isOutcome(value: unknown): value is Outcome {
  return value === 'settled' || value === 'pending' || value === 'failed'
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

export function parseOperation(value: unknown): Operation {
  if (!isRecord(value) || !validId(value.key)) throw new FinanceError('invalid_request')
  const { key, type } = value
  switch (type) {
    case 'approve': {
      const { plan, expectedVersion } = value
      if (!isRecord(plan) || !integer(expectedVersion, 1)) break
      const { income, expenses, buffer, contribution, target } = plan
      if (integer(income) && integer(expenses) && integer(buffer) && integer(contribution) && integer(target, 1)) {
        return { key, type, expectedVersion, plan: { income, expenses, buffer, contribution, target } }
      }
      break
    }
    case 'blend': {
      const { style } = value
      if (style === 'skip' || (typeof style === 'string' && Object.hasOwn(vectors, style))) {
        return { key, type, style: style as Style | 'skip' }
      }
      break
    }
    case 'product': {
      const { choice } = value
      if (!isRecord(choice)) break
      const { id, months, immediateAccess } = choice
      if (typeof id === 'string' && Object.hasOwn(products, id) && integer(months, 1) && months <= 120 && typeof immediateAccess === 'boolean') {
        return { key, type, choice: { id: id as ProductId, months, immediateAccess } }
      }
      break
    }
    case 'fund': {
      const { amount, outcome, source } = value
      if (integer(amount, 1) && isOutcome(outcome) && (source === 'external' || source === 'salary' || source === 'allowance' || source === 'project')) {
        return { key, type, amount, outcome, source }
      }
      break
    }
    case 'pay':
      if (typeof value.billId === 'string' && isOutcome(value.outcome)) return { key, type, billId: value.billId, outcome: value.outcome }
      break
    case 'save':
      if (integer(value.amount, 1) && isOutcome(value.outcome)) return { key, type, amount: value.amount, outcome: value.outcome }
      break
    case 'resolve':
      if (validId(value.id) && (value.outcome === 'settled' || value.outcome === 'failed')) return { key, type, id: value.id, outcome: value.outcome }
      break
    case 'reverse':
      if (validId(value.id)) return { key, type, id: value.id }
      break
    case 'reset':
      return { key, type }
  }
  throw new FinanceError('invalid_request')
}

function verifySettlement(state: FinanceState, event: LedgerEvent) {
  if (event.kind === 'fund') return
  if (!state.approvedPlan) throw new FinanceError('approve_first', 409)
  if (event.planVersion !== undefined && event.planVersion !== state.approvedPlan.version) throw new FinanceError('plan_changed', 409)
  const projection = project(state)
  if (event.kind === 'save' && event.amount > projection.executable.saving) throw new FinanceError('insufficient_capacity', 409)
  if (event.billId && projection.paidBills.includes(event.billId)) throw new FinanceError('already_paid', 409)
  if (event.kind === 'pay') {
    const isMandatory = bills.find(({ id }) => id === event.billId)?.mandatory
    const reserve = projection.buffer + (isMandatory ? 0 : projection.outstanding)
    if (event.amount > projection.balance - reserve) throw new FinanceError('insufficient_balance', 409)
  }
}

export function applyOperation(state: FinanceState, operation: Operation, eventId: string, time: string): FinanceState {
  const signature = JSON.stringify(operation)
  const recorded = Object.hasOwn(state.operations, operation.key) ? state.operations[operation.key] : undefined
  if (recorded) {
    if (recorded !== signature) throw new FinanceError('operation_conflict', 409)
    return state
  }
  const next = operation.type === 'reset' ? initialState(state.persona, eventId) : structuredClone(state)
  if (operation.type === 'reset') next.operations = { ...state.operations }
  switch (operation.type) {
    case 'approve': {
      if (operation.expectedVersion !== state.plan.version) throw new FinanceError('plan_changed', 409)
      next.plan = { ...operation.plan, version: state.plan.version + 1 }
      next.approvedPlan = next.plan
      break
    }
    case 'blend':
      next.blend = operation.style
      break
    case 'product':
      if (!state.approvedPlan) throw new FinanceError('approve_first', 409)
      if (!suitableProduct(operation.choice)) throw new FinanceError('product_mismatch', 409)
      next.product = operation.choice
      break
    case 'fund':
    case 'pay':
    case 'save': {
      if (!state.approvedPlan) throw new FinanceError('approve_first', 409)
      const bill = operation.type === 'pay' ? bills.find(({ id }) => id === operation.billId) : undefined
      if (operation.type === 'pay' && !bill) throw new FinanceError('unknown_bill', 404)
      if (bill && state.events.some((event) => event.billId === bill.id && (event.status === 'settled' || event.status === 'pending'))) {
        throw new FinanceError('bill_in_progress', 409)
      }
      const event: LedgerEvent = {
        id: eventId, kind: operation.type, status: operation.outcome,
        amount: operation.type === 'pay' ? bill!.amount : operation.amount,
        billId: bill?.id, source: operation.type === 'fund' ? operation.source : undefined,
        planVersion: state.approvedPlan.version,
        createdAt: time,
        settledAt: operation.outcome === 'settled' ? time : undefined,
      }
      if (event.status === 'settled') verifySettlement(state, event)
      next.events.push(event)
      break
    }
    case 'resolve': {
      const event = next.events.find(({ id }) => id === operation.id)
      if (!event) throw new FinanceError('unknown_event', 404)
      if (event.status !== 'pending') throw new FinanceError('not_pending', 409)
      if (operation.outcome === 'settled') verifySettlement(state, event)
      event.status = operation.outcome
      event.settledAt = operation.outcome === 'settled' ? time : undefined
      break
    }
    case 'reverse': {
      const event = next.events.find(({ id }) => id === operation.id)
      if (!event) throw new FinanceError('unknown_event', 404)
      if (event.status !== 'settled') throw new FinanceError('not_settled', 409)
      const projection = project(state)
      if (event.kind === 'fund' && event.amount > projection.balance - projection.buffer) throw new FinanceError('insufficient_balance', 409)
      event.status = 'reversed'
      event.reversedAt = time
      break
    }
  }
  next.operations[operation.key] = signature
  return next
}
