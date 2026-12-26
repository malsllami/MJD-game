// اختبارات وسط المدينة الجديد / Tests of the city's new middle
import { describe, expect, it } from 'vitest';
import { definitionsFrom, loadGas, seedDefinitions } from '../test/gas-harness';
import { reserveAt, suggestCentre, walledCity } from './city-centre';
import { checkPlacement, createInitialState, reservedForCentre, tileKey } from './economy';
import { suggestStartSites } from './start-sites';
import type { GameState, PlacedRoad, World } from './types';
import { borderEdges } from './wall-spacing';
import { generateWorld } from './world-gen';

const defs = seedDefinitions();
const T0 = 1_000_000;
const made = generateWorld(defs.world, defs.terrain, defs.deposits);
const world: World = { ...made, ponds: [], springs: [], deposits: [], tiles: made.tiles.map((t) => ({ ...t, terrainId: 'plain' })) };
const start = createInitialState(defs, made, suggestStartSites(made, defs)[0], T0);
const { x: sx, z: sz } = start.settlement;
const box = (x0: number, x1: number, z0: number, z1: number) => { const s = new Set<string>(); for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) s.add(tileKey(x, z)); return s; };
const wall = (edges: string[]) => edges.map((edge): PlacedRoad => ({ uid: edge, buildingId: 'wooden_wall', edge, startedAt: 0, completesAt: 0 }));
/** مدينة بسور مغلق حول مستطيل / A city with a closed wall around a rectangle */
const city = (x0: number, x1: number, z0: number, z1: number): GameState => {
  const tiles = box(sx + x0, sx + x1, sz + z0, sz + z1);
  return { ...start, buildings: [], roads: [], outskirts: [], territory: [...tiles], walls: wall(borderEdges(tiles)) };
};

describe('متى يُقترح / when it is suggested', () => {
  it('الوسط صحيح بعد التوسع في كل جهة / the middle is right after growing on each side', () => {
    for (const [box4, want] of [
      [[-5, 13, -5, 5], [4, 0]], [[-13, 5, -5, 5], [-4, 0]], [[-5, 5, -5, 13], [0, 4]], [[-5, 5, -13, 5], [0, -4]], [[-5, 13, -5, 13], [4, 4]],
    ] as [[number, number, number, number], [number, number]][]) {
      expect(suggestCentre(city(...box4), defs, world)?.site).toEqual({ x: sx + want[0], z: sz + want[1] });
    }
  });

  it('لا اقتراح لقرية جديدة ولا لفرق صغير / none for a new village or a small difference', () => {
    expect(suggestCentre(start, defs, made)).toBeNull();
    expect(suggestCentre(city(-5, 7, -5, 5), defs, world)).toBeNull();
  });

  it('لا اقتراح والسور مفتوح أو القديم باقٍ / none while the wall is open or the old one remains', () => {
    const grown = city(-5, 13, -5, 5);
    expect(suggestCentre({ ...grown, walls: grown.walls.slice(1) }, defs, world)).toBeNull();
    const old = Array.from({ length: 11 }, (_, i) => `v:${sx + 6},${sz - 5 + i}`);
    expect(walledCity({ ...grown, walls: [...grown.walls, ...wall(old)] }, defs)).toBeNull();
    // قطعة واحدة باقية تكفي لمنعه / A single leftover piece is enough to hold it back
    expect(suggestCentre({ ...grown, walls: [...grown.walls, ...wall(old.slice(3, 4))] }, defs, world)).toBeNull();
  });
});

describe('أين يقع وما يُحجز / where it goes and what is reserved', () => {
  it('يتجنب الماء والبئر والقناة، ويذكر المباني التي تشغله / avoids water, wells and canals, and names the buildings on it', () => {
    const grown = city(-5, 13, -5, 5);
    const middle = tileKey(sx + 4, sz);
    const wet = suggestCentre(grown, defs, { ...world, ponds: [middle] })!;
    expect(wet.reserve).not.toContain(middle);
    const place = (buildingId: string) => ({ ...grown, buildings: [{ uid: 'b', buildingId, x: sx + 4, z: sz, startedAt: 0, completesAt: 0, level: 1 }] });
    const well = defs.buildings.find((b) => b.model === 'well')!.id;
    expect(suggestCentre(place(well), defs, world)!.compound).not.toContain(middle);
    expect(suggestCentre(place('houses'), defs, world)!.occupied).toEqual(['b']);
    const canal = { ...grown, walls: [...grown.walls, { uid: 'c', buildingId: 'irrigation_canal', edge: `h:${sx + 4},${sz}`, startedAt: 0, completesAt: 0 }] };
    const dry = new Set(suggestCentre(canal, defs, world)!.compound);
    expect(dry.has(middle) && dry.has(tileKey(sx + 4, sz - 1))).toBe(false);
  });

  it('المحجوز يمنع البناء فيه وحده / the reservation bars building on it alone', () => {
    const grown = { ...city(-5, 13, -5, 5), resources: Object.fromEntries(defs.resources.map((q) => [q.id, 1e6])) };
    const site = suggestCentre(grown, defs, world)!.site;
    const held = { ...grown, centreSite: site };
    const reserve = new Set(reserveAt(site, held.settlement.radius ?? 0));
    for (const k of held.territory) { const [x, z] = k.split(',').map(Number); expect(reservedForCentre(held, x, z)).toBe(reserve.has(k)); }
    const tile = world.tiles[site.z * world.settings.tilesX + site.x + 2];
    const check = checkPlacement(defs, world, held, defs.buildings.find((b) => b.id === 'tent')!, tile, T0);
    expect(!check.ok && check.reason).toContain('محجوز');
  });
});

it('إعداد الشيت يُضاف وحده / the sheet setting is added alone', () => {
  const { gas, ss } = loadGas();
  gas.setupDatabase();
  const key = gas.WORLD_SETTINGS.find((s: { field: string }) => s.field === 'recentreDistance').key;
  const sheet = ss.getSheetByName(gas.TABLES.find((t: { id: string }) => t.id === 'world').name)!;
  sheet.values = sheet.values.filter((row) => !row.includes(key));
  const size = sheet.values.length;
  gas.addCityCentre();
  gas.addCityCentre();
  expect(sheet.values).toHaveLength(size + 1);
  expect(definitionsFrom(gas).world.recentreDistance).toBe(2);
});
