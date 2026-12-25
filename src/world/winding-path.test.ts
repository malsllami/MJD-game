// مسؤولية الملف: اختبار المسارات المتعرجة — تلتقي الفروع على زاويتها، ولا يبتعد المسار عن حوافه، والنتيجة ثابتة
// File responsibility: tests the winding paths — branches meet on their corner, the path never strays far from its edges, and the result is stable

import { describe, expect, it } from 'vitest';
import { windingPaths } from './winding-path';

describe('windingPaths', () => {
  const bent = ['h:0,0', 'h:1,0', 'v:2,0', 'v:2,1'];

  it('يجمع الحواف المتجاورة في خط واحد طرفاه على زاويتيهما', () => {
    const paths = windingPaths(bent, 7, 0.15);
    expect(paths).toHaveLength(1);
    const ends = [paths[0][0], paths[0][paths[0].length - 1]];
    expect(ends).toContainEqual({ x: 0, z: 0 });
    expect(ends).toContainEqual({ x: 2, z: 2 });
  });

  it('يبقى قريبًا من حوافه', () => {
    for (const p of windingPaths(bent, 7, 0.2)[0]) {
      const toRow = Math.hypot(p.z, Math.max(0, p.x - 2));
      const toColumn = Math.hypot(p.x - 2, Math.max(0, p.z - 2));
      expect(Math.min(toRow, toColumn)).toBeLessThan(0.3);
    }
  });

  it('تلتقي الفروع عند التفرع، وتُرسم الحلقة المغلقة كاملة', () => {
    const fork = windingPaths(['h:0,0', 'h:1,0', 'v:1,0'], 7, 0.15);
    expect(fork).toHaveLength(3);
    for (const p of fork) expect([p[0], p[p.length - 1]]).toContainEqual({ x: 1, z: 0 });
    const loop = windingPaths(['h:0,0', 'v:1,0', 'h:0,1', 'v:0,0'], 7, 0.15);
    expect(loop).toHaveLength(1);
    expect(loop[0]).toHaveLength(33);
  });

  it('ثابتة لنفس البذرة', () => expect(windingPaths(bent, 7, 0.15)).toEqual(windingPaths([...bent].reverse(), 7, 0.15)));
});
