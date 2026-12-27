// مسؤولية الملف: اختبار الصيد والاعتداءات والعلاج — القطعان، والرحلات، وحدود الخسارة، والغياب، والعصابة، وحماية الطرق، والمستشفى
// File responsibility: tests of hunting, raids and healing — herds, trips, loss limits, absence, the band, road protection and the hospital

import { describe, expect, it } from 'vitest';
import { definitionsFrom, loadGas, seedDefinitions } from '../test/gas-harness';
import { armySize } from './army';
import { checkDeal, sendDeal } from './caravans';
import { advance, createInitialState, rateBreakdown } from './economy';
import { advanceHunts, checkHunt, sendHunt } from './hunting';
import { advanceRaids, ambushKind, buildPost, checkPlan, checkPost, choosePlan, cityDefence, ransomOf, repelChance, roadState, soldiersFree } from './raids';
import { HOUR_MS, MINUTE_MS } from './realm';
import { suggestStartSites } from './start-sites';
import type { GameState, PlacedBuilding } from './types';
import { ageHerds, animalById, campYield, herdFloor, herdOf } from './wildlife';
import { generateWorld } from './world-gen';
import { heal, wound } from './wounded';

const defs = seedDefinitions();
const world = generateWorld(defs.world, defs.terrain, defs.deposits);
const T0 = 1_000_000_000;
const base = createInitialState(defs, world, suggestStartSites(world, defs)[0], T0);
const start: GameState = { ...base, governmentLevel: 13, army: { guard: 6, infantry: 6 }, resources: Object.fromEntries(defs.resources.map((r) => [r.id, 1000])) };
const [palms] = defs.villages;
const kind = (id: string) => animalById(defs, id)!;
const at = (buildingId: string, uid: string): PlacedBuilding => ({ uid, buildingId, x: base.settlement.x + 3, z: base.settlement.z, startedAt: 0, completesAt: 0 }) as PlacedBuilding;
const spent = (a: GameState, b: GameState): number[] => Object.keys(a.resources).map((id) => (a.resources[id] ? 1 - b.resources[id] / a.resources[id] : 0));
/** يمر الوقت دقيقة دقيقة كمن يلعب / Time passes minute by minute, as when playing */
function play(state: GameState, minutes: number, d = defs): { state: GameState; log: ReturnType<typeof advanceRaids>['incidents'] } {
  let current = state;
  const log: ReturnType<typeof advanceRaids>['incidents'] = [];
  for (let i = 0; i <= minutes; i++) {
    const step = advanceRaids(current, d, T0 + i * MINUTE_MS);
    current = step.state;
    log.push(...step.incidents);
  }
  return { state: current, log };
}
const only = (id: string) => ({ ...defs, threats: defs.threats.filter((t) => t.id === id) });

describe('الحياة البرية / wildlife', () => {
  it('الصيد يقلل القطيع فيقل الإنتاج، والراحة تعيده، ولا ينقرض / hunting thins the herd and its yield, rest restores it, and it never dies out', () => {
    const hunted = ageHerds(undefined, defs, 60, 900)!;
    expect(campYield(hunted, defs)).toBeLessThan(1);
    let worn = hunted;
    for (let i = 0; i < 500; i++) worn = ageHerds(worn, defs, 1, 500)!;
    for (const id of ['rabbit', 'gazelle']) expect(herdOf(worn, kind(id))).toBeGreaterThanOrEqual(herdFloor(defs, kind(id)) - 1e-6);
    let rested = worn;
    for (let i = 0; i < 24 * 60; i++) rested = ageHerds(rested, defs, 1, 0)!;
    expect(campYield(rested, defs)).toBeGreaterThan(0.95);
  });

  it('مخيم واحد يستقر على وفرة جيدة، والمخيمات الكثيرة تستنزف / one camp settles at a good abundance, many deplete', () => {
    const settle = (camps: number) => {
      let wild = ageHerds(undefined, defs, 1, 1)!;
      for (let i = 0; i < 48 * 60; i++) wild = ageHerds(wild, defs, 1, camps * 12 * campYield(wild, defs))!;
      return campYield(wild, defs);
    };
    expect(settle(1)).toBeGreaterThan(0.6);
    expect(settle(6)).toBeLessThan(0.3);
  });

  it('الصيد لا يتفوق على المزرعة والحظيرة / hunting never outdoes the farm or barn', () => {
    const food = (id: string) => defs.buildings.find((b) => b.id === id)!.production.food;
    expect(food('hunting_camp')).toBeLessThan(food('livestock'));
    expect(food('hunting_camp')).toBeLessThan(food('farm'));
  });

  it('الرحلة تحتاج مخيمًا ومستوى، وتعود بصيدها مرة واحدة / a trip needs a camp and a level, and brings its catch once', () => {
    expect(checkHunt(start, defs, kind('oryx'), T0).ok).toBe(false);
    const free = { ...defs, buildings: defs.buildings.map((b) => (b.id === 'hunting_camp' ? { ...b, requiresRoad: false, workers: 0, profession: null } : b)) };
    const camp = { ...start, buildings: [...start.buildings, at('hunting_camp', 'c1')] };
    expect(checkHunt({ ...camp, governmentLevel: 8 }, free, kind('oryx'), T0).ok).toBe(false);
    expect(checkHunt(camp, free, kind('oryx'), T0)).toEqual({ ok: true });
    const gone = sendHunt(camp, free, kind('oryx'), T0, 'h1');
    expect(checkHunt(gone, free, kind('ibex'), T0).ok).toBe(false);
    expect(herdOf(gone.wild, kind('oryx'))).toBe(20);
    const roomy = { ...free, resources: free.resources.map((r) => ({ ...r, baseCapacity: 1e6 })) };
    const done = T0 + kind('oryx').tripMinutes * MINUTE_MS;
    const home = advanceHunts(gone, roomy, T0, done);
    expect(home.back).toHaveLength(1);
    expect(home.state.resources.food).toBe(gone.resources.food + gone.wild!.hunts[0].goods.food);
    expect(advanceHunts(home.state, roomy, done, done + 1000).back).toEqual([]);
  });

  it('حفظ أقدم بلا قطعان لا يتغير حتى يُبنى مخيم / an older save without herds is untouched until a camp is built', () => {
    expect(advance(start, defs, world, T0 + HOUR_MS).wild).toBeUndefined();
  });

  it('معدل الإنتاج المعروض يتبع الوفرة / the shown rate follows the abundance', () => {
    const free = { ...defs, buildings: defs.buildings.map((b) => (b.id === 'hunting_camp' ? { ...b, requiresRoad: false, workers: 0, profession: null } : b)) };
    const camp = { ...start, buildings: [at('hunting_camp', 'c1')] };
    const full = rateBreakdown(camp, free, T0).production.food;
    const half = rateBreakdown({ ...camp, wild: { hunts: [], herds: { rabbit: 200, gazelle: 40 } } }, free, T0).production.food;
    expect(half).toBeCloseTo(full / 2);
  });
});

describe('الاعتداءات / raids', () => {
  it('لا اعتداء قبل مستواه، ولا بلا جدوله / no raid before its level or without its table', () => {
    const calm = { ...start, governmentLevel: 7 };
    expect(play(calm, 300).state).toBe(calm);
    expect(play(start, 60, { ...defs, threats: [] }).state).toBe(start);
  });

  it('خسارة أي اعتداء لا تتجاوز 5٪ من أي مورد، ولا يموت أحد ولا يُهدم مبنى / no raid takes over 5% of any resource; nobody dies and no building falls', () => {
    let current: GameState = { ...start, army: { guard: 1 } };
    let events = 0;
    for (let i = 0; i < 2000; i++) {
      const next = advanceRaids(current, defs, T0 + i * MINUTE_MS);
      expect(Math.max(...spent(current, next.state))).toBeLessThanOrEqual(0.0501 * Math.max(1, next.incidents.length));
      events += next.incidents.length;
      current = next.state;
    }
    expect(events).toBeGreaterThan(20);
    expect(armySize(current)).toBe(1);
    expect(current.buildings).toEqual(start.buildings);
  });

  it('في الغياب: عدد محدود من الصغيرة، ولا عصابة / while away: a limited number of small raids and no band', () => {
    const begun = play(start, 1).state;
    const back = advanceRaids(begun, defs, T0 + 20 * HOUR_MS);
    expect(back.incidents.length).toBeLessThanOrEqual(defs.world.awayRaidsMax);
    expect(back.incidents.some((i) => i.kind === 'band')).toBe(false);
    expect(back.state.raids!.band).toBeUndefined();
    expect(back.state.raids!.next.band).toBeGreaterThan(T0 + 20 * HOUR_MS);
  });

  const band = (() => {
    let current = start;
    for (let i = 0; i < 400; i++) {
      current = advanceRaids(current, only('band'), T0 + i * MINUTE_MS).state;
      if (current.raids?.band) return { state: current, now: T0 + i * MINUTE_MS };
    }
    throw new Error('no band');
  })();

  it('العصابة تُنذر قبل وصولها، ومن خرج من اللعبة تنصرف عنه / a band gives notice, and turns away if the player leaves', () => {
    expect(band.state.raids!.band!.lands - band.now).toBe(defs.world.raidWarningSeconds * 1000);
    expect(band.state.raids!.log).toEqual([]);
    const left = advanceRaids(band.state, only('band'), band.now + HOUR_MS);
    expect(left.incidents).toEqual([]);
    expect(left.state.raids!.band).toBeUndefined();
    expect(left.state.resources).toEqual(band.state.resources);
  });

  it('الفدية تصرفهم فورًا، والقتال ينتظر وصولهم / a ransom sends them off at once, a fight waits', () => {
    const paid = choosePlan(band.state, defs, 'ransom', band.now);
    expect(paid.resources.gold).toBe(1000 - ransomOf(band.state, defs));
    expect(paid.raids!.band).toBeUndefined();
    const ready = choosePlan(band.state, defs, 'sally', band.now);
    expect(ready.resources).toEqual(band.state.resources);
    let fought = ready;
    for (let t = band.now; t <= band.state.raids!.band!.lands; t += MINUTE_MS) fought = advanceRaids(fought, only('band'), t).state;
    expect(fought.raids!.band).toBeUndefined();
    expect(fought.raids!.log).toHaveLength(1);
    expect(checkPlan(fought, defs, 'wall').ok).toBe(false);
  });

  it('الجيش الأكبر أقوى، ومن على الطرق لا يدافع / a larger army is stronger, and those on the roads do not defend', () => {
    const d = cityDefence(start, defs, T0);
    expect(cityDefence({ ...start, army: { guard: 6, infantry: 12 } }, defs, T0)).toBeGreaterThan(d);
    const guarded = { ...start, realm: { villages: { palms: { intel: 3 as const, seenAt: T0, loyalty: 0, stock: 1, need: {}, needAt: T0, post: true } }, trips: [], tick: T0 } };
    expect(cityDefence(guarded, defs, T0)).toBeLessThan(d);
    expect(repelChance(0, 10)).toBe(0);
  });
});

describe('حماية الطرق / road protection', () => {
  const known: GameState = { ...start, realm: { villages: { palms: { intel: 3, seenAt: T0, loyalty: 0, stock: 600, need: { iron: 200 }, needAt: T0 } }, trips: [], tick: T0 } };

  it('كمين الذهاب يأخذ من الحمولة وثمنها، ولا يمس مخزون المدينة / an outbound ambush takes from the load and its price, never the city stock', () => {
    let robbed = 0;
    for (let i = 0; i < 40; i++) {
      const sent = sendDeal(known, defs, palms, 'sell', 'iron', 100, T0, 't');
      const due = { ...sent, raids: { tick: T0, next: { ambush: T0 + 1000 + i }, rule: 'hold' as const, log: [] } };
      const hit = advanceRaids(due, only('ambush'), T0 + MINUTE_MS).state;
      expect(hit.resources).toEqual(sent.resources);
      const [trip] = hit.realm!.trips;
      if (trip.cargo.iron === 100) continue;
      robbed++;
      expect(100 - trip.cargo.iron).toBeLessThanOrEqual(0.05 * sent.resources.iron + 1);
      expect(trip.back!.gold).toBeLessThan(sent.realm!.trips[0].back!.gold);
    }
    expect(robbed).toBe(40);
  });

  it('المرافقون يُحسبون خارج المدينة ويصدون، وكثرتهم تُرفض إن لم تتوفر / escorts count as away and repel; too many are refused', () => {
    expect(checkDeal(defs, known, palms, 'sell', 'iron', 50, 99).ok).toBe(false);
    const sent = sendDeal(known, defs, palms, 'sell', 'iron', 50, T0, 't', 6);
    expect(soldiersFree(sent, defs)).toBe(soldiersFree(known, defs) - 6);
    expect(armySize(sent)).toBe(armySize(known));
    let won = 0;
    for (let i = 0; i < 40; i++) won += Number(advanceRaids({ ...sent, raids: { tick: T0, next: { ambush: T0 + 1000 + i }, rule: 'hold', log: [] } }, only('ambush'), T0 + MINUTE_MS).incidents[0]?.won);
    expect(won).toBeGreaterThan(12);
  });

  it('نقطة الحراسة تمنع الكمين وتزيل الخطر عن الطريق / a guard post stops ambushes and lifts the road\'s danger', () => {
    const sent = sendDeal(known, defs, palms, 'sell', 'iron', 50, T0, 't');
    expect(ambushKind(defs, known)).toBeDefined();
    expect(roadState(defs, sent, palms, T0)).toBe('danger');
    expect(checkPost(sent, defs, 'palms')).toEqual({ ok: true });
    const safe = buildPost(sent, defs, 'palms');
    expect(safe.resources.stone).toBe(sent.resources.stone - defs.world.roadPostCost.stone);
    expect(roadState(defs, safe, palms, T0)).toBe('active');
    expect(advanceRaids({ ...safe, raids: { tick: T0, next: { ambush: T0 + 1000 }, rule: 'hold', log: [] } }, only('ambush'), T0 + MINUTE_MS).incidents).toEqual([]);
    expect(checkPost(safe, defs, 'palms').ok).toBe(false);
  });
});

describe('المصابون / the wounded', () => {
  it('المصاب يترك موضعه ويبقى من الجيش، ويعود بعد علاجه / the wounded leave their post, stay in the army, and return healed', () => {
    const { state, hurt } = wound(start, defs, 3);
    expect(hurt).toBe(3);
    expect(armySize(state)).toBe(armySize(start));
    expect(Object.values(state.army!).reduce((a, n) => a + n, 0)).toBe(9);
    const ms = defs.world.healMinutes * MINUTE_MS;
    const some = heal(state, 1, ms);
    expect(some.wounded).toHaveLength(2);
    expect(heal(some, 0, 2 * ms).wounded).toEqual([]);
    expect(wound({ ...start, army: { guard: 1 } }, defs, 5).hurt).toBe(1);
  });

  it('العلاج يستمر واللعبة مغلقة / healing continues while the game is closed', () => {
    const { state } = wound(start, defs, 2);
    const later = advance(state, defs, world, T0 + HOUR_MS);
    expect(later.wounded).toEqual([]);
    expect(armySize(later)).toBe(12);
  });
});

describe('الشيت / the sheet', () => {
  it('شيت أقدم يعمل بلا الجدولين، والدالة تضيف مرة واحدة ولا تمس الموجود / an older sheet works without them; the function adds once and touches nothing', () => {
    const { gas, ss } = loadGas();
    gas.setupDatabase();
    for (const name of ['الحيوانات البرية', 'الاعتداءات']) ss.sheets.delete(name);
    const old = definitionsFrom(gas);
    expect([old.animals, old.threats]).toEqual([[], []]);
    const before = JSON.stringify([...ss.sheets].filter(([n]) => n !== 'إعدادات العالم').map(([n, s]) => [n, s.values.length]));
    gas.addWildlife();
    gas.addWildlife();
    const now = definitionsFrom(gas);
    expect(now.animals.map((a) => a.id)).toEqual(['rabbit', 'gazelle', 'oryx', 'ibex', 'wolf']);
    expect(now.threats).toHaveLength(5);
    expect(now.world.buildingUnlocks.hunting_camp).toBe(8);
    expect(JSON.stringify([...ss.sheets].filter(([n]) => !['إعدادات العالم', 'الحيوانات البرية', 'الاعتداءات'].includes(n)).map(([n, s]) => [n, s.values.length]))).toBe(before);
  });
});
