// مسؤولية الملف: نماذج تخطيط المدينة كمنطق نقي — يوزع مباني القرية وشوارعها حسب النموذج على نسخة من الحالة، ويعيد خطة كاملة بتكلفتها وما تعذر، دون تغيير شيء
// File responsibility: city layout models as pure logic — rearranges the village's buildings and streets by the model on a copy of the state, and returns a full plan with its cost and what could not move, changing nothing

import {
  checkPlacement, checkRoadEdge, connectedRoads, costShare, edgeBetween, edgeCorners, edgeTiles, hasRoadAccess, isRoad, isSettlementTile, isUnderConstruction,
  isWaterTile, missingResources, movePercent, PAVING_MODELS, pay, tileEdges, tileKey, wallAt,
} from './economy';
import { moveWallToBorder, villageTiles } from './line-move';
import { isOutwork } from './outskirts';
import { zoneTest } from './placement-guide';
import { joinedPlaces } from './road-guard';
import { isWallRoad } from './wall-road';
import { borderEdges, isWallSpaced, touchesWall } from './wall-spacing';
import type { BuildingDef, GameDefinitions, GameState, PlacedBuilding, PlacedRoad, World } from './types';

export type LayoutId = 'orderly' | 'traditional' | 'central' | 'districts';
export const LAYOUTS: { id: LayoutId; name: string; about: string }[] = [
  { id: 'orderly', name: 'المنظم', about: 'شوارع مستقيمة ومبانٍ في قطاعات' },
  { id: 'traditional', name: 'التقليدي', about: 'أزقة متعرجة وبيوت متقاربة' },
  { id: 'central', name: 'المركزي', about: 'السوق حول الساحة وشوارع تتفرع منها' },
  { id: 'districts', name: 'المتكامل', about: 'أحياء منفصلة للسكن والتجارة والتخزين والخدمات' },
];

/** مجموعة المبنى في التخطيط / A building's group in the layout */
export type Group = 'home' | 'trade' | 'store' | 'service';

export interface CityPlan {
  layout: LayoutId;
  state: GameState;
  ok: boolean;
  reason: string;
  moved: { uid: string; name: string; from: { x: number; z: number }; to: { x: number; z: number } }[];
  /** مبانٍ أراد النموذج نقلها فتعذر، وتبقى مكانها / Buildings the model wanted to move but could not; they stay */
  stuck: { name: string; reason: string }[];
  roadsAdded: string[];
  roadsRemoved: number;
  /** قطع طريق زادت على القائم فتُدفع / Road pieces beyond the existing ones, which are paid for */
  roadsPaid: number;
  wallMoved: number;
  cost: Record<string, number>;
}

interface Point {
  x: number;
  z: number;
}
const split = (key: string) => key.split(',').map(Number) as [number, number];
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
/** رقم ثابت من 0 إلى 1 لموضع / A stable number from 0 to 1 per place */
const noise = (x: number, z: number, seed: number) => (Math.imul((x * 73856093) ^ (z * 19349663) ^ (seed * 83492791), 2654435761) >>> 0) / 2 ** 32;

export function groupOf(def: BuildingDef, defs: GameDefinitions): Group {
  if (def.housing) return 'home';
  if (def.id === defs.world.marketBuilding || def.profession === 'trader') return 'trade';
  return Object.keys(def.storage).length ? 'store' : 'service';
}

/** هل يمر شارع النموذج بهذه الحافة؟ dx وdz بعد زاويتها عن محور القرية ومركزها / Does the model's street run along this edge? dx and dz are its corner's distance from the village's axis and centre */
function onStreet(layout: LayoutId, edge: string, centre: Point, r: number): boolean {
  const flat = edge[0] === 'h';
  const [x, z] = split(edge.slice(2));
  const [dx, dz] = [x - centre.x, z - centre.z];
  const every = (v: number, n: number) => ((v % n) + n) % n === 0;
  switch (layout) {
    case 'orderly':
      return flat ? every(dz + r, 2) : every(dx, 4);
    case 'traditional': {
      // كل زقاق ينحرف مربعًا كل بضع خطوات، فلا يستقيم خطه / Each alley steps aside a tile every few paces, so its line never runs straight
      const bend = (v: number) => (((Math.floor(v / 2) % 2) + 2) % 2 ? 1 : 0);
      if (flat) return every(dz + r + bend(dx), 3);
      return every(dx, 2) && (((dz + r) % 3) + 3) % 3 === 2;
    }
    case 'central': {
      // حلقتان حول الساحة، وأربعة شوارع تتفرع منها / Two rings around the square, and four streets branching from it
      const ring = (n: number) => (flat ? (dz === -n || dz === n + 1) && dx >= -n && dx < n + 1 : (dx === -n || dx === n + 1) && dz >= -n && dz < n + 1);
      return ring(r + 1) || ring(r + 3) || (flat ? dz === 0 || dz === 1 : dx === 0 || dx === 1);
    }
    case 'districts':
      // شارعان كبيران يفصلان الأحياء، وفي كل حي شارع أوسط / Two main streets part the districts, with a middle street in each
      return flat ? dz === -r || dz === r + 1 || every(dz + r, 3) : dx === 0 || dx === -r - 1 || dx === r + 2 || every(dx, 6);
  }
}

/** الشوارع التي يقوم عليها شكل النموذج، تُرصف كاملة / The streets a model's shape rests on, laid in full */
function isSpine(layout: LayoutId, edge: string, centre: Point, r: number): boolean {
  if (!onStreet(layout, edge, centre, r)) return false;
  const flat = edge[0] === 'h';
  const [x, z] = split(edge.slice(2));
  const [dx, dz] = [x - centre.x, z - centre.z];
  switch (layout) {
    case 'orderly': return flat ? dz === -r || dz === r + 2 : false;
    case 'traditional': return flat ? dz <= -r && dz >= -r - 1 : dz === -r - 1;
    case 'central': return Math.max(Math.abs(dx), Math.abs(dz)) <= r + 2 || (flat ? dz === 0 : dx === 0);
    case 'districts': return flat ? dz === -r || dz === r + 1 : dx === 0;
  }
}

/** ملاءمة المربع لمجموعة المبنى في النموذج؛ الأعلى أولى / How well a tile suits a building's group in the model; higher is better */
function fitness(layout: LayoutId, group: Group, t: Point, centre: Point, r: number, homes: Point[]): number {
  const [dx, dz] = [t.x - centre.x, t.z - centre.z];
  const far = Math.max(Math.abs(dx), Math.abs(dz));
  const front = dz < -r;
  const right = dx >= 0;
  switch (layout) {
    case 'orderly': {
      const sector = group === 'home' ? front : group === 'trade' ? front && Math.abs(dx) <= 3 : group === 'store' ? !front && right : !front && !right;
      // صفوف كاملة: الأقرب إلى الساحة صفًا ثم عمودًا / Whole rows: nearest the square by row, then by column
      return (sector ? 60 : 0) - Math.abs(dz) * 3 - Math.abs(dx);
    }
    case 'traditional': {
      const near = homes.filter((h) => Math.max(Math.abs(h.x - t.x), Math.abs(h.z - t.z)) <= 1).length;
      const cluster = group === 'home' ? (near ? 14 - Math.max(0, near - 3) * 8 : 0) : -near * 2;
      return cluster + noise(t.x, t.z, 7) * 10 - far * 1.5 + (front && group === 'home' ? 6 : 0);
    }
    case 'central': {
      const want = { trade: r + 1, service: r + 2, home: r + 3, store: r + 5 }[group];
      return -Math.abs(far - want) * 10 - (group === 'trade' && !front ? 8 : 0) - Math.min(Math.abs(dx), Math.abs(dz)) * 0.3;
    }
    case 'districts': {
      const own = { home: front && !right, trade: front && right, store: !front && right, service: !front && !right }[group];
      return (own ? 60 : front && group === 'home' ? 20 : 0) - Math.hypot(dx, dz) * 2;
    }
  }
}

/**
 * يحسب الخطة كاملة على نسخة من الحالة. لا يتحرك: مجمع الحكم، والبوابة وطريقها، والقنوات والآبار، وما على أرض العمل، وما يُبنى أو يُرقّى
 * Works the whole plan out on a copy of the state. What never moves: the compound, the gate and its road, canals and wells, whatever is on the working land, and anything being built or upgraded
 */
export function planCity(state: GameState, defs: GameDefinitions, world: World, layout: LayoutId, now: number, uid: () => string): CityPlan {
  const byId = new Map(defs.buildings.map((b) => [b.id, b]));
  const defOf = (b: PlacedBuilding) => byId.get(b.buildingId)!;
  const road = defs.buildings.find((b) => isRoad(b) && b.stage === defs.stages[0].id)!;
  const centre = { x: state.settlement.x, z: state.settlement.z };
  const r = state.settlement.radius ?? 0;
  const none: CityPlan = { layout, state, ok: false, reason: '', moved: [], stuck: [], roadsAdded: [], roadsRemoved: 0, roadsPaid: 0, wallMoved: 0, cost: {} };
  const rich = (s: GameState): GameState => ({ ...s, resources: Object.fromEntries(defs.resources.map((x) => [x.id, 1e12])) });

  // السور أولًا على الحدود الحالية، إن كان قديمًا / The wall first goes to the present border, if it is an old one
  const wall = isWallSpaced(defs) && state.walls.some((w) => byId.get(w.buildingId)?.model === 'wall') ? moveWallToBorder(rich(state), defs, world, now, uid) : null;
  const walled = wall?.ok && wall.moved ? { ...wall.state, resources: state.resources } : state;
  const cost: Record<string, number> = walled === state ? {} : { ...wall!.cost };
  const add = (more: Record<string, number>, n = 1) => { for (const [id, v] of Object.entries(more)) cost[id] = (cost[id] ?? 0) + v * n; };

  const village = new Set(villageTiles(state, defs));
  const inner = (edge: string) => edgeTiles(edge).every(([x, z]) => village.has(tileKey(x, z)));
  const around = new Set(borderEdges(village));
  // الطريق الرئيسي من واجهة المجمع إلى البوابة / The main road from the compound's front to the gate
  const main = new Set<string>();
  for (let z = centre.z - r; village.has(tileKey(centre.x, z - 1)) || village.has(tileKey(centre.x - 1, z - 1)); z--) main.add(edgeBetween({ x: centre.x, z }, { x: centre.x, z: z - 1 }));

  const freeRoad = { ...road, cost: {} };
  const bare = rich({ ...walled, roads: [] });
  const standing = new Map(walled.roads.map((p) => [p.edge, p]));
  const passable = new Set<string>();
  const pattern = new Set<string>();
  for (const key of village) for (const edge of tileEdges(...split(key))) {
    if (passable.has(edge) || !inner(edge) || wallAt(walled, edge)) continue;
    if (!standing.has(edge) && !checkRoadEdge(defs, world, bare, freeRoad, edge).ok) continue;
    passable.add(edge);
    if (main.has(edge) || onStreet(layout, edge, centre, r)) pattern.add(edge);
  }
  // ما يبقى من الطرق مهما كان النموذج: الرئيسي، والمحيطي، وما هو خارج القرية / Roads kept whatever the model: the main one, the ring, and those outside the village
  const kept = new Set([...standing.keys()].filter((e) => main.has(e) || around.has(e) || !inner(e)));
  for (const e of main) if (passable.has(e)) kept.add(e);

  const busy = (b: PlacedBuilding) => isUnderConstruction(b, now) || (b.upgradeCompletesAt ?? 0) > now;
  const immovable = (b: PlacedBuilding) => {
    const def = defOf(b);
    return !village.has(tileKey(b.x, b.z)) || isOutwork(def) || busy(b) || PAVING_MODELS.has(def.model) || def.model === 'well' || def.model === 'pond';
  };
  const stuck = new Map<string, string>(state.buildings.filter((b) => busy(b) && village.has(tileKey(b.x, b.z))).map((b) => [b.uid, 'تحت الإنشاء أو الترقية']));
  const movable = state.buildings.filter((b) => !immovable(b));
  const order: Record<Group, number> = { trade: 0, service: 1, store: 2, home: 3 };
  const places = new Map<string, string>();
  const frontRow = centre.z - r - 1;
  /** الساحة أمام المجمع ومدخلها تبقى خالية / The square before the compound and its way in stay clear */
  const square = (x: number, z: number) => z === frontRow && Math.abs(x - centre.x) <= 1;

  for (let round = 0; round <= movable.length; round++) {
    places.clear();
    const fixed = new Set(state.buildings.filter((b) => immovable(b) || stuck.has(b.uid)).map((b) => tileKey(b.x, b.z)));
    const slots = [...village].filter((k) => {
      const [x, z] = split(k);
      return !fixed.has(k) && !isSettlementTile(state, x, z) && !square(x, z) && !isWaterTile(world, x, z) && !touchesWall(walled, defs, x, z) && tileEdges(x, z).some((e) => pattern.has(e));
    });
    const drawn: GameState = { ...walled, buildings: [], roads: [...pattern].map((edge) => ({ uid: edge, buildingId: road.id, edge, startedAt: now, completesAt: now })) };
    const taken = new Set<string>();
    const homes: Point[] = [];
    let failed = false;
    const queue = movable.filter((b) => !stuck.has(b.uid)).sort((a, b) => order[groupOf(defOf(a), defs)] - order[groupOf(defOf(b), defs)] || a.uid.localeCompare(b.uid));
    const zones = new Map<string, ReturnType<typeof zoneTest>>();
    for (const b of queue) {
      const def = defOf(b);
      const group = groupOf(def, defs);
      if (!zones.has(def.id)) zones.set(def.id, zoneTest(defs, drawn, def, now));
      const inZone = zones.get(def.id);
      let best = '';
      let bestScore = -Infinity;
      for (const k of slots) {
        if (taken.has(k)) continue;
        const [x, z] = split(k);
        if (!def.allowedTerrain.includes(world.tiles[z * world.settings.tilesX + x].terrainId)) continue;
        // منطقة المبنى قبل كل شيء، ثم النموذج / The building's own zone before all, then the model
        const score = fitness(layout, group, { x, z }, centre, r, homes) + (!inZone || inZone(x, z) ? 1000 : 0);
        if (score > bestScore) [best, bestScore] = [k, score];
      }
      if (!best) {
        // يبقى مكانه، ويُعاد التوزيع حتى لا يأخذ غيره موضعه / It stays, and the round restarts so no other takes its place
        stuck.set(b.uid, 'لا موضع يناسبه في هذا النموذج');
        failed = true;
        break;
      }
      taken.add(best);
      places.set(b.uid, best);
      if (group === 'home') homes.push({ x: split(best)[0], z: split(best)[1] });
    }
    if (!failed) break;
  }
  // مبنيان من نوع واحد: من كان موضعه ضمن المواضع يبقى فيه بدل نقل بلا فائدة / Among buildings of one kind, whoever already stands on a chosen place stays there instead of a pointless move
  for (const id of new Set(movable.map((b) => b.buildingId))) {
    const same = movable.filter((b) => b.buildingId === id && places.has(b.uid));
    const free = new Set(same.map((b) => places.get(b.uid)!));
    const moving = same.filter((b) => !free.delete(tileKey(b.x, b.z)) || void places.set(b.uid, tileKey(b.x, b.z)));
    const left = [...free];
    for (const b of moving) places.set(b.uid, left.shift()!);
  }

  const buildings = state.buildings.map((b) => {
    const to = places.get(b.uid);
    if (!to) return b;
    const [x, z] = split(to);
    return x === b.x && z === b.z ? b : { ...b, x, z };
  });
  const moved = buildings.flatMap((b, i) => (b === state.buildings[i] ? [] : [{ uid: b.uid, name: defOf(b).name, from: { x: state.buildings[i].x, z: state.buildings[i].z }, to: { x: b.x, z: b.z } }]));
  for (const m of moved) add(costShare(defOf(state.buildings.find((b) => b.uid === m.uid)!).cost, movePercent(defs, state, now)));

  // شوارع النموذج: هيكله كاملًا وما يطل عليه مبنى؛ وإن لم تكفِ الموارد فالضروري وحده / The model's streets: its whole frame and whatever fronts a building; with too few resources, only what is needed
  const homesFirst = buildings.filter((b) => village.has(tileKey(b.x, b.z))).sort((a, c) => Math.hypot(a.x - centre.x, a.z - centre.z) - Math.hypot(c.x - centre.x, c.z - centre.z));
  const streets = (full: boolean): Set<string> => {
    const wanted = new Set(kept);
    if (full) {
      for (const e of pattern) if (isSpine(layout, e, centre, r)) wanted.add(e);
      for (const b of homesFirst) for (const e of tileEdges(b.x, b.z)) if (pattern.has(e)) wanted.add(e);
    }
    const laid = joinedEdges(wanted, state);
    for (const b of homesFirst) {
      const linked = tileEdges(b.x, b.z).some((e) => laid.has(e)) || DIRS.some(([dx, dz]) => isSettlementTile(state, b.x + dx, b.z + dz));
      if (!linked) for (const e of shortest(laid, new Set(tileEdges(b.x, b.z)), passable, pattern, centre, r)) laid.add(e);
    }
    for (const e of kept) laid.add(e);
    return laid;
  };
  let net = streets(true);
  const extra = (n: Set<string>) => Math.max(0, [...n].filter((e) => !standing.has(e)).length - [...standing.keys()].filter((e) => !n.has(e)).length);
  const total = Object.fromEntries([...new Set([...Object.keys(cost), ...Object.keys(road.cost)])].map((id) => [id, (cost[id] ?? 0) + (road.cost[id] ?? 0) * extra(net)]));
  if (missingResources(defs, state, total)) net = streets(false);

  // طريق السور المنقول معها يكتمل مثل بقية الشوارع / The road of a wall moved along with them finishes like the other streets
  const lasting = walled.roads.filter((p) => net.has(p.edge)).map((p) => (isWallRoad(p) && isUnderConstruction(p, now) ? { ...p, completesAt: now } : p));
  const spare = walled.roads.filter((p) => !net.has(p.edge));
  const lastingEdges = new Set(lasting.map((p) => p.edge));
  const roadsAdded = [...net].filter((e) => !lastingEdges.has(e));
  const pool = [...spare];
  // الطريق يكتمل فورًا لأنه إعادة ترتيب، فلا يتوقف مبنى أثناءها / Roads finish at once, this being a rearrangement, so no building stops meanwhile
  const laid = roadsAdded.map((edge): PlacedRoad => ({ ...(pool.shift() ?? { uid: uid(), buildingId: road.id }), edge, startedAt: now, completesAt: now }));
  const roadsPaid = Math.max(0, roadsAdded.length - spare.length);
  add(road.cost, roadsPaid);
  const resources = { ...pay(walled.resources, cost) };
  for (const p of pool) if (!isWallRoad(p)) for (const [id, n] of Object.entries(costShare(byId.get(p.buildingId)?.cost ?? {}, defs.world.demolishRefundPercent))) resources[id] = (resources[id] ?? 0) + n;
  const next: GameState = { ...walled, resources, buildings, roads: [...lasting, ...laid] };

  const plan: CityPlan = {
    ...none, state: next, ok: true, moved, roadsAdded, roadsRemoved: pool.length, roadsPaid, wallMoved: walled === state ? 0 : wall!.moved, cost,
    stuck: [...stuck].map(([id, reason]) => ({ name: defOf(state.buildings.find((b) => b.uid === id)!).name, reason })),
  };
  const refuse = (reason: string): CityPlan => ({ ...plan, ok: false, reason });
  if (!moved.length) return refuse('القرية على هذا التخطيط الآن');
  const shortage = missingResources(defs, state, cost);
  if (shortage) return refuse(`الموارد غير كافية؛ ينقص ${shortage}`);
  const broken = brokenPlan(state, next, defs, world, now, new Set(moved.map((m) => m.uid)));
  return broken ? refuse(broken) : plan;
}

/** ما يتصل من الحواف بمجمع الحكم / The edges joined to the government compound */
function joinedEdges(edges: ReadonlySet<string>, state: GameState): Set<string> {
  const byCorner = new Map<string, string[]>();
  for (const e of edges) for (const [x, z] of edgeCorners(e)) byCorner.set(tileKey(x, z), [...(byCorner.get(tileKey(x, z)) ?? []), e]);
  const r = state.settlement.radius ?? 0;
  const { x: sx, z: sz } = state.settlement;
  const queue = [...byCorner.keys()].filter((k) => {
    const [x, z] = split(k);
    return x >= sx - r && x <= sx + r + 1 && z >= sz - r && z <= sz + r + 1;
  });
  const seen = new Set(queue);
  const out = new Set<string>();
  for (let i = 0; i < queue.length; i++) for (const e of byCorner.get(queue[i])!) {
    out.add(e);
    for (const [x, z] of edgeCorners(e)) {
      const k = tileKey(x, z);
      if (!seen.has(k)) seen.add(k), queue.push(k);
    }
  }
  return out;
}

/** أقصر وصل من الشبكة إلى أحد أضلاع المربع، يفضّل شوارع النموذج / The shortest link from the network to one of a tile's sides, preferring the model's streets */
function shortest(net: Set<string>, sides: Set<string>, passable: Set<string>, pattern: Set<string>, centre: Point, r: number): string[] {
  const start = new Set([...net].flatMap((e) => edgeCorners(e).map(([x, z]) => tileKey(x, z))));
  start.add(tileKey(centre.x, centre.z - r));
  type Node = { at: string; cost: number; prev: Node | null; edge: string };
  let open: Node[] = [...start].map((at) => ({ at, cost: 0, prev: null, edge: '' }));
  const best = new Map<string, number>();
  while (open.length) {
    open.sort((a, b) => b.cost - a.cost);
    const node = open.pop()!;
    if (sides.has(node.edge)) {
      const out: string[] = [];
      for (let n: Node | null = node; n?.edge; n = n.prev) out.push(n.edge);
      return out;
    }
    const [x, z] = split(node.at);
    for (const [dx, dz] of DIRS) {
      const edge = edgeBetween({ x, z }, { x: x + dx, z: z + dz });
      if (!passable.has(edge)) continue;
      const at = tileKey(x + dx, z + dz);
      const cost = node.cost + (pattern.has(edge) ? 1 : 3);
      const seen = sides.has(edge) ? `${at}|${edge}` : at;
      if ((best.get(seen) ?? Infinity) <= cost) continue;
      best.set(seen, cost);
      open.push({ at, cost, prev: node, edge });
    }
  }
  return [];
}

/** ما يفسد الخطة، أو فراغ: لا يُفقد مبنى ولا يتغير مستواه أو أهله، ولا يُوضع في موضع غير صالح، ولا ينقطع طريقه / What breaks a plan, or nothing: no building is lost, changes level or residents, lands on an invalid place, or loses its road */
export function brokenPlan(before: GameState, after: GameState, defs: GameDefinitions, world: World, now: number, moved: ReadonlySet<string>): string {
  const byUid = new Map(after.buildings.map((b) => [b.uid, b]));
  if (after.buildings.length !== before.buildings.length) return 'الخطة تُفقد مبنى، فلم تُعتمد';
  if (new Set(after.buildings.map((b) => tileKey(b.x, b.z))).size !== after.buildings.length) return 'الخطة تضع مبنيين في موضع واحد، فلم تُعتمد';
  for (const b of before.buildings) {
    const { x: _x, z: _z, ...was } = b;
    const { x: _p, z: _q, ...is } = byUid.get(b.uid) ?? b;
    if (JSON.stringify(was) !== JSON.stringify(is)) return 'الخطة تغيّر حال مبنى، فلم تُعتمد';
  }
  const roads = connectedRoads(after, now);
  for (const id of moved) {
    const b = byUid.get(id)!;
    const def = defs.buildings.find((d) => d.id === b.buildingId)!;
    const check = checkPlacement(defs, world, after, def, world.tiles[b.z * world.settings.tilesX + b.x], now, { ignoreUid: id, alreadyBuilt: true, cost: {} });
    if (!check.ok) return `${def.name}: ${check.reason}`;
    if (!hasRoadAccess(after, b.x, b.z, roads)) return `${def.name} يبقى بلا طريق في هذا النموذج`;
  }
  const joined = joinedPlaces(after, defs, now);
  return [...joinedPlaces(before, defs, now)].every((id) => joined.has(id)) ? '' : 'الخطة تقطع الطريق عن مبنى أو بوابة، فلم تُعتمد';
}
