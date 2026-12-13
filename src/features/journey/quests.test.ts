import { describe, expect, it } from "vitest";
import { initialState, project, type LedgerEvent } from "../finance/model";
import { nextAction, questHref, questStates, type QuestFacts } from "./quests";

const now = new Date("2026-12-04T10:00:00+07:00");
const facts: QuestFacts = { now, mode: "independent", scenarioSaved: false, checkpoint: false, hasPartner: false, sharedTargetApproved: false };

function snapshot(events: LedgerEvent[] = [], approved = false) {
  const initial = initialState("raka", "quests");
  const state = { ...initial, events, approvedPlan: approved ? initial.plan : null };
  return { approvedPlan: state.approvedPlan, events, financials: project(state) };
}

const receipt: LedgerEvent = {
  id: "test-saving", kind: "save", status: "pending", amount: 500_000, createdAt: now.toISOString(),
};

describe("journey milestones", () => {
  it("separates educational checkpoints from authorized financial actions", () => {
    expect(questStates({ ...facts, checkpoint: true, selected: "independent" })).toMatchObject({
      commuter: "completed", independent: "started", salary: "available",
    });
  });

  it("recomputes current quest status after settlement and reversal", () => {
    expect(questStates({ ...facts, finance: snapshot([receipt]) }).independent).toBe("pending");
    const settled = { ...receipt, status: "settled" as const, settledAt: now.toISOString() };
    expect(questStates({ ...facts, mode: "housing", housingSince: now.toISOString(), finance: snapshot([settled]) })).toMatchObject({
      independent: "completed", monthly: "completed", housing: "completed",
    });
    expect(questStates({ ...facts, mode: "housing", housingSince: new Date(now.getTime() + 1000).toISOString(), finance: snapshot([settled]) }).housing).toBe("available");
    const reversed = { ...settled, status: "reversed" as const, reversedAt: now.toISOString() };
    expect(questStates({ ...facts, finance: snapshot([reversed]) })).toMatchObject({
      independent: "review", monthly: "review", housing: "available",
    });
  });

  it("checks the Jakarta calendar month and classifies essential receipts", () => {
    const previous = { ...receipt, status: "settled" as const, settledAt: "2026-11-30T16:59:59Z" };
    const current = { ...previous, id: "bill", kind: "pay" as const, billId: "split", settledAt: "2026-11-30T17:00:00Z" };
    expect(questStates({ ...facts, finance: snapshot([previous, current]) })).toMatchObject({
      independent: "completed", monthly: "available", essentials: "available",
    });
    expect(questStates({ ...facts, finance: snapshot([{ ...current, billId: "essentials" }]) })).toMatchObject({
      monthly: "completed", essentials: "completed",
    });
  });

  it("requires both the plan approval and relevant funding, and routes around missing prerequisites", () => {
    const funding = { ...receipt, kind: "fund" as const, status: "settled" as const, source: "salary" as const, amount: 1_000_000 };
    expect(questStates({ ...facts, finance: snapshot([funding]) }).salary).toBe("available");
    const funded = snapshot([funding], true);
    expect(questStates({ ...facts, finance: funded }).salary).toBe("completed");
    expect(questHref("essentials")).toBe("/app/plan/utama");
    expect(questHref("essentials", funded)).toBe("/app/payments/utama");
    expect(nextAction(funded).title[1]).toBe("Review liquidity");
  });

  it("requires a live two-member room with an approved proposal for the together milestone", () => {
    expect(questStates({ ...facts, hasPartner: true }).together).toBe("pending");
    expect(questStates({ ...facts, hasPartner: true, sharedTargetApproved: true }).together).toBe("completed");
  });
});
