// اختبارات متانة السور: الشروط والدفع والمدة، ومواضع أبراج الدعم / Wall strength tests: conditions, payment, time, and the support turrets' places
import { describe, expect, it } from 'vitest';
import { seedDefinitions } from '../test/gas-harness';
import { advance, createInitialState } from './economy';
import { suggestStartSites } from './start-sites';
import type { GameState } from './types';
import { checkWallUpgrade, isStrengthening, strengthenWall, turretSpots, wallLevelOf, wallLevelRows } from './wall-strength';
import { generateWorld } from './world-gen';

const defs = seedDefinitions();
const world = generateWorld(defs.world, defs.terrain, defs.deposits);
const T0 = 1_000_000;
const start = createInitialState(defs, world, suggestStartSites(world, defs)[0], T0);
const wall = defs.buildings.find((b) => b.model === 'wall')!.id;
const rich = Object.fromEntries(defs.resources.map((r) => [r.id, 100_000]));
const city = (extra: Partial<GameState> = {}): GameState => ({ ...start, governmentLevel: 7, stage: 'city', resources: rich, walls: [{ uid: 'w', buildingId: wall, edge: 'h:1,1', startedAt: 0, completesAt: 0 }], ...extra });

describe('ترقية المتانة / strengthening', () => {
  it('المستويات من الشيت، والمتانة تزيد مع كل واحد / levels come from the sheet, each stronger than the last', () => {
    expect(defs.wallLevels.map((l) => l.level)).toEqual([1, 2, 3, 4]);
    defs.wallLevels.slice(1).forEach((l, i) => expect(l.strength).toBeGreaterThan(defs.wallLevels[i].strength));
  });
  it('حفظ قديم بلا متانة = المستوى الأول / an older save without strength is level one', () => {
    expect(wallLevelOf({}, T0)).toBe(1);
    expect(isStrengthening({}, T0)).toBe(false);
  });
  it('تُدفع مرة، ولا تُحسب حتى تكتمل / paid once, and not counted until finished', () => {
    const s = city();
    const { next } = wallLevelRows(defs, s, T0);
    expect(checkWallUpgrade(defs, s, T0)).toEqual({ ok: true });
    const up = strengthenWall(defs, s, T0);
    for (const [id, n] of Object.entries(next!.cost)) expect(up.resources[id]).toBe(100_000 - n);
    expect(wallLevelOf(up, T0 + 1)).toBe(1);
    expect(checkWallUpgrade(defs, up, T0 + 1).ok).toBe(false);
    expect(wallLevelOf(up, T0 + next!.seconds * 1000)).toBe(2);
  });
  it('تبقى مع مرور الزمن / it survives the passing of time', () => {
    const up = strengthenWall(defs, city({ lastTick: T0 }), T0);
    expect(advance(up, defs, world, T0 + 600_000).wallStrength).toEqual(up.wallStrength);
  });
  it('ترفض مع السبب: بلا سور، أو حكم أدنى، أو موارد ناقصة، أو أعلى مستوى / refuses with a reason', () => {
    const why = (s: GameState) => { const c = checkWallUpgrade(defs, s, T0); return c.ok ? '' : c.reason; };
    expect(why(city({ walls: [] }))).toContain('سور');
    expect(why(city({ governmentLevel: 1, stage: 'village' }))).toContain('الحكم');
    expect(why(city({ resources: {} }))).toContain('ينقص');
    expect(why(city({ wallStrength: { level: 4, startedAt: 0, completesAt: 0 } }))).toContain('أعلى');
  });
});

describe('أبراج الدعم / support turrets', () => {
  it('متباعدة وبعيدة عن الزوايا والبوابة / spaced, away from corners and the gate', () => {
    const box: string[] = [];
    for (let i = 0; i < 16; i++) box.push(`h:${i},0`, `h:${i},16`, `v:0,${i}`, `v:16,${i}`);
    const gates = ['h:7,0', 'h:8,0'];
    const spots = turretSpots(box.filter((e) => !gates.includes(e)), gates);
    expect(spots.length).toBeGreaterThanOrEqual(8);
    for (const s of spots) {
      expect(s.x === 0 || s.x === 16 || s.z === 0 || s.z === 16).toBe(true);
      if (s.z === 0) expect(Math.abs(s.x - 8)).toBeGreaterThanOrEqual(3);
      for (const o of spots) if (o !== s) expect(Math.max(Math.abs(o.x - s.x), Math.abs(o.z - s.z))).toBeGreaterThanOrEqual(4);
    }
  });
});
