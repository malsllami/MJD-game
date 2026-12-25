// مسؤولية الملف: خلايا النبات — تقسيم مواضع كل نوع إلى خلايا صغيرة، واختيار ما تراه الكاميرا منها: قريب مفصّل، أو بعيد خفيف، أو لا يُرسم
// File responsibility: plant cells — splits each kind's spots into small cells and picks what the camera sees: near and detailed, far and light,
// or not drawn at all

import type { Matrix, Plane, Vector3 } from '@babylonjs/core';

/** ما تُرسم به الخلية / How a cell is drawn */
export const HIDDEN = 0;
export const LIGHT = 1;
export const DETAILED = 2;

/** هامش حول الخلية يسع ارتفاع النخلة وظلها الداخل إلى الشاشة / A margin around a cell for a palm's height and its shadow falling into view */
const MARGIN = 5;

export interface Spot {
  key: string;
  x: number;
  z: number;
  matrix: Matrix;
}

/** شبكة خلايا مربعة تغطي العالم / A square grid of cells covering the world */
export class CellGrid {
  readonly count: number;
  readonly states: Uint8Array;
  private readonly side: number;
  private readonly radius: number;

  constructor(private readonly half: number, private readonly size: number, private readonly detailDistance: number) {
    this.side = Math.ceil((half * 2) / size);
    this.count = this.side * this.side;
    this.states = new Uint8Array(this.count);
    this.radius = (size * Math.SQRT2) / 2 + MARGIN;
  }

  /** رقم خلية نقطة في العالم / The cell index of a world point */
  indexOf(x: number, z: number): number {
    const at = (v: number) => Math.min(this.side - 1, Math.max(0, Math.floor((v + this.half) / this.size)));
    return at(z) * this.side + at(x);
  }

  /**
   * تحديث حالة كل خلية من هرم الرؤية وموضع الكاميرا؛ تعيد true إذا تغيّرت أي خلية
   * Update every cell's state from the view frustum and the camera position; returns true when any cell changed
   */
  update(planes: Plane[], eye: Vector3): boolean {
    let changed = false;
    for (let i = 0; i < this.count; i++) {
      const x = ((i % this.side) + 0.5) * this.size - this.half;
      const z = (Math.floor(i / this.side) + 0.5) * this.size - this.half;
      let state = Math.hypot(x - eye.x, z - eye.z) <= this.detailDistance ? DETAILED : LIGHT;
      for (const p of planes) {
        if (p.normal.x * x + p.normal.z * z + p.d < -this.radius) {
          state = HIDDEN;
          break;
        }
      }
      if (this.states[i] !== state) {
        this.states[i] = state;
        changed = true;
      }
    }
    return changed;
  }
}

/** مصفوفات المواضع الظاهرة لكل خلية، جاهزة للنسخ دفعة واحدة / The shown spots' matrices per cell, ready to copy in one go */
export function packCells(grid: CellGrid, spots: Spot[], hidden: ReadonlySet<string>): Map<number, Float32Array> {
  const lists = new Map<number, Spot[]>();
  for (const s of spots) {
    if (hidden.has(s.key)) continue;
    const i = grid.indexOf(s.x, s.z);
    const list = lists.get(i);
    if (list) list.push(s);
    else lists.set(i, [s]);
  }
  const out = new Map<number, Float32Array>();
  for (const [i, list] of lists) {
    const data = new Float32Array(list.length * 16);
    list.forEach((s, k) => s.matrix.copyToArray(data, k * 16));
    out.set(i, data);
  }
  return out;
}
