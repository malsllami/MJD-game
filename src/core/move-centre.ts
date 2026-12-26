// مسؤولية الملف: نقل مركز المدينة إلى موقعه المحجوز كمنطق نقي — القصر، والبوابة وسوقها، والمباني الإدارية، والمحاور والطريق المحيطي
// File responsibility: moving the city's centre to its reserved site as pure logic — the palace, the gate with its market, the offices, the axes and the ring road

import { compoundAt } from './city-centre';
import { brokenPlan } from './city-planner';
import { CENTRE_AROUND, edgeBetween, edgeCorners, edgeTiles, hubCorners, isRoad, isUnderConstruction, missingResources, pay, roadPassage, tileEdges, tileKey } from './economy';
import { cityGate, outwardOf, type Spot } from './gate-plan';
import { fixedReason, onCentreSite, relocate, type GroupMove } from './group-move';
import { edgesOf, gateAxis, gateSpots, mainGates, marketGateEdges, planGate, sideOf } from './main-gates';
import { zoneTest } from './placement-guide';
import { GATE, gateCorners, guardRoads, joinedPlaces, layDetours } from './road-guard';
import type { BuildingDef, GameDefinitions, GameState, PlacedRoad, World } from './types';
import { isWallRoad } from './wall-road';
import { borderEdges } from './wall-spacing';

export interface CentreMove extends GroupMove {
  /** أضلاع البوابة في موضعها الجديد؛ فارغة إن بقيت مكانها / The gate's edges at its new place; empty when it stays */
  gate: string[];
  roadsAdded: string[];
  roadsRemoved: string[];
}

/** مواضع البوابة التي تُجرَّب قبل أن تبقى مكانها / Gate places tried before leaving it where it is */
const GATE_TRIES = 4;

const cornerKeys = (edge: string): string[] => edgeCorners(edge).map(([x, z]) => tileKey(x, z));

/** البوابة التي يفتح عليها القصر، ومواضعها على سورها من الأقرب إلى محوره الجديد / The gate the palace faces, and its places along its wall from the nearest to the new axis */
function gatePlaces(state: GameState, defs: GameDefinitions, world: World, road: BuildingDef): { from: string[]; spots: Spot[] } {
  const centre = state.settlement;
  const front = cityGate(marketGateEdges(state, defs), centre);
  if (!front) return { from: [], spots: [] };
  const flat = front.horizontal;
  const off = (p: Spot) => (flat ? Math.abs(p.x - centre.x) : Math.abs(p.z - centre.z));
  const side = sideOf(front, centre);
  const out = outwardOf(front, centre);
  const beyond = (p: Spot) => edgeBetween(p, flat ? { x: p.x, z: p.z + out } : { x: p.x + out, z: p.z });
  // ما يخرج من البوابة يحتاج أرضًا أمام موضعها الجديد يمر فيها / What leaves through the gate needs land to run on before its new place
  const leads = state.roads.some((r) => r.edge === beyond({ x: front.x, z: front.z }));
  const { allowed } = roadPassage(defs, world, state, road);
  const spots = gateSpots(state, defs)
    .filter((p) => off(p) < off(front) && sideOf({ ...p, horizontal: flat, main: true }, centre) === side && (!leads || allowed(beyond(p))))
    .sort((p, q) => off(p) - off(q) || Math.hypot(p.x - front.x, p.z - front.z) - Math.hypot(q.x - front.x, q.z - front.z));
  return { from: edgesOf(front), spots: spots.slice(0, GATE_TRIES) };
}

/** قطع صارت نهايات سائبة بسبب النقل، فلا تصل شيئًا ولا يطل عليها مبنى؛ ما كان سائبًا قبله يبقى كما رسمه اللاعب / Pieces the move left as loose ends, joining nothing and fronting no building; what was loose before stays as the player drew it */
function looseEnds(before: GameState, after: GameState, defs: GameDefinitions, now: number): Set<string> {
  const joints = (s: GameState) => new Set([...hubCorners(s), ...mainGates(s, defs).flatMap((g) => edgesOf(g).flatMap((e) => gateCorners(s, e)))]);
  const count = (roads: readonly PlacedRoad[]) => {
    const n = new Map<string, number>();
    for (const r of roads) for (const k of cornerKeys(r.edge)) n.set(k, (n.get(k) ?? 0) + 1);
    return n;
  };
  const [oldJoints, joined] = [joints(before), joints(after)];
  const was = count(before.roads);
  const wasLoose = (k: string) => was.get(k) === 1 && !oldJoints.has(k);
  const fronted = new Set(after.buildings.flatMap((b) => tileEdges(b.x, b.z)));
  const stood = new Set(before.roads.map((r) => r.edge));
  const gone = new Set<string>();
  for (let more = true; more;) {
    more = false;
    const left = after.roads.filter((r) => !gone.has(r.edge));
    const n = count(left);
    const loose = left.filter((r) => stood.has(r.edge) && !isWallRoad(r) && !fronted.has(r.edge) && cornerKeys(r.edge).some((k) => n.get(k) === 1 && !joined.has(k) && !wasLoose(k))).map((r) => r.edge);
    if (!loose.length) break;
    for (const e of guardRoads({ ...after, roads: left }, defs, loose, now).free) {
      gone.add(e);
      more = true;
    }
  }
  return gone;
}

const refusal = (state: GameState, reason: string, plan?: Partial<CentreMove>): CentreMove => ({ moves: [], cost: {}, stuck: [], gate: [], roadsAdded: [], roadsRemoved: [], ...plan, ok: false, reason, state });

/**
 * خطة نقل المركز كاملة على نسخة من الحالة: القصر، ثم البوابة وسوقها، ثم المحاور والطريق المحيطي، ثم المباني الإدارية، ثم وصل ما انقطع، ثم إزالة القديم.
 * إن بقي مبنى أو بوابة بلا وصل تُرفض كلها. الطرق القديمة يُعاد استعمالها مجانًا، والمباني بثمن النقل المعتاد
 * The whole move worked out on a copy: the palace, then the gate with its market, the axes and ring, the offices, joining what was cut, then removing the old.
 * If one building or gate is left unjoined all of it is refused. Old road pieces are reused for free; buildings cost the usual moving price
 */
export function planCentreMove(state: GameState, defs: GameDefinitions, world: World, now: number, uid: () => string): CentreMove {
  const refuse = (reason: string): CentreMove => refusal(state, reason);
  const site = state.centreSite;
  if (!site) return refuse('احجز موقع المركز الجديد أولًا');
  const occupied = onCentreSite(state, defs).movable.length;
  if (occupied) return refuse('أخلِ الموقع أولًا');
  const r = state.settlement.radius ?? 0;
  const body = new Set(compoundAt(site, r));
  const within = (edge: string) => edgeTiles(edge).every(([x, z]) => body.has(tileKey(x, z)));
  if (state.buildings.some((b) => body.has(tileKey(b.x, b.z)))) return refuse('في موقع القصر منشأة لا تُنقل؛ احجز موقعًا آخر');
  if (state.walls.some((w) => within(w.edge))) return refuse('تمر في موقع القصر قناة أو سور؛ أزلها أو احجز موقعًا آخر');
  const road = defs.buildings.find((b) => isRoad(b) && b.stage === defs.stages[0].id);
  if (!road) return refuse('لا طريق معرّف في قاعدة البيانات');

  // القصر: موضعه وحده يتغير، ويُحفظ موضع التأسيس لأن شبكة الأرض تُقاس منه / The palace: only its place changes, and the founding place is kept, the land's grid being measured from it
  const { centreSite: _done, ...rest } = state;
  const rich = Object.fromEntries(defs.resources.map((q) => [q.id, 1e12]));
  const next: GameState = {
    ...rest, resources: rich, origin: state.origin ?? { x: state.settlement.x, z: state.settlement.z },
    settlement: { ...state.settlement, x: site.x, z: site.z }, roads: state.roads.filter((p) => !within(p.edge)),
  };
  // البوابة في أقرب موضع تنجح معه الخطة كلها، وإلا بقيت مكانها / The gate goes to the nearest place the whole plan works with, or stays
  const { from, spots } = gatePlaces(next, defs, world, road);
  for (const spot of spots) {
    const slid = planGate(next, defs, world, spot, now, uid, from);
    // محورها يُرسم من جديد بعد الطريق المحيطي ليستعمله، فلا يبقى مساران / Its axis is laid again after the ring so as to use it, leaving no double road
    const laid = new Set(slid.axis);
    const plan = slid.ok ? settle(state, { ...slid.state, roads: slid.state.roads.filter((p) => !laid.has(p.edge)) }, slid.edges, defs, world, road, now, uid) : null;
    if (plan?.ok) return plan;
  }
  return settle(state, next, [], defs, world, road, now, uid);
}

/** ما بعد القصر والبوابة: المحاور والطريق المحيطي، ثم المباني الإدارية، ثم وصل ما انقطع، ثم إزالة القديم وحساب الثمن / After the palace and gate: the axes and ring, the offices, joining what was cut, then removing the old and pricing it */
function settle(state: GameState, placed: GameState, gate: string[], defs: GameDefinitions, world: World, road: BuildingDef, now: number, uid: () => string): CentreMove {
  const refuse = (reason: string, plan?: Partial<CentreMove>): CentreMove => refusal(state, reason, plan);
  const site = placed.settlement;
  const r = site.radius ?? 0;
  const rich = placed.resources;
  let next = placed;
  const lay = (edges: Iterable<string>) => {
    const standing = new Set(next.roads.map((p) => p.edge));
    const fresh = [...new Set(edges)].filter((e) => !standing.has(e));
    if (fresh.length) next = { ...next, roads: [...next.roads, ...fresh.map((edge): PlacedRoad => ({ uid: uid(), buildingId: road.id, edge, startedAt: now, completesAt: now }))] };
  };
  const { allowed } = roadPassage(defs, world, next, road);
  lay(borderEdges(new Set(compoundAt(site, r + CENTRE_AROUND))).filter(allowed));
  for (const opening of mainGates(next, defs)) {
    const axis = gateAxis(next, defs, world, opening);
    if (!axis) return refuse('لا مسار يصل إحدى البوابات بالقصر في موقعه الجديد');
    lay(axis);
  }

  // المباني الإدارية والسوق المركزي تلحق بالقصر إن بعدت عن منطقتها / Offices and the central market follow the palace when left outside their zone
  const front = new Set(compoundAt(site, r).map((k) => k.split(',').map(Number)).filter(([, z]) => z === site.z - r).map(([x, z]) => tileKey(x, z - 1)));
  const offices = next.buildings.filter((b) => {
    const def = defs.buildings.find((d) => d.id === b.buildingId)!;
    if ((def.zone !== 'administrative' && def.id !== defs.world.marketBuilding) || fixedReason(def) || isUnderConstruction(b, now) || (b.upgradeCompletesAt ?? 0) > now) return false;
    return !(zoneTest(defs, next, def, now)?.(b.x, b.z) ?? true);
  });
  const moved = relocate(next, defs, world, offices, () => site, front, now);
  next = { ...moved.state, resources: rich };

  const joined = layDetours(state, next, defs, world, now, new Set());
  if (!joined) return refuse('مبنى أو بوابة يبقى بلا طريق بعد النقل، فلم يتغير شيء');
  next = joined.state;
  const loose = looseEnds(state, next, defs, now);
  next = { ...next, roads: next.roads.filter((p) => !loose.has(p.edge)) };

  // كل قطعة جديدة تأخذ قطعة قديمة أُزيلت قبل أن تُشترى، وتكتمل فورًا فلا يتوقف مبنى / Each new piece takes a removed old one before any is bought, and finishes at once so no building stops
  const had = new Set(state.roads.map((p) => p.edge));
  const has = new Set(next.roads.map((p) => p.edge));
  const pool = state.roads.filter((p) => !has.has(p.edge));
  const roadsRemoved = pool.map((p) => p.edge);
  const roadsAdded = [...has].filter((e) => !had.has(e));
  const spare = pool.filter((p) => !isWallRoad(p) && p.buildingId === road.id);
  let paid = 0;
  const roads = next.roads.map((p): PlacedRoad => {
    if (had.has(p.edge)) return p;
    const old = spare.shift();
    if (!old) paid++;
    return { ...(old ?? p), edge: p.edge, startedAt: now, completesAt: now };
  });
  const cost = { ...moved.cost };
  if (paid) for (const [id, n] of Object.entries(road.cost)) cost[id] = (cost[id] ?? 0) + n * paid;
  next = { ...next, roads, resources: pay(state.resources, cost) };

  const plan: CentreMove = { ok: true, reason: '', state: next, moves: moved.moves, cost, stuck: moved.stuck, gate, roadsAdded, roadsRemoved };
  const shortage = missingResources(defs, state, cost);
  if (shortage) return refuse(`الموارد غير كافية؛ ينقص ${shortage}`, { ...plan });
  // قطعتا البوابة المنقولة بمعرفين جديدين، فتُفحص البوابات القائمة بعد النقل كلها / A moved gate's pieces have new ids, so every gate standing after the move is checked instead
  const linked = joinedPlaces(next, defs, now);
  const gates = new Set(mainGates(next, defs).flatMap(edgesOf));
  if (next.walls.some((w) => gates.has(w.edge) && !linked.has(GATE + w.uid))) return refuse('بوابة تبقى بلا طريق بعد النقل، فلم يتغير شيء');
  const broken = brokenPlan({ ...state, walls: next.walls }, next, defs, world, now, new Set(moved.moves.map((m) => m.uid)));
  return broken ? refuse(broken) : plan;
}

