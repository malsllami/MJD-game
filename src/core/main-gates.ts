// مسؤولية الملف: قواعد البوابات الرئيسية كمنطق نقي — بوابة واحدة لكل جهة، كل بوابة ضلعان، ومحور حجري يصلها بالمركز
// File responsibility: main gate rules as pure logic — one gate per side, every gate two edges wide, and a stone axis joining it to the centre

import { checkWallEdge, checkWallSwap, costShare, edgeBetween, edgeCorners, edgeTiles, hubCorners, isRoad, missingResources, pay, roadAt, roadPassage, swapWall, tileKey, wallAt } from './economy';
import { gateOpenings, outwardOf, type Opening, type Spot } from './gate-plan';
import { governmentLevelOf } from './levels';
import { joinedPlaces, layDetours } from './road-guard';
import type { Check } from './economy';
import type { BuildingDef, GameDefinitions, GameState, PlacedRoad, World } from './types';
import { isRampart } from './wall-spacing';

/** جهة البوابة من المركز / The gate's side from the centre */
export type Side = 'north' | 'south' | 'east' | 'west';
export const SIDE_NAMES: Record<Side, string> = { north: 'الشمالية', south: 'الجنوبية', east: 'الشرقية', west: 'الغربية' };

/** خطة بوابة: ما يتغير وثمنه قبل التأكيد / A gate's plan: what changes and its price, before confirming */
export interface GatePlan {
  ok: boolean;
  reason: string;
  /** الحالة بعد البوابة ومحورها / The state with the gate and its axis */
  state: GameState;
  /** ضلعا البوابة / The gate's two edges */
  edges: string[];
  side: Side;
  /** قطع المحور الجديدة، وبديل ما كان يعبر من البوابة المنقولة / The axis's new pieces, and the replacement of what crossed the moved gate */
  axis: string[];
  cost: Record<string, number>;
}

const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
/** وزن قطعة الطريق القائمة مقابل الجديدة: يفضّل القائم، ولا يلتف حول المدينة لأجله / A standing piece's weight against a new one: standing road is preferred, but not at the price of circling the city */
const STANDING = 0.6;
/** ثمن الانعطاف، ليستقيم المحور / A turn's price, keeping the axis straight */
const TURN = 0.05;

export function sideOf(gate: Opening, centre: Spot): Side {
  const out = outwardOf(gate, centre);
  return gate.horizontal ? (out > 0 ? 'north' : 'south') : out > 0 ? 'east' : 'west';
}

/** أضلاع الفتحة / An opening's edges */
export const edgesOf = (o: Opening): string[] => {
  const c = { x: Math.round(o.x), z: Math.round(o.z) };
  return o.horizontal ? [`h:${c.x - 1},${c.z}`, `h:${c.x},${c.z}`] : [`v:${c.x},${c.z - 1}`, `v:${c.x},${c.z}`];
};

const gateIds = (defs: GameDefinitions) => new Set(defs.buildings.filter((b) => b.model === 'gate').map((b) => b.id));
const openings = (state: GameState, defs: GameDefinitions): Opening[] => {
  const ids = gateIds(defs);
  return gateOpenings(state.walls.filter((w) => ids.has(w.buildingId)).map((w) => w.edge).sort());
};

/** المربعات التي يبلغها القادم من الخارج دون عبور سور ولا بوابة / Tiles someone from outside reaches without crossing a wall or a gate */
export function outsideTiles(state: GameState, defs: GameDefinitions): Set<string> {
  const byId = new Map(defs.buildings.map((b) => [b.id, b]));
  const ramparts = new Set(state.walls.filter((w) => isRampart(byId.get(w.buildingId))).map((w) => w.edge));
  const near = [...state.territory.map((k) => k.split(',').map(Number)), ...[...ramparts].flatMap(edgeTiles)];
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const [x, z] of near) [x0, x1, z0, z1] = [Math.min(x0, x - 1), Math.max(x1, x + 1), Math.min(z0, z - 1), Math.max(z1, z + 1)];
  const seen = new Set([tileKey(x0, z0)]);
  for (const key of seen) {
    const [x, z] = key.split(',').map(Number);
    for (const [dx, dz] of STEPS) {
      const [nx, nz] = [x + dx, z + dz];
      if (nx < x0 || nx > x1 || nz < z0 || nz > z1) continue;
      if (!ramparts.has(dx ? `v:${Math.max(x, nx)},${z}` : `h:${x},${Math.max(z, nz)}`)) seen.add(tileKey(nx, nz));
    }
  }
  return seen;
}

/** البوابات الرئيسية على السور الخارجي؛ بوابة السور القديم بعد التوسع لا تُحسب / The main gates on the outer wall; an old wall's gate after growing does not count */
export function mainGates(state: GameState, defs: GameDefinitions): Opening[] {
  const gates = openings(state, defs).filter((o) => o.main);
  if (!gates.length) return [];
  const outside = outsideTiles(state, defs);
  return gates.filter((o) => edgesOf(o).some((e) => edgeTiles(e).some(([x, z]) => outside.has(tileKey(x, z)))));
}

const marketGates = new WeakMap<GameState['walls'], { size: number; edges: string[] }>();
/**
 * أضلاع البوابات التي يقوم عندها سوق: بوابات السور الخارجي، وإن لم توجد فكل البوابات. تُحفظ ما دام السور والأرض لم يتغيرا
 * The edges of the gates that hold a market: the outer wall's, or every gate when there are none. Kept while neither the wall nor the land changes
 */
export function marketGateEdges(state: GameState, defs: GameDefinitions): string[] {
  const known = marketGates.get(state.walls);
  if (known?.size === state.territory.length) return known.edges;
  const ids = gateIds(defs);
  const outer = mainGates(state, defs).flatMap(edgesOf);
  const edges = outer.length ? outer : state.walls.filter((w) => ids.has(w.buildingId)).map((w) => w.edge);
  marketGates.set(state.walls, { size: state.territory.length, edges });
  return edges;
}

/** يكمل كل بوابة رئيسية مُست قطعة منها، فلا تُهدم ولا تُنقل نصف بوابة / Completes every main gate touched by a piece, so half a gate is never demolished or moved */
export function wholeGates(state: GameState, defs: GameDefinitions, edges: readonly string[]): string[] {
  const chosen = new Set(edges);
  const ids = gateIds(defs);
  const gates = new Set(state.walls.filter((w) => ids.has(w.buildingId)).map((w) => w.edge));
  const queue = edges.filter((e) => gates.has(e));
  for (const edge of queue) {
    const [x, z] = edge.slice(2).split(',').map(Number);
    for (const d of [-1, 1]) {
      const next = edge[0] === 'h' ? `h:${x + d},${z}` : `v:${x},${z + d}`;
      if (gates.has(next) && !chosen.has(next)) chosen.add(next), queue.push(next);
    }
  }
  return [...chosen];
}

/** هل ترك التغيير بوابة رئيسية مقصوصة إلى صغيرة؟ / Did the change leave a main gate cut down to a small one? */
export const cutsGate = (before: GameState, after: GameState, defs: GameDefinitions): boolean => {
  const small = (s: GameState) => openings(s, defs).filter((o) => !o.main).length;
  return small(after) > small(before);
};

/** زاويتا البوابة نحو المركز: زاويتها، وما يليها بعد ممر السور / The gate's corners toward the centre: its own, then the one past the wall's strip */
const jointsOf = (o: Opening, centre: Spot): string[] => {
  const c = { x: Math.round(o.x), z: Math.round(o.z) };
  const inward = -outwardOf(o, centre);
  return [tileKey(c.x, c.z), o.horizontal ? tileKey(c.x, c.z + inward) : tileKey(c.x + inward, c.z)];
};

/** مدخل القصر الوحيد: وسط واجهته الجنوبية / The palace's only way in: the middle of its south front */
export const palaceDoor = (state: GameState): string => tileKey(state.settlement.x, state.settlement.z - (state.settlement.radius ?? 0));

/** أفضل محور من مجمع الحكم إلى البوابة، قائمه وجديده؛ null إن لم يوجد مسار. بوابة الجنوب يبدأ محورها من مدخل القصر إن أمكن / The best axis from the compound to the gate, standing and new; null when there is no way. A south gate's starts at the palace's door when it can */
export function gateAxis(state: GameState, defs: GameDefinitions, world: World, gate: Opening): string[] | null {
  const hub = hubCorners(state);
  return (sideOf(gate, state.settlement) === 'south' ? axisFrom([palaceDoor(state)], state, defs, world, gate) : null) ?? axisFrom(hub, state, defs, world, gate);
}

function axisFrom(starts: readonly string[], state: GameState, defs: GameDefinitions, world: World, gate: Opening): string[] | null {
  const road = defs.buildings.find((b) => isRoad(b) && b.stage === defs.stages[0].id);
  if (!road) return null;
  const { allowed, walled } = roadPassage(defs, world, state, road);
  const goals = new Set(jointsOf(gate, state.settlement));
  type Node = { corner: string; dir: number; cost: number; prev: Node | null; edge: string };
  const open: Node[] = starts.map((corner) => ({ corner, dir: -1, cost: 0, prev: null, edge: '' }));
  const best = new Map<string, number>();
  while (open.length) {
    let at = 0;
    for (let i = 1; i < open.length; i++) if (open[i].cost < open[at].cost) at = i;
    const [node] = open.splice(at, 1);
    if (goals.has(node.corner)) {
      const path: string[] = [];
      for (let n: Node | null = node; n?.edge; n = n.prev) path.unshift(n.edge);
      return path;
    }
    if (node.edge && walled.has(node.corner)) continue;
    const [x, z] = node.corner.split(',').map(Number);
    STEPS.forEach(([dx, dz], dir) => {
      const edge = edgeBetween({ x, z }, { x: x + dx, z: z + dz });
      const cost = node.cost + (roadAt(state, edge) ? STANDING : 1) + (node.dir >= 0 && node.dir !== dir ? TURN : 0);
      const corner = tileKey(x + dx, z + dz);
      const key = `${corner}|${dir}`;
      if (cost >= (best.get(key) ?? Infinity) || !allowed(edge)) return;
      best.set(key, cost);
      open.push({ corner, dir, cost, prev: node, edge });
    });
  }
  return null;
}

/** الطريق العابر من وسط بوابة: ما يلمس زاويتها الوسطى / The road crossing a gate's middle: whatever touches its middle corner */
function crossing(state: GameState, edges: readonly string[]): string[] {
  const middles = new Set(gateOpenings([...edges].sort()).map((o) => tileKey(Math.round(o.x), Math.round(o.z))));
  return state.roads.filter((r) => edgeCorners(r.edge).some(([x, z]) => middles.has(tileKey(x, z)))).map((r) => r.edge);
}
const withoutRoads = (state: GameState, gone: ReadonlySet<string>): GameState => (gone.size ? { ...state, roads: state.roads.filter((r) => !gone.has(r.edge)) } : state);

/** تحويل بوابة كاملة إلى سور؛ يُمنع إن كان ما خارج السور لا يصله طريق إلا منها / Turns a whole gate into wall; refused when something outside the wall is reached only through it */
export function closeGate(state: GameState, defs: GameDefinitions, edge: string, wall: BuildingDef, now: number): { check: Check; state: GameState } {
  const edges = wholeGates(state, defs, [edge]);
  const cut = joinedPlaces(withoutRoads(state, new Set(crossing(state, edges))), defs, now);
  const buildings = new Set(state.buildings.map((b) => b.uid));
  if ([...joinedPlaces(state, defs, now)].some((id) => buildings.has(id) && !cut.has(id))) return { check: { ok: false, reason: 'يمر من هذه البوابة طريق ما خارج السور؛ انقلها بدل إغلاقها' }, state };
  let next = state;
  for (const e of edges) {
    const check = checkWallSwap(defs, next, e, wall);
    if (!check.ok) return { check, state };
    next = swapWall(next, defs, e, wall);
  }
  return { check: { ok: true }, state: next };
}

/** هل تسمح القواعد ببوابة في هذه الجهة؟ moving: نقل بوابة قائمة لا يزيد عددها / Do the rules allow a gate on this side? moving: an existing gate's move adds none */
export function checkGateSide(state: GameState, defs: GameDefinitions, side: Side, moving: boolean): Check {
  const standing = mainGates(state, defs);
  if (standing.some((o) => sideOf(o, state.settlement) === side)) return { ok: false, reason: `في الجهة ${SIDE_NAMES[side]} بوابة رئيسية؛ انقلها بدل بناء ثانية` };
  if (!moving && standing.length && governmentLevelOf(defs, state) < defs.world.moreGatesLevel) return { ok: false, reason: `البوابة الثانية تُفتح عند مستوى الحكم ${defs.world.moreGatesLevel}` };
  return { ok: true };
}

/**
 * خطة بوابة رئيسية وسطها زاوية: قطع السور تتحول، والفارغ يُبنى، ثم يُرصف محورها. from أضلاع بوابة تُنقل إليها مجانًا
 * A main gate's plan centred on a corner: wall pieces turn, vacant edges are built, then its axis is laid. from holds the edges of a gate moved here for free
 */
export function planGate(state: GameState, defs: GameDefinitions, world: World, corner: Spot, now: number, uid: () => string, from: readonly string[] = []): GatePlan {
  // على خط السور إن وُجد، وإلا فالاتجاه الأرخص الممكن / Along the wall when there is one, otherwise the cheapest direction that works
  const plans = [true, false].map((horizontal) => planOpening(state, defs, world, { ...corner, horizontal, main: true }, now, uid, from));
  const pieces = (p: GatePlan) => p.edges.filter((e) => wallAt(state, e)).length;
  const total = (p: GatePlan) => Object.values(p.cost).reduce((a, b) => a + b, 0);
  return plans.sort((a, b) => pieces(b) - pieces(a) || Number(b.ok) - Number(a.ok) || total(a) - total(b))[0];
}

function planOpening(state: GameState, defs: GameDefinitions, world: World, gate: Opening, now: number, uid: () => string, from: readonly string[]): GatePlan {
  const byId = new Map(defs.buildings.map((b) => [b.id, b]));
  const gateDef = defs.buildings.find((b) => b.model === 'gate')!;
  const wallDef = defs.buildings.find((b) => b.model === 'wall')!;
  const edges = edgesOf(gate);
  const side = sideOf(gate, state.settlement);
  const refuse = (reason: string): GatePlan => ({ ok: false, reason, state, edges, side, axis: [], cost: {} });

  // النقل: مكان البوابة القديم يصير سورًا / Moving: the gate's old place becomes wall
  const leaving = new Set(from);
  const base: GameState = from.length ? { ...state, walls: state.walls.map((w) => (leaving.has(w.edge) ? { ...w, buildingId: wallDef.id } : w)) } : state;
  if (edges.every((e) => leaving.has(e))) return refuse('اسحب البوابة إلى موضع جديد على السور');

  const cost: Record<string, number> = {};
  const add = (def: BuildingDef) => { for (const [id, n] of Object.entries(def.cost)) cost[id] = (cost[id] ?? 0) + n; };
  const refund: Record<string, number> = {};
  // الموارد تُفحص مرة واحدة على المجموع / Resources are checked once, on the total
  const rich = { ...base, resources: Object.fromEntries(defs.resources.map((r) => [r.id, Infinity])) };
  const fresh: PlacedRoad[] = [];
  const turned = new Set<string>();
  for (const edge of edges) {
    const old = wallAt(base, edge);
    const def = old && byId.get(old.buildingId);
    if (old && !isRampart(def)) return refuse('تقطع البوابة قناة أو جدولًا');
    if (def?.model === 'gate') continue;
    if (!from.length) add(gateDef);
    if (old) {
      turned.add(edge);
      if (!from.length) for (const [id, n] of Object.entries(costShare(def!.cost, defs.world.demolishRefundPercent))) refund[id] = (refund[id] ?? 0) + n;
      continue;
    }
    if (from.length) return refuse('تُنقل البوابة إلى موضع قائم على السور');
    const check = checkWallEdge(defs, world, rich, gateDef, edge, now);
    if (!check.ok) return refuse(check.reason);
    fresh.push({ uid: uid(), buildingId: gateDef.id, edge, startedAt: now, completesAt: now + gateDef.buildSeconds * 1000 });
  }
  if (!turned.size && !fresh.length) return refuse('هنا بوابة رئيسية');
  const built: GameState = { ...base, walls: [...base.walls.map((w) => (turned.has(w.edge) ? { ...w, buildingId: gateDef.id } : w)), ...fresh] };
  // بوابتان متلاصقتان تصيران فتحة واحدة أعرض / Two touching gates would become one wider opening
  if (wholeGates(built, defs, edges).length > edges.length) return refuse('ملاصقة لبوابة أخرى؛ ابتعد عنها قليلًا');
  if (!mainGates(built, defs).some((o) => o.x === gate.x && o.z === gate.z && o.horizontal === gate.horizontal)) return refuse('هذا السور صار داخل المدينة؛ البوابة على السور الخارجي');
  const rule = checkGateSide(base, defs, side, from.length > 0);
  if (!rule.ok) return refuse(rule.reason);

  const path = gateAxis(built, defs, world, gate);
  if (!path) return refuse('لا مسار لطريق يصل هذه البوابة بالمركز؛ اختر موضعًا آخر');
  const axis = path.filter((e) => !roadAt(built, e));
  const road = defs.buildings.find((b) => isRoad(b) && b.stage === defs.stages[0].id)!;
  axis.forEach(() => add(road));
  const roads = axis.map((edge): PlacedRoad => ({ uid: uid(), buildingId: road.id, edge, startedAt: now, completesAt: now + road.buildSeconds * 1000 }));
  let done: GameState = roads.length ? { ...built, roads: [...built.roads, ...roads] } : built;
  // ما كان يعبر من الموضع القديم يعبر من الجديد، فلا يمر طريق في جسم السور / What crossed at the old place crosses at the new one, so no road runs through the wall's body
  const gone = new Set(from.length ? crossing(state, from) : []);
  if (gone.size) {
    const detour = layDetours(state, withoutRoads(done, gone), defs, world, now, gone);
    if (!detour) return refuse('يمر من هذه البوابة طريق ما خارج السور، ولا مسار له من هذا الموضع');
    done = detour.state;
    axis.push(...detour.edges);
    for (const [id, n] of Object.entries(detour.cost)) cost[id] = (cost[id] ?? 0) + n;
  }
  const shortage = missingResources(defs, state, cost);
  if (shortage) return { ...refuse(`الموارد غير كافية؛ ينقص ${shortage}`), axis, cost };
  const resources = pay(state.resources, cost);
  for (const [id, n] of Object.entries(refund)) resources[id] = (resources[id] ?? 0) + n;
  return { ok: true, reason: '', state: { ...done, resources }, edges, side, axis, cost };
}

/** زوايا السور التي تصلح وسطًا لبوابة: قطعتان على خط واحد / Wall corners that can be a gate's middle: two pieces on one line */
export function gateSpots(state: GameState, defs: GameDefinitions): Spot[] {
  const byId = new Map(defs.buildings.map((b) => [b.id, b]));
  const ramparts = new Set(state.walls.filter((w) => isRampart(byId.get(w.buildingId))).map((w) => w.edge));
  const spots = new Map<string, Spot>();
  for (const edge of ramparts) for (const [x, z] of edgeCorners(edge)) {
    if ([true, false].some((horizontal) => edgesOf({ x, z, horizontal, main: true }).every((e) => ramparts.has(e)))) spots.set(tileKey(x, z), { x, z });
  }
  return [...spots.values()];
}
