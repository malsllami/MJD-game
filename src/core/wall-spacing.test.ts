// مسؤولية الملف: اختبار المسافة بين السور والقرية — القرية الجديدة، ومنع الالتصاق لاحقًا، ونقل سور الحفظ الأقدم مرة واحدة دون فقد شيء
// File responsibility: tests the space between the wall and the village — a new village, no touching later on, and moving an older save's wall once without losing anything

import { describe, expect, it } from 'vitest';
import { seedDefinitions } from '../test/gas-harness';
import { checkPlacement, checkWallEdge, createInitialState, tileKey } from './economy';
import { suggestStartSites } from './start-sites';
import type { GameState, PlacedRoad } from './types';
import { borderEdges, isRampart, spaceOldWall, touchesBuilding, touchesWall, wallReach } from './wall-spacing';
import { generateWorld } from './world-gen';

const defs = seedDefinitions();
const T0 = 1_000_000;
const wall = defs.buildings.find((b) => b.model === 'wall')!;
const gate = defs.buildings.find((b) => b.model === 'gate')!;
const villages = [defs.world.seed, 11, 222].flatMap((seed) => {
  const settings = { ...defs.world, seed };
  const world = generateWorld(settings, defs.terrain, defs.deposits);
  return suggestStartSites(world, { ...defs, world: settings }).slice(0, 3).map((site) => ({ world, state: createInitialState({ ...defs, world: settings }, world, site, T0) }));
});
const { world, state: start } = villages[0];
/** القرية بلا أرض العمل خارج السور / The village without the working land outside the wall */
const core = (s: GameState) => s.territory.filter((k) => !s.outskirts?.includes(k));
const rich = (s: GameState): GameState => ({ ...s, resources: Object.fromEntries(defs.resources.map((r) => [r.id, 1e6])) });
const tileOf = (x: number, z: number) => world.tiles[z * world.settings.tilesX + x];

describe('القرية الجديدة / a new village', () => {
  it('لا مبنى يلاصق السور في أي خريطة، والطريق الدائري يحيط بها', () => {
    for (const { state } of villages) {
      expect(state.walls.filter((w) => isRampart(defs.buildings.find((b) => b.id === w.buildingId))).some((w) => touchesBuilding(state, w.edge))).toBe(false);
      const roads = new Set(state.roads.map((r) => r.edge));
      expect(borderEdges(new Set(core(state))).every((e) => roads.has(e))).toBe(true);
    }
  });

  it('المساكن أمام المجمع على جانبي الطريق الرئيسي', () => {
    for (const { state } of villages) {
      const homes = state.buildings.filter((b) => defs.buildings.find((d) => d.id === b.buildingId)!.housing);
      const front = homes.filter((b) => b.z < state.settlement.z - (state.settlement.radius ?? 0));
      expect(front.length).toBeGreaterThanOrEqual(homes.length - 1);
      expect(new Set(front.map((b) => b.x >= state.settlement.x)).size).toBe(2);
    }
  });
});

describe('منع الالتصاق / no touching', () => {
  const home = start.buildings[0];
  it('السور لا يُرسم ملاصقًا لمبنى، ويُرسم على بُعد مربع من الحدود', () => {
    const bare = { ...rich(start), walls: [], roads: [] };
    const beside = checkWallEdge(defs, world, bare, wall, `h:${home.x},${home.z}`, T0);
    expect(!beside.ok && beside.reason).toContain('للطريق');
    for (const edge of borderEdges(wallReach(core(start)))) expect(checkWallEdge(defs, world, bare, wall, edge, T0)).toEqual({ ok: true });
    const far = borderEdges(wallReach([...wallReach(start.territory)]))[0];
    expect(checkWallEdge(defs, world, bare, wall, far, T0).ok).toBe(false);
  });

  it('المبنى لا يُوضع ملاصقًا للسور', () => {
    const taken = new Set(start.buildings.map((b) => tileKey(b.x, b.z)));
    const def = defs.buildings.find((b) => b.id === 'tent')!;
    const key = start.territory.find((k) => { const [x, z] = k.split(',').map(Number); return !taken.has(k) && checkPlacement(defs, world, rich(start), def, tileOf(x, z), T0).ok; })!;
    const [x, z] = key.split(',').map(Number);
    const piece: PlacedRoad = { uid: 'w', buildingId: wall.id, edge: `h:${x},${z}`, startedAt: 0, completesAt: 0 };
    const beside = checkPlacement(defs, world, { ...rich(start), roads: start.roads.filter((r) => r.edge !== piece.edge), walls: [piece] }, def, tileOf(x, z), T0);
    expect(!beside.ok && beside.reason).toContain('السور');
  });
});

describe('الحفظ الأقدم / an older save', () => {
  // قرية بالقواعد السابقة: كل منشآتها داخل السور / A village by the earlier rules: every facility inside the wall
  const start = createInitialState({ ...defs, frontierResources: [] }, world, villages[0].state.settlement, T0);
  const border = new Set(start.territory);
  const south = Math.min(...start.territory.map((k) => Number(k.split(',')[1])));
  const gates = [`h:${start.settlement.x - 1},${south}`, `h:${start.settlement.x},${south}`];
  const old: GameState = {
    ...start, wallSpaced: undefined, roads: start.roads.filter((r) => !borderEdges(border).includes(r.edge)),
    walls: borderEdges(border).map((edge, i) => ({ uid: `old-${i}`, buildingId: gates.includes(edge) ? gate.id : wall.id, edge, startedAt: 0, completesAt: 0 })),
  };

  it('ينتقل سوره إلى نفس موضع سور القرية الجديدة، وتبقى البوابة، ويحل الطريق مكانه', () => {
    const next = spaceOldWall(old, defs);
    const layout = (s: GameState) => s.walls.filter((w) => isRampart(defs.buildings.find((b) => b.id === w.buildingId))).map((w) => `${w.edge}=${w.buildingId}`).sort();
    expect(layout(next)).toEqual(layout(start));
    expect(new Set(next.walls.map((w) => w.uid)).size).toBe(next.walls.length);
    expect(next.roads.map((r) => r.edge).sort()).toEqual(start.roads.map((r) => r.edge).sort());
    expect({ ...next, walls: 0, roads: 0, wallSpaced: 0 }).toEqual({ ...old, walls: 0, roads: 0, wallSpaced: 0 });
  });

  it('مرة واحدة فقط، ولا يمس سورًا داخليًا', () => {
    const once = spaceOldWall(old, defs);
    expect(spaceOldWall(once, defs)).toBe(once);
    const inner: PlacedRoad = { uid: 'inner', buildingId: wall.id, edge: `h:${start.settlement.x - 3},${start.settlement.z + 3}`, startedAt: 0, completesAt: 0 };
    expect(spaceOldWall({ ...old, walls: [...old.walls, inner] }, defs).walls).toContainEqual(inner);
    for (const w of once.walls) expect(touchesBuilding(once, w.edge)).toBe(false);
    for (const b of once.buildings) expect(touchesWall(once, defs, b.x, b.z)).toBe(false);
  });
});
