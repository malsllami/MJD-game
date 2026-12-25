// مسؤولية الملف: اختبار أشكال الواحة — لكل نمط في الشيت شكل في كل مرحلة، ولا يخرج عن مربعه، ولا يثقل الرسم
// File responsibility: tests the oasis looks — every sheet style has one in each step, stays inside its tile and stays light to draw

import { describe, expect, it } from 'vitest';
import { isRoad, isTorch, isWall, PAVING_MODELS } from '../core/economy';
import { isCanal } from '../core/irrigation';
import { seedDefinitions } from '../test/gas-harness';
import { shapeGeometry } from '../world/shape-geometry';
import { styleOf } from './catalog';
import { oasisCompound } from './oasis-compound';
import { NAJDI_LOOKS, OASIS_LOOKS, VILLAGE_LOOKS } from './oasis-kit';
import { TILE_METRES, type Assembly } from './village-kit';

/** حدود الرسم: مجسمات المبنى الواحد ورؤوسه / Drawing limits: one building's meshes and vertices */
const MAX_PIECES = 6;
const MAX_VERTICES = 14_000;
/** السعف فوق رؤوس الناس قد يتجاوز المربع في الهواء، وما دون ذلك يبقى داخله / Fronds above head height may overhang the tile; anything lower stays inside it */
const HEAD_HEIGHT = 2.2;
const OVERHANG = 1.6;

/** حدود المبنى الأفقية وعدد رؤوسه / A building's horizontal reach and vertex count */
function measure(look: Assembly): { reach: number; low: number; vertices: number; finite: boolean } {
  let reach = 0;
  let low = 0;
  let vertices = 0;
  let finite = true;
  for (const piece of look.pieces) {
    const { positions, normals, uvs, indices } = shapeGeometry(piece.shapes ?? []);
    vertices += positions.length / 3;
    finite &&= [...positions, ...normals, ...uvs].every(Number.isFinite) && indices.every((i) => i < positions.length / 3);
    for (let i = 0; i < positions.length; i += 3) {
      const far = Math.max(Math.abs(positions[i]), Math.abs(positions[i + 2]));
      reach = Math.max(reach, far);
      if (positions[i + 1] < HEAD_HEIGHT) low = Math.max(low, far);
    }
  }
  return { reach, low, vertices, finite };
}

const styles = [...new Set(seedDefinitions().buildings
  // ما يُرسم على الحواف أو الأرض ليس له مجسم مبنى / What is drawn on edges or the ground has no building model
  .filter((b) => !isRoad(b) && !isWall(b) && !isTorch(b) && !isCanal(b) && b.model !== 'stream' && !PAVING_MODELS.has(b.model))
  .map(styleOf))].sort();

describe.each([['oasis', OASIS_LOOKS], ['village', VILLAGE_LOOKS], ['najdi', NAJDI_LOOKS]] as const)('أشكال %s', (_, looks) => {
  it.each(styles)('النمط %s له شكل داخل مربعه وخفيف', (style) => {
    expect(looks[style]?.length, `لا شكل للنمط ${style}`).toBeGreaterThan(0);
    for (const look of looks[style]) {
      const m = measure(look);
      expect(m.finite).toBe(true);
      expect(look.pieces.length).toBeLessThanOrEqual(MAX_PIECES);
      expect(m.vertices).toBeLessThanOrEqual(MAX_VERTICES);
      expect(m.low).toBeLessThanOrEqual(TILE_METRES / 2);
      expect(m.reach).toBeLessThanOrEqual(TILE_METRES / 2 + OVERHANG);
    }
  });
});

describe('مجمع الحكم', () => {
  it.each([[1, 'oasis'], [3, 'oasis'], [5, 'oasis'], [6, 'najdi'], [7, 'najdi']] as const)('المستوى %i (%s) داخل مجمعه', (level, manner) => {
    const m = measure(oasisCompound(level, manner, 3));
    expect(m.finite).toBe(true);
    expect(m.low).toBeLessThanOrEqual((3 * TILE_METRES) / 2);
    expect(m.reach).toBeLessThanOrEqual((3 * TILE_METRES) / 2 + OVERHANG);
  });

  it('يكبر مع كل مستوى', () => {
    const height = (level: number) => Math.max(...oasisCompound(level, 'oasis', 3).pieces.filter((p) => /walls|upper/.test(p.path)).flatMap((p) => shapeGeometry(p.shapes!).positions.filter((_, i) => i % 3 === 1)));
    expect(height(5)).toBeGreaterThan(height(1));
  });
});
