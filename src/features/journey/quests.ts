import type { FinanceSnapshot } from "@/features/finance/store";

export type QuestStatus = "available" | "started" | "pending" | "completed" | "review";
export type LifeMode = "independent" | "together" | "housing";
type QuestFinance = Pick<FinanceSnapshot, "approvedPlan" | "events" | "financials">;
type Copy = readonly [string, string];

export const quests = {
  commuter: {
    title: ["Quest komuter", "Commuter quest"],
    detail: ["Simpan perbandingan hunian atau buka checkpoint stasiun.", "Save a housing comparison or open the station checkpoint."],
  },
  salary: {
    title: ["Gaji pertama", "First salary"],
    detail: ["Setujui rencana dan terima pendanaan gaji simulasi.", "Approve a plan and settle simulated salary funding."],
  },
  together: {
    title: ["Bangun Bersama", "Build Together"],
    detail: ["Masuk ke ruang bersama dan setujui versi target yang sama.", "Join a shared room and agree on the same version of the goal."],
  },
  independent: {
    title: ["Hidup Mandiri", "Independent Living"],
    detail: ["Selesaikan setoran pertama ke tujuan pribadi.", "Settle your first deposit toward your personal goal."],
  },
  essentials: {
    title: ["Kebutuhan harian", "Daily essentials"],
    detail: ["Selesaikan pembayaran kebutuhan penting yang sudah direncanakan.", "Settle a planned payment for an essential expense."],
  },
  housing: {
    title: ["Persiapan Hunian", "House Chaser"],
    detail: ["Pilih tahap Persiapan Hunian dan catat setoran untuk tujuan aktif.", "Choose the House Chaser stage and record a contribution toward your active goal."],
  },
  monthly: {
    title: ["Progres bulan ini", "Monthly progress"],
    detail: ["Catat setidaknya satu setoran atau pembayaran kebutuhan yang berhasil pada bulan ini.", "Settle a contribution or an essential payment during the current month."],
  },
} satisfies Record<string, { title: Copy; detail: Copy }>;

export type QuestId = keyof typeof quests;
export type QuestFacts = {
  mode: LifeMode;
  housingSince?: string;
  scenarioSaved: boolean;
  checkpoint: boolean;
  sharedTargetApproved: boolean | undefined;
  hasPartner: boolean;
  selected?: string;
  finance?: QuestFinance;
  now: Date;
};

const monthInJakarta = new Intl.DateTimeFormat("en", {
  timeZone: "Asia/Jakarta", year: "numeric", month: "numeric",
});

export function questStates(facts: QuestFacts): Record<QuestId, QuestStatus> {
  const { checkpoint, scenarioSaved, finance, sharedTargetApproved, hasPartner, mode, housingSince, now, selected } = facts;
  const events = finance?.events ?? [];
  const savings = events.filter((event) => event.kind === "save");
  const housingReceipts = housingSince ? savings.filter(({ createdAt }) => createdAt >= housingSince) : [];
  const essentials = events.filter((event) => event.kind === "pay" && (event.billId === "rent" || event.billId === "essentials"));
  const salary = events.filter((event) => event.kind === "fund" && (event.source === "salary" || event.source === "external"));
  const milestone = (quest: QuestId, receipts: typeof events, eligible = true): QuestStatus => {
    if (eligible && receipts.some(({ status }) => status === "settled")) return "completed";
    if (eligible && receipts.some(({ status }) => status === "pending")) return "pending";
    if (eligible && receipts.some(({ status }) => status === "reversed")) return "review";
    return selected === quest ? "started" : "available";
  };
  const currentMonth = monthInJakarta.format(now);
  const recent = [...savings, ...essentials].filter(({ createdAt, settledAt }) => {
    const date = new Date(settledAt ?? createdAt);
    return Number.isFinite(date.getTime()) && monthInJakarta.format(date) === currentMonth;
  });
  return {
    commuter: checkpoint || scenarioSaved ? "completed" : selected === "commuter" ? "started" : "available",
    salary: milestone("salary", salary, Boolean(finance?.approvedPlan)),
    together: sharedTargetApproved ? "completed" : hasPartner ? "pending" : selected === "together" ? "started" : "available",
    independent: milestone("independent", savings),
    essentials: milestone("essentials", essentials),
    housing: milestone("housing", housingReceipts, mode === "housing"),
    monthly: milestone("monthly", recent),
  };
}

type Action = { title: Copy; detail: Copy; href: string };

export function nextAction(finance?: QuestFinance): Action {
  if (!finance?.approvedPlan) return {
    title: ["Tinjau rencana", "Review your plan"],
    detail: ["Setujui anggaran sebelum menjalankan transaksi simulasi.", "Approve your budget before making a simulated transaction."],
    href: "/app/plan/utama",
  };
  if (!finance.financials.funded) return {
    title: ["Siapkan pendanaan", "Fund your plan"],
    detail: ["Tambahkan dana terkonfirmasi sesuai rencana yang disetujui.", "Add confirmed funds for your approved plan."],
    href: "/app/fund",
  };
  if (finance.financials.executable.shortfall > 0) return {
    title: ["Tinjau likuiditas", "Review liquidity"],
    detail: ["Periksa kembali kewajiban dan buffer sebelum menambah setoran.", "Review obligations and your reserve before making another contribution."],
    href: "/app/plan/utama",
  };
  if (finance.financials.outstanding > 0) return {
    title: ["Tinjau tagihan", "Review bills"],
    detail: ["Lihat kebutuhan yang masih terbuka dan konfirmasi pembayaran yang sesuai.", "Review open essentials and confirm an appropriate payment."],
    href: "/app/payments/utama",
  };
  if (finance.financials.executable.saving > 0) return {
    title: ["Lanjutkan setoran", "Make a contribution"],
    detail: ["Tinjau jumlah yang masih terjangkau sebelum mengonfirmasi.", "Review the remaining affordable contribution before confirming."],
    href: "/app/goals/utama",
  };
  return {
    title: ["Kunjungi kamar", "Visit your room"],
    detail: ["Lihat pengaruh setoran yang sudah selesai pada progres kamar.", "See how settled contributions affect your room’s progress."],
    href: "/lab/build/home",
  };
}

export function questHref(quest: QuestId, finance?: QuestFinance, mode?: LifeMode) {
  if (quest === "commuter") return "/lab/explore";
  if (quest === "together") return "/lab/build/together#together";
  if (quest === "housing" && mode !== "housing") return "/app/continuity#life-stage";
  if (!finance?.approvedPlan) return "/app/plan/utama";
  if (quest === "salary" || !finance.financials.funded) return "/app/fund";
  if (quest === "essentials") return "/app/payments/utama";
  return "/app/goals/utama";
}
