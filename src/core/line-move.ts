// مسؤولية الملف: نقل ما يُرسم على الحواف كمنطق نقي — سور أو بوابة أو طريق أو قناة أو جدول؛ القطع المنقولة مجانية، ولا يتغير شيء قبل الاعتماد
// File responsibility: moving what is drawn on edges as pure logic — a wall, gate, road, canal or stream; moved pieces are free, and nothing changes until it is approved

import {
  checkRoadEdge, checkWallEdge, costShare, edgeCorners, isRoad, missingResources, pay, tileKey, wallAt,
  foundingPlace,
} from './economy';
import { canalNetwork, isCanal } from './irrigation';
import { enclosedTiles } from './outskirts';
import { borderEdges, isRampart, wallReach } from './wall-spacing';
import { gateOpenings } from './gate-plan';
import { cutsGate, edgesOf } from './main-gates';
import { layDetours } from './road-guard';
import { isWallRoad, layWallRoad, reachedBuildings } from './wall-road';
import type { BuildingDef, GameDefinitions, GameState, PlacedRoad, World } from './types';

export interface LinePlan {
  /** الحالة بعد النقل؛ لا تُعتمد إلا إن كان ok / The state after moving; to be taken only when ok */
  state: GameState;
  ok: boolean;
  /** سبب المنع حين لا يصح النقل / Why the move is refused */
  reason: string;
  /** مواضع القطع الجديدة، والممنوع منها / The pieces' new places, and those refused */
  edges: string[];
  blocked: string[];
  moved: number;
  /** قطع تُبنى بثمنها لوصل السور، وما يُزال ويُسترد جزء ثمنه / Pieces built at their price to close the wall, and those removed with part refunded */
  added: number;
  removed: number;
  cost: Record<string, number>;
  /** قطع الطريق البديل الذي يحل محل ما انقطع / The pieces of the alternative road replacing what was cut */
  detour: string[];
  /** ما يستحق تأكيدًا ثانيًا: ثغرة في السور، أو ماء ينقطع / What deserves a second confirmation: a gap in the wall, water cut off */
  warnings: string[];
}

const shift = (edge: string, dx: number, dz: number): string => {
  const [x, z] = edge.slice(2).split(',').map(Number);
  return `${edge[0]}:${x + dx},${z + dz}`;
};
const middle = (edge: string) => {
  const [[ax, az], [bx, bz]] = edgeCorners(edge);
  return { x: (ax + bx) / 2, z: (az + bz) / 2 };
};
const gap = (a: string, b: string) => {
  const [p, q] = [middle(a), middle(b)];
  return Math.abs(p.x - q.x) + Math.abs(p.z - q.z);
};
/** حالة بموارد لا تنفد، لفحص الموضع وحده / A state with endless resources, to check the place alone */
const rich = (state: GameState, defs: GameDefinitions): GameState => ({ ...state, resources: Object.fromEntries(defs.resources.map((r) => [r.id, 1e12])) });

/** يزن الأثر ويجمع النتيجة: base بلا القطع المتأثرة، وplaced القطع في مواضعها / Weighs the effect and assembles the result: base lacks the affected pieces, placed are the pieces in their places */
function settle(
  before: GameState, base: GameState, defs: GameDefinitions, world: World, now: number,
  placed: PlacedRoad[], fresh: PlacedRoad[], dropped: PlacedRoad[],
): LinePlan {
  const byId = new Map(defs.buildings.map((b) => [b.id, b]));
  const defOf = (p: PlacedRoad) => byId.get(p.buildingId)!;
  const cost: Record<string, number> = {};
  for (const p of fresh) for (const [id, n] of Object.entries(defOf(p).cost)) cost[id] = (cost[id] ?? 0) + n;
  const walls = [...placed, ...fresh].some((p) => isRampart(defOf(p)));
  // طريق السور المجاني يتبع السور، فلا يمنعه من موضعه / The wall's free road follows the wall, so it never bars its place
  const freeRoads = walls ? base.roads.filter(isWallRoad) : [];
  let state: GameState = freeRoads.length ? { ...base, roads: base.roads.filter((r) => !isWallRoad(r)) } : base;
  const blocked: string[] = [];
  let reason = '';
  for (const p of [...placed, ...fresh]) {
    const def = defOf(p);
    const test = rich(state, defs);
    const check = isRoad(def)
      ? state.roads.some((r) => r.edge === p.edge) ? { ok: false as const, reason: 'يوجد طريق هنا' } : checkRoadEdge(defs, world, test, def, p.edge)
      : wallAt(state, p.edge) ? { ok: false as const, reason: 'هذا الموضع مشغول بسور أو قناة' } : checkWallEdge(defs, world, test, def, p.edge, now);
    if (!check.ok) {
      blocked.push(p.edge);
      reason ||= check.reason;
      continue;
    }
    state = isRoad(def) ? { ...state, roads: [...state.roads, p] } : { ...state, walls: [...state.walls, p] };
  }
  // بوابة مقصوصة تصير صغيرة، والصغيرة لا تُبنى / A gate cut down becomes a small one, and small ones are not built
  if (!blocked.length && cutsGate(before, state, defs)) {
    blocked.push(...[...placed, ...fresh].map((p) => p.edge));
    reason = 'هذا الموضع يقص بوابة رئيسية؛ انقل البوابة أولًا';
  }
  const had = reachedBuildings(before, now);
  const cutOff = () => {
    const reached = reachedBuildings(state, now);
    return [...had].filter((uid) => !reached.has(uid)).length;
  };
  if (walls) {
    state = layWallRoad(state, defs, world, now, Math.max(...[...placed, ...fresh].map((p) => defOf(p).buildSeconds)));
    // ما تعتمد عليه مبانٍ من الطريق القديم يبقى شارعًا داخليًا / What buildings rely on of the old road stays as an inner street
    if (freeRoads.length && cutOff()) state = { ...state, roads: [...state.roads, ...freeRoads.filter((r) => !wallAt(state, r.edge) && !state.roads.some((q) => q.edge === r.edge))] };
  }
  // ما انقطع يُنشأ له بديل تلقائيًا، وبلا بديل يُمنع النقل / Whatever is cut gets an alternative by itself, and with none the move is refused
  const vacated = new Set(before.roads.filter((r) => !base.roads.some((q) => q.edge === r.edge)).map((r) => r.edge));
  const detour = blocked.length ? null : layDetours(before, state, defs, world, now, vacated);
  if (detour) {
    state = detour.state;
    for (const [id, n] of Object.entries(detour.cost)) cost[id] = (cost[id] ?? 0) + n;
  } else if (!blocked.length) reason = 'يقطع الطريق عن مبانٍ أو بوابة، ولا مسار بديل يصلها كلها';
  const shortage = missingResources(defs, before, cost);
  if (!reason && shortage) reason = `الموارد غير كافية؛ ينقص ${shortage}`;
  const resources = pay(before.resources, shortage ? {} : cost);
  for (const p of dropped) for (const [id, n] of Object.entries(costShare(defOf(p).cost, defs.world.demolishRefundPercent))) resources[id] = (resources[id] ?? 0) + n;
  state = { ...state, resources };

  const warnings: string[] = [];
  if (walls && enclosedTiles(before, defs).size && !enclosedTiles(state, defs).size) warnings.push('يترك فتحة في السور فلا تبقى القرية مغلقة');
  if ([...placed, ...fresh].some((p) => isCanal(defOf(p)))) {
    const wet = (s: GameState) => canalNetwork(s, defs, now, true).edges.size;
    if (wet(state) < wet(before)) warnings.push('لا يصل الماء إلى جزء من القنوات');
  }
  return {
    state, ok: !!detour && !shortage, reason, edges: [...placed, ...fresh].map((p) => p.edge), blocked, detour: detour?.edges ?? [],
    moved: placed.length, added: fresh.length, removed: dropped.length, cost, warnings,
  };
}

/** يعيد بدء مدة البناء للقطعة في موضعها الجديد بمعرفها ونوعها؛ والطريق يكتمل فورًا فلا ينقطع / Restarts the piece's build time in its new place, keeping its id and kind; a road finishes at once, so it is never cut */
const rebuilt = (p: PlacedRoad, edge: string, def: BuildingDef, now: number): PlacedRoad => ({ ...p, edge, startedAt: now, completesAt: isRoad(def) ? now : now + def.buildSeconds * 1000 });

/**
 * ينقل قطعًا من نوع واحد بمقدار مربعات. السور يتحرك عموديًا على خطه ويبقى موصولًا: ما يُقرَّب إليه يُزال، وما يُبعد عنه يُوصل بقطع جديدة
 * Moves pieces of one kind by whole tiles. A wall moves square to its line and stays joined: what it closes in on is removed, what it leaves is joined by new pieces
 */
export function moveLine(state: GameState, defs: GameDefinitions, world: World, edges: readonly string[], by: { x: number; z: number }, now: number, uid: () => string): LinePlan {
  const byId = new Map(defs.buildings.map((b) => [b.id, b]));
  const chosen = new Set(edges);
  const onRoads = state.roads.some((r) => chosen.has(r.edge)) && !state.walls.some((w) => chosen.has(w.edge));
  const pieces = (onRoads ? state.roads : state.walls).filter((p) => chosen.has(p.edge));
  const wall = pieces.length > 0 && pieces.every((p) => isRampart(byId.get(p.buildingId)));
  const flat = pieces[0]?.edge[0] === 'h';
  const [dx, dz] = wall ? (flat ? [0, by.z] : [by.x, 0]) : [by.x, by.z];
  const still: LinePlan = { state, ok: false, reason: 'اسحب إلى موضع جديد', edges: pieces.map((p) => p.edge), blocked: [], detour: [], moved: 0, added: 0, removed: 0, cost: {}, warnings: [] };
  if (!pieces.length || (!dx && !dz)) return still;

  const without = (gone: Set<string>): GameState => (onRoads ? { ...state, roads: state.roads.filter((r) => !gone.has(r.edge)) } : { ...state, walls: state.walls.filter((w) => !gone.has(w.edge)) });
  const placed = pieces.map((p) => rebuilt(p, shift(p.edge, dx, dz), byId.get(p.buildingId)!, now));
  if (!wall) return settle(state, without(chosen), defs, world, now, placed, [], []);

  const ramparts = new Map(state.walls.filter((w) => !chosen.has(w.edge) && isRampart(byId.get(w.buildingId))).map((w) => [w.edge, w]));
  const count = new Map<string, number>();
  for (const p of pieces) for (const [x, z] of edgeCorners(p.edge)) count.set(tileKey(x, z), (count.get(tileKey(x, z)) ?? 0) + 1);
  const wallDef = defs.buildings.find((b) => b.model === 'wall')!;
  const step = { x: Math.sign(dx), z: Math.sign(dz) };
  const dropped: PlacedRoad[] = [];
  const joins: string[] = [];
  // طرفا الخط اللذان يتصل بهما بقية السور / The line's ends where the rest of the wall joins it
  for (const [key] of [...count].filter(([, n]) => n === 1)) {
    const [x, z] = key.split(',').map(Number);
    if (![...ramparts.keys()].some((e) => edgeCorners(e).some(([cx, cz]) => cx === x && cz === z))) continue;
    for (let i = 0; i < Math.abs(dx + dz); i++) {
      const [px, pz] = [x + step.x * i, z + step.z * i];
      const along = step.x ? `h:${Math.min(px, px + step.x)},${pz}` : `v:${px},${Math.min(pz, pz + step.z)}`;
      const old = ramparts.get(along);
      if (old) dropped.push(old);
      else joins.push(along);
    }
  }
  // القطع التي خرجت من موضعها تُستعمل للوصل قبل شراء جديد / Freed pieces are used for joining before buying new ones
  const gone = new Set([...chosen, ...dropped.map((d) => d.edge)]);
  const reused = joins.splice(0, dropped.length).map((edge) => ({ ...rebuilt(dropped.shift()!, edge, wallDef, now), buildingId: wallDef.id }));
  const fresh = joins.map((edge): PlacedRoad => ({ uid: uid(), buildingId: wallDef.id, edge, startedAt: now, completesAt: now + wallDef.buildSeconds * 1000 }));
  return settle(state, without(gone), defs, world, now, [...placed, ...reused], fresh, dropped);
}

/** أرض القرية: كل الدولة عدا أرض العمل وما أمام البوابة / The village's land: the whole nation except the working land and what lies before the gate */
export function villageTiles(state: GameState, defs: GameDefinitions): string[] {
  const outskirts = new Set(state.outskirts);
  const front = foundingPlace(state).z - defs.stages[0].territoryRadius;
  return state.territory.filter((k) => !outskirts.has(k) && (!state.outskirts || Number(k.split(',')[1]) >= front));
}

/** ما يحيط به السور: أرض القرية وممر الطريق حولها، بلا جيوب داخلية / What the wall surrounds: the village's land and the road's strip around it, with no inner pockets */
function walledLand(state: GameState, defs: GameDefinitions): Set<string> {
  const reach = wallReach(villageTiles(state, defs));
  const keys = [...reach].map((k) => k.split(',').map(Number));
  const [x0, x1, z0, z1] = [Math.min(...keys.map(([x]) => x)) - 1, Math.max(...keys.map(([x]) => x)) + 1, Math.min(...keys.map(([, z]) => z)) - 1, Math.max(...keys.map(([, z]) => z)) + 1];
  const outside = new Set([tileKey(x0, z0)]);
  for (const key of outside) {
    const [x, z] = key.split(',').map(Number);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = tileKey(x + dx, z + dz);
      if (x + dx >= x0 && x + dx <= x1 && z + dz >= z0 && z + dz <= z1 && !reach.has(next)) outside.add(next);
    }
  }
  const all = new Set<string>();
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (!outside.has(tileKey(x, z))) all.add(tileKey(x, z));
  return all;
}

/**
 * ينقل السور القديم كله إلى حدود القرية الحالية: كل قطعة إلى أقرب موضع ناقص، والبوابة تبقى بوابة، وما زاد يُبنى بثمنه أو يُسترد
 * Moves the whole old wall to the village's present border: each piece to the nearest missing place, a gate stays a gate, and any difference is built at its price or refunded
 */
export function moveWallToBorder(state: GameState, defs: GameDefinitions, world: World, now: number, uid: () => string): LinePlan {
  const byId = new Map(defs.buildings.map((b) => [b.id, b]));
  const wallDef = defs.buildings.find((b) => b.model === 'wall')!;
  const target = borderEdges(walledLand(state, defs));
  const wanted = new Set(target);
  const ramparts = state.walls.filter((w) => isRampart(byId.get(w.buildingId)));
  const old = ramparts.filter((w) => !wanted.has(w.edge));
  const standing = new Set(ramparts.filter((w) => wanted.has(w.edge)).map((w) => w.edge));
  const free = rich({ ...state, walls: state.walls.filter((w) => !old.includes(w)) }, defs);
  const missing = new Set(target.filter((e) => !standing.has(e)));
  const none: LinePlan = { state, ok: false, reason: 'السور على حدود القرية الحالية', edges: [], blocked: [], detour: [], moved: 0, added: 0, removed: 0, cost: {}, warnings: [] };
  if (!missing.size && !old.length) return none;
  // ما لا تسمح به الأرض (ماء أو طريق يعبر) يبقى مفتوحًا ويُنبَّه إليه / What the land refuses (water, a road along it) stays open and is pointed out
  const refused = [...missing].filter((e) => !checkWallEdge(defs, world, free, wallDef, e, now).ok);
  for (const e of refused) missing.delete(e);
  const isGate = (p: PlacedRoad) => byId.get(p.buildingId)?.model === 'gate';
  const placed: PlacedRoad[] = [];
  const dropped: PlacedRoad[] = [];
  // ضلعا البوابة الرئيسية ينتقلان معًا إلى أقرب موضعين متجاورين / A main gate's two edges move together to the nearest adjacent pair
  const paired = new Set<PlacedRoad>();
  for (const gate of gateOpenings(old.filter(isGate).map((p) => p.edge).sort()).filter((o) => o.main)) {
    const pair = edgesOf(gate);
    const [first, second] = pair.map((e) => old.find((p) => p.edge === e));
    if (!first || !second) continue;
    const next = (e: string) => shift(e, gate.horizontal ? 1 : 0, gate.horizontal ? 0 : 1);
    const spot = [...missing].filter((e) => e[0] === first.edge[0] && missing.has(next(e))).sort((a, b) => gap(a, first.edge) - gap(b, first.edge))[0];
    if (!spot) continue;
    for (const [piece, edge] of [[first, spot], [second, next(spot)]] as const) {
      missing.delete(edge);
      paired.add(piece);
      placed.push(rebuilt(piece, edge, byId.get(piece.buildingId)!, now));
    }
  }
  for (const piece of old.filter((p) => !paired.has(p)).sort((a, b) => Number(isGate(b)) - Number(isGate(a)))) {
    const near = [...missing].filter((e) => !isGate(piece) || e[0] === piece.edge[0]).sort((a, b) => gap(a, piece.edge) - gap(b, piece.edge))[0];
    if (!near) {
      dropped.push(piece);
      continue;
    }
    missing.delete(near);
    placed.push(rebuilt(piece, near, byId.get(piece.buildingId)!, now));
  }
  const fresh = [...missing].map((edge): PlacedRoad => ({ uid: uid(), buildingId: wallDef.id, edge, startedAt: now, completesAt: now + wallDef.buildSeconds * 1000 }));
  if (!placed.length && !fresh.length && !dropped.length) return none;
  const plan = settle(state, { ...state, walls: state.walls.filter((w) => !old.includes(w)) }, defs, world, now, placed, fresh, dropped);
  if (refused.length && !plan.warnings.length) plan.warnings.push(`تبقى ${refused.length} قطعة مفتوحة حيث الماء أو طريق قائم`);
  return { ...plan, blocked: [...plan.blocked, ...refused] };
}
