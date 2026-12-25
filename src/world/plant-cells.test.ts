// مسؤولية الملف: اختبار خلايا النبات — لا يُرسم ما خلف الكاميرا، والقريب مفصّل والبعيد خفيف، والمربعات المبنية بلا نبات
// File responsibility: plant cell tests — nothing behind the camera is drawn, near is detailed and far light, built tiles hold no plants

import type { Matrix, Plane, Vector3 } from '@babylonjs/core';
import { describe, expect, it } from 'vitest';
import { CellGrid, DETAILED, HIDDEN, LIGHT, packCells } from './plant-cells';

/** كاميرا عند الأصل تنظر نحو +z بزاوية رؤية 90 درجة، دون تحميل المحرك / A camera at the origin looking along +z with a 90° view, without loading the engine */
const eye = { x: 0, y: 12, z: 0 } as Vector3;
const plane = (x: number, z: number) => ({ normal: { x, y: 0, z }, d: 0 }) as unknown as Plane;
const planes = [plane(0, 1), plane(Math.SQRT1_2, Math.SQRT1_2), plane(-Math.SQRT1_2, Math.SQRT1_2)];
/** مصفوفة إزاحة تكفي للنسخ / A translation matrix, enough for copying */
const at = (x: number, z: number) => ({ copyToArray: (out: Float32Array, o: number) => out.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, z, 1], o) }) as unknown as Matrix;

describe('خلايا النبات / plant cells', () => {
  it('يخفي ما خلف الكاميرا وجوانبها ويفصّل القريب ويخفف البعيد / hides behind and beside, details near, lightens far', () => {
    const grid = new CellGrid(160, 16, 48);
    expect(grid.update(planes, eye)).toBe(true);
    expect(grid.states[grid.indexOf(0, -60)]).toBe(HIDDEN);
    expect(grid.states[grid.indexOf(120, 20)]).toBe(HIDDEN);
    expect(grid.states[grid.indexOf(0, 30)]).toBe(DETAILED);
    expect(grid.states[grid.indexOf(0, 120)]).toBe(LIGHT);
    expect(grid.update(planes, eye)).toBe(false);
  });

  it('يستبعد المربعات المبنية ويحفظ بقية المواضع / drops built tiles and keeps every other spot', () => {
    const grid = new CellGrid(160, 16, 48);
    const spots = [{ key: 'a', x: 1, z: 1 }, { key: 'b', x: 2, z: 2 }, { key: 'c', x: 100, z: 100 }].map((s) => ({ ...s, matrix: at(s.x, s.z) }));
    const cells = packCells(grid, spots, new Set(['b']));
    expect([...cells.values()].reduce((n, d) => n + d.length / 16, 0)).toBe(2);
    expect(cells.get(grid.indexOf(100, 100))![12]).toBe(100);
  });
});
