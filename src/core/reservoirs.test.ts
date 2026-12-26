// اختبارات المسطحات المائية: لا ماء بلا قناة، والماء بقدر المساحة، والتوسع يضم البركة / Water body tests: no water without a canal, water by size, and expansion takes a pond in
import { describe, expect, it } from 'vitest';
import { classicDefinitions } from '../test/gas-harness';
import { advance, createInitialState, edgeBetween, rateBreakdown, tileKey } from './economy';
import { canalNetwork } from './irrigation';
import { linkToCity, reservoirs, reservoirWater, waterResource } from './reservoirs';
import { suggestStartSites } from './start-sites';
import type { GameState } from './types';
import { generateWorld } from './world-gen';

const defs = classicDefinitions();
const base = generateWorld(defs.world, defs.terrain, defs.deposits);
const T0 = 1_000_000;
const site = suggestStartSites(base, defs)[0];
const [x, z] = [site.x + 3, site.z];
const pond = [tileKey(x, z), tileKey(x + 1, z), tileKey(x, z + 1)];
const world = { ...base, ponds: [...pond, tileKey(x + 90, z)] };
const canal = defs.buildings.find((b) => b.model === 'canal')!;
const water = waterResource(defs)!;
const well = tileKey(site.x - 3, site.z);
const plain: GameState = { ...createInitialState(defs, world, site, T0), springs: [well] };
const start = advance(plain, defs, world, T0 + 1000);
/** قناة من ركن البركة إلى ركن البئر / A canal from the pond's corner to the well's */
const line = Array.from({ length: x - (site.x - 2) }, (_, i) => edgeBetween({ x: x - i, z }, { x: x - i - 1, z }));
const dig = (edges: string[]): GameState => ({ ...start, walls: [...start.walls, ...edges.map((edge, i) => ({ uid: `c${i}`, buildingId: canal.id, edge, startedAt: T0, completesAt: T0 }))] });

describe('المسطحات المائية / water bodies', () => {
  it('البركة داخل الحدود تُضم وحدها، وبلا قناة لا تعطي ماء / only the pond inside the border is taken in, and gives nothing without a canal', () => {
    expect([...start.ponds!].sort()).toEqual([...pond].sort());
    expect(reservoirs(start, defs, T0 + 1000)).toMatchObject([{ joined: false, perMinute: 3 * defs.world.pondWaterPerTile }]);
    expect(reservoirWater(start, defs, T0 + 1000)).toBe(0);
  });

  it('القناة إلى البئر توصلها فيزيد الماء بقدر مساحتها، وانقطاعها يوقفه / a canal to the well joins it, adding water by its size, and a break stops it', () => {
    const joined = dig(line);
    const now = T0 + 1000;
    expect(reservoirWater(joined, defs, now)).toBe(3 * defs.world.pondWaterPerTile);
    expect(rateBreakdown(joined, defs, now).production[water]).toBe(3 * defs.world.pondWaterPerTile);
    expect(reservoirWater(dig(line.filter((_, i) => i !== 2)), defs, now)).toBe(0);
    const empty = { ...joined, resources: { ...joined.resources, [water]: 0 } };
    expect(advance(empty, defs, world, now + 60_000).resources[water]).toBeCloseTo(3 * defs.world.pondWaterPerTile, 5);
  });

  it('أمر الوصل يجد قناة تصل البركة بالبئر فتعطي ماءها / the join command finds a canal from the pond to the well, and it gives its water', () => {
    const now = T0 + 1000;
    const path = linkToCity(start, defs, world, reservoirs(start, defs, now)[0], now)!;
    expect(path.length).toBeGreaterThan(0);
    expect(reservoirs(dig(path), defs, now)[0].joined).toBe(true);
  });

  it('القناة تبدأ من البركة فتجري فيها المياه / a canal may start at the pond, and water runs in it', () => {
    expect(canalNetwork(dig(line.slice(0, 2)), defs, T0 + 1000).edges.size).toBe(2);
  });
});
