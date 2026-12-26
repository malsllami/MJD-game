// مسؤولية الملف: اختبار الرعي — مرعى خالٍ خارج السور، وراعٍ واحد لكل حظيرة، يخرج بعد فتح البوابة ويدخل قبل إغلاقها
// File responsibility: tests grazing — a clear pasture outside the wall, one shepherd per barn, going out after the gate opens and entering before it closes

import { describe, expect, it } from 'vitest';
import { seedDefinitions } from '../test/gas-harness';
import { roadLinks } from './commute';
import { dayHours, gateInAt, isOutside, pacePerHour, planDay, whereIs } from './day-cycle';
import { connectedRoads, createInitialState, edgeTiles, staffingAt, tileKey } from './economy';
import { cityGate } from './gate-plan';
import { enclosedTiles } from './outskirts';
import { flockTrips, pasturesFor, pastureTiles } from './pasture';
import { suggestStartSites } from './start-sites';
import type { GameState } from './types';
import { generateWorld } from './world-gen';

const defs = seedDefinitions();
const world = generateWorld(defs.world, defs.terrain, defs.deposits);
const NOW = 1_000_000;
const barn = defs.buildings.find((b) => b.profession === 'herder' && b.workers > 0)!;
const herders = defs.buildings.find((b) => b.profession === 'herder' && b.housing)!;
const open = { tiles: new Set<string>(), lines: [] };

/** قرية فيها بيت رعاة وحظيرة على الطريق، داخل السور أو خارجه / A village with a herders' home and a barn on the road, inside the wall or outside */
function village(outside: boolean): GameState {
  const s = createInitialState(defs, world, suggestStartSites(world, defs)[0], NOW);
  const inside = enclosedTiles(s, defs);
  const taken = new Set([...s.buildings.map((b) => tileKey(b.x, b.z))]);
  const c = s.settlement;
  const free = s.roads.flatMap((r) => edgeTiles(r.edge)).filter(([x, z]) => !taken.has(tileKey(x, z)) && Math.max(Math.abs(x - c.x), Math.abs(z - c.z)) > (c.radius ?? 0));
  const spot = (out: boolean) => { const [x, z] = free.splice(free.findIndex(([a, b]) => inside.has(tileKey(a, b)) !== out), 1)[0]; return { x, z }; };
  const built = { startedAt: 0, completesAt: 0 };
  const home = spot(false);
  const at = spot(outside);
  return { ...s, population: s.population + 4, buildings: [...s.buildings, { uid: 'home', buildingId: herders.id, ...home, ...built, residents: 4 }, { uid: 'barn', buildingId: barn.id, ...at, ...built }] };
}
const gateOf = (s: GameState) => cityGate(s.walls.filter((w) => defs.buildings.find((b) => b.id === w.buildingId)?.model === 'gate').map((w) => w.edge), s.settlement)!;
const trips = (s: GameState, pastures = pasturesFor(gateOf(s), s.settlement, open)) => flockTrips(s, defs, NOW, roadLinks(connectedRoads(s, NOW)), gateOf(s), pastures);

describe('الرعي خارج السور', () => {
  const s = village(false);

  it('المراعي خارج السور، والماء أو البناء يستبعدها', () => {
    const inside = enclosedTiles(s, defs);
    const all = pasturesFor(gateOf(s), s.settlement, open);
    expect(all.length).toBeGreaterThan(1);
    for (const p of all) for (const k of pastureTiles(p)) expect(inside.has(k)).toBe(false);
    const [first] = all;
    expect(pasturesFor(gateOf(s), s.settlement, { tiles: new Set([tileKey(Math.floor(first.x), Math.floor(first.z))]), lines: [] })).not.toContainEqual(first);
  });

  it('راعٍ واحد لحظيرة فيها عامل، ولا راعي بلا عامل أو بلا مرعى', () => {
    const staffed = (staffingAt(s, defs, NOW).get('barn')?.assigned ?? 0) > 0;
    expect(trips(s)).toHaveLength(staffed ? 1 : 0);
    expect(staffed).toBe(true);
    expect(trips(s, [])).toEqual([]);
    expect(trips({ ...s, population: 0, buildings: s.buildings.map((b) => ({ ...b, residents: 0 })) })).toEqual([]);
  });

  it('يخرج بعد فتح البوابة ويرعى ويدخل قبل إغلاقها، ومن حظيرة خارج السور أيضًا', () => {
    const hours = dayHours(defs.world);
    const far = village(true);
    for (const v of [s, far]) expect(trips(v)).toHaveLength(1);
    for (const v of [s, far]) for (const t of trips(v)) {
      const plan = planDay(t, hours, pacePerHour(0.32, defs.world.dayLengthMinutes))!;
      expect(whereIs(plan, 12).at).toBe('work');
      expect(gateInAt(plan)).toBeLessThan(hours.gateClose);
      expect(isOutside(plan, hours.gateOpen)).toBe(false);
      expect(whereIs(plan, 23).at).toBe('home');
    }
  });
});
