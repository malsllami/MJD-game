// مسؤولية الملف: اختبار منظّم الدقة — يخفض عند البطء إلى حد، ويستعيد الدقة الكاملة عند التحسن، ولا يتذبذب
// File responsibility: tests the resolution governor — lowers to a limit when slow, restores full resolution when faster, and never oscillates

import { describe, expect, it } from 'vitest';
import { MAX_REDUCTION, ResolutionGovernor } from './adaptive-resolution';

const feed = (g: ResolutionGovernor, fps: number, times: number) => {
  for (let i = 0; i < times; i++) g.next(fps);
  return g.reduction;
};

describe('ResolutionGovernor', () => {
  it('يبقى على الدقة الكاملة عند الأداء الجيد', () => expect(feed(new ResolutionGovernor(), 58, 20)).toBe(1));

  it('ينخفض عند البطء ولا يتجاوز حده', () => {
    const g = new ResolutionGovernor();
    expect(g.next(20)).toBeGreaterThan(1);
    expect(feed(g, 20, 20)).toBe(MAX_REDUCTION);
  });

  it.each([[60, 6], [30, 40]])('يستعيد الدقة الكاملة عند %i إطارًا', (fps, windows) => {
    const g = new ResolutionGovernor();
    feed(g, 15, 10);
    expect(feed(g, fps, windows)).toBe(1);
  });

  it('لا يتذبذب حين لا يحتمل الجهاز دقة أعلى', () => {
    const g = new ResolutionGovernor();
    feed(g, 20, 1);
    let changes = 0;
    for (let i = 0; i < 200; i++) {
      const before = g.reduction;
      // بطيء على الدقة الكاملة ومقبول بعد خفض خطوة / Slow at full resolution and fine one step down
      g.next(before === 1 ? 24 : 36);
      if (g.reduction !== before) changes++;
    }
    expect(changes).toBeLessThanOrEqual(14);
  });
});
