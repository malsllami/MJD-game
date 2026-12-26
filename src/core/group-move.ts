// مسؤولية الملف: نقل مجموعة مبانٍ من نوع واحد، وإخلاء موقع المركز الجديد، كمنطق نقي — كل الخطة تنجح أو لا يتغير شيء
// File responsibility: moving a group of buildings of one kind, and clearing the new centre's site, as pure logic — the whole plan succeeds or nothing changes

import { reserveAt } from './city-centre';
import { checkPlacement, costShare, missingResources, movePercent, pay, tileKey } from './economy';
import { buildSites } from './placement-guide';
import type { BuildingDef, GameDefinitions, GameState, PlacedBuilding, World } from './types';

interface Point {
  x: number;
  z: number;
}

export interface GroupMove {
  ok: boolean;
  reason: string;
  /** الحالة بعد النقل / The state after moving */
  state: GameState;
  moves: { uid: string; name: string; from: Point; to: Point }[];
  cost: Record<string, number>;
  /** ما بقي في مكانه، ولماذا / What stays, and why */
  stuck: { uid: string; name: string; reason: string }[];
}

/** لماذا لا يُنقل المبنى؛ وnull إن كان يُنقل / Why a building cannot move, or null when it can */
export function fixedReason(def: BuildingDef): string | null {
  if (def.model === 'well') return 'البئر لا يُنقل';
  if (def.model === 'pond') return 'البحيرة لا تُنقل';
  if (def.model !== 'field' && def.requiresDeposit) return 'منشأة المكمن لا تُنقل عن مكمنها';
  return null;
}

/** المباني التي يمكن نقلها مع هذا المبنى: من نوعه نفسه / The buildings that can move with this one: those of its kind */
export const sameKind = (state: GameState, uid: string): PlacedBuilding[] => {
  const id = state.buildings.find((b) => b.uid === uid)?.buildingId;
  return state.buildings.filter((b) => b.buildingId === id);
};

const near = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

/** ينقل المباني إلى أقرب المواقع المناسبة من هدف كل منها؛ يعيد الحالة وما تعذر / Moves buildings to the suitable places nearest each one's target; returns the state and what could not go */
export function relocate(state: GameState, defs: GameDefinitions, world: World, group: readonly PlacedBuilding[], targetOf: (b: PlacedBuilding) => Point, barred: ReadonlySet<string>, now: number): Omit<GroupMove, 'ok' | 'reason'> {
  const byId = new Map(defs.buildings.map((b) => [b.id, b]));
  const percent = movePercent(defs, state, now);
  const going = new Set(group.map((b) => b.uid));
  let left: GameState = { ...state, buildings: state.buildings.filter((b) => !going.has(b.uid)) };
  const places = new Map<string, Point>();
  const cost: Record<string, number> = {};
  const stuck: GroupMove['stuck'] = [];
  const sites = new Map<string, Point[]>();
  for (const b of group) {
    const def = byId.get(b.buildingId)!;
    if (!sites.has(def.id)) sites.set(def.id, buildSites(defs, world, left, def, now).open.filter((k) => !barred.has(k)).map((k) => { const [x, z] = k.split(',').map(Number); return { x, z }; }));
    const target = targetOf(b);
    // المواقع من الأقرب إلى الهدف، وأولها ما يقبل المبنى فعلًا / Places from the nearest to the target; the first that truly takes the building
    const spot = sites.get(def.id)!.filter((p) => !left.buildings.some((o) => o.x === p.x && o.z === p.z)).sort((p, q) => near(p, target) - near(q, target) || p.z - q.z || p.x - q.x)
      .find((p) => checkPlacement(defs, world, left, def, world.tiles[p.z * world.settings.tilesX + p.x], now, { alreadyBuilt: true, cost: {} }).ok);
    if (!spot) stuck.push({ uid: b.uid, name: def.name, reason: 'لا موقع مناسب له' });
    const at = spot ?? { x: b.x, z: b.z };
    places.set(b.uid, at);
    left = { ...left, buildings: [...left.buildings, { ...b, ...at }] };
    if (spot && (spot.x !== b.x || spot.z !== b.z)) for (const [id, n] of Object.entries(costShare(def.cost, percent))) cost[id] = (cost[id] ?? 0) + n;
  }
  // المبنى نفسه بمعرفه ومستواه وسكانه، ويتغير موضعه وحده / The same building with its id, level and residents; only its place changes
  const buildings = state.buildings.map((b) => { const to = places.get(b.uid); return !to || (to.x === b.x && to.z === b.z) ? b : { ...b, ...to }; });
  const moves = buildings.flatMap((b, i) => (b === state.buildings[i] ? [] : [{ uid: b.uid, name: byId.get(b.buildingId)!.name, from: { x: state.buildings[i].x, z: state.buildings[i].z }, to: { x: b.x, z: b.z } }]));
  return { state: { ...state, resources: pay(state.resources, cost), buildings }, moves, cost, stuck };
}

/** خطة نقل مجموعة من نوع واحد إلى جوار target / A plan for moving a group of one kind beside target */
export function planGroupMove(state: GameState, defs: GameDefinitions, world: World, uids: readonly string[], target: Point, now: number): GroupMove {
  const chosen = new Set(uids);
  const group = state.buildings.filter((b) => chosen.has(b.uid));
  const refuse = (reason: string, plan?: Omit<GroupMove, 'ok' | 'reason'>): GroupMove => ({ moves: [], cost: {}, stuck: [], ...plan, ok: false, reason, state });
  if (!group.length) return refuse('اختر مبنى واحدًا على الأقل');
  if (new Set(group.map((b) => b.buildingId)).size > 1) return refuse('المجموعة من نوع واحد فقط');
  const fixed = fixedReason(defs.buildings.find((d) => d.id === group[0].buildingId)!);
  if (fixed) return refuse(fixed);
  const plan = relocate(state, defs, world, group, () => target, new Set(), now);
  if (plan.stuck.length) return refuse(`المواقع المناسبة تكفي ${group.length - plan.stuck.length} من ${group.length}`, plan);
  if (!plan.moves.length) return refuse('المباني في هذا الموضع الآن', plan);
  const shortage = missingResources(defs, state, plan.cost);
  return shortage ? refuse(`الموارد غير كافية؛ ينقص ${shortage}`, plan) : { ...plan, ok: true, reason: '' };
}

/** المباني على الموقع المحجوز للمركز، وما لا يُنقل منها / The buildings on the centre's reserved site, and those that cannot move */
export function onCentreSite(state: GameState, defs: GameDefinitions): { movable: PlacedBuilding[]; fixed: PlacedBuilding[] } {
  if (!state.centreSite) return { movable: [], fixed: [] };
  const reserve = new Set(reserveAt(state.centreSite, state.settlement.radius ?? 0));
  const here = state.buildings.filter((b) => reserve.has(tileKey(b.x, b.z)));
  const stays = (b: PlacedBuilding) => !!fixedReason(defs.buildings.find((d) => d.id === b.buildingId)!);
  return { movable: here.filter((b) => !stays(b)), fixed: here.filter(stays) };
}

/** خطة إخلاء الموقع المحجوز: كل مبنى إلى أقرب موقع يناسبه خارجه / A plan clearing the reserved site: each building to the nearest place that suits it outside */
export function planClearing(state: GameState, defs: GameDefinitions, world: World, now: number): GroupMove {
  const none: GroupMove = { ok: false, reason: 'الموقع خالٍ', state, moves: [], cost: {}, stuck: [] };
  const { movable } = onCentreSite(state, defs);
  if (!state.centreSite || !movable.length) return none;
  const plan = relocate(state, defs, world, movable, (b) => b, new Set(reserveAt(state.centreSite, state.settlement.radius ?? 0)), now);
  if (plan.stuck.length) return { ...plan, ok: false, state, reason: `لا موقع مناسب لـ${[...new Set(plan.stuck.map((s) => s.name))].join('، ')}` };
  const shortage = missingResources(defs, state, plan.cost);
  return shortage ? { ...plan, ok: false, state, reason: `الموارد غير كافية؛ ينقص ${shortage}` } : { ...plan, ok: true, reason: '' };
}
