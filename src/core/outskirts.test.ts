// مسؤولية الملف: اختبار أرض العمل — المزارع والمناجم خارج السور من البداية ويصلها طريق من البوابة، وتُمنع داخله، وتُفتح للحفظ الأقدم مرة واحدة دون فقد شيء، والماء يمر على البيوت
// File responsibility: tests the working land — farms and mines outside the wall from the start and reached through the gate, barred inside, opened once for older saves without losing anything, and water passing the homes

import { describe, expect, it } from 'vitest';
import { seedDefinitions } from '../test/gas-harness';
import { buildingStatus, checkPlacement, createInitialState, depositAt, edgeCorners, edgeTiles, isFertile, knownDeposits, tileKey } from './economy';
import { canalNetwork } from './irrigation';
import { enclosedTiles, isOutwork, openOutskirts } from './outskirts';
import { suggestStartSites } from './start-sites';
import type { GameState } from './types';
import { generateWorld } from './world-gen';

const defs = seedDefinitions();
const T0 = 1_000_000;
const model = (id: string) => defs.buildings.find((b) => b.id === id)!;
const villages = [defs.world.seed, 11, 222, 3333].flatMap((seed) => {
  const settings = { ...defs.world, seed };
  const world = generateWorld(settings, defs.terrain, defs.deposits);
  return suggestStartSites(world, { ...defs, world: settings }).map((site) => ({ world, state: createInitialState({ ...defs, world: settings }, world, site, T0) }));
});
const { world, state: start } = villages[0];
const rich = (s: GameState): GameState => ({ ...s, resources: Object.fromEntries(defs.resources.map((r) => [r.id, 1e6])) });
const tileOf = (k: string) => {
  const [x, z] = k.split(',').map(Number);
  return world.tiles[z * world.settings.tilesX + x];
};

describe('القرية الجديدة / a new village', () => {
  it('المزرعة وكل منشأة على مكمن خارج السور على أرضها وتعمل، وما سواها داخله، في كل المواقع', () => {
    for (const { world: w, state } of villages) {
      const inside = enclosedTiles(state, defs);
      expect(inside.size).toBeGreaterThan(80);
      const outworks = state.buildings.filter((b) => isOutwork(model(b.buildingId)));
      expect(outworks.map((b) => b.buildingId).sort()).toEqual(['blacksmith', 'farm', 'lumber_camp', 'sawmill', 'stone_prospector']);
      const fieldWell = state.foundDeposits!.find((d) => d.resourceId === 'food')!;
      for (const b of state.buildings) {
        const outside = outworks.includes(b) || (fieldWell.x === b.x && fieldWell.z === b.z);
        expect(inside.has(tileKey(b.x, b.z)), b.buildingId).toBe(!outside);
        expect(buildingStatus(b, state, defs, T0).kind, b.buildingId).toBe('operating');
      }
      const farm = outworks.find((b) => b.buildingId === 'farm')!;
      expect(isFertile(state, farm.x, farm.z)).toBe(true);
      // لا يبقى مكمن بداية داخل السور / No starter deposit remains inside the wall
      expect(knownDeposits(w, state).some((d) => d.tiles.some((k) => inside.has(k)))).toBe(false);
    }
  });

  it('قناة ماء من بئر القرية تمر على أغلب البيوت، ولا تخرج من السور', () => {
    for (const { state } of villages) {
      const inside = enclosedTiles(state, defs);
      const canals = state.walls.filter((w) => model(w.buildingId).model === 'canal').map((w) => w.edge);
      const { edges, corners } = canalNetwork(state, defs, T0);
      expect(canals.length).toBeGreaterThan(0);
      expect(canals.every((e) => edges.has(e) && edgeTiles(e).every(([x, z]) => inside.has(tileKey(x, z))))).toBe(true);
      const homes = state.buildings.filter((b) => model(b.buildingId).housing);
      const served = homes.filter((h) => [[0, 0], [1, 0], [0, 1], [1, 1]].some(([dx, dz]) => corners.has(tileKey(h.x + dx, h.z + dz))));
      expect(served.length / homes.length).toBeGreaterThan(0.5);
      expect(new Set([...state.roads, ...state.walls].map((e) => e.edge)).size).toBe(state.roads.length + state.walls.length);
    }
  });

  it('لا طريق يخترق جسم السور', () => {
    for (const { state } of villages) {
      const inside = enclosedTiles(state, defs);
      const body = new Set(state.walls.filter((w) => model(w.buildingId).model === 'wall').flatMap((w) => edgeCorners(w.edge).map(([x, z]) => tileKey(x, z))));
      expect(inside.size).toBeGreaterThan(0);
      for (const r of state.roads) expect(edgeCorners(r.edge).some(([x, z]) => body.has(tileKey(x, z))), r.edge).toBe(false);
    }
  });
});

describe('منع المزارع داخل السور / farms barred inside the wall', () => {
  const farm = model('farm');
  const quarry = model('stone_prospector');
  const garden = model('village_garden');
  const inner = start.territory.find((k) => enclosedTiles(start, defs).has(k) && tileOf(k).terrainId === 'plain' && [farm, garden].every((b) => {
    const check = checkPlacement(defs, world, rich(start), { ...b, model: 'garden' }, tileOf(k), T0);
    return check.ok || check.reason.includes('طريق');
  }))!;
  it('تُرفض داخله ولو جاورها طريق، وتُقبل على الأرض الخصبة خارجه', () => {
    const refused = checkPlacement(defs, world, rich(start), farm, tileOf(inner), T0);
    expect(!refused.ok && refused.reason).toContain('خارج السور');
    const mined = checkPlacement(defs, world, rich(start), quarry, tileOf(inner), T0);
    expect(!mined.ok && mined.reason).toContain('خارج السور');
    for (const def of [farm, quarry]) expect(start.outskirts!.filter((k) => checkPlacement(defs, world, { ...rich(start), roads: start.roads }, def, tileOf(k), T0).ok).length, def.id).toBeGreaterThan(0);
  });
  it('السور المفتوح لا داخل له', () => expect(enclosedTiles({ ...start, walls: start.walls.slice(1) }, defs).size).toBe(0));
});

describe('الحفظ الأقدم / an older save', () => {
  it('تُفتح له الأرض مرة واحدة، ويبقى كل ما بناه مكانه عاملًا', () => {
    for (const { world: w, state } of villages) {
      // قرية بالقواعد السابقة: كل منشآتها داخل السور / A village by the earlier rules: every facility inside the wall
      const old = createInitialState({ ...defs, frontierResources: [] }, w, state.settlement, T0);
      expect(old.outskirts).toBeUndefined();
      let n = 0;
      const next = openOutskirts(old, defs, w, T0, () => `x${n++}`);
      expect(next.outskirts!.length).toBeGreaterThan(0);
      for (const b of old.buildings) {
        expect(next.buildings).toContain(b);
        expect(buildingStatus(b, next, defs, T0), b.buildingId).toEqual(buildingStatus(b, old, defs, T0));
        const need = model(b.buildingId).requiresDeposit;
        if (need) expect(depositAt(w, next, b.x, b.z, need), b.buildingId).toBeTruthy();
      }
      for (const r of [...old.roads, ...old.walls]) expect([...next.roads, ...next.walls]).toContain(r);
      expect(next.resources).toEqual(old.resources);
      expect(openOutskirts(next, defs, w, T0, () => 'y')).toBe(next);
    }
  });
});
