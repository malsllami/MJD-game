// مسؤولية الملف: الحياة البرية كمنطق نقي — قطعان تتجدد وتقل مع الصيد المفرط ولا تنقرض، وإنتاج المخيم بقدر وفرتها، ورحلات الصيد الخاصة
// File responsibility: wildlife as pure logic — herds that regrow, thin out when overhunted and never die out, the camp's output following their abundance, and special hunting trips

import type { AnimalKind, GameDefinitions, GameState, Hunt, Wild } from './types';

const HOUR_MIN = 60;
const MINUTE_MS = 60_000;
type Amounts = Record<string, number>;

export const animalById = (defs: GameDefinitions, id: string): AnimalKind | undefined => defs.animals.find((a) => a.id === id);
/** عدد القطيع الآن؛ وما لم يُصد بعد كامل العدد / A herd's size now; one never hunted is whole */
export const herdOf = (wild: Wild | undefined, kind: AnimalKind): number => Math.min(kind.max, wild?.herds[kind.id] ?? kind.max);
/** أقل ما يبقى من القطيع: ما دونه يختبئ فلا يُصاد / The least that remains of a herd: below it they hide and are not hunted */
export const herdFloor = (defs: GameDefinitions, kind: AnimalKind): number => (kind.max * defs.world.herdFloorPercent) / 100;
/** وفرة القطيع من 0 إلى 1 / A herd's abundance from 0 to 1 */
export const abundance = (wild: Wild | undefined, kind: AnimalKind): number => (kind.max > 0 ? herdOf(wild, kind) / kind.max : 0);

const dailyKinds = (defs: GameDefinitions): AnimalKind[] => defs.animals.filter((a) => a.role === 'daily' && a.food > 0);

/** نسبة إنتاج مخيم الصيد: متوسط وفرة صيد اليوم / The hunting camp's output share: the everyday game's mean abundance */
export function campYield(wild: Wild | undefined, defs: GameDefinitions): number {
  const kinds = dailyKinds(defs);
  return kinds.length ? kinds.reduce((sum, k) => sum + abundance(wild, k), 0) / kinds.length : 1;
}

/** يمر وقت على القطعان: تتكاثر بقدر المتسع لها، ويُخصم ما أكله الصيد اليومي / Time passes over the herds: they breed by the room left, less what everyday hunting took */
export function ageHerds(wild: Wild | undefined, defs: GameDefinitions, minutes: number, foodTaken: number): Wild | undefined {
  if (!wild && !foodTaken) return wild;
  const daily = dailyKinds(defs);
  const plenty = daily.reduce((sum, k) => sum + abundance(wild, k), 0);
  const herds: Amounts = {};
  for (const kind of defs.animals) {
    const n = herdOf(wild, kind);
    // كل نوع يعطي من الصيد بقدر وفرته / Each kind gives to the catch by its abundance
    const taken = plenty && daily.includes(kind) ? (foodTaken * abundance(wild, kind)) / plenty / kind.food : 0;
    const born = ((kind.regrowPercent / 100) * n * (1 - n / kind.max) * minutes) / HOUR_MIN;
    herds[kind.id] = Math.min(kind.max, Math.max(Math.min(n, herdFloor(defs, kind)), n + born - taken));
  }
  return { hunts: wild?.hunts ?? [], herds };
}

// ===== الرحلات الخاصة / Special trips =====

/** ما يخرج إليه الصيادون برحلة: النادر والخطر / What hunters go out for by trip: the rare and the dangerous */
export const tripKinds = (defs: GameDefinitions): AnimalKind[] => defs.animals.filter((a) => a.role !== 'daily');
export const huntsNow = (state: Pick<GameState, 'wild'>): Hunt[] => state.wild?.hunts ?? [];
/** كم رأسًا يمكن صيده الآن في رحلة / How many heads a trip can take now */
export const catchable = (state: Pick<GameState, 'wild'>, defs: GameDefinitions, kind: AnimalKind): number =>
  Math.max(0, Math.min(kind.perTrip, Math.floor(herdOf(state.wild, kind) - herdFloor(defs, kind))));

/** رقم ثابت بين 0 و1 من نص: الحظ نفسه للرحلة نفسها / A steady number from 0 to 1 out of a text: the same luck for the same trip */
export function luck(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** تنطلق الرحلة: يُخصم الصيد من القطيع عند الخروج، ويُعرف حظها من معرفها / The trip sets out: the catch leaves the herd at departure, and its luck comes from its id */
export function departHunt(state: GameState, defs: GameDefinitions, kind: AnimalKind, now: number, id: string): GameState {
  const heads = catchable(state, defs, kind);
  const unlucky = luck(id) * 100 < kind.riskPercent;
  const brought = unlucky ? Math.floor(heads / 2) : heads;
  const goods: Amounts = {};
  if (kind.food * brought) goods.food = kind.food * brought;
  if (kind.gold * brought) goods.gold = kind.gold * brought;
  const herds = { ...state.wild?.herds, [kind.id]: herdOf(state.wild, kind) - heads };
  return { ...state, wild: { herds, hunts: [...huntsNow(state), { id, kind: kind.id, departs: now, returns: now + kind.tripMinutes * MINUTE_MS, heads: brought, goods, unlucky }] } };
}
