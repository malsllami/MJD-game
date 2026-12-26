// اختبارات الحامية: التوزيع من الجيش الفعلي، ومسارات الدوريات وساعاتها / Garrison tests: posting from the real army, and the patrols' ways and hours
import { describe, expect, it } from 'vitest';
import { seedDefinitions } from '../test/gas-harness';
import { roadLinks } from './commute';
import { dayHours, pacePerHour } from './day-cycle';
import { createInitialState } from './economy';
import { patrolAt, patrolsOf, postingOf, stretchAt, towerCorners, type Patrol } from './garrison';
import type { Opening } from './gate-plan';
import { suggestStartSites } from './start-sites';
import type { GameState } from './types';
import { generateWorld } from './world-gen';

const defs = seedDefinitions();
const world = generateWorld(defs.world, defs.terrain, defs.deposits);
const start = createInitialState(defs, world, suggestStartSites(world, defs)[0], 1_000_000);
const hours = dayHours(defs.world);
const pace = pacePerHour(0.32, 24);
const { x: cx, z: cz } = start.settlement;

// شبكة شوارع 6 × 6 غرب المركز، وبوابة على طرفها الجنوبي / A 6 × 6 street grid west of the centre, a gate at its south end
const [gx, gz] = [cx - 6, cz - 8];
const edges: string[] = [];
for (let i = 0; i <= 6; i++) for (let j = 0; j < 6; j++) edges.push(`h:${gx + j},${gz + i}`, `v:${gx + i},${gz + j}`);
const links = roadLinks(edges);
const gate: Opening = { x: gx + 3, z: gz, horizontal: true, main: true };
const barracks = { uid: 'b', buildingId: 'barracks', x: gx + 1, z: gz + 4, startedAt: 0, completesAt: 0, level: 1 };
const withArmy = (army: Record<string, number>): GameState => ({ ...start, army, buildings: [barracks] });
const plan = (army: Record<string, number>, blocked: string[] = []): Patrol[] =>
  patrolsOf(withArmy(army), defs, { streets: links, links, gates: [gate], blocked: new Set(blocked), wicket: 0.16, seed: 7 }, hours, pace, 1);

describe('توزيع الحامية / posting', () => {
  it('الأعداد من الجيش الفعلي ولا يتجاوز المجموع عدده / numbers come from the real army and never exceed it', () => {
    const p = postingOf({ army: { guard: 3, archer: 9, infantry: 5, cavalry: 2 } }, defs, 1, 4);
    expect(p).toEqual({ guards: 2, guardsNeeded: 2, civil: 0, archers: 6, archersNeeded: 6, patrols: 2, reserve: 1 + 3 + 1 + 2 });
  });
  it('بلا جيش لا أحد / no army, nobody', () => {
    expect(postingOf({}, defs, 2, 4)).toMatchObject({ guards: 0, archers: 0, patrols: 0, reserve: 0 });
    expect(plan({ infantry: 1 })).toEqual([]);
  });
  it('أبراج الزوايا متباعدة / corner towers are spaced', () => {
    const box = [0, 1, 2, 3].flatMap((i) => [`h:${i},0`, `h:${i},4`, `v:0,${i}`, `v:4,${i}`]);
    expect(towerCorners(box)).toHaveLength(4);
  });
});

describe('الدوريات / patrols', () => {
  it('واحدة في الشوارع وأخرى أمام البوابة، من الثكنة وإليها، على طرق فعلية / one in the streets, one before the gate, from and to the barracks, on real roads', () => {
    const [street, outer] = plan({ infantry: 4 });
    expect(street.gate).toBeNull();
    expect(street.way.every((p) => p.road)).toBe(true);
    expect(outer.gate).toBe(gate);
    expect(outer.crossings).toHaveLength(2);
    for (const { way } of [street, outer]) {
      for (const p of [way[0], way[way.length - 1]]) expect(Math.abs(p.x - barracks.x - 0.5) + Math.abs(p.z - barracks.z - 0.5)).toBe(1);
      way.slice(1).forEach((p, i) => { if (p.road && way[i].road) expect(links.get(`${way[i].x},${way[i].z}`)).toContain(`${p.x},${p.z}`); });
    }
    // خارج السور: أمام البوابة وحدها / Outside the wall: before the gate only
    for (const p of outer.way.filter((q) => !q.road)) {
      expect(Math.abs(p.x - gate.x)).toBeLessThanOrEqual(3);
      expect(gate.z - p.z).toBeGreaterThanOrEqual(0);
      expect(gate.z - p.z).toBeLessThanOrEqual(1);
    }
  });
  it('تقف قبل مبنى أو ماء / stops short of a building or water', () => {
    const [, outer] = plan({ infantry: 4 }, [`${gate.x + 1},${gate.z - 1}`]);
    expect(Math.max(...outer.way.filter((q) => !q.road).map((p) => p.x))).toBeLessThan(gate.x + 1);
  });
  it('تظهر كل مدة، وتنشط ليلًا / appears every so often, busier at night', () => {
    const all = plan({ infantry: 16 });
    expect(all).toHaveLength(8);
    const share = (night: boolean) => {
      let [out, n] = [0, 0];
      for (let h = 0; h < 24; h += 0.05) {
        if ((h < hours.gateOpen || h >= hours.gateClose) !== night) continue;
        for (const p of all) { n++; if (patrolAt(p, h, pace) !== null) out++; }
      }
      return out / n;
    };
    expect(share(false)).toBeGreaterThan(0.05);
    expect(share(false)).toBeLessThan(0.6);
    expect(share(true)).toBeGreaterThan(share(false) * 1.4);
  });
  it('لا قفزات في المسار على مدار اليوم، ومنتصف الليل منه / no jumps along the way all day, midnight included', () => {
    for (const p of plan({ infantry: 16 })) {
      let last: { x: number; z: number } | null = null;
      for (let h = 0; h < 48; h += 0.01) {
        const d = patrolAt(p, h % 24, pace);
        if (d === null) { last = null; continue; }
        const { from, to, t } = stretchAt(p, d);
        const at = { x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t };
        if (last) expect(Math.hypot(at.x - last.x, at.z - last.z)).toBeLessThan(0.25);
        last = at;
      }
    }
  });
});
