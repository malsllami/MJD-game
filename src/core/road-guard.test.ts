// اختبارات حماية الطرق المتصلة: لا ينقطع مبنى مهما هُدم أو نُقل / Joined road guard tests: no building is cut off whatever is demolished or moved
import { describe, expect, it } from 'vitest';
import { seedDefinitions } from '../test/gas-harness';
import { buildingStatus, createInitialState, demolishRoads, isRoad } from './economy';
import { moveLine } from './line-move';
import { guardRoads } from './road-guard';
import { suggestStartSites } from './start-sites';
import type { GameState } from './types';
import { reachedBuildings } from './wall-road';
import { generateWorld } from './world-gen';

const defs = seedDefinitions();
const T0 = 1_000_000;
const villages = [defs.world.seed, 11, 222].flatMap((seed) => {
  const settings = { ...defs.world, seed };
  const world = generateWorld(settings, defs.terrain, defs.deposits);
  return suggestStartSites(world, { ...defs, world: settings }).slice(0, 2).map((site) => {
    const s = createInitialState({ ...defs, world: settings }, world, site, T0);
    return { world, state: { ...s, resources: Object.fromEntries(defs.resources.map((r) => [r.id, 9000])) } as GameState };
  });
});
const intact = (before: GameState, after: GameState) => {
  const now = reachedBuildings(after, T0);
  return [...reachedBuildings(before, T0)].every((uid) => now.has(uid)) && after.buildings.every((b) => buildingStatus(b, after, defs, T0).kind !== 'disconnected');
};

describe('الطرق المتصلة لا تنقطع / joined roads are never cut', () => {
  it('هدم كل الطرق دفعة واحدة يبقي ما يصل المباني والبوابة / demolishing every road at once keeps what joins the buildings and the gate', () => {
    for (const { state } of villages) {
      const { free, needed } = guardRoads(state, defs, state.roads.map((r) => r.edge), T0);
      expect(needed.length).toBeGreaterThan(0);
      const after = demolishRoads(state, defs, free).state;
      expect(after.roads).toHaveLength(needed.length);
      expect(intact(state, after)).toBe(true);
      expect(guardRoads(after, defs, needed, T0).free).toEqual([]);
    }
  });

  it('الأسوار والقنوات تُهدم كما كانت / walls and canals are demolished as before', () => {
    const { state } = villages[0];
    const edges = state.walls.map((w) => w.edge);
    expect(guardRoads(state, defs, edges, T0)).toEqual({ free: edges, needed: [] });
  });

  it('نقل أي قطعة طريق في أي اتجاه: إما يبقى كل مبنى موصولًا فورًا، أو يُمنع بسببه / moving any road piece any way: either every building stays joined at once, or it is refused with why', () => {
    let detours = 0;
    for (const { world, state } of villages.slice(0, 3)) for (const { edge } of state.roads) for (const by of [{ x: 1, z: 0 }, { x: 0, z: 1 }, { x: -1, z: 0 }]) {
      const plan = moveLine(state, defs, world, [edge], by, T0, () => 'n');
      if (!plan.ok) {
        expect(plan.reason).not.toBe('');
        continue;
      }
      expect(intact(state, plan.state)).toBe(true);
      expect(plan.state.roads.some((r) => r.edge === edge)).toBe(false);
      const stone = defs.buildings.find((b) => isRoad(b))!.cost.stone;
      expect(state.resources.stone - plan.state.resources.stone).toBe(plan.detour.length * stone);
      if (plan.detour.length) detours++;
    }
    expect(detours).toBeGreaterThan(0);
  });
});
