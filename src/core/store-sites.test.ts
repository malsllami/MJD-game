// اختبارات المخازن الفرعية: سعتها، ومواقعها قرب مهنها، ووجهة الإنتاج، والحفظ، وإضافتها إلى شيت قائم
// Sub-store tests: capacity, sites near their trades, where output goes, saves, and adding them to an existing sheet
import { describe, expect, it } from 'vitest';
import { definitionsFrom, loadGas, seedDefinitions } from '../test/gas-harness';
import { commutes } from './commute';
import { advance, buildingStatus, capacityAt, checkPlacement, createInitialState, placeBuilding } from './economy';
import { enclosedTiles } from './outskirts';
import { buildSites, placementAdvice } from './placement-guide';
import { suggestStartSites } from './start-sites';
import { storeAnchors } from './store-sites';
import type { GameState } from './types';
import { generateWorld } from './world-gen';

const defs = seedDefinitions();
const T0 = 1_000_000;
const STORES = ['wood_storage', 'stone_storage', 'metal_storage', 'water_storage'];
const def = (id: string) => defs.buildings.find((b) => b.id === id)!;
const villages = [defs.world.seed, 11, 222].flatMap((seed) => {
  const settings = { ...defs.world, seed };
  const world = generateWorld(settings, defs.terrain, defs.deposits);
  return suggestStartSites(world, { ...defs, world: settings }).slice(0, 2).map((site) => ({ world, state: createInitialState({ ...defs, world: settings }, world, site, T0) }));
});
const at = (world: (typeof villages)[0]['world'], key: string) => {
  const [x, z] = key.split(',').map(Number);
  return world.tiles[z * world.settings.tilesX + x];
};
const rich = (s: GameState): GameState => ({ ...s, population: 50, resources: Object.fromEntries(defs.resources.map((r) => [r.id, 5000])) });

describe('المخازن الفرعية / sub-stores', () => {
  it.each(STORES)('%s: له في كل قرية موقع أخضر داخل السور قرب مهنته، ويُبنى فيه موصولًا / has green sites inside the wall near its trade in every village, and stands joined there', (id) => {
    for (const { world, state } of villages) {
      const s = rich(state);
      const inside = enclosedTiles(s, defs);
      const anchors = storeAnchors(s, defs, def(id));
      expect(anchors.length).toBeGreaterThan(0);
      const { open } = buildSites(defs, world, s, def(id), T0);
      expect(open.length).toBeGreaterThan(0);
      for (const k of open) {
        const t = at(world, k);
        expect(inside.has(k)).toBe(true);
        expect(anchors.some((b) => Math.max(Math.abs(b.x - t.x), Math.abs(b.z - t.z)) <= defs.world.storeReach)).toBe(true);
        expect(placementAdvice(defs, s, def(id), t, T0)).toBeNull();
      }
    }
  });

  it('موقع بعيد يُشرح سببه بأسماء المباني القريبة المطلوبة / a far site is explained with the names it should be near', () => {
    const { state } = villages[0];
    expect(placementAdvice(defs, state, def('wood_storage'), { x: 0, z: 0 }, T0)).toContain(def('carpenters_house').name);
    expect(placementAdvice(defs, state, def('water_storage'), { x: 0, z: 0 }, T0)).toContain(def('well').name);
  });

  it.each(STORES)('%s: يضيف سعته لموارده فقط بعد اكتماله، ولا يغير المخزون / adds capacity for its resources only once complete, leaving stock as it was', (id) => {
    const { world, state } = villages[0];
    const s = rich(state);
    const spot = buildSites(defs, world, s, def(id), T0).open.map((k) => at(world, k)).find((t) => checkPlacement(defs, world, s, def(id), t, T0).ok)!;
    expect(spot).toBeTruthy();
    const placed = placeBuilding(s, def(id), spot, T0, 'store');
    const done = T0 + def(id).buildSeconds * 1000 + 1;
    const before = capacityAt(placed, defs, T0 + 1);
    const after = capacityAt(placed, defs, done);
    for (const r of defs.resources) {
      expect(after[r.id] - before[r.id]).toBe(def(id).storage[r.id] ?? 0);
      expect(placed.resources[r.id]).toBe(s.resources[r.id] - (def(id).cost[r.id] ?? 0));
    }
    expect(buildingStatus(placed.buildings.find((b) => b.uid === 'store')!, placed, defs, done).kind).toBe('operating');
    // الحفظ وإعادة الفتح بلا فقدان / Saving and reopening loses nothing
    expect(JSON.parse(JSON.stringify(placed))).toEqual(placed);
  });

  it('الإنتاج يتجاوز السعة الأساسية بعد بناء المخزن / output goes past the base capacity once the store stands', () => {
    const { world, state } = villages[0];
    const base = capacityAt(state, defs, T0).stone;
    const full = { ...state, resources: { ...state.resources, stone: base } };
    const k = buildSites(defs, world, full, def('stone_storage'), T0).open[0];
    const t = at(world, k);
    const stored = { ...full, buildings: [...full.buildings, { uid: 'st', buildingId: 'stone_storage', x: t.x, z: t.z, startedAt: 0, completesAt: 0 }] };
    const run = (s: GameState) => advance({ ...s, resources: { ...s.resources, food: 500, water: 500 } }, defs, world, T0 + 5 * 60_000).resources.stone;
    expect(run(full)).toBe(base);
    expect(run(stored)).toBeGreaterThan(base);
  });
});

describe('وجهة الإنتاج / where output goes', () => {
  it('كل منتج يحمل إنتاجه إلى المخزن المتخصص ولو كان المخزن العام أقرب / producers carry output to the specialised store even when the general one is nearer', () => {
    const { world, state } = villages[0];
    const s = rich(state);
    const place = (from: GameState, id: string, k: string): GameState => {
      const t = at(world, k);
      return { ...from, buildings: [...from.buildings, { uid: id, buildingId: id, x: t.x, z: t.z, startedAt: 0, completesAt: 0 }] };
    };
    const general = place(s, 'materials_storage', buildSites(defs, world, s, def('materials_storage'), T0).open[0]);
    const both = place(general, 'wood_storage', buildSites(defs, world, general, def('wood_storage'), T0).open[0]);
    const storeOf = (from: GameState, id: string) => commutes(from, defs, T0).find((c) => c.buildingId === id)!.store;
    const spot = (from: GameState, uid: string) => from.buildings.find((b) => b.uid === uid)!;
    expect(storeOf(general, 'lumber_camp')).toEqual({ x: spot(general, 'materials_storage').x, z: spot(general, 'materials_storage').z });
    expect(storeOf(both, 'lumber_camp')).toEqual({ x: spot(both, 'wood_storage').x, z: spot(both, 'wood_storage').z });
    // الحجر يبقى إلى المخزن العام ما دام مخزن الحجارة لم يُبنَ / Stone still goes to the general store until the stone store stands
    expect(storeOf(both, 'stone_prospector')).toEqual(storeOf(general, 'stone_prospector'));
  });
});

describe('إضافتها إلى شيت قائم / adding them to an existing sheet', () => {
  it('تضيف ما نقص فقط ولا تمس صفًا قائمًا، وتكرارها لا يضيف شيئًا / adds only what is missing, touches no existing row, and re-running adds nothing', () => {
    const { gas, ss } = loadGas();
    gas.setupDatabase();
    const complete = definitionsFrom(gas);
    const sheets = ['buildings', 'buildingCosts', 'storage', 'world'].map((id) => ss.getSheetByName(gas.TABLES.find((t: { id: string }) => t.id === id).name)!);
    const setting = gas.WORLD_SETTINGS.find((s: { field: string }) => s.field === 'storeReach').key;
    // شيت كما كان قبل هذه الإضافة / The sheet as it was before this addition
    for (const s of sheets) s.values = s.values.filter((row) => !row.some((c) => STORES.includes(String(c)) || c === setting));
    const old = sheets.map((s) => s.values.map((r) => [...r]));
    gas.addSubStores();
    sheets.forEach((s, n) => expect(s.values.slice(0, old[n].length)).toEqual(old[n]));
    const after = definitionsFrom(gas);
    for (const id of STORES) expect(after.buildings.find((b) => b.id === id)).toEqual(complete.buildings.find((b) => b.id === id));
    expect(after.world.storeReach).toBe(complete.world.storeReach);
    const rows = sheets.map((s) => s.values.length);
    gas.addSubStores();
    expect(sheets.map((s) => s.values.length)).toEqual(rows);
  });
});
