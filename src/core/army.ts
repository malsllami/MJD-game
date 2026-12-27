// مسؤولية الملف: الجيش كمنطق نقي — التجنيد من عمال المساكن العامة، وأسرّة الجنود، وغذاؤهم، ونزول رتبهم حين ينفد.
// أنواع الجنود من الشيت مرتبة بالرتبة، وأدناها الحارس. الجندي يبقى جنديًا ولا يعود إلى المهن
// File responsibility: the army as pure logic — recruiting from the public homes' labourers, soldiers' beds, their food, and losing rank when it runs out.
// Soldier types come from the sheet in rank order, the guard being the lowest. A soldier stays a soldier and never returns to the trades

import { isPublicHome } from './training';
import type { BuildingDef, GameDefinitions, GameState, PlacedBuilding, SoldierType } from './types';

/** المورد الذي يأكله الجنود / The resource soldiers eat */
export const FOOD = 'food';
const MINUTE_MS = 60_000;

type Counts = Record<string, number>;
type Running = (b: PlacedBuilding) => boolean;
export type RecruitCheck = { ok: true } | { ok: false; reason: string };
/** حقول الجيش في الحالة / The army's fields in the state */
export type Army = Pick<GameState, 'army' | 'recruits' | 'hungryMinutes' | 'wounded'>;

const total = (counts: Counts = {}): number => Object.values(counts).reduce((a, n) => a + n, 0);

/** كل من ترك المهن: الجنود والمصابون ومن يُجنَّد الآن / Everyone who left the trades: soldiers, the wounded and those being recruited */
export const armySize = (state: Army): number => total(state.army) + (state.wounded?.length ?? 0) + (state.recruits?.length ?? 0);

/** أدنى رتبة: الحارس / The lowest rank: the guard */
export const lowestRank = (defs: GameDefinitions): SoldierType | undefined => defs.soldierTypes[0];

const woundedOf = (state: Army, type: string): number => (state.wounded ?? []).filter((w) => w.type === type).length;

/** غذاء الجيش في الدقيقة / The army's food per minute */
export const armyFood = (state: Army, defs: GameDefinitions): number => defs.soldierTypes.reduce((sum, t) => sum + ((state.army?.[t.id] ?? 0) + woundedOf(state, t.id)) * t.foodPerMinute, 0);

/** أسرّة الجنود في المباني العاملة: العامة لكل الرتب، وأسرّة سكن الحراس لهم وحدهم / Soldiers' beds in running buildings: the general ones for every rank, and the guards' house beds for guards alone */
export function soldierBeds(defs: GameDefinitions, buildings: PlacedBuilding[], running: Running, factor: (b: PlacedBuilding) => number): { any: number; guards: number } {
  const byId = new Map(defs.buildings.map((b) => [b.id, b]));
  const out = { any: 0, guards: 0 };
  for (const b of buildings) {
    const beds = byId.get(b.buildingId)?.soldierBeds ?? 0;
    if (beds && running(b)) out[b.buildingId === defs.world.guardsHouse ? 'guards' : 'any'] += Math.floor(beds * factor(b));
  }
  return out;
}

/** الأسرّة الشاغرة لنوع: الحراس يملؤون سكنهم أولًا ثم العامة / Free beds for a type: guards fill their own house first, then the general beds */
export function freeBeds(state: Army, defs: GameDefinitions, beds: { any: number; guards: number }, type: string): number {
  const guard = lowestRank(defs)?.id;
  const enlisted = (id: string) => (state.army?.[id] ?? 0) + woundedOf(state, id) + (state.recruits ?? []).filter((r) => r.type === id).length;
  const guards = guard ? enlisted(guard) : 0;
  const others = armySize(state) - guards;
  const general = beds.any - others - Math.max(0, guards - beds.guards);
  return Math.max(0, type === guard ? general + Math.max(0, beds.guards - guards) : general);
}

/** ما يحتاجه تجنيد جندي من هذا النوع / What recruiting a soldier of this type needs */
export function checkRecruit(
  defs: GameDefinitions, state: GameState, typeId: string, now: { labourers: number; beds: { any: number; guards: number }; barracks: boolean },
): RecruitCheck {
  const type = defs.soldierTypes.find((t) => t.id === typeId);
  if (!type) return { ok: false, reason: 'نوع الجندي غير معروف' };
  // الحراس يُجنَّدون بسكنهم وحده، وبقية الأنواع تحتاج الثكنة / Guards need only their house; the other types need the barracks
  if (type !== lowestRank(defs) && !now.barracks) return { ok: false, reason: 'بقية الأنواع تحتاج ثكنة عاملة يصلها طريق' };
  if (freeBeds(state, defs, now.beds, typeId) < 1) return { ok: false, reason: 'لا يوجد سرير شاغر؛ ابنِ مسكنًا للجنود أو رقِّه' };
  if (now.labourers < 1) return { ok: false, reason: 'لا يوجد عامل متفرغ؛ ابنِ مساكن عامة أو انتظر وصول سكانها' };
  const short = Object.entries(type.cost).find(([id, n]) => (state.resources[id] ?? 0) < n);
  if (short) return { ok: false, reason: `ينقص ${defs.resources.find((r) => r.id === short[0])?.name ?? short[0]}` };
  return { ok: true };
}

/** يجنّد عاملًا: يخرج من أكثر المساكن العامة سكانًا ويدفع التجهيز مرة واحدة (بعد نجاح الفحص) / Recruits a labourer: they leave the fullest public home and the equipment is paid once (after the check passes) */
export function recruit(state: GameState, defs: GameDefinitions, typeId: string, now: number): GameState {
  const type = defs.soldierTypes.find((t) => t.id === typeId)!;
  const byId = new Map<string, BuildingDef>(defs.buildings.map((b) => [b.id, b]));
  const home = state.buildings
    .filter((b) => { const d = byId.get(b.buildingId); return !!d && isPublicHome(d, defs) && (b.residents ?? 0) >= 1; })
    .sort((a, b) => (b.residents ?? 0) - (a.residents ?? 0))[0];
  if (!home) return state;
  const resources = { ...state.resources };
  for (const [id, n] of Object.entries(type.cost)) resources[id] = (resources[id] ?? 0) - n;
  return {
    ...state,
    resources,
    buildings: state.buildings.map((b) => (b === home ? { ...b, residents: (b.residents ?? 0) - 1 } : b)),
    recruits: [...(state.recruits ?? []), { type: typeId, completesAt: now + type.trainSeconds * 1000 }],
  };
}

/** ينهي ما اكتمل من التجنيد حتى now / Finishes the recruiting completed by now */
export function settleRecruits<T extends Army>(state: T, now: number): T {
  const done = state.recruits?.filter((r) => r.completesAt <= now);
  if (!done?.length) return state;
  const army: Counts = { ...state.army };
  for (const r of done) army[r.type] = (army[r.type] ?? 0) + 1;
  return { ...state, army, recruits: state.recruits!.filter((r) => r.completesAt > now) };
}

/** ينزل جندي واحد من أعلى رتبة موجودة درجة؛ والحارس لا ينزل / One soldier of the highest rank present drops a rank; a guard drops no further */
export function demote(army: Counts, types: readonly SoldierType[]): Counts {
  for (let i = types.length - 1; i > 0; i--) {
    const n = army[types[i].id] ?? 0;
    if (n > 0) return { ...army, [types[i].id]: n - 1, [types[i - 1].id]: (army[types[i - 1].id] ?? 0) + 1 };
  }
  return army;
}

/** يطعم الجيش مدة من المخزون، ومع النفاد تنزل رتبة كل demotionMinutes؛ يعدّل resources / Feeds the army for a while from the stock; when it runs out a rank drops every demotionMinutes; changes resources */
export function feedArmy<T extends Army>(state: T, defs: GameDefinitions, resources: Counts, ms: number): T {
  const minutes = ms / MINUTE_MS;
  const need = armyFood(state, defs) * minutes;
  if (!need) return state;
  const stock = resources[FOOD] ?? 0;
  resources[FOOD] = Math.max(0, stock - need);
  if (stock >= need) return state.hungryMinutes ? { ...state, hungryMinutes: 0 } : state;
  let hungry = (state.hungryMinutes ?? 0) + minutes;
  let army = state.army ?? {};
  for (const every = Math.max(1, defs.world.demotionMinutes); hungry >= every; hungry -= every) army = demote(army, defs.soldierTypes);
  return { ...state, army, hungryMinutes: hungry };
}
