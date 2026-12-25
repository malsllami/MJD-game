// مسؤولية الملف: اختبار اختيار السور — من أسفله ووسطه وأعلاه، ولا يُختار ما وراء مبنى أو ما يمر الشعاع فوقه
// File responsibility: tests wall picking — at its foot, middle and top, never behind a building or when the ray passes above it

import { describe, expect, it } from 'vitest';
import { wallInSight, type Sight } from './wall-pick';

const corner = (x: number, z: number) => ({ x: x * 4, y: 0, z: z * 4 });
const HEIGHT = 1.4;
const bodies = [{ edge: 'h:0,2', height: HEIGHT }, { edge: 'h:0,4', height: HEIGHT }];
const eye = { x: 2, y: 14, z: -4 };

/** شعاع من الكاميرا إلى نقطة، يقف عند الأرض / A ray from the camera to a point, stopping at the ground */
function lookAt(y: number, z: number, distance?: number): Sight {
  const d = { x: 0, y: y - eye.y, z: z - eye.z };
  const length = Math.hypot(d.y, d.z);
  const direction = { x: 0, y: d.y / length, z: d.z / length };
  return { origin: eye, direction, distance: distance ?? -eye.y / direction.y };
}

describe('wallInSight', () => {
  it.each([['أسفله', 0.02], ['وسطه', 0.7], ['أعلاه', 1.35]])('يختار السور بالضغط على %s', (_, y) => expect(wallInSight(bodies, lookAt(y, 8), corner, 0.4)).toBe('h:0,2'));
  it('لا يختار سورًا يمر الشعاع فوقه', () => expect(wallInSight([bodies[0]], lookAt(3.4, 8), corner, 0.4)).toBeNull());
  it('لا يختار سورًا خلف مبنى', () => expect(wallInSight(bodies, lookAt(0.7, 8, 5), corner, 0.4)).toBeNull());
  it('لا يختار أرضًا بعيدة عن السور', () => expect(wallInSight(bodies, lookAt(0, 12), corner, 0.4)).toBeNull());
});
