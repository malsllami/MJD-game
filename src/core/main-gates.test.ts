// اختبارات البوابات الرئيسية / Main gate tests
import { describe, expect, it } from 'vitest';
import { loadGas, seedDefinitions, definitionsFrom } from '../test/gas-harness';
import { createInitialState, edgeCorners, wallAt } from './economy';
import { cityGate } from './gate-plan';
import { moveLine, moveWallToBorder } from './line-move';
import { checkGateSide, closeGate, gateSpots, mainGates, planGate, sideOf, wholeGates, type Side } from './main-gates';
import { guardRoads, joinedPlaces } from './road-guard';
import { suggestStartSites } from './start-sites';
import type { GameState } from './types';
import { generateWorld } from './world-gen';

const defs = seedDefinitions();
const T0 = 1_000_000;
/** مستوى مفتوح للبوابات الأربع / A level that opens all four gates */
const open = { ...defs, world: { ...defs.world, moreGatesLevel: 1 } };
const villages = [defs.world.seed, 11, 222].flatMap((seed) => {
  const settings = { ...defs.world, seed };
  const world = generateWorld(settings, defs.terrain, defs.deposits);
  return suggestStartSites(world, { ...defs, world: settings }).slice(0, 2).map((site) => {
    const s = createInitialState({ ...defs, world: settings }, world, site, T0);
    return { world, state: { ...s, resources: Object.fromEntries(defs.resources.map((r) => [r.id, 9000])) } as GameState };
  });
});
let n = 0;
const uid = () => `t${n++}`;
/** الزاوية المشتركة بين ضلعي البوابة / The corner the gate's two edges share */
const edgesMiddle = ([a, b]: string[]): string => edgeCorners(a).map(([x, z]) => `${x},${z}`).find((k) => edgeCorners(b).some(([x, z]) => `${x},${z}` === k))!;
const sides = (s: GameState) => mainGates(s, defs).map((o) => sideOf(o, s.settlement));
/** أول خطة تنجح في جهة / The first plan that works on a side */
const planOn = (v: (typeof villages)[0], state: GameState, side: Side, d = open, from: string[] = []) => {
  for (const c of gateSpots(state, d)) {
    const plan = planGate(state, d, v.world, c, T0, uid, from);
    if (plan.side === side && plan.ok) return plan;
  }
  return undefined;
};

describe('بوابة لكل جهة / a gate per side', () => {
  it('القرية الجديدة ببوابة رئيسية واحدة جنوبية موصولة / a new village has one joined southern gate', () => {
    for (const { state } of villages) {
      expect(sides(state)).toEqual(['south']);
      const joined = joinedPlaces(state, defs, T0);
      for (const w of state.walls.filter((q) => q.buildingId === 'gate')) expect(joined.has(`gate:${w.uid}`)).toBe(true);
    }
  });

  it('لا بوابة ثانية في الجهة نفسها، ولا في غيرها قبل المستوى / no second gate on a side, nor on others before the level', () => {
    for (const v of villages) {
      expect(planOn(v, v.state, 'south')).toBeUndefined();
      const early = checkGateSide(v.state, defs, 'east', false);
      expect(!early.ok && early.reason).toContain('5');
      expect(planOn(v, v.state, 'east', defs)).toBeUndefined();
    }
  }, 20000);

  it('أربع بوابات كحد أقصى، وكلها موصولة بالمركز، والثمن يُخصم كما عُرض / four at most, all joined to the centre, and the price is what was shown', () => {
    for (const v of villages) {
      let state = v.state;
      for (const side of ['east', 'west', 'north'] as const) {
        const plan = planOn(v, state, side);
        // جهة يحدها الماء قد لا تقبل بوابة / A side bound by water may take none
        if (!plan) continue;
        expect(plan.edges).toHaveLength(2);
        expect(plan.cost.stone).toBeGreaterThan(0);
        expect(plan.state.resources.stone).toBe(state.resources.stone - plan.cost.stone);
        expect(plan.state.walls).toHaveLength(state.walls.length);
        state = plan.state;
        const joined = joinedPlaces(state, open, T0);
        for (const w of state.walls.filter((q) => q.buildingId === 'gate')) expect(joined.has(`gate:${w.uid}`)).toBe(true);
      }
      expect(new Set(sides(state)).size).toBe(sides(state).length);
      expect(sides(state).length).toBeGreaterThanOrEqual(3);
      for (const c of gateSpots(state, open)) { const p = planGate(state, open, v.world, c, T0, uid); if (sides(state).includes(p.side)) expect(p.ok).toBe(false); }
      // بوابة المدينة تبقى التي أمام المجمع / The city's gate stays the one the compound faces
      expect(cityGate(state.walls.filter((w) => w.buildingId === 'gate').map((w) => w.edge), state.settlement)).toEqual(mainGates(v.state, defs)[0]);
    }
  }, 20000);

  it('نقص الموارد يرفض دون تغيير / short resources refuse, changing nothing', () => {
    const v = villages[0];
    const poor = { ...v.state, resources: {} };
    const plan = gateSpots(poor, open).map((c) => planGate(poor, open, v.world, c, T0, uid)).find((p) => p.side === 'east')!;
    expect(plan.ok).toBe(false);
    expect(plan.reason).toContain('الموارد');
    expect(plan.state).toBe(poor);
  });
});

describe('البوابة وحدة واحدة / a gate is one unit', () => {
  it('نقلها مجاني ولو قبل المستوى، ومكانها القديم يصير سورًا لا يعبره طريق، ولا ينقطع مبنى / moving is free even before the level; its old place becomes wall no road crosses, and no building is cut off', () => {
    let moves = 0;
    for (const v of villages) {
      const old = v.state.walls.filter((w) => w.buildingId === 'gate').map((w) => w.edge);
      const middle = edgesMiddle(old);
      const had = joinedPlaces(v.state, defs, T0);
      for (const c of gateSpots(v.state, defs)) {
        const plan = planGate(v.state, defs, v.world, c, T0, uid, old);
        if (!plan.ok) continue;
        moves++;
        expect(sides(plan.state)).toHaveLength(1);
        expect(plan.state.walls.map((w) => w.edge)).toEqual(v.state.walls.map((w) => w.edge));
        // ثمن الطريق وحده / The road's price alone
        expect(plan.cost.wood ?? 0).toBe(0);
        // إن تراكب الموضعان يبقى ما بينهما بوابة / Where the places overlap, the piece between stays a gate
        if (!plan.edges.some((e) => old.includes(e))) {
          expect(old.every((e) => wallAt(plan.state, e)?.buildingId === 'wooden_wall')).toBe(true);
          expect(plan.state.roads.some((r) => edgeCorners(r.edge).some(([x, z]) => `${x},${z}` === middle))).toBe(false);
        }
        const has = joinedPlaces(plan.state, defs, T0);
        for (const b of v.state.buildings) if (had.has(b.uid)) expect(has.has(b.uid)).toBe(true);
      }
    }
    expect(moves).toBeGreaterThan(villages.length);
  }, 20000);

  it('لا تُغلق وهي طريق المزارع الوحيد / it does not close while it is the farms\' only way', () => {
    const v = villages[0];
    const gate = v.state.walls.find((w) => w.buildingId === 'gate')!.edge;
    const wall = defs.buildings.find((b) => b.id === 'wooden_wall')!;
    expect(closeGate(v.state, defs, gate, wall, T0).check.ok).toBe(false);
    const calm = { ...v.state, buildings: [] };
    const closed = closeGate(calm, defs, gate, wall, T0);
    expect(closed.check.ok).toBe(true);
    expect(mainGates(closed.state, defs)).toEqual([]);
  });

  it('نصفها يعني كلها، وقصّها ممنوع / half means whole, and cutting it is refused', () => {
    const v = villages[0];
    const [a, b] = v.state.walls.filter((w) => w.buildingId === 'gate').map((w) => w.edge);
    expect(new Set(wholeGates(v.state, defs, [a]))).toEqual(new Set([a, b]));
    const cut = moveLine(v.state, defs, v.world, [a], { x: 0, z: -1 }, T0, uid);
    expect(cut.ok).toBe(false);
  });

  it('محورها الوحيد لا يُهدم / its only axis is not demolished', () => {
    const v = villages[0];
    expect(guardRoads(v.state, defs, v.state.roads.map((r) => r.edge), T0).needed.length).toBeGreaterThan(0);
  });

  it('بوابة السور القديم داخل الجديد لا تُحسب، والنقل إلى الحدود يبقيها رئيسية / an old wall\'s gate inside a new one does not count, and moving to the border keeps it main', () => {
    const v = villages[0];
    const { x, z } = v.state.settlement;
    const R = 14;
    const ring = Array.from({ length: R * 2 }, (_, i) => i - R).flatMap((i) => [`h:${x + i},${z - R}`, `h:${x + i},${z + R}`, `v:${x - R},${z + i}`, `v:${x + R},${z + i}`]);
    const grown = { ...v.state, walls: [...v.state.walls, ...ring.map((edge) => ({ uid: edge, buildingId: 'wooden_wall', edge, startedAt: 0, completesAt: 0 }))] };
    expect(mainGates(grown, defs)).toEqual([]);
    const outer = Math.max(...v.state.territory.filter((k) => !v.state.outskirts?.includes(k)).map((k) => Number(k.split(',')[0])));
    const wider = { ...v.state, territory: [...new Set([...v.state.territory, ...Array.from({ length: 9 }, (_, i) => `${outer + 1},${z - 4 + i}`)])] };
    const moved = moveWallToBorder(wider, defs, v.world, T0, uid);
    if (moved.ok) expect(sides(moved.state)).toEqual(['south']);
  });
});

describe('الإعداد في الشيت / the sheet setting', () => {
  it('يُضاف وحده، وتكراره لا يضيف شيئًا / is added alone, and re-running adds nothing', () => {
    const { gas, ss } = loadGas();
    gas.setupDatabase();
    const key = gas.WORLD_SETTINGS.find((s: { field: string }) => s.field === 'moreGatesLevel').key;
    const sheet = ss.getSheetByName(gas.TABLES.find((t: { id: string }) => t.id === 'world').name)!;
    sheet.values = sheet.values.filter((row) => !row.includes(key));
    const old = sheet.values.map((r) => [...r]);
    gas.addMainGates();
    expect(sheet.values.slice(0, old.length)).toEqual(old);
    expect(sheet.values).toHaveLength(old.length + 1);
    expect(definitionsFrom(gas).world.moreGatesLevel).toBe(5);
    gas.addMainGates();
    expect(sheet.values).toHaveLength(old.length + 1);
  });
});
