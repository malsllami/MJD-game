// مسؤولية الملف: اختبار القرى والقوافل — الاستكشاف، والثقة، والتجارة، والولاء، والانضمام، ونصيب المملكة، والقرية من الداخل
// File responsibility: tests of villages and caravans — scouting, trust, trade, loyalty, joining, the kingdom's share, and villages from the inside

import { describe, expect, it } from 'vitest';
import { definitionsFrom, loadGas, seedDefinitions } from '../test/gas-harness';
import { advanceRealm, checkDeal, checkJoin, checkScout, dealGold, dealLimit, playerTrips, sendDeal, sendGuards, sendScout } from './caravans';
import { buildingStatus, capacityAt, createInitialState } from './economy';
import { HOUR_MS, MINUTE_MS, realmOf, routeOf, travelMs, trustOf, villageFigures } from './realm';
import { suggestStartSites } from './start-sites';
import type { GameState, VillageRecord } from './types';
import { foundVillageCity, measureVillage, villageDefs, villageWorld } from './village-city';
import { generateWorld } from './world-gen';

const defs = seedDefinitions();
const world = generateWorld(defs.world, defs.terrain, defs.deposits);
const T0 = 1_000_000;
const base = createInitialState(defs, world, suggestStartSites(world, defs)[0], T0);
const start: GameState = { ...base, governmentLevel: 13, army: { guard: 6, infantry: 10 }, resources: Object.fromEntries(defs.resources.map((r) => [r.id, 500])) };
const [palms] = defs.villages;
const roomy = { ...defs, resources: defs.resources.map((r) => ({ ...r, baseCapacity: 100_000 })) };
const record = (more: Partial<VillageRecord> = {}): VillageRecord => ({ intel: 3, seenAt: T0, loyalty: 0, stock: 600, need: { ...palms.needs }, needAt: T0, ...more });
const knowing = (more: Partial<VillageRecord> = {}): GameState => ({ ...start, realm: { villages: { palms: record(more) }, trips: [], tick: T0 } });
const way = travelMs(defs, palms, 'sell');

describe('القرى / villages', () => {
  it('ست قرى بتخصصات ومستويات اكتشاف مختلفة ومسافات غير متساوية / six villages of distinct specialties, levels and uneven distances', () => {
    expect(defs.villages).toHaveLength(6);
    expect(new Set(defs.villages.map((v) => v.specialty)).size).toBe(6);
    expect(defs.villages.map((v) => v.discoverLevel)).toEqual([8, 9, 10, 11, 12, 13]);
    expect(new Set(defs.villages.map((v) => v.distance)).size).toBe(6);
    for (const v of defs.villages) {
      expect(villageFigures(defs, v).output[v.product], v.name).toBeGreaterThan(0);
      expect(defs.marketPrices.some((p) => p.resourceId === v.product), v.name).toBe(true);
      for (const id of Object.keys(v.needs)) expect(defs.resources.some((r) => r.id === id)).toBe(true);
    }
  });

  it('لا ربح من الشراء من قرية والبيع لأخرى / no free profit from buying at one village and selling at another', () => {
    for (const { resourceId } of defs.marketPrices) expect(dealGold(defs, 'buy', resourceId, 100)).toBeGreaterThanOrEqual(dealGold(defs, 'sell', resourceId, 100));
  });

  it('شيت أقدم بلا جدول القرى يعمل، والدالة تضيفه مرة واحدة / an older sheet without the table still works, and the function adds it once', () => {
    const { gas, ss } = loadGas();
    gas.setupDatabase();
    ss.sheets.delete('القرى');
    expect(definitionsFrom(gas).villages).toEqual([]);
    gas.addVillages();
    gas.addVillages();
    expect(definitionsFrom(gas).villages).toHaveLength(6);
  });
});

describe('الاستكشاف والثقة / scouting and trust', () => {
  it('لا استكشاف قبل مستواه، والرحلة تكشف تدريجيًا / no scouting before its level, and trips reveal gradually', () => {
    expect(checkScout(defs, { ...start, governmentLevel: 7 }, palms).ok).toBe(false);
    expect(routeOf(defs, start, palms, T0)).toBe('unknown');
    let state = sendScout(start, defs, palms, T0, 'a');
    expect(state.resources.gold).toBe(500 - defs.world.scoutCost.gold);
    expect(checkScout(defs, state, palms).ok).toBe(false);
    const there = 2 * travelMs(defs, palms, 'scout');
    expect(advanceRealm(state, defs, T0 + there - 1).state.realm!.villages.palms).toBeUndefined();
    const first = advanceRealm(state, defs, T0 + there);
    expect(first.events).toEqual([{ kind: 'found', village: 'palms' }]);
    expect(first.state.realm!.villages.palms.intel).toBe(1);
    state = first.state;
    let now = T0 + there;
    for (const level of [2, 3, 3]) {
      state = sendScout(state, defs, palms, now, 'b');
      now += there;
      state = advanceRealm(state, defs, now).state;
      expect(state.realm!.villages.palms.intel).toBe(level);
    }
  });

  it('الثقة تنزل مع قدم المعلومات ولا تختلط بالولاء / trust falls as knowledge ages and is independent of loyalty', () => {
    const fresh = defs.world.intelFreshHours * HOUR_MS;
    expect(trustOf(defs, undefined, T0).grade).toBe('none');
    expect(trustOf(defs, record(), T0).grade).toBe('high');
    expect(trustOf(defs, record({ loyalty: 90 }), T0 + 5 * fresh).grade).toBe('medium');
    expect(trustOf(defs, record({ intel: 1 }), T0).grade).toBe('low');
    expect(trustOf(defs, record({ joinedAt: T0 }), T0 + 5 * fresh).grade).toBe('high');
  });
});

describe('القوافل / caravans', () => {
  it('البيع يأخذ الحمولة فورًا ويعود بالذهب، والاحتياج ينقص والولاء يرتفع / selling takes the load at once and returns gold; the need shrinks and loyalty grows', () => {
    const before = knowing();
    expect(checkDeal(defs, before, palms, 'sell', 'iron', 121).ok).toBe(false);
    expect(checkDeal(defs, before, palms, 'sell', 'iron', 60).ok).toBe(true);
    const sent = sendDeal(before, defs, palms, 'sell', 'iron', 60, T0, 'c');
    expect(sent.resources.iron).toBe(440);
    const reached = advanceRealm(sent, defs, T0 + way).state;
    expect(reached.realm!.villages.palms.need.iron).toBe(60);
    expect(reached.realm!.villages.palms.loyalty).toBeCloseTo((defs.world.loyaltyPerNeed * 60) / 270);
    expect(reached.resources.gold).toBe(sent.resources.gold);
    const home = advanceRealm(reached, defs, T0 + 2 * way);
    expect(home.state.resources.gold).toBe(sent.resources.gold + dealGold(defs, 'sell', 'iron', 60));
    expect(home.state.realm!.trips).toHaveLength(0);
    expect(home.events).toHaveLength(1);
  });

  it('النتيجة واحدة سواء مر الوقت دفعة أو خطوات / the outcome is the same in one step or many', () => {
    const sent = sendDeal(knowing(), defs, palms, 'sell', 'iron', 60, T0, 'c');
    const once = advanceRealm(sent, defs, T0 + 3 * way).state;
    let steps = sent;
    for (let i = 1; i <= 30; i++) steps = advanceRealm(steps, defs, T0 + (3 * way * i) / 30).state;
    expect(steps.resources).toEqual(once.resources);
    expect(steps.realm!.villages.palms.loyalty).toBeCloseTo(once.realm!.villages.palms.loyalty);
    expect(steps.realm!.villages.palms.stock).toBeCloseTo(once.realm!.villages.palms.stock);
  });

  it('الشراء يحجز المعروض، وما لا يتسع له المخزن ينتظر ولا يضيع / buying holds the offer, and what does not fit waits without being lost', () => {
    const cap = capacityAt(start, defs, T0).food;
    const full = { ...knowing(), resources: { ...start.resources, food: cap, gold: 1400 } };
    expect(dealLimit(defs, full, palms, 'buy', 'food')).toBe(defs.world.caravanCapacity);
    const sent = sendDeal(full, defs, palms, 'buy', 'food', 200, T0, 'd');
    expect(sent.realm!.villages.palms.stock).toBe(400);
    const topped = { ...sent, resources: { ...sent.resources, food: cap - 50 } };
    const back = advanceRealm(topped, defs, T0 + 2 * way);
    expect(back.state.resources.food).toBe(cap);
    expect(back.state.realm!.trips[0].back).toEqual({ food: 150 });
    const later = advanceRealm({ ...back.state, resources: { ...back.state.resources, food: 0 } }, defs, T0 + 2 * way + 1);
    expect(later.state.resources.food).toBe(150);
    expect(later.events).toHaveLength(0);
  });

  it('عدد القوافل محدود / the number of caravans is limited', () => {
    let state = knowing();
    for (let i = 0; i < defs.world.maxCaravans; i++) state = sendDeal(state, defs, palms, 'gift', 'iron', 10, T0, `g${i}`);
    expect(playerTrips(state)).toHaveLength(defs.world.maxCaravans);
    expect(checkDeal(defs, state, palms, 'gift', 'iron', 10).ok).toBe(false);
  });
});

describe('الانضمام / joining', () => {
  it('يحتاج ولاء ومعلومات مؤكدة وجنودًا، والحامية تنطلق ثم تنضم القرية / needs loyalty, confirmed news and soldiers; the garrison sets out, then it joins', () => {
    expect(checkJoin(defs, knowing({ loyalty: 79 }), palms).ok).toBe(false);
    expect(checkJoin(defs, knowing({ loyalty: 90, intel: 2 }), palms).ok).toBe(false);
    expect(checkJoin(defs, { ...knowing({ loyalty: 90 }), army: { guard: 1 } }, palms).ok).toBe(false);
    const ready = knowing({ loyalty: 90 });
    expect(checkJoin(defs, ready, palms).ok).toBe(true);
    const sent = sendGuards(ready, defs, palms, T0, 'j');
    expect(sent.army).toEqual({ guard: 2, infantry: 10 });
    expect(checkJoin(defs, sent, palms).ok).toBe(false);
    const { state, events } = advanceRealm(sent, defs, T0 + way);
    expect(events).toContainEqual({ kind: 'joined', village: 'palms' });
    expect(state.realm!.villages.palms.guards).toEqual({ guard: 4 });
    expect(state.realm!.trips).toHaveLength(0);
  });

  it('نصيب المملكة نحو ثلث الإنتاج، ويصل بقافلة / the share is about a third of the output and arrives by caravan', () => {
    const joined = knowing({ loyalty: 100, joinedAt: T0, tributeAt: T0, pending: {}, need: {}, needAt: T0 + 100 * HOUR_MS });
    const every = defs.world.tributeMinutes * MINUTE_MS;
    const left = advanceRealm(joined, roomy, T0 + every).state;
    const food = villageFigures(roomy, palms).output.food;
    const [trip] = left.realm!.trips;
    expect(trip.kind).toBe('tribute');
    expect(trip.cargo.food).toBe(Math.floor((food * defs.world.tributeMinutes * defs.world.tributePercent) / 100));
    const got = advanceRealm(left, roomy, T0 + every + way).state;
    expect(got.resources.food).toBeCloseTo(500 + trip.cargo.food);
  });

  it('الإهمال ينقص الولاء ولا تنسحب القرية / neglect lowers loyalty and the village never leaves', () => {
    let state = knowing({ loyalty: 100, joinedAt: T0, tributeAt: T0, pending: {} });
    for (let h = 1; h <= 200; h++) state = advanceRealm(state, roomy, T0 + h * HOUR_MS).state;
    const { palms: r } = realmOf(state).villages;
    expect(r.joinedAt).toBe(T0);
    expect(r.loyalty).toBe(20);
  });
});

describe('القرية من الداخل / a village from the inside', () => {
  it.each(defs.villages.map((v) => [v.name, v] as const))('%s: كل مبانيها قائمة وعاملة، وقياسها يطابق خريطة العالم / all buildings stand and run, and its measure matches the map', (_, village) => {
    const inside = villageDefs(defs, village, false);
    const state = foundVillageCity(inside, villageWorld(inside, village), village, T0);
    const standing = state.buildings.map((b) => b.buildingId);
    for (const id of new Set(village.buildings)) expect(standing.filter((b) => b === id).length, id).toBeGreaterThanOrEqual(village.buildings.filter((b) => b === id).length);
    expect(state.governmentLevel).toBe(village.level);
    const stopped = state.buildings.filter((b) => buildingStatus(b, state, inside, T0 + 1).kind !== 'operating').map((b) => b.buildingId);
    expect(stopped).toEqual([]);
    const measured = measureVillage(state, inside, false, T0 + 1);
    expect(measured.population).toBe(villageFigures(defs, village).population);
    expect(measured.output[village.product]).toBeGreaterThan(0);
  });

  it('المنضمة تحتفظ بإنتاجها بعد النصيب، وقياسها يبقى كاملًا / a joined village keeps its output after the share, and its measure stays whole', () => {
    const free = villageDefs(defs, palms, false);
    const joined = villageDefs(defs, palms, true);
    const state = foundVillageCity(free, villageWorld(free, palms), palms, T0);
    expect(measureVillage(state, joined, true, T0 + 1).output.food).toBeCloseTo(measureVillage(state, free, false, T0 + 1).output.food);
  });
});
