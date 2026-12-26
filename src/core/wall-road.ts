// مسؤولية الملف: الطريق المحيطي الذي ينشأ مع السور كمنطق نقي — يلاصق السور من الداخل، مجاني، ولا يتكرر عند إعادة الحساب
// File responsibility: the ring road that comes with the wall as pure logic — along the wall's inner side, free, and never doubled when recomputed

import { checkRoadEdge, connectedRoads, hasRoadAccess, isRoad, roadAt, tileEdges, tileKey } from './economy';
import { enclosedTiles } from './outskirts';
import { borderEdges, isRampart, isWallSpaced } from './wall-spacing';
import type { GameDefinitions, GameState, World } from './types';

/** بادئة معرف القطع المجانية؛ إزالتها لا تعيد موارد / The free pieces' id prefix; removing them refunds nothing */
export const WALL_ROAD = 'wallroad-';
export const isWallRoad = (piece: { uid: string }): boolean => piece.uid.startsWith(WALL_ROAD);

const split = (key: string) => key.split(',').map(Number) as [number, number];

/** أضلاع الأسوار والبوابات / The wall and gate edges */
export const rampartEdges = (state: GameState, defs: GameDefinitions): string[] => {
  const byId = new Map(defs.buildings.map((b) => [b.id, b]));
  return state.walls.filter((w) => isRampart(byId.get(w.buildingId))).map((w) => w.edge);
};

/** مسار الطريق داخل السور: السور المغلق يعطي حلقة كاملة، والمفتوح ما يوازي قطعه / The road's course inside the wall: a closed wall gives a full ring, an open one what runs beside its pieces */
export function wallRoadCourse(state: GameState, defs: GameDefinitions): string[] {
  const inside = enclosedTiles(state, defs);
  if (inside.size) {
    // ما يحيط به المسوَّر من كل جهة هو القرية، وما حولها ممر الطريق / Tiles with the enclosure on every side are the village; what surrounds them is the road's strip
    const core = new Set([...inside].filter((k) => {
      const [x, z] = split(k);
      return [-1, 0, 1].every((dz) => [-1, 0, 1].every((dx) => inside.has(tileKey(x + dx, z + dz))));
    }));
    return borderEdges(core);
  }
  const ramparts = new Set(rampartEdges(state, defs));
  const out: string[] = [];
  for (const edge of ramparts) {
    const flat = edge[0] === 'h';
    const [x, z] = split(edge.slice(2));
    const inward = flat ? (z > state.settlement.z ? -1 : 1) : x > state.settlement.x ? -1 : 1;
    const strip = flat ? [x, inward > 0 ? z : z - 1] : [inward > 0 ? x : x - 1, z];
    // مربع الركن له ضلعان من السور، والطريق يلتف قبله / A corner tile has two wall sides, and the road turns before it
    if (tileEdges(strip[0], strip[1]).filter((e) => ramparts.has(e)).length > 1) continue;
    out.push(flat ? `h:${x},${z + inward}` : `v:${x + inward},${z}`);
  }
  return out;
}

/** المباني التي يصلها طريق متصل / The buildings a joined road reaches */
export function reachedBuildings(state: GameState, now: number): Set<string> {
  const roads = connectedRoads(state, now, true);
  return new Set(state.buildings.filter((b) => hasRoadAccess(state, b.x, b.z, roads)).map((b) => b.uid));
}

/**
 * يرصف ما ينقص من طريق السور مجانًا ويزيل ما بقي من طريقه القديم المجاني، إلا إن كان مبنى يعتمد عليه فيبقى شارعًا داخليًا
 * Lays what is missing of the wall's road for free and lifts what remains of its old free road, unless a building depends on it, when it stays as an inner street
 */
export function layWallRoad(state: GameState, defs: GameDefinitions, world: World, now: number, seconds: number): GameState {
  const road = defs.buildings.find((b) => isRoad(b) && b.stage === defs.stages[0].id);
  if (!road || !isWallSpaced(defs)) return state;
  const course = wallRoadCourse(state, defs);
  const free = { ...road, cost: {} };
  const laid = course.filter((edge) => !roadAt(state, edge) && checkRoadEdge(defs, world, state, free, edge).ok);
  const next: GameState = laid.length
    ? { ...state, roads: [...state.roads, ...laid.map((edge) => ({ uid: `${WALL_ROAD}${edge}`, buildingId: road.id, edge, startedAt: now, completesAt: now + seconds * 1000 }))] }
    : state;
  const kept = new Set(course);
  const lifted = next.roads.filter((r) => !isWallRoad(r) || kept.has(r.edge));
  if (lifted.length === next.roads.length) return next;
  const without = { ...next, roads: lifted };
  const reached = reachedBuildings(without, now);
  return [...reachedBuildings(next, now)].every((uid) => reached.has(uid)) ? without : next;
}
