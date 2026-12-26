// اختبارات نماذج التخطيط على قرى مختلفة المباني والطرق والقنوات: لا يُفقد شيء ولا يفسد موضع / Layout model tests on villages of different buildings, roads and canals: nothing is lost and no place is broken
import { describe, expect, it } from 'vitest';
import { seedDefinitions } from '../test/gas-harness';
import { brokenPlan, LAYOUTS, planCity } from './city-planner';
import { buildingStatus, createInitialState, isSettlementTile, tileKey } from './economy';
import { layFreeRoad } from './free-road';
import { autoRoadPath, isRoad } from './economy';
import { buildSites } from './placement-guide';
import { suggestStartSites } from './start-sites';
import type { GameState, World } from './types';
import { generateWorld } from './world-gen';

const defs = seedDefinitions();
const T0 = 1_000_000;
const road = defs.buildings.find((b) => isRoad(b))!;
let n = 0;
const uid = () => `p${n++}`;
/** يملأ القرية بمبانٍ في مواقعها المسموحة بترتيب مبعثر / Fills the village with buildings on allowed sites, scattered */
function crowd(state: GameState, world: World, ids: string[], salt: number): GameState {
  let s: GameState = { ...state, resources: Object.fromEntries(defs.resources.map((r) => [r.id, 1e6])) };
  ids.forEach((id, i) => {
    const def = defs.buildings.find((b) => b.id === id)!;
    const { open } = buildSites(defs, world, s, def, T0);
    const inside = open.filter((k) => !s.outskirts?.includes(k));
    if (!inside.length) return;
    const [x, z] = inside[(i * 7919 + salt * 104729) % inside.length].split(',').map(Number);
    const path = autoRoadPath(defs, world, s, road, world.tiles[z * world.settings.tilesX + x], T0);
    if (!path) return;
    s = { ...s, buildings: [...s.buildings, { uid: `c${i}`, buildingId: id, x, z, startedAt: T0 - 10, completesAt: T0 - 5, level: 1 + (i % 2), ...(def.housing ? { residents: 3 } : {}) }] };
    s = layFreeRoad(s, defs, world, road, path, T0 - 5, uid);
  });
  return s;
}
const IDS = ['houses', 'farmers_house', 'market', 'materials_storage', 'houses', 'smiths_house', 'development_center', 'farm_storage', 'traders_house', 'houses', 'miners_house', 'village_garden', 'houses', 'herders_house', 'bank', 'houses'];
/** قرية توسعت خلفها قطعة غابة، فسورها القديم صار في داخلها / A village grown by a parcel behind it, its old wall now inside */
const grown = (s: GameState): GameState => ({ ...s, territory: [...s.territory, ...[0, 1, 2].flatMap((dz) => [-1, 0, 1].map((dx) => tileKey(s.settlement.x + dx, s.settlement.z + defs.stages[0].territoryRadius + 1 + dz)))] });
const villages = [defs.world.seed, 11, 222].flatMap((seed) => {
  const settings = { ...defs.world, seed };
  const world = generateWorld(settings, defs.terrain, defs.deposits);
  return suggestStartSites(world, { ...defs, world: settings }).slice(0, 2).flatMap((site, i) => {
    const start = createInitialState({ ...defs, world: settings }, world, site, T0);
    return [{ world, state: crowd(start, world, IDS.slice(0, 6), i) }, { world, state: grown(crowd(start, world, IDS, i + 7)) }, { world, state: crowd(start, world, [...IDS, ...IDS], i + 3) }];
  });
});

describe('نماذج التخطيط / layout models', () => {
  for (const { id, name } of LAYOUTS) {
    it(`${name}: لا مبنى يُفقد أو يتراكب أو يُقطع طريقه، والتكلفة كما في الملخص / nothing lost, overlapping or cut off, and the cost as summarised`, () => {
      let worked = 0;
      for (const { world, state } of villages) {
        const before = JSON.stringify(state);
        const plan = planCity(state, defs, world, id, T0, uid);
        expect(JSON.stringify(state)).toBe(before);
        if (!plan.ok) {
          expect(plan.reason).not.toBe('');
          continue;
        }
        worked++;
        const after = plan.state;
        expect(brokenPlan(state, after, defs, world, T0, new Set(plan.moved.map((m) => m.uid)))).toBe('');
        expect(new Set(after.buildings.map((b) => tileKey(b.x, b.z))).size).toBe(state.buildings.length);
        expect(after.buildings.some((b) => isSettlementTile(after, b.x, b.z))).toBe(false);
        const canals = (s: GameState) => s.walls.filter((w) => w.buildingId === 'irrigation_canal').map((w) => w.edge).sort();
        expect(canals(after)).toEqual(canals(state));
        const walls = new Set(after.walls.map((w) => w.edge));
        for (const w of state.walls) expect(after.walls.find((q) => q.uid === w.uid)?.buildingId).toBe(w.buildingId);
        expect(after.roads.some((r) => walls.has(r.edge))).toBe(false);
        expect(new Set(after.roads.map((r) => r.edge)).size).toBe(after.roads.length);
        for (const r of defs.resources) expect(after.resources[r.id]).toBeGreaterThanOrEqual(state.resources[r.id] - (plan.cost[r.id] ?? 0));
        for (const b of after.buildings) expect(buildingStatus(b, after, defs, T0).kind).not.toBe('disconnected');
        expect(JSON.parse(JSON.stringify(after))).toEqual(after);
      }
      expect(worked).toBe(villages.length);
    });
  }

  it('النماذج الأربعة تعطي توزيعات مختلفة فعلًا / the four models give truly different layouts', () => {
    const { world, state } = villages[1];
    const looks = LAYOUTS.map(({ id }) => planCity(state, defs, world, id, T0, uid).state.buildings.map((b) => `${b.x},${b.z}`).join(' '));
    expect(new Set(looks).size).toBe(4);
  });

  it('المال القليل يمنع الاعتماد بسببه، وما تحت الإنشاء يبقى مكانه / too little money refuses with why, and what is being built stays', () => {
    const { world, state } = villages[1];
    const poor = planCity({ ...state, resources: {} }, defs, world, 'orderly', T0, uid);
    expect(poor.ok).toBe(false);
    expect(poor.reason).toContain('ينقص');
    const [first] = state.buildings.filter((b) => b.uid.startsWith('c'));
    const working = { ...state, buildings: state.buildings.map((b) => (b === first ? { ...b, completesAt: T0 + 9999 } : b)) };
    const plan = planCity(working, defs, world, 'central', T0, uid);
    expect(plan.moved.some((m) => m.uid === first.uid)).toBe(false);
    expect(plan.stuck.length).toBeGreaterThan(0);
  });
});
