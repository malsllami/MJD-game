// مسؤولية الملف: حماية الطرق المتصلة كمنطق نقي — لا تُهدم قطعة يعتمد عليها مبنى أو بوابة، وما ينقطع بالنقل أو التوسع يُختار له أفضل طريق بديل صالح
// File responsibility: guarding joined roads as pure logic — no piece a building or gate relies on is demolished, and whatever moving or growth cuts gets the best valid alternative

import { connectedRoads, edgeBetween, edgeCorners, isRoad, roadAt, roadPassage, tileEdges, tileKey } from './economy';
import { reachedBuildings } from './wall-road';
import type { BuildingDef, GameDefinitions, GameState, PlacedRoad, World } from './types';

export const GATE = 'gate:';
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const cornersOf = (edge: string): string[] => edgeCorners(edge).map(([x, z]) => tileKey(x, z));

/** زوايا البوابة وما يليها نحو المركز، حيث يصلها الطريق عبر ممر السور / A gate's corners and the ones past them toward the centre, where the road meets it across the wall's strip */
export function gateCorners(state: GameState, edge: string): string[] {
  const inward = (at: number, centre: number) => (at > centre ? -1 : 1);
  return edgeCorners(edge).flatMap(([x, z]) => [tileKey(x, z), edge[0] === 'h' ? tileKey(x, z + inward(z, state.settlement.z)) : tileKey(x + inward(x, state.settlement.x), z)]);
}

const gatesOf = (state: GameState, defs: GameDefinitions): PlacedRoad[] => {
  const ids = new Set(defs.buildings.filter((b) => b.model === 'gate').map((b) => b.id));
  return state.walls.filter((w) => ids.has(w.buildingId));
};

/** كل ما يصله طريق متصل بالمدينة: معرفات المباني، والبوابات ببادئتها / Everything a joined road links to the city: building ids, and gates with their prefix */
export function joinedPlaces(state: GameState, defs: GameDefinitions, now: number): Set<string> {
  const out = reachedBuildings(state, now);
  const joined = new Set([...connectedRoads(state, now, true)].flatMap(cornersOf));
  for (const g of gatesOf(state, defs)) if (gateCorners(state, g.edge).some((k) => joined.has(k))) out.add(GATE + g.uid);
  return out;
}

const keepsAll = (had: ReadonlySet<string>, state: GameState, defs: GameDefinitions, now: number): boolean => {
  const has = joinedPlaces(state, defs, now);
  return [...had].every((id) => has.has(id));
};

/** يفصل ما يمكن هدمه عما يصل مبنى أو بوابة بالمدينة؛ الأسوار والقنوات لا تُمنع / Splits what may be demolished from what joins a building or gate to the city; walls and canals are never held back */
export function guardRoads(state: GameState, defs: GameDefinitions, edges: readonly string[], now: number): { free: string[]; needed: string[] } {
  // بوابة تُهدم في الأمر نفسه لا تحتاج طريقًا / A gate demolished by the same command needs no road
  const going = new Set(edges);
  const had = joinedPlaces({ ...state, walls: state.walls.filter((w) => !going.has(w.edge)) }, defs, now);
  const free: string[] = [];
  const needed: string[] = [];
  let left = state;
  for (const edge of edges) {
    if (!roadAt(left, edge)) {
      free.push(edge);
      continue;
    }
    const without = { ...left, roads: left.roads.filter((r) => r.edge !== edge) };
    if (keepsAll(had, without, defs, now)) {
      free.push(edge);
      left = without;
    } else needed.push(edge);
  }
  return { free, needed };
}

/** ترتيب المسارات: القطع الجديدة أولًا، ثم التكلفة، ثم الانعطافات والطول / How paths rank: new pieces first, then cost, then turns and length */
type Rank = [pieces: number, cost: number, bends: number];
const less = (a: Rank, b: Rank): boolean => {
  const i = a.findIndex((v, k) => v !== b[k]);
  return i >= 0 && a[i] < b[i];
};
const priceOf = (road: BuildingDef): number => Object.values(road.cost).reduce((sum, n) => sum + n, 0);
/** وزن الطول الذي يحسم بين مسارين بالانعطافات نفسها / The length's weight, settling paths of equal bends */
const LENGTH = 1e-3;

interface Goal {
  sides: ReadonlySet<string>;
  corners: ReadonlySet<string>;
}

/** أفضل مسار من الشبكة المتصلة إلى أقرب موضع مطلوب (أضلاع مبنى أو زوايا بوابة)؛ ما هو قائم بلا ثمن / The best path from the joined network to the nearest wanted place (a building's sides or a gate's corners); what already stands is free */
function bestPath(state: GameState, road: BuildingDef, now: number, { allowed, walled }: ReturnType<typeof roadPassage>, goal: Goal): string[] | null {
  const price = priceOf(road);
  const standing = new Set(state.roads.map((r) => r.edge));
  const { x: sx, z: sz, radius: r = 0 } = state.settlement;
  const starts = new Set([...connectedRoads(state, now, true)].flatMap(cornersOf));
  for (let z = sz - r; z <= sz + r + 1; z++) for (let x = sx - r; x <= sx + r + 1; x++) if (x === sx - r || x === sx + r + 1 || z === sz - r || z === sz + r + 1) starts.add(tileKey(x, z));
  type Node = { corner: string; dir: number; rank: Rank; prev: Node | null; edge: string };
  const open: Node[] = [...starts].map((corner) => ({ corner, dir: -1, rank: [0, 0, 0], prev: null, edge: '' }));
  const best = new Map<string, Rank>();
  while (open.length) {
    let at = 0;
    for (let i = 1; i < open.length; i++) if (less(open[i].rank, open[at].rank)) at = i;
    const [node] = open.splice(at, 1);
    if (node.edge && (goal.sides.has(node.edge) || goal.corners.has(node.corner))) {
      const edges: string[] = [];
      for (let n: Node | null = node; n?.edge; n = n.prev) if (!standing.has(n.edge)) edges.unshift(n.edge);
      return edges;
    }
    if (node.edge && walled.has(node.corner)) continue;
    const [x, z] = node.corner.split(',').map(Number);
    STEPS.forEach(([dx, dz], dir) => {
      const edge = edgeBetween({ x, z }, { x: x + dx, z: z + dz });
      if (!allowed(edge)) return;
      const fresh = standing.has(edge) ? 0 : 1;
      const rank: Rank = [node.rank[0] + fresh, node.rank[1] + fresh * price, node.rank[2] + (node.dir >= 0 && node.dir !== dir ? 1 : 0) + LENGTH];
      const corner = tileKey(x + dx, z + dz);
      const key = `${corner}|${dir}|${goal.sides.has(edge) ? edge : ''}`;
      const known = best.get(key);
      if (known && !less(rank, known)) return;
      best.set(key, rank);
      open.push({ corner, dir, rank, prev: node, edge });
    });
  }
  return null;
}

/**
 * يصل كل ما انقطع من مبانٍ وبوابات معًا بأقل عدد من القطع الجديدة، ثم الأقل تكلفة، مكتملة فورًا ودون العودة إلى المواضع avoid.
 * يجرب البدء بكل متأثر ثم الأقرب فالأقرب، فتتشارك المباني الطريق، ويحذف ما زاد؛ وnull إن بقي واحد بلا مسار
 * Joins all the buildings and gates cut off, together, with the fewest new pieces and then the lowest cost, finished at once and never going back over avoid.
 * It tries starting from each place, then nearest first, so places share the road, and drops any extra piece; null if a single one is left without a way
 */
export function layDetours(before: GameState, after: GameState, defs: GameDefinitions, world: World, now: number, avoid: ReadonlySet<string>): { state: GameState; edges: string[]; cost: Record<string, number> } | null {
  const had = joinedPlaces(before, defs, now);
  const has = joinedPlaces(after, defs, now);
  const gates = new Map(gatesOf(after, defs).map((g) => [GATE + g.uid, g]));
  const present = new Set([...after.buildings.map((b) => b.uid), ...gates.keys()]);
  // مبنى أو بوابة أُزيلت لا تُطلب / A building or gate that is gone is not asked for
  const lost = [...had].filter((id) => present.has(id) && !has.has(id));
  if (!lost.length) return { state: after, edges: [], cost: {} };
  const road = defs.buildings.find((b) => isRoad(b) && b.stage === defs.stages[0].id);
  if (!road) return null;
  const wanted = new Set([...had].filter((id) => present.has(id)));
  // المسموح لا يتغير بإضافة الطرق، فيُحسب لكل حافة مرة / What is allowed does not change as roads are added, so each edge is worked out once
  const passage = roadPassage(defs, world, after, road, avoid);
  const known = new Map<string, boolean>();
  const cached = {
    ...passage,
    allowed: (edge: string): boolean => {
      let ok = known.get(edge);
      if (ok === undefined) known.set(edge, (ok = passage.allowed(edge)));
      return ok;
    },
  };
  const byUid = new Map(after.buildings.map((b) => [b.uid, b]));
  const goalOf = (ids: readonly string[]): Goal => ({
    sides: new Set(ids.flatMap((id) => { const b = byUid.get(id); return b ? tileEdges(b.x, b.z) : []; })),
    corners: new Set(ids.flatMap((id) => { const g = gates.get(id); return g ? gateCorners(after, g.edge) : []; })),
  });
  const withRoads = (edges: readonly string[]): GameState => ({
    ...after, roads: [...after.roads, ...edges.map((edge): PlacedRoad => ({ uid: `detour-${now.toString(36)}-${edge}`, buildingId: road.id, edge, startedAt: now, completesAt: now }))],
  });
  const plan = (first: string): string[] | null => {
    let edges: string[] = [];
    let state = after;
    for (let next: string | null = first; ;) {
      const reached = joinedPlaces(state, defs, now);
      const left = lost.filter((id) => !reached.has(id));
      if (!left.length) break;
      const nearest = bestPath(state, road, now, cached, goalOf(next && left.includes(next) ? [next] : left));
      if (!nearest) return null;
      edges = [...edges, ...nearest];
      state = withRoads(edges);
      next = null;
    }
    // ما لم يعد لازمًا بعد وصل الجميع يُحذف / What is no longer needed once all are joined is dropped
    for (const edge of [...edges]) {
      const fewer = edges.filter((e) => e !== edge);
      if (keepsAll(wanted, withRoads(fewer), defs, now)) edges = fewer;
    }
    return edges;
  };
  let best: string[] | null = null;
  for (const id of lost) {
    const edges = plan(id);
    if (!edges) return null;
    if (!best || edges.length < best.length) best = edges;
  }
  const state = withRoads(best!);
  if (!keepsAll(wanted, state, defs, now)) return null;
  return { state, edges: best!, cost: Object.fromEntries(best!.length ? Object.entries(road.cost).map(([id, n]) => [id, n * best!.length]) : []) };
}
