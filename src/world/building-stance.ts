// مسؤولية الملف: وقفة المبنى داخل مربعه — اتجاهه نحو طريقه، وميل وإزاحة بسيطان ثابتان يكسران الاصطفاف الجامد فتختلف الأزقة بين البيوت
// File responsibility: how a building stands inside its tile — facing its road, with a small stable turn and shift that break rigid rows, so the
// alleys between houses vary
//
// بصري فقط: المبنى يبقى في مربعه، وقواعد البناء والحفظ لا تتأثر. / Visual only: the building stays in its tile; building rules and saves are untouched.

import type { Era } from '../assets/catalog';

/** أقصى ميل بالراديان، وأقصى إزاحة كنسبة من المربع / The largest turn in radians, and shift as a tile fraction */
const MAX_TURN = 0.085;
const MAX_SHIFT = 0.024;
/** القرية الأولى أكثر عفوية، والمدينة أحياؤها أنظم / The first village is the loosest; the city's quarters are more orderly */
const LOOSENESS: Record<Era, number> = { primitive: 1, settled: 0.8, transitional: 0.5, modern: 0.35 };
/** المباني التي تميل؛ أما الحقول والحظائر والأسواق والساحات فتبقى مستقيمة / The buildings that lean; fields, pens, markets and squares stay straight */
const LOOSE = /^(house|civic|development|bank|smithy|industry|storage-(materials|wood|stone|metal))/;

export interface Stance {
  /** الإزاحة كنسبة من المربع، والدوران / The shift as a tile fraction, and the turn */
  dx: number;
  dz: number;
  yaw: number;
}

/** رقم ثابت من نص / Stable number from text */
export function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** اتجاه أول ضلع من المربع عليه طريق، أو null / The direction of the tile's first side holding a road, or null */
export function roadSide(tile: { x: number; z: number }, roads: ReadonlySet<string>): number | null {
  const { x, z } = tile;
  const sides: [string, number][] = [[`h:${x},${z + 1}`, 0], [`v:${x + 1},${z}`, Math.PI / 2], [`h:${x},${z}`, Math.PI], [`v:${x},${z}`, -Math.PI / 2]];
  return sides.find(([edge]) => roads.has(edge))?.[1] ?? null;
}

/** وقفة ثابتة لكل مبنى من رقمه / A stable stance per building from its id */
export function stanceOf(style: string, uid: string, era: Era): Stance {
  if (!LOOSE.test(style)) return { dx: 0, dz: 0, yaw: 0 };
  const spread = (salt: string) => ((hash(uid + salt) % 1000) / 999 - 0.5) * 2 * LOOSENESS[era];
  return { dx: spread('x') * MAX_SHIFT, dz: spread('z') * MAX_SHIFT, yaw: spread('turn') * MAX_TURN };
}
