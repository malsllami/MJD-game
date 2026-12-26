// مسؤولية الملف: اختبار مزيج الأصوات — هدوء الليل، وخفوت البعيد، والديك فجرًا فقط
// File responsibility: tests the sound mix — quiet nights, fading with distance, and the rooster only at dawn

import { describe, expect, it } from 'vitest';
import { callLevels, loopLevels, nearness, viewLevel, workLevel, type Scene } from './soundscape';

const hours = { gateOpen: 5.5, gateClose: 18.5, marketOpen: 6.5, marketClose: 17.5 };
const here = { x: 0, z: 0 };
const scene = (over: Partial<Scene> = {}): Scene => ({ hour: 12, focus: here, distance: 5, markets: [here], carts: [here], flocks: [here], sites: [here], ...over });

describe('مزيج أصوات المدينة', () => {
  it('يخفت الصوت بالبعد حتى ينقطع، ولا يعلو أي صوت على حد الخلفية', () => {
    expect(nearness(here, here)).toBe(1);
    expect(nearness(here, { x: 3, z: 0 })).toBeLessThan(0.5);
    expect(nearness(here, { x: 20, z: 0 })).toBe(0);
    expect(viewLevel(20)).toBeLessThan(viewLevel(8));
    for (const level of [...Object.values(loopLevels(scene(), hours)), ...Object.values(callLevels(scene(), hours)), workLevel(scene(), 'hammer')]) expect(level).toBeLessThanOrEqual(0.6);
  });

  it('ليلًا بلا أسواق ولا عربات: لا طيور ولا ديك ولا ضجيج', () => {
    const night = scene({ hour: 23, markets: [], carts: [], flocks: [], sites: [] });
    expect(Object.values(loopLevels(night, hours)).every((v) => v === 0)).toBe(true);
    expect(callLevels(night, hours)).toEqual({});
    expect(workLevel(night, 'saw')).toBe(0);
  });

  it('الديك حول الفجر فقط', () => {
    expect(callLevels(scene({ hour: 5.2 }), hours).rooster).toBeGreaterThan(0);
    expect(callLevels(scene({ hour: 12 }), hours).rooster).toBeUndefined();
  });
});
