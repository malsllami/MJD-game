// مسؤولية الملف: حامية المدينة كمنطق نقي — توزيع الجنود الفعليين: حارسان لكل بوابة، ورماة على الأبراج، ودوريات مشاة اثنين اثنين
// تجوب الشوارع وما أمام البوابات فقط، تظهر كل مدة وتنشط ليلًا؛ والباقون في الثكنة. عرض فقط بلا أثر على الاقتصاد
// File responsibility: the city's garrison as pure logic — posting the real soldiers: two guards per gate, archers on the towers, and infantry patrols
// two by two along the streets and before the gates only, appearing every so often and busier at night; the rest stay in the barracks. Display only, no economic effect

import { cornersOf, gatheringPlace, roadRoute } from './commute';
import type { DayHours } from './day-cycle';
import { edgeCorners, tileKey } from './economy';
import { cityGate, gatePoint, otherGates, type Opening, type Spot } from './gate-plan';
import { governmentLevel } from './levels';
import { marketGateEdges } from './main-gates';
import { watchTowers } from './outer-guard';
import type { GameDefinitions, GameState, PlacedBuilding } from './types';

/** معرفات الأنواع في الشيت؛ والحارس أدنى رتبة / The types' ids in the sheet; the guard is the lowest rank */
export const INFANTRY = 'infantry';
export const ARCHER = 'archer';
const PER_GATE = 2;
/** أكثر الدوريات ظهورًا / The most patrols shown */
const MAX_PATROLS = 8;

/** توزيع الجيش بالأعداد / The army's posting in numbers */
export interface Posting {
  /** حراس البوابات، وما تحتاجه كلها / Gate guards, and what all gates need */
  guards: number;
  guardsNeeded: number;
  /** متطوعون يسدون ما نقص من الحراس / Volunteers filling in for missing guards */
  civil: number;
  /** رماة الأبراج، وعدد مواضعهم / Tower archers, and how many places there are */
  archers: number;
  archersNeeded: number;
  /** دوريات من اثنين / Patrols of two */
  patrols: number;
  /** من يبقى في الثكنة / Those staying in the barracks */
  reserve: number;
}

/** يوزع الجيش على البوابات والأبراج والدوريات، والمتطوعون في نوبتهم يسدون نقص البوابات / Posts the army to gates, towers and patrols, volunteers on shift filling the gates' gaps */
export function postingOf(state: Pick<GameState, 'army'>, defs: GameDefinitions, gates: number, corners: number, volunteersOnDuty = 0, outposts = 0): Posting {
  const army = state.army ?? {};
  const guardsNeeded = gates * PER_GATE;
  const archersNeeded = gates * PER_GATE + corners + outposts;
  const guards = Math.min(army[defs.soldierTypes[0]?.id ?? ''] ?? 0, guardsNeeded);
  const archers = Math.min(army[ARCHER] ?? 0, archersNeeded);
  const patrols = Math.min(MAX_PATROLS, Math.floor((army[INFANTRY] ?? 0) / 2));
  const all = Object.values(army).reduce((a, n) => a + n, 0);
  return { guards, guardsNeeded, civil: Math.min(volunteersOnDuty, guardsNeeded - guards), archers, archersNeeded, patrols, reserve: all - guards - archers - patrols * 2 };
}

/** زوايا السور التي يتغير عندها اتجاهه / Wall corners where its direction turns */
function turningCorners(edges: readonly string[]): string[] {
  const dirs = new Map<string, Set<string>>();
  for (const e of edges) {
    for (const [x, z] of edgeCorners(e)) {
      const k = tileKey(x, z);
      dirs.set(k, (dirs.get(k) ?? new Set()).add(e[0]));
    }
  }
  return [...dirs].filter(([, d]) => d.size > 1).map(([k]) => k).sort();
}

/** أقل مسافة بين برجين بالمربعات / The least distance between two towers, in tiles */
const TOWER_EVERY = 3;

/** مواضع أبراج السور على زواياه / Where the wall's corner towers stand */
export function towerCorners(edges: readonly string[]): Spot[] {
  const picked: Spot[] = [];
  for (const c of turningCorners(edges)) {
    const [x, z] = c.split(',').map(Number);
    if (!picked.some((p) => Math.max(Math.abs(p.x - x), Math.abs(p.z - z)) < TOWER_EVERY)) picked.push({ x, z });
  }
  return picked;
}

/** مواضع الحراسة في المدينة الآن: البوابات الرئيسية وأبراج الزوايا؛ والسور الأول بلا أبراج / The city's guard posts now: main gates and corner towers; the first wall has none */
export function postsIn(state: GameState, defs: GameDefinitions, now: number): { gates: number; corners: number; towers: Spot[]; outposts: PlacedBuilding[] } {
  const walls = new Set(defs.buildings.filter((b) => b.model === 'wall').map((b) => b.id));
  const edges = state.walls.filter((w) => walls.has(w.buildingId) && w.completesAt <= now).map((w) => w.edge).sort();
  const gates = marketGateEdges(state, defs);
  const towered = (governmentLevel(defs, state).wallStyle ?? 'stakes') !== 'stakes';
  const towers = towered ? towerCorners(edges) : [];
  return { gates: (cityGate(gates, state.settlement) ? 1 : 0) + otherGates(gates, state.settlement).length, corners: towers.length, towers, outposts: watchTowers(state, defs, now) };
}

// ===== الدوريات / Patrols =====

/** نقطة على مسار دورية؛ والطريق يُرسم بزواياه الظاهرة / A point on a patrol's way; roads are drawn at their shown corners */
export interface Waypoint extends Spot {
  road: boolean;
}

export interface Patrol {
  id: string;
  way: Waypoint[];
  /** بُعد كل نقطة عن أول المسار بالمربعات / Each point's distance from the way's start, in tiles */
  marks: number[];
  /** ساعات الخروج / The hours it sets out */
  starts: number[];
  /** البوابة التي يعبرها، ومتى يعبرها على المسار / The gate it crosses, and where along the way */
  gate: Opening | null;
  crossings: number[];
}

/** استراحة ما بين جولتين بالساعات: طويلة نهارًا وقصيرة ليلًا / The rest between two rounds in hours: long by day, short at night */
const DAY_REST = 4;
const NIGHT_REST = 0.5;
/** تفاوت خروج الدوريات بالساعات / How the patrols' first rounds are spread, in hours */
const SPREAD = 0.7;

const isNight = (hour: number, hours: DayHours): boolean => hour < hours.gateOpen || hour >= hours.gateClose;

/** ساعات الخروج في اليوم؛ وآخر جولة قد تمتد بعد منتصف الليل دون أن تلحق بأول جولة / The day's starting hours; the last round may run past midnight without meeting the first */
export function roundStarts(order: number, length: number, hours: DayHours): number[] {
  const first = (order * SPREAD) % 3;
  const starts: number[] = [];
  for (let t = first; t < 24 && t + length <= 24 + first;) {
    starts.push(t);
    t += length;
    t += isNight(t % 24, hours) ? NIGHT_REST : DAY_REST;
  }
  return starts;
}

/** بُعد الدورية على مسارها الآن، أو null وهي في الثكنة / How far along its way a patrol is now, or null while in the barracks */
export function patrolAt(patrol: Patrol, hour: number, pace: number): number | null {
  const length = patrol.marks[patrol.marks.length - 1];
  for (const start of patrol.starts) {
    for (const h of [hour, hour + 24]) {
      const d = (h - start) * pace;
      if (d >= 0 && d < length) return d;
    }
  }
  return null;
}

/** القطعة التي عليها الدورية ونسبتها فيها / The stretch a patrol is on, and how far through it */
export function stretchAt(patrol: Patrol, d: number): { from: Waypoint; to: Waypoint; t: number } {
  const { way, marks } = patrol;
  let i = 0;
  while (i < marks.length - 2 && marks[i + 1] <= d) i++;
  return { from: way[i], to: way[i + 1], t: Math.min(1, Math.max(0, (d - marks[i]) / (marks[i + 1] - marks[i]))) };
}

/** زوايا جولة الشارع قبل العودة / A street round's corners before turning back */
const STREET_STEPS = 9;
/** مسار الدورية أمام البوابة: بُعدها عن السور بين صفي الأكشاك، ومداها على جانبيها، بالمربعات / The way before a gate: its distance from the wall, between the stall rows, and its reach to each side, in tiles */
const BEFORE_GATE = 1;
const REACH = 3;
const REACH_STEP = 0.5;
/** أبعد ما يُعد عبورًا للبوابة بالمربعات / How near counts as crossing the gate, in tiles */
export const CROSSING = 0.4;

interface Ground {
  /** الطرق داخل السور، ثم كل الطرق / Roads inside the wall, then every road */
  streets: ReadonlyMap<string, string[]>;
  links: ReadonlyMap<string, string[]>;
  gates: readonly Opening[];
  /** مربعات المباني والماء / Building and water tiles */
  blocked: ReadonlySet<string>;
  /** فتحة الحراسة على طول السور بالمربعات / The wicket's place along the wall, in tiles */
  wicket: number;
  seed: number;
}

const onRoad = (key: string): Waypoint => {
  const [x, z] = key.split(',').map(Number);
  return { x, z, road: true };
};

/** أبعد ما يصله المسار على جانب قبل مبنى أو ماء / How far the way reaches on one side before a building or water */
function reachOf(gate: Opening, centre: Spot, side: number, blocked: ReadonlySet<string>): number {
  let reach = 0;
  for (let r = REACH_STEP; r <= REACH; r += REACH_STEP) {
    const p = gatePoint(gate, centre, side * r, BEFORE_GATE);
    if ([-0.1, 0.1].some((dx) => [-0.1, 0.1].some((dz) => blocked.has(tileKey(Math.floor(p.x + dx), Math.floor(p.z + dz)))))) break;
    reach = r;
  }
  return reach;
}

/**
 * الدوريات من المشاة الفعليين: كل اثنين دورية، واحدة في الشوارع، ثم حول برج مراقبة إن وُجد، ثم أمام بوابة، وهكذا؛ من الثكنة وإليها. بلا طريق لا دورية
 * Patrols from the real infantry: every two make one — in the streets, then around a watch tower if any, then before a gate, and so on — from the barracks and back. No road, no patrol
 */
export function patrolsOf(state: GameState, defs: GameDefinitions, ground: Ground, hours: DayHours, pace: number, now: number): Patrol[] {
  const { patrols } = postingOf(state, defs, ground.gates.length, 0);
  if (!patrols) return [];
  const base = state.buildings.find((b) => b.buildingId === defs.world.barracksBuilding && b.completesAt <= now) ?? gatheringPlace(state);
  const doors = cornersOf(base);
  const outposts = watchTowers(state, defs, now);
  const beats = ['streets', ...(outposts.length ? ['outpost'] : []), ...(ground.gates.length ? ['gate'] : [])];
  const out: Patrol[] = [];
  for (let i = 0; i < patrols; i++) {
    const [beat, round] = [beats[i % beats.length], Math.floor(i / beats.length)];
    const gate = beat === 'gate' ? ground.gates[round % ground.gates.length] : null;
    const watched = beat === 'outpost' ? aroundOutpost(state, outposts[round % outposts.length], doors, ground) : null;
    const way = gate ? beforeGate(state, gate, doors, ground) : watched ?? throughStreets(base, doors, ground, i);
    if (!way || way.length < 2) continue;
    const marks = [0];
    for (let k = 1; k < way.length; k++) marks.push(marks[k - 1] + Math.hypot(way[k].x - way[k - 1].x, way[k].z - way[k - 1].z));
    const wickets = ground.gates.map((g) => gatePoint(g, state.settlement, ground.wicket, 0));
    const crossings = way.flatMap((p, k) => (!p.road && wickets.some((w) => w.x === p.x && w.z === p.z) ? [marks[k]] : []));
    out.push({ id: `patrol:${i}`, way, marks, starts: roundStarts(i, marks[marks.length - 1] / pace, hours), gate, crossings });
  }
  return out;
}

/** من الثكنة إلى البوابة، فالمشي أمامها يمينًا ويسارًا، ثم العودة / From the barracks to the gate, back and forth before it, then home */
function beforeGate(state: GameState, gate: Opening, doors: string[], { links, blocked, wicket }: Ground): Waypoint[] | null {
  const road = roadRoute(links, doors, [], [tileKey(gate.x, gate.z)])?.map(onRoad);
  if (!road) return null;
  const centre = state.settlement;
  const at = (along: number, out: number): Waypoint => ({ ...gatePoint(gate, centre, along, out), road: false });
  const [right, left] = [1, -1].map((side) => side * reachOf(gate, centre, side, blocked));
  const inward = road.slice(0, -1);
  if (!inward.length) return null;
  // نقطة واحدة في الفتحة تكفي للعبور، ثم المدى مرتين / One point in the opening is enough to cross, then the reach twice over
  const beat = [at(right, BEFORE_GATE), at(left, BEFORE_GATE), at(right, BEFORE_GATE), at(left, BEFORE_GATE)].filter((_, i) => right || left || !i);
  return distinct([...inward, at(wicket, 0), at(wicket, BEFORE_GATE), ...beat, at(wicket, BEFORE_GATE), at(wicket, 0), ...[...inward].reverse()]);
}

/** من الثكنة عبر البوابة إلى برج المراقبة، فالدوران حول مربعه مرتين، ثم العودة؛ والضلع الذي عليه سور أو قناة يردها / From the barracks through the gate to the watch tower, twice around its tile, then home; an edge with a wall or canal turns it back */
function aroundOutpost(state: GameState, tower: Spot, doors: string[], { links, gates, wicket }: Ground): Waypoint[] | null {
  const road = roadRoute(links, doors, [tower]);
  if (!road) return null;
  const openings = new Map(gates.map((g) => [tileKey(g.x, g.z), g]));
  // البوابة تُعبر من فتحة الحراسة، فتصلح ليلًا / The gate is crossed by the wicket, so it works at night
  const there = road.map((k): Waypoint => {
    const gate = openings.get(k);
    return gate ? { ...gatePoint(gate, state.settlement, wicket, 0), road: false } : onRoad(k);
  });
  const ring = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([dx, dz]): Waypoint => ({ x: tower.x + dx, z: tower.z + dz, road: false }));
  const sides = [`h:${tower.x},${tower.z}`, `v:${tower.x + 1},${tower.z}`, `h:${tower.x},${tower.z + 1}`, `v:${tower.x},${tower.z}`];
  const taken = new Set(state.walls.map((w) => w.edge));
  const first = ring.findIndex((p) => tileKey(p.x, p.z) === road[road.length - 1]);
  const beat: Waypoint[] = [];
  let [at, step] = [first, 1];
  for (let i = 0; i < ring.length * 2; i++) {
    const side = (s: number) => sides[s > 0 ? at : (at + 3) % 4];
    if (taken.has(side(step))) step = -step;
    if (taken.has(side(step))) break;
    at = (at + step + 4) % 4;
    beat.push(ring[at]);
  }
  // العودة إلى حيث الطريق ولو توقفت الجولة عند زاوية أخرى / Back to the road even when the round stopped at another corner
  while (at !== first && beat.length) {
    const back = beat.lastIndexOf(ring[first]);
    beat.push(...beat.slice(back + 1, -1).reverse(), ring[first]);
    at = first;
  }
  return distinct([...there, ...beat, ...[...there].reverse()]);
}

/** جولة ثابتة في الشوارع لا ترتد إلا عند طريق مسدود، ثم أقصر طريق إلى الثكنة / A fixed round of the streets turning back only at a dead end, then the shortest way to the barracks */
function throughStreets(base: Spot, doors: string[], { streets, seed }: Ground, order: number): Waypoint[] | null {
  const start = doors.find((k) => streets.get(k)?.length);
  if (!start) return null;
  const path = [start];
  for (let i = 0; i < STREET_STEPS; i++) {
    const at = path[path.length - 1];
    const next = [...(streets.get(at) ?? [])].sort();
    const fresh = next.filter((k) => !path.includes(k));
    const forward = fresh.length ? fresh : next.filter((k) => k !== path[path.length - 2]);
    const list = forward.length ? forward : next;
    path.push(list[Math.floor(chance(seed + order * 97 + i * 13) * list.length)]);
  }
  const home = roadRoute(streets, [path[path.length - 1]], [base], [start]) ?? [...path].reverse();
  return distinct([...path, ...home.slice(1)].map(onRoad));
}

/** بلا نقطتين متتاليتين في موضع واحد / Without two points in a row at one place */
const distinct = (way: Waypoint[]): Waypoint[] => way.filter((p, i) => !i || p.x !== way[i - 1].x || p.z !== way[i - 1].z);

/** رقم ثابت من 0 إلى 1 / A stable number from 0 to 1 */
const chance = (n: number): number => {
  const s = Math.sin(n * 12.9898) * 43758.5453;
  return s - Math.floor(s);
};
