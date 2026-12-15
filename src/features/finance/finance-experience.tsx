'use client'

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import Link from 'next/link'
import {
  ArrowDownLeft, ArrowDownRight, ArrowLeft, ArrowRight, ArrowUpRight, Banknote, Check,
  ChevronRight, CircleAlert, Clock3, Compass, House, ListChecks, Plus, ReceiptText, ShieldCheck, Sparkles, Target, Wallet, X,
} from 'lucide-react'
import { scenarios } from '@/game/world'
import { allocateGoalPreview, bills, capacity, demoRent, matchBlend, maxFinanceAmount, personas, suitableProduct } from './model'
import type { EventKind, FinanceOperation, GoalPriority, IncomeSource, LedgerEvent, Outcome, Persona, Plan, ProductChoice, ProductId, Style } from './model'
import type { FinanceSnapshot } from './store'
import styles from './finance.module.css'

type View = 'onboarding' | 'workspace' | 'blend' | 'plan' | 'fund' | 'payments' | 'goals'
type Locale = 'id' | 'en'
type Draft = Omit<Plan, 'version'>

interface Props {
  language: Locale
  onOpenLab?: () => void
  onProgress?: (progress: number) => void
  initialView?: string
  mode?: Persona
  scenario?: keyof typeof scenarios
  furnishingEstimate?: number
  furnishingSource?: string
}

const allViews: View[] = ['onboarding', 'workspace', 'blend', 'plan', 'fund', 'payments', 'goals']
const stylesByName = {
  growth: ['Bertumbuh', 'Growth-oriented'],
  stability: ['Stabil', 'Stability-first'],
  balanced: ['Seimbang', 'Balanced lifestyle'],
  business: ['Wirausaha', 'Entrepreneurial'],
} satisfies Record<Style, [string, string]>

const styleDescriptions = {
  growth: ['Menyiapkan target jangka panjang', 'Prepare for longer-term goals'],
  stability: ['Membangun buffer lebih dulu', 'Build a reserve first'],
  balanced: ['Menyeimbangkan tujuan dan kebutuhan', 'Balance goals and essentials'],
  business: ['Merencanakan pendapatan bervariasi', 'Plan for variable income'],
} satisfies Record<Style, [string, string]>

const productOptions = {
  reserve: { name: ['Cadangan likuid', 'Liquid reserve'], detail: ['Akses cepat untuk kebutuhan mendadak.', 'Quick access for unexpected costs.'] },
  flexible: { name: ['Tabungan fleksibel', 'Flexible savings'], detail: ['Rencana mulai tiga bulan dengan setoran yang bisa ditinjau kembali.', 'A plan of at least three months with adjustable contributions.'] },
  housing: { name: ['Persiapan hunian', 'Housing preparation'], detail: ['Ilustrasi rencana setidaknya 24 bulan untuk target hunian.', 'An illustrative plan of at least 24 months for a housing goal.'] },
} satisfies Record<ProductId, { name: [string, string]; detail: [string, string] }>

const sourceNames: Record<IncomeSource, [string, string]> = {
  external: ['Transfer dari rekening lain', 'Transfer from another account'],
  salary: ['Gaji terkonfirmasi', 'Confirmed salary'],
  allowance: ['Uang saku', 'Allowance'],
  project: ['Penerimaan proyek terkonfirmasi', 'Confirmed project receipt'],
}

const eventNames: Record<EventKind, [string, string]> = {
  fund: ['Dana masuk', 'Funds received'], pay: ['Pembayaran', 'Payment'], save: ['Setoran tujuan', 'Goal contribution'],
}

const statuses = {
  settled: ['Berhasil', 'Settled'], pending: ['Tertunda', 'Pending'], failed: ['Gagal', 'Failed'], reversed: ['Dibalik', 'Reversed'],
} as const

const errorMessages: Record<string, [string, string]> = {
  approve_first: ['Setujui rencana terlebih dahulu.', 'Approve a plan first.'],
  already_paid: ['Tagihan ini sudah dibayar.', 'This bill has already been paid.'],
  insufficient_capacity: ['Dana yang dapat dialokasikan belum cukup untuk setoran ini.', 'Your allocation capacity is too low for this contribution.'],
  insufficient_balance: ['Dana yang tersedia setelah buffer belum cukup.', 'Available funds after the reserve are too low.'],
  bill_in_progress: ['Tagihan ini sudah dibayar atau masih diproses.', 'This bill is paid or already in progress.'],
  operation_conflict: ['Permintaan ini sudah pernah digunakan. Muat ulang lalu coba lagi.', 'This request ID was already used. Reload and try again.'],
  plan_changed: ['Rencana telah berubah di tab lain. Muat ulang sebelum menyetujui.', 'The plan changed in another tab. Reload before approving.'],
  product_mismatch: ['Pilihan tabungan perlu disesuaikan dengan jangka waktu atau kebutuhan akses.', 'Choose savings that fit the time horizon and access requirements.'],
  invalid_request: ['Periksa nominal dan pilih tindakan yang tersedia.', 'Check the amount and select an available action.'],
  unavailable: ['Layanan simulasi belum dapat diakses. Coba lagi.', 'The simulation service is unavailable. Try again.'],
}

function normalizeView(view?: string): View {
  return allViews.find((item) => item === view) ?? 'workspace'
}

function formatMoney(value: number, language: Locale) {
  const formatted = new Intl.NumberFormat(language === 'id' ? 'id-ID' : 'en-ID', { maximumFractionDigits: 0 }).format(value)
  return `Rp${formatted}`
}

function operationKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function requestFinance(persona: Persona, options?: RequestInit): Promise<FinanceSnapshot> {
  const timeout = AbortSignal.timeout(20_000)
  const signal = options?.signal ? AbortSignal.any([timeout, options.signal]) : timeout
  const response = await fetch(`/api/finance?persona=${persona}`, { cache: 'no-store', ...options, signal })
  const result = await response.json() as FinanceSnapshot | { error: string }
  if (!response.ok) throw new Error('error' in result ? result.error : 'unavailable')
  return result as FinanceSnapshot
}

type Confirm = { operation: FinanceOperation; title: string; description: string; trigger: HTMLElement | null }

export default function FinanceExperience({ language, onOpenLab, onProgress, initialView, mode = 'raka', scenario, furnishingEstimate, furnishingSource }: Props) {
  const [navigation, setNavigation] = useState<{ preset?: string; view: View }>(() => ({ preset: initialView, view: normalizeView(initialView) }))
  const view = navigation.preset === initialView ? navigation.view : normalizeView(initialView)
  const [snapshot, setSnapshot] = useState<FinanceSnapshot | null>(null)
  const [confirmation, setConfirmation] = useState<Confirm | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [revision, reload] = useState(0)
  const pendingKey = useRef<{ signature: string; key: string } | null>(null)
  const writeInProgress = useRef(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const focusAfterConfirmation = useRef<{ trigger: HTMLElement | null } | null>(null)
  const reportProgress = useRef(onProgress)
  useEffect(() => { reportProgress.current = onProgress }, [onProgress])

  useEffect(() => {
    if (confirmation || busy || !focusAfterConfirmation.current) return
    const { trigger } = focusAfterConfirmation.current
    focusAfterConfirmation.current = null
    if (trigger?.isConnected && !trigger.matches(':disabled')) {
      trigger.focus()
      if (document.activeElement === trigger) return
    }
    heading.current?.focus()
  }, [busy, confirmation, view])

  useEffect(() => {
    const controller = new AbortController()
    requestFinance(mode, { signal: controller.signal }).then((data) => {
      if (controller.signal.aborted) return
      setSnapshot(data)
      reportProgress.current?.(data.financials.progress)
    }).catch(() => {
      if (!controller.signal.aborted) setError('unavailable')
    })
    return () => controller.abort()
  }, [mode, revision])

  const languageIndex = language === 'id' ? 0 : 1
  const t = (id: string, en: string) => languageIndex === 0 ? id : en
  const money = (amount: number) => formatMoney(amount, language)
  const names: Record<View, string> = {
    onboarding: t('Mulai', 'Get started'), workspace: t('Ringkasan', 'Overview'),
    blend: 'Financial Blend', plan: t('Rencana', 'Plan'), fund: t('Isi dana', 'Add funds'),
    payments: t('Bayar', 'Pay'), goals: t('Tujuan', 'Goal'),
  }
  const titles: Record<View, string> = {
    onboarding: t('Mulai dari tujuanmu', 'Start with your goal'),
    workspace: t('Ruang finansial', 'Financial workspace'),
    blend: t('Temukan gaya finansialmu', 'Find your financial style'),
    plan: t('Rancang alokasi bulanan', 'Plan your monthly allocation'),
    fund: t('Isi dana simulasi', 'Add simulated funds'),
    payments: t('Bayar kebutuhanmu', 'Pay your essentials'),
    goals: t('Menabung untuk tujuanmu', 'Save toward your goal'),
  }

  function changeView(next: View) {
    setError('')
    setNotice('')
    setNavigation({ preset: initialView, view: next })
  }

  async function commit(operation: FinanceOperation, nextView?: View) {
    if (writeInProgress.current) return
    writeInProgress.current = true
    setBusy(true)
    setError('')
    setNotice('')
    const signature = JSON.stringify(operation)
    if (pendingKey.current?.signature !== signature) pendingKey.current = { signature, key: operationKey() }
    try {
      const data = await requestFinance(mode, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...operation, key: pendingKey.current.key }),
      })
      pendingKey.current = null
      setSnapshot(data)
      reportProgress.current?.(data.financials.progress)
      dismissConfirmation(nextView)
      if (nextView) setNavigation({ preset: initialView, view: nextView })
      setNotice(t('Perubahan tersimpan.', 'Changes saved.'))
    } catch (exception) {
      const code = exception instanceof Error ? exception.message : 'unavailable'
      setError(code in errorMessages ? code : 'unavailable')
    } finally {
      writeInProgress.current = false
      setBusy(false)
    }
  }

  function review(operation: FinanceOperation, title: string, description: string) {
    const focused = document.activeElement
    const trigger = focused instanceof HTMLElement && focused !== document.body ? focused : null
    setNotice('')
    setError('')
    setConfirmation({ operation, title, description, trigger })
  }

  function dismissConfirmation(nextView?: View) {
    if (confirmation || nextView) {
      focusAfterConfirmation.current = {
        trigger: nextView && nextView !== view ? null : confirmation?.trigger ?? null,
      }
    }
    setConfirmation(null)
  }

  const data = snapshot?.owner === mode ? snapshot : null
  const errorText = error ? (errorMessages[error] ?? errorMessages.unavailable)[languageIndex] : ''
  const roomName = view === 'plan' ? furnishingSource?.trim() : undefined
  const backLabel = t('Kembali ke kamar', 'Back to room')
  const roomReturn = onOpenLab
    ? <button type="button" onClick={onOpenLab} className={styles.back}><ArrowLeft size={17} aria-hidden="true" />{backLabel}</button>
    : <Link href="/lab/build/studio" className={styles.back}><ArrowLeft size={17} aria-hidden="true" />{backLabel}</Link>

  return (
    <section className={styles.experience} aria-label={t('Simulasi keuangan', 'Banking simulation')}>
      <aside className={styles.sidebar}>
        <div className={styles.sidebarTop}>
          <div className={styles.mark}><Wallet aria-hidden="true" size={21} /></div>
          <div><strong>My Lab</strong><small>{t('Ruang finansial', 'Financial space')}</small></div>
        </div>
        <nav aria-label={t('Menu finansial', 'Financial navigation')} className={styles.nav}>
          {([
            ['workspace', House], ['blend', Sparkles], ['plan', ListChecks], ['fund', Plus], ['payments', ReceiptText], ['goals', Target],
          ] as const).map(([item, Icon]) => (
            <button type="button" key={item} className={view === item ? styles.active : ''} aria-current={view === item ? 'page' : undefined} onClick={() => changeView(item)}>
              <Icon size={18} aria-hidden="true" /><span>{names[item]}</span>
            </button>
          ))}
        </nav>
        {!roomName && roomReturn}
      </aside>
      <div className={styles.main}>
        <header className={styles.heading}>
          <span className={styles.simulation}><ShieldCheck aria-hidden="true" size={15} />{t('Simulasi demo kompetisi', 'Competition demo simulation')}</span>
          <h1 ref={heading} tabIndex={-1}>{titles[view]}</h1>
          {roomName && <div className={styles.roomContext}>
            <p><House size={16} aria-hidden="true" /> <span>{t('Ruang asal', 'Source room')} <strong>{roomName}</strong></span></p>
            {roomReturn}
          </div>}
        </header>
        {!data && <div className={styles.panel}>
          <p role="status">{errorText || t('Memuat akun simulasi…', 'Loading simulated account…')}</p>
          {errorText && <button className={styles.primary} onClick={() => { setError(''); reload((value) => value + 1) }}>{t('Coba lagi', 'Retry')}</button>}
        </div>}
        {data && <>
          {!confirmation && errorText && <div className={styles.alert} role="alert"><CircleAlert size={18} aria-hidden="true" /> {errorText} <button onClick={() => { setError(''); reload((value) => value + 1) }}>{t('Muat ulang', 'Reload')}</button></div>}
          {notice && <div className={styles.success} role="status"><Check size={18} aria-hidden="true" /> {notice}</div>}
          {view === 'onboarding' && (
            <div className={styles.panel}>
              <div className={styles.goalIcon}><Target aria-hidden="true" size={22} /></div>
              <h2>{t(`Tujuan demo ${personas[mode].name}`, `${personas[mode].name}’s demo goal`)}</h2>
              <p>{t(`Mulai dengan target ${money(data.financials.target)}. Sesuaikan nominal dan buffer sebelum menyetujui rencana.`, `Start with a ${money(data.financials.target)} target. Adjust the amount and reserve before approving your plan.`)}</p>
              <div className={styles.actions}>
                <button className={styles.primary} type="button" onClick={() => changeView('blend')}>Financial Blend <ArrowRight size={16} aria-hidden="true" /></button>
                <button className={styles.secondary} type="button" onClick={() => changeView('plan')}>{t('Langsung ke rencana', 'Go to plan')}</button>
              </div>
            </div>
          )}
          {view === 'workspace' && (
            <Workspace data={data} language={language} names={names} onNavigate={changeView} />
          )}
          {view === 'blend' && (
            <Blend language={language} current={data.blend} busy={busy} onChoose={(style) => void commit({ type: 'blend', style }, 'plan')} />
          )}
          {view === 'plan' && (
            <PlanPanel key={data.plan.version} data={data} language={language} busy={busy} scenario={scenario} furnishingEstimate={furnishingEstimate} furnishingSource={furnishingSource} onApprove={(plan) => review(
              { type: 'approve', expectedVersion: data.plan.version, plan },
              t('Setujui rencana simulasi?', 'Approve this simulated plan?'),
              t(`Targetmu ${money(plan.target)} dengan buffer ${money(plan.buffer)}.`, `Your target is ${money(plan.target)} with a ${money(plan.buffer)} reserve.`),
            )} />
          )}
          {(view === 'fund' || view === 'payments' || view === 'goals') && <>
            {!data.approvedPlan && <div className={styles.alert}><CircleAlert size={18} aria-hidden="true" /> {t('Setujui rencana sebelum melakukan transaksi.', 'Approve a plan before making a transaction.')} <button onClick={() => changeView('plan')}>{names.plan}</button></div>}
            {view === 'fund' && (
              <Funding key={data.accountId} data={data} language={language} busy={busy} onReview={(amount, source, outcome) => review(
                { type: 'fund', amount, source, outcome },
                t('Tinjau penambahan dana', 'Review funding'),
                t(`${money(amount)} · ${sourceNames[source][0]} · ${statuses[outcome][0]}`, `${money(amount)} · ${sourceNames[source][1]} · ${statuses[outcome][1]}`),
              )} />
            )}
            {view === 'payments' && (
              <Payments data={data} language={language} busy={busy} onReview={(bill, outcome) => review(
                { type: 'pay', billId: bill.id, outcome },
                t('Tinjau pembayaran simulasi', 'Review simulated payment'),
                `${t(bill.idLabel, bill.enLabel)} · ${money(bill.amount)} · ${statuses[outcome][languageIndex]}`,
              )} />
            )}
            {view === 'goals' && (
              <><Goal key={data.accountId} data={data} language={language} busy={busy} onReview={(amount, outcome) => review(
                { type: 'save', amount, outcome },
                t('Tinjau setoran tujuan', 'Review goal contribution'),
                t(`${money(amount)} · ${statuses[outcome][0]}. Progres mengikuti setoran yang berhasil.`, `${money(amount)} · ${statuses[outcome][1]}. Progress follows settled contributions.`),
              )} />
              <ProductPanel key={data.accountId + '-product'} data={data} language={language} busy={busy} onReview={(choice) => review(
                { type: 'product', choice },
                t('Simpan pilihan tabungan ilustratif', 'Save the illustrative savings choice'),
                t(...productOptions[choice.id].name),
              )} /></>
            )}
          </>}
          {view !== 'blend' && view !== 'plan' && (
            <History data={data} language={language} busy={busy} onAdjust={(event, outcome) => {
              const operation: FinanceOperation = outcome === 'reversed' ? { type: 'reverse', id: event.id } : { type: 'resolve', id: event.id, outcome }
              review(operation, t('Konfirmasi perubahan kuitansi', 'Confirm receipt update'), `${money(event.amount)} · ${statuses[outcome][languageIndex]}`)
            }} />
          )}
        </>}
      </div>
      {confirmation && <ConfirmationDialog
        confirmation={confirmation}
        language={language}
        busy={busy}
        error={errorText}
        onClose={() => { dismissConfirmation(); setError('') }}
        onConfirm={() => void commit(confirmation.operation, confirmation.operation.type === 'approve' ? 'fund' : undefined)}
      />}
    </section>
  )
}

interface BaseProps { data: FinanceSnapshot; language: Locale }

function Workspace({ data, language, names, onNavigate }: BaseProps & { names: Record<View, string>; onNavigate: (view: View) => void }) {
  const t = (id: string, en: string) => language === 'id' ? id : en
  const { financials, owner } = data
  const money = (value: number) => formatMoney(value, language)
  const next = !data.approvedPlan
    ? 'plan' : !financials.funded
      ? 'fund' : financials.outstanding
        ? 'payments' : owner === 'dimas' && financials.saved > 0
          ? 'plan' : 'goals'
  const nextReason = {
    plan: data.approvedPlan
      ? t('Tinjau kembali kontribusi saat pendapatan proyek berubah.', 'Review your contribution when projected project income changes.')
      : t('Tinjau anggaran dan buffer sebelum mengisi saldo.', 'Review your budget and reserve before adding funds.'),
    fund: t('Catat penerimaan untuk memulai transaksi simulasi.', 'Record a receipt to start making simulated transactions.'),
    payments: t(`Ada ${money(financials.outstanding)} tagihan rutin yang perlu ditinjau.`, `Review ${money(financials.outstanding)} in outstanding bills.`),
    goals: financials.executable.saving > 0
      ? t(`Kamu bisa menyetor hingga ${money(financials.executable.saving)} ke tujuan.`, `You can contribute up to ${money(financials.executable.saving)} to your goal.`)
      : t('Tinjau progres dan kapasitas untuk setoran berikutnya.', 'Review your progress and the capacity for your next contribution.'),
  }[next]
  return <>
    <div className={styles.overviewGrid}>
      <div className={styles.balanceCard}>
        <div><Wallet size={19} aria-hidden="true" /><span>{t('Dompet simulasi', 'Demo wallet')}</span></div>
        <span className={styles.accountName}>{personas[owner].name} • My Lab</span>
        <span className={styles.balanceLabel}>{t('Saldo tercatat', 'Recorded balance')}</span>
        <strong>{money(financials.balance)}</strong>
        <span className={styles.balanceExtra}>{t('Buffer rencana', 'Planned reserve')} {money(financials.buffer)}</span>
        <span className={styles.balanceExtra}>{t('Saldo setelah buffer', 'Balance after reserve')} {money(Math.max(0, financials.balance - financials.buffer))}</span>
      </div>
      <div className={styles.goalCard}>
        <div className={styles.goalIcon}><Target size={23} aria-hidden="true" /></div>
        <strong>{t('Progres tujuan', 'Goal progress')}</strong>
        <div className={styles.goalValue}>{money(financials.saved)} <span>/ {money(financials.target)}</span></div>
        <Progress value={financials.progress} label={t('Progres tujuan', 'Goal progress')} />
        <button type="button" className={styles.textButton} onClick={() => onNavigate('goals')}>
          {t('Lihat tujuan', 'View goal')} <ArrowRight size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
    <div className={styles.nextAction}>
      <Compass size={22} aria-hidden="true" />
      <div><strong>{t('Langkah berikutnya', 'Next step')}</strong><span>{nextReason}</span></div>
      <button type="button" className={styles.primary} onClick={() => onNavigate(next)}>{names[next]} <ChevronRight size={17} aria-hidden="true" /></button>
    </div>
    {owner === 'dimas' && <div className={styles.panel}>
      <h2>{t('Arus kas kreator', 'Creator cash flow')}</h2>
      <div className={styles.estimate}>
        <div><span>{t('Perkiraan pendapatan bulanan', 'Projected monthly income')}</span><strong>{money(data.plan.income)}</strong></div>
        <div><span>{t('Penerimaan proyek terkonfirmasi', 'Confirmed project receipts')}</span><strong>{money(financials.confirmedProjectReceipts)}</strong></div>
      </div>
      <p>{t('Sisakan dana untuk kebutuhan dan buffer. Tinjau ulang kontribusi setelah proyeksi proyek berubah.', 'Set aside essentials and a reserve. Review your contribution when project projections change.')}</p>
    </div>}
  </>
}

function Choice({ children, active, onClick }: { children: ReactNode; active: boolean; onClick: () => void }) {
  return <button type="button" className={`${styles.choice} ${active ? styles.selected : ''}`} onClick={onClick} aria-pressed={active}>{children}</button>
}

function Blend({ language, current, busy, onChoose }: {
  language: Locale; current: FinanceSnapshot['blend']; busy: boolean; onChoose: (style: Style | 'skip') => void
}) {
  const t = (id: string, en: string) => language === 'id' ? id : en
  const [profile, setProfile] = useState([80, 60, 50, 30])
  const [compare, setCompare] = useState(false)
  const [selection, setSelection] = useState<FinanceSnapshot['blend']>(current)
  const matches = matchBlend(profile)
  return <div className={styles.panel}>
    <h2>{t('Prioritasmu saat ini', 'Your priorities today')}</h2>
    <p>{t('Sesuaikan empat preferensi atau langsung pilih gaya yang terasa cocok.', 'Adjust four preferences or choose the style that feels right for you.')}</p>
    <div className={styles.fieldGrid}>
      {[
        t('Pertumbuhan', 'Growth'), t('Stabilitas', 'Stability'), t('Gaya hidup', 'Lifestyle'), t('Usaha', 'Business'),
      ].map((name, index) => <label key={name} className={styles.slider}>{name}<output>{profile[index]}</output>
        <input type="range" min={0} max={100} value={profile[index]} onChange={(event) => setProfile((previous) => previous.map((item, position) => position === index ? Number(event.target.value) : item))} />
      </label>)}
    </div>
    <button type="button" className={styles.secondary} onClick={() => { setCompare(true); setSelection(matches[0].style) }}>
      <Sparkles size={17} aria-hidden="true" /> {t('Cocokkan gaya', 'Match a style')}
    </button>
    <div className={styles.styleGrid}>
      {(Object.keys(stylesByName) as Style[]).map((style) => <Choice key={style} active={selection === style} onClick={() => setSelection(style)}>
        <strong>{t(...stylesByName[style])}</strong>
        {compare && <small>{Math.round(matches.find((item) => item.style === style)!.similarity)}% {t('cocok', 'match')}</small>}
        {!compare && <small>{t(...styleDescriptions[style])}</small>}
      </Choice>)}
    </div>
    {compare && <p>{t('Skor memakai rata-rata selisih empat preferensi. Kamu bebas memilih gaya lain.', 'The score uses the average difference across four preferences. You can choose any style.')}</p>}
    <div className={styles.actions}>
      <button type="button" className={styles.primary} onClick={() => selection && onChoose(selection)} disabled={!selection || busy}>{t('Gunakan pilihan', 'Use selection')} <ArrowRight size={17} aria-hidden="true" /></button>
      <button type="button" className={styles.secondary} onClick={() => onChoose('skip')} disabled={busy}>{t('Lewati', 'Skip')}</button>
    </div>
  </div>
}

function MoneyField({ name, value, onChange, min = 0 }: { name: string; value: number; onChange: (value: number) => void; min?: number }) {
  return <label className={styles.field}>{name}<span><span>Rp</span><input type="number" inputMode="numeric" min={min} max={maxFinanceAmount} step={1} required value={value} onChange={(event) => onChange(Number(event.target.value))} /></span></label>
}

function PlanPanel({ data, language, busy, scenario, furnishingEstimate, furnishingSource, onApprove }: BaseProps & {
  busy: boolean
  scenario: Props['scenario']
  furnishingEstimate?: number
  furnishingSource?: string
  onApprove: (plan: Draft) => void
}) {
  const t = (id: string, en: string) => language === 'id' ? id : en
  const money = (value: number) => formatMoney(value, language)
  const [draft, setDraft] = useState<Draft>({
    income: data.plan.income, expenses: data.plan.expenses, buffer: data.plan.buffer,
    contribution: data.plan.contribution, target: data.plan.target,
  })
  const plan = capacity(draft.income, draft.expenses, 0, draft.buffer, draft.contribution)
  const [costs, setCosts] = useState({ current: 3_800_000, future: 4_500_000 })
  const [appliedScenario, setAppliedScenario] = useState<Props['scenario']>()
  const budgetHeading = useRef<HTMLHeadingElement>(null)
  const setup = typeof furnishingEstimate === 'number' && Number.isSafeInteger(furnishingEstimate) && furnishingEstimate >= 0 && furnishingEstimate <= maxFinanceAmount
    ? furnishingEstimate : undefined
  const creator = data.owner === 'dimas'
  const gap = Math.max(0, costs.future - costs.current)
  const headroom = Math.max(0, draft.income - draft.expenses - draft.buffer)
  const rehearsal = Math.min(gap, headroom, draft.contribution)
  const fields: [keyof Draft, string, number?][] = [
    ['income', creator
      ? t('Proyeksi pendapatan bulanan', 'Projected monthly income')
      : t('Estimasi penghasilan bulanan', 'Estimated monthly income')],
    ['expenses', t('Kebutuhan dan tagihan', 'Essentials and obligations')],
    ['buffer', t('Buffer likuid', 'Liquid reserve')],
    ['contribution', t('Kontribusi yang diinginkan', 'Desired contribution')],
    ['target', t('Target tujuan', 'Goal target'), 1],
  ]
  return <>
    {scenario ? <HousingForecast key={scenario} scenario={scenarios[scenario]} language={language} setup={setup} furnishingSource={furnishingSource}
      baseEssentials={personas[data.owner].expenses - demoRent}
      draftExpenses={draft.expenses}
      appliedExpenses={appliedScenario === scenario ? draft.expenses : undefined}
      onApply={(expenses) => {
        setDraft((previous) => ({ ...previous, expenses }))
        setCosts((previous) => ({ ...previous, future: expenses }))
        setAppliedScenario(scenario)
      }}
      onReviewBudget={() => budgetHeading.current?.focus()}
    /> : setup !== undefined && <section className={styles.panel} aria-label={t('Furnitur ruang', 'Room furnishings')}>
      <h2>{t('Furnitur ruang', 'Room furnishings')}</h2>
      <dl className={styles.allocations}>
        <FurnishingCost amount={setup} source={furnishingSource} language={language} />
      </dl>
    </section>}
    <form className={styles.panel} onSubmit={(event) => { event.preventDefault(); onApprove(draft) }}>
    <div className={styles.panelHeading}><h2 ref={budgetHeading} className={styles.budgetHeading} tabIndex={-1}>{t('Anggaran untuk satu bulan', 'One-month budget')}</h2>
      {data.approvedPlan && <span className={styles.tag}>{t('Disetujui', 'Approved')} v{data.approvedPlan.version}</span>}
    </div>
    <p>{t('Penghasilan di sini adalah estimasi perencanaan. Saldo akun berubah melalui transaksi simulasi yang berhasil.', 'Income here is a planning estimate. The account balance changes through settled simulated transactions.')}</p>
    {creator && <div className={styles.creatorHint}>
      <Sparkles size={17} aria-hidden="true" />
      <div>
        <strong>{t('Playbook pendapatan tidak tetap', 'Variable-income playbook')}</strong>
        <p>{t('Catat penerimaan hanya setelah proyek dibayar. Jika proyeksi bulan ini turun, tinjau kontribusi dan pertahankan kebutuhan pokok.', 'Record a receipt once the project is paid. If monthly income projections fall, review the contribution and protect essentials.')}</p>
      </div>
    </div>}
    <div className={styles.fieldGrid}>
      {fields.map(([key, label, min]) => <MoneyField key={key} name={label} value={draft[key]} min={min} onChange={(value) => {
        if (key === 'expenses') setAppliedScenario(undefined)
        setDraft((previous) => ({ ...previous, [key]: value }))
      }} />)}
    </div>
    {creator && <button type="button" className={styles.secondary}
      onClick={() => setDraft((previous) => ({ ...previous, income: 4_200_000 }))}>
      {t('Uji proyeksi turun ke Rp4.200.000', 'Try a lower Rp4,200,000 projection')}
    </button>}
    <div className={styles.estimate}>
      <div><span>{t('Perkiraan kontribusi layak', 'Estimated affordable saving')}</span><strong>{money(plan.saving)}</strong></div>
      <div><span>{t('Perkiraan kekurangan likuiditas', 'Estimated liquidity shortfall')}</span><strong>{money(plan.shortfall)}</strong></div>
    </div>
    <h3>{t('Coba perubahan biaya hidup', 'Rehearse a change in living costs')}</h3>
    <div className={styles.fieldGrid}>
      <MoneyField name={t('Biaya saat ini', 'Current costs')} value={costs.current} onChange={(current) => setCosts({ ...costs, current })} />
      <MoneyField name={t('Biaya setelah pindah', 'Costs after moving')} value={costs.future} onChange={(future) => setCosts({ ...costs, future })} />
    </div>
    <p>{t('Selisih biaya', 'Monthly increase')} <strong>{money(gap)}</strong> · {t('Setoran latihan yang layak', 'Affordable rehearsal')} <strong>{money(rehearsal)}</strong></p>
    <button type="submit" className={styles.primary} disabled={busy}>{t('Tinjau persetujuan', 'Review approval')} <ArrowRight size={16} aria-hidden="true" /></button>
  </form><MultiGoalPreview language={language} feasible={plan.saving} contribution={data.plan.contribution} /></>
}

function FurnishingCost({ amount, source, language }: { amount: number; source?: string; language: Locale }) {
  const roomName = source?.trim()
  return <div>
    <dt>{language === 'id' ? 'Estimasi furnitur sekali beli' : 'One-time furnishing estimate'}</dt>
    <dd>{formatMoney(amount, language)}</dd>
    {roomName && <dd className={styles.furnishingSource}>{language === 'id' ? `Dari tata letak ${roomName}` : `From the ${roomName} layout`}</dd>}
  </div>
}

function HousingForecast({ scenario, language, setup, furnishingSource, baseEssentials, draftExpenses, appliedExpenses, onApply, onReviewBudget }: {
  scenario: (typeof scenarios)[keyof typeof scenarios]
  language: Locale
  setup?: number
  furnishingSource?: string
  baseEssentials: number
  draftExpenses: number
  appliedExpenses?: number
  onApply: (expenses: number) => void
  onReviewBudget: () => void
}) {
  const t = (id: string, en: string) => language === 'id' ? id : en
  const money = (value: number) => formatMoney(value, language)
  const titleId = useId()
  const [rent, setRent] = useState(scenario.rent)
  const [essentials, setEssentials] = useState(baseEssentials)
  const recurring = rent + essentials
  const valid = [rent, essentials].every((value) => Number.isSafeInteger(value) && value >= 0) && recurring <= maxFinanceAmount
  const applied = valid && appliedExpenses === recurring
  return <section className={styles.panel} aria-labelledby={titleId}>
    <div className={styles.forecastTitle}>
      <House size={20} aria-hidden="true" />
      <div>
        <h2 id={titleId}>{t('Estimasi hunian dari Lab', 'Housing estimate from the Lab')}</h2>
        <p>{t(scenario.id, scenario.en)} · {scenario.commute} {t('menit perjalanan', 'minutes of commute')}</p>
      </div>
    </div>
    <div className={styles.fieldGrid}>
      <MoneyField name={t('Estimasi sewa per bulan', 'Estimated monthly rent')} value={rent} onChange={setRent} />
      <MoneyField name={t('Kebutuhan rutin lain per bulan', 'Other monthly essentials')} value={essentials} onChange={setEssentials} />
    </div>
    {valid ? <dl className={styles.allocations} aria-live="polite">
      <div><dt>{t('Estimasi kebutuhan bulanan', 'Estimated monthly essentials')}</dt><dd>{money(recurring)}</dd></div>
      {setup !== undefined && <>
        <FurnishingCost amount={setup} source={furnishingSource} language={language} />
        <div><dt>{t('Estimasi pengeluaran bulan pertama', 'Estimated first-month costs')}</dt><dd>{money(recurring + setup)}</dd></div>
      </>}
    </dl> : <p role="status">{t('Masukkan nominal rupiah bulat dalam batas anggaran.', 'Enter whole rupiah amounts within the budget limit.')}</p>}
    {setup === undefined && <p>{t('Buka rencana dari editor ruang untuk menyertakan estimasi furnitur.', 'Open the plan from the room editor to include the furnishing estimate.')}</p>}
    <p>{t(
      `Terapkan kebutuhan bulanan ke anggaran dan perkiraan biaya setelah pindah. Tagihan sewa pada simulasi pembayaran sebesar ${money(demoRent)}.`,
      `Apply the monthly essentials to the budget and expected costs after moving. The rent bill in the payment simulation is ${money(demoRent)}.`,
    )}</p>
    {valid && draftExpenses !== recurring && <p>{t(
      `Kebutuhan di rancangan saat ini ${money(draftExpenses)}. Terapkan ${money(recurring)} dari estimasi ini.`,
      `The budget draft has ${money(draftExpenses)} in essentials. Apply this estimate to use ${money(recurring)}.`,
    )}</p>}
    <div className={styles.actions}>
      <button type="button" className={applied ? styles.secondary : styles.primary} disabled={!valid} onClick={() => onApply(recurring)}>{t('Gunakan estimasi hunian', 'Use housing estimate')}</button>
      {applied && <button type="button" className={styles.textButton} onClick={onReviewBudget}>{t('Tinjau anggaran bulanan', 'Review monthly budget')} <ArrowRight size={16} aria-hidden="true" /></button>}
    </div>
    {applied && <p role="status">{t('Estimasi diterapkan ke rancangan anggaran.', 'Estimate applied to the budget draft.')}</p>}
  </section>
}

function MultiGoalPreview({ language, feasible, contribution }: { language: Locale; feasible: number; contribution: number }) {
  const t = (id: string, en: string) => language === 'id' ? id : en
  const money = (value: number) => formatMoney(value, language)
  const titleId = useId()
  const [priority, setPriority] = useState<GoalPriority>('primary')
  const [desired, setDesired] = useState({ primary: contribution, secondary: 250_000 })
  const { allocations, unallocated } = allocateGoalPreview(feasible, desired, priority)
  return <section className={styles.panel} aria-labelledby={titleId}>
    <h2 id={titleId}>{t('Pratinjau alokasi dua tujuan', 'Two-goal allocation preview')}</h2>
    <p>{t('Coba membagi kontribusi layak dari anggaran. Alokasi ini berupa pratinjau.', 'Try splitting the contribution available in your budget. This allocation is a preview.')}</p>
    <label className={styles.field}>{t('Dahulukan tujuan', 'Prioritize a goal')}
      <select value={priority} onChange={(event) => setPriority(event.target.value === 'secondary' ? 'secondary' : 'primary')}>
        <option value="primary">{t('Tujuan utama', 'Primary goal')}</option>
        <option value="secondary">{t('Tujuan kedua', 'Second goal')}</option>
      </select>
    </label>
    <div className={styles.fieldGrid}>
      <MoneyField name={t('Setoran yang diinginkan untuk tujuan utama', 'Desired primary goal contribution')} value={desired.primary} onChange={(primary) => setDesired((previous) => ({ ...previous, primary }))} />
      <MoneyField name={t('Setoran yang diinginkan untuk tujuan kedua', 'Desired second goal contribution')} value={desired.secondary} onChange={(secondary) => setDesired((previous) => ({ ...previous, secondary }))} />
    </div>
    <dl className={styles.allocations} aria-live="polite" aria-atomic="true">
      <div><dt>{t('Alokasi tujuan utama', 'Primary goal allocation')}</dt><dd>{money(allocations.primary)}</dd></div>
      <div><dt>{t('Alokasi tujuan kedua', 'Second goal allocation')}</dt><dd>{money(allocations.secondary)}</dd></div>
      <div><dt>{t('Kapasitas tersisa', 'Remaining capacity')}</dt><dd>{money(unallocated)}</dd></div>
    </dl>
    {feasible <= 0 && <p>{t('Kapasitas kontribusi saat ini Rp0.', 'Current contribution capacity is Rp0.')}</p>}
  </section>
}

function OutcomeField({ language, value, onChange }: { language: Locale; value: Outcome; onChange: (value: Outcome) => void }) {
  const index = language === 'id' ? 0 : 1
  return <label className={styles.field}>{language === 'id' ? 'Skenario simulasi' : 'Simulation scenario'}
    <select value={value} onChange={(event) => onChange(event.target.value as Outcome)}>
      {(['settled', 'pending', 'failed'] as const).map((status) => <option key={status} value={status}>{statuses[status][index]}</option>)}
    </select>
  </label>
}

function Funding({ data, language, busy, onReview }: BaseProps & { busy: boolean; onReview: (amount: number, source: IncomeSource, outcome: Outcome) => void }) {
  const t = (id: string, en: string) => language === 'id' ? id : en
  const [amount, setAmount] = useState<number>(personas[data.owner].funding)
  const [source, setSource] = useState<IncomeSource>(personas[data.owner].source)
  const [outcome, setOutcome] = useState<Outcome>('settled')
  return <form className={styles.panel} onSubmit={(event) => { event.preventDefault(); onReview(amount, source, outcome) }}>
    <h2>{t('Sumber dana', 'Source of funds')}</h2>
    <p>{t('Pilih penerimaan terkonfirmasi dan nominal yang ingin dialokasikan ke dompet simulasi.', 'Choose a confirmed receipt and the amount to allocate to the demo wallet.')}</p>
    {data.owner === 'dimas' && <div className={styles.estimate}>
      <div><span>{t('Perkiraan pendapatan bulanan', 'Projected monthly income')}</span><strong>{formatMoney(data.plan.income, language)}</strong></div>
      <div><span>{t('Penerimaan proyek terkonfirmasi', 'Confirmed project receipts')}</span><strong>{formatMoney(data.financials.confirmedProjectReceipts, language)}</strong></div>
    </div>}
    <label className={styles.field}>{t('Jenis penerimaan', 'Income source')}
      <select value={source} onChange={(event) => setSource(event.target.value as IncomeSource)}>
        {(Object.keys(sourceNames) as IncomeSource[]).map((item) => <option key={item} value={item}>{t(...sourceNames[item])}</option>)}
      </select>
    </label>
    <div className={styles.fieldGrid}>
      <MoneyField name={t('Nominal dana masuk', 'Funding amount')} value={amount} onChange={setAmount} min={1} />
      <OutcomeField language={language} value={outcome} onChange={setOutcome} />
    </div>
    <button type="submit" className={styles.primary} disabled={!data.approvedPlan || busy}>{t('Tinjau pengisian dana', 'Review the funding')} <ArrowRight size={16} aria-hidden="true" /></button>
  </form>
}

function Payments({ data, language, busy, onReview }: BaseProps & { busy: boolean; onReview: (bill: typeof bills[number], outcome: Outcome) => void }) {
  const t = (id: string, en: string) => language === 'id' ? id : en
  const [outcome, setOutcome] = useState<Outcome>('settled')
  const { financials } = data
  return <div className={styles.panel}>
    <h2>{t('Tagihan simulasi', 'Simulated bills')}</h2>
    <p>{t('Dana tersedia setelah buffer', 'Funds available after reserve')} <strong>{formatMoney(Math.max(0, financials.balance - financials.buffer), language)}</strong></p>
    <OutcomeField language={language} value={outcome} onChange={setOutcome} />
    <div className={styles.rows}>{bills.map((bill) => {
      const paid = financials.paidBills.includes(bill.id)
      const pending = data.events.some((event) => event.billId === bill.id && event.status === 'pending')
      return <div key={bill.id} className={styles.row} role="group" aria-label={t(bill.idLabel, bill.enLabel)}>
        <div className={styles.rowIcon}><ReceiptText size={19} aria-hidden="true" /></div>
        <div className={styles.rowTitle}><strong>{t(bill.idLabel, bill.enLabel)}</strong><small>{t(bill.idDetail, bill.enDetail)}</small></div>
        <strong>{formatMoney(bill.amount, language)}</strong>
        {paid || pending
          ? <span className={styles.tag}>{paid ? t('Lunas', 'Paid') : t('Tertunda', 'Pending')}</span>
          : <button type="button" className={styles.secondary} disabled={!data.approvedPlan || busy} onClick={() => onReview(bill, outcome)}>{t('Bayar', 'Pay')}</button>}
      </div>
    })}</div>
  </div>
}

function Progress({ value, label }: { value: number; label: string }) {
  const percentage = Math.round(value * 100)
  return <div className={styles.progressLine}>
    <progress max={1} value={value} aria-label={label} />
    <span>{percentage}%</span>
  </div>
}

function Goal({ data, language, busy, onReview }: BaseProps & { busy: boolean; onReview: (amount: number, outcome: Outcome) => void }) {
  const t = (id: string, en: string) => language === 'id' ? id : en
  const money = (value: number) => formatMoney(value, language)
  const [amount, setAmount] = useState(data.approvedPlan?.contribution || personas[data.owner].contribution)
  const [outcome, setOutcome] = useState<Outcome>('settled')
  const { financials } = data
  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); onReview(amount, outcome) }
  return <form className={styles.panel} onSubmit={submit}>
    <div className={styles.panelHeading}><h2>{t('Saldo tujuan dari setoran berhasil', 'Goal balance from settled contributions')}</h2><Target size={22} aria-hidden="true" /></div>
    <div className={styles.goalValue}>{money(financials.saved)} <span>/ {money(financials.target)}</span></div>
    <Progress value={financials.progress} label={t('Progres tujuan', 'Goal progress')} />
    <div className={styles.estimate}>
      <div><span>{t('Bisa disetor sekarang', 'Available to contribute')}</span><strong>{money(financials.executable.saving)}</strong></div>
      <div><span>{t('Kekurangan likuiditas', 'Liquidity shortfall')}</span><strong>{money(financials.executable.shortfall)}</strong></div>
    </div>
    <div className={styles.fieldGrid}>
      <MoneyField name={t('Nominal setoran', 'Contribution amount')} value={amount} min={1} onChange={setAmount} />
      <OutcomeField language={language} value={outcome} onChange={setOutcome} />
    </div>
    <button type="submit" className={styles.primary} disabled={!data.approvedPlan || busy}>{t('Tinjau setoran', 'Review contribution')} <ArrowRight size={16} aria-hidden="true" /></button>
  </form>
}

function ProductPanel({ data, language, busy, onReview }: BaseProps & { busy: boolean; onReview: (choice: ProductChoice) => void }) {
  const t = (id: string, en: string) => language === 'id' ? id : en
  const [months, setMonths] = useState(data.product?.months ?? 12)
  const [immediateAccess, setImmediateAccess] = useState(data.product?.immediateAccess ?? false)
  const [selected, setSelected] = useState<ProductId | null>(data.product?.id ?? null)
  const available = (id: ProductId) => suitableProduct({ id, months, immediateAccess })
  return <details className={styles.panel}>
    <summary>{t('Pilihan tabungan ilustratif', 'Illustrative savings choices')}</summary>
    <div className={styles.productBody}>
      <p>{t('Pilih profil tabungan untuk tujuan simulasi berdasarkan jangka waktu dan kebutuhan akses dana.', 'Choose a savings profile for the simulated goal based on time horizon and access needs.')}</p>
      <div className={styles.fieldGrid}>
        <label className={styles.field}>{t('Jangka waktu tujuan', 'Goal time horizon')}
          <select value={months} onChange={(event) => setMonths(Number(event.target.value))}>
            {[1, 3, 12, 24].map((value) => <option key={value} value={value}>{value} {t('bulan', 'months')}</option>)}
          </select>
        </label>
        <label className={styles.check}><input type="checkbox" checked={immediateAccess} onChange={(event) => setImmediateAccess(event.target.checked)} /> {t('Saya perlu akses dana cepat', 'I need quick access to funds')}</label>
      </div>
      <div className={styles.productGrid}>
        {(Object.keys(productOptions) as ProductId[]).map((id) => {
          const eligible = available(id)
          return <button type="button" key={id} className={`${styles.choice} ${selected === id && eligible ? styles.selected : ''}`}
            aria-pressed={selected === id && eligible} disabled={!eligible} onClick={() => setSelected(id)}>
            <strong>{t(...productOptions[id].name)}</strong>
            <small>{t(...productOptions[id].detail)}</small>
            {!eligible && <small>{t('Di luar kriteria pilihan', 'Outside selected criteria')}</small>}
          </button>
        })}
      </div>
      {data.product && <p>{t('Pilihan tersimpan', 'Saved choice')} · <strong>{t(...productOptions[data.product.id].name)}</strong></p>}
      <button type="button" className={styles.secondary} disabled={!selected || !available(selected) || !data.approvedPlan || busy}
        onClick={() => selected && onReview({ id: selected, months, immediateAccess })}>{t('Tinjau pilihan tabungan', 'Review savings choice')}</button>
    </div>
  </details>
}

function History({ data, language, busy, onAdjust }: BaseProps & {
  busy: boolean; onAdjust: (event: LedgerEvent, outcome: 'settled' | 'failed' | 'reversed') => void
}) {
  const t = (id: string, en: string) => language === 'id' ? id : en
  const [selected, setSelected] = useState<string | null>(null)
  const receiptDate = new Intl.DateTimeFormat(language === 'id' ? 'id-ID' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' })
  return <div className={styles.panel}>
    <h2>{t('Aktivitas dan kuitansi', 'Activity and receipts')}</h2>
    {data.events.length === 0 && <p>{t('Kuitansi akan muncul setelah tindakan simulasi pertama.', 'Receipts appear after your first simulated action.')}</p>}
    <div className={styles.rows}>{[...data.events].reverse().map((event) => {
      const bill = bills.find(({ id }) => id === event.billId)
      const Icon = event.status === 'pending' ? Clock3 : event.kind === 'fund' ? ArrowDownLeft : event.kind === 'save' ? Target : ArrowUpRight
      const label = bill ? t(bill.idLabel, bill.enLabel) : t(...eventNames[event.kind])
      const datetime = receiptDate.format(new Date(event.createdAt))
      return <div key={event.id} className={styles.receipt}>
        <button type="button" className={styles.row} aria-expanded={selected === event.id} onClick={() => setSelected(selected === event.id ? null : event.id)}>
          <div className={styles.rowIcon}><Icon size={19} aria-hidden="true" /></div>
          <span className={styles.rowTitle}><strong>{label}</strong><small>{datetime}</small></span>
          <strong>{formatMoney(event.amount, language)}</strong>
          <span className={`${styles.tag} ${styles[event.status]}`}>{statuses[event.status][language === 'id' ? 0 : 1]}</span>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
        {selected === event.id && <div className={styles.receiptDetail}>
          <p>{t('Kuitansi demo', 'Demo receipt')} <code>{event.id.slice(0, 12)}</code></p>
          {event.source && <p>{t(...sourceNames[event.source])}</p>}
          {event.settledAt && event.settledAt !== event.createdAt && <p>{t('Berhasil pada', 'Settled at')} {receiptDate.format(new Date(event.settledAt))}</p>}
          {event.reversedAt && <p>{t('Dikoreksi pada', 'Reversed at')} {receiptDate.format(new Date(event.reversedAt))}</p>}
          {event.status === 'pending' && <div className={styles.actions}>
            <button type="button" className={styles.secondary} disabled={busy} onClick={() => onAdjust(event, 'settled')}>{t('Simulasikan berhasil', 'Simulate settlement')}</button>
            <button type="button" className={styles.secondary} disabled={busy} onClick={() => onAdjust(event, 'failed')}>{t('Simulasikan gagal', 'Simulate failure')}</button>
          </div>}
          {event.status === 'settled' && <button type="button" className={styles.secondary} disabled={busy} onClick={() => onAdjust(event, 'reversed')}>{t('Simulasikan pembalikan', 'Simulate reversal')} <ArrowDownRight size={16} aria-hidden="true" /></button>}
        </div>}
      </div>
    })}</div>
  </div>
}

function ConfirmationDialog({ confirmation, language, busy, error, onClose, onConfirm }: {
  confirmation: Confirm; language: Locale; busy: boolean; error: string; onClose: () => void; onConfirm: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const cancelButton = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const t = (id: string, en: string) => language === 'id' ? id : en
  useLayoutEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    cancelButton.current?.focus()
    return () => { dialog?.close() }
  }, [])
  return <dialog ref={ref} className={styles.dialog} aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); if (!busy) onClose() }}>
    <div className={styles.panelHeading}>
      <div className={styles.goalIcon}><Banknote size={22} aria-hidden="true" /></div>
      <button type="button" className={styles.iconButton} disabled={busy} onClick={onClose} aria-label={t('Tutup', 'Close')}><X size={20} aria-hidden="true" /></button>
    </div>
    <h2 id={titleId}>{confirmation.title}</h2>
    <p>{confirmation.description}</p>
    {error && <p role="alert" className={styles.alert}>{error}</p>}
    <div className={styles.actions}>
      <button ref={cancelButton} type="button" className={styles.secondary} onClick={onClose} disabled={busy}>{t('Batal', 'Cancel')}</button>
      <button type="button" className={styles.primary} onClick={() => { if (!busy) onConfirm() }} aria-disabled={busy}>
        {busy ? t('Memproses…', 'Processing…') : t('Konfirmasi simulasi', 'Confirm simulation')}
      </button>
    </div>
  </dialog>
}
