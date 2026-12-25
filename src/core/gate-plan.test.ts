// مسؤولية الملف: اختبار ما حول البوابة — مواضع أكشاك ثابتة خالية من الطرق والمباني والقنوات، تختفي وتعود، وباعة من السكان بلا عمل
// File responsibility: tests the gate's surroundings — fixed stall places clear of roads, buildings and canals, hiding and returning, and vendors from residents without work

import { describe, expect, it } from 'vitest';
import { seedDefinitions } from '../test/gas-harness';
import { clearingTrips, crossingOf, roadLinks } from './commute';
import { dayHours, gateAt, gateInAt, isOutside, pacePerHour, planDay } from './day-cycle';
import { connectedRoads, createInitialState, tileKey } from './economy';
import { cityGate, gatePoint, isClear, linesOf, marketTrips, stallSites, WAITING, type Obstacles, type Opening } from './gate-plan';
import { enclosedTiles } from './outskirts';
import { placementAdvice, zoneTest } from './placement-guide';
import { suggestStartSites } from './start-sites';
import type { GameState } from './types';
import { generateWorld } from './world-gen';

const defs = seedDefinitions();
const world = generateWorld(defs.world, defs.terrain, defs.deposits);
const NOW = 1_000_000;
const villages = suggestStartSites(world, defs).slice(0, 4).map((site) => createInitialState(defs, world, site, NOW));
const model = (id: string) => defs.buildings.find((b) => b.id === id)?.model;
const gatesOf = (s: GameState) => s.walls.filter((w) => model(w.buildingId) === 'gate').map((w) => w.edge);
const obstaclesOf = (s: GameState): Obstacles => ({
  tiles: new Set([...s.buildings.map((b) => tileKey(b.x, b.z)), ...world.ponds, ...world.springs]),
  lines: linesOf([...s.roads.map((r) => r.edge), ...s.walls.map((w) => w.edge)]),
});

describe('أكشاك سوق البوابة', () => {
  it('ثابتة لا تتغير بين حساب وآخر، ولا تتأثر بما يبنيه اللاعب', () => {
    const [s] = villages;
    const sites = stallSites(world.settings.seed, cityGate(gatesOf(s), s.settlement)!, s.settlement);
    const grown = { ...s, buildings: [...s.buildings, { ...s.buildings[0], uid: 'x', x: s.buildings[0].x + 1 }] };
    expect(stallSites(world.settings.seed, cityGate(gatesOf(grown).reverse(), grown.settlement)!, grown.settlement)).toEqual(sites);
  });

  it('في كل قرية جديدة: أكشاك كافية على الجانبين، خارج السور، وممر البوابة خالٍ', () => {
    for (const s of villages) {
      const gate = cityGate(gatesOf(s), s.settlement)!;
      const inside = enclosedTiles(s, defs);
      const sites = stallSites(world.settings.seed, gate, s.settlement);
      const clear = sites.filter((p) => isClear(p, obstaclesOf(s)));
      expect(clear.length).toBeGreaterThanOrEqual(4);
      expect(new Set(clear.map((p) => p.x > gate.x)).size).toBe(2);
      for (const p of sites) {
        expect(inside.has(tileKey(Math.floor(p.x), Math.floor(p.z)))).toBe(false);
        expect(Math.abs(p.x - gate.x)).toBeGreaterThan(0.5);
      }
      sites.forEach((p, i) => sites.slice(i + 1).forEach((q) => expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(0.5)));
    }
  });

  it('البناء فوق كشك يخفيه وحده، وإزالته تعيده في موضعه', () => {
    const [s] = villages;
    const gate = cityGate(gatesOf(s), s.settlement)!;
    const sites = stallSites(world.settings.seed, gate, s.settlement);
    const shown = (state: GameState) => sites.filter((p) => isClear(p, obstaclesOf(state)));
    const [hit] = shown(s);
    const over = { ...s, buildings: [...s.buildings, { ...s.buildings[0], uid: 'x', x: Math.floor(hit.x), z: Math.floor(hit.z) }] };
    expect(shown(over)).not.toContain(hit);
    expect(shown(s)).toContain(hit);
    expect(isClear(hit, { tiles: new Set(), lines: [[{ x: hit.x - 1, z: hit.z + 0.2 }, { x: hit.x + 1, z: hit.z + 0.2 }]] })).toBe(false);
  });

  it('الخارج هو الجهة البعيدة عن القرية لكل اتجاه', () => {
    const centre = { x: 10, z: 10 };
    const gates: [Opening, [number, number]][] = [
      [{ x: 10, z: 5, horizontal: true, main: true }, [10, 4]], [{ x: 10, z: 15, horizontal: true, main: true }, [10, 16]],
      [{ x: 5, z: 10, horizontal: false, main: true }, [4, 10]], [{ x: 15, z: 10, horizontal: false, main: true }, [16, 10]],
    ];
    for (const [gate, [x, z]] of gates) expect(gatePoint(gate, centre, 0, 1)).toEqual({ x, z });
    expect(cityGate([], centre)).toBeNull();
    expect(WAITING[1]).toBeGreaterThan(1);
  });
});

describe('باعة السوق الخارجي', () => {
  const [s] = villages;
  const gate = cityGate(gatesOf(s), s.settlement)!;
  const links = roadLinks(connectedRoads(s, NOW));
  const stalls = stallSites(world.settings.seed, gate, s.settlement).slice(0, 4);
  const hours = dayHours(defs.world);

  it('لا يزيدون على السكان بلا عمل، ولا رحلة بلا طريق', () => {
    expect(marketTrips(s, links, gate, stalls, 2)).toHaveLength(2);
    expect(marketTrips(s, links, gate, stalls, -3)).toEqual([]);
    expect(marketTrips(s, links, gate, stalls, 50).filter((t) => t.trade === 'vendor')).toHaveLength(4);
    expect(marketTrips(s, new Map(), gate, stalls, 50)).toEqual([]);
  });

  it('يخرجون بعد فتح البوابة ويدخلون قبل إغلاقها', () => {
    const plans = marketTrips(s, links, gate, stalls, 50).map((t) => planDay(t, hours, pacePerHour(0.32, defs.world.dayLengthMinutes))!);
    const lastIn = Math.max(...plans.map(gateInAt));
    expect(lastIn).toBeLessThan(hours.gateClose);
    for (let h = 0; h < 24; h += 0.01) if (gateAt(h, hours, lastIn).open < 1) expect(plans.filter((p) => isOutside(p, h)), `at ${h}`).toEqual([]);
  });
});

describe('قاطعو الغابة', () => {
  it('يصلون من طريق خارج السور، ولا يظهرون إن حال السور بينهم وبين القطعة', () => {
    const [s] = villages;
    const inside = enclosedTiles(s, defs);
    const gate = cityGate(gatesOf(s), s.settlement)!;
    const cut = (x: number, z: number): GameState => ({ ...s, clearings: [{ uid: 'c', tiles: [tileKey(x, z)], startedAt: NOW, completesAt: NOW + 1e6 }] as GameState['clearings'] });
    const front = clearingTrips(cut(gate.x, gate.z - 6), defs, NOW);
    expect(front).toHaveLength(3);
    for (const t of front) {
      expect(crossingOf(t.out, inside)).toBeGreaterThanOrEqual(0);
      expect(t.toGate).toBeGreaterThan(0);
      expect(t.toStore + t.backToGate).toBeCloseTo(t.out.length - 1 + t.approach);
    }
    expect(clearingTrips(cut(s.settlement.x, 2 * s.settlement.z - gate.z + 3), defs, NOW)).toEqual([]);
  });
});

it('السوق المركزي يُقترح جوار الساحة، كاقتراح فقط', () => {
  const [s] = villages;
  const market = defs.buildings.find((b) => b.id === defs.world.marketBuilding)!;
  const test = zoneTest(defs, s, market, NOW)!;
  const { x, z, radius = 0 } = s.settlement;
  expect(test(x + radius + 1, z)).toBe(true);
  expect(test(x + radius + 4, z)).toBe(false);
  expect(placementAdvice(defs, s, market, { x: x + radius + 4, z }, NOW)).toContain('جوار ساحة');
});
