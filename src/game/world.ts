export type Tile = { x: number; y: number };
export type Language = "id" | "en";
export type Scenario = "kos" | "apartment";
export type RoomTemplate = Scenario | "workspace";
export type Rotation = 0 | 1 | 2 | 3;
export type Scale = 1 | 2;

export const roomWidth = 10;
export const roomDepth = 9;
export const cityWidth = 18;
export const cityDepth = 17;
export const roomEntrance = { x: 8, y: 8 };
export const stationEntrance = { x: 5, y: 7 };
export const roomSizes = { x: roomWidth, y: roomDepth };
export const citySizes = { x: cityWidth, y: cityDepth };

export const furniture = {
  bed: { id: "Kasur", en: "Bed", icon: "▤", width: 2, depth: 2, color: "#a9a4e2", price: 830_000 },
  chair: { id: "Kursi", en: "Chair", icon: "◩", width: 1, depth: 1, color: "#dfac72", price: 190_000 },
  table: { id: "Meja", en: "Table", icon: "▰", width: 2, depth: 1, color: "#bd8157", price: 430_000 },
  plant: { id: "Tanaman", en: "Plant", icon: "✿", width: 1, depth: 1, color: "#62a274", price: 85_000 },
  sofa: { id: "Sofa", en: "Sofa", icon: "▣", width: 2, depth: 1, color: "#e6a57e", price: 950_000 },
  lamp: { id: "Lampu", en: "Lamp", icon: "◉", width: 1, depth: 1, color: "#ebc176", price: 140_000 },
  shelf: { id: "Rak", en: "Shelf", icon: "▥", width: 2, depth: 1, color: "#80bca6", price: 290_000 },
  rug: { id: "Karpet", en: "Rug", icon: "◇", width: 2, depth: 2, color: "#82b9c9", price: 210_000 },
  desk: { id: "Meja kerja", en: "Desk", icon: "▱", width: 2, depth: 1, color: "#ba906d", price: 550_000 },
  stool: { id: "Bangku", en: "Stool", icon: "●", width: 1, depth: 1, color: "#a7b4d6", price: 145_000 },
  cabinet: { id: "Lemari", en: "Cabinet", icon: "▮", width: 2, depth: 1, color: "#93a797", price: 620_000 },
};

export type FurnitureKind = keyof typeof furniture;

export type RoomItem = Tile & {
  id: string;
  kind: FurnitureKind;
  rotation: Rotation;
  scale: Scale;
  color: string;
};

export type GamePresence = Tile & {
  avatar: number;
  emote?: boolean;
  label?: string;
};

export type FurnitureEditPreview = Tile & { itemId: string; rotation: Rotation };
export type FurnitureEditExpectation = { itemId: string; version: number };
export type RemoteFurnitureEdit = { memberId: string; label: string; preview: FurnitureEditPreview };

export const swatches = ["#a9a4e2", "#e6a57e", "#62a274", "#82b9c9", "#ebc176", "#bd8157"];
export const avatarColors = ["#2159ad", "#ba6086", "#217557", "#dd9251"];

export const startingItems: RoomItem[] = [
  { id: "f-bed", kind: "bed", x: 0, y: 0, rotation: 0, scale: 1, color: furniture.bed.color },
  { id: "f-rug", kind: "rug", x: 3, y: 4, rotation: 0, scale: 2, color: furniture.rug.color },
  { id: "f-sofa", kind: "sofa", x: 4, y: 2, rotation: 0, scale: 1, color: furniture.sofa.color },
  { id: "f-table", kind: "table", x: 7, y: 0, rotation: 0, scale: 1, color: furniture.table.color },
  { id: "f-chair", kind: "chair", x: 7, y: 1, rotation: 0, scale: 1, color: furniture.chair.color },
  { id: "f-plant", kind: "plant", x: 0, y: 6, rotation: 0, scale: 1, color: furniture.plant.color },
  { id: "f-lamp", kind: "lamp", x: 6, y: 2, rotation: 0, scale: 1, color: furniture.lamp.color },
];

function furnishing(kind: FurnitureKind, x: number, y: number, rotation: Rotation = 0, scale: Scale = 1): RoomItem {
  return { id: `f-${kind}-${x}-${y}`, kind, x, y, rotation, scale, color: furniture[kind].color };
}

export const templates: Record<RoomTemplate, { id: string; en: string; items: RoomItem[] }> = {
  kos: { id: "Kos Mandiri", en: "Independent studio", items: startingItems },
  apartment: {
    id: "Apartemen Nusa", en: "Nusa apartment",
    items: [
      furnishing("bed", 0, 0, 0, 2), furnishing("sofa", 4, 1), furnishing("chair", 7, 3),
      furnishing("table", 4, 3), furnishing("cabinet", 8, 0), furnishing("shelf", 0, 4, 1),
      furnishing("rug", 3, 5, 0, 2), furnishing("lamp", 7, 6), furnishing("plant", 2, 6),
    ],
  },
  workspace: {
    id: "Studio Kreator", en: "Creator workspace",
    items: [
      furnishing("cabinet", 0, 0), furnishing("shelf", 0, 2, 1), furnishing("sofa", 2, 2),
      furnishing("rug", 3, 4, 0, 2), furnishing("desk", 6, 1), furnishing("stool", 7, 2),
      furnishing("lamp", 8, 1), furnishing("plant", 0, 6),
    ],
  },
};

export const cityBuildings = [
  { x: 1, y: 3, w: 4, d: 3, h: 64, c: "#7daebd", type: "station" },
  { x: 2, y: 0, w: 3, d: 2, h: 100, c: "#9cb0c9", type: "office" },
  { x: 9, y: 1, w: 2, d: 3, h: 116, c: "#a5bdd5", type: "office" },
  { x: 12, y: 0, w: 3, d: 3, h: 130, c: "#8baabf", type: "office" },
  { x: 15, y: 2, w: 2, d: 2, h: 35, c: "#e4ae85", type: "house" },
  { x: 9, y: 4, w: 2, d: 2, h: 48, c: "#e7b775", type: "shop" },
  { x: 12, y: 4, w: 2, d: 2, h: 44, c: "#e0a596", type: "shop" },
  { x: 15, y: 5, w: 2, d: 2, h: 48, c: "#8eafac", type: "shop" },
  { x: 0, y: 10, w: 2, d: 2, h: 42, c: "#dfa17e", type: "house" },
  { x: 3, y: 11, w: 2, d: 2, h: 36, c: "#e7b775", type: "house" },
  { x: 1, y: 14, w: 2, d: 2, h: 42, c: "#e0a596", type: "shop" },
  { x: 9, y: 10, w: 2, d: 2, h: 45, c: "#e4ad83", type: "house" },
  { x: 12, y: 10, w: 3, d: 3, h: 76, c: "#dda682", type: "apartment" },
  { x: 15, y: 10, w: 2, d: 2, h: 65, c: "#b1a4c7", type: "apartment" },
  { x: 14, y: 15, w: 2, d: 2, h: 46, c: "#dfb995", type: "house" },
];

export const trees: Tile[] = [
  { x: 0, y: 2 }, { x: 4, y: 2 }, { x: 1, y: 6 }, { x: 5, y: 5 },
  { x: 8, y: 2 }, { x: 15, y: 0 }, { x: 17, y: 4 }, { x: 17, y: 8 },
  { x: 2, y: 13 }, { x: 4, y: 15 }, { x: 5, y: 12 }, { x: 10, y: 15 },
  { x: 10, y: 16 }, { x: 12, y: 15 }, { x: 13, y: 16 }, { x: 17, y: 13 },
  { x: 17, y: 16 }, { x: 8, y: 13 }, { x: 8, y: 9 },
];

export const landmarks = [
  { id: "station", x: 5, y: 7, title: { id: "Stasiun Cakrawala", en: "Cakrawala Station" }, color: "#2e69a9", marker: "T" },
  { id: "housing", x: 13, y: 13, title: { id: "Hunian Nusa", en: "Nusa Residence" }, color: "#b2633b", marker: "⌂" },
  { id: "market", x: 12, y: 6, title: { id: "Ruko Cendana", en: "Cendana Market" }, color: "#a4683a", marker: "M" },
  { id: "park", x: 11, y: 14, title: { id: "Taman Sore", en: "Sore Park" }, color: "#357b62", marker: "✦" },
] as const;

export type Landmark = (typeof landmarks)[number];

export const scenarios = {
  kos: { id: "Kos Mandiri", en: "Independent boarding room", rent: 1_200_000, commute: 22 },
  apartment: { id: "Apartemen Nusa", en: "Nusa apartment", rent: 2_250_000, commute: 12 },
};

export const sameTile = (a: Tile, b: Tile) => a.x === b.x && a.y === b.y;
export const tileKey = (p: Tile) => `${p.x}:${p.y}`;

export function footprint(item: RoomItem) {
  const asset = furniture[item.kind];
  const multiplier = item.scale === 2 ? 1.5 : 1;
  const width = Math.ceil(asset.width * multiplier);
  const depth = Math.ceil(asset.depth * multiplier);
  return item.rotation % 2 ? { width: depth, depth: width } : { width, depth };
}

export function containsTile(item: RoomItem, tile: Tile) {
  const { width, depth } = footprint(item);
  return tile.x >= item.x && tile.y >= item.y && tile.x < item.x + width && tile.y < item.y + depth;
}

export function validPlacement(item: RoomItem, items: RoomItem[]) {
  const { width, depth } = footprint(item);
  if (!Number.isInteger(item.x) || !Number.isInteger(item.y) || item.x < 0 || item.y < 0
    || item.x + width > roomWidth || item.y + depth > roomDepth) return false;
  if (containsTile(item, roomEntrance)) return false;
  return !items.some((other) => {
    if (other.id === item.id || (other.kind === "rug") !== (item.kind === "rug")) return false;
    const size = footprint(other);
    return item.x < other.x + size.width && item.x + width > other.x
      && item.y < other.y + size.depth && item.y + depth > other.y;
  });
}

export function normalizeRoomItems(value: unknown): RoomItem[] | undefined {
  if (!Array.isArray(value) || value.length > 90) return undefined;
  const items: RoomItem[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || typeof item.id !== "string" || !item.id || item.id.length > 100
      || typeof item.kind !== "string" || !Object.hasOwn(furniture, item.kind)
      || !Number.isInteger(item.x) || !Number.isInteger(item.y)
      || ![0, 1, 2, 3].includes(item.rotation) || ![1, 2].includes(item.scale)
      || typeof item.color !== "string" || !/^#[0-9a-f]{6}$/i.test(item.color)
      || items.some(({ id }) => item.id === id) || !validPlacement(item, items)) return undefined;
    items.push({
      id: item.id, kind: item.kind, x: item.x, y: item.y,
      rotation: item.rotation, scale: item.scale, color: item.color,
    });
  }
  return items;
}

export function cityBlocked(tile: Tile) {
  return cityBuildings.some((b) => tile.x >= b.x && tile.x < b.x + b.w && tile.y >= b.y && tile.y < b.y + b.d)
    || trees.some((tree) => sameTile(tree, tile));
}

const directions: Tile[] = [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }];

export function findPath(start: Tile, end: Tile, size: Tile, blocked: (p: Tile) => boolean): Tile[] {
  if (end.x < 0 || end.y < 0 || end.x >= size.x || end.y >= size.y || blocked(end) || sameTile(start, end)) return [];
  const previous = new Map<string, Tile | null>([[tileKey(start), null]]);
  const queue = [start];
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i];
    if (sameTile(at, end)) {
      const result = [];
      for (let tile: Tile | null = at; tile && !sameTile(tile, start); tile = previous.get(tileKey(tile)) ?? null) result.push(tile);
      return result.reverse();
    }
    for (const d of directions) {
      const next = { x: at.x + d.x, y: at.y + d.y };
      if (next.x < 0 || next.y < 0 || next.x >= size.x || next.y >= size.y || previous.has(tileKey(next)) || blocked(next)) continue;
      previous.set(tileKey(next), at);
      queue.push(next);
    }
  }
  return [];
}
