// مسؤولية الملف: اختبار وقفة المباني — ثابتة لكل مبنى، ومختلفة بين الجيران، ولا تسد البيوت الطريق مهما مالت
// File responsibility: building stance tests — stable per building, different between neighbours, and no house blocks the road however it leans

import { describe, expect, it } from 'vitest';
import { looksFor, type Era } from '../assets/catalog';
import { TILE_METRES } from '../assets/village-kit';
import { roadSide, stanceOf } from './building-stance';
import { shapeGeometry } from './shape-geometry';

const ERAS: Era[] = ['primitive', 'settled', 'transitional', 'modern'];
/** يبقى خط سير الناس على جانب الطريق مفتوحًا / The people's walking line beside the road stays open */
const WALKWAY = TILE_METRES * (0.5 - 0.03);

describe('وقفة المباني / building stance', () => {
  it('ثابتة للمبنى نفسه ومختلفة عن جاره / stable for a building, different from its neighbour', () => {
    expect(stanceOf('house', 'b1', 'primitive')).toEqual(stanceOf('house', 'b1', 'primitive'));
    expect(stanceOf('house', 'b1', 'primitive')).not.toEqual(stanceOf('house', 'b2', 'primitive'));
  });

  it('الحقول والأسواق مستقيمة / fields and markets stay straight', () => {
    for (const style of ['field', 'market', 'barn', 'well']) expect(stanceOf(style, 'b7', 'primitive')).toEqual({ dx: 0, dz: 0, yaw: 0 });
  });

  it('يتجه المبنى نحو طريقه / a building faces its road', () => {
    expect(roadSide({ x: 3, z: 4 }, new Set(['v:4,4']))).toBe(Math.PI / 2);
    expect(roadSide({ x: 3, z: 4 }, new Set(['v:9,9']))).toBeNull();
  });

  it.each(ERAS)('لا بيت يسد الطريق في عصر %s / no house blocks the road', (era) => {
    let reach = 0;
    for (const look of looksFor('house', era)) {
      const points = look.pieces.flatMap((p) => { const { positions } = shapeGeometry(p.shapes ?? []); return Array.from({ length: positions.length / 3 }, (_, i) => positions.slice(i * 3, i * 3 + 3)); }).filter((p) => p[1] < 2.2);
      for (let n = 0; n < 40; n++) {
        const s = stanceOf('house', `b${n}`, era);
        const [cos, sin] = [Math.cos(s.yaw), Math.sin(s.yaw)];
        for (const [x, , z] of points) reach = Math.max(reach, Math.abs(x * cos + z * sin + s.dx * TILE_METRES), Math.abs(z * cos - x * sin + s.dz * TILE_METRES));
      }
    }
    expect(reach).toBeLessThanOrEqual(WALKWAY);
  });
});
