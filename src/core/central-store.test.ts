// اختبارات المخزن المركزي والمخزون على طبقتين / Tests of the central store and two-tier stock
import { describe, expect, it } from 'vitest';
import { definitionsFrom, loadGas, seedDefinitions } from '../test/gas-harness';
import { balance, isCentralStore } from './central-store';
import { advance, capacityAt, checkPlacement, createInitialState, pay, demolishBuilding, stockTiers, tileKey } from './economy';
import { buildSites } from './placement-guide';
import { suggestStartSites } from './start-sites';
import type { GameState } from './types';
import { generateWorld } from './world-gen';

const defs = seedDefinitions();
const T0 = 1_000_000;
const world = generateWorld(defs.world, defs.terrain, defs.deposits);
const start = createInitialState(defs, world, suggestStartSites(world, defs)[0], T0);
const def = defs.buildings.find(isCentralStore)!;
const at = (k: string) => { const [x, z] = k.split(',').map(Number); return world.tiles[z * world.settings.tilesX + x]; };
const spot = at(buildSites(defs, world, start, def, T0).open[0]);
const city = (resources: Record<string, number>, central = true): GameState => ({
  ...start, resources: { ...start.resources, food: 500, water: 500, ...resources },
  buildings: central ? [...start.buildings, { uid: 'c', buildingId: def.id, x: spot.x, z: spot.z, startedAt: 0, completesAt: 0, level: 1 }] : start.buildings,
});

describe('الطبقتان / the two tiers', () => {
  it('الفرعية تمتلئ أولًا ثم الفائض، وما هبط عن الحد يُزوَّد / sub-stores fill first, then the surplus; what falls under the mark is refilled', () => {
    const caps = { wood: 1500 };
    const sub = { wood: 500 };
    const run = (total: number, central: number) => balance({ wood: total }, { wood: central }, caps, sub, 30).wood ?? 0;
    expect(run(400, 0)).toBe(0);
    expect(run(700, 0)).toBe(200);
    expect(run(1500, 900)).toBe(1000);
    // الحد 150: عشرة في الفرعية و300 في المركزي / The mark is 150: ten in the sub-stores and 300 in the central
    expect(run(310, 300)).toBe(160);
    expect(run(400, 200)).toBe(200);
    expect(run(100, 90)).toBe(0);
    // صُرف أكثر مما في الفرعية / More was spent than the sub-stores held
    expect(run(80, 300)).toBe(0);
  });

  it('لا يضيع مورد ولا يتضاعف مهما تغيرت الكميات / nothing is lost or doubled whatever the amounts', () => {
    let seed = 7;
    const rnd = (n: number) => { seed = (seed * 16807) % 2147483647; return seed % n; };
    let central: Record<string, number> = {};
    for (let i = 0; i < 3000; i++) {
      const [subCap, extra] = [100 + rnd(900), rnd(4000)];
      const total = { wood: rnd(6000) };
      central = balance(total, central, { wood: subCap + extra }, { wood: subCap }, 30);
      const held = central.wood ?? 0;
      expect(held).toBeGreaterThanOrEqual(0);
      expect(held).toBeLessThanOrEqual(total.wood);
    }
  });
});

describe('في المدينة / in the city', () => {
  const later = T0 + 5 * 60_000;

  it('الإنتاج يستمر بعد امتلاء الفرعية ويدخل المركزي / output goes on past full sub-stores and enters the central one', () => {
    const base = capacityAt(start, defs, T0).stone;
    const [without, withIt] = [advance(city({ stone: base }, false), defs, world, later), advance(city({ stone: base }), defs, world, later)];
    expect(without.resources.stone).toBe(base);
    expect(without.central).toBeUndefined();
    expect(withIt.resources.stone).toBeGreaterThan(base);
    expect(withIt.central!.stone).toBeCloseTo(withIt.resources.stone - base, 6);
    const tier = stockTiers(withIt, defs, later)!.stone;
    expect(tier.sub).toBeCloseTo(base, 6);
    expect(tier.centralCap).toBe(def.storage.stone);
    expect(JSON.parse(JSON.stringify(withIt))).toEqual(withIt);
  });

  it('الشراء من المتاح كله، وهدم المركزي لا يُضيع ما فيه / buying draws on everything available, and demolishing the central store loses nothing in it', () => {
    const base = capacityAt(start, defs, T0).stone;
    const full = { ...city({ stone: base + 3000 }), central: { stone: 3000 } };
    const spent = { ...full, resources: pay(full.resources, { stone: base + 1000 }) };
    expect(spent.resources.stone).toBe(2000);
    const settled = advance(spent, defs, world, T0 + 1000);
    expect(settled.resources.stone).toBeGreaterThanOrEqual(2000);
    expect(settled.resources.stone - settled.central!.stone).toBeGreaterThanOrEqual((base * 30) / 100 - 1);
    const gone = advance(demolishBuilding(full, defs, 'c'), defs, world, T0 + 1000);
    expect(gone.resources.stone).toBeGreaterThanOrEqual(base + 3000);
    expect(gone.central).toBeUndefined();
  });

  it('يُفتح من مستوى الحكم المحدد، وواحد لكل مدينة / opens at the set government level, one per city', () => {
    const rich = { ...start, resources: Object.fromEntries(defs.resources.map((r) => [r.id, 1e5])) };
    const check = (s: GameState) => checkPlacement(defs, world, s, def, spot, T0);
    const low = check({ ...rich, governmentLevel: 6 });
    expect(!low.ok && low.reason).toContain('مستوى الحكم 7');
    const high = { ...rich, governmentLevel: 7 };
    expect(check(high)).toEqual({ ok: true });
    const other = at(buildSites(defs, world, { ...high, buildings: city({}).buildings }, def, T0).open[0]);
    expect(tileKey(other.x, other.z)).not.toBe(tileKey(spot.x, spot.z));
    const second = checkPlacement(defs, world, { ...high, buildings: city({}).buildings }, def, other, T0);
    expect(!second.ok && second.reason).toContain('مخزن مركزي');
  });
});

it('إضافته إلى الشيت تضيف الناقص وحده وتكرارها لا يغير شيئًا / adding it to the sheet adds only what is missing, and re-running changes nothing', () => {
  const { gas, ss } = loadGas();
  gas.setupDatabase();
  const complete = definitionsFrom(gas);
  const sheets = ['buildings', 'buildingCosts', 'storage', 'world'].map((id) => ss.getSheetByName(gas.TABLES.find((t: { id: string }) => t.id === id).name)!);
  const keys = gas.WORLD_SETTINGS.filter((s: { field: string }) => /^central/.test(s.field)).map((s: { key: string }) => s.key);
  const sizes = sheets.map((s) => s.values.length);
  for (const s of sheets) s.values = s.values.filter((row) => !row.includes('central_storage') && !keys.some((k: string) => row.includes(k)));
  const old = sheets.map((s) => JSON.stringify(s.values));
  gas.addCentralStore();
  expect(sheets.map((s, i) => JSON.stringify(s.values.slice(0, JSON.parse(old[i]).length)))).toEqual(old);
  gas.addCentralStore();
  expect(sheets.map((s) => s.values.length)).toEqual(sizes);
  const now = definitionsFrom(gas);
  expect(now.buildings.find(isCentralStore)).toEqual(expect.objectContaining({ storage: complete.buildings.find(isCentralStore)!.storage, cost: complete.buildings.find(isCentralStore)!.cost }));
}, 20000);
