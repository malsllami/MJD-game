// مسؤولية الملف: اختيار قطعة السور التي يراها اللاعب تحت إصبعه — تقاطع شعاع النظر مع جسم السور كله من أسفله إلى أعلاه. منطق نقي
// File responsibility: picks the wall piece the player sees under their finger — the view ray against the wall's whole body, foot to top. Pure logic

import { edgeCorners } from '../core/economy';

interface Point {
  x: number;
  y: number;
  z: number;
}

/** شعاع النظر من الكاميرا / The view ray from the camera */
export interface Sight {
  origin: Point;
  direction: Point;
  /** بعد أول مبنى أو أرض تحت الإصبع / How far the first building or ground under the finger is */
  distance: number;
}

/** ضلع سور وارتفاع جسمه بوحدات المشهد / A wall edge and its body's height in scene units */
export interface WallBody {
  edge: string;
  height: number;
}

/** بعد دخول الشعاع في صندوق، أو null / The distance at which the ray enters a box, or null */
function enterBox(sight: Sight, low: Point, high: Point): number | null {
  let from = 0;
  let to = Infinity;
  for (const axis of ['x', 'y', 'z'] as const) {
    const d = sight.direction[axis];
    const a = low[axis] - sight.origin[axis];
    const b = high[axis] - sight.origin[axis];
    if (Math.abs(d) < 1e-9) {
      if (a > 0 || b < 0) return null;
      continue;
    }
    from = Math.max(from, Math.min(a / d, b / d));
    to = Math.min(to, Math.max(a / d, b / d));
  }
  return from <= to ? from : null;
}

/**
 * أقرب ضلع سور يمر به الشعاع قبل ما خلفه، أو null؛ corner موضع زاوية شبكة على الأرض، وhalf نصف سماكة الضغط
 * The nearest wall edge the ray meets before whatever lies behind, or null; corner places a grid corner on the ground, half is the tap's half thickness
 */
export function wallInSight(bodies: readonly WallBody[], sight: Sight, corner: (x: number, z: number) => Point, half: number): string | null {
  let best: string | null = null;
  let nearest = sight.distance;
  for (const { edge, height } of bodies) {
    const [a, b] = edgeCorners(edge).map(([x, z]) => corner(x, z));
    const low = { x: Math.min(a.x, b.x) - half, y: Math.min(a.y, b.y), z: Math.min(a.z, b.z) - half };
    const high = { x: Math.max(a.x, b.x) + half, y: Math.max(a.y, b.y) + height, z: Math.max(a.z, b.z) + half };
    const at = enterBox(sight, low, high);
    if (at !== null && at <= nearest) {
      nearest = at;
      best = edge;
    }
  }
  return best;
}
