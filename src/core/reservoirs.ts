// مسؤولية الملف: المسطحات المائية كمنطق نقي — كل بركة داخل أرض الدولة تصلها قناة إلى ماء المدينة تزيد إنتاج الماء بقدر مساحتها
// File responsibility: water bodies as pure logic — every pond on the nation's land joined by a canal to the city's water adds to its output by its size

import { checkWallEdge, edgeBetween, edgeCorners, isSettlementTile, edgeTiles, isUnderConstruction, tileKey } from './economy';
import { isCanal } from './irrigation';
import type { GameDefinitions, GameState, World } from './types';

export interface Reservoir {
  tiles: string[];
  /** قناة مكتملة تصله ببئر القرية أو ببيت / A finished canal joins it to the village well or to a home */
  joined: boolean;
  /** ما ينتجه من الماء في الدقيقة حين يوصل / The water it gives per minute once joined */
  perMinute: number;
}

const split = (key: string) => key.split(',').map(Number) as [number, number];
const cornersOf = (tiles: readonly string[]): string[] => tiles.flatMap((k) => {
  const [x, z] = split(k);
  return [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dz]) => tileKey(x + dx, z + dz));
});

/** المورد الذي تعطيه الآبار هو ما تعطيه المسطحات / The resource wells give is what water bodies give */
export const waterResource = (defs: GameDefinitions): string | undefined => Object.keys(defs.buildings.find((b) => b.model === 'well')?.production ?? {})[0];

/** يجمع مربعات الماء المتلاصقة في مسطحات / Groups touching water tiles into bodies */
function bodies(ponds: readonly string[]): string[][] {
  const left = new Set(ponds);
  const out: string[][] = [];
  for (const first of ponds) {
    if (!left.delete(first)) continue;
    const body = [first];
    for (let i = 0; i < body.length; i++) {
      const [x, z] = split(body[i]);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const next = tileKey(x + dx, z + dz);
        if (left.delete(next)) body.push(next);
      }
    }
    out.push(body);
  }
  return out;
}

/** مسطحات الدولة وحال كل منها؛ ما هو خارج الحدود من البركة لا يُحسب / The nation's water bodies and each one's state; a pond's tiles past the border do not count */
export function reservoirs(state: GameState, defs: GameDefinitions, now: number): Reservoir[] {
  if (!state.ponds?.length) return [];
  const byId = new Map(defs.buildings.map((b) => [b.id, b]));
  const links = new Map<string, string[]>();
  for (const w of state.walls) {
    if (!isCanal(byId.get(w.buildingId)) || isUnderConstruction(w, now)) continue;
    const [a, b] = edgeCorners(w.edge).map(([x, z]) => tileKey(x, z));
    links.set(a, [...(links.get(a) ?? []), b]);
    links.set(b, [...(links.get(b) ?? []), a]);
  }
  const homes = state.buildings.filter((b) => byId.get(b.buildingId)?.housing && !isUnderConstruction(b, now)).map((b) => tileKey(b.x, b.z));
  const city = new Set(cornersOf([...(state.springs ?? []), ...homes]));
  return bodies(state.ponds).map((tiles) => {
    const queue = cornersOf(tiles).filter((k) => links.has(k));
    const seen = new Set(queue);
    let joined = false;
    for (let i = 0; i < queue.length && !joined; i++) {
      joined = city.has(queue[i]);
      for (const next of links.get(queue[i]) ?? []) if (!seen.has(next)) seen.add(next), queue.push(next);
    }
    return { tiles, joined, perMinute: tiles.length * defs.world.pondWaterPerTile };
  });
}

/**
 * أقصر قناة تصل المسطح بماء المدينة (بئرها أو بيت أو قناة متصلة بهما)، مرتبة من الماء؛ أو null إن تعذر
 * The shortest canal joining a body to the city's water (its well, a home, or a canal joined to them), ordered from the water; null when there is no way
 */
export function linkToCity(state: GameState, defs: GameDefinitions, world: World, body: Reservoir, now: number): string[] | null {
  const canal = defs.buildings.find(isCanal);
  if (!canal) return null;
  const byId = new Map(defs.buildings.map((b) => [b.id, b]));
  const goal = new Set(cornersOf([...(state.springs ?? []), ...state.buildings.filter((b) => byId.get(b.buildingId)?.housing).map((b) => tileKey(b.x, b.z))]));
  // القنوات المتصلة بالمدينة هدف أيضًا / Canals joined to the city are a goal too
  const canals = state.walls.filter((w) => isCanal(byId.get(w.buildingId))).map((w) => edgeCorners(w.edge).map(([x, z]) => tileKey(x, z)));
  for (let grew = true; grew;) {
    grew = false;
    for (const [a, b] of canals) if (goal.has(a) !== goal.has(b)) goal.add(a), goal.add(b), (grew = true);
  }
  const rich = { ...state, resources: Object.fromEntries(defs.resources.map((r) => [r.id, 1e12])) };
  const taken = new Set([...state.roads, ...state.walls].map((e) => e.edge));
  const from = new Map<string, string | null>(cornersOf(body.tiles).map((k) => [k, null]));
  const queue = [...from.keys()];
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i];
    if (goal.has(at)) {
      const path: string[] = [];
      for (let k = at, prev = from.get(k); prev; k = prev, prev = from.get(k)) path.unshift(edgeBetween({ x: split(prev)[0], z: split(prev)[1] }, { x: split(k)[0], z: split(k)[1] }));
      return path;
    }
    const [x, z] = split(at);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = tileKey(x + dx, z + dz);
      const edge = edgeBetween({ x, z }, { x: x + dx, z: z + dz });
      if (from.has(next) || taken.has(edge) || edgeTiles(edge).some(([tx, tz]) => isSettlementTile(state, tx, tz)) || !checkWallEdge(defs, world, rich, canal, edge, now).ok) continue;
      from.set(next, at);
      queue.push(next);
    }
  }
  return null;
}

/** الماء الذي تعطيه المسطحات الموصولة في الدقيقة / The water joined bodies give per minute */
export const reservoirWater = (state: GameState, defs: GameDefinitions, now: number): number =>
  reservoirs(state, defs, now).reduce((sum, r) => sum + (r.joined ? r.perMinute : 0), 0);
