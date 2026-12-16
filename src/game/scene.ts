import {
  avatarColors, cityBuildings, cityDepth, cityWidth, footprint, furniture, landmarks, roomDepth, roomEntrance, roomWidth, trees,
  type FurnitureKind, type GamePresence, type RoomItem, type RoomTemplate, type Tile,
} from "./world";

export const sceneWidth = 1100;
export const sceneHeight = 670;
export type ViewMode = "city" | "room";
export type Gesture = "wave" | "celebrate" | "think";
type Point = { x: number; y: number };
type Ink = CanvasRenderingContext2D;
export type SceneRoomPreview = { item: RoomItem; valid: boolean; offset?: Point; sourceId?: string };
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
  ghost?: SceneRoomPreview;
  remoteGhosts?: SceneRoomPreview[];
  remote: GamePresence[];
  progress: number;
  template: RoomTemplate;
  windowView?: HTMLImageElement;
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
  const at = scenePoint(p, zoom, shift);
  const tile = fractionalTileAt(mode, at);
  return { x: Math.floor(tile.x), y: Math.floor(tile.y) };
}

function fractionalTileAt(mode: ViewMode, at: Point): Tile {
  const { x, y, step } = view(mode);
  const u = (at.x - x) / step;
  const v = 2 * (at.y - y) / step;
  return { x: (v + u) / 2, y: (v - u) / 2 };
}

export function roomAnchorAt(point: Point): Tile {
  return fractionalTileAt("room", point);
}

export function roomTilePoint(tile: Tile): Point {
  return project("room", tile.x, tile.y);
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
  const painted = Array.from(items).sort((a, b) => pieceDepth(a) - pieceDepth(b));
  for (let index = painted.length - 1; index >= 0; index--) {
    const item = painted[index];
    const sprite = pieceSprite(item);
    const origin = roomTilePoint(item);
    const x = Math.floor(at.x - origin.x - sprite.left);
    const y = Math.floor(at.y - origin.y - sprite.top);
    if (x < -3 || y < -3 || x > sprite.canvas.width + 3 || y > sprite.canvas.height + 3) continue;
    if (hitsSprite(sprite, x, y)) return item;
  }
}

type Fill = string | CanvasGradient;

function polygonPath(ctx: Ink, points: Point[]) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let index = 1; index < points.length; index++) ctx.lineTo(points[index].x, points[index].y);
  ctx.closePath();
}

function polygon(ctx: Ink, points: Point[], fill: Fill, outline?: string, width = 1) {
  polygonPath(ctx, points);
  ctx.fillStyle = fill;
  ctx.fill();
  if (outline) {
    ctx.lineWidth = width;
    ctx.strokeStyle = outline;
    ctx.stroke();
  }
}

function paddedFace(ctx: Ink, points: Point[], fill: Fill, rounding: number) {
  const toward = (a: Point, b: Point) => ({ x: a.x + (b.x - a.x) * rounding, y: a.y + (b.y - a.y) * rounding });
  const start = toward(points[0], points[1]);
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  for (let index = 1; index <= points.length; index++) {
    const corner = points[index % points.length];
    const entry = toward(corner, points[index - 1]);
    const exit = toward(corner, points[(index + 1) % points.length]);
    ctx.lineTo(entry.x, entry.y);
    ctx.quadraticCurveTo(corner.x, corner.y, exit.x, exit.y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function ellipse(ctx: Ink, x: number, y: number, width: number, height: number, color: Fill) {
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
  const shift = (value: number) => Math.round(Math.max(0, Math.min(255, value + amount))).toString(16).padStart(2, "0");
  return `#${shift(n >> 16)}${shift((n >> 8) & 255)}${shift(n & 255)}`;
}

function top(ctx: Ink, mode: ViewMode, x: number, y: number, w: number, d: number, z: number, color: Fill, line?: string) {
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

const city = (x: number, y: number, z = 0) => project("city", x, y, z);

function streetPaint(ctx: Ink) {
  for (const edge of [6.07, 7.93]) {
    for (const [start, end] of [[0, 6.75], [9.24, cityDepth]]) {
      segment(ctx, city(edge, start, 1), city(edge, end, 1), "#e4d7bca8", .85);
    }
  }
  for (const edge of [7.07, 8.93]) {
    for (const [start, end] of [[0, 5.76], [8.24, cityWidth]]) {
      segment(ctx, city(start, edge, 1), city(end, edge, 1), "#e4d7bca8", .85);
    }
  }
  for (let stripe = 0; stripe < 7; stripe++) {
    const offset = stripe * .26;
    top(ctx, "city", 6.10 + offset, 6.60, .145, .48, 1, "#fbefd8");
    top(ctx, "city", 8.0, 7.11 + offset, .48, .145, 1, "#fbefd8");
    top(ctx, "city", 5.54, 7.11 + offset, .36, .145, 1, "#f5e7ce");
  }
  for (let curb = 0; curb < 16; curb++) {
    const x = 9.12 + curb * .39;
    top(ctx, "city", x, 8.94, .393, .10, 1, curb % 2 ? "#4d4d48" : "#f2e6cf");
  }
}

function streetPlanting(ctx: Ink) {
  for (const [x, y, length] of [[8.95, 9.45, 2.65], [11.52, 9.45, 2.1], [14.0, 9.45, 1.48], [9.08, 15.98, 2.4]]) {
    box(ctx, "city", x, y, length, .26, 3.6, "#b2a382");
    top(ctx, "city", x + .03, y + .024, length - .06, .212, 4.1, "#68573e");
    for (let n = 0; n < Math.floor(length * 10); n++) {
      const p = city(x + .09 + n * .096, y + .132 + (n % 3 - 1) * .045, 6.6 + n % 4);
      ellipse(ctx, p.x, p.y, 3.5, 2.2 + n % 2, n % 3 === 1 ? "#789044" : "#52723f");
      if (n % 4 === 0) ellipse(ctx, p.x - 1, p.y - 2, 1.55, 1.15, n % 5 ? "#ecba55" : "#de8b83");
    }
  }
}

function cityLand(ctx: Ink) {
  const outer = [city(0, 0), city(cityWidth, 0), city(cityWidth, cityDepth), city(0, cityDepth)];
  const shadow = ctx.createRadialGradient(560, 472, 35, 560, 472, 424);
  shadow.addColorStop(0, "#59452c5c");
  shadow.addColorStop(1, "#59452c00");
  ellipse(ctx, 560, 470, 513, 164, shadow);
  box(ctx, "city", 0, 0, cityWidth, cityDepth, 14, "#a49677", -16);
  for (let x = 0; x < cityWidth; x++) {
    for (let y = 0; y < cityDepth; y++) {
      const road = x === 6 || x === 7 || y === 7 || y === 8;
      const sidewalk = x === 5 || x === 8 || y === 6 || y === 9;
      const park = x > 8 && y > 12 && (x < 14 || y < 15);
      const rail = y < 3 && x < 2;
      const palette = rail ? ["#9e9787", "#a49c8a", "#aaa095"]
        : road ? ["#777573", "#797872", "#787571"]
          : sidewalk ? ["#d4b8a0", "#d8c1aa", "#e0c8ad"]
            : park ? ["#9da357", "#a8ad65", "#a3aa5e"]
              : ["#cabb94", "#d2c4a1", "#cec09c"];
      const ground = palette[(x * 7 + 17 * y) % palette.length];
      top(ctx, "city", x, y, 1.016, 1.016, 0, ground);
      if (sidewalk && !road && !rail) {
        for (const seam of [.29, .66]) {
          segment(ctx, city(x + seam, y, .12), city(x + seam, y + 1, .12), "#80694c45", .64);
          segment(ctx, city(x, y + seam, .12), city(x + 1, y + seam, .12), "#fff1cf3b", .66);
        }
      }
      for (let speck = 1; speck <= 7; speck++) {
        const at = city(x + ((x * 13 + y * 17 + speck * 19) % 79) / 80,
          y + ((x * 23 + y * 67 + speck * 43) % 89) / 90, .10);
        ellipse(ctx, at.x, at.y, speck % 2 ? .75 : 1.3, .48, speck % 2 ? "#fff6d332" : "#493e282e");
      }
      if ((x < 6 || x > 7) && y === 8 && x % 2 === 0) {
        segment(ctx, city(x + .22, 8, 1), city(x + .74, 8, 1), "#eed3a4", 1.55);
      }
      if (x === 7 && (y < 7 || y > 8) && y % 2 === 0) {
        segment(ctx, city(7, y + .22, 1), city(7, y + .74, 1), "#eed3a4", 1.55);
      }
      if (rail) {
        for (const offset of [.19, .42, .69, .94]) {
          segment(ctx, city(x + .12, y + offset, .2), city(x + .86, y + offset, .2), "#6a5e52", 1.9);
        }
        for (const offset of [.22, .75]) {
          segment(ctx, city(x + offset, y, 1), city(x + offset, y + 1, 1), "#514f46", 2.9);
          segment(ctx, city(x + offset + .012, y, 1), city(x + offset + .012, y + 1, 1), "#d3c3a7", .7);
        }
      }
    }
  }
  const sunlight = ctx.createLinearGradient(202, 201, 848, 570);
  sunlight.addColorStop(0, "#fbebbf28");
  sunlight.addColorStop(1, "#68502b1b");
  polygon(ctx, outer, sunlight);
  streetPaint(ctx);
  streetPlanting(ctx);
  box(ctx, "city", 11.35, 15.32, 1.36, .54, 3, "#736653");
  for (const leg of [11.46, 12.47]) box(ctx, "city", leg, 15.41, .075, .35, 5, "#57544b", 2);
  box(ctx, "city", 11.4, 15.37, 1.32, .44, 2, "#b18159", 7);
  box(ctx, "city", 11.4, 15.70, 1.32, .10, 8, "#aa7c55", 7);
}

type CityBuilding = (typeof cityBuildings)[number];
type FacadeFace = (along: number, z: number) => Point;

function cityFacade(ctx: Ink, face: FacadeFace, start: number, end: number, lower: number, upper: number, fill: Fill, frame?: string) {
  polygon(ctx, [face(start, lower), face(end, lower), face(end, upper), face(start, upper)], fill, frame);
}

function glazedBay(ctx: Ink, face: FacadeFace, start: number, width: number, z: number, height: number, lit: boolean) {
  cityFacade(ctx, face, start - .035, start + width + .035, z - 1.3, z + height + .9, "#695f54");
  cityFacade(ctx, face, start, start + width, z, z + height, lit ? "#dfb876" : "#53666d", "#d8cbb2");
  cityFacade(ctx, face, start + width * .08, start + width * .57, z + height * .56, z + height - 1, lit ? "#fae1af" : "#90a4a5");
  segment(ctx, face(start + width * .53, z), face(start + width * .53, z + height), "#ddcfb3df", 1);
  segment(ctx, face(start - .07, z - 1.45), face(start + width + .07, z - 1.45), "#f4dfbe", 1.7);
}

function tileRoof(ctx: Ink, b: CityBuilding) {
  const { x, y, w, d, h, type } = b;
  const dark = type === "station" ? "#536265" : "#965239";
  const base = type === "station" ? "#788987" : "#c57550";
  const ridge = y + d / 2;
  const a = x - .15, end = x + w + .15;
  const front = y + d + .14, rear = y - .14;
  const rise = type === "station" ? 26 : 22;
  for (const [edge, roofColor] of [[rear, tone(base, 21)], [front, base]] as const) {
    const face = [city(a, ridge, h + rise), city(end, ridge, h + rise), city(end, edge, h), city(a, edge, h)];
    polygon(ctx, face, roofColor, dark);
    for (let tile = 1; tile <= Math.floor((w + .1) * 6); tile++) {
      const along = a + tile / 6;
      segment(ctx, city(along, ridge, h + rise), city(along, edge, h), tile % 3 ? "#573a2a55" : "#ffce9888", .87);
    }
    for (let course = 1; course <= Math.ceil(d * 3); course++) {
      const fraction = course / (Math.ceil(d * 3) + 1);
      const across = ridge + (edge - ridge) * fraction;
      segment(ctx, city(a, across, h + rise * (1 - fraction)), city(end, across, h + rise * (1 - fraction)), "#553b2e40", .68);
    }
  }
  polygon(ctx, [city(end, rear, h), city(end, ridge, h + rise), city(end, front, h)], tone(dark, 10));
  segment(ctx, city(a, ridge, h + rise), city(end, ridge, h + rise), tone(base, 30), 2.1);
}

function stationFront(ctx: Ink, b: CityBuilding) {
  const { x, y, w, d } = b;
  const edge = y + d;
  const front: FacadeFace = (u, z) => city(u, edge + .025, z);
  box(ctx, "city", x + .52, edge - .03, w - 1.04, .39, 2.7, "#b59e81");
  box(ctx, "city", x + .87, edge - .02, w - 1.74, .21, 3, "#d8bc99", 2.6);
  for (const offset of [.77, w - .77]) box(ctx, "city", x + offset, edge + .21, .11, .11, 25, "#7a756c", 2.7);
  cityFacade(ctx, front, x + 1.25, x + w - 1.25, 3, 26, "#364c50", "#d9c6ab");
  for (const offset of [1.47, 2.18]) segment(ctx, front(x + offset, 4), front(x + offset, 25), "#c5b8a0", 1.4);
  box(ctx, "city", x + .28, edge - .01, w - .56, .54, 4.5, "#2f596a", 26);
  const signWidth = w - .84;
  cityFacade(ctx, front, x + .42, x + .42 + signWidth, 34, 44, "#35596a", "#e1c7a2");
  const mark = front(x + w / 2, 39);
  ctx.save();
  ctx.transform(1, .5, 0, 1, mark.x, mark.y);
  label(ctx, "STASIUN CAKRAWALA", 0, 0, "#fff0d1", 6.1);
  ctx.restore();
  for (const offset of [.18, w - .33]) {
    box(ctx, "city", x + offset, edge + .08, .15, .14, 6, "#ad7456");
    const plant = city(x + offset + .07, edge + .15, 8.1);
    ellipse(ctx, plant.x, plant.y, 4.8, 5.6, "#647547");
    ellipse(ctx, plant.x - 2.3, plant.y - 1.8, 3.2, 4.4, "#9bad5b");
  }
}

function shopFront(ctx: Ink, b: CityBuilding) {
  const { x, y, d, w } = b;
  const edge = y + d;
  const front: FacadeFace = (u, z) => city(u, edge + .035, z);
  cityFacade(ctx, front, x + .14, x + w - .14, 2, 23, "#805c40", "#e2bc8c");
  for (const shift of [.22, w * .52]) {
    glazedBay(ctx, front, x + shift, w * .35, 5, 15, true);
  }
  const awning = ["#9d473b", "#3b6983", "#ad793f"][Math.round(x) % 3];
  for (let stripe = 0; stripe < 12; stripe++) {
    const start = x + stripe * w / 12, end = x + (stripe + 1) * w / 12;
    polygon(ctx, [city(start, edge, 26), city(end, edge, 26), city(end, edge + .31, 20), city(start, edge + .31, 20)],
      stripe % 2 ? "#fff0d3" : awning);
    cityFacade(ctx, (u, z) => city(u, edge + .31, z), start, end, 18, 20, stripe % 2 ? "#d4b998" : tone(awning, -18));
  }
}

function building(ctx: Ink, b: CityBuilding) {
  const { x, y, w, d, h, c, type } = b;
  const plaster = type === "station" ? "#cbb69b" : type === "office" ? tone(c, 6) : tone(c, 12);
  const front: FacadeFace = (u, z) => city(u, y + d + .015, z);
  const side: FacadeFace = (u, z) => city(x + w + .015, u, z);
  top(ctx, "city", x + .22, y + .27, w + .51, d + .39, .2, "#42382c42");
  box(ctx, "city", x, y, w, d, h, plaster);
  for (const [face, start, size] of [[front, x, w], [side, y, d]] as const) {
    const exposed = [face(start, 0), face(start + size, 0), face(start + size, h), face(start, h)];
    const light = ctx.createLinearGradient(exposed[3].x, exposed[3].y, exposed[1].x, exposed[1].y);
    light.addColorStop(0, face === front ? "#fff4cf62" : "#fff1d51d");
    light.addColorStop(1, "#49362a3a");
    polygon(ctx, exposed, light);
    cityFacade(ctx, face, start, start + size, 2, 6, "#938471");
    for (let floor = 20; floor < h - 5; floor += 17) {
      const bays = Math.round(size * 1.55);
      const spacing = size / bays;
      for (let slot = 0; slot < bays; slot++) {
        const lit = type !== "office" && (slot + Math.round(floor) + Math.round(x)) % 5 === 0;
        glazedBay(ctx, face, start + (slot + .22) * spacing, spacing * .53, floor, 9.8, lit);
      }
      if (type === "apartment") {
        const balcony = face(start + size * .51, floor - 3.5);
        segment(ctx, face(start + .06, floor - 4), face(start + size - .06, floor - 4), "#62574c", 2.7);
        if (face === front) ellipse(ctx, balcony.x, balcony.y - 1.2, 8, 3.4, "#6d824f");
      }
    }
  }
  if (type === "office" || type === "apartment") {
    box(ctx, "city", x + .012, y + .012, w - .023, d - .023, 3, "#d9c8ad", h);
    box(ctx, "city", x + .20, y + .23, w - .42, d - .46, 2.5, "#9f9584", h + 3);
    box(ctx, "city", x + .38, y + .44, .8, .72, 9, "#9d9e92", h + 5.5);
    for (let grill = 0; grill < 4; grill++) {
      const vent = x + .5 + grill * .12;
      segment(ctx, city(vent, y + .56, h + 15), city(vent, y + .99, h + 15), "#5d665e", .85);
    }
    if (type === "apartment") {
      const tank = city(x + w - .62, y + .58, h + 10);
      ellipse(ctx, tank.x, tank.y + 4.5, 8.6, 4.1, "#2b4656");
      ctx.fillStyle = "#31546b";
      ctx.fillRect(tank.x - 8.6, tank.y - 6, 17.2, 10);
      ellipse(ctx, tank.x, tank.y - 6, 8.6, 4, "#598097");
    }
  } else tileRoof(ctx, b);

  if (type === "station") stationFront(ctx, b);
  else if (type === "shop") shopFront(ctx, b);
  else {
    const door = x + w / 2;
    cityFacade(ctx, front, door - .28, door + .28, 2, 20, "#594536", "#e2c4a4");
    cityFacade(ctx, front, door - .19, door + .19, 13, 18, "#887e65");
    segment(ctx, front(door + .12, 8), front(door + .18, 8), "#ddbe89", 1);
  }
}

function tree(ctx: Ink, tile: Tile) {
  const p = city(tile.x + .5, tile.y + .5);
  const seed = tile.x * 13 + tile.y * 7;
  const shadow = ctx.createRadialGradient(p.x + 5, p.y, 2, p.x + 8, p.y, 27);
  shadow.addColorStop(0, "#42392b62");
  shadow.addColorStop(1, "#42392b00");
  ellipse(ctx, p.x + 8, p.y + 1, 29, 11.3, shadow);
  const trunk = { x: p.x - 3, y: p.y - 25 };
  segment(ctx, { x: p.x, y: p.y + 1 }, trunk, "#63513c", 4.6);
  segment(ctx, { x: p.x - 1.7, y: p.y + .5 }, { x: trunk.x - .8, y: trunk.y }, "#a08561", 1.2);
  for (const spread of [-16, 5, 14]) {
    segment(ctx, trunk, { x: p.x + spread, y: p.y - 33 - Math.abs(spread) / 2 }, "#6f5d42", 2.6);
  }
  const foliage = [[-10, -31, 15, 11], [13, -35, 15, 11.4], [1, -41, 20, 17], [-12, -45, 13, 11.5], [10, -48, 10, 11]];
  for (let index = 0; index < foliage.length; index++) {
    const [x, y, w, h] = foliage[index];
    const base = seed % 4 === 0 ? "#73893e" : "#5b7842";
    const leaf = ctx.createRadialGradient(p.x + x - w / 4, p.y + y - h / 3, 1, p.x + x, p.y + y, Math.max(w, h));
    leaf.addColorStop(0, tone(base, 43 + index * 3));
    leaf.addColorStop(.65, tone(base, 1 + index * 5));
    leaf.addColorStop(1, tone(base, -12));
    ellipse(ctx, p.x + x, p.y + y, w, h, leaf);
    for (let speck = 0; speck < 18; speck++) {
      const angle = (seed + speck * 149 + index * 8) * Math.PI / 91;
      const radius = .15 + ((seed + speck * 17) % 78) / 100;
      const dx = x + Math.cos(angle) * w * radius;
      const dy = y + Math.sin(angle) * h * radius;
      const bloom = seed % 7 === 0 && speck % 8 === 0;
      ellipse(ctx, p.x + dx, p.y + dy, 1.3 + speck % 4 * .55, .9 + speck % 2,
        bloom ? "#edba68" : speck % 3 ? "#d4d58273" : "#365f328b");
    }
  }
}

const lights = [{ x: 5.2, y: 6.64 }, { x: 8.76, y: 6.72 }, { x: 9.04, y: 9.39 }, { x: 13.38, y: 9.41 },
  { x: 16.29, y: 9.43 }, { x: 11.13, y: 13.71 }];

function streetLight(ctx: Ink, tile: Tile) {
  const base = city(tile.x, tile.y);
  ellipse(ctx, base.x + 2.5, base.y + .8, 6.2, 2.4, "#4a3b2e3b");
  segment(ctx, base, { x: base.x, y: base.y - 29 }, "#595346", 1.8);
  segment(ctx, { x: base.x, y: base.y - 29 }, { x: base.x - 5, y: base.y - 28 }, "#5d5343", 1.25);
  ellipse(ctx, base.x - 5.9, base.y - 28.25, 3.15, 1.5, "#fbebbf");
}

const citySprites = new Map<string, { canvas: HTMLCanvasElement; x: number; y: number }>();

function citySprite(ctx: Ink, key: string, bounds: Point[], paint: (ink: Ink) => void) {
  let sprite = citySprites.get(key);
  if (!sprite) {
    const x = Math.floor(Math.min(...bounds.map((corner) => corner.x))) - 2;
    const y = Math.floor(Math.min(...bounds.map((corner) => corner.y))) - 2;
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(Math.max(...bounds.map((corner) => corner.x))) - x + 2;
    canvas.height = Math.ceil(Math.max(...bounds.map((corner) => corner.y))) - y + 2;
    const ink = canvas.getContext("2d");
    if (!ink) return;
    ink.translate(-x, -y);
    paint(ink);
    sprite = { canvas, x, y };
    citySprites.set(key, sprite);
  }
  ctx.drawImage(sprite.canvas, sprite.x, sprite.y);
}

function paintCityBuilding(ctx: Ink, b: CityBuilding) {
  const { x, y, w, d, h } = b;
  citySprite(ctx, `building:${x},${y}`, [city(x - .34, y + d + .76), city(x + w + .83, y - .34),
    city(x - .52, y - .52, h + 36), city(x + w + .83, y + d + .76, -2)], (ink) => building(ink, b));
}

function paintCityTree(ctx: Ink, tile: Tile) {
  const foot = city(tile.x + .5, tile.y + .5);
  citySprite(ctx, `tree:${tile.x},${tile.y}`, [{ x: foot.x - 31, y: foot.y - 68 },
    { x: foot.x + 39, y: foot.y + 14 }], (ink) => tree(ink, tile));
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
  kos: { grain: ["#c49770", "#cea479", "#c89c73", "#bf916d"], left: "#b6beb5", right: "#e2d8c8" },
  apartment: { grain: ["#c9b39b", "#d2bba0", "#cdb79b", "#c4ac91"], left: "#beb7ad", right: "#e8ded3" },
  workspace: { grain: ["#c9a47d", "#d1af86", "#cdaa81", "#c3a27d"], left: "#b4b9ad", right: "#e8e2d6" },
};

const room = (x: number, y: number, z = 0) => project("room", x, y, z);

function wallPoints(side: "left" | "right", start: number, end: number, bottom: number, top: number, inset = 0) {
  const face = (u: number, z: number) => side === "left" ? room(inset, u, z) : room(u, inset, z);
  return [face(start, bottom), face(end, bottom), face(end, top), face(start, top)];
}

function paintedSurface(ctx: Ink, plane: Point[]) {
  const left = Math.min(...plane.map(({ x }) => x));
  const right = Math.max(...plane.map(({ x }) => x));
  const top = Math.min(...plane.map(({ y }) => y));
  const bottom = Math.max(...plane.map(({ y }) => y));
  ctx.save();
  polygonPath(ctx, plane);
  ctx.clip();
  let state = 4799;
  const sample = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  for (let index = 0; index < 1900; index++) {
    const x = left + (right - left) * sample();
    const y = top + (bottom - top) * sample();
    ctx.fillStyle = index % 3 === 0 ? "#66584619" : "#fff5d724";
    ctx.fillRect(x, y, .48 + sample() * 2.1, .48 + sample() * 1.1);
  }
  ctx.restore();
}

function roomFloor(ctx: Ink, grain: string[]) {
  const edge = [room(0, 0), room(roomWidth, 0), room(roomWidth, roomDepth), room(0, roomDepth)];
  const shadow = ctx.createRadialGradient(566, 561, 30, 566, 561, 352);
  shadow.addColorStop(0, "#45372a4d");
  shadow.addColorStop(1, "#45372a00");
  ellipse(ctx, 566, 560, 427, 93, shadow);
  box(ctx, "room", -.10, -.10, roomWidth + .20, roomDepth + .20, 15, "#7e776a", -18);
  box(ctx, "room", 0, 0, roomWidth, roomDepth, 4, "#ba9b78", -4);

  ctx.save();
  polygonPath(ctx, edge);
  ctx.clip();
  for (let row = 0; row < 30; row++) {
    const y = row * .3;
    const offset = (row * 1.18) % 3.36;
    for (let board = -1; board < 4; board++) {
      const x = offset + board * 3.36;
      const shade = grain[(row * 3 + board + 4) % grain.length];
      top(ctx, "room", x, y, 3.363, .302, 0, shade, "#73594325");
      const length = 1 + (row + board + 5) % 4 * .45;
      segment(ctx, room(x + .28, y + .09), room(x + length, y + .09), "#74523a30", .65);
      segment(ctx, room(x + .63, y + .20), room(x + 2.78, y + .2), "#fff3d73d", .5);
    }
  }

  const cast = ctx.createLinearGradient(744, 315, 641, 534);
  cast.addColorStop(0, "#fff5d892");
  cast.addColorStop(.55, "#fff4d54b");
  cast.addColorStop(1, "#fff4d500");
  for (let pane = 0; pane < 3; pane++) {
    const x = 4.75 + pane * 1.21;
    polygon(ctx, [room(x, .25), room(x + 1.12, .25), room(x + .18, 5.8), room(x - .94, 5.8)], cast);
  }
  const fromCorner = ctx.createLinearGradient(535, 207, 535, 375);
  fromCorner.addColorStop(0, "#3d3b383e");
  fromCorner.addColorStop(1, "#3d3b3800");
  polygon(ctx, edge, fromCorner);
  ctx.restore();

  const { x, y } = roomEntrance;
  top(ctx, "room", x + .10, y + .58, .78, .39, 1, "#8e7760", "#c0a488");
  for (let n = 1; n < 5; n++) {
    segment(ctx, room(x + .14, y + .58 + n * .064, 1), room(x + .84, y + .58 + n * .064, 1), "#65584985", .6);
  }
}

function roomWindow(ctx: Ink, windowView?: HTMLImageElement) {
  const start = 4.51, end = 8.64, bottom = 42, top = 126;
  polygon(ctx, wallPoints("right", start - .11, end + .11, bottom - 8, top + 5, .02), "#7c7771");
  polygon(ctx, wallPoints("right", start, end, bottom, top, .04), "#fbf8ef");
  const clear = wallPoints("right", start + .09, end - .09, bottom + 4, top - 5, .05);

  ctx.save();
  polygonPath(ctx, clear);
  ctx.clip();
  const sky = ctx.createLinearGradient(720, 192, 721, 364);
  sky.addColorStop(0, "#95b6cb");
  sky.addColorStop(.62, "#dae5e2");
  sky.addColorStop(1, "#f7e1bf");
  ctx.fillStyle = sky;
  ctx.fillRect(675, 171, 290, 226);
  for (const [slot, offset, width, height, color] of [
    [4.61, 7, .62, 47, "#798e90"], [5.26, 12, .62, 37, "#a49e8b"], [5.93, 13, .76, 53, "#8e9fa6"],
    [6.73, 8, .37, 30, "#919b95"], [7.13, 17, .65, 54, "#8a9ba6"], [7.92, 4, .40, 33, "#8b9493"],
    [8.36, 8, .34, 34, "#9b9d87"],
  ] as const) {
    const base = bottom + offset - 18;
    polygon(ctx, wallPoints("right", slot, slot + width, base, base + height, .055), color);
    for (let h = 11; h < height - 2; h += 8) {
      segment(ctx, room(slot + width * .20, .055, base + h), room(slot + width * .80, .055, base + h), "#e3e6d774", 1);
    }
  }
  if (windowView?.naturalWidth) {
    const [nearBottom, , farTop, nearTop] = clear;
    const { naturalWidth: width, naturalHeight: height } = windowView;
    ctx.save();
    ctx.transform(
      farTop.x - nearTop.x, farTop.y - nearTop.y,
      nearBottom.x - nearTop.x, nearBottom.y - nearTop.y,
      nearTop.x, nearTop.y,
    );
    ctx.globalAlpha = .89;
    ctx.filter = "saturate(77%) contrast(92%)";
    ctx.drawImage(windowView, width * .57, height * .13, width * .40, height * .39, 0, 0, 1, 1);
    ctx.restore();
  }
  const glare = ctx.createLinearGradient(730, 228, 881, 293);
  glare.addColorStop(0, "#f7f7ed61");
  glare.addColorStop(1, "#f7f7ed09");
  polygon(ctx, clear, glare);
  ctx.restore();

  for (const x of [start + 1.37, start + 2.74]) {
    segment(ctx, room(x, .075, bottom + 1), room(x, .075, top), "#5e625f", 3.2);
    segment(ctx, room(x - .022, .082, bottom + 2), room(x - .022, .082, top - 1), "#d7d8cb", 1.1);
  }
  segment(ctx, room(start + .04, .079, bottom + 24), room(end - .03, .079, bottom + 24), "#6d7069", 2.8);
  box(ctx, "room", start - .13, -.05, end - start + .27, .24, 4, "#cfc5b4", bottom - 4);
  segment(ctx, room(start - .18, .025, top + 9), room(end + .17, .025, top + 9), "#7e7c73", 2.4);
  for (const x of [start - .10, end + .01]) {
    polygon(ctx, wallPoints("right", x, x + .22, bottom - 4, top + 6, .12), "#e5ddd1", "#c1baac", 1.2);
    segment(ctx, room(x + .045, .135, bottom - 3), room(x + .045, .135, top + 4), "#c5bbae", 1.1);
    segment(ctx, room(x + .132, .135, bottom - 1), room(x + .132, .135, top + 4), "#f7ece0", .9);
  }
}

function roomLand(ctx: Ink, template: RoomTemplate, windowView?: HTMLImageElement) {
  const { grain, left, right } = finishes[template];
  roomFloor(ctx, grain);
  const wallHeight = 145;
  box(ctx, "room", -.22, -.16, .22, roomDepth + .16, wallHeight, left);
  box(ctx, "room", 0, -.22, roomWidth, .22, wallHeight, right);
  for (const [side, end, color] of [
    ["left", roomDepth, left], ["right", roomWidth, right],
  ] as const) {
    const plane = wallPoints(side, 0, end, 0, wallHeight);
    const wash = ctx.createLinearGradient(plane[3].x, plane[3].y, plane[0].x, plane[0].y);
    wash.addColorStop(0, tone(color, 11));
    wash.addColorStop(.79, color);
    wash.addColorStop(1, tone(color, -17));
    polygon(ctx, plane, wash);
    if (template === "workspace") paintedSurface(ctx, plane);
    polygon(ctx, wallPoints(side, 0, end, 0, 8, .03), tone(color, -30));
    polygon(ctx, wallPoints(side, 0, end, 8, 11, .03), tone(color, 15));
  }
  segment(ctx, room(.01, .01, 11), room(.01, .01, wallHeight), "#4a4c4246", 1.4);
  segment(ctx, room(-.19, -.14, wallHeight), room(-.19, roomDepth, wallHeight), "#f6f3eade", 1.2);
  segment(ctx, room(-.12, -.19, wallHeight), room(roomWidth, -.19, wallHeight), "#faf9f0", 1.2);
  roomWindow(ctx, windowView);

  for (const [start, end, lower, upper] of [[3.24, 4.45, 54, 101], [4.64, 5.44, 65, 99]]) {
    polygon(ctx, wallPoints("left", start + .075, end + .075, lower - 3, upper - 3, .045), "#2f373449");
    polygon(ctx, wallPoints("left", start, end, lower, upper, .055), "#574b3e");
    polygon(ctx, wallPoints("left", start + .075, end - .075, lower + 3, upper - 3, .065), "#f2eadb");
    polygon(ctx, wallPoints("left", start + .2, end - .2, lower + 9, upper - 9, .068), "#bdad8b");
    const centre = room(.075, (start + end) / 2, lower + (upper - lower) * .53);
    ellipse(ctx, centre.x + 1.5, centre.y - 2.8, 9, 9, "#905d44");
    segment(ctx, room(.08, start + .22, lower + 10), room(.08, end - .22, lower + 10), "#d4c5a4", 1.2);
  }
  polygon(ctx, wallPoints("left", 5.67, 5.97, 13, 25, .045), "#eee8dd", "#817e73", 1);
  for (const spot of [5.76, 5.88]) {
    const socket = room(.05, spot, 18.5);
    ellipse(ctx, socket.x, socket.y, 1.4, 1.8, "#6b665f");
  }
}

function roomProgress(ctx: Ink, progress: number) {
  polygon(ctx, wallPoints("left", .88, 2.81, 88, 101, .038), "#625e54", "#c7bcab");
  segment(ctx, room(.04, 1, 94), room(.04, 2.7, 94), "#928c7e", 2.3);
  if (progress > 0) {
    segment(ctx, room(.045, 1, 94), room(.045, 1 + 1.7 * progress / 100, 94), "#ffd68b", 3.2);
  }
  for (let i = 0; i < 4; i++) {
    const light = room(.045, 1.29 + i * .41, 98);
    const earned = progress >= (i + 1) * 25;
    ellipse(ctx, light.x, light.y, 1.7, 1.7, earned ? "#ffe6ad" : "#b8b0a3");
  }
}

const grounds = new Map<RoomTemplate | "city", HTMLCanvasElement>();
const studioGrounds = new WeakMap<HTMLImageElement, HTMLCanvasElement>();

function drawGround(ctx: Ink, mode: ViewMode, template: RoomTemplate, windowView?: HTMLImageElement) {
  const key = mode === "city" ? "city" : template;
  const studioImage = key === "workspace" && windowView?.naturalWidth ? windowView : undefined;
  let layer = studioImage ? studioGrounds.get(studioImage) : grounds.get(key);
  if (!layer) {
    layer = document.createElement("canvas");
    layer.width = sceneWidth;
    layer.height = sceneHeight;
    const ground = layer.getContext("2d");
    if (!ground) return;
    if (mode === "city") cityLand(ground);
    else roomLand(ground, template, studioImage);
    if (studioImage) studioGrounds.set(studioImage, layer);
    else grounds.set(key, layer);
  }
  ctx.drawImage(layer, 0, 0);
}

function roomShadow(ctx: Ink, p: Point, width: number, depth: number) {
  ctx.save();
  ctx.translate(p.x + 6, p.y + 2);
  ctx.scale(width * 23 + 13, depth * 10 + 11);
  const gradient = ctx.createRadialGradient(0, 0, .12, 0, 0, 1);
  gradient.addColorStop(0, "#3f30285b");
  gradient.addColorStop(.55, "#3f302830");
  gradient.addColorStop(1, "#3f302800");
  ellipse(ctx, 0, 0, 1, 1, gradient);
  ctx.restore();
}

function planter(ctx: Ink, p: Point, color: string, scale: number) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(scale, scale);
  const clay = ctx.createLinearGradient(-17, -12, 17, -12);
  clay.addColorStop(0, "#b57f64");
  clay.addColorStop(.42, "#d8a186");
  clay.addColorStop(1, "#8e5e4d");
  polygon(ctx, [{ x: -16, y: -19 }, { x: 16, y: -19 }, { x: 10, y: -2 }, { x: -10, y: -2 }], clay);
  ellipse(ctx, 0, -2, 10, 3.4, "#aa735b");
  ellipse(ctx, 0, -19, 16, 6.6, "#d1a18a");
  ellipse(ctx, 0, -19, 12, 3.4, "#4b4137");
  for (const [x, y, length, spread] of [
    [-19, -51, -23, 12], [12, -59, 23, 12], [-9, -67, -16, 10],
    [13, -39, 24, 10], [-14, -34, -19, 8], [3, -56, 6, 9],
  ]) {
    const end = { x: x + length * .35, y: y - spread * .44 };
    segment(ctx, { x: 0, y: -20 }, { x, y }, "#4c6744", 1.7);
    ctx.beginPath();
    ctx.moveTo(x * .42, y + 9);
    ctx.quadraticCurveTo(end.x - length * .20, end.y - spread, end.x, end.y);
    ctx.quadraticCurveTo(end.x - length * .03, end.y + spread, x * .42, y + 9);
    ctx.fillStyle = tone(color, (x + y) % 21);
    ctx.fill();
    segment(ctx, { x: x * .59, y: y + 6 }, end, "#dde3c351", .7);
  }
  ctx.restore();
}

function piece(ctx: Ink, item: RoomItem) {
  const { x, y, color, rotation } = item;
  const { width, depth } = footprint(item);
  const w = width - .19, d = depth - .19;
  const block = (ox: number, oy: number, wi: number, de: number, h: number, c: string, z = 0) =>
    box(ctx, "room", x + .1 + ox, y + .1 + oy, wi, de, h, c, z);
  const surface = (ox: number, oy: number, wi: number, de: number, z: number, c: string, line?: string) =>
    top(ctx, "room", x + .1 + ox, y + .1 + oy, wi, de, z, c, line);
  const at = (ox: number, oy: number, z = 0) => room(x + .1 + ox, y + .1 + oy, z);
  const isY = rotation % 2 === 0;
  if (item.kind === "rug") {
    surface(0, 0, w, d, 2, tone(color, -28), "#504c4170");
    surface(.065, .065, w - .13, d - .13, 3, tone(color, -9), "#ece6d28d");
    for (let band = 1; band < Math.floor(d * 6); band++) {
      const oy = band / 6;
      if (oy < d - .10) segment(ctx, at(.09, oy, 3), at(w - .09, oy, 3), band % 4 === 0 ? "#ede5d995" : "#f8eadf3d", .55);
    }
    for (const oy of [.14, d - .14]) segment(ctx, at(.10, oy, 4), at(w - .10, oy, 4), "#ede5d9c4", 1.6);
    return;
  }
  const middle = room(x + width / 2, y + depth / 2);
  if (item.kind === "plant") {
    planter(ctx, middle, color, item.scale === 2 ? 1.28 : .88);
    return;
  }
  if (item.kind === "lamp") {
    const p = middle;
    ellipse(ctx, p.x, p.y, 12, 5, "#575448");
    ellipse(ctx, p.x, p.y - 1.8, 10, 4, "#9a8c71");
    segment(ctx, { x: p.x, y: p.y - 2 }, { x: p.x, y: p.y - 66 }, "#595345", 3.4);
    segment(ctx, { x: p.x - .8, y: p.y - 3 }, { x: p.x - .8, y: p.y - 59 }, "#a19277", .8);
    const shade = ctx.createLinearGradient(p.x - 17, 0, p.x + 17, 0);
    shade.addColorStop(0, tone(color, -16));
    shade.addColorStop(.37, tone(color, 17));
    shade.addColorStop(1, tone(color, -27));
    polygon(ctx, [{ x: p.x - 10, y: p.y - 65 }, { x: p.x + 10, y: p.y - 65 },
      { x: p.x + 17, y: p.y - 44 }, { x: p.x - 17, y: p.y - 44 }], shade);
    ellipse(ctx, p.x, p.y - 44, 17, 3.8, tone(color, -20));
    ellipse(ctx, p.x, p.y - 44, 9, 2.3, "#f8d89b");
    return;
  }
  if (item.kind === "table" || item.kind === "desk") {
    for (const ox of [.09, w - .19]) for (const oy of [.08, d - .18]) block(ox, oy, .10, .10, 33, "#474543");
    block(.06, .07, w - .12, d - .14, 6, "#5f5144", 27);
    block(0, 0, w, d, 4.5, color, 33);
    for (let grain = 1; grain <= 4; grain++) {
      const offset = grain * .152;
      segment(ctx, at(w * .05, d * offset, 37.55), at(w * (.79 + grain * .04), d * offset, 37.55), "#75563c48", .64);
    }
    if (item.kind === "desk") {
      const front = isY ? (rotation === 0 ? 1 : 0) : (rotation === 1 ? 0 : 1);
      const monitorY = d * (front === 1 ? .22 : .78);
      const monitorX = w * (front === 1 ? .24 : .76);
      const monitorPoint = (u: number, z: number) => isY ? at(w * (.31 + u), monitorY, z) : at(monitorX, d * (.22 + u), z);
      block(isY ? w * .46 : monitorX - .10, isY ? monitorY - .10 : d * .36,
        isY ? w * .17 : .20, isY ? .20 : d * .22, 2, "#3d474b", 37.6);
      segment(ctx, monitorPoint(.22, 38), monitorPoint(.22, 48), "#373c40", 4.5);
      polygon(ctx, [monitorPoint(0, 47), monitorPoint(.43, 47), monitorPoint(.43, 73), monitorPoint(0, 73)], "#31373a", "#212629", 2.7);
      const panel = [monitorPoint(.026, 50), monitorPoint(.404, 50), monitorPoint(.404, 70), monitorPoint(.026, 70)];
      const light = ctx.createLinearGradient(panel[3].x, panel[3].y, panel[1].x, panel[1].y);
      light.addColorStop(0, "#b7cdbc");
      light.addColorStop(.46, "#618198");
      light.addColorStop(1, "#2e445b");
      polygon(ctx, panel, light);
      for (let line = 0; line < 3; line++) {
        segment(ctx, monitorPoint(.08, 64 - line * 4), monitorPoint(.16 + line * .041, 64 - line * 4), "#e8e5d7a6", .8);
      }
      const keyX = isY ? w * .32 : w * (front === 1 ? .54 : .19);
      const keyY = isY ? d * (front === 1 ? .68 : .18) : d * .29;
      const keyWidth = w * (isY ? .33 : .19), keyDepth = d * (isY ? .20 : .41);
      block(keyX, keyY, keyWidth, keyDepth, 1.7, "#ddd7c9", 37.6);
      for (let line = 1; line < 4; line++) {
        const keyLine = keyY + line * keyDepth / 5;
        segment(ctx, at(keyX + .024, keyLine, 39.4), at(keyX + keyWidth - .025, keyLine, 39.4), "#7f7771", .63);
      }
      const mouse = at(keyX + keyWidth + .115, keyY + keyDepth * .67, 38.1);
      ellipse(ctx, mouse.x, mouse.y, 4, 3.1, "#e6ddd3");
      const notebook = at(w * .075, d * .58, 38);
      block(w * .08, d * .68, w * .16, d * .21, 2.5, "#686f58", 37.55);
      segment(ctx, notebook, { x: notebook.x + 9, y: notebook.y + 3 }, "#b99970", 1.6);
      if (isY) planter(ctx, at(w * .84, d * .29, 38), "#547657", .29);
    } else {
      block(w * .53, d * .26, w * .17, d * .31, 3, "#e0d6b9", 37.6);
      block(w * .52, d * .25, w * .19, d * .33, .8, "#852e34", 40.6);
      const mug = at(w * .32, d * .45, 41);
      ellipse(ctx, mug.x + 4.5, mug.y + 1.8, 2.6, 2.4, "#79695b");
      ellipse(ctx, mug.x, mug.y + 2.5, 5, 4, "#e0c3a2");
      ellipse(ctx, mug.x, mug.y - 1, 5, 2.6, "#6c4d39");
    }
    return;
  }
  if (item.kind === "cabinet") {
    block(.10, .10, w - .20, d - .20, 5, "#63584d");
    block(0, 0, w, d, 51, color, 5);
    block(-.024, -.018, w + .048, d + .036, 3, "#a5886a", 56);
    const door = (u: number, z: number) => isY ? at(w * u, d + .012, z) : at(w + .012, d * u, z);
    for (const offset of [.05, .51]) {
      polygon(ctx, [door(offset, 8), door(offset + .43, 8), door(offset + .43, 53), door(offset, 53)],
        tone(color, 3), tone(color, -29));
      segment(ctx, door(offset + (offset < .5 ? .37 : .058), 34), door(offset + (offset < .5 ? .37 : .058), 27), "#493f37", 2.4);
    }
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
    block(0, 0, w, d, 4, "#5f5547", 1);
    block(0, 0, isY ? w : .08, isY ? .08 : d, 46, tone(color, -38), 5);
    for (const z of [5, 22, 43]) block(0, 0, w, d, 2.7, color, z);
    for (const end of [0, 1]) {
      block(isY && end ? w - .095 : 0, !isY && end ? d - .095 : 0,
        isY ? .095 : w, isY ? d : .095, 43, color, 3);
    }
    for (let n = 0; n < 5; n++) {
      const size = .13 + n % 2 * .038;
      block(w * .18 + (isY ? n * w * .105 : 0), d * .21 + (isY ? 0 : n * d * .112),
        isY ? size : .30, isY ? .28 : size, 11 + n % 3 * 2.5,
        ["#a16b59", "#bf9b6c", "#5e7381", "#dad0b9", "#6e7857"][n], 24.7);
    }
    return;
  }
  if (item.kind === "sofa") {
    const span = isY ? w : d;
    const reach = isY ? d : w;
    const reversed = rotation === 1 || rotation === 2;
    const pos = (u: number, v: number, z: number) => {
      const depth = reversed ? reach - v : v;
      return isY ? at(u, depth, z) : at(depth, u, z);
    };
    function padded(u: number, v: number, width: number, depth: number, z: number, height: number, cloth: string) {
      const inset = reversed ? reach - v - depth : v;
      const [xInset, yInset, xWidth, yDepth] = isY ? [u, inset, width, depth] : [inset, u, depth, width];
      const base = [at(xInset, yInset, z), at(xInset + xWidth, yInset, z), at(xInset + xWidth, yInset + yDepth, z), at(xInset, yInset + yDepth, z)];
      const face = base.map((point) => ({ x: point.x, y: point.y - height }));
      const sheen = (from: Point, to: Point, light: number, dark: number) => {
        const fabric = ctx.createLinearGradient(from.x, from.y, to.x, to.y);
        fabric.addColorStop(0, tone(cloth, light));
        fabric.addColorStop(.62, tone(cloth, (light + dark) / 2));
        fabric.addColorStop(1, tone(cloth, dark));
        return fabric;
      };
      paddedFace(ctx, [face[1], face[2], base[2], base[1]], sheen(face[1], base[2], -12, -36), .13);
      paddedFace(ctx, [face[2], face[3], base[3], base[2]], sheen(face[3], base[2], 4, -24), .13);
      paddedFace(ctx, face, sheen(face[0], face[2], 25, -2), .15);
    }
    for (const u of [.12, w - .22]) for (const v of [.10, d - .2]) block(u, v, .10, .10, 9, "#625044");
    padded(.025, .02, span - .05, reach - .04, 7, 18, tone(color, -16));
    const backrest = () => padded(.055, .01, span - .11, .23, 17, 38, tone(color, -11));
    if (!reversed) backrest();
    const cushionWidth = (span - .44) / 2;
    for (let seat = 0; seat < 2; seat++) {
      const u = .21 + seat * (cushionWidth + .02);
      padded(u, .23, cushionWidth, reach - .29, 23, 9, tone(color, 13));
      const seam = reach - .064;
      segment(ctx, pos(u + .045, seam, 27), pos(u + cushionWidth - .045, seam, 27), "#72534373", .65);
    }
    for (const u of [.025, span - .205]) {
      padded(u, .14, .18, reach - .18, 23, 16, color);
    }
    padded(.27, .21, .23, .14, 29, 14, "#ded1b0");
    padded(span - .50, .22, .19, .14, 29, 12, "#92736a");
    if (reversed) backrest();
    return;
  }
  const isBed = item.kind === "bed";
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
  if (ghost) ellipse(ctx, 0, 1, 18, 8, "rgba(33,113,144,.30)");
  segment(ctx, { x: -5, y: -12 }, { x: -5 - sway, y: -1 }, "#39495d", 5);
  segment(ctx, { x: 5, y: -12 }, { x: 5 + sway, y: -1 }, "#39495d", 5);
  if (mode === "room") {
    ellipse(ctx, -5 - sway + dx, -.8, 4.1, 2.1, "#343637");
    ellipse(ctx, 5 + sway + dx, -.8, 4.1, 2.1, "#343637");
  }
  const leftHand = person.emote && gesture !== "think" ? { x: -17 + hand, y: -39 } : { x: -12 + sway, y: -13 };
  const rightHand = person.emote && gesture === "celebrate" ? { x: 16 - hand, y: -40 }
    : person.emote && gesture === "think" ? { x: 6, y: -36 } : { x: 12 - sway, y: -13 };
  segment(ctx, { x: -9, y: -25 }, leftHand, skin, 4);
  segment(ctx, { x: 9, y: -25 }, rightHand, skin, 4);
  ctx.fillStyle = outfit;
  ctx.beginPath();
  ctx.roundRect(-10, -31, 20, 21, 6);
  ctx.fill();
  if (mode === "room") {
    segment(ctx, { x: -8, y: -17 }, { x: -7, y: -13 }, tone(outfit, -25), 1.4);
    segment(ctx, { x: 8, y: -24 }, { x: 7, y: -16 }, tone(outfit, 19), 1.1);
  }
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

type PieceSprite = {
  canvas: HTMLCanvasElement;
  left: number;
  top: number;
  pixels?: Uint8ClampedArray;
  outlines: Partial<Record<"selected" | "blocked", HTMLCanvasElement>>;
};

const sprites = new Map<string, PieceSprite>();
const thumbnails = new Map<FurnitureKind, string>();

function pieceDepth(item: RoomItem) {
  if (item.kind === "rug") return -1;
  const { width, depth } = footprint(item);
  return item.x + item.y + width + depth - .08;
}

function pieceSprite(item: RoomItem): PieceSprite {
  const key = `${item.kind}:${item.scale}:${item.rotation}:${item.color}`;
  const previous = sprites.get(key);
  if (previous) {
    sprites.delete(key);
    sprites.set(key, previous);
    return previous;
  }
  const { width, depth } = footprint(item);
  const left = -depth * roomView.step - 22;
  const top = item.kind === "rug" ? -12 : -110;
  const canvas = document.createElement("canvas");
  canvas.width = (width + depth) * roomView.step + 44;
  canvas.height = Math.ceil((width + depth) * roomView.step / 2) + 22 - top;
  const ink = canvas.getContext("2d", { willReadFrequently: true })!;
  ink.translate(-roomView.x - left, -roomView.y - top);
  piece(ink, { ...item, x: 0, y: 0 });

  const sprite = { canvas, left, top, outlines: {} };
  if (sprites.size >= 64) {
    const oldest = sprites.keys().next().value;
    if (oldest !== undefined) sprites.delete(oldest);
  }
  sprites.set(key, sprite);
  return sprite;
}

function spritePixels(sprite: PieceSprite) {
  if (!sprite.pixels) {
    const { width, height } = sprite.canvas;
    sprite.pixels = sprite.canvas.getContext("2d")!.getImageData(0, 0, width, height).data;
  }
  return sprite.pixels;
}

function hitsSprite(sprite: PieceSprite, x: number, y: number) {
  const pixels = spritePixels(sprite);
  const { width, height } = sprite.canvas;
  for (let dy = -3; dy <= 3; dy++) {
    const row = y + dy;
    if (row < 0 || row >= height) continue;
    for (let dx = -3; dx <= 3; dx++) {
      const column = x + dx;
      if (column >= 0 && column < width && pixels[(row * width + column) * 4 + 3] > 82) return true;
    }
  }
  return false;
}

export function furnitureThumbnail(kind: FurnitureKind) {
  if (typeof document === "undefined") return "";
  const previous = thumbnails.get(kind);
  if (previous) return previous;
  const sprite = pieceSprite({ id: kind, kind, x: 0, y: 0, rotation: 0, scale: 1, color: furniture[kind].color });
  const { width, height } = sprite.canvas;
  const pixels = spritePixels(sprite);
  let left = width, right = 0, top = height, bottom = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (pixels[(y * width + x) * 4 + 3] < 12) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  const cropWidth = Math.max(1, right - left + 1), cropHeight = Math.max(1, bottom - top + 1);
  const canvas = document.createElement("canvas");
  canvas.width = 112;
  canvas.height = 82;
  const ink = canvas.getContext("2d")!;
  const scale = Math.min(96 / cropWidth, 69 / cropHeight);
  const targetWidth = cropWidth * scale, targetHeight = cropHeight * scale;
  ink.drawImage(sprite.canvas, left, top, cropWidth, cropHeight,
    (112 - targetWidth) / 2, (82 - targetHeight) / 2, targetWidth, targetHeight);
  const url = canvas.toDataURL("image/png");
  thumbnails.set(kind, url);
  return url;
}

function pieceOutline(sprite: PieceSprite, state: "selected" | "blocked") {
  const existing = sprite.outlines[state];
  if (existing) return existing;
  const outline = document.createElement("canvas");
  outline.width = sprite.canvas.width;
  outline.height = sprite.canvas.height;
  const ink = outline.getContext("2d")!;
  const color = state === "selected" ? "#254f43" : "#a93a2c";
  for (const [dx, dy] of [[-4, 0], [4, 0], [0, -4], [0, 4], [-3, -3], [-3, 3], [3, -3], [3, 3]]) {
    ink.drawImage(sprite.canvas, dx, dy);
  }
  ink.globalCompositeOperation = "destination-out";
  ink.drawImage(sprite.canvas, 0, 0);
  ink.globalCompositeOperation = "source-in";
  ink.fillStyle = color;
  ink.fillRect(0, 0, outline.width, outline.height);
  sprite.outlines[state] = outline;
  return outline;
}

function drawRoomItem(ctx: Ink, item: RoomItem, state?: "selected" | "blocked", offset?: Point, preview = false) {
  const sprite = pieceSprite(item);
  const anchor = roomTilePoint(item);
  const x = anchor.x + sprite.left + (offset?.x ?? 0);
  const y = anchor.y + sprite.top + (offset?.y ?? 0);
  const { width, depth } = footprint(item);
  if (!preview && item.kind !== "rug") {
    roomShadow(ctx, room(item.x + width / 2, item.y + depth / 2), width, depth);
  }
  ctx.save();
  if (state) ctx.drawImage(pieceOutline(sprite, state), x, y);
  if (preview) ctx.globalAlpha = state === "blocked" ? .54 : .76;
  ctx.drawImage(sprite.canvas, x, y);
  ctx.restore();
}

export function drawScene(ctx: Ink, frame: Frame) {
  const { mode, zoom, shift, player, items, selected, ghost, route, remote, remoteGhosts = [] } = frame;
  ctx.clearRect(0, 0, sceneWidth, sceneHeight);
  ctx.save();
  ctx.translate(sceneWidth / 2 + shift.x, sceneHeight / 2 + shift.y);
  ctx.scale(zoom, zoom);
  ctx.translate(-sceneWidth / 2, -sceneHeight / 2);
  const depth: { z: number; draw: () => void }[] = [];
  const drawPreview = (preview: SceneRoomPreview) => drawRoomItem(ctx, preview.item, preview.valid ? undefined : "blocked", preview.offset, true);
  drawGround(ctx, mode, frame.template, frame.windowView);
  if (mode === "city") {
    for (const b of cityBuildings) depth.push({ z: b.x + b.y + b.w + b.d - .05, draw: () => paintCityBuilding(ctx, b) });
    for (const t of trees) depth.push({ z: t.x + t.y + 1, draw: () => paintCityTree(ctx, t) });
    for (const light of lights) depth.push({ z: light.x + light.y, draw: () => streetLight(ctx, light) });
  } else {
    roomProgress(ctx, frame.progress);
    const movingItems = new Set(remoteGhosts.map(({ sourceId }) => sourceId));
    for (const item of items) {
      if (item.id === ghost?.sourceId || movingItems.has(item.id)) continue;
      const state = item.id === selected ? "selected" : undefined;
      if (item.kind === "rug") drawRoomItem(ctx, item, state);
      else depth.push({ z: pieceDepth(item), draw: () => drawRoomItem(ctx, item, state) });
    }
    for (const preview of remoteGhosts) if (preview.item.kind === "rug") drawPreview(preview);
    if (ghost?.item.kind === "rug") drawPreview(ghost);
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
  for (const preview of remoteGhosts) if (preview.item.kind !== "rug") drawPreview(preview);
  if (ghost && ghost.item.kind !== "rug") drawPreview(ghost);
  ctx.restore();
}
