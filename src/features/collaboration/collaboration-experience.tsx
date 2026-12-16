"use client";

import { Check, Copy, LockKeyhole, MessageCircle, Pencil, Send, Share2, Target, UserRound, UserRoundPlus } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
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
    invite: "Buat tautan undangan", copy: "Salin", copied: "Tersalin", shareInvite: "Bagikan tautan",
    renewInvite: "Buat ulang tautan",
    inviteTime: "Tautan berlaku 10 menit dan dapat dipakai sekali.",
    shareTitle: "Undangan Together Mode",
    copyFailed: "Tautan sudah dipilih. Salin dari kolom di atas.",
    shareFailed: "Menu berbagi tidak tersedia. Kamu bisa menyalin tautan.",
    people: "Anggota", host: "Pemilik", partner: "Pasangan", seat: "Tempat untuk pasangan",
    inviteReady: "Tautan undangan sudah dibuat.", waiting: "Belum ada pasangan yang bergabung.",
    messages: "Percakapan privat", empty: "Apa yang mau kalian ubah di kamar?",
    emptySolo: "Tinggalkan pesan untuk pasangan yang akan bergabung.",
    prompts: ["Coba pindahkan sofa ke dekat jendela.", "Perabot mana yang kita prioritaskan?"],
    chat: "Pesan untuk pasangan", send: "Kirim", self: "Kamu", online: "Aktif", away: "Tidak aktif", editing: "Sedang mengedit",
    privacy: "Izin progres tabungan", share: "Bagikan progres simulasi", hide: "Cabut izin progres",
    privacyDetail: "Ringkasan tampil setelah target disetujui dan kalian berdua mengizinkan berbagi progres.",
    goal: "Target bersama", goalAmount: "Nominal target (Rp)", propose: "Ajukan target", revise: "Perbarui target",
    pendingGoal: "Menunggu usulan target dari pemilik ruang.", goalApproved: "Keduanya setuju",
    approval: "Persetujuan", approve: "Setujui target", withdraw: "Tarik persetujuan",
    memberApproved: "Target disetujui", memberPending: "Belum menyetujui",
    balance: "Tabungan bersama", leave: "Keluar ruang", close: "Tutup ruang", revoke: "Cabut akses",
    closeLabel: "Tutup ruang bersama dan akhiri akses pasangan?", leaveLabel: "Keluar dari ruang bersama?",
    cancel: "Batal", continue: "Konfirmasi", bank: "Buka bank simulasi",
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
    invite: "Create invitation link", copy: "Copy", copied: "Copied", shareInvite: "Share link",
    renewInvite: "Renew link",
    inviteTime: "The single-use link expires in 10 minutes.",
    shareTitle: "Together Mode invitation",
    copyFailed: "The link is selected. Copy it from the field above.",
    shareFailed: "The share menu is unavailable. You can copy the link.",
    people: "Members", host: "Owner", partner: "Partner", seat: "Seat for a partner",
    inviteReady: "An invitation link has been created.", waiting: "Your partner hasn’t joined yet.",
    messages: "Private conversation", empty: "What would you like to change in the room?",
    emptySolo: "Leave a note for your partner to read when they join.",
    prompts: ["Let’s move the sofa by the window.", "Which piece should we prioritize?"],
    chat: "Message your partner", send: "Send", self: "You", online: "Online", away: "Away", editing: "Editing",
    privacy: "Savings visibility", share: "Share simulated progress", hide: "Revoke progress sharing",
    privacyDetail: "Your summary appears after you both approve the target and opt in to sharing.",
    goal: "Shared target", goalAmount: "Target amount (Rp)", propose: "Propose target", revise: "Update target",
    pendingGoal: "Waiting for the room owner to propose a target.", goalApproved: "Both approved",
    approval: "Approvals", approve: "Approve target", withdraw: "Withdraw approval",
    memberApproved: "Target approved", memberPending: "Approval pending",
    balance: "Shared savings", leave: "Leave room", close: "Close room", revoke: "Revoke access",
    closeLabel: "Close this shared room and end your partner’s access?", leaveLabel: "Leave this shared room?",
    cancel: "Cancel", continue: "Confirm", bank: "Open simulated bank",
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
  designReady?: boolean;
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

function Panel({ language, inviteToken, controller: control, initialFurniture, initialTemplate, designReady = true, onOpenBank }: PanelProps & {
  controller: CollaborationController;
}) {
  const t = copy[language];
  const [name, setName] = useState(inviteToken ? "Naya" : "Raka");
  const [message, setMessage] = useState("");
  const [targetDraft, setTargetDraft] = useState<string>();
  const [inviteFeedback, setInviteFeedback] = useState<"copied" | "copyFailed" | "shareFailed">();
  const [confirmLeave, setConfirmLeave] = useState(false);
  const nameId = useId();
  const chatId = useId();
  const targetId = useId();
  const invitationField = useRef<HTMLInputElement>(null);
  const messageField = useRef<HTMLInputElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const followThread = useRef(true);
  const { room, notice, busy, status, inviteUrl } = control;
  const members = room?.members ?? [];
  const me = members.find(({ id }) => id === room?.selfId);
  const hasPartner = members.length === 2;
  const owner = me?.role === "owner";
  const messages = room?.messages ?? [];
  const lastMessage = messages.at(-1);
  const lastMessageId = lastMessage?.id;
  const lastMessageIsMine = Boolean(lastMessage && lastMessage.memberId === me?.id);
  const proposal = room?.goalProposal;
  const currentTarget = targetDraft ?? String(proposal?.targetIdr ?? 30_000_000);
  const approvedByMe = me && proposal?.approvedMemberIds.includes(me.id);
  const error = t.errors[notice as keyof typeof t.errors];
  const money = useMemo(() => new Intl.NumberFormat(language === "id" ? "id-ID" : "en-ID", {
    style: "currency", currency: "IDR", maximumFractionDigits: 0,
  }), [language]);
  const time = useMemo(() => new Intl.DateTimeFormat(language === "id" ? "id-ID" : "en-GB", {
    hour: "2-digit", minute: "2-digit",
  }), [language]);

  useEffect(() => {
    if (thread.current && (followThread.current || lastMessageIsMine)) {
      thread.current.scrollTop = thread.current.scrollHeight;
    }
  }, [lastMessageId, lastMessageIsMine]);

  async function submitChat(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = message.trim();
    if (!text) return;
    if (await control.sendMessage(text)) setMessage((value) => value.trim() === text ? "" : value);
  }

  async function copyInvitation() {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setInviteFeedback("copied");
    } catch {
      invitationField.current?.focus();
      invitationField.current?.select();
      setInviteFeedback("copyFailed");
    }
  }

  async function shareInvitation() {
    try {
      await navigator.share({ title: t.shareTitle, url: inviteUrl });
      setInviteFeedback(undefined);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setInviteFeedback("shareFailed");
    }
  }

  return (
    <section className={styles.panel} aria-label={t.title}>
      <header className={styles.header}>
        <div>
          <span className={styles.eyebrow}><LockKeyhole size={13} aria-hidden="true" />{t.idle}</span>
          <h2>{t.title}</h2>
        </div>
        {status !== "idle" && (
          <span className={styles.status} data-status={status} role="status">{t[status]}</span>
        )}
      </header>
      {!room ? (
        <>
          <p>{inviteToken ? t.joining : t.info}</p>
          <form className={styles.entry} onSubmit={(event) => {
            event.preventDefault();
            if (inviteToken) void control.accept(name);
            else if (designReady) void control.create(name, initialFurniture, initialTemplate);
          }}>
            <label htmlFor={nameId}>{t.name}</label>
            <input id={nameId} value={name} onChange={(event) => setName(event.target.value)} maxLength={26} required />
            <button className={styles.primary} disabled={busy || control.restoring || !name.trim() || (!inviteToken && !designReady)}>
              <UserRoundPlus size={16} aria-hidden="true" />{inviteToken ? t.join : t.create}
            </button>
          </form>
        </>
      ) : (
        <>
          <div className={styles.people}>
            <h3>{t.people}</h3>
            <ul className={styles.participants}>
              {members.map((member) => {
                const self = member.id === me?.id;
                const editing = Boolean(status === "connected" && member.online && member.editing);
                const memberApproved = proposal?.approvedMemberIds.includes(member.id);
                return (
                  <li className={styles.participant} key={member.id} data-self={self}>
                    <span className={styles.avatar}><UserRound size={21} aria-hidden="true" /></span>
                    <div className={styles.person}>
                      <strong>{member.name}</strong>
                      <small>{self ? `${t.self} · ` : ""}{member.role === "owner" ? t.host : t.partner}</small>
                      {proposal && (
                        <small className={styles.memberApproval} data-approved={memberApproved}>
                          {memberApproved && <Check size={13} aria-hidden="true" />}
                          {memberApproved ? t.memberApproved : t.memberPending}
                        </small>
                      )}
                    </div>
                    <div className={styles.memberTools}>
                      <span className={styles.memberStatus} data-online={member.online} data-editing={editing}>
                        {editing && <Pencil size={12} aria-hidden="true" />}
                        {editing ? t.editing : member.online ? t.online : t.away}
                      </span>
                      {owner && !self && (
                        <button type="button" className={styles.revoke} disabled={busy} onClick={() => void control.revoke(member.id)}>{t.revoke}</button>
                      )}
                    </div>
                  </li>
                );
              })}
              {!hasPartner && (
                <li className={styles.participant} data-pending="true">
                  <span className={styles.avatar}><UserRoundPlus size={21} aria-hidden="true" /></span>
                  <div className={styles.person}>
                    <strong>{t.seat}</strong>
                    <small>{inviteUrl ? t.inviteReady : t.waiting}</small>
                  </div>
                  {owner && (
                    <button type="button" className={styles.inviteButton} disabled={busy} onClick={() => {
                      setInviteFeedback(undefined);
                      void control.generateInvite();
                    }}>{inviteUrl ? t.renewInvite : t.invite}</button>
                  )}
                </li>
              )}
            </ul>
            {inviteUrl && (
              <div className={styles.invite}>
                <input ref={invitationField} aria-label={t.invite} value={inviteUrl} readOnly onFocus={(event) => event.target.select()} />
                <div className={styles.inviteActions}>
                  <button type="button" onClick={() => void copyInvitation()}>
                    {inviteFeedback === "copied" ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                    {inviteFeedback === "copied" ? t.copied : t.copy}
                  </button>
                  {typeof navigator !== "undefined" && typeof navigator.share === "function" && (
                    <button type="button" onClick={() => void shareInvitation()}><Share2 size={16} aria-hidden="true" />{t.shareInvite}</button>
                  )}
                </div>
                <small aria-live="polite">
                  {inviteFeedback === "copyFailed" || inviteFeedback === "shareFailed" ? t[inviteFeedback] : t.inviteTime}
                </small>
              </div>
            )}
          </div>
          <div className={styles.workspace}>
            <div className={styles.chat}>
              <h3 className={styles.sectionHeading}><MessageCircle size={17} aria-hidden="true" />{t.messages}</h3>
              <div ref={thread} className={styles.thread} data-empty={!messages.length} role="log" aria-label={t.messages} aria-live="polite"
                onScroll={(event) => {
                  const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
                  followThread.current = scrollHeight - scrollTop - clientHeight < 36;
                }}>
                {!messages.length && <p>{hasPartner ? t.empty : t.emptySolo}</p>}
                {messages.map((item) => {
                  const sender = members.find((member) => member.id === item.memberId);
                  return <div className={styles.message} key={item.id} data-self={item.memberId === me?.id}>
                    <small>{sender?.name ?? t.away} · {time.format(item.at)}</small>
                    <span>{item.text}</span>
                  </div>;
                })}
              </div>
              {!messages.length && hasPartner && !message.trim() && (
                <div className={styles.prompts}>
                  {t.prompts.map((prompt) => <button type="button" key={prompt} onClick={() => {
                    setMessage(prompt);
                    messageField.current?.focus();
                  }}>{prompt}</button>)}
                </div>
              )}
              <form className={styles.compose} onSubmit={submitChat}>
                <label className={styles.screenReader} htmlFor={chatId}>{t.chat}</label>
                <input ref={messageField} id={chatId} placeholder={t.chat} maxLength={280} value={message} onChange={(event) => setMessage(event.target.value)} />
                <button className={styles.primary} disabled={busy || !message.trim()}><Send size={15} aria-hidden="true" />{t.send}</button>
              </form>
            </div>
            <div className={styles.goalPanel}>
              <h3 className={styles.sectionHeading}><Target size={17} aria-hidden="true" />{t.goal}</h3>
              {proposal ? (
                <p className={styles.goal}>
                  <strong>{money.format(proposal.targetIdr)}</strong>
                  <span className={styles.approvals} data-approved={proposal.approved}>
                    {proposal.approved ? t.goalApproved : `${t.approval} ${proposal.approvedMemberIds.length}/2`}
                  </span>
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
                <button type="button" className={approvedByMe ? undefined : styles.primary}
                  disabled={busy} onClick={() => void control.approveTarget(proposal.version, !approvedByMe)}>
                  {approvedByMe ? t.withdraw : t.approve}
                </button>
              )}
              <div className={styles.privacy}>
                <h3 className={styles.sectionHeading}><LockKeyhole size={15} aria-hidden="true" />{t.privacy}</h3>
                {room.sharedGoal ? (
                  <>
                    <p className={styles.balance}>{t.balance}<strong>{money.format(room.sharedGoal.settledIdr)} / {money.format(room.sharedGoal.targetIdr)}</strong></p>
                    <progress aria-label={t.balance} value={room.sharedGoal.settledIdr} max={room.sharedGoal.targetIdr} />
                  </>
                ) : <p>{t.privacyDetail}</p>}
                <button type="button" disabled={busy} onClick={() => void control.setConsent(!room.shareProgress)}>
                  {room.shareProgress ? t.hide : t.share}
                </button>
                {error && notice === "finance" && onOpenBank && <button type="button" className={styles.textButton} onClick={onOpenBank}>{t.bank}</button>}
              </div>
            </div>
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
