import {
  avatarColors, cityBuildings, cityDepth, cityWidth, footprint, landmarks, roomDepth, roomEntrance, roomWidth, trees,
  type GamePresence, type RoomItem, type RoomTemplate, type Tile,
} from "./world";

export const sceneWidth = 1100;
export const sceneHeight = 670;
export type ViewMode = "city" | "room";
export type Gesture = "wave" | "celebrate" | "think";
type Point = { x: number; y: number };
type Ink = CanvasRenderingContext2D;
type Frame = {
  mode: ViewMode;
  zoom: number;
  shift: Point;
  player: GamePresence;
  direction: Tile;
  moving: boolean;
  cadence: number;
  gesture: Gesture;
  gestureMotion: number;
  route: Tile[];
  items: RoomItem[];
  selected?: string;
  ghost?: { item: RoomItem; valid: boolean };
  remote: GamePresence[];
  progress: number;
  template: RoomTemplate;
};

const cityView = { x: 550, y: 135, step: 27 };
const roomView = { x: 535, y: 206, step: 46 };
const view = (mode: ViewMode) => mode === "city" ? cityView : roomView;

function project(mode: ViewMode, x: number, y: number, z = 0): Point {
  const { x: originX, y: originY, step } = view(mode);
  return { x: originX + (x - y) * step, y: originY + (x + y) * step / 2 - z };
}

function scenePoint(p: Point, zoom: number, shift: Point) {
  return {
    x: (p.x - sceneWidth / 2 - shift.x) / zoom + sceneWidth / 2,
    y: (p.y - sceneHeight / 2 - shift.y) / zoom + sceneHeight / 2,
  };
}

export function unproject(mode: ViewMode, p: Point, zoom: number, shift: Point): Tile {
  const { x, y, step } = view(mode);
  const at = scenePoint(p, zoom, shift);
  const u = (at.x - x) / step;
  const v = 2 * (at.y - y) / step;
  return { x: Math.floor((v + u) / 2), y: Math.floor((v - u) / 2) };
}

export function getLandmarkAt(p: Point, zoom: number, shift: Point) {
  const at = scenePoint(p, zoom, shift);
  return landmarks.find((place) => {
    const marker = project("city", place.x + .5, place.y + .5, 52);
    return Math.hypot(at.x - marker.x, at.y - marker.y) <= 22;
  });
}

export function getItemAt(p: Point, zoom: number, shift: Point, items: RoomItem[]) {
  const at = scenePoint(p, zoom, shift);
  const tile = unproject("room", p, zoom, shift);
  return items
    .filter((item) => {
      const { width, depth } = footprint(item);
      if (item.kind === "rug") return tile.x >= item.x && tile.y >= item.y && tile.x < item.x + width && tile.y < item.y + depth;
      const middle = project("room", item.x + width / 2, item.y + depth / 2, 24);
      return Math.abs(middle.x - at.x) < (width + depth) * 18
        && at.y > middle.y - 30 && at.y < middle.y + (width + depth) * 10 + 11;
    })
    .sort((a, b) => {
      if (a.kind === "rug") return 1;
      if (b.kind === "rug") return -1;
      const aSize = footprint(a), bSize = footprint(b);
      return (b.x + b.y + bSize.width + bSize.depth) - (a.x + a.y + aSize.width + aSize.depth);
    })[0];
}

function polygon(ctx: Ink, points: Point[], fill: string, outline?: string, width = 1) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (const p of points.slice(1)) ctx.lineTo(p.x, p.y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (outline) {
    ctx.lineWidth = width;
    ctx.strokeStyle = outline;
    ctx.stroke();
  }
}

function ellipse(ctx: Ink, x: number, y: number, width: number, height: number, color: string) {
  ctx.beginPath();
  ctx.ellipse(x, y, width, height, 0, 0, 2 * Math.PI);
  ctx.fillStyle = color;
  ctx.fill();
}

function segment(ctx: Ink, a: Point, b: Point, ink: string, width = 1) {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.strokeStyle = ink;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.stroke();
}

function label(ctx: Ink, value: string, x: number, y: number, color: string, size: number) {
  ctx.fillStyle = color;
  ctx.font = `750 ${size}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(value, x, y);
}

function tone(hex: string, amount: number) {
  const n = Number.parseInt(hex.slice(1), 16);
  const shift = (value: number) => Math.max(0, Math.min(255, value + amount)).toString(16).padStart(2, "0");
  return `#${shift(n >> 16)}${shift((n >> 8) & 255)}${shift(n & 255)}`;
}

function top(ctx: Ink, mode: ViewMode, x: number, y: number, w: number, d: number, z: number, color: string, line?: string) {
  polygon(ctx, [project(mode, x, y, z), project(mode, x + w, y, z),
    project(mode, x + w, y + d, z), project(mode, x, y + d, z)], color, line);
}

function box(ctx: Ink, mode: ViewMode, x: number, y: number, w: number, d: number, h: number, color: string, z = 0) {
  const a = project(mode, x, y, z + h), b = project(mode, x + w, y, z + h);
  const c = project(mode, x + w, y + d, z + h), e = project(mode, x, y + d, z + h);
  const B = project(mode, x + w, y, z), C = project(mode, x + w, y + d, z), E = project(mode, x, y + d, z);
  polygon(ctx, [b, c, C, B], tone(color, -24), "rgba(44,58,66,.08)");
  polygon(ctx, [e, c, C, E], tone(color, -9), "rgba(44,58,66,.08)");
  polygon(ctx, [a, b, c, e], tone(color, 11), "rgba(44,58,66,.06)");
}

function cityLand(ctx: Ink) {
  box(ctx, "city", 0, 0, cityWidth, cityDepth, 18, "#8aa89a", -18);
  for (let x = 0; x < cityWidth; x++) {
    for (let y = 0; y < cityDepth; y++) {
      const road = x === 6 || x === 7 || y === 7 || y === 8;
      const sidewalk = x === 5 || x === 8 || y === 6 || y === 9;
      const park = x > 8 && y > 12 && (x < 14 || y < 15);
      const rail = y < 3 && x < 2;
      const colors = park ? ["#a8c293", "#aac597", "#a3be91"] : ["#d9d2bd", "#ded7c1", "#d4cdba"];
      const ground = rail ? "#a5a8a0" : road ? "#7c909b" : sidewalk ? "#e7dcc7" : colors[(x + 7 * y) % 3];
      top(ctx, "city", x, y, 1.01, 1.01, 0, ground, road ? undefined : "rgba(89,92,78,.07)");
      if ((x < 6 || x > 7) && y === 8 && x % 2 === 0) {
        segment(ctx, project("city", x + .22, 8, 1), project("city", x + .74, 8, 1), "#e5c891", 1.5);
      }
      if (x === 7 && (y < 7 || y > 8) && y % 2 === 0) {
        segment(ctx, project("city", 7, y + .22, 1), project("city", 7, y + .74, 1), "#e5c891", 1.5);
      }
      if (rail) {
        for (const offset of [.18, .78]) {
          segment(ctx, project("city", x + offset, y, 1), project("city", x + offset, y + 1, 1), "#627481", 2);
        }
      }
    }
  }
  for (let i = 0; i < 6; i++) {
    top(ctx, "city", 5.8 + i * .35, 6.7, .19, .42, 1, "#f8ede0");
    top(ctx, "city", 8.08, 7 + i * .35, .42, .19, 1, "#f8ede0");
  }
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 2; j++) {
      const p = project("city", 9.5 + i * .35, 13.2 + j * .4);
      ellipse(ctx, p.x, p.y, 2.3, 1.45, i % 2 ? "#d8bc83" : "#f6ddad");
    }
  }
  box(ctx, "city", 11.4, 15.35, 1.35, .5, 6, "#bb8a63");
  box(ctx, "city", 11.4, 15.66, 1.35, .16, 12, "#ac7b54");
}

function building(ctx: Ink, b: (typeof cityBuildings)[number]) {
  const { x, y, w, d, h, c, type } = b;
  ctx.save();
  ctx.globalAlpha = .12;
  top(ctx, "city", x + .3, y + .32, w + .38, d + .29, 1, "#344b59");
  ctx.restore();
  box(ctx, "city", x, y, w, d, h, c);
  const rows = Math.max(1, Math.floor((h - 15) / 19));
  const fronts = type === "station" ? 4 : Math.floor(w * 1.7);
  for (let r = 0; r < rows; r++) {
    const z = 16 + r * 17;
    for (let n = 0; n < fronts; n++) {
      const a = x + (n + .24) * w / fronts, end = a + w / fronts * .53;
      polygon(ctx, [project("city", a, y + d + .012, z), project("city", end, y + d + .012, z),
        project("city", end, y + d + .012, z + 10), project("city", a, y + d + .012, z + 10)], "#3b6173", "#c7ddd6");
    }
    const sides = Math.floor(d * 1.55);
    for (let n = 0; n < sides; n++) {
      const a = y + (n + .24) * d / sides, end = a + d / sides * .53;
      polygon(ctx, [project("city", x + w + .012, a, z), project("city", x + w + .012, end, z),
        project("city", x + w + .012, end, z + 10), project("city", x + w + .012, a, z + 10)], "#3b6173", "#c7ddd6");
    }
  }
  if (type === "office" || type === "apartment") {
    box(ctx, "city", x + .22, y + .23, w - .44, d - .46, 8, c, h);
    box(ctx, "city", x + .45, y + .49, .8, .78, 10, "#8d9da2", h + 8);
    for (let i = 0; i < 3; i++) {
      top(ctx, "city", x + 1.3 + .16 * i, y + .53, .1, .73, h + 8.5, "#6d8d9e");
    }
  } else {
    const roof = type === "shop" ? tone(c, -23) : type === "station" ? "#337b9c" : "#bb795a";
    polygon(ctx, [project("city", x - .16, y + d + .16, h), project("city", x + w + .16, y + d + .16, h),
      project("city", x + w + .16, y + d / 2, h + 25), project("city", x - .16, y + d / 2, h + 25)], roof);
    polygon(ctx, [project("city", x - .16, y + d / 2, h + 25), project("city", x + w + .16, y + d / 2, h + 25),
      project("city", x + w + .16, y - .16, h), project("city", x - .16, y - .16, h)], tone(type === "station" ? "#4c95b1" : "#c58764", 13));
    polygon(ctx, [project("city", x + w + .16, y - .16, h), project("city", x + w + .16, y + d / 2, h + 25),
      project("city", x + w + .16, y + d + .16, h)], tone(type === "station" ? "#4c95b1" : "#ba7b5f", -25));
  }
  const door = x + w / 2;
  polygon(ctx, [project("city", door - .2, y + d + .02), project("city", door + .2, y + d + .02),
    project("city", door + .2, y + d + .02, 28), project("city", door - .2, y + d + .02, 28)], "#2f4959");
  if (type === "shop" || type === "station") {
    for (let i = 0; i < 10; i++) {
      const start = x + i * w / 10;
      const awning = type === "station" ? "#218280" : i % 2 ? "#f7ecd7" : "#b85e48";
      polygon(ctx, [project("city", start, y + d, 29), project("city", start + w / 10, y + d, 29),
        project("city", start + w / 10, y + d + .36, 24), project("city", start, y + d + .36, 24)], awning);
    }
  }
}

function tree(ctx: Ink, tile: Tile) {
  const p = project("city", tile.x + .5, tile.y + .5);
  const v = (tile.x + tile.y * 5) % 4;
  ellipse(ctx, p.x + 14, p.y, 20, 8, "rgba(35,88,62,.12)");
  segment(ctx, { x: p.x, y: p.y + 2 }, { x: p.x - 1, y: p.y - 30 }, "#8a7056", 5);
  ellipse(ctx, p.x, p.y - 33, 17 + v, 22, "#649471");
  ellipse(ctx, p.x - 8, p.y - 38, 13 + v, 17, "#83ae82");
  ellipse(ctx, p.x - 4, p.y - 45, 11 + v, 13, "#95b98d");
  if (v === 1) {
    ellipse(ctx, p.x - 9, p.y - 39, 2.5, 2.5, "#e9b183");
    ellipse(ctx, p.x + 2, p.y - 46, 2.5, 2.5, "#e9b183");
  }
}

function pin(ctx: Ink, place: (typeof landmarks)[number]) {
  const p = project("city", place.x + .5, place.y + .5);
  ellipse(ctx, p.x, p.y, 16, 9, "rgba(255,255,255,.72)");
  const py = p.y - 52;
  polygon(ctx, [{ x: p.x - 6, y: py + 11 }, { x: p.x + 6, y: py + 11 }, { x: p.x, y: py + 20 }], "#fff");
  ellipse(ctx, p.x, py, 16, 16, "#fff");
  ellipse(ctx, p.x, py, 12.5, 12.5, place.color);
  label(ctx, place.marker, p.x, py, "#fff", 13);
}

const finishes = {
  kos: { grain: ["#e4c8a3", "#eccfa8", "#e7cba4", "#dfc09b"], left: "#aebfd0", right: "#dcdfd7" },
  apartment: { grain: ["#d7bc9e", "#e4c5a5", "#dec1a2", "#d5b596"], left: "#b1b6c7", right: "#e9d9c8" },
  workspace: { grain: ["#b9bfc4", "#c3c9cc", "#c0c7c9", "#b5bec3"], left: "#a3babc", right: "#e5e5d7" },
};

function roomLand(ctx: Ink, template: RoomTemplate) {
  const { grain, left, right } = finishes[template];
  box(ctx, "room", 0, 0, roomWidth, roomDepth, 18, "#b4aa9c", -18);
  for (let x = 0; x < roomWidth; x++) {
    for (let y = 0; y < roomDepth; y++) {
      top(ctx, "room", x, y, 1.005, 1.005, 0, grain[(x + y * 5) % 4], "rgba(117,99,79,.25)");
      if (template !== "workspace") {
        segment(ctx, project("room", x + .06, y + .33), project("room", x + .91, y + .33), "#d7b48c77");
        segment(ctx, project("room", x + .28, y + .7), project("room", x + .82, y + .7), "#f6dfb599");
      }
    }
  }
  box(ctx, "room", -.14, -.16, .14, roomDepth + .16, 118, left);
  box(ctx, "room", 0, -.16, roomWidth, .16, 118, right);
  box(ctx, "room", -.09, 0, .09, roomDepth, 10, "#e6e0d3");
  box(ctx, "room", 0, -.09, roomWidth, .09, 10, "#e6e0d3");
  const windowColor = "#a5d1d8";
  const windowFrame = "#fff4e5";
  polygon(ctx, [project("room", 5.8, 0, 32), project("room", 8.6, 0, 32),
    project("room", 8.6, 0, 91), project("room", 5.8, 0, 91)], windowColor, windowFrame, 5);
  segment(ctx, project("room", 7.2, .01, 33), project("room", 7.2, .01, 90), windowFrame, 4);
  segment(ctx, project("room", 5.81, .01, 62), project("room", 8.59, .01, 62), windowFrame, 4);
  polygon(ctx, [project("room", 0, 3.15, 48), project("room", 0, 4.45, 48),
    project("room", 0, 4.45, 90), project("room", 0, 3.15, 90)], "#f1d79d", "#e9f1ee", 5);
  const art = project("room", .017, 3.8, 70);
  ellipse(ctx, art.x, art.y, 10, 12, "#e3a66f");
  top(ctx, "room", roomEntrance.x, roomEntrance.y, 1, 1, 1, "#b29e90", "#ddcabb");
}

function roomProgress(ctx: Ink, progress: number) {
  for (let i = 0; i < 4; i++) {
    const light = project("room", 6.1 + i * .72, .02, 105);
    const earned = progress >= (i + 1) * 25;
    ellipse(ctx, light.x, light.y, earned ? 7 : 5, earned ? 7 : 5, earned ? "#edb963" : "#b4bfba");
    if (earned) ellipse(ctx, light.x, light.y, 3.3, 3.3, "#ffefb7");
  }
  segment(ctx, project("room", .01, 1, 96), project("room", .01, 2.7, 96), "#849ba9", 6);
  if (progress > 0) {
    segment(ctx, project("room", .03, 1, 96), project("room", .03, 1 + 1.7 * progress / 100, 96), "#eec782", 6);
  }
}

const grounds = new Map<RoomTemplate | "city", HTMLCanvasElement>();

function drawGround(ctx: Ink, mode: ViewMode, template: RoomTemplate) {
  const key = mode === "city" ? "city" : template;
  let layer = grounds.get(key);
  if (!layer) {
    layer = document.createElement("canvas");
    layer.width = sceneWidth;
    layer.height = sceneHeight;
    const ground = layer.getContext("2d");
    if (!ground) return;
    if (mode === "city") cityLand(ground);
    else roomLand(ground, template);
    grounds.set(key, layer);
  }
  ctx.drawImage(layer, 0, 0);
}

function piece(ctx: Ink, item: RoomItem) {
  const { x, y, color, rotation } = item;
  const { width, depth } = footprint(item);
  const w = width - .19, d = depth - .19;
  const block = (ox: number, oy: number, wi: number, de: number, h: number, c: string, z = 0) =>
    box(ctx, "room", x + .1 + ox, y + .1 + oy, wi, de, h, c, z);
  const isY = rotation % 2 === 0;
  if (item.kind === "rug") {
    top(ctx, "room", x + .08, y + .08, width - .16, depth - .16, 2, color);
    top(ctx, "room", x + .19, y + .18, width - .38, depth - .38, 3, tone(color, 8), tone(color, 35));
    top(ctx, "room", x + width * .43, y + depth * .43, width * .14, depth * .14, 3, tone(color, 27));
    return;
  }
  top(ctx, "room", x + .12, y + .15, w, d, 1, "rgba(68,57,49,.15)");
  if (item.kind === "plant") {
    const p = project("room", x + width / 2, y + depth / 2);
    block(w * .25, d * .25, w * .5, d * .5, 23, "#c38c70");
    segment(ctx, { x: p.x, y: p.y - 20 }, { x: p.x - 1, y: p.y - 55 }, "#477a5d", 4);
    ellipse(ctx, p.x - 12, p.y - 44, 14, 8, tone(color, -12));
    ellipse(ctx, p.x + 12, p.y - 55, 17, 9, color);
    ellipse(ctx, p.x - 3, p.y - 66, 13, 9, tone(color, 17));
    return;
  }
  if (item.kind === "lamp") {
    const p = project("room", x + width / 2, y + depth / 2);
    ellipse(ctx, p.x, p.y, 13, 6, "#947b61");
    segment(ctx, { x: p.x, y: p.y }, { x: p.x, y: p.y - 62 }, "#997857", 4);
    polygon(ctx, [{ x: p.x - 10, y: p.y - 65 }, { x: p.x + 10, y: p.y - 65 },
      { x: p.x + 17, y: p.y - 44 }, { x: p.x - 17, y: p.y - 44 }], color);
    ellipse(ctx, p.x, p.y - 45, 17, 4, tone(color, 16));
    return;
  }
  if (item.kind === "table" || item.kind === "desk") {
    for (const ox of [.05, w - .17]) for (const oy of [.05, d - .17]) block(ox, oy, .12, .12, 29, "#97704f");
    block(0, 0, w, d, 8, color, 29);
    if (item.kind === "desk") {
      block(w * .24, d * .28, w * .31, d * .33, 4, "#ced3d7", 37);
      block(w * .24, d * .29, isY ? w * .31 : .08, isY ? .08 : d * .33, 17, "#576675", 40);
      block(w * .72, d * .38, .15, .16, 6, "#e9b67d", 37);
    } else block(w * .58, d * .32, .22, .3, 4, "#f3ddd1", 37);
    return;
  }
  if (item.kind === "cabinet") {
    block(0, 0, w, d, 54, color);
    block(.06, .06, w - .12, d - .12, 4, tone(color, 15), 54);
    const handle = project("room", x + w * .52, y + d + .11, 28);
    segment(ctx, { x: handle.x, y: handle.y - 5 }, { x: handle.x, y: handle.y + 5 }, "#e9dccc", 3);
    return;
  }
  if (item.kind === "stool") {
    for (const ox of [w * .27, w * .67]) for (const oy of [d * .27, d * .67]) block(ox, oy, .12, .12, 19, "#9e805e");
    const p = project("room", x + width / 2, y + depth / 2, 20);
    ellipse(ctx, p.x, p.y + 2, w * 27, d * 15, tone(color, -14));
    ellipse(ctx, p.x, p.y - 3, w * 27, d * 15, color);
    return;
  }
  if (item.kind === "shelf") {
    block(0, 0, w, d, 48, color);
    block(.11, .11, w - .22, d - .22, 5, tone(color, 16), 48);
    for (let n = 0; n < 4; n++) block(w * .18 + (isY ? n * w * .16 : 0), d * .18 + (isY ? 0 : n * d * .16), .16, .22, 12 + n % 2 * 4, ["#c98d7c", "#e4b873", "#9a9cca", "#b4c7a5"][n], 53);
    return;
  }
  const isBed = item.kind === "bed";
  const isSofa = item.kind === "sofa";
  const seatHeight = isBed ? 24 : 26;
  block(0, 0, w, d, seatHeight, isBed ? "#b69573" : color);
  block(.08, .08, w - .16, d - .16, isBed ? 12 : 7, isBed ? "#faf1e8" : tone(color, 19), seatHeight);
  const rear = .2;
  const backX = rotation === 1 ? w - rear : 0;
  const backY = rotation === 2 ? d - rear : 0;
  block(backX, backY, isY ? w : rear, isY ? rear : d, isBed ? 23 : 28, color, seatHeight);
  if (isBed) {
    block(rotation === 1 ? 0 : isY ? .1 : w * .39, rotation === 2 ? 0 : isY ? d * .39 : .1,
      isY ? w - .2 : w * .6, isY ? d * .6 : d - .2, 4, color, 36);
  }
  if (isSofa) {
    if (isY) {
      block(0, .08, .17, d - .16, 14, color, seatHeight);
      block(w - .17, .08, .17, d - .16, 14, color, seatHeight);
    } else {
      block(.08, 0, w - .16, .17, 14, color, seatHeight);
      block(.08, d - .17, w - .16, .17, 14, color, seatHeight);
    }
  }
}

function avatar(ctx: Ink, mode: ViewMode, person: GamePresence, tick: number, direction: Tile,
  ghost = false, gesture: Gesture = "wave", gestureMotion = 0) {
  const p = project(mode, person.x + .5, person.y + .5);
  const outfit = avatarColors[person.avatar] ?? avatarColors[0];
  const skin = ["#bc815e", "#b67b60", "#926247", "#d7a581"][person.avatar] ?? "#bc815e";
  const dx = direction.x - direction.y;
  const back = direction.x + direction.y < 0;
  const sway = Math.sin(tick) * 5;
  const hand = Math.sin(gestureMotion) * 5;
  ctx.save();
  ctx.translate(p.x, p.y);
  const multiplier = mode === "room" ? 1.31 : 1;
  ctx.scale(multiplier, multiplier);
  ellipse(ctx, 2, 1, 13, 6, "rgba(32,54,60,.21)");
  if (ghost) ellipse(ctx, 0, 1, 18, 8, "rgba(33,113,144,.28)");
  segment(ctx, { x: -5, y: -12 }, { x: -5 - sway, y: -1 }, "#39495d", 5);
  segment(ctx, { x: 5, y: -12 }, { x: 5 + sway, y: -1 }, "#39495d", 5);
  const leftHand = person.emote && gesture !== "think" ? { x: -17 + hand, y: -39 } : { x: -12 + sway, y: -13 };
  const rightHand = person.emote && gesture === "celebrate" ? { x: 16 - hand, y: -40 }
    : person.emote && gesture === "think" ? { x: 6, y: -36 } : { x: 12 - sway, y: -13 };
  segment(ctx, { x: -9, y: -25 }, leftHand, skin, 4);
  segment(ctx, { x: 9, y: -25 }, rightHand, skin, 4);
  ctx.fillStyle = outfit;
  ctx.beginPath();
  ctx.roundRect(-10, -31, 20, 21, 6);
  ctx.fill();
  if (person.avatar === 1 || person.avatar === 3) ellipse(ctx, 0, -41, 12, 15, "#473c42");
  ellipse(ctx, 0, -44, 10.5, 11.5, back ? "#434046" : skin);
  ellipse(ctx, -.5, -51, 10, 5.5, "#434046");
  if (!back) {
    ellipse(ctx, -3 + dx * 2, -43, .95, 1.25, "#313a41");
    ellipse(ctx, 3 + dx * 2, -43, .95, 1.25, "#313a41");
  }
  if (person.emote) {
    ellipse(ctx, 14, -66, 12, 11, "#fff5d4");
    label(ctx, gesture === "think" ? "…" : gesture === "celebrate" ? "✺" : "✦", 14, -66, "#9b5a18", 13);
  }
  if (person.label) {
    const text = person.label.slice(0, 20);
    const py = person.emote ? -87 : -72;
    ctx.font = "750 12px system-ui, sans-serif";
    const width = ctx.measureText(text).width + 16;
    ctx.fillStyle = ghost ? "#255c71" : "#173553";
    ctx.beginPath();
    ctx.roundRect(-width / 2, py - 9, width, 18, 9);
    ctx.fill();
    label(ctx, text, 0, py, "#fff", 12);
  }
  ctx.restore();
}

export function drawScene(ctx: Ink, frame: Frame) {
  const { mode, zoom, shift, player, items, selected, ghost, route, remote } = frame;
  ctx.clearRect(0, 0, sceneWidth, sceneHeight);
  ctx.save();
  ctx.translate(sceneWidth / 2 + shift.x, sceneHeight / 2 + shift.y);
  ctx.scale(zoom, zoom);
  ctx.translate(-sceneWidth / 2, -sceneHeight / 2);
  const depth: { z: number; draw: () => void }[] = [];
  drawGround(ctx, mode, frame.template);
  if (mode === "city") {
    for (const b of cityBuildings) depth.push({ z: b.x + b.y + b.w + b.d - .05, draw: () => building(ctx, b) });
    for (const t of trees) depth.push({ z: t.x + t.y + 1, draw: () => tree(ctx, t) });
  } else {
    roomProgress(ctx, frame.progress);
    for (const item of items) {
      const { width, depth: d } = footprint(item);
      if (item.id === selected) top(ctx, "room", item.x, item.y, width, d, 2, "#76a7d26b", "#2d6aa2");
      if (item.kind === "rug") piece(ctx, item);
      else depth.push({ z: item.x + item.y + width + d - .08, draw: () => piece(ctx, item) });
    }
  }
  for (const point of route.slice(0, 25)) {
    const p = project(mode, point.x + .5, point.y + .5, 2);
    ellipse(ctx, p.x, p.y, 4.5, 3.1, "#fffdf2a9");
  }
  depth.push({ z: player.x + player.y + 1, draw: () => avatar(ctx, mode, player, frame.moving ? frame.cadence : 0,
    frame.direction, false, frame.gesture, frame.gestureMotion) });
  for (const r of remote) depth.push({ z: r.x + r.y + 1, draw: () => avatar(ctx, mode, r, 0, { x: 1, y: 0 }, true) });
  depth.sort((a, b) => a.z - b.z).forEach(({ draw }) => draw());
  if (mode === "city") for (const place of landmarks) pin(ctx, place);
  if (ghost) {
    const { x, y } = ghost.item;
    const size = footprint(ghost.item);
    top(ctx, mode, x, y, size.width, size.depth, 2, ghost.valid ? "#207e6e56" : "#a63d3b63", ghost.valid ? "#276d61" : "#a63d3b");
    ctx.save();
    ctx.globalAlpha = .55;
    piece(ctx, ghost.item);
    ctx.restore();
  }
  ctx.restore();
}
