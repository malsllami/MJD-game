// مسؤولية الملف: قناة ماء من بئر القرية تمر على بيوتها كمنطق نقي — أقصر مجرى على حواف خالية، يعبر الطرق بجسور ولا يمر بالمجمع ولا بساحته
// File responsibility: a water channel from the village well past its homes as pure logic — the shortest run over free edges, bridging roads and avoiding the compound and its square

import { edgeBetween, edgeCorners, edgeTiles, isSettlementTile, tileKey } from './economy';
import { isCanal } from './irrigation';
import type { GameDefinitions, GameState } from './types';

/** كلفة الانعطاف وعبور طريق، بالخطوات / The cost of a turn and of crossing a road, in steps */
const TURN = 0.5;
const CROSSING = 1.5;
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const split = (key: string) => key.split(',').map(Number) as [number, number];
const corners = (x: number, z: number) => [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dz]) => tileKey(x + dx, z + dz));

/** يحفر القناة مجانًا إلى كل بيت يمكن بلوغه؛ القرية التي فيها قناة تبقى كما رسمها اللاعب / Digs the channel for free to every home it can reach; a village that already has a canal stays as the player drew it */
export function waterTheHomes(state: GameState, defs: GameDefinitions, now: number, uid: () => string): GameState {
  const byId = new Map(defs.buildings.map((b) => [b.id, b]));
  const canal = defs.buildings.find(isCanal);
  if (!canal || !state.springs?.length || state.walls.some((w) => isCanal(byId.get(w.buildingId)))) return state;
  const outskirts = new Set(state.outskirts);
  const village = new Set(state.territory.filter((k) => !outskirts.has(k)));
  const taken = new Set([...state.roads, ...state.walls].map((e) => e.edge));
  const onRoad = new Set(state.roads.flatMap((road) => edgeCorners(road.edge).map(([x, z]) => tileKey(x, z))));
  const { x: sx, z: sz, radius: r = 0 } = state.settlement;
  const square = (x: number, z: number) => z === sz - r - 1 && Math.abs(x - sx) <= r + 1;
  const allowed = (edge: string) => !taken.has(edge) && edgeTiles(edge).every(([x, z]) => village.has(tileKey(x, z)) && !isSettlementTile(state, x, z) && !square(x, z));

  const wet = new Set(state.springs.filter((k) => village.has(k)).flatMap((k) => corners(...split(k))));
  const dug: string[] = [];
  /** أقل كلفة من الماء إلى إحدى زوايا goal / The cheapest run from the water to one of the goal corners */
  const run = (goal: Set<string>): string[] | null => {
    type Node = { at: string; dir: number; cost: number; prev: Node | null; edge: string | null };
    const open: Node[] = [...wet].map((at) => ({ at, dir: -1, cost: 0, prev: null, edge: null }));
    const best = new Map<string, number>();
    while (open.length) {
      open.sort((p, q) => q.cost - p.cost);
      const node = open.pop()!;
      if (goal.has(node.at)) {
        const edges: string[] = [];
        for (let n: Node | null = node; n?.edge; n = n.prev) edges.unshift(n.edge);
        return edges;
      }
      const [x, z] = split(node.at);
      STEPS.forEach(([dx, dz], dir) => {
        const edge = edgeBetween({ x, z }, { x: x + dx, z: z + dz });
        if (!allowed(edge)) return;
        const at = tileKey(x + dx, z + dz);
        const cost = node.cost + 1 + (node.dir >= 0 && node.dir !== dir ? TURN : 0) + (onRoad.has(at) ? CROSSING : 0);
        const seen = `${at}|${dir}`;
        if ((best.get(seen) ?? Infinity) <= cost) return;
        best.set(seen, cost);
        open.push({ at, dir, cost, prev: node, edge });
      });
    }
    return null;
  };
  // الأقرب إلى الماء أولًا، فتتفرع القناة نحو البعيد / Nearest the water first, so the channel branches on toward the far homes
  const [px, pz] = split(state.springs[0]);
  const homes = state.buildings.filter((b) => byId.get(b.buildingId)?.housing && village.has(tileKey(b.x, b.z)))
    .sort((a, b) => Math.hypot(a.x - px, a.z - pz) - Math.hypot(b.x - px, b.z - pz));
  for (const home of homes) {
    const goal = new Set(corners(home.x, home.z));
    for (const edge of run(goal) ?? []) {
      dug.push(edge);
      taken.add(edge);
      for (const [x, z] of edgeCorners(edge)) wet.add(tileKey(x, z));
    }
  }
  return dug.length ? { ...state, walls: [...state.walls, ...dug.map((edge) => ({ uid: uid(), buildingId: canal.id, edge, startedAt: now, completesAt: now }))] } : state;
}
