// اختبارات الصلاة: المواعيد، ولحظة الأذان، ومشي المصلين / Prayer tests: the times, the adhan's moment, and the worshippers' walk
import { describe, expect, it } from 'vitest';
import { definitionsFrom, loadGas, seedDefinitions } from '../test/gas-harness';
import { roadLinks } from './commute';
import { unlockGaps } from './economy';
import { adhanDue, congregation, mosquesOf, prayerHours, worshipAt } from './prayers';
import type { GameState } from './types';

const defs = seedDefinitions();
const times = prayerHours(defs.world.prayerTimes);
const mosque = { uid: 'm', buildingId: 'mosque', x: 5, z: 0, startedAt: 0, completesAt: 10, level: 1 };
const home = (uid: string, x: number, residents: number) => ({ uid, buildingId: 'houses', x, z: 0, startedAt: 0, completesAt: 0, level: 1, residents });
const links = roadLinks(Array.from({ length: 30 }, (_, i) => `h:${i},0`));
const state = (...buildings: object[]) => ({ buildings } as unknown as GameState);

describe('مواعيد الأذان / the adhan times', () => {
  it('الخمسة من الشيت كما حددها محمد / the five from the sheet as set', () => {
    expect(defs.world.prayerTimes).toEqual(['5:37', '12:23', '15:28', '17:49', '19:19']);
    expect(times).toHaveLength(5);
    expect(prayerHours(['25:00', 'x', '4:05'])).toEqual([4 + 5 / 60]);
  });
  it('خمس مرات في اليوم مهما كانت خطوة الساعة، وبلا أذان بعد قفزة / five times a day whatever the step, none after a jump', () => {
    for (const step of [0.005, 0.03, 0.2]) {
      let [n, h] = [0, 1];
      for (let t = 0; t < 24 - step / 2; t += step) { const next = (h + step) % 24; if (adhanDue(h, next, times)) n++; h = next; }
      expect(n).toBe(5);
    }
    expect(adhanDue(6, 13, times)).toBe(false);
    expect(adhanDue(12.5, 12.5, times)).toBe(false);
  });
});

describe('المصلون / worshippers', () => {
  it('من البيوت القريبة على الطريق، ولا أحد قبل اكتمال المسجد / from homes near by road, nobody before the mosque is finished', () => {
    const s = state(mosque, home('a', 1, 10), home('far', 28, 10), home('empty', 8, 0));
    expect(mosquesOf(s, defs, 5)).toEqual([]);
    expect(congregation(s, defs, links, 5)).toEqual([]);
    const all = congregation(s, defs, links, 20);
    expect(all.map((w) => w.id)).toEqual(['pray:a:0', 'pray:a:1', 'pray:a:2']);
    expect(all.map((w) => w.slot)).toEqual([0, 1, 2]);
  });
  it('لا يتجاوزون الحد / never past the limit', () => {
    expect(congregation(state(mosque, ...[0, 1, 2, 3, 7, 8].map((x) => home(`h${x}`, x, 20))), defs, links, 20)).toHaveLength(12);
  });
  it('يخرج مع الأذان ويقف ثم يعود قبل الصلاة التالية / leaves at the adhan, stands, and is back before the next prayer', () => {
    const w = { way: Array.from({ length: 12 }, (_, i) => `${i},0`) };
    const at = (h: number) => worshipAt(w, h, times, 19.2);
    expect(at(17.7)).toBeNull();
    expect(at(17.9)).toMatchObject({ at: 'way', back: false });
    expect(at(18.5)).toEqual({ at: 'mosque' });
    expect(at(19)).toMatchObject({ at: 'way', back: true });
    let last: number | null = null;
    for (let h = 0; h < 24; h += 0.01) {
      const now = at(h);
      const d = !now ? 0 : now.at === 'mosque' ? 11 : now.d;
      if (last !== null) expect(Math.abs(d - last)).toBeLessThan(0.3);
      last = d;
    }
  });
});

describe('إضافة المسجد إلى الشيت / adding the mosque to the sheet', () => {
  it('إضافة فقط وآمنة للإعادة، ويفتح من المستوى الثاني / additive, safe to re-run, opening at level two', () => {
    const def = defs.buildings.find((b) => b.id === 'mosque')!;
    expect(def).toMatchObject({ name: 'مسجد', model: 'mosque', requiresRoad: true });
    const base = { buildings: [], population: 0 } as unknown as GameState;
    expect(unlockGaps(def, { ...base, governmentLevel: 1 }, defs, 0)).not.toEqual([]);
    expect(unlockGaps(def, { ...base, governmentLevel: 2 }, defs, 0)).toEqual([]);
  });
  it('الدالة لا تكرر صفًا ولا تمس غيره / the function repeats no row and touches nothing else', () => {
    const { gas } = loadGas();
    gas.setupDatabase();
    gas.addMosque();
    gas.addMosque();
    expect(definitionsFrom(gas)).toEqual(defs);
  });
});
