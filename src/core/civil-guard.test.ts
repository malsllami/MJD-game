// اختبارات الحراسة المدنية: النوبات، وأثرها على العمال، وسد نقص الحراس / Civil guard tests: shifts, their effect on labourers, and filling in for guards
import { describe, expect, it } from 'vitest';
import { seedDefinitions } from '../test/gas-harness';
import { checkVolunteer, onDuty, shiftOf, volunteers, withVolunteers } from './civil-guard';
import { advance, civilGuardNow, createInitialState, tradesNow, unlockGaps } from './economy';
import { postingOf } from './garrison';
import { suggestStartSites } from './start-sites';
import type { GameState } from './types';
import { generateWorld } from './world-gen';

const defs = seedDefinitions();
const world = generateWorld(defs.world, defs.terrain, defs.deposits);
const T0 = 1_000_000;
const start = createInitialState(defs, world, suggestStartSites(world, defs)[0], T0);
const home = (residents: number) => ({ uid: 'h', buildingId: 'houses', x: start.settlement.x + 3, z: start.settlement.z, startedAt: 0, completesAt: 0, level: 1, residents });
const city = (extra: Partial<GameState> = {}): GameState => ({ ...start, buildings: [home(10)], ...extra });
const labourers = (s: GameState) => tradesNow(s, defs, T0)[defs.world.publicTrade];

describe('الحراسة المدنية / the civil guard', () => {
  it('نصفهم يحرس ونصفهم يعمل / half guard while half work', () => {
    expect([0, 1, 2, 5].map((civilGuard) => onDuty({ civilGuard }, 10))).toEqual([0, 1, 1, 3]);
    expect(volunteers({ civilGuard: 8 }, 3)).toBe(3);
    expect(labourers(city())).toBe(10);
    expect(labourers(city({ civilGuard: 4 }))).toBe(8);
    expect(civilGuardNow(city({ civilGuard: 4 }), defs, T0)).toEqual({ enrolled: 4, onDuty: 2, free: 6 });
  });
  it('مع التدريب لا يُحسب أحد مرتين / with training nobody counts twice', () => {
    const s = city({ civilGuard: 4, trained: { farmer: 5 }, training: [{ profession: 'smith', completesAt: T0 + 1e6 }] });
    expect(tradesNow(s, defs, T0)).toMatchObject({ farmer: 5, laborer: 2 });
    expect(civilGuardNow({ ...s, civilGuard: 9 }, defs, T0)).toEqual({ enrolled: 4, onDuty: 2, free: 0 });
  });
  it('الحد نوبتان لكل موضع، ويحتاج بوابة وعاملًا / two shifts per place at most, needing a gate and a labourer', () => {
    expect(checkVolunteer({}, 0, 5).ok).toBe(false);
    expect(checkVolunteer({ civilGuard: 3 }, 2, 5).ok).toBe(true);
    expect(checkVolunteer({ civilGuard: 4 }, 2, 5).ok).toBe(false);
    expect(checkVolunteer({}, 2, 0).ok).toBe(false);
  });
  it('يسدون ما نقص من الحراس فقط / they fill only what guards leave', () => {
    expect(postingOf({ army: { guard: 1 } }, defs, 2, 0, 5)).toMatchObject({ guards: 1, civil: 3, reserve: 0 });
    expect(postingOf({ army: { guard: 9 } }, defs, 2, 0, 5)).toMatchObject({ guards: 4, civil: 0 });
  });
  it('العودة إلى العمل بلا خسارة، والعدد يبقى مع الزمن، وحفظ قديم لا يكتسب الحقل / returning costs nothing, the number lasts, and an old save gains no field', () => {
    const s = city();
    expect(labourers(withVolunteers(withVolunteers(s, 1), -1))).toBe(10);
    expect(withVolunteers(s, -1).civilGuard).toBe(0);
    expect(advance(city({ civilGuard: 3 }), defs, world, T0 + 60_000).civilGuard).toBe(3);
    expect('civilGuard' in advance(s, defs, world, T0 + 60_000)).toBe(false);
  });
  it('النوبة تتبدل صباحًا ومساءً / the shift changes morning and evening', () => {
    expect([5, 6, 17.9, 18, 23].map(shiftOf)).toEqual([1, 0, 0, 1, 1]);
  });
  it('المدرسة تُفتح من المستوى الثالث / the school opens at level three', () => {
    const school = defs.buildings.find((b) => b.id === 'school')!;
    expect(unlockGaps(school, city({ governmentLevel: 2 }), defs, T0)).toEqual(['مستوى الحكم 3']);
    expect(unlockGaps(school, city({ governmentLevel: 3 }), defs, T0)).toEqual([]);
  });
});
