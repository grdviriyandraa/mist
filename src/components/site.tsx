"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDownRight, ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Compass, Globe2, Home, Landmark, MapPin, Menu, Share2, X } from "lucide-react";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { campaigns, campusSessions, isCampaign, isPersona, personas, playbooks, translate, type CampusSession, type Language, type Persona } from "./content";
import type { FinanceSnapshot } from "@/features/finance/store";
import type { LifeMode } from "@/features/journey/quests";
import { templates, type RoomTemplate } from "@/game/world";
import { FinanceNextStep, QuestJournal } from "./quest-journal";
import { RoomExperience } from "./room";
import { parseRoomBankHandoff, roomBankStorage, type RoomBankHandoff, type RoomBankSource, type RoomJourney } from "./room-bank";
import { transitionToRoom } from "./room-transition";

const Game = dynamic(() => import("@/game/game-experience"), { ssr: false });
const Finance = dynamic(() => import("@/features/finance/finance-experience"), { ssr: false });
const demoLabel = ["Simulasi demo kompetisi", "Competition demo simulation"] as const;
const roomTemplates = [
  ["kos", ["Kos mandiri", "Studio room"]],
  ["apartment", ["Apartemen", "Apartment"]],
  ["workspace", ["Ruang kreator", "Creator workspace"]],
] as const;

function usePreference(key: string, fallback: string) {
  return useSyncExternalStore(
    subscribeToPreferences,
    () => localStorage.getItem(key) ?? fallback,
    () => fallback,
  );
}

function subscribeToPreferences(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener("mylab-preference", listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener("mylab-preference", listener);
  };
}

function savePreference(key: string, value: string) {
  localStorage.setItem(key, value);
  window.dispatchEvent(new Event("mylab-preference"));
}

function readRoomBankStorage() {
  try { return sessionStorage.getItem(roomBankStorage) ?? ""; }
  catch { return ""; }
}

export function Site({ path, checkpoint = false, roomJourney }: { path: string[]; checkpoint?: boolean; roomJourney?: RoomJourney }) {
  const langPref = usePreference("mylab-language", "id");
  const language: Language = langPref === "en" ? "en" : "id";
  const roomBankRaw = useSyncExternalStore(subscribeToPreferences, readRoomBankStorage, () => null);
  const handoff = roomJourney && parseRoomBankHandoff(roomBankRaw);
  const loadingHandoff = Boolean(roomJourney && roomBankRaw === null);
  const origin = handoff && (handoff.roomId ? "together" : handoff.template);
  const returnHref = roomJourney === "bank" && origin ? `/lab/build/${origin}?from=bank` : undefined;
  const personaPref = usePreference("mylab-persona", "raka");
  const persona = handoff ? handoff.persona : isPersona(personaPref) ? personaPref : "raka";
  const roomReset = usePreference("mylab-room-reset-" + persona, "0");
  const scenarioPref = usePreference("mylab-scenario-" + persona, "");
  const scenario = scenarioPref === "kos" || scenarioPref === "apartment" ? scenarioPref : undefined;
  const furnishingPref = usePreference("mylab-furnishing-" + persona, "");
  const legacyEstimate = /^\d+$/.test(furnishingPref) && Number.isSafeInteger(Number(furnishingPref)) ? Number(furnishingPref) : undefined;
  const furnishingEstimate = handoff ? handoff.estimate : legacyEstimate;
  const furnishingSource = handoff ? templates[handoff.template][language] : undefined;
  const campaignId = usePreference("mylab-campaign", "");
  const campaign = isCampaign(campaignId) && campaigns[campaignId].persona === persona ? campaigns[campaignId] : undefined;
  const campusSession = usePreference("mylab-campus-session", "");
  const campus = campaignId === "campus" && (campusSession === "housing" || campusSession === "alumni") ? campusSessions[campusSession] : undefined;
  const [area, view, detail] = path;
  const resume = roomJourney === "room" && detail === origin ? handoff : undefined;
  const resumeRoomId = resume ? resume.roomId ?? null : undefined;
  const defaultTemplate: RoomTemplate = persona === "dimas" ? "workspace" : scenario === "apartment" ? "apartment" : "kos";
  const selectedTemplate = view === "build" && (detail === "workspace" || detail === "kos" || detail === "apartment") ? detail : defaultTemplate;
  const template = resume?.template ?? selectedTemplate;
  const router = useRouter();
  const [progress, setProgress] = useState(0);
  const [financeRead, setFinanceRead] = useState<{ key: string; snapshot?: FinanceSnapshot }>();
  const [reloadFinance, refreshFinance] = useState(0);
  const [mobileMenu, setMobileMenu] = useState(false);
  const guides = usePreference("mylab-guided", "0") === "1";
  const t = (words: readonly [string, string]) => translate(language, words);
  const financeKey = [persona, area, view, reloadFinance].join(":");
  const finance = financeRead?.key === financeKey ? financeRead.snapshot : undefined;
  const financialStatus = financeRead?.key === financeKey ? (finance ? "ready" : "error") : "loading";

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  useEffect(() => {
    if (loadingHandoff || (area !== "lab" && area !== "demo" && !(area === "app" && view === "continuity"))) return;
    const controller = new AbortController();
    const live = view === "build" || view === "invite" || view === "quests" || view === "continuity";
    let fetching = false;

    async function refresh() {
      if (fetching || controller.signal.aborted) return;
      fetching = true;
      try {
        const response = await fetch("/api/finance?persona=" + persona, { signal: controller.signal, cache: "no-store" });
        const snapshot: FinanceSnapshot | undefined = response.ok ? await response.json() : undefined;
        if (!controller.signal.aborted) {
          setFinanceRead({ key: financeKey, snapshot });
          if (snapshot) setProgress(snapshot.financials.progress);
        }
      } catch {
        if (!controller.signal.aborted) setFinanceRead({ key: financeKey });
      } finally {
        fetching = false;
      }
    }
    function refreshVisible() {
      if (document.visibilityState === "visible") void refresh();
    }
    void refresh();
    if (!live) return () => controller.abort();
    const interval = window.setInterval(refreshVisible, 5_000);
    document.addEventListener("visibilitychange", refreshVisible);
    window.addEventListener("focus", refreshVisible);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshVisible);
      window.removeEventListener("focus", refreshVisible);
    };
  }, [persona, area, view, financeKey, loadingHandoff]);

  const enterRoom = useCallback(() => router.push("/lab/build/home"), [router]);
  const enterRoomFromTown = useCallback(() => transitionToRoom(enterRoom), [enterRoom]);
  useEffect(() => {
    if (area === "lab" && (!view || view === "explore")) router.prefetch("/lab/build/home");
  }, [area, router, view]);
  const openBank = useCallback(() => router.push("/app/blend"), [router]);
  const openBankFromRoom = useCallback((source: RoomBankSource, roomPersona: Persona, estimate?: number) => {
    const draft: RoomBankHandoff = { ...source, persona: roomPersona, estimate };
    try {
      sessionStorage.setItem(roomBankStorage, JSON.stringify(draft));
      window.dispatchEvent(new Event("mylab-preference"));
    } catch { /* The standalone bank route remains available. */ }
    router.push(estimate === undefined ? "/app/blend?from=room" : "/app/plan/utama?from=room");
  }, [router]);
  const returnToRoom = useCallback(() => {
    if (returnHref) {
      router.push(returnHref);
      return;
    }
    let origin: string | null = null;
    try { origin = sessionStorage.getItem("mylab-bank-room-" + persona); } catch { /* The default room is still available. */ }
    if (origin === "together" || roomTemplates.some(([id]) => id === origin)) router.push("/lab/build/" + origin);
    else enterRoom();
  }, [enterRoom, persona, returnHref, router]);
  const openPayments = useCallback(() => router.push("/app/payments/utama"), [router]);
  const choose = (value: Persona, guided: boolean) => {
    savePreference("mylab-persona", value);
    savePreference("mylab-guided", guided ? "1" : "0");
  };
  const nav = [
    { href: "/lab/explore", label: t(["Jelajah kota", "Explore town"]), active: area === "lab" && view !== "build" && view !== "invite" },
    { href: returnHref ?? "/lab/build/home", label: t(["Ruang saya", "My room"]), active: area === "lab" && (view === "build" || view === "invite") },
    { href: "/app/workspace", label: t(["Bank simulasi", "Demo banking"]), active: area === "app" },
  ];

  return <>
    <a className="skip-link" href="#main">{t(["Ke konten", "Skip to content"])}</a>
    <header className="topbar">
      <div className="topbar-inner">
        <BrandLink />
        <nav aria-label={t(["Navigasi utama", "Main navigation"])} className={mobileMenu ? "top-nav is-open" : "top-nav"}>
          {nav.map(({href, label, active}) => <Link aria-current={active ? "page" : undefined} href={href} key={href} onClick={() => setMobileMenu(false)}>{label}</Link>)}
        </nav>
        <div className="top-controls">
          <button type="button" className="locale" onClick={() => savePreference("mylab-language", language === "id" ? "en" : "id")} aria-label={t(["Switch to English", "Ganti ke Bahasa Indonesia"])}>
            <Globe2 size={16} /> {language.toUpperCase()}
          </button>
          <Link href="/demo" className="top-demo">{t(["Mode demo", "Demo mode"])} <ArrowUpRight size={15} /></Link>
          <button type="button" className="mobile-nav-toggle" aria-expanded={mobileMenu} aria-label={t(["Menu navigasi", "Navigation menu"])} onClick={() => setMobileMenu(!mobileMenu)}>{mobileMenu ? <X /> : <Menu />}</button>
        </div>
      </div>
    </header>
    <main id="main" className="site-main">
      {!area && <HomePage language={language} choose={choose} />}
      {area === "discover" && <Discover language={language} campaignId={view} choose={choose} />}
      {area === "demo" && <Demo language={language} persona={persona} choose={choose} setProgress={setProgress} />}
      {area === "lab" && (view === "build" || view === "invite") && <>
        <PageHeading language={language} title={["Ruang saya", "My room"]} description={["Tata ruang yang ingin kamu tinggali dan lihat perkembangannya.", "Design the room you want to live in and see how it grows."]} back="/lab/explore">
          <Link className="button secondary" href="/lab/quests"><BookOpen size={16} /> {t(["Jurnal quest", "Quest journal"])}</Link>
        </PageHeading>
        {view === "build" && <nav className="room-templates" aria-label={t(["Templat kamar", "Room templates"])}>
          {roomTemplates.map(([id, label]) => <Link key={id} className="button secondary" aria-current={template === id ? "page" : undefined} href={"/lab/build/" + id}>{t(label)}</Link>)}
        </nav>}
        {loadingHandoff ? <p role="status">{t(["Memulihkan ruang…", "Restoring room…"])}</p> :
          <RoomExperience key={`${persona}-${roomReset}-${template}-${resumeRoomId === null ? "personal" : resumeRoomId ?? "active"}`} roomKey={persona + "-" + roomReset} language={language} persona={persona} progress={finance?.financials.progress ?? 0} inviteToken={view === "invite" ? detail : undefined} template={template} showTogether={detail === "together"} resumeRoomId={resumeRoomId} onOpenBank={openBankFromRoom} />}
      </>}
      {area === "lab" && view === "quests" && <Journey language={language} persona={persona} finance={finance} financialStatus={financialStatus} refresh={() => refreshFinance((value) => value + 1)} checkpoint={checkpoint} />}
      {area === "lab" && (!view || view === "explore") && <>
        <PageHeading language={language} title={["Jelajahi kota", "Explore town"]} description={["Dari stasiun komuter, temukan hunian yang cocok dengan rencanamu.", "Start at the station and find a place that fits your plans."]}>
          <Link className="button secondary" href="/lab/quests"><BookOpen size={16} /> {t(["Jurnal quest", "Quest journal"])}</Link>
        </PageHeading>
        {guides && <div className="guide"><Compass size={18} /><span>{campaign && <Link href={"/discover/" + campaignId}>{t(campus?.label ?? campaign.label)}. </Link>}{t(campus?.text ?? ["Temui pemandu, bandingkan hunian, lalu masuk ke kamar.", "Meet the guide, compare homes, then enter the room."])}</span><button onClick={() => savePreference("mylab-guided", "0")} aria-label={t(["Tutup panduan", "Dismiss guide"])}><X size={16} /></button></div>}
        <Game mode="city" language={language} storageKey={persona + "-" + roomReset} onEnterRoom={enterRoomFromTown} onOpenBank={openBank} onOpenPayments={openPayments} progress={progress * 100} onSaveScenario={(id) => savePreference("mylab-scenario-" + persona, id)} />
      </>}
      {area === "app" && view === "continuity" && <Journey language={language} persona={persona} finance={finance} financialStatus={financialStatus} refresh={() => refreshFinance((value) => value + 1)} continuity />}
      {area === "app" && view === "privacy" && <>
        <PageHeading language={language} title={["Privasi & akses", "Privacy & access"]} back="/app/workspace" />
        <section className="panel"><p>{t(["Izin berbagi progres dan keanggotaan ruang dikelola terpisah. Kamu dapat mencabut izin tanpa memindahkan dana.", "Progress sharing and room membership are managed separately. Revoking permission leaves your funds in your account."])}</p><Link className="button primary" href="/lab/build/together#together">{t(["Kelola ruang bersama", "Manage shared room"])} <ArrowRight size={16} /></Link></section>
      </>}
      {area === "app" && view !== "continuity" && view !== "privacy" && <>
        <div className="bank-links">
          <div className="bank-brand"><BaleMark alt="balé by BTN" /></div>
          {scenario && <Link className="subtle-link bank-scenario" href="/lab/explore"><MapPin size={15} /> {scenario === "kos" ? t(["Skenario kos", "Boarding room scenario"]) : t(["Skenario apartemen", "Apartment scenario"])}</Link>}
          <Link className="subtle-link" href="/app/continuity">{t(["Rekap perjalanan", "Journey recap"])} <ArrowUpRight size={16} /></Link>
          <Link className="subtle-link" href="/app/privacy">{t(["Privasi & akses", "Privacy & access"])} <ArrowUpRight size={16} /></Link>
        </div>
        {loadingHandoff ? <p role="status">{t(["Memuat rencana…", "Loading plan…"])}</p> :
          <Finance key={persona} language={language} mode={persona} scenario={scenario} furnishingEstimate={furnishingEstimate} furnishingSource={furnishingSource} initialView={view} onOpenLab={returnToRoom} onProgress={setProgress} />}
      </>}
      {area === "share" && <ShareCard language={language} slug={view} />}
    </main>
    <footer className="site-footer"><div><BrandLink /><span>{t(demoLabel)}</span></div></footer>
  </>;
}

function BaleMark({ alt = "" }: { alt?: string }) {
  return <span className="bale-mark">
    <Image src="/assets/bale-by-btn.png" width={240} height={240} alt={alt} unoptimized />
  </span>;
}

function BrandLink() {
  return <Link className="logo" href="/" aria-label="balé My Lab">
    <BaleMark /><strong>My Lab</strong>
  </Link>;
}

function HomePage({ language, choose }: { language: Language; choose: (persona: Persona, guided: boolean) => void }) {
  const t = (words: readonly [string, string]) => translate(language, words);
  const cards = [
    { icon: Compass, tone: "city", href: "/lab/explore", title: ["Jelajah kota", "Explore town"], text: ["Bandingkan hunian dan biaya komuter.", "Compare homes and commuting costs."] },
    { icon: Home, tone: "room", href: "/lab/build/home", title: ["Tata ruang", "Design your room"], text: ["Susun furnitur sendiri atau bersama pasangan.", "Arrange furniture solo or with a partner."] },
    { icon: Landmark, tone: "bank", href: "/app/workspace", title: ["Coba bank simulasi", "Try demo banking"], text: ["Buat rencana dan coba menabung menuju target.", "Make a plan and save toward your goal."] },
  ] as const;
  return <>
    <section className="hero">
      <div className="hero-copy">
        <p className="hero-eyebrow"><span /> {t(demoLabel)}</p>
        <h1>{t(["Mulai hidup yang", "Start building the"])}<br className="hero-break" /> <em>{t(["kamu rancang.", "life you want."])}</em></h1>
        <p className="hero-intro">{t(["Jelajahi kota, tata ruang pilihanmu, lalu coba rencana keuangan untuk mewujudkannya.", "Explore the city, make the space your own, then try a financial plan to bring it to life."])}</p>
        <div className="hero-actions">
          <Link className="button primary" href="/discover/commuter" onClick={() => choose("raka", true)}>{t(["Mulai perjalanan", "Start your journey"])} <ArrowRight size={17} /></Link>
          <Link className="subtle-link" href="/lab/explore" onClick={() => choose("raka", false)}>{t(["Jelajah bebas", "Explore freely"])} <ArrowUpRight size={16} /></Link>
        </div>
      </div>
      <div className="hero-visual">
        <Image src="/assets/kota-komuter.webp" alt={t(["Ilustrasi kawasan komuter dengan kereta, ruko, dan taman kota", "Illustration of a commuter district with a train, shophouses and a park"])} fill sizes="(max-width: 760px) 100vw, 59vw" preload />
        <Link href="/lab/explore" className="image-pin"><MapPin size={16} /> {t(["Kawasan komuter", "Commuter district"])} <ArrowDownRight size={15} /></Link>
      </div>
    </section>
    <section className="home-shortcuts" aria-label={t(["Pilih aktivitas", "Choose an activity"])}>
      {cards.map(({icon: Icon, tone, href, title, text}) => <Link className="shortcut" href={href} key={href}>
        <span className={"shortcut-icon " + tone}><Icon size={22} strokeWidth={1.8} /></span><span><strong>{t(title)}</strong><small>{t(text)}</small></span><ArrowUpRight size={18} className="shortcut-arrow" />
      </Link>)}
    </section>
    <section className="home-campaigns">
      <div><h2>{t(["Pilih titik awalmu", "Choose where to start"])}</h2><p>{t(["Coba jalur gaji pertama, pasangan, atau kreator.", "Try the first job, partner, or creator journey."])}</p></div>
      <Link className="button secondary" href="/discover">{t(["Lihat kampanye", "Browse campaigns"])} <ArrowRight size={17} /></Link>
    </section>
  </>;
}

export function PageHeading({ language, title, description, children, back }: { language: Language; title: readonly [string, string]; description?: readonly [string, string]; children?: React.ReactNode; back?: string }) {
  const t = (words: readonly [string, string]) => translate(language, words);
  return <div className="page-heading">
    <div>{back && <Link className="subtle-link back" href={back}><ArrowLeft size={15} /> {t(["Kembali", "Back"])}</Link>}<h1>{t(title)}</h1>{description && <p>{t(description)}</p>}</div>
    {children}
  </div>;
}

function Discover({ language, campaignId, choose }: { language: Language; campaignId?: string; choose: (persona: Persona, guided: boolean) => void }) {
  const t = (words: readonly [string, string]) => translate(language, words);
  const priorSession = usePreference("mylab-campus-session", "");
  const [selectedSession, setSelectedSession] = useState<CampusSession>();
  const campusSession = selectedSession ?? (priorSession === "alumni" ? "alumni" : "housing");
  const campaign = campaignId && isCampaign(campaignId) ? campaigns[campaignId] : null;
  if (!campaign) return <>
    <PageHeading language={language} title={["Pilih kampanye", "Browse campaigns"]} />
    <div className="campaign-grid">{Object.entries(campaigns).map(([id, item]) => <Link className="panel campaign" href={"/discover/" + id} key={id}><Compass size={22} /><h2>{t(item.label)}</h2><p>{t(item.text)}</p><span>{t(["Lihat detail", "View details"])} <ArrowRight size={16} /></span></Link>)}</div>
  </>;
  const destination = campaignId === "together" ? "/lab/build/together#together" : campaignId === "employer" ? "/app/onboarding" : "/lab/explore";
  return <>
    <PageHeading language={language} title={campaign.label} description={campaign.text} back="/discover" />
    <section className="panel campaign-detail">
      <div>
        <h2>{t(["Mulai sebagai", "Start as"])} {personas[campaign.persona].name}</h2><p>{t(personas[campaign.persona].description)}</p>
        {campaignId === "campus" && <fieldset className="campus-sessions">
          <legend>{t(["Pilih acara demo", "Choose a demo event"])}</legend>
          {(Object.keys(campusSessions) as CampusSession[]).map((choice) => (
            <label key={choice}><input type="radio" name="campus-session" value={choice} checked={campusSession === choice}
              onChange={() => setSelectedSession(choice)} />
              <span><strong>{t(campusSessions[choice].label)}</strong><small>{t(campusSessions[choice].text)}</small></span>
            </label>
          ))}
        </fieldset>}
        <Link className="button primary" href={destination} onClick={() => {
          choose(campaign.persona, true);
          savePreference("mylab-campaign", campaignId ?? "commuter");
          if (campaignId === "campus") savePreference("mylab-campus-session", campusSession);
          if (campaignId === "together") savePreference("mylab-lifecycle-" + campaign.persona, "together");
        }}>{t(["Mulai skenario", "Start scenario"])} <ArrowRight size={16} /></Link>
      </div>
      {campaignId === "commuter" && <div className="checkpoint">
        <Image src="/api/checkpoint" width={104} height={104} alt={t(["QR checkpoint stasiun", "Station checkpoint QR"])} unoptimized />
        <div><strong>{t(["Checkpoint stasiun", "Station checkpoint"])}</strong><p>{t(["Pindai dengan perangkat lain atau buka di sini.", "Scan on another device or open it here."])}</p>
          <Link className="subtle-link" href="/lab/quests?checkpoint=station" onClick={() => savePreference("mylab-campaign", "commuter")}>{t(["Buka checkpoint", "Open checkpoint"])} <ArrowUpRight size={15} /></Link>
        </div>
      </div>}
    </section>
  </>;
}

function Demo({ language, persona, choose, setProgress }: { language: Language; persona: Persona; choose: (persona: Persona, guided: boolean) => void; setProgress: (progress: number) => void }) {
  const t = (words: readonly [string, string]) => translate(language, words);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function reset() {
    setBusy(true);
    try {
      const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
      const response = await fetch("/api/finance?persona=" + persona, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "reset", key }) });
      if (!response.ok) throw new Error("Reset failed");
      localStorage.removeItem("mylab-scenario-" + persona);
      localStorage.removeItem("mylab-furnishing-" + persona);
      try {
        sessionStorage.removeItem("mylab-bank-room-" + persona);
        if (parseRoomBankHandoff(readRoomBankStorage())?.persona === persona) sessionStorage.removeItem(roomBankStorage);
      } catch { /* Reset the persistent demo data even if session storage is unavailable. */ }
      localStorage.removeItem("mylab-checkpoint-" + persona);
      localStorage.removeItem("mylab-active-quest-" + persona);
      localStorage.removeItem("mylab-housing-since-" + persona);
      savePreference("mylab-room-reset-" + persona, String(Date.now()));
      setProgress(0);
      setMessage(t(["Sesi pribadi direset.", "Personal session reset."]));
    } catch {
      setMessage(t(["Reset gagal. Coba lagi.", "Reset failed. Try again."]));
    } finally {
      setBusy(false);
    }
  }
  return <>
    <PageHeading language={language} title={["Mode demo", "Demo mode"]} description={["Pilih perjalanan yang ingin kamu coba.", "Choose a journey to try."]} />
    <div className="campaign-grid">{Object.entries(personas).map(([id, item]) => <Link className="panel campaign" href={"/discover/" + item.campaign} key={id} onClick={() => { if (isPersona(id)) choose(id, true); }}>
      <span className="shortcut-icon city">{item.initials}</span><h2>{item.name}</h2><p>{t(item.description)}</p><span>{t(["Buka perjalanan", "Open journey"])} <ArrowRight size={16} /></span>
    </Link>)}</div>
    <section className="panel demo-reset"><div><h2>{t(["Reset sesi pribadi", "Reset personal session"])}</h2><p>{t(["Mulai kembali simulasi sebagai", "Restart the simulation as"])} {personas[persona].name}.</p></div><button className="button secondary" onClick={reset} disabled={busy}>{busy ? t(["Mereset…", "Resetting…"]) : t(["Reset sesi", "Reset session"])}</button><span role="status">{message}</span></section>
  </>;
}

function Journey({ language, persona, finance, financialStatus, refresh, continuity, checkpoint }: {
  language: Language;
  persona: Persona;
  finance?: FinanceSnapshot;
  financialStatus: "loading" | "ready" | "error";
  refresh: () => void;
  continuity?: boolean;
  checkpoint?: boolean;
}) {
  const t = (words: readonly [string, string]) => translate(language, words);
  const scenario = usePreference("mylab-scenario-" + persona, "");
  const lifePref = usePreference("mylab-lifecycle-" + persona, persona === "naya" ? "together" : "independent");
  const lifeMode: LifeMode = lifePref === "together" || lifePref === "housing" ? lifePref : "independent";
  const housingSince = usePreference("mylab-housing-since-" + persona, "");
  const marked = usePreference("mylab-checkpoint-" + persona, "0") === "1";
  const selected = usePreference("mylab-active-quest-" + persona, "");
  useEffect(() => {
    if (checkpoint) savePreference("mylab-checkpoint-" + persona, "1");
  }, [persona, checkpoint]);
  const [shareStatus, setShareStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const token = usePreference("mylab-share-" + persona, "");
  async function share() {
    setBusy(true);
    try {
      const current = token || (await shareRequest({ persona })).token;
      if (!current) throw new Error("Missing share token");
      savePreference("mylab-share-" + persona, current);
      const url = new URL("/share/" + current, location.origin).toString();
      try {
        await navigator.clipboard.writeText(url);
        setShareStatus(t(["Tautan kartu disalin.", "Card link copied."]));
      } catch {
        setShareStatus(url);
      }
    } catch {
      setShareStatus(t(["Tautan gagal dibuat.", "Could not create the link."]));
    } finally {
      setBusy(false);
    }
  }
  async function revoke() {
    setBusy(true);
    try {
      await shareRequest({ revoke: token });
      savePreference("mylab-share-" + persona, "");
      setShareStatus(t(["Tautan dicabut.", "Link revoked."]));
    } catch {
      setShareStatus(t(["Tautan gagal dicabut.", "Could not revoke the link."]));
    } finally {
      setBusy(false);
    }
  }
  const labels = continuity ? ["Rekap perjalanan", "Journey recap"] as const : ["Jurnal quest", "Quest journal"] as const;
  const title = lifeMode === "together" ? ["Bangun Bersama", "Build Together"] as const : lifeMode === "housing" ? ["Persiapan Hunian", "House Chaser"] as const : ["Hidup Mandiri", "Independent Living"] as const;
  const percent = Math.round(100 * (finance?.financials.progress ?? 0));
  return <>
    <PageHeading language={language} title={labels} back={continuity ? "/app/workspace" : "/lab/explore"} />
    {continuity && <div className="journey-grid">
      <section className="panel journey-card"><Compass size={24} /><h2>{t(["Eksplorasi kota", "City exploration"])}</h2><p>{scenario || marked ? t(["Checkpoint atau skenario telah dicatat.", "Checkpoint or scenario recorded."]) : t(["Bandingkan kos dan komuter di kota.", "Compare rent and commuting in town."])}</p><Link className="button secondary" href="/lab/explore">{t(["Buka kota", "Open town"])} <ArrowRight size={16} /></Link></section>
      <section className="panel journey-card"><Landmark size={24} /><h2>{t(title)}</h2><p>{t(["Lakukan setoran pertama yang berhasil untuk mencatat kemajuan.", "Make your first settled contribution to record progress."])}</p><progress aria-label={t(["Progres tujuan", "Goal progress"])} value={percent} max={100} /> <strong>{percent}%</strong><Link className="button secondary" href="/app/goals/independent">{t(["Buka tujuan", "Open goal"])} <ArrowRight size={16} /></Link></section>
      <section className="panel journey-card"><BookOpen size={24} /><h2>{t(playbooks[persona].label)}</h2><p>{t(playbooks[persona].detail)}</p><Link className="button secondary" href="/app/plan/utama">{t(["Tinjau rencana", "Review plan"])} <ArrowRight size={16} /></Link></section>
    </div>}
    {continuity && <>
      <aside className="quest-journal"><FinanceNextStep language={language} finance={finance} financialStatus={financialStatus} refresh={refresh} /></aside>
      <div id="life-stage" className="panel demo-reset"><div><h2>{t(["Tahap hidup", "Life stage"])}</h2><p>{t(["Pilih tema quest berikut sambil mempertahankan tujuan yang sama.", "Choose your next quest theme while keeping your current goal."])}</p></div><select className="stage-select" aria-label={t(["Tahap hidup", "Life stage"])} value={lifeMode} onChange={(event) => {
        const value = event.target.value;
        if (value === "housing" && !housingSince) savePreference("mylab-housing-since-" + persona, new Date().toISOString());
        savePreference("mylab-lifecycle-" + persona, value);
      }}><option value="independent">{t(["Hidup mandiri", "Independent living"])}</option><option value="together">{t(["Tata bersama", "Build together"])}</option><option value="housing">{t(["Persiapan hunian", "House Chaser"])}</option></select></div>
      <div className="panel demo-reset"><div><h2>{t(["Bagikan panduan", "Share the playbook"])}</h2><p>{t(playbooks[persona].label)}. {t(playbooks[persona].detail)}</p></div><button className="button secondary" onClick={share} disabled={busy}><Share2 size={16} /> {t(["Salin tautan", "Copy link"])}</button>{token && <><Link className="button secondary" href={"/share/" + token}>{t(["Buka kartu", "Open card"])}</Link><button className="button secondary" onClick={revoke} disabled={busy}>{t(["Cabut tautan", "Revoke link"])}</button></>}<span role="status">{shareStatus}</span></div>
    </>}
    {!continuity && <QuestJournal language={language} mode={lifeMode} housingSince={housingSince} finance={finance} financialStatus={financialStatus} refresh={refresh} scenarioSaved={Boolean(scenario)} checkpoint={checkpoint || marked} selected={selected} onSelect={(quest) => savePreference("mylab-active-quest-" + persona, quest)} />}
  </>;
}

function ShareCard({ language, slug }: { language: Language; slug?: string }) {
  const t = (words: readonly [string, string]) => translate(language, words);
  const [persona, setPersona] = useState<Persona | null>();
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/share?token=" + encodeURIComponent(slug ?? ""), { signal: controller.signal, cache: "no-store" })
      .then((result) => result.ok ? result.json() : null)
      .then((data) => { if (!controller.signal.aborted) setPersona(data && isPersona(data.persona) ? data.persona : null); })
      .catch(() => { if (!controller.signal.aborted) setPersona(null); });
    return () => controller.abort();
  }, [slug]);
  if (persona === undefined) return <p role="status">{t(["Memuat kartu…", "Loading card…"])}</p>;
  const book = persona ? playbooks[persona] : null;
  if (!book) return <PageHeading language={language} title={["Kartu tidak tersedia", "Card unavailable"]} back="/" />;
  return <><PageHeading language={language} title={book.label} description={book.detail} back="/" /><Link className="button primary" href="/discover">{t(["Coba perjalananmu", "Try your journey"])} <ArrowRight size={16} /></Link></>;
}

async function shareRequest(body: { persona: Persona } | { revoke: string }): Promise<{ token?: string }> {
  const result = await fetch("/api/share", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!result.ok) throw new Error("Share request failed");
  return result.json();
}
