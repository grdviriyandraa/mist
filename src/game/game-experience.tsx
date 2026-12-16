"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Crosshair, Minus, Move, Plus, UserRound } from "lucide-react";
import Image from "next/image";
import {
  avatarColors, cityBlocked, citySizes, containsTile, findPath, footprint, furniture, landmarks, normalizeRoomItems,
  roomEntrance, roomSizes, sameTile, scenarios, stationEntrance, swatches, templates, validPlacement,
  type FurnitureEditExpectation, type FurnitureEditPreview, type FurnitureKind, type GamePresence, type Landmark, type Language, type RemoteFurnitureEdit,
  type RoomItem, type RoomTemplate, type Rotation, type Scenario, type Tile,
} from "./world";
import {
  drawScene, furnitureThumbnail, getItemAt, getLandmarkAt, roomAnchorAt, roomTilePoint, sceneHeight, sceneWidth, unproject,
  type Gesture, type SceneRoomPreview, type ViewMode,
} from "./scene";
import { conversations, dialogueActions, dialogueDestination, type DialogueChoice } from "./npc-dialogue";
import styles from "./game.module.css";

export type { FurnitureEditExpectation, FurnitureEditPreview, GamePresence, RemoteFurnitureEdit, RoomItem, RoomTemplate, Scenario } from "./world";

type Props = {
  mode: ViewMode;
  language: Language;
  onEnterRoom?: () => void;
  onOpenBank?: () => void;
  onPlanFurnishing?: (estimate: number) => void;
  onOpenPayments?: () => void;
  onSaveScenario?: (id: Scenario) => void;
  progress?: number;
  storageKey?: string;
  roomItems?: VersionedItem[];
  onRoomItemsChange?: (items: RoomItem[]) => void;
  onSharedEdit?: (items: RoomItem[], expected?: FurnitureEditExpectation) => Promise<SharedEditResult>;
  editorState?: "loading" | "offline";
  onInitialRoomItems?: (items: RoomItem[]) => void;
  onPresence?: (presence: GamePresence) => void;
  onEditPreview?: (preview: FurnitureEditPreview | null) => void;
  remoteEdits?: RemoteFurnitureEdit[];
  remotePlayers?: GamePresence[];
  playerLabel?: string;
  template?: RoomTemplate;
};

type Change = { before?: RoomItem; after?: RoomItem };
type VersionedItem = RoomItem & { version?: number };
type SharedEditResult = { ok: true; furniture: VersionedItem[] } | { ok: false };
type CatalogPiece = Pick<RoomItem, "kind" | "rotation">;
type DragCancel = "offline" | "conflict";
type Drag = {
  pointerId: number;
  point: Tile;
  item?: RoomItem;
  expected?: FurnitureEditExpectation;
  pan: boolean;
  shifted?: boolean;
  rotation?: Rotation;
};
type RemoteDragMotion = { itemId: string; from: Tile; target: Tile; shown: Tile; startedAt: number };
const remoteDragDuration = 100;
const furnitureKinds = Object.keys(furniture) as FurnitureKind[];
const transparentDragPixel = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

const noPlayers: GamePresence[] = [];
const noEdits: RemoteFurnitureEdit[] = [];
const keyboardDirection: Record<string, Tile> = {
  ArrowUp: { x: -1, y: 0 }, w: { x: -1, y: 0 },
  ArrowDown: { x: 1, y: 0 }, s: { x: 1, y: 0 },
  ArrowRight: { x: 0, y: -1 }, d: { x: 0, y: -1 },
  ArrowLeft: { x: 0, y: 1 }, a: { x: 0, y: 1 },
};
const directedKeys = ["ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight"];
const avatarNames = ["Raka", "Naya", "Dimas", "Kirana"];
const locale = (language: Language) => language === "id" ? "id-ID" : "en-ID";
const formatPrice = (value: number, language: Language) => new Intl.NumberFormat(locale(language), {
  style: "currency", currency: "IDR", maximumFractionDigits: 0,
}).format(value);
const places = {
  station: {
    role: { id: "Maya · Petugas stasiun", en: "Maya · Station host" },
    speech: { id: "Baru pulang kerja? Coba bandingkan jarak dari sini ke hunian Nusa.", en: "Coming home from work? Compare the trip from here to Nusa Residence." },
  },
  housing: {
    role: { id: "Arif · Pengelola hunian", en: "Arif · Residence host" },
    speech: { id: "Kos lebih hemat. Apartemen lebih dekat stasiun. Pilih yang sesuai rutinitasmu.", en: "The boarding room costs less. The apartment is closer to the station. Pick what fits your routine." },
  },
  market: {
    role: { id: "Sari · Pedagang", en: "Sari · Shop owner" },
    speech: { id: "Kebutuhan harian tetap perlu masuk anggaran. Coba cek rencana bulananmu.", en: "Daily essentials deserve a line in the budget. Review your monthly plan." },
  },
  park: {
    role: { id: "Nina · Komunitas taman", en: "Nina · Park community" },
    speech: { id: "Selamat datang di tempat istirahat warga. Coba lambaikan tangan avatarmu.", en: "Welcome to our neighbourhood's favourite spot. Try waving with your avatar." },
  },
};

function equalItem(a: RoomItem | undefined, b: RoomItem | undefined) {
  if (!a || !b) return a === b;
  return a.id === b.id && a.kind === b.kind && sameTile(a, b)
    && a.color === b.color && a.rotation === b.rotation && a.scale === b.scale;
}

function itemRecord(items: RoomItem[], change: Change, forward: boolean) {
  const old = forward ? change.before : change.after;
  const next = forward ? change.after : change.before;
  const id = (old ?? next)?.id;
  const live = items.find((item) => item.id === id);
  if (!equalItem(old, live) || (next && !validPlacement(next, items))) return undefined;
  return items.filter((item) => item.id !== id).concat(next ? [next] : []);
}

function dragCancellation(held: Drag, roomItems: VersionedItem[] | undefined, editorState: Props["editorState"]): DragCancel | undefined {
  if (editorState || (held.expected && !navigator.onLine)) return "offline";
  const expected = held.expected;
  if (expected && roomItems?.find(({ id }) => id === expected.itemId)?.version !== expected.version) return "conflict";
}

const dragCanceled = {
  conflict: {
    id: "Furnitur ini sudah diubah anggota lain. Seret lagi dari posisi terbaru.",
    en: "A partner changed this furniture. Drag it again from its latest position.",
  },
  offline: {
    id: "Koneksi ruang terputus. Seretan furnitur dibatalkan.",
    en: "The room connection was lost. The furniture drag was canceled.",
  },
};

function draggedPlacement(item: RoomItem, origin: Tile, pointer: Tile, zoom: number) {
  const original = roomTilePoint(item);
  const dx = (pointer.x - origin.x) / zoom;
  const dy = (pointer.y - origin.y) / zoom;
  const center = roomTilePoint({ x: item.x + .5, y: item.y + .5 });
  const target = unproject("room", { x: center.x + dx, y: center.y + dy }, 1, { x: 0, y: 0 });
  const snapped = roomTilePoint(target);
  return { item: { ...item, ...target }, offset: { x: original.x + dx - snapped.x, y: original.y + dy - snapped.y } };
}

function editPreview(item: RoomItem, offset?: Tile): FurnitureEditPreview {
  const anchor = roomTilePoint(item);
  const at = roomAnchorAt({ x: anchor.x + (offset?.x ?? 0), y: anchor.y + (offset?.y ?? 0) });
  const bound = (value: number, edge: number) => Math.round(Math.max(-2, Math.min(edge + 2, value)) * 100) / 100;
  return { itemId: item.id, x: bound(at.x, roomSizes.x), y: bound(at.y, roomSizes.y), rotation: item.rotation };
}

function positionEditorBadge(badge: HTMLDivElement, item: RoomItem, zoom: number, shift: Tile) {
  const { width, depth } = footprint(item);
  const anchor = roomTilePoint({ x: item.x + width / 2, y: item.y + depth / 2 });
  const left = 50 + ((anchor.x - sceneWidth / 2) * zoom + shift.x) / sceneWidth * 100;
  const itemTop = anchor.y - (item.kind === "rug" ? 15 : 57);
  const top = 50 + ((itemTop - sceneHeight / 2) * zoom + shift.y) / sceneHeight * 100;
  const nextLeft = `clamp(68px, ${Number(left.toFixed(3))}%, calc(100% - 68px))`;
  const nextTop = `clamp(79px, ${Number(top.toFixed(3))}%, calc(100% - 25px))`;
  if (badge.style.left !== nextLeft) badge.style.left = nextLeft;
  if (badge.style.top !== nextTop) badge.style.top = nextTop;
  if (badge.style.visibility !== "visible") badge.style.visibility = "visible";
}

function newFurnitureId() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return "item-" + Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function turned(rotation: Rotation): Rotation {
  return ((rotation + 1) % 4) as Rotation;
}

export default function GameExperience(props: Props) {
  return <Experience key={`${props.mode}-${props.storageKey ?? "default"}-${props.template ?? "kos"}`} {...props} />;
}

function Experience({
  mode, language, onEnterRoom, onOpenBank, onPlanFurnishing, onOpenPayments, onSaveScenario, progress = 0, storageKey = "default",
  roomItems, onRoomItemsChange, onSharedEdit, editorState, onInitialRoomItems, onPresence, remotePlayers = noPlayers,
  onEditPreview, remoteEdits = noEdits, playerLabel, template = "kos",
}: Props) {
  const t = (id: string, en: string) => language === "id" ? id : en;
  const canvas = useRef<HTMLCanvasElement>(null);
  const nativeDragImage = useRef<HTMLImageElement>(null);
  const framePlayer = useRef<Tile | undefined>(undefined);
  const stepClock = useRef<{ destination: Tile; from: Tile; started: number } | undefined>(undefined);
  const remoteMotion = useRef(new Map<string, RemoteDragMotion>());
  const editorBadges = useRef(new Map<string, HTMLDivElement>());
  const speakerHeading = useRef<HTMLHeadingElement>(null);
  const replyHeading = useRef<HTMLHeadingElement>(null);
  const returnChoice = useRef<HTMLButtonElement>(null);
  const routeFocusSource = useRef<HTMLElement | undefined>(undefined);
  const focusSpeakerOnArrival = useRef(false);
  const dialogueId = useId();
  const [player, setPlayer] = useState<Tile>(mode === "city" ? stationEntrance : roomEntrance);
  const [route, setRoute] = useState<Tile[]>([]);
  const [direction, setDirection] = useState({ x: 1, y: 0 });
  const [avatar, setAvatar] = useState(0);
  const [emote, setEmote] = useState(false);
  const [gesture, setGesture] = useState<Gesture>("wave");
  const [zoom, setZoom] = useState(1);
  const [shift, setShift] = useState<Tile>({ x: 0, y: 0 });
  const [pan, setPan] = useState(false);
  const [walk, setWalk] = useState(false);
  const [scenario, setScenario] = useState<Scenario>("kos");
  const [savedScenario, setSavedScenario] = useState(false);
  const [localItems, setLocalItems] = useState<RoomItem[]>(templates[template].items);
  const [ready, setReady] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [catalog, setCatalog] = useState<CatalogPiece>();
  const [heldItemId, setHeldItemId] = useState<string>();
  const [cell, setCell] = useState<Tile>({ x: 5, y: 5 });
  const [history, setHistory] = useState<Change[]>([]);
  const [redo, setRedo] = useState<Change[]>([]);
  const [ghost, setGhost] = useState<SceneRoomPreview>();
  const [hoveringItem, setHoveringItem] = useState(false);
  const [windowView, setWindowView] = useState<HTMLImageElement>();
  const [thumbnails] = useState(() => mode === "room" ? Object.fromEntries(furnitureKinds.map((kind) => [kind, furnitureThumbnail(kind)])) : {});
  const [destination, setDestination] = useState<Landmark>();
  const [dialogue, setDialogue] = useState<{ place: Landmark; choice?: DialogueChoice; returnTo?: string } | undefined>(
    mode === "city" ? { place: landmarks[0] } : undefined,
  );
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const pendingEdit = useRef(false);
  const authoredVersions = useRef(new Map<string, number | undefined>());
  const drag = useRef<Drag | undefined>(undefined);
  const draggedPiece = useRef<CatalogPiece | undefined>(undefined);
  const reportedLayout = useRef(false);
  const previewPublisher = useRef(onEditPreview);
  const publishedPreview = useRef<FurnitureEditPreview | null>(null);
  const items = roomItems ?? localItems;
  const remoteEditing = useMemo(() => remoteEdits.flatMap(({ memberId, label, preview }) => {
    if (preview.itemId === heldItemId) return [];
    const source = items.find(({ id }) => id === preview.itemId);
    if (!source) return [];
    const item = { ...source, x: preview.x, y: preview.y, rotation: preview.rotation };
    const nearest = { ...item, x: Math.round(item.x), y: Math.round(item.y) };
    return [{ memberId, label, item, ghost: { item, valid: validPlacement(nearest, items), sourceId: source.id } }];
  }), [heldItemId, items, remoteEdits]);
  const place = dialogue?.place;
  const choice = dialogue?.choice;
  const selection = items.find(({ id }) => id === selected);
  const activeFurniture = selection?.kind ?? catalog?.kind;
  const editorBlocked = !ready || Boolean(editorState) || saving;
  const saveLabel = editorState === "loading" || !ready ? t("Memulihkan ruang…", "Restoring room…")
    : editorState === "offline" ? t("Koneksi ruang terputus", "Room connection lost")
      : saving ? t("Menyimpan perubahan…", "Saving changes…")
        : roomItems ? t("Ruang bersama", "Shared room") : t("Ruang pribadi", "Personal room");
  const storage = `mylab:game:${storageKey}`;
  const settingsStorage = `${storage}:settings`;
  const layoutStorage = `${storage}:layout:${template}`;
  const sceneProgress = Math.max(0, Math.min(100, Number.isFinite(progress) ? progress : 0));

  useEffect(() => {
    if (mode !== "room" || template !== "workspace") return;
    const image = new window.Image();
    image.onload = () => setWindowView(image);
    image.src = "/assets/kota-komuter.webp";
    return () => { image.onload = null; };
  }, [mode, template]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const legacy = JSON.parse(localStorage.getItem(storage) ?? "{}");
        const data = JSON.parse(localStorage.getItem(settingsStorage) ?? "null") ?? legacy;
        if (mode === "room") {
          const layout = JSON.parse(localStorage.getItem(layoutStorage) ?? "null") ?? (template === "kos" ? legacy.items : undefined);
          const storedItems = normalizeRoomItems(layout);
          if (storedItems) setLocalItems(storedItems);
        }
        if (Number.isInteger(data.avatar) && data.avatar >= 0 && data.avatar < 4) setAvatar(data.avatar);
        if (data.scenario === "kos" || data.scenario === "apartment") {
          setScenario(data.scenario);
          setSavedScenario(Boolean(data.saved));
        }
      } catch { /* The editor remains available during blocked storage. */ }
      setReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [layoutStorage, mode, settingsStorage, storage, template]);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(settingsStorage, JSON.stringify({ avatar, scenario, saved: savedScenario }));
    } catch { /* In-memory edits can still be used for the current visit. */ }
  }, [avatar, ready, savedScenario, scenario, settingsStorage]);

  useEffect(() => {
    if (ready && mode === "room" && roomItems === undefined && onInitialRoomItems && !reportedLayout.current) {
      reportedLayout.current = true;
      onInitialRoomItems(localItems);
    }
  }, [ready, mode, roomItems, localItems, onInitialRoomItems]);

  useEffect(() => {
    if (mode === "room") onPresence?.({ ...player, avatar, emote });
  }, [avatar, emote, mode, onPresence, player]);

  useEffect(() => {
    previewPublisher.current = onEditPreview;
  }, [onEditPreview]);

  const publishPreview = useCallback((preview: FurnitureEditPreview | null) => {
    const publish = previewPublisher.current;
    const previous = publishedPreview.current;
    if (!publish || (!preview && !previous)) return;
    if (preview && previous && preview.itemId === previous.itemId && sameTile(preview, previous) && preview.rotation === previous.rotation) return;
    publishedPreview.current = preview;
    publish(preview);
  }, []);

  const clearDrag = useCallback(() => {
    drag.current = undefined;
    setHeldItemId(undefined);
    setGhost(undefined);
    publishPreview(null);
  }, [publishPreview]);

  useEffect(() => {
    if (!roomItems) return;
    const abortDrag = () => {
      const held = drag.current;
      if (!held?.item) return;
      const reason = dragCancellation(held, roomItems, editorState);
      if (!reason) return;
      clearDrag();
      setNotice(dragCanceled[reason][language]);
    };
    let disposed = false;
    queueMicrotask(() => { if (!disposed) abortDrag(); });
    window.addEventListener("offline", abortDrag);
    return () => {
      disposed = true;
      window.removeEventListener("offline", abortDrag);
    };
  }, [clearDrag, editorState, language, roomItems]);

  useEffect(() => {
    if (!onEditPreview) return;
    const clearWhenHidden = () => { if (document.hidden) publishPreview(null); };
    document.addEventListener("visibilitychange", clearWhenHidden);
    return () => document.removeEventListener("visibilitychange", clearWhenHidden);
  }, [onEditPreview, publishPreview]);

  useEffect(() => () => publishPreview(null), [publishPreview]);

  useEffect(() => {
    if (editorState) publishPreview(null);
  }, [editorState, publishPreview]);

  useEffect(() => {
    if (!emote) return;
    const timer = window.setTimeout(() => setEmote(false), 1050);
    return () => window.clearTimeout(timer);
  }, [emote, gesture]);

  const showDialogue = useCallback((destination: Landmark) => {
    const origin = routeFocusSource.current;
    focusSpeakerOnArrival.current = Boolean(origin && document.activeElement === origin);
    routeFocusSource.current = undefined;
    setDialogue({ place: destination });
  }, []);

  useEffect(() => {
    if (focusSpeakerOnArrival.current) {
      focusSpeakerOnArrival.current = false;
      speakerHeading.current?.focus();
    } else if (dialogue?.choice) replyHeading.current?.focus();
    else if (dialogue?.returnTo) returnChoice.current?.focus();
  }, [dialogue]);

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const end = route[0];
    const face = end ? { x: end.x - player.x, y: end.y - player.y } : direction;
    const start = performance.now();
    if (!end) stepClock.current = undefined;
    else if (stepClock.current?.destination !== end) {
      stepClock.current = { destination: end, from: framePlayer.current ?? player, started: start };
    }
    const step = stepClock.current;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const duration = reduced ? 40 : 142;
    const motion = remoteMotion.current;
    const drawRemote = remoteEditing.map(({ memberId, ghost: preview }) => {
      const { id: itemId, x, y } = preview.item;
      const target = { x, y };
      const previous = motion.get(memberId);
      const from = !reduced && previous?.itemId === itemId ? previous.shown : target;
      const movement = !reduced && previous?.itemId === itemId && sameTile(previous.target, target)
        ? previous
        : { itemId, from, target, shown: from, startedAt: start };
      motion.set(memberId, movement);
      return { memberId, movement, preview };
    });
    for (const memberId of motion.keys()) {
      if (!remoteEditing.some((editor) => editor.memberId === memberId)) motion.delete(memberId);
    }
    let frame = 0;
    function render(current: number) {
      const phase = step ? Math.min(1, (current - step.started) / duration) : 1;
      const position = step ? {
        x: step.from.x + (step.destination.x - step.from.x) * phase,
        y: step.from.y + (step.destination.y - step.from.y) * phase,
      } : player;
      framePlayer.current = position;
      let previewsMoving = false;
      const remoteGhosts = drawRemote.map(({ memberId, movement, preview }) => {
        if (reduced || sameTile(movement.from, movement.target)) movement.shown = movement.target;
        else {
          const progress = Math.min(1, Math.max(0, (current - movement.startedAt) / remoteDragDuration));
          const eased = progress * (2 - progress);
          movement.shown = {
            x: movement.from.x + (movement.target.x - movement.from.x) * eased,
            y: movement.from.y + (movement.target.y - movement.from.y) * eased,
          };
          if (progress < 1) previewsMoving = true;
        }
        const item = { ...preview.item, x: movement.shown.x, y: movement.shown.y };
        const badge = editorBadges.current.get(memberId);
        if (badge) positionEditorBadge(badge, item, zoom, shift);
        return { ...preview, item };
      });
      drawScene(ctx!, {
        mode, zoom, shift, player: { ...position, avatar, emote, label: playerLabel }, direction: face,
        moving: Boolean(end) && !reduced, cadence: current / 35, route, items, selected, ghost, remote: remotePlayers, remoteGhosts,
        progress: sceneProgress, template, windowView, gesture, gestureMotion: reduced ? 0 : (current - start) / 60,
      });
      if (end && phase === 1) {
        setPlayer(end);
        setDirection(face);
        setRoute(route.slice(1));
        if (destination && sameTile(end, destination)) {
          showDialogue(destination);
          setDestination(undefined);
        }
      }
      if (end ? phase < 1 : previewsMoving || (emote && !reduced && current - start < 850)) {
        frame = requestAnimationFrame(render);
      }
    }
    frame = requestAnimationFrame(render);
    return () => cancelAnimationFrame(frame);
  }, [avatar, destination, direction, emote, gesture, ghost, items, mode, player, playerLabel, remoteEditing, remotePlayers, route, sceneProgress, selected, shift, showDialogue, template, windowView, zoom]);

  function playGesture(next: Gesture) {
    setGesture(next);
    setEmote(true);
  }

  function move(to: Tile, target?: Landmark, focusSource?: HTMLElement) {
    if (sameTile(to, player)) {
      setRoute([]);
      setDestination(undefined);
      if (target) {
        routeFocusSource.current = focusSource;
        showDialogue(target);
      }
      return;
    }
    const blocked = mode === "city" ? cityBlocked : (candidate: Tile) => items.some((item) => item.kind !== "rug" && containsTile(item, candidate));
    const path = findPath(player, to, mode === "city" ? citySizes : roomSizes, blocked);
    if (path.length === 0) {
      setNotice(t("Pilih jalur yang terbuka.", "Choose an open tile."));
      return;
    }
    setNotice("");
    routeFocusSource.current = target ? focusSource : undefined;
    setDestination(target);
    setRoute(path);
  }

  function storeEdit(next: RoomItem[], id: string, accepted: (persisted: boolean) => void, expected?: FurnitureEditExpectation) {
    if (!onSharedEdit) {
      let persisted = true;
      try { localStorage.setItem(layoutStorage, JSON.stringify(next)); }
      catch { persisted = false; }
      setLocalItems(next);
      onRoomItemsChange?.(next);
      accepted(persisted);
      return;
    }
    pendingEdit.current = true;
    setSaving(true);
    void (async () => {
      try {
        const result = await onSharedEdit(next, expected);
        if (result.ok) {
          authoredVersions.current.set(id, result.furniture.find((item) => item.id === id)?.version);
          accepted(true);
          return;
        }
      } catch {
        // Keep the last room snapshot until the next server refresh.
      } finally {
        pendingEdit.current = false;
        setSaving(false);
      }
      setNotice(t("Perubahan belum terkonfirmasi. Periksa posisi terbaru dan coba lagi.", "The edit is unconfirmed. Check the latest layout and try again."));
    })();
  }

  function occupiesPlayer(item: RoomItem) {
    return item.kind !== "rug" && containsTile(item, player);
  }

  function commit(change: Change, accepted?: () => void, expected?: FurnitureEditExpectation) {
    if (editorBlocked || pendingEdit.current) return;
    if (change.after && occupiesPlayer(change.after)) {
      setNotice(t("Pindahkan avatar sebelum meletakkan furnitur di sini.", "Move your avatar before placing furniture here."));
      return;
    }
    const next = itemRecord(items, change, true);
    if (!next) {
      setNotice(t("Posisi terhalang atau di luar ruang. Coba sel lain.", "Position blocked or outside the room. Try a different tile."));
      return;
    }
    const id = (change.after ?? change.before)!.id;
    const locallyAuthored = !roomItems || authoredVersions.current.get(id) === roomItems.find((item) => item.id === id)?.version;
    storeEdit(next, id, (persisted) => {
      setHistory((previous) => [...previous.filter((entry) => locallyAuthored || (entry.after ?? entry.before)?.id !== id).slice(-29), change]);
      setRedo([]);
      setNotice(persisted ? t("Tata letak disimpan.", "Layout saved.") : t("Perubahan tersedia selama halaman terbuka.", "The edit is available while this page is open."));
      accepted?.();
    }, expected);
  }

  function replay(forward: boolean) {
    if (editorBlocked || pendingEdit.current) return;
    const index = forward ? redo : history;
    const change = index.at(-1);
    if (!change) return;
    const id = (change.after ?? change.before)!.id;
    if (roomItems && (!authoredVersions.current.has(id) || authoredVersions.current.get(id) !== roomItems.find((item) => item.id === id)?.version)) {
      setNotice(t("Objek sudah diubah anggota lain. Riwayat edit objek ini dilepas.", "A partner edited the item. Its edit history has been cleared."));
      setHistory((previous) => previous.filter((entry) => (entry.after ?? entry.before)?.id !== id));
      setRedo((previous) => previous.filter((entry) => (entry.after ?? entry.before)?.id !== id));
      return;
    }
    const target = forward ? change.after : change.before;
    if (target && occupiesPlayer(target)) {
      setNotice(t("Pindahkan avatar sebelum mengembalikan furnitur.", "Move your avatar before restoring the furniture."));
      return;
    }
    const next = itemRecord(items, change, forward);
    if (!next) {
      setNotice(t("Posisi atau objek sudah berubah. Pilih perubahan lain.", "The tile or object has changed. Choose another edit."));
      return;
    }
    storeEdit(next, id, (persisted) => {
      (forward ? setRedo : setHistory)((previous) => previous.slice(0, -1));
      (forward ? setHistory : setRedo)((previous) => [...previous, change]);
      setSelected(target?.id);
      if (target) setCell(target);
      setNotice(!persisted ? t("Perubahan tersedia selama halaman terbuka.", "The edit is available while this page is open.")
        : forward ? t("Perubahan diulang.", "Edit redone.") : t("Perubahan dibatalkan.", "Edit undone."));
    });
  }

  function placeItem(piece: CatalogPiece, at: Tile) {
    const item: RoomItem = {
      ...at, ...piece, id: newFurnitureId(), scale: 1, color: furniture[piece.kind].color,
    };
    commit({ after: item }, () => {
      setSelected(item.id);
      setCatalog(undefined);
      setCell(at);
    });
  }

  function adjust(next: RoomItem) {
    if (selection) commit({ before: selection, after: next }, () => setCell(next));
  }

  function rotateFurniture() {
    if (editorBlocked || pendingEdit.current) return;
    const held = drag.current;
    if (held?.item) {
      held.rotation = turned(held.rotation ?? held.item.rotation);
      held.shifted = true;
      const current = ghost?.sourceId === held.item.id ? ghost : undefined;
      previewItem({ ...(current?.item ?? held.item), rotation: held.rotation }, { offset: current?.offset, sourceId: held.item.id });
    } else if (catalog) {
      const rotation = turned(catalog.rotation);
      setCatalog({ ...catalog, rotation });
      if (ghost?.item.id === "__preview__") previewItem({ ...ghost.item, rotation });
    } else if (selection) {
      adjust({ ...selection, rotation: turned(selection.rotation) });
    }
  }

  function duplicate(item: RoomItem) {
    const id = newFurnitureId();
    for (let y = 0; y < roomSizes.y; y++) {
      for (let x = 0; x < roomSizes.x; x++) {
        const next = { ...item, id, x, y };
        if (validPlacement(next, items) && !occupiesPlayer(next)) {
          commit({ after: next }, () => {
            setSelected(id);
            setCell(next);
          });
          return;
        }
      }
    }
    setNotice(t("Belum ada ruang untuk salinan.", "There is no space for a copy."));
  }

  function interactWithCanvas(e: KeyboardEvent<HTMLCanvasElement>) {
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (key === "Escape" && mode === "room") {
      setCatalog(undefined);
      if (!drag.current?.item) setSelected(undefined);
      clearDrag();
      setNotice("");
      return;
    }
    if (key === "r" && mode === "room" && !walk && !pan) {
      e.preventDefault();
      if (!e.repeat) rotateFurniture();
      return;
    }
    if (drag.current?.item) return;
    const delta = keyboardDirection[key];
    if (delta) {
      e.preventDefault();
      move({ x: player.x + delta.x, y: player.y + delta.y });
    }
    if (key === "e" && mode === "city") {
      const landmark = landmarks.find((at) => Math.max(Math.abs(at.x - player.x), Math.abs(at.y - player.y)) <= 1);
      if (landmark) {
        e.preventDefault();
        setRoute([]);
        setDestination(undefined);
        routeFocusSource.current = e.currentTarget;
        showDialogue(landmark);
      }
    }
  }

  function logicalPoint(clientX: number, clientY: number) {
    const rect = canvas.current!.getBoundingClientRect();
    return { x: (clientX - rect.left) / rect.width * sceneWidth, y: (clientY - rect.top) / rect.height * sceneHeight };
  }

  function pointerStart(e: PointerEvent<HTMLCanvasElement>) {
    if (e.button !== 0 || drag.current) return;
    const point = logicalPoint(e.clientX, e.clientY);
    const item = mode === "room" && !walk && !pan && !catalog && !editorBlocked ? getItemAt(point, zoom, shift, items) : undefined;
    if (item) {
      setSelected(item.id);
      setCell(item);
      setHeldItemId(item.id);
      if (onEditPreview) publishPreview(editPreview(item));
    }
    const version = item && roomItems?.find(({ id }) => id === item.id)?.version;
    const expected = item && version !== undefined ? { itemId: item.id, version } : undefined;
    drag.current = { pointerId: e.pointerId, point, pan, item, expected };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function pointerMove(e: PointerEvent<HTMLCanvasElement>) {
    const held = drag.current;
    const at = logicalPoint(e.clientX, e.clientY);
    if (!held) {
      if (catalog && mode === "room" && !pan) previewPlacement(catalog, at);
      if (e.pointerType === "mouse") setHoveringItem(mode === "room" && !catalog && !pan && !walk && !editorBlocked && Boolean(getItemAt(at, zoom, shift, items)));
      return;
    }
    if (held.pointerId !== e.pointerId) return;
    if (held.pan) {
      const dx = at.x - held.point.x, dy = at.y - held.point.y;
      setShift((offset) => ({ x: Math.max(-500, Math.min(500, offset.x + dx)), y: Math.max(-320, Math.min(320, offset.y + dy)) }));
      held.point = at;
      return;
    }
    if (held.item && (held.shifted || Math.hypot(at.x - held.point.x, at.y - held.point.y) > 6)) {
      held.shifted = true;
      const { item, offset } = draggedPlacement(held.item, held.point, at, zoom);
      previewItem({ ...item, rotation: held.rotation ?? item.rotation }, { offset, sourceId: held.item.id });
    }
  }

  function previewItem(next: RoomItem, dragPreview?: Pick<SceneRoomPreview, "offset" | "sourceId">) {
    if (!dragPreview && (next.x < -1 || next.y < -1 || next.x > roomSizes.x || next.y > roomSizes.y)) {
      setGhost(undefined);
      return;
    }
    setGhost({ offset: dragPreview?.offset, sourceId: dragPreview?.sourceId, item: next, valid: validPlacement(next, items) && !occupiesPlayer(next) });
    if (dragPreview?.sourceId && onEditPreview && !editorBlocked) publishPreview(editPreview(next, dragPreview.offset));
  }

  function previewPlacement(piece: CatalogPiece, at: Tile) {
    previewItem({
      ...unproject("room", at, zoom, shift), ...piece, id: "__preview__", scale: 1, color: furniture[piece.kind].color,
    });
  }

  function pointerEnd(e: PointerEvent<HTMLCanvasElement>) {
    const held = drag.current;
    if (held?.pointerId !== e.pointerId) return;
    const point = logicalPoint(e.clientX, e.clientY);
    const at = unproject(mode, point, zoom, shift);
    const reason = held.item && dragCancellation(held, roomItems, editorState);
    clearDrag();
    if (reason) {
      setNotice(dragCanceled[reason][language]);
      return;
    }
    if (held.pan) return;
    if (mode === "city") {
      const target = getLandmarkAt(point, zoom, shift) ?? landmarks.find((landmark) => sameTile(landmark, at));
      move(target ?? at, target, e.currentTarget);
      return;
    }
    if (walk) return move(at);
    if (catalog) return placeItem(catalog, at);
    if (held.item) {
      if (held.shifted) {
        const { item } = draggedPlacement(held.item, held.point, point, zoom);
        const next = { ...item, rotation: held.rotation ?? item.rotation };
        if (!equalItem(held.item, next)) commit({ before: held.item, after: next }, () => setCell(next), held.expected);
      }
    } else if (at.x >= 0 && at.y >= 0 && at.x < roomSizes.x && at.y < roomSizes.y) setCell(at);
  }

  function cancelPointer(e: PointerEvent<HTMLCanvasElement>) {
    if (drag.current?.pointerId !== e.pointerId) return;
    clearDrag();
  }

  function saveScenario() {
    setSavedScenario(true);
    onSaveScenario?.(scenario);
    setNotice(t("Skenario disimpan.", "Scenario saved."));
  }

  const estimate = items.reduce((total, item) => total + furniture[item.kind].price, 0);
  const catalogSize = catalog && furniture[catalog.kind];
  const activeFootprint = selection ? footprint(selection) : catalog && catalogSize && catalog.rotation % 2
    ? { width: catalogSize.depth, depth: catalogSize.width } : catalogSize;
  const placementNotice = ghost && (!ghost.valid ? t("Posisi terhalang.", "Placement blocked.")
    : ghost.sourceId ? t("Lepas untuk menempatkan. Tekan R untuk memutar.", "Release to place. Press R to rotate.")
      : t("Posisi tersedia.", "Position available."));
  return (
    <section className={styles.experience} data-mode={mode} aria-label={mode === "city" ? t("Peta kota", "City map") : t("Pembangun kamar", "Room builder")}>
      <div className={styles.main}>
        <div className={`${styles.stage} ${mode === "room" ? styles.room : ""}`}>
          <div className={styles.sceneTitle}>
            {mode === "city" && <span className={styles.signal} aria-hidden />}
            {mode === "city" ? t("Kota Cakrawala", "Cakrawala City") : templates[template][language]}
          </div>
          <canvas
            className={`${styles.canvas} ${pan ? styles.pan : ""}`} ref={canvas} width={sceneWidth} height={sceneHeight}
            data-cursor={ghost?.sourceId ? "moving" : hoveringItem && !walk && !pan && !catalog && !editorBlocked ? "grab" : undefined}
            tabIndex={0} onKeyDown={interactWithCanvas}
            aria-label={mode === "room"
              ? t("Ruang isometrik. R untuk memutar furnitur, Escape untuk membatalkan.", "Isometric room. R rotates furniture, Escape cancels.")
              : t("Adegan isometrik. Panah untuk berjalan.", "Isometric scene. Use arrow keys to walk.")}
            onPointerDown={pointerStart} onPointerMove={pointerMove} onPointerUp={pointerEnd}
            onPointerLeave={() => { setHoveringItem(false); if (!drag.current) setGhost(undefined); }}
            onPointerCancel={cancelPointer} onLostPointerCapture={cancelPointer}
            onDragOver={(e) => {
              if (mode !== "room" || !draggedPiece.current) return;
              e.preventDefault();
              previewPlacement(draggedPiece.current, logicalPoint(e.clientX, e.clientY));
            }}
            onDragLeave={() => setGhost(undefined)}
            onDrop={(e) => {
              const piece = draggedPiece.current;
              if (mode !== "room" || !piece) return;
              e.preventDefault();
              setGhost(undefined);
              placeItem(piece, unproject(mode, logicalPoint(e.clientX, e.clientY), zoom, shift));
            }}
          />
          {mode === "room" && remoteEditing.map(({ memberId, label, item }) => (
            <div key={memberId} className={styles.remoteEditor} role="status"
              aria-label={t("Editor jarak jauh", "Remote editor")} data-item-id={item.id}
              ref={(badge) => {
                if (badge) editorBadges.current.set(memberId, badge);
                else editorBadges.current.delete(memberId);
              }}>
              <UserRound size={14} aria-hidden="true" />
              <span>{label}</span>
            </div>
          ))}
          <div className={styles.zoom} aria-label={t("Kamera", "Camera")}>
            <button type="button" title={t("Perkecil", "Zoom out")} aria-label={t("Perkecil", "Zoom out")} onClick={() => setZoom((z) => Math.max(.65, z - .2))}><Minus size={17} /></button>
            <button type="button" title={t("Perbesar", "Zoom in")} aria-label={t("Perbesar", "Zoom in")} onClick={() => setZoom((z) => Math.min(2.2, z + .2))}><Plus size={17} /></button>
            <button type="button" aria-pressed={pan} title={t("Geser kamera", "Pan camera")} aria-label={t("Geser kamera", "Pan camera")} onClick={() => setPan(!pan)}><Move size={16} /></button>
            <button type="button" title={t("Atur ulang kamera", "Reset camera")} aria-label={t("Atur ulang kamera", "Reset camera")} onClick={() => { setZoom(1); setShift({ x: 0, y: 0 }); setPan(false); }}><Crosshair size={17} /></button>
          </div>
        </div>
        <div className={styles.toolbar}>
          <div className={styles.actionGroup}>
            <label className={styles.avatarLabel} htmlFor={`avatar-${mode}`}>{t("Avatar", "Avatar")}</label>
            <select id={`avatar-${mode}`} value={avatar} onChange={(e) => setAvatar(Number(e.target.value))} style={{ borderColor: avatarColors[avatar] }}>
              {avatarNames.map((name, i) => <option key={name} value={i}>{name}</option>)}
            </select>
            <button type="button" className={styles.secondary} onClick={() => playGesture("wave")}>{t("Lambaikan", "Wave")} ✦</button>
            <select aria-label={t("Gestur lain", "Other gestures")} value="" onChange={(event) => {
              if (event.target.value === "celebrate" || event.target.value === "think") playGesture(event.target.value);
            }}>
              <option value="" disabled>{t("Gestur", "Gesture")}</option>
              <option value="celebrate">{t("Rayakan", "Celebrate")}</option>
              <option value="think">{t("Berpikir", "Think")}</option>
            </select>
            {mode === "room" && <button type="button" className={styles.secondary} aria-pressed={walk} onClick={() => { setWalk(!walk); setCatalog(undefined); }}>{walk ? t("Edit kamar", "Edit room") : t("Berjalan", "Walk")}</button>}
          </div>
          {(mode === "city" || walk) && (
            <div className={styles.arrows} aria-label={t("Pindah satu tile", "Move one tile")}>
              {directedKeys.map((name, index) => (
                <button type="button" className={styles.secondary} key={name}
                  aria-label={[[t("Atas", "Up"), t("Kiri", "Left"), t("Bawah", "Down"), t("Kanan", "Right")][index], t("jalan", "walk")].join(" ")}
                  onClick={() => move({ x: player.x + keyboardDirection[name].x, y: player.y + keyboardDirection[name].y })}
                >{["↑", "←", "↓", "→"][index]}</button>
              ))}
            </div>
          )}
        </div>
        <div className={styles.notice} aria-live="polite">{placementNotice || notice || (route.length
          ? t("Avatar sedang berjalan…", "Avatar is walking…")
          : mode === "room" && !walk ? t("Seret furnitur di ruang atau pilih dari katalog.", "Drag furniture in the room or choose from the catalogue.")
            : t("Pilih tile atau lokasi untuk bergerak.", "Choose a tile or destination to move."))}</div>
      </div>
      {mode === "city" ? (
        <aside className={styles.panel}>
          <h2>{t("Jelajahi lingkungan", "Explore the neighbourhood")}</h2>
          <div className={styles.poiList}>
            {landmarks.map((location) => (
              <button type="button" className={styles.poi} aria-pressed={place?.id === location.id} key={location.id}
                onClick={(event) => move(location, location, event.currentTarget)}>
                <span className={styles.pin} style={{ background: location.color }} aria-hidden>{location.marker}</span>
                <span>{location.title[language]}</span>
                <span className={styles.poiArrow} aria-hidden>↗</span>
              </button>
            ))}
          </div>
          {place && <section className={styles.dialogue} aria-labelledby={dialogueId}>
            <h3 id={dialogueId} ref={speakerHeading} tabIndex={-1}>{places[place.id].role[language]}</h3>
            <p>{places[place.id].speech[language]}</p>
            {choice ? <div className={styles.reply}>
              <h4 ref={replyHeading} tabIndex={-1}>{choice.question[language]}</h4>
              <p>{choice.reply[language]}</p>
              <div className={styles.dialogueActions}>
                <button type="button" className={styles.secondary} onClick={() => setDialogue({ place, returnTo: choice.id })}>
                  {t("Kembali ke pertanyaan", "Back to questions")}
                </button>
                {choice.action === "payments" ? (onOpenPayments || onOpenBank) && (
                  <button type="button" className={styles.secondary} onClick={onOpenPayments ?? onOpenBank}>
                    {onOpenPayments ? dialogueActions.payments[language] : t("Buka rencana", "Open plan")}
                  </button>
                ) : <button type="button" className={styles.secondary} onClick={(event) => {
                  const landmark = dialogueDestination(choice.action);
                  if (landmark) move(landmark, landmark, event.currentTarget);
                }}>
                  {dialogueActions[choice.action][language]}
                </button>}
              </div>
            </div> : conversations[place.id] && <div className={styles.dialogueActions}>
              {conversations[place.id]?.map((option) => (
                <button type="button" className={styles.secondary} key={option.id}
                  ref={dialogue?.returnTo === option.id ? returnChoice : undefined}
                  onClick={() => setDialogue({ place, choice: option })}>{option.question[language]}</button>
              ))}
            </div>}
            {place.id === "housing" && <>
              <fieldset className={styles.scenario}>
                <legend>{t("Bandingkan sewa dan waktu komuter", "Compare rent and commute")}</legend>
                {(Object.keys(scenarios) as Scenario[]).map((id) => (
                  <label key={id} className={styles.scenarioCard}>
                    <input type="radio" name="housing-choice" value={id} checked={scenario === id} onChange={() => { setScenario(id); setSavedScenario(false); }} />
                    <span><b>{scenarios[id][language]}</b><small>
                      {formatPrice(scenarios[id].rent, language)} {t("/ bulan", "/ month")} · {scenarios[id].commute} {t("menit komuter", "min commute")}
                    </small></span>
                  </label>
                ))}
              </fieldset>
              <button type="button" className={styles.secondary} onClick={saveScenario}>{savedScenario ? t("Skenario tersimpan", "Scenario saved") : t("Simpan skenario", "Save scenario")}</button>
            </>}
            {place.id === "park" && <button type="button" className={styles.secondary} onClick={() => playGesture("wave")}>{t("Lambaikan tangan", "Wave hello")}</button>}
            {place.id === "market" && !choice && onOpenBank && (
              <button type="button" className={styles.secondary} onClick={onOpenBank}>{t("Buka rencana", "Open plan")}</button>
            )}
          </section>}
          {onEnterRoom && <button type="button" className={styles.primary} onClick={onEnterRoom}>{t("Masuk ke kamar", "Enter room")} <span>→</span></button>}
        </aside>
      ) : (
        <aside className={styles.panel}>
          <Image ref={nativeDragImage} className={styles.nativeDragImage} src={transparentDragPixel}
            width={1} height={1} alt="" aria-hidden="true" draggable={false} loading="eager" unoptimized />
          <div className={styles.editorTitle}>
            <h2>{t("Rencana ruang", "Room plan")}</h2>
            <span className={styles.saveStatus} data-state={editorState ?? (saving ? "saving" : "ready")} role="status">{saveLabel}</span>
          </div>
          <div className={styles.roomSummary}>
            <span>{t("Tujuan tabungan", "Savings goal")}</span>
            <strong>{new Intl.NumberFormat(locale(language), { maximumFractionDigits: 1 }).format(sceneProgress)}%</strong>
            <progress aria-label={t("Progres tabungan", "Savings progress")} value={sceneProgress} max={100} />
          </div>
          <fieldset className={styles.editorControls} aria-label={t("Pengaturan furnitur", "Furniture controls")} disabled={editorBlocked}>
          <h2>{t("Katalog furnitur", "Furniture catalogue")}</h2>
          <div className={styles.furniture}>
            {furnitureKinds.map((kind) => (
              <button type="button" key={kind} aria-pressed={kind === catalog?.kind} draggable={!editorBlocked}
                onDragStart={(e) => {
                  const image = nativeDragImage.current;
                  if (!image?.naturalWidth) {
                    e.preventDefault();
                    return;
                  }
                  draggedPiece.current = catalog?.kind === kind ? catalog : { kind, rotation: 0 };
                  // The room canvas paints the furniture at the active tile.
                  e.dataTransfer.setDragImage(image, 0, 0);
                  e.dataTransfer.setData("text/plain", kind);
                  e.dataTransfer.effectAllowed = "copy";
                }}
                onDragEnd={() => { draggedPiece.current = undefined; setGhost(undefined); }}
                onClick={() => {
                  setCatalog(catalog?.kind === kind ? undefined : { kind, rotation: 0 });
                  setSelected(undefined);
                  setWalk(false);
                  setNotice(t("Pilih petak kosong untuk meletakkan furnitur.", "Choose an empty tile to place furniture."));
                }}>
                <Image src={thumbnails[kind]} width={48} height={34} className={styles.furnitureThumbnail} alt="" draggable={false} unoptimized />
                {furniture[kind][language]}
              </button>
            ))}
          </div>
          <div className={styles.inspector}>
            <label className={styles.itemSelect}>{t("Objek di kamar", "Items in room")}
              <select aria-label={t("Objek di kamar", "Items in room")} value={selection?.id ?? ""} onChange={(e) => {
                const item = items.find(({ id }) => id === e.target.value);
                setSelected(item?.id);
                setCatalog(undefined);
                if (item) setCell(item);
              }}>
                <option value="">{t("Pilih objek", "Select item")}</option>
                {items.map((item, index) => <option key={item.id} value={item.id}>{furniture[item.kind][language]} {index + 1}</option>)}
              </select>
            </label>
            {activeFurniture && activeFootprint && <div className={styles.objectDetails}>
              <div><strong>{furniture[activeFurniture][language]}</strong>
                <small>{activeFootprint.width} × {activeFootprint.depth} {t("petak", "tiles")} · {formatPrice(furniture[activeFurniture].price, language)}</small>
              </div>
              {catalog && <button type="button" className={styles.secondary} onClick={() => { setCatalog(undefined); setGhost(undefined); setNotice(""); }}>{t("Batalkan penempatan", "Cancel placement")}</button>}
            </div>}
            {(selection || catalog) && <>
              <div className={styles.cells}>
                <label>{t("Kolom", "Column")}
                  <select aria-label={t("Kolom", "Column")} value={cell.x} onChange={(e) => setCell({ ...cell, x: Number(e.target.value) })}>
                    {Array.from({ length: roomSizes.x }, (_, x) => <option key={x} value={x}>{x + 1}</option>)}
                  </select>
                </label>
                <label>{t("Baris", "Row")}
                  <select aria-label={t("Baris", "Row")} value={cell.y} onChange={(e) => setCell({ ...cell, y: Number(e.target.value) })}>
                    {Array.from({ length: roomSizes.y }, (_, y) => <option key={y} value={y}>{y + 1}</option>)}
                  </select>
                </label>
                <button type="button" className={styles.secondary} onClick={() => {
                  if (catalog) placeItem(catalog, cell);
                  else if (selection && !sameTile(selection, cell)) adjust({ ...selection, ...cell });
                }}>{catalog ? t("Letakkan", "Place") : t("Pindahkan", "Move")}</button>
              </div>
              {catalog && <button type="button" className={styles.secondary} onClick={rotateFurniture}>{t("Putar sebelum meletakkan", "Rotate before placing")}</button>}
              {selection && <>
                <div className={styles.edits}>
                  <button type="button" className={styles.secondary} onClick={rotateFurniture}>{t("Putar", "Rotate")}</button>
                  <button type="button" className={styles.secondary} onClick={() => adjust({ ...selection, scale: selection.scale === 1 ? 2 : 1 })}>{selection.scale === 1 ? t("Perbesar", "Enlarge") : t("Perkecil", "Shrink")}</button>
                  <button type="button" className={styles.secondary} onClick={() => duplicate(selection)}>{t("Salin", "Duplicate")}</button>
                  <button type="button" className={styles.secondary} onClick={() => {
                    commit({ before: selection }, () => setSelected(undefined));
                  }}>{t("Hapus", "Delete")}</button>
                </div>
                <div className={styles.swatches} aria-label={t("Warna furnitur", "Furniture colors")}>
                  {swatches.map((color, index) => <button key={color} type="button" style={{ background: color }}
                    aria-label={`${t("Warna", "Color")} ${index + 1}`} aria-pressed={selection.color === color}
                    onClick={() => adjust({ ...selection, color })} />)}
                </div>
              </>}
            </>}
            <div className={styles.edits}>
              <button type="button" className={styles.secondary} disabled={!history.length} onClick={() => replay(false)}>↶ {t("Batal", "Undo")}</button>
              <button type="button" className={styles.secondary} disabled={!redo.length} onClick={() => replay(true)}>↷ {t("Ulangi", "Redo")}</button>
            </div>
          </div>
          </fieldset>
          <div className={styles.estimate}><div><span>{t("Estimasi furnitur", "Furniture estimate")}</span>
            <small>{t("Sekali beli · " + items.length + " objek", "One-time · " + items.length + " items")}</small>
          </div><strong>{formatPrice(estimate, language)}</strong></div>
          {(onPlanFurnishing || onOpenBank) && <button type="button" className={styles.primary} disabled={editorBlocked} onClick={() => {
            if (onPlanFurnishing) onPlanFurnishing(estimate);
            else onOpenBank?.();
          }}>{t("Atur rencana tabungan", "Set up savings plan")} <span>→</span></button>}
        </aside>
      )}
    </section>
  );
}
