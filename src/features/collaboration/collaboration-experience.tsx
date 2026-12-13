"use client";

import { useId, useState, type FormEvent } from "react";
import type { Language, RoomItem, RoomTemplate } from "../../game/world";
import { useCollaboration, type CollaborationController } from "./use-collaboration";
import styles from "./collaboration.module.css";

export { useCollaboration } from "./use-collaboration";
export type { CollaborationController } from "./use-collaboration";

const copy = {
  id: {
    title: "Together Mode", info: "Tata kamar dan ngobrol bersama satu pasangan di ruang privat.",
    name: "Nama panggilan demo", create: "Buat ruang privat", join: "Terima undangan",
    joining: "Teman mengundangmu untuk menata kamar bersama.",
    idle: "Ruang privat", connecting: "Menyambungkan…", connected: "Terhubung", offline: "Menyambungkan kembali…",
    room: "Ruang bersama", invite: "Buat tautan undangan", copy: "Salin", copied: "Tersalin",
    inviteTime: "Bagikan kepada satu pasangan. Tautan berlaku 10 menit dan dapat dipakai sekali.",
    people: "Anggota", messages: "Percakapan privat", empty: "Mulai percakapan dengan pasanganmu.",
    chat: "Pesan untuk pasangan", send: "Kirim", self: "Kamu", online: "Aktif", away: "Tidak aktif",
    privacy: "Izin progres tabungan", share: "Bagikan progres simulasi", hide: "Cabut izin progres",
    privacyDetail: "Ringkasan tampil setelah target disetujui dan kalian berdua mengizinkan berbagi progres.",
    goal: "Target bersama", goalAmount: "Nominal target (Rp)", propose: "Ajukan target", revise: "Perbarui target",
    pendingGoal: "Menunggu usulan target dari pemilik ruang.", goalApproved: "Keduanya setuju",
    approval: "Persetujuan", approve: "Setujui target", withdraw: "Tarik persetujuan",
    balance: "Tabungan bersama", leave: "Keluar ruang", close: "Tutup ruang", revoke: "Cabut akses",
    closeLabel: "Tutup ruang bersama dan akhiri akses pasangan?", leaveLabel: "Keluar dari ruang bersama?",
    cancel: "Batal", continue: "Konfirmasi", waiting: "Menunggu pasangan…", bank: "Buka bank simulasi",
    errors: {
      invalid: "Periksa isian dan coba lagi.", access: "Akses ruang ini sudah berakhir.",
      owner: "Tindakan ini tersedia bagi pemilik ruang.", expired: "Undangan sudah dipakai atau kedaluwarsa.",
      sameBrowser: "Buka undangan di perangkat lain atau profil browser terpisah.",
      full: "Ruang ini sudah diisi dua anggota.", slow: "Tunggu sebentar sebelum mengirim pesan lagi.",
      roomLimit: "Batas ruang tercapai. Tutup ruang aktif sebelum membuat yang baru.",
      conflict: "Desain sudah berubah. Versi terbaru dimuat.", placement: "Posisi furnitur bertabrakan atau berada di luar kamar.",
      unavailable: "Ruang belum tersambung. Coba lagi setelah koneksi kembali.",
      finance: "Buka bank simulasi untuk persona ruangmu, lalu coba bagikan progres lagi.",
      busy: "Perubahan sebelumnya masih disimpan. Coba lagi sebentar.",
      targetAmount: "Masukkan nominal target dari Rp1 hingga Rp1 miliar.",
      targetChanged: "Target baru saja berubah. Tinjau nominal terbaru sebelum menyetujui.",
    },
  },
  en: {
    title: "Together Mode", info: "Decorate and chat with one partner in a private room.",
    name: "Demo nickname", create: "Create private room", join: "Accept invitation",
    joining: "You’ve been invited to decorate a room together.",
    idle: "Private room", connecting: "Connecting…", connected: "Connected", offline: "Reconnecting…",
    room: "Shared room", invite: "Create invitation link", copy: "Copy", copied: "Copied",
    inviteTime: "Share with one partner. The single-use link expires in 10 minutes.",
    people: "Members", messages: "Private conversation", empty: "Start a conversation with your partner.",
    chat: "Message your partner", send: "Send", self: "You", online: "Online", away: "Away",
    privacy: "Savings visibility", share: "Share simulated progress", hide: "Revoke progress sharing",
    privacyDetail: "Your summary appears after you both approve the target and opt in to sharing.",
    goal: "Shared target", goalAmount: "Target amount (Rp)", propose: "Propose target", revise: "Update target",
    pendingGoal: "Waiting for the room owner to propose a target.", goalApproved: "Both approved",
    approval: "Approvals", approve: "Approve target", withdraw: "Withdraw approval",
    balance: "Shared savings", leave: "Leave room", close: "Close room", revoke: "Revoke access",
    closeLabel: "Close this shared room and end your partner’s access?", leaveLabel: "Leave this shared room?",
    cancel: "Cancel", continue: "Confirm", waiting: "Waiting for a partner…", bank: "Open simulated bank",
    errors: {
      invalid: "Check your entry and try again.", access: "Access to this room has ended.",
      owner: "Only the room owner can do this.", expired: "The invitation was used or has expired.",
      sameBrowser: "Open the link on another device or in a separate browser profile.",
      full: "This room already has two members.", slow: "Wait a moment before sending another message.",
      roomLimit: "Room limit reached. Close a room before creating another.",
      conflict: "The design changed. The latest version is available.", placement: "That placement overlaps an object or is outside the room.",
      unavailable: "The room is disconnected. Try again when the connection returns.",
      finance: "Open the simulated bank for your room persona, then try sharing progress again.",
      busy: "The previous change is still saving. Try again in a moment.",
      targetAmount: "Enter a target from Rp1 to Rp1 billion.",
      targetChanged: "The target just changed. Review the latest amount before approving.",
    },
  },
} as const;

type PanelProps = {
  language: Language;
  inviteToken?: string;
  controller?: CollaborationController;
  initialFurniture?: RoomItem[];
  initialTemplate?: RoomTemplate;
  onOpenBank?: () => void;
};

export default function CollaborationExperience(props: PanelProps) {
  if (props.controller) return <Panel {...props} controller={props.controller} />;
  return <StandalonePanel {...props} />;
}

function StandalonePanel(props: PanelProps) {
  const control = useCollaboration(props);
  return <Panel {...props} controller={control} />;
}

function Panel({ language, inviteToken, controller: control, initialFurniture, initialTemplate, onOpenBank }: PanelProps & {
  controller: CollaborationController;
}) {
  const t = copy[language];
  const [name, setName] = useState(inviteToken ? "Naya" : "Raka");
  const [message, setMessage] = useState("");
  const [targetDraft, setTargetDraft] = useState<string>();
  const [copied, setCopied] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const nameId = useId();
  const chatId = useId();
  const targetId = useId();
  const { room, notice, busy } = control;
  const members = room?.members ?? [];
  const me = members.find(({ id }) => id === room?.selfId);
  const others = members.filter(({ id }) => id !== room?.selfId);
  const owner = me?.role === "owner";
  const messages = room?.messages ?? [];
  const proposal = room?.goalProposal;
  const currentTarget = targetDraft ?? String(proposal?.targetIdr ?? 30_000_000);
  const approvedByMe = me && proposal?.approvedMemberIds.includes(me.id);
  const error = t.errors[notice as keyof typeof t.errors];
  const money = new Intl.NumberFormat(language === "id" ? "id-ID" : "en-ID", {
    style: "currency", currency: "IDR", maximumFractionDigits: 0,
  });
  const time = new Intl.DateTimeFormat(language === "id" ? "id-ID" : "en-GB", {
    hour: "2-digit", minute: "2-digit",
  });

  async function submitChat(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = message.trim();
    if (!text) return;
    if (await control.sendMessage(text)) setMessage("");
  }

  return (
    <section className={styles.panel} aria-label={t.title}>
      <header className={styles.header}>
        <div>
          <span className={styles.eyebrow}>{t.idle}</span>
          <h2>{t.title}</h2>
        </div>
        {control.status !== "idle" && (
          <span className={styles.status} data-status={control.status} role="status">{t[control.status]}</span>
        )}
      </header>
      {!room ? (
        <>
          <p>{inviteToken ? t.joining : t.info}</p>
          <form className={styles.entry} onSubmit={(event) => {
            event.preventDefault();
            if (inviteToken) void control.accept(name);
            else void control.create(name, initialFurniture, initialTemplate);
          }}>
            <label htmlFor={nameId}>{t.name}</label>
            <input id={nameId} value={name} onChange={(event) => setName(event.target.value)} maxLength={26} required />
            <button className={styles.primary} disabled={busy || !name.trim()}>{inviteToken ? t.join : t.create}</button>
          </form>
        </>
      ) : (
        <>
          <div className={styles.people}>
            <h3>{t.people}</h3>
            <ul>
              {members.map((member) => (
                <li key={member.id}>
                  <span className={styles.avatar} aria-hidden="true">{member.name.slice(0, 1).toUpperCase()}</span>
                  <span className={styles.person}>{member.name}{member.id === me?.id && <small>{t.self}</small>}</span>
                  <span className={styles.memberStatus} data-online={member.online}>{member.online ? t.online : t.away}</span>
                  {owner && member.id !== me?.id && (
                    <button className={styles.textButton} disabled={busy} onClick={() => void control.revoke(member.id)}>{t.revoke}</button>
                  )}
                </li>
              ))}
            </ul>
            {!others.length && <p>{t.waiting}</p>}
            {owner && !others.length && <button type="button" disabled={busy} onClick={() => {
              setCopied(false);
              void control.generateInvite();
            }}>{t.invite}</button>}
            {control.inviteUrl && (
              <div className={styles.invite}>
                <input aria-label={t.invite} value={control.inviteUrl} readOnly onFocus={(event) => event.target.select()} />
                <button type="button" onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(control.inviteUrl);
                    setCopied(true);
                  } catch { setCopied(false); }
                }}>{copied ? t.copied : t.copy}</button>
                <small>{t.inviteTime}</small>
              </div>
            )}
          </div>
          <div className={styles.chat}>
            <h3>{t.messages}</h3>
            <div className={styles.thread} role="log" aria-label={t.messages} aria-live="polite">
              {!messages.length && <p>{t.empty}</p>}
              {messages.map((item) => {
                const sender = members.find((member) => member.id === item.memberId);
                return <div className={styles.message} key={item.id} data-self={item.memberId === me?.id}>
                  <small>{sender?.name ?? t.away} · {time.format(item.at)}</small>
                  <span>{item.text}</span>
                </div>;
              })}
            </div>
            <form className={styles.compose} onSubmit={submitChat}>
              <label className={styles.screenReader} htmlFor={chatId}>{t.chat}</label>
              <input id={chatId} placeholder={t.chat} maxLength={280} value={message} onChange={(event) => setMessage(event.target.value)} />
              <button className={styles.primary} disabled={busy || !message.trim()}>{t.send}</button>
            </form>
          </div>
          <div className={styles.privacy}>
            <h3>{t.goal}</h3>
            {proposal ? (
              <p className={styles.goal}>
                <strong>{money.format(proposal.targetIdr)}</strong>
                {proposal.approved ? t.goalApproved : `${t.approval} ${proposal.approvedMemberIds.length}/2`}
              </p>
            ) : !owner && <p>{t.pendingGoal}</p>}
            {owner && (
              <form className={styles.target} onSubmit={async (event) => {
                event.preventDefault();
                if (await control.proposeTarget(Number(currentTarget))) setTargetDraft(undefined);
              }}>
                <label htmlFor={targetId}>{t.goalAmount}</label>
                <input id={targetId} type="number" inputMode="numeric" min={1} max={1_000_000_000} step={1}
                  value={currentTarget} onChange={(event) => setTargetDraft(event.target.value)} required />
                <button type="submit" disabled={busy || Number(currentTarget) === proposal?.targetIdr}>
                  {proposal ? t.revise : t.propose}
                </button>
              </form>
            )}
            {proposal && (
              <button type="button" disabled={busy} onClick={() => void control.approveTarget(proposal.version, !approvedByMe)}>
                {approvedByMe ? t.withdraw : t.approve}
              </button>
            )}
          </div>
          <div className={styles.privacy}>
            <h3>{t.privacy}</h3>
            {room.sharedGoal ? (
              <p className={styles.goal}>{t.balance}<strong>{money.format(room.sharedGoal.settledIdr)} / {money.format(room.sharedGoal.targetIdr)}</strong></p>
            ) : <p>{t.privacyDetail}</p>}
            <button type="button" disabled={busy} onClick={() => void control.setConsent(!room.shareProgress)}>
              {room.shareProgress ? t.hide : t.share}
            </button>
            {error && notice === "finance" && onOpenBank && <button className={styles.textButton} onClick={onOpenBank}>{t.bank}</button>}
          </div>
          {confirmLeave ? (
            <div className={styles.leave}>
              <p>{owner ? t.closeLabel : t.leaveLabel}</p>
              <button disabled={busy} onClick={() => setConfirmLeave(false)}>{t.cancel}</button>{" "}
              <button disabled={busy} onClick={() => {
                setConfirmLeave(false);
                void control.leave();
              }}>{t.continue}</button>
            </div>
          ) : <button className={styles.textButton} disabled={busy} onClick={() => setConfirmLeave(true)}>{owner ? t.close : t.leave}</button>}
        </>
      )}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </section>
  );
}
