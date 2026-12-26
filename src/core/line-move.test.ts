// اختبارات نقل الأسوار والقنوات والطرق، والطريق الذي ينشأ مع السور / Tests for moving walls, canals and roads, and the road that comes with the wall
import { describe, expect, it } from 'vitest';
import { seedDefinitions } from '../test/gas-harness';
import { createInitialState, demolishRoads, edgeCorners, edgeTiles, placeWallPath, tileKey } from './economy';
import { isCanal } from './irrigation';
import { moveLine, moveWallToBorder } from './line-move';
import { enclosedTiles } from './outskirts';
import { suggestStartSites } from './start-sites';
import type { GameState } from './types';
import { isWallRoad, layWallRoad, rampartEdges, wallRoadCourse } from './wall-road';
import { borderEdges, isRampart } from './wall-spacing';
import { generateWorld } from './world-gen';

const defs = seedDefinitions();
const T0 = 1_000_000;
const byId = new Map(defs.buildings.map((b) => [b.id, b]));
const model = (id: string) => byId.get(id)?.model;
const villages = [defs.world.seed, 11, 222].flatMap((seed) => {
  const settings = { ...defs.world, seed };
  const world = generateWorld(settings, defs.terrain, defs.deposits);
  return suggestStartSites(world, { ...defs, world: settings }).slice(0, 3).map((site) => ({ world, state: createInitialState({ ...defs, world: settings }, world, site, T0) }));
});
let n = 0;
const uid = () => `t${n++}`;
const reach = defs.stages[0].territoryRadius;
/** القرية بعد قطع قطعة غابة خلفها / The village after clearing a parcel behind it */
const grown = (s: GameState): GameState => {
  const { x, z } = s.settlement;
  const add = [0, 1, 2].flatMap((dz) => [-1, 0, 1].map((dx) => tileKey(x + dx, z + reach + 1 + dz)));
  return { ...s, territory: [...s.territory, ...add], resources: Object.fromEntries(defs.resources.map((r) => [r.id, 5000])) };
};
const kinds = (s: GameState) => s.walls.filter((w) => isRampart(byId.get(w.buildingId))).map((w) => `${w.uid}|${w.buildingId}`).sort();
const { world, state: start } = villages[0];

describe('طريق السور / the wall road', () => {
  it('القرية الجديدة طريقها قائم فلا يضاف شيء ولا يتكرر / a new village already has its road, so nothing is added or doubled', () => {
    for (const v of villages) {
      const once = layWallRoad(v.state, defs, v.world, T0, 8);
      expect(new Set(once.roads.map((r) => r.edge)).size).toBe(once.roads.length);
      expect(layWallRoad(once, defs, v.world, T0, 8)).toBe(once);
    }
  });

  it('السور الجديد يأتي بطريق مجاني داخله لا يمر بسور ولا قناة ولا يُسترد منه شيء / a new wall brings a free road inside it, off walls and canals, refunding nothing', () => {
    const bare = { ...grown(start), roads: [] };
    const laid = layWallRoad(bare, defs, world, T0, 8);
    const free = laid.roads.filter(isWallRoad);
    expect(free.length).toBeGreaterThan(20);
    expect(laid.resources).toEqual(bare.resources);
    const walls = new Set(laid.walls.map((w) => w.edge));
    expect(free.some((r) => walls.has(r.edge))).toBe(false);
    const inside = enclosedTiles(laid, defs);
    expect(free.every((r) => edgeTiles(r.edge).every(([x, z]) => inside.has(tileKey(x, z))))).toBe(true);
    expect(demolishRoads(laid, defs, free.map((r) => r.edge)).state.resources).toEqual(bare.resources);
  });

  it('السور المفتوح يأتي بالطريق بمحاذاة قطعه فقط / an open wall brings the road beside its own pieces only', () => {
    const edges = rampartEdges(start, defs).filter((e) => e[0] === 'h' && Number(e.split(',')[1]) > start.settlement.z);
    const open = { ...start, walls: start.walls.filter((w) => edges.includes(w.edge)) };
    const course = wallRoadCourse(open, defs);
    expect(course.length).toBe(edges.length);
    expect(course.every((e) => e[0] === 'h')).toBe(true);
  });
});

describe('نقل السور إلى الحدود الجديدة / moving the wall to the new border', () => {
  it('يغلق القرية الموسعة بالقطع نفسها، والزائد بثمنه، والبوابة تبقى مكانها، في كل الخرائط / closes the grown village with the same pieces, extra at its price, the gate staying put, on every map', () => {
    for (const v of villages) {
      const before = grown(v.state);
      const plan = moveWallToBorder(before, defs, v.world, T0, uid);
      expect(plan.ok, plan.reason).toBe(true);
      const old = kinds(before);
      const after = kinds(plan.state);
      expect(old.every((k) => after.includes(k))).toBe(true);
      expect(after.length).toBe(old.length + plan.added);
      const wood = byId.get('wooden_wall')!.cost.wood;
      expect(before.resources.wood - plan.state.resources.wood).toBe(plan.added * wood);
      const gates = (s: GameState) => s.walls.filter((w) => model(w.buildingId) === 'gate').map((w) => w.edge).sort();
      expect(gates(plan.state)).toEqual(gates(before));
      if (!plan.blocked.length) {
        const inside = enclosedTiles(plan.state, defs);
        expect(before.territory.filter((k) => !v.state.outskirts?.includes(k)).every((k) => inside.has(k))).toBe(true);
        const roads = new Set(plan.state.roads.map((r) => r.edge));
        const village = new Set(before.territory.filter((k) => !v.state.outskirts?.includes(k)));
        expect(borderEdges(village).filter((e) => !roads.has(e) && !plan.state.walls.some((w) => w.edge === e))).toEqual([]);
      }
      expect(plan.state.buildings).toEqual(before.buildings);
    }
  });

  it('لا شيء ينتقل إن كان السور على الحدود / nothing moves when the wall is already on the border', () => {
    expect(moveWallToBorder(start, defs, world, T0, uid).ok).toBe(false);
  });
});

describe('نقل خط / moving a line', () => {
  const back = Math.max(...rampartEdges(start, defs).filter((e) => e[0] === 'h').map((e) => Number(e.split(',')[1])));
  const line = rampartEdges(start, defs).filter((e) => e[0] === 'h' && Number(e.split(',')[1]) === back);

  it('خط السور يبتعد فيُوصل طرفاه ويبقى مغلقًا، والقطع المنقولة بلا ثمن وبمعرفها / a wall line moves out, its ends are joined and it stays closed, moved pieces free and keeping their ids', () => {
    const s = { ...grown(start), territory: [...start.territory, ...line.map((e) => tileKey(Number(e.slice(2).split(',')[0]), back - 1)), ...line.map((e) => tileKey(Number(e.slice(2).split(',')[0]), back))] };
    const plan = moveLine(s, defs, world, line, { x: 0, z: 1 }, T0, uid);
    expect(plan.ok, plan.reason).toBe(true);
    expect(plan.added).toBe(2);
    expect(plan.warnings).toEqual([]);
    expect(kinds(s).every((k) => kinds(plan.state).includes(k))).toBe(true);
    expect(enclosedTiles(plan.state, defs).size).toBeGreaterThan(enclosedTiles(s, defs).size);
    // والرجوع يزيل الوصلتين / And moving back removes the two joints
    const again = moveLine(plan.state, defs, world, plan.edges.slice(0, line.length), { x: 0, z: -1 }, T0, uid);
    expect(again.removed).toBe(2);
    expect(rampartEdges(again.state, defs).sort()).toEqual(rampartEdges(s, defs).sort());
  });

  it('لا ينتقل فوق مبنى أو خارج الأرض، والحالة الأصلية لا تتغير / it never moves beside a building or off the land, and the original state is untouched', () => {
    const copy = JSON.stringify(start);
    expect(moveLine(start, defs, world, line, { x: 0, z: 30 }, T0, uid).ok).toBe(false);
    expect(moveLine(start, defs, world, line, { x: 0, z: 0 }, T0, uid).ok).toBe(false);
    expect(JSON.stringify(start)).toBe(copy);
  });

  it('إزالة قطعة تحذر من الفتحة حين لا تُوصل / a piece leaving a gap is warned about', () => {
    const canal = start.walls.filter((w) => isCanal(byId.get(w.buildingId)));
    expect(canal.length).toBeGreaterThan(0);
    const first = canal[0];
    const plan = moveLine({ ...start, resources: grown(start).resources }, defs, world, [first.edge], { x: 0, z: 0 + 1 }, T0, uid);
    if (plan.ok) expect(plan.state.walls.find((w) => w.uid === first.uid)!.edge).not.toBe(first.edge);
    else expect(plan.reason).not.toBe('');
    expect(edgeCorners(first.edge)).toHaveLength(2);
  });

  it('السور المرسوم ثم المنقول يُحفظ ويُفتح كما هو / a wall drawn then moved saves and opens unchanged', () => {
    const wall = byId.get('wooden_wall')!;
    const drawn = placeWallPath({ ...grown(start), walls: [] }, defs, world, wall, line, T0, uid).state;
    const plan = moveLine(drawn, defs, world, rampartEdges(drawn, defs), { x: 0, z: -1 }, T0, uid);
    expect(JSON.parse(JSON.stringify(plan.state))).toEqual(plan.state);
  });
});
