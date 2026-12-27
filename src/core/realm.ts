// مسؤولية الملف: القرى البعيدة كمنطق نقي — ما يُعرف عنها، والثقة في المعلومات، والولاء، ومدة الطريق وحالته، وعرضها واحتياجها مع الزمن.
// الثقة دقة المعلومات، والولاء ارتباط القرية بالمملكة، ولا يُخلط بينهما
// File responsibility: far villages as pure logic — what is known of them, trust in that knowledge, loyalty, the road's length and state, and their offers and needs over time.
// Trust is how accurate the knowledge is and loyalty is the village's attachment to the kingdom; the two are never mixed

import { housingAt, levelRow } from './levels';
import type { GameDefinitions, GameState, Realm, TripKind, Village, VillageRecord } from './types';

export const MINUTE_MS = 60_000;
export const HOUR_MS = 3_600_000;
/** أدنى ولاء لقرية منضمة: لا تنسحب أبدًا، بل يقل ما ترسله / A joined village's lowest loyalty: it never leaves, it only sends less */
const LOWEST_LOYALTY = 20;
/** نشاط الطريق بعد آخر قافلة، بالساعات / How long a road stays active after its last caravan, in hours */
const ACTIVE_HOURS = 1;

export type Trust = 'none' | 'low' | 'medium' | 'high';
export type RouteState = 'unknown' | 'scouting' | 'active' | 'danger';

export const EMPTY_REALM: Realm = { villages: {}, trips: [], tick: 0 };
export const realmOf = (state: GameState): Realm => state.realm ?? EMPTY_REALM;
export const villageById = (defs: GameDefinitions, id: string): Village | undefined => defs.villages.find((v) => v.id === id);
export const isJoined = (record: VillageRecord | undefined): boolean => record?.joinedAt !== undefined;

/** مدة الطريق ذهابًا بالملي ثانية / The road's one-way length in ms */
export function travelMs(defs: GameDefinitions, village: Village, kind: TripKind): number {
  const speed = Math.max(0.1, defs.world.caravanSpeed) * (kind === 'scout' ? Math.max(1, defs.world.scoutSpeedPercent) / 100 : 1);
  return (village.distance / speed) * ((defs.world.barrierPercents[village.barrier] ?? 100) / 100) * MINUTE_MS;
}

/** الثقة في المعلومات من 0 إلى 1: تنزل إلى نصفها مع قدمها، والقرية المنضمة أخبارها حاضرة / Trust in the knowledge, 0 to 1: it falls to half as it ages; a joined village's news is always current */
export function trustOf(defs: GameDefinitions, record: VillageRecord | undefined, now: number): { value: number; grade: Trust } {
  if (!record) return { value: 0, grade: 'none' };
  if (isJoined(record)) return { value: 1, grade: 'high' };
  const fresh = Math.max(1, defs.world.intelFreshHours) * HOUR_MS;
  const age = Math.max(0, now - record.seenAt - fresh);
  const value = (record.intel / 3) * (1 - 0.5 * Math.min(1, age / (2 * fresh)));
  return { value, grade: value >= 0.85 ? 'high' : value >= 0.4 ? 'medium' : 'low' };
}

/** حالة الطريق، ومنها لونه على الخريطة / The road's state, which sets its colour on the map */
export function routeOf(defs: GameDefinitions, state: GameState, village: Village, now: number): RouteState {
  const record = realmOf(state).villages[village.id];
  if (!record) return 'unknown';
  const busy = realmOf(state).trips.some((t) => t.village === village.id && t.kind !== 'scout');
  if (isJoined(record) || busy) return 'active';
  const { grade } = trustOf(defs, record, now);
  return grade === 'low' || record.loyalty <= 0 || now - record.seenAt > ACTIVE_HOURS * HOUR_MS ? 'scouting' : 'active';
}

/** سكان القرية وإنتاجها: مما قيس داخلها، وإلا من مبانيها في الشيت / A village's people and output: as measured inside it, otherwise from its buildings in the sheet */
export function villageFigures(defs: GameDefinitions, village: Village, record?: VillageRecord): { population: number; level: number; output: Record<string, number> } {
  if (record?.measured) return record.measured;
  const output: Record<string, number> = {};
  let population = 0;
  const factor = levelRow(defs, 1).populationFactor;
  for (const id of village.buildings) {
    const def = defs.buildings.find((b) => b.id === id);
    if (!def) continue;
    if (def.housing) population += housingAt(def, factor);
    for (const [r, n] of Object.entries(def.production)) output[r] = (output[r] ?? 0) + n;
  }
  return { population, level: village.level, output };
}

/** سجل قرية وصلت أول أخبارها / The record of a village first heard of */
export const newRecord = (village: Village, now: number): VillageRecord => ({ intel: 1, seenAt: now, loyalty: 0, stock: village.stock, need: { ...village.needs }, needAt: now });

/** ما ترسله قرية منضمة في الدقيقة: نصيب المملكة بقدر ولائها / What a joined village sends per minute: the kingdom's share, scaled by its loyalty */
export function tributeRates(defs: GameDefinitions, village: Village, record: VillageRecord): Record<string, number> {
  const share = (defs.world.tributePercent / 100) * (Math.min(100, record.loyalty) / 100);
  const traded = new Set(['gold', ...defs.marketPrices.map((p) => p.resourceId)]);
  return Object.fromEntries(Object.entries(villageFigures(defs, village, record).output).filter(([id, n]) => traded.has(id) && n > 0).map(([id, n]) => [id, n * share]));
}

export const hasNeed = (record: VillageRecord): boolean => Object.values(record.need).some((n) => n > 0);

/** مرور الزمن على قرية معروفة: عرضها واحتياجها وولاؤها ونصيب المملكة / Time passing over a known village: its offer, need, loyalty and the kingdom's share */
export function ageVillage(defs: GameDefinitions, village: Village, record: VillageRecord, from: number, now: number): VillageRecord {
  const minutes = Math.max(0, now - from) / MINUTE_MS;
  const next = { ...record };
  const made = villageFigures(defs, village, record).output[village.product] ?? 0;
  next.stock = Math.min(Math.max(village.stock, record.stock), record.stock + made * minutes);
  const wait = defs.world.needMinutes * MINUTE_MS;
  if (!hasNeed(record) && now >= record.needAt) {
    next.need = { ...village.needs };
    next.needAt = now;
  }
  if (isJoined(record)) {
    const pending = { ...record.pending };
    for (const [id, n] of Object.entries(tributeRates(defs, village, record))) pending[id] = (pending[id] ?? 0) + n * minutes;
    next.pending = pending;
    // الإهمال: احتياج قائم منذ أطول من المهلة / Neglect: a need standing longer than its grace
    if (hasNeed(record)) {
      const neglected = Math.max(0, now - Math.max(from, record.needAt + wait)) / HOUR_MS;
      if (neglected > 0) next.loyalty = Math.min(record.loyalty, Math.max(LOWEST_LOYALTY, record.loyalty - neglected * defs.world.loyaltyDecayPerHour));
    }
  }
  return next;
}
