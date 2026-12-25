// مسؤولية الملف: خامة رصف من الحجر الرملي تُولَّد بالكود — قطع غير متطابقة بيج وبنية فاتحة بفواصل واضحة، تتكرر بلا فاصل ودون نمط شبكي
// File responsibility: a sandstone paving texture made in code — uneven beige and light-brown pieces with clear joints, tiling seamlessly with no grid pattern

import { DynamicTexture, Texture, type Scene } from '@babylonjs/core';
import { scatter } from '../assets/oasis-shapes';

const SIZE = 512;
/** عدد الحجارة على ضلع الخامة / Stones along one side of the texture */
const STONES = 16;
/** أقصى إزاحة لمركز الحجر عن خليته، وعرض الفاصل كنسبة من الحجر / How far a stone's centre strays from its cell, and the joint width as a stone fraction */
const STRAY = 0.42;
const JOINT = 0.075;
const TONES = [[214, 188, 146], [201, 172, 129], [224, 202, 164], [188, 156, 114], [208, 180, 138]];
const JOINT_TONE = [128, 100, 70];

export function stonePaving(scene: Scene): DynamicTexture {
  const texture = new DynamicTexture('stone-paving', { width: SIZE, height: SIZE }, scene, true);
  // الخامة المرسومة لا تتكرر من نفسها / A drawn texture does not repeat by default
  texture.wrapU = Texture.WRAP_ADDRESSMODE;
  texture.wrapV = Texture.WRAP_ADDRESSMODE;
  const ctx = texture.getContext() as CanvasRenderingContext2D;
  const img = ctx.createImageData(SIZE, SIZE);
  const wrap = (n: number) => (n + STONES) % STONES;
  const stones = Array.from({ length: STONES * STONES }, (_, i) => {
    const tone = TONES[Math.floor(scatter(i * 3.7) * TONES.length) % TONES.length];
    const shade = 0.93 + scatter(i * 5.3 + 2) * 0.13;
    return { x: 0.5 + (scatter(i * 1.3 + 7) - 0.5) * 2 * STRAY, z: 0.5 + (scatter(i * 2.1 + 19) - 0.5) * 2 * STRAY, tone: tone.map((c) => c * shade) };
  });
  for (let py = 0; py < SIZE; py++) {
    for (let px = 0; px < SIZE; px++) {
      const x = (px / SIZE) * STONES;
      const y = (py / SIZE) * STONES;
      const [cx, cy] = [Math.floor(x), Math.floor(y)];
      // أقرب حجرين: الفاصل حيث يتساوى بعداهما / The two nearest stones: the joint lies where their distances match
      let [first, second, nearest] = [9, 9, 0];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const i = wrap(cy + dy) * STONES + wrap(cx + dx);
          const d = Math.hypot(cx + dx + stones[i].x - x, cy + dy + stones[i].z - y);
          if (d < first) [second, first, nearest] = [first, d, i];
          else if (d < second) second = d;
        }
      }
      const stone = Math.min(1, Math.max(0, (second - first - JOINT) / 0.09));
      const grain = 0.96 + scatter(px * 0.37 + py * 1.91) * 0.08;
      const at = (py * SIZE + px) * 4;
      for (let c = 0; c < 3; c++) img.data[at + c] = (JOINT_TONE[c] + (stones[nearest].tone[c] - JOINT_TONE[c]) * stone) * grain;
      img.data[at + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  texture.update();
  return texture;
}
