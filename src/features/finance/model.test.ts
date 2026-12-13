import { describe, expect, it } from 'vitest'
import { allocateGoalPreview, applyOperation, capacity, initialState, matchBlend, parseOperation, project } from './model'
import type { FinanceOperation, FinanceState } from './model'

const testTime = '2026-12-13T05:00:00Z'

function apply(state: FinanceState, operation: FinanceOperation, number: number) {
  const key = `test-operation-${number}`
  return applyOperation(state, parseOperation({ ...operation, key }), key, testTime)
}

function approved() {
  const initial = initialState('raka', 'test-fixture')
  return apply(initial, { type: 'approve', expectedVersion: initial.plan.version, plan: initial.plan }, 1)
}

describe('monthly allocation and Financial Blend', () => {
  it('computes capacity and liquidity using integer rupiah', () => {
    expect(capacity(6_000_000, 4_200_000, 0, 600_000, 1_500_000)).toEqual({ saving: 1_200_000, shortfall: 0 })
    expect(capacity(5_500_000, 3_000_000, 800_000, 500_000, 700_000).saving).toBe(700_000)
    expect(capacity(3_000_000, 2_900_000, 0, 500_000, 700_000)).toEqual({ saving: 0, shortfall: 400_000 })
    expect(capacity(6_000_000, 4_200_000, 0, 600_000, 0).saving).toBe(0)
  })

  it('fills two goals in priority order within the feasible contribution', () => {
    const desired = { primary: 400_000, secondary: 450_000 }
    expect(allocateGoalPreview(500_000, desired, 'primary')).toEqual({
      allocations: { primary: 400_000, secondary: 100_000 }, unallocated: 0,
    })
    expect(allocateGoalPreview(500_000, desired, 'secondary')).toEqual({
      allocations: { primary: 50_000, secondary: 450_000 }, unallocated: 0,
    })
    expect(allocateGoalPreview(1_000_000, desired, 'secondary')).toEqual({
      allocations: desired, unallocated: 150_000,
    })
  })

  it('uses only whole nonnegative rupiah and handles no available contribution', () => {
    expect(allocateGoalPreview(0, { primary: 120_000, secondary: 40_000 }, 'primary')).toEqual({
      allocations: { primary: 0, secondary: 0 }, unallocated: 0,
    })
    expect(allocateGoalPreview(7.5, { primary: -2, secondary: 3.9 }, 'primary')).toEqual({
      allocations: { primary: 0, secondary: 3 }, unallocated: 4,
    })
  })

  it('matches only valid four-value profiles', () => {
    expect(matchBlend([80, 60, 50, 30])[0]).toEqual({ style: 'growth', similarity: 87.5 })
    expect(() => matchBlend([110, 60, 50, 30])).toThrow('invalid_profile')
  })
})

describe('simulated finance ledger', () => {
  it('reconciles the Raka fixture and reverses a settled contribution once', () => {
    const fund = { type: 'fund', amount: 2_000_000, source: 'external', outcome: 'settled' } as const
    let state = apply(approved(), fund, 2)
    expect(project(state).balance).toBe(2_600_000)
    expect(apply(state, fund, 2)).toBe(state)
    expect(() => apply(state, { ...fund, amount: 4_000_000 }, 2)).toThrow('operation_conflict')
    state = apply(state, { type: 'pay', billId: 'rent', outcome: 'settled' }, 3)
    expect(project(state).balance).toBe(1_400_000)
    state = apply(state, { type: 'pay', billId: 'essentials', outcome: 'settled' }, 4)
    expect(project(state).balance).toBe(1_100_000)
    state = apply(state, { type: 'save', amount: 500_000, outcome: 'settled' }, 5)
    expect(project(state)).toMatchObject({ saved: 500_000, balance: 600_000, progress: 0.05 })
    state = apply(state, { type: 'reverse', id: 'test-operation-5' }, 6)
    expect(project(state)).toMatchObject({ saved: 0, balance: 1_100_000, progress: 0 })
    expect(state.events[3]).toMatchObject({ status: 'reversed', settledAt: testTime, reversedAt: testTime })
    expect(() => apply(state, { type: 'reverse', id: 'test-operation-5' }, 7)).toThrow('not_settled')
  })

  it('keeps pending and failed amounts out of the available balance', () => {
    let state = apply(approved(), { type: 'fund', amount: 2_000_000, source: 'external', outcome: 'pending' }, 2)
    expect(project(state)).toMatchObject({ balance: 600_000, saved: 0, funded: 0 })
    expect(() => apply(state, { type: 'save', amount: 1, outcome: 'settled' }, 3)).toThrow('insufficient_capacity')
    state = apply(state, { type: 'resolve', id: 'test-operation-2', outcome: 'failed' }, 4)
    expect(project(state).balance).toBe(600_000)
    expect(() => apply(state, { type: 'resolve', id: 'test-operation-2', outcome: 'settled' }, 5)).toThrow('not_pending')
  })

  it('uses the version that was approved for a pending contribution', () => {
    let state = apply(approved(), { type: 'fund', amount: 2_000_000, source: 'external', outcome: 'settled' }, 2)
    state = apply(state, { type: 'save', amount: 500_000, outcome: 'pending' }, 3)
    state = apply(state, { type: 'approve', expectedVersion: 2, plan: { ...state.plan, contribution: 400_000 } }, 4)
    expect(() => apply(state, { type: 'resolve', id: 'test-operation-3', outcome: 'settled' }, 5)).toThrow('plan_changed')
  })

  it('limits combined contributions to the approved amount', () => {
    let state = apply(approved(), { type: 'fund', amount: 3_000_000, source: 'salary', outcome: 'settled' }, 2)
    state = apply(state, { type: 'save', amount: 400_000, outcome: 'settled' }, 3)
    expect(project(state).executable.saving).toBe(100_000)
    expect(() => apply(state, { type: 'save', amount: 200_000, outcome: 'settled' }, 4)).toThrow('insufficient_capacity')
  })

  it('matches illustrative savings options to the selected term and preserves the ledger', () => {
    const state = approved()
    const update = { type: 'product', choice: { id: 'housing', months: 24, immediateAccess: false } } as const
    expect(() => apply(state, { ...update, choice: { ...update.choice, months: 12 } }, 2)).toThrow('product_mismatch')
    expect(() => apply(state, { ...update, choice: { ...update.choice, immediateAccess: true } }, 2)).toThrow('product_mismatch')
    const next = apply(state, update, 3)
    expect(next.product).toEqual(update.choice)
    expect(next.events).toEqual(state.events)
    expect(project(next)).toEqual(project(state))
  })

  it('keeps Dimas’s confirmed project funds and goal after revising uncertain income', () => {
    const initial = initialState('dimas', 'test-creator')
    let state = apply(initial, { type: 'approve', expectedVersion: 1, plan: initial.plan }, 1)
    state = apply(state, { type: 'fund', amount: 1_900_000, source: 'project', outcome: 'pending' }, 2)
    expect(project(state).confirmedProjectReceipts).toBe(0)
    state = apply(state, { type: 'resolve', id: 'test-operation-2', outcome: 'settled' }, 3)
    expect(project(state).confirmedProjectReceipts).toBe(1_900_000)
    state = apply(state, { type: 'save', amount: 400_000, outcome: 'settled' }, 4)
    const revised = apply(state, {
      type: 'approve', expectedVersion: state.plan.version, plan: { ...state.plan, income: 4_200_000, contribution: 200_000 },
    }, 5)
    expect(revised.goalId).toBe(state.goalId)
    expect(revised.events).toEqual(state.events)
    expect(project(revised)).toEqual(project(state))
  })
})
