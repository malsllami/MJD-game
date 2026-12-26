// مسؤولية الملف: سلاح الجنود الظاهر بوحدات المتر — رمح في اليد وقوس وجعبة على الظهر؛ والجندي متجه نحو +z
// File responsibility: the soldiers' visible arms in metres — a spear in hand, and a bow and quiver on the back; the soldier faces +z

import { GOLD, lantern, pole, RED, WOOD_DARK, type Shape } from './oasis-shapes';

const STEEL = [0.78, 0.78, 0.76] as const;

/** رمح بسنان معدني وشريط أحمر، قائم بجانب اليد اليمنى / A spear with a metal head and a red band, upright by the right hand */
export const spear = (): Shape[] => [
  pole(0.42, 0.22, 2.1, 0.035),
  { kind: 'turned', x: 0.42, y: 2.08, z: 0.22, sides: 5, color: STEEL, profile: [[0, 0.03], [0.08, 0.09], [0.36, 0]] },
  { kind: 'turned', x: 0.42, y: 1.9, z: 0.22, sides: 6, color: RED, profile: [[0, 0.06], [0.14, 0.06]] },
];

/** عصا متطوع بفانوس معلق في أعلاها / A volunteer's staff with a lantern hung at its top */
export const staff = (): Shape[] => [
  pole(0.42, 0.22, 1.75, 0.035),
  { kind: 'block', x: 0.42, y: 1.7, z: 0.32, w: 0.05, h: 0.05, d: 0.26, color: WOOD_DARK, surface: 'wood' },
  lantern(0.42, 1.36, 0.43),
];

/** قوس مثني من ست قطع على الظهر، وجعبة سهام / A bent bow of six pieces on the back, and a quiver of arrows */
export function bow(): Shape[] {
  const [r, z] = [0.75, -0.24];
  const limbs = Array.from({ length: 6 }, (_, i): Shape => {
    const a = -1 + ((i + 0.5) / 6) * 2;
    return { kind: 'block', x: 0.42 - Math.cos(a) * r, y: 1.15 + Math.sin(a) * r - 0.14, z, w: 0.055, h: 0.28, d: 0.055, roll: -a, color: WOOD_DARK, surface: 'wood' };
  });
  return [
    ...limbs,
    { kind: 'turned', x: 0.12, y: 0.85, z: z - 0.03, sides: 7, color: RED, surface: 'wood', profile: [[0, 0.07], [0.6, 0.09]] },
    ...[-0.03, 0.03].map((o): Shape => ({ kind: 'turned', x: 0.12 + o, y: 1.44, z: z - 0.03, sides: 4, color: GOLD, profile: [[0, 0.02], [0.2, 0.03]] })),
  ];
}
