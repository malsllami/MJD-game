// مسؤولية الملف: الرحلات على طرق القرى كمنطق نقي — الاستكشاف، والبيع والشراء والهدايا، وحامية الانضمام، وقوافل نصيب المملكة.
// ما تحمله القافلة يخرج من المخزون عند انطلاقها، وما تعود به ينتظر عند الباب حتى يتسع له المخزن فلا يضيع
// File responsibility: trips on the villages' roads as pure logic — scouting, selling, buying and gifts, the joining garrison, and the kingdom-share caravans.
// A caravan's load leaves the stock when it departs, and what it brings back waits at the door until the stores have room, so nothing is lost

import { capacityAt, pay, stockTiers, type Check } from './economy';
import { governmentLevelOf } from './levels';
import { CURRENCY } from './market';
import { soldiersFree } from './raids';
import { formatNumber } from '../utils/format';
import { ageVillage, hasNeed, HOUR_MS, isJoined, MINUTE_MS, newRecord, realmOf, travelMs, villageById } from './realm';
import type { GameDefinitions, GameState, Realm, Trip, TripKind, Village, VillageRecord } from './types';

type Amounts = Record<string, number>;
/** ما حدث على الطرق ليُروى للاعب / What happened on the roads, to be told to the player */
export type RealmEvent =
  | { kind: 'found' | 'scouted' | 'joined' | 'ready'; village: string }
  | { kind: 'returned'; village: string; trip: TripKind; goods: Amounts };

/** التجارة التي يختارها اللاعب / The dealings a player chooses from */
export type Deal = 'sell' | 'gift' | 'buy';

const no = (reason: string): Check => ({ ok: false, reason });
const nameOf = (defs: GameDefinitions, id: string): string => defs.resources.find((r) => r.id === id)?.name ?? id;
const marketPrice = (defs: GameDefinitions, id: string) => defs.marketPrices.find((p) => p.resourceId === id);
/** رحلات اللاعب الجارية؛ قوافل النصيب لا تُحسب / The player's running trips; share caravans are not counted */
export const playerTrips = (state: GameState): Trip[] => realmOf(state).trips.filter((t) => t.kind !== 'tribute');

function add(into: Amounts, more: Amounts, sign = 1): Amounts {
  const out = { ...into };
  for (const [id, n] of Object.entries(more)) out[id] = (out[id] ?? 0) + sign * n;
  return out;
}

const affords = (defs: GameDefinitions, state: GameState, cost: Amounts): Check => {
  const short = Object.entries(cost).find(([id, n]) => (state.resources[id] ?? 0) < n);
  return short ? no(`ينقص ${nameOf(defs, short[0])}`) : { ok: true };
};

const roadFree = (defs: GameDefinitions, state: GameState): Check =>
  playerTrips(state).length < defs.world.maxCaravans ? { ok: true } : no('كل القوافل في الطريق؛ انتظر عودة واحدة');

/** ثمن كمية من مورد مع القرية / The price of an amount of a resource with a village */
export function dealGold(defs: GameDefinitions, deal: Deal, resource: string, amount: number): number {
  const price = marketPrice(defs, resource);
  if (!price || deal === 'gift') return 0;
  return deal === 'buy' ? Math.ceil((amount * price.buyPrice * defs.world.villageBuyPercent) / 100) : Math.floor((amount * price.sellPrice * defs.world.villageSellPercent) / 100);
}

/** أكثر ما تحمله صفقة الآن / The most a deal can carry now */
export function dealLimit(defs: GameDefinitions, state: GameState, village: Village, deal: Deal, resource: string): number {
  const record = realmOf(state).villages[village.id];
  if (!record) return 0;
  const offered = deal === 'buy' ? (resource === village.product ? record.stock : 0) : Math.min(record.need[resource] ?? 0, state.resources[resource] ?? 0);
  return Math.max(0, Math.floor(Math.min(defs.world.caravanCapacity, offered)));
}

/** ما يحتاجه إرسال المستكشفين / What sending scouts needs */
export function checkScout(defs: GameDefinitions, state: GameState, village: Village): Check {
  if (governmentLevelOf(defs, state) < village.discoverLevel) return no(`تُستكشف هذه الجهة عند مستوى الحكم ${formatNumber(village.discoverLevel)}`);
  if (isJoined(realmOf(state).villages[village.id])) return no('القرية منضمة وأخبارها تصل دائمًا');
  if (realmOf(state).trips.some((t) => t.village === village.id && t.kind === 'scout')) return no('فرقة الاستكشاف في الطريق');
  const free = roadFree(defs, state);
  return free.ok ? affords(defs, state, defs.world.scoutCost) : free;
}

export function checkDeal(defs: GameDefinitions, state: GameState, village: Village, deal: Deal, resource: string, amount: number, escort = 0): Check {
  const record = realmOf(state).villages[village.id];
  if (!record || record.intel < 2) return no('استكشف القرية أولًا لتعرف ما تبيعه وما تحتاجه');
  if (!Number.isInteger(amount) || amount <= 0) return no('أدخل كمية صحيحة أكبر من صفر');
  const free = roadFree(defs, state);
  if (!free.ok) return free;
  if (escort > soldiersFree(state, defs)) return no('لا يكفي الجنود المتفرغون لمرافقة القافلة');
  if (amount > defs.world.caravanCapacity) return no(`القافلة تحمل ${formatNumber(defs.world.caravanCapacity)} على الأكثر`);
  if (deal === 'buy') {
    if (resource !== village.product || !marketPrice(defs, resource)) return no('القرية لا تبيع هذا المورد');
    if (amount > record.stock) return no('المعروض في القرية أقل من ذلك');
    return affords(defs, state, add(defs.world.caravanCost, { [CURRENCY]: dealGold(defs, deal, resource, amount) }));
  }
  if (amount > (record.need[resource] ?? 0)) return no('القرية لا تحتاج هذه الكمية');
  if (deal === 'sell' && !marketPrice(defs, resource)) return no('هذا المورد لا يُباع؛ يمكن إهداؤه');
  return affords(defs, state, add(defs.world.caravanCost, { [resource]: amount }));
}

/** شروط الانضمام: ولاء كافٍ، وأخبار مؤكدة، وجنود يحمونها / Joining needs enough loyalty, confirmed news and soldiers to protect it */
export function checkJoin(defs: GameDefinitions, state: GameState, village: Village): Check {
  const record = realmOf(state).villages[village.id];
  if (!record) return no('القرية غير معروفة بعد');
  if (isJoined(record)) return no('القرية منضمة إلى المملكة');
  if (realmOf(state).trips.some((t) => t.village === village.id && t.kind === 'guards')) return no('الحامية في الطريق إليها');
  if (record.intel < 3) return no('أرسل المستكشفين حتى تتأكد المعلومات');
  if (record.loyalty < defs.world.loyaltyToJoin) return no(`الولاء ${formatNumber(Math.floor(record.loyalty))} من ${formatNumber(defs.world.loyaltyToJoin)}؛ لبِّ احتياجها وتاجر معها`);
  const free = soldiersFree(state, defs);
  if (free < village.guards) return no(`تحتاج ${formatNumber(village.guards)} جنديًا لحمايتها، والمتفرغون ${formatNumber(free)}`);
  return roadFree(defs, state);
}

/** يأخذ جنودًا من الجيش بدءًا بأدنى رتبة / Takes soldiers from the army, the lowest rank first */
function detach(defs: GameDefinitions, army: Amounts, count: number): { army: Amounts; sent: Amounts } {
  const left = { ...army };
  const sent: Amounts = {};
  for (const { id } of defs.soldierTypes) {
    const n = Math.min(count, left[id] ?? 0);
    if (n <= 0) continue;
    left[id] -= n;
    sent[id] = n;
    count -= n;
  }
  return { army: left, sent };
}

function depart(state: GameState, defs: GameDefinitions, village: Village, kind: TripKind, now: number, id: string, more: Partial<Trip> = {}): GameState {
  const way = travelMs(defs, village, kind);
  const realm = realmOf(state);
  const trip: Trip = { id, kind, village: village.id, departs: now, arrives: now + way, returns: now + 2 * way, cargo: {}, ...more };
  return { ...state, realm: { ...realm, tick: realm.tick || now, trips: [...realm.trips, trip] } };
}

/** تنفيذ بعد نجاح الفحص / Carried out after its check succeeds */
export const sendScout = (state: GameState, defs: GameDefinitions, village: Village, now: number, id: string): GameState =>
  depart({ ...state, resources: pay(state.resources, defs.world.scoutCost) }, defs, village, 'scout', now, id);

export function sendDeal(state: GameState, defs: GameDefinitions, village: Village, deal: Deal, resource: string, amount: number, now: number, id: string, escort = 0): GameState {
  const gold = dealGold(defs, deal, resource, amount);
  const load = { [resource]: amount };
  const guard = escort > 0 && { escort };
  const cost = add(defs.world.caravanCost, deal === 'buy' ? { [CURRENCY]: gold } : load);
  const paid = { ...state, resources: pay(state.resources, cost) };
  if (deal !== 'buy') return depart(paid, defs, village, deal, now, id, { cargo: load, ...(deal === 'sell' && { back: { [CURRENCY]: gold } }), ...guard });
  // المشترى يُحجز من المعروض حتى لا يُباع مرتين / What was bought is held from the offer, so it is not sold twice
  const next = depart(paid, defs, village, 'buy', now, id, { cargo: { [CURRENCY]: gold }, back: load, ...guard });
  return patchVillage(next, village.id, (r) => ({ ...r, stock: r.stock - amount }));
}

export function sendGuards(state: GameState, defs: GameDefinitions, village: Village, now: number, id: string): GameState {
  const { army, sent } = detach(defs, state.army ?? {}, village.guards);
  return depart({ ...state, army }, defs, village, 'guards', now, id, { cargo: sent });
}

function patchVillage(state: GameState, id: string, change: (r: VillageRecord) => VillageRecord): GameState {
  const realm = realmOf(state);
  const record = realm.villages[id];
  return record ? { ...state, realm: { ...realm, villages: { ...realm.villages, [id]: change(record) } } } : state;
}

/** أثر بلوغ القافلة القرية / What reaching the village does */
function reach(defs: GameDefinitions, village: Village, record: VillageRecord, trip: Trip): VillageRecord {
  const w = defs.world;
  if (trip.kind === 'guards') return { ...record, joinedAt: trip.arrives, guards: trip.cargo, pending: {}, tributeAt: trip.arrives, intel: 3, seenAt: trip.arrives };
  const gain = (n: number) => ({ ...record, loyalty: Math.min(100, record.loyalty + n) });
  if (trip.kind === 'buy') return gain((w.loyaltyPerTrade * Object.values(trip.back ?? {}).reduce((a, n) => a + n, 0)) / Math.max(1, w.caravanCapacity));
  if (trip.kind !== 'sell' && trip.kind !== 'gift') return record;
  // كل مورد يلبي نصيبه من الاحتياج كله / Each resource meets its share of the whole need
  const all = Object.values(village.needs).reduce((a, n) => a + n, 0);
  const brought = Object.values(trip.cargo).reduce((a, n) => a + n, 0);
  const next = gain(((trip.kind === 'gift' ? w.loyaltyPerGift : w.loyaltyPerNeed) * brought) / Math.max(1, all));
  next.need = Object.fromEntries(Object.entries(add(record.need, trip.cargo, -1)).filter(([, n]) => n > 0));
  if (!hasNeed(next)) next.needAt = trip.arrives + w.needMinutes * MINUTE_MS;
  return next;
}

/** يضع البضاعة في المخازن بقدر سعتها ويعيد ما لم يتسع؛ نصيب المملكة يدخل المخزن المركزي / Puts goods into the stores up to their room and returns the rest; the kingdom's share enters the central store */
export function unload(state: GameState, defs: GameDefinitions, goods: Amounts, central: boolean, now: number): { state: GameState; left: Amounts } {
  const caps = capacityAt(state, defs, now);
  const tiers = central ? stockTiers(state, defs, now) : null;
  const resources = { ...state.resources };
  const held = { ...state.central };
  const left: Amounts = {};
  for (const [id, n] of Object.entries(goods)) {
    const fits = Math.max(0, Math.min(n, (caps[id] ?? Infinity) - (resources[id] ?? 0)));
    resources[id] = (resources[id] ?? 0) + fits;
    const tier = tiers?.[id];
    if (tier) held[id] = (held[id] ?? 0) + Math.min(fits, Math.max(0, tier.centralCap - tier.central));
    if (n - fits >= 1) left[id] = n - fits;
  }
  return { state: { ...state, resources, ...(tiers && { central: held }) }, left };
}

/** يقدم القرى والرحلات حتى now؛ الغياب محدود بالحد نفسه للاقتصاد / Moves villages and trips forward to now; an absence is capped like the economy's */
export function advanceRealm(state: GameState, defs: GameDefinitions, now: number): { state: GameState; events: RealmEvent[] } {
  const realm = state.realm;
  if (!realm || now <= realm.tick) return { state, events: [] };
  const events: RealmEvent[] = [];
  const from = Math.max(realm.tick, now - defs.world.offlineCapHours * HOUR_MS);
  let current: GameState = state;
  const villages: Realm['villages'] = {};
  for (const [id, record] of Object.entries(realm.villages)) {
    const village = villageById(defs, id);
    villages[id] = village ? ageVillage(defs, village, record, from, now) : record;
  }
  const trips: Trip[] = [];
  for (const running of [...realm.trips].sort((a, b) => a.arrives - b.arrives)) {
    const village = villageById(defs, running.village);
    // قرية أُوقفت في الشيت: رحلتها تبقى حتى تعود القرية / A village disabled in the sheet: its trip stays until it returns
    if (!village) { trips.push(running); continue; }
    let trip = running;
    if (!trip.reached && now >= trip.arrives) {
      trip = { ...trip, reached: true };
      const record = villages[village.id];
      if (record) {
        const was = record.loyalty;
        villages[village.id] = reach(defs, village, record, trip);
        if (trip.kind === 'guards') events.push({ kind: 'joined', village: village.id });
        else if (was < defs.world.loyaltyToJoin && villages[village.id].loyalty >= defs.world.loyaltyToJoin && !isJoined(record)) events.push({ kind: 'ready', village: village.id });
      }
      // الحامية تبقى في القرية / The garrison stays in the village
      if (trip.kind === 'guards') continue;
    }
    if (now < trip.returns) { trips.push(trip); continue; }
    const record = villages[village.id];
    if (trip.kind === 'scout') {
      events.push({ kind: record ? 'scouted' : 'found', village: village.id });
      villages[village.id] = record ? { ...record, intel: Math.min(3, record.intel + 1) as VillageRecord['intel'], seenAt: trip.returns } : newRecord(village, trip.returns);
      continue;
    }
    if (record && trip.kind !== 'tribute') villages[village.id] = { ...record, seenAt: Math.max(record.seenAt, trip.returns) };
    const { state: stored, left } = unload(current, defs, trip.back ?? {}, trip.kind === 'tribute', now);
    // تُروى العودة مرة واحدة، وما لم يتسع ينتظر / The return is told once, and what did not fit waits
    if (trip.returns > realm.tick) events.push({ kind: 'returned', village: village.id, trip: trip.kind, goods: trip.back ?? {} });
    current = stored;
    if (Object.keys(left).length) trips.push({ ...trip, back: left, escort: undefined });
  }
  for (const [id, record] of Object.entries(villages)) {
    const village = villageById(defs, id);
    if (!village || !isJoined(record) || now - (record.tributeAt ?? now) < defs.world.tributeMinutes * MINUTE_MS) continue;
    const goods = Object.fromEntries(Object.entries(record.pending ?? {}).map(([r, n]) => [r, Math.floor(n)]).filter(([, n]) => (n as number) > 0)) as Amounts;
    if (!Object.keys(goods).length || trips.some((t) => t.kind === 'tribute' && t.village === id)) continue;
    const way = travelMs(defs, village, 'tribute');
    trips.push({ id: `tribute-${id}-${now}`, kind: 'tribute', village: id, departs: now, arrives: now, returns: now + way, cargo: goods, back: goods, reached: true });
    villages[id] = { ...record, pending: add(record.pending ?? {}, goods, -1), tributeAt: now };
  }
  return { state: { ...current, realm: { villages, trips, tick: now } }, events };
}
