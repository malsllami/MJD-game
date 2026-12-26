// اختبارات النقل الجماعي وإخلاء موقع المركز / Group move and centre clearing tests
import { describe, expect, it } from 'vitest';
import { seedDefinitions } from '../test/gas-harness';
import { buildingStatus, createInitialState, isWaterTile, movePercent, tileKey } from './economy';
import { onCentreSite, planClearing, planGroupMove, sameKind } from './group-move';
import { suggestStartSites } from './start-sites';
import type { GameState } from './types';
import { generateWorld } from './world-gen';

const defs = seedDefinitions();
const T0 = 1_000_000;
const villages = [defs.world.seed, 11, 222].map((seed) => {
  const settings = { ...defs.world, seed };
  const world = generateWorld(settings, defs.terrain, defs.deposits);
  const s = createInitialState({ ...defs, world: settings }, world, suggestStartSites(world, { ...defs, world: settings })[0], T0);
  return { world, state: { ...s, resources: Object.fromEntries(defs.resources.map((r) => [r.id, 9000])) } as GameState };
});
/** ما لا يتغير بعد أي نقل / What never changes after any move */
const same = (a: GameState, b: GameState) => {
  const facts = (s: GameState) => s.buildings.map(({ x: _x, z: _z, ...rest }) => rest);
  expect(facts(b)).toEqual(facts(a));
  expect(b.population).toBe(a.population);
  expect(b.roads).toBe(a.roads);
  expect(b.walls).toBe(a.walls);
  expect(new Set(b.buildings.map((q) => tileKey(q.x, q.z))).size).toBe(b.buildings.length);
};
const homes = (s: GameState) => s.buildings.filter((b) => defs.buildings.find((d) => d.id === b.buildingId)!.housing);

describe('النقل الجماعي / moving a group', () => {
  it('لا يتغير عدد ولا مستوى ولا سكان، والثمن كما عُرض، وكل مبنى موصول / counts, levels and residents stay, the price is as shown, and every building stays joined', () => {
    let done = 0;
    for (const { world, state } of villages) {
      const group = sameKind(state, homes(state)[0].uid);
      const { x, z } = state.settlement;
      for (const target of [{ x: x + 4, z: z + 3 }, { x: x - 4, z: z + 3 }, { x: x + 4, z: z - 4 }]) {
        const plan = planGroupMove(state, defs, world, group.map((b) => b.uid), target, T0);
        if (!plan.ok) { expect(plan.state).toBe(state); continue; }
        done++;
        same(state, plan.state);
        for (const r of defs.resources) expect(plan.state.resources[r.id]).toBe(9000 - (plan.cost[r.id] ?? 0));
        const def = defs.buildings.find((d) => d.id === group[0].buildingId)!;
        const each = Object.values(def.cost)[0] ?? 0;
        expect(Object.values(plan.cost)[0] ?? 0).toBeGreaterThanOrEqual(Math.floor((each * movePercent(defs, state, T0)) / 100) * plan.moves.length);
        for (const b of plan.state.buildings) {
          expect(isWaterTile(world, b.x, b.z)).toBe(false);
          if (buildingStatus(state.buildings.find((q) => q.uid === b.uid)!, state, defs, T0).kind !== 'disconnected') expect(buildingStatus(b, plan.state, defs, T0).kind).not.toBe('disconnected');
        }
      }
    }
    expect(done).toBeGreaterThan(0);
  });

  it('يرفض الخلط والآبار ونقص الموارد دون تغيير / mixing kinds, wells and short resources are refused, changing nothing', () => {
    const { world, state } = villages[0];
    const [home] = homes(state);
    const other = state.buildings.find((b) => b.buildingId !== home.buildingId)!;
    const well = state.buildings.find((b) => defs.buildings.find((d) => d.id === b.buildingId)!.model === 'well')!;
    const to = { x: state.settlement.x + 4, z: state.settlement.z + 3 };
    expect(planGroupMove(state, defs, world, [home.uid, other.uid], to, T0).reason).toContain('نوع واحد');
    expect(planGroupMove(state, defs, world, [well.uid], to, T0).reason).toContain('البئر');
    expect(planGroupMove(state, defs, world, [], to, T0).ok).toBe(false);
    const costly = { ...defs, buildings: defs.buildings.map((d) => (d.id === home.buildingId ? { ...d, cost: { wood: 100 } } : d)) };
    const poor = { ...state, resources: { ...state.resources, wood: 0 } };
    const plan = planGroupMove(poor, costly, world, [home.uid], to, T0);
    expect(plan.reason).toContain('الموارد');
    expect(plan.state).toBe(poor);
  });

  it('المزرعة إلى أرض خصبة فقط / a farm goes to fertile land only', () => {
    const { world, state } = villages[0];
    const farm = { ...state.buildings[0], uid: 'farm', buildingId: 'farm', x: state.settlement.x + 3, z: state.settlement.z + 2 };
    const plan = planGroupMove({ ...state, buildings: [...state.buildings, farm] }, defs, world, ['farm'], state.settlement, T0);
    const fertile = new Set([...world.deposits, ...(state.foundDeposits ?? [])].filter((d) => d.typeId === 'fertile').flatMap((d) => d.tiles));
    for (const m of plan.moves) if (fertile.size) expect(fertile.has(tileKey(m.to.x, m.to.z))).toBe(true);
  });
});

describe('إخلاء موقع المركز / clearing the centre\'s site', () => {
  it('تخرج المباني كلها أو لا يتغير شيء / every building leaves, or nothing changes', () => {
    let cleared = 0;
    for (const { world, state } of villages) {
      for (const b of homes(state)) {
        const held = { ...state, centreSite: { x: b.x, z: b.z } };
        const plan = planClearing(held, defs, world, T0);
        if (!plan.ok) { expect(plan.state).toBe(held); continue; }
        cleared++;
        same(held, plan.state);
        expect(onCentreSite(plan.state, defs).movable).toEqual([]);
      }
    }
    expect(cleared).toBeGreaterThan(0);
    expect(planClearing(villages[0].state, defs, villages[0].world, T0).ok).toBe(false);
  });
});
