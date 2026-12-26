// مسؤولية الملف: رحلات العمال من بيانات القرية الفعلية — من مسكن المهنة (أو نقطة التجمع) على الطرق إلى المبنى، ثم إلى المخزن فالمسكن
// File responsibility: workers' trips from the village's real data — from their trade's home (or the gathering place) along the roads to the building, then to the store and home
//
// لا عامل بلا مبنى عامل وعدد حقيقي من staffingAt، ولا أحد خارج السور بلا طريق يصله. / No worker without an operating building and a real count from staffingAt, and nobody outside the wall without a road.

import type { Trip } from './day-cycle';
import { buildingStatus, connectedRoads, edgeBetween, edgeCorners, edgeTiles, isUnderConstruction, staffingAt, tileKey } from './economy';
import { enclosedTiles } from './outskirts';
import { isPublicHome } from './training';
import type { BuildingDef, GameDefinitions, GameState, PlacedBuilding } from './types';

/** أقصى عمال ظاهرين في المبنى الواحد / Most workers shown at one building */
export const MAX_SHOWN = 4;
/** المسافة من وسط المربع إلى زاوية طريقه / From a tile's middle to its road corner */
const DOORSTEP = 0.5;

type Spot = { x: number; z: number };

export interface Commute extends Trip {
  buildingUid: string;
  buildingId: string;
  home: Spot;
  work: Spot;
  store: Spot;
  /** المسافة من آخر زاوية إلى مكان العمل / From the last corner to the workplace */
  approach: number;
  /** زوايا الطريق ذهابًا، ثم عودةً إلى المخزن، ثم منه إلى المسكن / Road corners going out, then back to the store, then from it home */
  out: string[];
  back: string[];
  homeward: string[];
}

/** الزوايا المتصلة بكل زاوية عبر الطرق العاملة / The corners each corner links to along working roads */
export function roadLinks(edges: Iterable<string>): Map<string, string[]> {
  const links = new Map<string, string[]>();
  const link = (a: string, b: string) => links.set(a, [...(links.get(a) ?? []), b]);
  for (const edge of edges) {
    const [a, b] = edgeCorners(edge).map(([x, z]) => tileKey(x, z));
    link(a, b);
    link(b, a);
  }
  return links;
}

/** أقصر مسار على الطرق من زوايا البداية إلى زوايا أي مربع من الهدف أو زاوية منه (بحث بالعرض)، أو null / The shortest road path from the start corners to any target tile's corners, or a target corner (breadth-first), or null */
export function roadRoute(links: ReadonlyMap<string, string[]>, from: readonly string[], to: readonly Spot[], corners: readonly string[] = []): string[] | null {
  const goals = new Set([...to.flatMap(cornersOf), ...corners].filter((k) => links.has(k)));
  const queue = from.filter((k) => links.has(k));
  if (!goals.size || !queue.length) return null;
  const previous = new Map<string, string | null>(queue.map((k) => [k, null]));
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i];
    if (goals.has(at)) {
      const path = [at];
      for (let p = previous.get(at); p; p = previous.get(p)) path.unshift(p);
      return path;
    }
    for (const next of links.get(at) ?? []) {
      if (previous.has(next)) continue;
      previous.set(next, at);
      queue.push(next);
    }
  }
  return null;
}

/** زوايا مربع / A tile's corners */
export const cornersOf = (t: Spot): string[] => [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dz]) => tileKey(t.x + dx, t.z + dz));

/** ترتيب الزاوية التي يخرج عندها المسار من السور، أو -1 / The index of the corner where a path leaves the wall, or -1 */
export function crossingOf(path: readonly string[], inside: ReadonlySet<string>): number {
  const corner = (k: string) => { const [x, z] = k.split(',').map(Number); return { x, z }; };
  return path.findIndex((k, i) => i + 1 < path.length && edgeTiles(edgeBetween(corner(k), corner(path[i + 1]))).every(([x, z]) => !inside.has(tileKey(x, z))));
}

/** مربعات مجمع الحكم / The government compound's tiles */
export function compoundTiles(state: Pick<GameState, 'settlement'>): Spot[] {
  const { x, z, radius: r = 0 } = state.settlement;
  const out: Spot[] = [];
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) out.push({ x: x + dx, z: z + dz });
  return out;
}

/** نقطة التجمع أمام ساحة مجمع الحكم لمن لا مسكن لمهنته / The gathering place before the compound's square, for those whose trade has no home */
export const gatheringPlace = (state: Pick<GameState, 'settlement'>): Spot => ({ x: state.settlement.x, z: state.settlement.z - (state.settlement.radius ?? 0) });

/** المخزن الذي يستقبل إنتاج المبنى: الأكثر تخصصًا بها ثم الأقرب من المخازن العاملة، وإلا مجمع الحكم؛ أو null إن لم يُنتج / The store taking a building's output: the most specialised in it, then the nearest, of the operating ones, else the government compound; null when it produces nothing */
function storeFor(b: PlacedBuilding, def: BuildingDef, operating: PlacedBuilding[], byId: ReadonlyMap<string, BuildingDef>): PlacedBuilding | null {
  const outputs = Object.keys(def.production).filter((id) => def.production[id] > 0);
  const far = (s: Spot) => Math.hypot(s.x - b.x, s.z - b.z);
  const kinds = (s: PlacedBuilding) => Object.keys(byId.get(s.buildingId)!.storage).length;
  return operating.filter((s) => s.uid !== b.uid && outputs.some((id) => (byId.get(s.buildingId)?.storage[id] ?? 0) > 0)).sort((p, q) => kinds(p) - kinds(q) || far(p) - far(q))[0] ?? null;
}

/** الذهاب والعودة على الطريق نفسه؛ gate ترتيب زاوية البوابة عليه، أو -1 داخل السور / Going and returning the same way; gate is the gate corner's index on it, or -1 inside the wall */
export function roundTrip(way: string[], gate: number, approach: number): Pick<Commute, 'approach' | 'out' | 'back' | 'homeward' | 'toGate' | 'toWork' | 'backToGate' | 'toStore' | 'toHome'> {
  const whole = way.length - 1 + DOORSTEP + approach;
  const toGate = gate < 0 ? 0 : gate + DOORSTEP;
  const beyond = gate < 0 ? 0 : whole - toGate;
  return {
    approach, out: way, back: [...way].reverse(), homeward: [way[0]],
    toGate, toWork: whole - toGate, backToGate: beyond, toStore: way.length - 1 + approach - beyond, toHome: DOORSTEP,
  };
}

/** عمال كل قطعة غابة تُقطع / Workers at each parcel being cleared */
const CLEARERS = 3;

/**
 * رحلات قاطعي الغابة: من الساحة على الطريق إلى أقرب زاوية خارج السور، ثم مشيًا إلى القطعة؛ ولا تظهر إن حال السور بينهما
 * Forest clearers' trips: from the square along the road to the nearest corner outside the wall, then on foot to the parcel; none when the wall stands between
 */
export function clearingTrips(state: GameState, defs: GameDefinitions, now: number): Commute[] {
  const running = (state.clearings ?? []).filter((c) => now < c.completesAt);
  if (!running.length) return [];
  const links = roadLinks(connectedRoads(state, now));
  const inside = enclosedTiles(state, defs);
  const home = gatheringPlace(state);
  const spot = (k: string): Spot => { const [x, z] = k.split(',').map(Number); return { x, z }; };
  const beyondWall = [...links.keys()].map(spot).filter((c) => [[0, 0], [-1, 0], [0, -1], [-1, -1]].every(([dx, dz]) => !inside.has(tileKey(c.x + dx, c.z + dz))));
  return running.flatMap((c) => {
    const work = spot(c.tiles[Math.floor(c.tiles.length / 2)]);
    const middle = { x: work.x + 0.5, z: work.z + 0.5 };
    const far = (p: Spot) => Math.hypot(p.x - middle.x, p.z - middle.z);
    const from = beyondWall.sort((a, b) => far(a) - far(b))[0];
    if (!from) return [];
    const approach = far(from);
    const steps = Math.ceil(approach * 4);
    for (let i = 0; i <= steps; i++) if (inside.has(tileKey(Math.floor(from.x + ((middle.x - from.x) * i) / steps), Math.floor(from.z + ((middle.z - from.z) * i) / steps)))) return [];
    const way = roadRoute(links, cornersOf(home), [], [tileKey(from.x, from.z)]);
    if (!way) return [];
    const gate = inside.size ? crossingOf(way, inside) : -1;
    if (inside.size && gate < 0) return [];
    return Array.from({ length: CLEARERS }, (_, slot): Commute => ({
      id: `clear:${c.uid}:${slot}`, buildingUid: '', buildingId: '', trade: 'carpenter', slot, outside: gate >= 0, market: false, hauls: false, home, work, store: home, ...roundTrip(way, gate, approach),
    }));
  });
}

/** رحلات كل العمال الفعليين الآن / Every real worker's trip now */
export function commutes(state: GameState, defs: GameDefinitions, now: number): Commute[] {
  const byId = new Map(defs.buildings.map((b) => [b.id, b]));
  const crew = staffingAt(state, defs, now);
  const links = roadLinks(connectedRoads(state, now));
  const inside = enclosedTiles(state, defs);
  const operating = state.buildings.filter((b) => buildingStatus(b, state, defs, now).kind === 'operating');
  const homes = state.buildings.filter((b) => byId.get(b.buildingId)?.housing && !isUnderConstruction(b, now));
  const out: Commute[] = [];
  for (const b of operating) {
    const def = byId.get(b.buildingId)!;
    const staff = def.workers > 0 && def.profession ? (crew.get(b.uid)?.assigned ?? 0) : 0;
    if (staff <= 0) continue;
    const outside = inside.size > 0 && !inside.has(tileKey(b.x, b.z));
    const own = homes.filter((h) => byId.get(h.buildingId)!.profession === def.profession);
    // المدرب يخرج من مسكنه العام حين لا سكن لمهنته / A trained worker sets out from a public home when their trade has no housing
    const lodgings = own.length ? own : homes.filter((h) => isPublicHome(byId.get(h.buildingId)!, defs));
    const store = storeFor(b, def, operating, byId);
    const produces = Object.values(def.production).some((n) => n > 0) && !Object.keys(def.storage).length;
    for (let slot = 0; slot < Math.min(MAX_SHOWN, Math.ceil(staff)); slot++) {
      const home: Spot = lodgings.length ? lodgings[slot % lodgings.length] : gatheringPlace(state);
      const way = roadRoute(links, cornersOf(home), [b]);
      if (!way && outside) continue;
      const route = way ?? [];
      const crossing = outside ? crossingOf(route, inside) : -1;
      if (outside && crossing < 0) continue;
      // العودة على الطريق نفسه حتى البوابة، ثم إلى المخزن فالمسكن / Back the same way to the gate, then to the store and home
      const returning = [...route].reverse();
      const entry = outside ? route[crossing] : returning[0];
      const target = store ? [store] : compoundTiles(state);
      const toStore = entry ? roadRoute(links, [entry], target) : null;
      const back = outside ? [...returning.slice(0, returning.indexOf(entry)), ...(toStore ?? [entry])] : (toStore ?? returning.slice(0, 1));
      const last = back.at(-1);
      const homeward = last ? (roadRoute(links, [last], [home]) ?? []) : [];
      const beyond = outside ? route.length - 1 - crossing + DOORSTEP : 0;
      const whole = route.length ? route.length - 1 + 2 * DOORSTEP : 0;
      out.push({
        id: `${b.uid}:${slot}`, buildingUid: b.uid, buildingId: b.buildingId, trade: def.profession!, slot, outside,
        market: b.buildingId === defs.world.marketBuilding, hauls: produces && slot === 0 && staff >= 2 && !!toStore,
        home: { x: home.x, z: home.z }, work: { x: b.x, z: b.z }, store: store ? { x: store.x, z: store.z } : gatheringPlace(state), approach: DOORSTEP,
        out: route, back, homeward,
        toGate: outside ? whole - beyond : 0, toWork: outside ? beyond : whole, backToGate: beyond,
        toStore: back.length ? back.length - 1 + (outside ? 0 : DOORSTEP) - (outside ? beyond - DOORSTEP : 0) : 0,
        toHome: homeward.length ? homeward.length - 1 + DOORSTEP : 0,
      });
    }
  }
  return out;
}
