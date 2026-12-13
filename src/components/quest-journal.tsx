"use client";

import Link from "next/link";
import { ArrowRight, Check, Clock3, Compass, RotateCcw } from "lucide-react";
import { useCollaboration } from "@/features/collaboration/use-collaboration";
import { nextAction, questHref, quests, questStates, type LifeMode, type QuestId, type QuestStatus } from "@/features/journey/quests";
import type { FinanceSnapshot } from "@/features/finance/store";
import { translate, type Language } from "./content";

const statusLabels = {
  available: ["Tersedia", "Available"],
  started: ["Dimulai", "Started"],
  completed: ["Selesai", "Completed"],
  pending: ["Menunggu konfirmasi", "Awaiting confirmation"],
  review: ["Perlu ditinjau", "Review needed"],
} as const;

const statusIcon = { available: Compass, started: Compass, completed: Check, pending: Clock3, review: RotateCcw };
const questIds = Object.keys(quests) as QuestId[];

type FinanceStepProps = {
  language: Language;
  finance?: FinanceSnapshot;
  refresh: () => void;
  financialStatus: "loading" | "ready" | "error";
};

export function FinanceNextStep({ language, finance, refresh, financialStatus }: FinanceStepProps) {
  const t = (copy: readonly [string, string]) => translate(language, copy);
  if (financialStatus === "error") return <div className="panel quest-next">
    <p>{t(["Progres keuangan belum dapat diperiksa.", "Financial progress could not be checked."])}</p>
    <button type="button" className="button secondary" onClick={refresh}>{t(["Coba lagi", "Try again"])}</button>
  </div>;
  if (!finance) return null;
  const action = nextAction(finance);
  return <div className="panel quest-next">
    <div><h2>{t(["Langkah berikutnya", "Next step"])}</h2><p>{t(action.detail)}</p></div>
    <Link className="button primary" href={action.href}>{t(action.title)} <ArrowRight size={16} /></Link>
  </div>;
}

export function QuestJournal({ language, mode, housingSince, finance, scenarioSaved, checkpoint, selected, onSelect, refresh, financialStatus }: FinanceStepProps & {
  mode: LifeMode;
  housingSince?: string;
  scenarioSaved: boolean;
  checkpoint: boolean;
  selected?: string;
  onSelect: (quest: QuestId) => void;
}) {
  const { room } = useCollaboration({ language });
  const t = (copy: readonly [string, string]) => translate(language, copy);
  const active = questStates({
    mode, housingSince, scenarioSaved, checkpoint, selected, finance,
    hasPartner: room?.members.length === 2,
    sharedTargetApproved: room?.goalProposal?.approved,
    now: new Date(),
  });
  return <section className="quest-journal" aria-label={t(["Daftar quest", "Quest list"])}>
    <FinanceNextStep language={language} finance={finance} refresh={refresh} financialStatus={financialStatus} />
    <div className="quest-cards">
      {questIds.map((id) => {
        const quest = quests[id];
        const status: QuestStatus = active[id];
        const Icon = statusIcon[status];
        const waitingForFinance = id !== "commuter" && id !== "together" && financialStatus !== "ready";
        return <article className="panel quest-card" key={id} aria-label={t(quest.title)}>
          <h3>{t(quest.title)}</h3>
          <p>{t(quest.detail)}</p>
          <div className="quest-card-actions">
            <span className="quest-status" data-status={waitingForFinance ? "pending" : status}>
              {waitingForFinance ? <Clock3 size={14} /> : <Icon size={14} />}
              {waitingForFinance ? t(["Belum diperiksa", "Not yet checked"]) : t(statusLabels[status])}
            </span>
            <Link className="subtle-link" href={questHref(id, finance, mode)} onClick={() => onSelect(id)}>
              {status === "completed" ? t(["Lihat", "View"]) : t(["Buka", "Open"])} <ArrowRight size={15} />
              <span className="visually-hidden">{t(quest.title)}</span>
            </Link>
          </div>
        </article>;
      })}
    </div>
  </section>;
}
