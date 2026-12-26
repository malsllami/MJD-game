// مسؤولية الملف: ما حول البوابة الرئيسية كمنطق نقي — موضعها واتجاهها، ومواضع ثابتة لأكشاك السوق الخارجي ونقطة انتظار القوافل، ورحلات باعته وزواره
// File responsibility: the main gate's surroundings as pure logic — its place and heading, fixed places for the outer market's stalls and the caravans' waiting place, and the trips of its vendors and visitors

import { cornersOf, gatheringPlace, roadRoute, roundTrip, type Commute } from './commute';
import { edgeCorners, tileKey } from './economy';
import type { GameState } from './types';

export interface Spot {
  x: number;
  z: number;
}

/** فتحة بوابة: مركزها على الشبكة واتجاه السور عندها / A gate opening: its grid centre and the wall's direction there */
export interface Opening extends Spot {
  horizontal: boolean;
  /** رئيسية (ضلعان فأكثر) أو صغيرة (ضلع واحد) / Main (two edges or more) or small (one edge) */
  main: boolean;
}

/**
 * فتحات البوابات: كل سلسلة أضلاع بوابة متجاورة على خط واحد بوابة واحدة في منتصفها (فضلعا البوابة عند نهاية طريق تتوسطهما زاويته)
 * Gate openings: each run of adjacent gate edges on one line is a single gate at its middle (so two gate edges at a road's end centre on its corner)
 */
export function gateOpenings(gates: string[]): Opening[] {
  const left = new Set(gates);
  const out: Opening[] = [];
  for (const start of gates) {
    if (!left.has(start)) continue;
    const horizontal = start[0] === 'h';
    const [, rest] = start.split(':');
    const [sx, sz] = rest.split(',').map(Number);
    // السلسلة تمتد على طول الخط في الاتجاهين / The run extends along the line both ways
    let lo = horizontal ? sx : sz;
    let hi = lo;
    const key = (i: number) => (horizontal ? `h:${i},${sz}` : `v:${sx},${i}`);
    while (left.has(key(lo - 1))) lo--;
    while (left.has(key(hi + 1))) hi++;
    for (let i = lo; i <= hi; i++) left.delete(key(i));
    const mid = (lo + hi + 1) / 2;
    const main = hi > lo;
    out.push(horizontal ? { x: mid, z: sz, horizontal, main } : { x: sx, z: mid, horizontal, main });
  }
  return out;
}

/** جهة الخارج عند بوابة: 1 أو -1 على المحور العمودي على السور / Which way is outside at a gate: 1 or -1 on the axis across the wall */
export const outwardOf = (gate: Opening, centre: Spot): number => ((gate.horizontal ? gate.z > centre.z : gate.x > centre.x) ? 1 : -1);

/** نقطة بالمربعات من مركز البوابة: along على طول السور، وout نحو الخارج / A point in tiles from the gate's centre: along the wall, and out of the village */
export function gatePoint(gate: Opening, centre: Spot, along: number, out: number): Spot {
  const o = outwardOf(gate, centre) * out;
  return gate.horizontal ? { x: gate.x + along, z: gate.z + o } : { x: gate.x + o, z: gate.z - along };
}

/** بوابة المدينة: الرئيسية أمام واجهة المجمع، ثم الأقرب إليه، وعندها زاوية طريق / The city's gate: the main one the compound faces, then the nearest, with a road corner */
export function cityGate(gates: string[], centre: Spot): Opening | null {
  const far = (o: Opening) => Math.hypot(o.x - centre.x, o.z - centre.z);
  const behind = (o: Opening) => (o.horizontal && o.z < centre.z ? 0 : 1);
  return gateOpenings([...gates].sort()).filter((o) => o.main && Number.isInteger(o.x) && Number.isInteger(o.z)).sort((a, b) => behind(a) - behind(b) || far(a) - far(b))[0] ?? null;
}

/** موضع كشك واتجاهه ونوعه؛ kind ترتيب نوعه / A stall's place, heading and kind; kind is its index */
export interface StallSite extends Spot {
  yaw: number;
  kind: number;
}

/** عمق صفي الأكشاك وممرهما بالمربعات / The depth of the stall rows and their lane in tiles */
export const MARKET_DEPTH = 5;
/** مواضع الأكشاك: صفان متقابلان على جانبي الطريق [على طول السور، نحو الخارج]، كل كشك بين طريقين متفرعين / Stall places: two facing rows along both sides of the road [along the wall, outward], each stall between two branching roads */
const ROW = 0.94;
const PLACES: [number, number][] = [0.51, 1.5, 2.5, 3.5].flatMap((out): [number, number][] => [[ROW, out], [-ROW, out]]);
/** نقطة انتظار القوافل، ونصف عرض الكشك بالمربعات، وما يُترك بين وسطه ومحور الطريق / The caravans' waiting place, a stall's half width in tiles, and what is left between its middle and a road's axis */
export const WAITING: [number, number] = [0.95, 4.55];
const HALF = 0.28;
const CLEARANCE = 0.44;
/** مقدار انحراف الكشك عن موضعه واتجاهه / How far a stall strays from its place and heading */
const STRAY = 0.025;
const TWIST = 0.09;
/** أنواع الأكشاك الأربعة / The four stall kinds */
const KINDS = 4;

/** أكشاك السوق الصغير عند كل بوابة أخرى، وعمقه بالمربعات، وزواره / Stalls of the small market at every other gate, its depth in tiles, and its visitors */
const SMALL_STALLS = 4;
const SMALL_DEPTH = 3;
const SMALL_VISITORS = 2;

/** البوابات الرئيسية الأخرى، لكل منها سوق صغير / The other main gates, each with a small market */
export function otherGates(gates: string[], centre: Spot): Opening[] {
  const first = cityGate(gates, centre);
  return gateOpenings([...gates].sort()).filter((o) => o.main && Number.isInteger(o.x) && Number.isInteger(o.z) && !(first && o.x === first.x && o.z === first.z && o.horizontal === first.horizontal));
}

/** تخصص السوق الصغير حسب جهته، ثابت لا يتغير: محاصيل جنوبًا، وتمور شرقًا، ومواشٍ غربًا، وأدوات شمالًا / A small market's specialty by its side, never changing: crops south, dates east, livestock west, tools north */
export const specialtyOf = (gate: Opening, centre: Spot): number => (gate.horizontal ? (outwardOf(gate, centre) < 0 ? 0 : 3) : outwardOf(gate, centre) > 0 ? 1 : 2);

/**
 * مواضع الأكشاك من بذرة العالم والبوابة وحدهما، فلا تتغير بين تحديث وآخر؛ specialty سوق صغير بنوع واحد
 * Stall places from the world's seed and the gate alone, so they never move between refreshes; specialty makes a small market of one kind
 */
export function stallSites(seed: number, gate: Opening, centre: Spot, specialty?: number): StallSite[] {
  return PLACES.slice(0, specialty === undefined ? PLACES.length : SMALL_STALLS).map(([along, out], i) => {
    const stray = (n: number) => random(seed + gate.x * 31 + gate.z * 57 + i * 7 + n) * 2 - 1;
    const at = gatePoint(gate, centre, along + stray(1) * STRAY, out + stray(2) * STRAY);
    // واجهة الكشك نحو ممر البوابة / The stall faces the gate lane
    const lane = gatePoint(gate, centre, 0, out);
    return { ...at, yaw: Math.atan2(lane.x - at.x, lane.z - at.z) + stray(3) * TWIST, kind: specialty ?? (i + (i >> 2)) % KINDS };
  });
}

/** ما يحجب موضعًا: مربعات المباني والماء، وقطع الطرق والقنوات والأسوار / What blocks a place: building and water tiles, and road, canal and wall lines */
export interface Obstacles {
  tiles: ReadonlySet<string>;
  lines: readonly (readonly [Spot, Spot])[];
}

/** ساحة الاستقبال أمام البوابة وممرها الحجري: نصف العرض والعمق بالمربعات / The reception square before the gate and its stone lane: half width and depth in tiles */
const SQUARE: [number, number] = [0.68, 1.4];
const LANE: [number, number] = [0.42, MARKET_DEPTH];
/** نصف عرض الفسحة الخالية من النخيل أمام البوابة وعمقها، وعمق ممر النظر إليها / Half width and depth of the palm-free ground before the gate, and the depth of the view to it */
const OPEN: [number, number] = [3, MARKET_DEPTH];
const VIEW_DEPTH = 9;

/** مستطيل بين نقطتين / A rectangle between two points */
const between = (a: Spot, b: Spot) => ({ x0: Math.min(a.x, b.x), z0: Math.min(a.z, b.z), x1: Math.max(a.x, b.x), z1: Math.max(a.z, b.z) });

/** المرصوف بالحجر أمام البوابة / What is stone-paved before the gate */
export const gatePaving = (gate: Opening, centre: Spot, small = false): { x0: number; z0: number; x1: number; z1: number }[] =>
  [SQUARE, small ? [LANE[0], SMALL_DEPTH] : LANE].map(([half, depth]) => between(gatePoint(gate, centre, -half, -0.1), gatePoint(gate, centre, half, depth)));

/** المربعات التي لا يقف فيها نخيل أمام واجهة البوابة / Tiles where no palm stands before the gate's face */
export function gateView(gate: Opening, centre: Spot, small = false): string[] {
  const tiles: string[] = [];
  for (let out = 0; out < (small ? SMALL_DEPTH : VIEW_DEPTH); out++) {
    const half = small ? OPEN[0] - 1 : out < OPEN[1] ? OPEN[0] : 1;
    for (let along = -half; along < half; along++) {
      const p = gatePoint(gate, centre, along + 0.5, out + 0.5);
      tiles.push(tileKey(Math.floor(p.x), Math.floor(p.z)));
    }
  }
  return tiles;
}

/** هل الموضع خالٍ من المباني والماء ومن كل طريق وقناة وسور / Is a place clear of buildings, water, and every road, canal and wall */
export function isClear(at: Spot, obstacles: Obstacles): boolean {
  for (const dx of [-HALF, HALF]) for (const dz of [-HALF, HALF]) if (obstacles.tiles.has(tileKey(Math.floor(at.x + dx), Math.floor(at.z + dz)))) return false;
  return obstacles.lines.every(([a, b]) => distanceTo(at, a, b) >= CLEARANCE);
}

/** زوار السوق الخارجي الظاهرون / The outer market's visible visitors */
const VISITORS = 6;
/** وقوف البائع وراء طاولته والزائر أمامها، بالمربعات من وسط الكشك / Where a vendor stands behind the table and a visitor before it, in tiles from the stall's middle */
export const VENDOR_AT = 0.07;
export const BUYER_AT = 0.29;

/**
 * رحلات باعة الأكشاك الظاهرة ثم زوارها، ممن لا عمل لهم من السكان؛ من ساحة مجمع الحكم على الطريق إلى البوابة. بلا طريق لا رحلة
 * Trips of the visible stalls' vendors, then visitors, drawn from residents without work; from the compound's square along the road to the gate. No road, no trip
 */
export function marketTrips(state: GameState, links: ReadonlyMap<string, string[]>, gate: Opening, stalls: readonly StallSite[], idle: number, small = false): Commute[] {
  const visitors = small ? SMALL_VISITORS : VISITORS;
  const at = small ? `${gate.x},${gate.z}:` : '';
  const centre = state.settlement;
  const home = gatheringPlace(state);
  const corner = tileKey(gate.x, gate.z);
  // الطريق المحفوظ قد ينتهي قبل البوابة بمربع، عند ممر السور / The saved road may end a tile short of the gate, at the wall's strip
  const inner = gatePoint(gate, centre, 0, -1);
  const short = roadRoute(links, cornersOf(home), [], [tileKey(inner.x, inner.z)]);
  const way = roadRoute(links, cornersOf(home), [], [corner]) ?? (short && [...short, corner]);
  if (!way || !stalls.length) return [];
  return Array.from({ length: Math.min(Math.max(0, Math.floor(idle)), stalls.length + visitors) }, (_, i): Commute => {
    const visitor = i >= stalls.length;
    const stall = stalls[i % stalls.length];
    // البائع خلف طاولته، والزائر أمامها / The vendor stands behind the table, the visitor before it
    const off = visitor ? BUYER_AT : VENDOR_AT;
    const work = { x: stall.x + Math.sin(stall.yaw) * off, z: stall.z + Math.cos(stall.yaw) * off };
    const approach = Math.hypot(work.x - gate.x, work.z - gate.z);
    return {
      id: `${visitor ? 'visitor' : 'vendor'}:${at}${i}`, buildingUid: '', buildingId: '', trade: visitor ? 'visitor' : 'vendor', slot: visitor ? i - stalls.length : i,
      outside: true, market: true, hauls: false, home, work: { x: work.x - 0.5, z: work.z - 0.5 }, store: home, ...roundTrip(way, way.length - 1, approach),
    };
  });
}

/** رحلات أسواق البوابات كلها من السكان بلا عمل: الباعة أولًا في كل سوق، ثم الزوار / Every gate market's trips from residents without work: vendors in each market first, then visitors */
export function allMarketTrips(state: GameState, links: ReadonlyMap<string, string[]>, markets: readonly { gate: Opening; stalls: readonly StallSite[]; small: boolean }[], idle: number): Commute[] {
  const all = markets.flatMap((m) => marketTrips(state, links, m.gate, m.stalls, Infinity, m.small));
  return [...all.filter((t) => t.trade === 'vendor'), ...all.filter((t) => t.trade !== 'vendor')].slice(0, Math.max(0, Math.floor(idle)));
}

/** أضلاع الشبكة كقطع بين زاويتين / Grid edges as lines between two corners */
export const linesOf = (edges: Iterable<string>, shown: (x: number, z: number) => Spot = (x, z) => ({ x, z })): [Spot, Spot][] =>
  [...edges].map((e) => { const [[ax, az], [bx, bz]] = edgeCorners(e); return [shown(ax, az), shown(bx, bz)]; });

/** المسافة من نقطة إلى قطعة مستقيمة / The distance from a point to a line segment */
function distanceTo(p: Spot, a: Spot, b: Spot): number {
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
}

/** رقم ثابت من 0 إلى 1 لكل مدخل / A stable number from 0 to 1 per input */
function random(n: number): number {
  const s = Math.sin(n * 12.9898) * 43758.5453;
  return s - Math.floor(s);
}
