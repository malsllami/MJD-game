// مسؤولية الملف: حماية الطرق المتصلة كمنطق نقي — لا تُهدم قطعة يعتمد عليها مبنى أو بوابة، وما ينقطع بالنقل أو التوسع يُنشأ له طريق بديل
// File responsibility: guarding joined roads as pure logic — no piece a building or gate relies on is demolished, and whatever moving or growth cuts gets an alternative road

import { autoRoadPath, connectedRoads, edgeCorners, isRoad, roadAt, tileKey } from './economy';
import { reachedBuildings } from './wall-road';
import type { GameDefinitions, GameState, PlacedRoad, World } from './types';

/** هل يصل طريق متصل إلى بوابة؟ / Does a joined road reach a gate? */
function reachesGate(state: GameState, defs: GameDefinitions, now: number): boolean {
  const gates = new Set(defs.buildings.filter((b) => b.model === 'gate').map((b) => b.id));
  const joined = new Set([...connectedRoads(state, now, true)].flatMap((e) => edgeCorners(e).map(([x, z]) => tileKey(x, z))));
  return state.walls.some((w) => gates.has(w.buildingId) && edgeCorners(w.edge).some(([x, z]) => joined.has(tileKey(x, z))));
}

/** يفصل ما يمكن هدمه عما يصل مبنى أو بوابة بالمدينة؛ الأسوار والقنوات لا تُمنع / Splits what may be demolished from what joins a building or gate to the city; walls and canals are never held back */
export function guardRoads(state: GameState, defs: GameDefinitions, edges: readonly string[], now: number): { free: string[]; needed: string[] } {
  const reached = reachedBuildings(state, now);
  const gate = reachesGate(state, defs, now);
  const free: string[] = [];
  const needed: string[] = [];
  let left = state;
  for (const edge of edges) {
    if (!roadAt(left, edge)) {
      free.push(edge);
      continue;
    }
    const without = { ...left, roads: left.roads.filter((r) => r.edge !== edge) };
    const still = reachedBuildings(without, now);
    if ([...reached].every((uid) => still.has(uid)) && (!gate || reachesGate(without, defs, now))) {
      free.push(edge);
      left = without;
    } else needed.push(edge);
  }
  return { free, needed };
}

/**
 * يصل كل مبنى انقطع طريقه بأقصر طريق بديل مكتمل فورًا، دون العودة إلى المواضع avoid؛ أو null إن لم يوجد مسار لأحدها
 * Joins every building that lost its road by the shortest alternative, finished at once, never going back over avoid; null when one has no way
 */
export function layDetours(before: GameState, after: GameState, defs: GameDefinitions, world: World, now: number, avoid: ReadonlySet<string>): { state: GameState; edges: string[]; cost: Record<string, number> } | null {
  const had = reachedBuildings(before, now);
  const road = defs.buildings.find((b) => isRoad(b) && b.stage === defs.stages[0].id);
  const edges: string[] = [];
  let state = after;
  for (const b of after.buildings) {
    if (!had.has(b.uid) || reachedBuildings(state, now).has(b.uid)) continue;
    const path = road && autoRoadPath(defs, world, state, road, b, now, avoid);
    if (!road || !path) return null;
    edges.push(...path);
    state = { ...state, roads: [...state.roads, ...path.map((edge): PlacedRoad => ({ uid: `detour-${now.toString(36)}-${edge}`, buildingId: road.id, edge, startedAt: now, completesAt: now }))] };
  }
  const cost = Object.fromEntries(Object.entries(edges.length ? road!.cost : {}).map(([id, n]) => [id, n * edges.length]));
  return { state, edges, cost };
}
