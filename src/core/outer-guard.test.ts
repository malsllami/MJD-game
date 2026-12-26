// اختبارات الحماية الخارجية: موضع البرج، ومداه، وراميه، ودوريته عبر البوابة / Outer protection tests: the tower's place, reach, archer, and its patrol through the gate
import { describe, expect, it } from 'vitest';
import { seedDefinitions } from '../test/gas-harness';
import { roadLinks } from './commute';
import { dayHours, pacePerHour } from './day-cycle';
import { weakPoints } from './defence-report';
import { createInitialState, tileKey } from './economy';
import { patrolsOf, postingOf, postsIn } from './garrison';
import { outerBuildings, reachTiles, unprotected, watchTowers } from './outer-guard';
import { buildSites, checkSite } from './placement-guide';
import { suggestStartSites } from './start-sites';
import type { GameState, PlacedBuilding } from './types';
import { generateWorld } from './world-gen';

const defs = seedDefinitions();
const world = generateWorld(defs.world, defs.terrain, defs.deposits);
const start = createInitialState(defs, world, suggestStartSites(world, defs)[0], 1_000_000);
const { x: cx, z: cz } = start.settlement;
const wall = defs.buildings.find((b) => b.model === 'wall')!.id;
const gate = defs.buildings.find((b) => b.model === 'gate')!.id;
const tower = defs.buildings.find((b) => b.id === 'watch_tower')!;
const road = defs.buildings.find((b) => b.model === 'road' || b.model === 'dirt-road' || /road/.test(b.model))!.id;
const gateEdges = [`h:${cx - 1},${cz - 5}`, `h:${cx},${cz - 5}`];
const box: string[] = [];
for (let i = -5; i < 5; i++) box.push(`h:${cx + i},${cz - 5}`, `h:${cx + i},${cz + 5}`, `v:${cx - 5},${cz + i}`, `v:${cx + 5},${cz + i}`);
const at = (buildingId: string, x: number, z: number): PlacedBuilding => ({ uid: `${buildingId}${x},${z}`, buildingId, x, z, startedAt: 0, completesAt: 0, level: 1 });
// طريق مستقيم من المركز عبر البوابة إلى ما وراءها بستة مربعات / A straight road from the centre through the gate and six tiles beyond
const axis = Array.from({ length: 11 }, (_, i) => `v:${cx},${cz - 1 - i}`);
const outTower = at('watch_tower', cx, cz - 9);
const farm = at('farm', cx + 2, cz - 9);
const far = at('farm', cx + 9, cz - 9);
const city = (buildings: PlacedBuilding[], army: Record<string, number> = {}): GameState => ({
  ...start, governmentLevel: 5, stage: 'town', buildings, army, territory: [...new Set([...start.territory, ...Array.from({ length: 30 * 30 }, (_, i) => tileKey(cx - 15 + (i % 30), cz - 15 + Math.floor(i / 30)))])],
  walls: box.map((edge, i) => ({ uid: `w${i}`, buildingId: gateEdges.includes(edge) ? gate : wall, edge, startedAt: 0, completesAt: 0 })),
  roads: axis.map((edge, i) => ({ uid: `r${i}`, buildingId: road, edge, startedAt: 0, completesAt: 0 })),
});

describe('برج المراقبة / the watch tower', () => {
  it('مواقعه خارج السور فقط / its sites are only outside the wall', () => {
    const s = city([]);
    const { open } = buildSites(defs, world, s, tower, 1);
    expect(open.length).toBeGreaterThan(0);
    expect(open.every((k) => { const [x, z] = k.split(',').map(Number); return x < cx - 5 || x >= cx + 5 || z < cz - 5 || z >= cz + 5; })).toBe(true);
    const inside = checkSite(defs, world, s, tower, { x: cx + 3, z: cz + 3 }, 1);
    expect(inside.ok ? '' : inside.reason).toContain('خارج السور');
  });
  it('المدى دائرة، وما خارجه يبقى بلا حماية / the reach is a circle, and what is beyond it stays unprotected', () => {
    const tiles = reachTiles(defs, outTower);
    expect(tiles).toContain(tileKey(cx + defs.world.watchTowerReach, cz - 9));
    expect(tiles).not.toContain(tileKey(cx + defs.world.watchTowerReach, cz - 9 + defs.world.watchTowerReach));
    const s = city([outTower, farm, far, at('houses', cx + 2, cz)]);
    expect(watchTowers(s, defs, 1)).toHaveLength(1);
    expect(outerBuildings(s, defs)).toEqual([farm, far]);
    expect(unprotected(s, defs, 1)).toEqual([far]);
    expect(unprotected(city([farm]), defs, 1)).toEqual([farm]);
  });
  it('بلا طريق لا يعمل / without a road it does not work', () => {
    expect(watchTowers({ ...city([outTower]), roads: [] }, defs, 1)).toEqual([]);
  });
  it('رماته بعد البوابة والزوايا، والتقرير يذكر النقص / its archer comes after gate and corners, and the report names the lack', () => {
    const lacks = (archer: number) => {
      const s = city([outTower, farm], { guard: 2, archer });
      const posts = postsIn(s, defs, 1);
      return weakPoints(s, defs, postingOf(s, defs, posts.gates, posts.corners, 0, posts.outposts.length), 1);
    };
    const all = 2 + postsIn(city([]), defs, 1).corners + 1;
    expect(lacks(all)).toEqual([]);
    expect(lacks(all - 1)).toHaveLength(1);
    expect(lacks(all - 1)[0].place).toContain('برج المراقبة');
  });
  it('دوريته تعبر البوابة ذهابًا وإيابًا وتدور حول مربعه / its patrol crosses the gate both ways and walks around its tile', () => {
    const s = city([at('barracks', cx, cz - 3), outTower], { infantry: 4 });
    const links = roadLinks(axis);
    const opening = { x: cx, z: cz - 5, horizontal: true, main: true };
    const patrols = patrolsOf(s, defs, { streets: links, links, gates: [opening], blocked: new Set(), wicket: 0.16, seed: 7 }, dayHours(defs.world), pacePerHour(0.32, 24), 1);
    const watch = patrols[1];
    expect(watch.crossings).toHaveLength(2);
    for (const [dx, dz] of [[0, 0], [1, 0], [1, 1], [0, 1]]) expect(watch.way.some((p) => p.x === outTower.x + dx && p.z === outTower.z + dz)).toBe(true);
    watch.way.slice(1).forEach((p, i) => expect(Math.hypot(p.x - watch.way[i].x, p.z - watch.way[i].z)).toBeLessThan(1.1));
    expect(watch.way[0]).toEqual(watch.way[watch.way.length - 1]);
  });
});
