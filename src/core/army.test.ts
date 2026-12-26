// اختبارات الجيش: التجنيد والأسرّة والغذاء ونزول الرتب / Army tests: recruiting, beds, food and losing rank
import { describe, expect, it } from 'vitest';
import { definitionsFrom, loadGas, seedDefinitions } from '../test/gas-harness';
import { armyFood, armySize, checkRecruit, demote, freeBeds, recruit } from './army';
import { advance, createInitialState, hasBarracks, netRates, soldierBedsNow, tradesNow, unlockGaps } from './economy';
import { suggestStartSites } from './start-sites';
import type { GameState } from './types';
import { generateWorld } from './world-gen';

const defs = seedDefinitions();
const T0 = 1_000_000;
const world = generateWorld(defs.world, defs.terrain, defs.deposits);
const start = createInitialState(defs, world, suggestStartSites(world, defs)[0], T0);
const built = (buildingId: string, dx: number, residents?: number) => ({ uid: buildingId, buildingId, x: start.settlement.x + dx, z: start.settlement.z - 1, startedAt: 0, completesAt: 0, level: 1, ...(residents === undefined ? {} : { residents }) });
// الطرق ليست موضوع الاختبار / Roads are not what is tested
const open = { ...defs, buildings: defs.buildings.map((b) => ({ ...b, requiresRoad: false, consumption: {} })) };
const base = (ids: string[], extra: Partial<GameState> = {}): GameState => ({
  ...start, governmentLevel: 5, population: 10, buildings: [built('houses', 3, 10), ...ids.map((id, i) => built(id, 4 + i))],
  resources: { ...start.resources, food: 500, water: 500, wood: 500, iron: 200, gold: 1000 }, ...extra,
});
const facts = (s: GameState, now = T0) => ({ labourers: tradesNow(s, open, now).laborer ?? 0, beds: soldierBedsNow(s, open, now), barracks: hasBarracks(s, open, now) });
const can = (s: GameState, type: string) => checkRecruit(open, s, type, facts(s)).ok;
const typeOf = (id: string) => defs.soldierTypes.find((t) => t.id === id)!;

describe('التجنيد / recruiting', () => {
  it('الأنواع الأربعة بالرتبة، والخيالة أغلى، وحصة الجندي أكبر من الساكن / four types by rank, cavalry dearest, a soldier eats more than a resident', () => {
    expect(defs.soldierTypes.map((t) => t.id)).toEqual(['guard', 'infantry', 'archer', 'cavalry']);
    const gold = defs.soldierTypes.map((t) => t.cost.gold);
    expect(Math.max(...gold)).toBe(typeOf('cavalry').cost.gold);
    const home = Math.max(...defs.buildings.filter((b) => b.housing).map((b) => (b.consumption.food ?? 0) / b.housing));
    for (const t of defs.soldierTypes) expect(t.foodPerMinute).toBeGreaterThan(home);
  });

  it('الحارس بسكنه وحده، والبقية تحتاج الثكنة / a guard needs only the guards house, others the barracks', () => {
    const guards = base(['guards_house']);
    expect(can(guards, 'guard')).toBe(true);
    expect(can(guards, 'infantry')).toBe(false);
    expect(can(base(['barracks']), 'cavalry')).toBe(true);
    expect(can(base([]), 'guard')).toBe(false);
  });

  it('المجند يخرج من مسكن عام ولا يتغير مجموع السكان / a recruit leaves a public home and the total population stays', () => {
    const s = recruit(base(['barracks']), open, 'infantry', T0);
    expect(s.buildings[0].residents).toBe(9);
    expect(s.resources.gold).toBe(1000 - typeOf('infantry').cost.gold);
    expect(armySize(s) + s.buildings[0].residents!).toBe(10);
    const later = advance(s, { ...open, world: { ...open.world, populationGrowthPerMinute: 0 } }, world, T0 + typeOf('infantry').trainSeconds * 1000 + 1);
    expect(later.army).toEqual({ infantry: 1 });
    expect(later.recruits).toEqual([]);
    expect(later.population).toBe(10);
  });

  it('أسرّة الحراس لهم وحدهم / the guards beds are theirs alone', () => {
    const beds = { any: 2, guards: 3 };
    expect(freeBeds({}, defs, beds, 'guard')).toBe(5);
    expect(freeBeds({}, defs, beds, 'infantry')).toBe(2);
    expect(freeBeds({ army: { guard: 4 } }, defs, beds, 'infantry')).toBe(1);
    expect(freeBeds({ army: { infantry: 2 } }, defs, beds, 'cavalry')).toBe(0);
    expect(freeBeds({ army: { infantry: 2 } }, defs, beds, 'guard')).toBe(3);
  });

  it('الفتح بمستوى الحكم لا بالمرحلة / opened by government level, not stage', () => {
    const barracks = defs.buildings.find((b) => b.id === 'barracks')!;
    expect(unlockGaps(barracks, { ...base([]), governmentLevel: 4 }, defs, T0)).toEqual(['مستوى الحكم 5']);
    expect(unlockGaps(barracks, base([]), defs, T0)).toEqual([]);
  });
});

describe('الغذاء والرتب / food and ranks', () => {
  it('يأكلون من المخزون بقدر حصتهم / they eat their share from the stock', () => {
    const s = base([], { buildings: [], population: 0, army: { cavalry: 2, guard: 1 } });
    const later = advance(s, open, world, T0 + 60_000);
    expect(later.resources.food).toBeCloseTo(500 - armyFood(s, defs), 5);
    expect(later.army).toEqual(s.army);
    expect(netRates(s, open, T0).food).toBeCloseTo(-armyFood(s, defs), 5);
  });

  it('مع النفاد تنزل رتبة كل مدة حتى الحارس، ولا يضيع جندي / when it runs out a rank drops each period down to guard, and no soldier is lost', () => {
    const s = base([], { buildings: [], population: 0, army: { cavalry: 1, infantry: 1 }, resources: { ...start.resources, food: 0 } });
    const every = defs.world.demotionMinutes * 60_000;
    expect(advance(s, open, world, T0 + every).army).toMatchObject({ cavalry: 0, archer: 1, infantry: 1 });
    const end = advance(s, open, world, T0 + every * 20);
    expect(end.army!.guard).toBe(2);
    expect(armySize(end)).toBe(2);
    expect(demote({ guard: 3 }, defs.soldierTypes)).toEqual({ guard: 3 });
  });

  it('عودة الغذاء توقف العد / food returning stops the count', () => {
    const s = base([], { buildings: [], population: 0, army: { archer: 1 }, hungryMinutes: 9 });
    expect(advance(s, open, world, T0 + 60_000)).toMatchObject({ army: { archer: 1 }, hungryMinutes: 0 });
  });

  it('حفظ بلا جيش لا يكتسب حقوله / a save without an army gains no army fields', () => {
    const s = advance(base([]), open, world, T0 + 60_000);
    expect(['army', 'recruits', 'hungryMinutes'].some((k) => k in s)).toBe(false);
  });

  it('إضافة الشيت آمنة عند التكرار / the sheet addition is safe to re-run', () => {
    const { gas } = loadGas();
    gas.setupDatabase();
    gas.addArmy();
    gas.addArmy();
    const d = definitionsFrom(gas);
    expect(d.soldierTypes).toEqual(defs.soldierTypes);
    expect(d.buildings.length).toBe(defs.buildings.length);
    expect(d.world.buildingUnlocks.barracks).toBe(5);
  });
});
