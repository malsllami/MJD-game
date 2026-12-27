// مسؤولية الملف: مجلس قصر الحكم من الداخل كأشكال — جدران نجدية بزخارف جصية، ونوافذ، وسقف خشب، ومفارش، وموقد القهوة
// File responsibility: the palace's council hall as shapes — Najdi walls with gypsum ornament, windows, a timber ceiling, rugs and the coffee hearth

import { banner, CREAM, DARK, GOLD, MUD, MUD_DARK, MUD_PALE, PLASTER, RED, WOOD, WOOD_DARK, type Rgb, type Shape } from './oasis-shapes';

export const HALL = { half: 5.8, back: -5.4, front: 7, height: 4.7 } as const;
/** وسط المجلس الذي يواجهه الجالسون / The hall's middle, which the seated face */
export const HEARTH = { x: 0, z: -0.7 } as const;

const INDIGO: Rgb = [0.16, 0.2, 0.32];
const EMBER: Rgb = [1.6, 0.6, 0.2];

/** صف مثلثات جصية على جدار؛ along محور الجدار / A row of gypsum triangles on a wall; along is the wall's axis */
function triangles(y: number, at: number, from: number, to: number, along: 'x' | 'z', size: number, color: Rgb = PLASTER): Shape[] {
  const n = Math.floor((to - from) / (size * 1.25));
  const step = (to - from) / n;
  return Array.from({ length: n }, (_, i): Shape => {
    const p = from + step * (i + 0.5);
    return { kind: 'plate', outline: 'triangle', x: along === 'x' ? p : at, y, z: along === 'x' ? at : p, yaw: along === 'x' ? 0 : Math.PI / 2, w: size, h: size, d: 0.07, color };
  });
}

/** نافذة عالية بإطار جصي؛ الضوء نفسه مادة أخرى / A high window with a gypsum frame; its light is another material */
const frame = (x: number, y: number, z: number, yaw: number, s: number): Shape[] => [
  { kind: 'plate', outline: 'arch', x, y: y - 0.12 * s, z, yaw, w: 1.24 * s, h: 1.9 * s, d: 0.1, color: PLASTER },
];
/** موضع كل نافذة واتجاهها / Each window's place and heading */
export const WINDOWS = [
  { x: -3.7, y: 2.25, z: HALL.back + 0.24, yaw: 0, s: 0.72 }, { x: 3.7, y: 2.25, z: HALL.back + 0.24, yaw: 0, s: 0.72 },
  { x: -HALL.half + 0.04, y: 2.25, z: -2.6, yaw: Math.PI / 2, s: 0.72 }, { x: HALL.half - 0.04, y: 2.25, z: -2.6, yaw: Math.PI / 2, s: 0.72 },
] as const;

/** رف تجويف في صدر المجلس عليه دلال القهوة / A niche in the hall's front wall with coffee pots on its shelves */
function hearthWall(): Shape[] {
  const z = HALL.back + 0.2;
  return [
    { kind: 'block', x: 0, y: 0, z, w: 2.9, h: 3.5, d: 0.3, color: PLASTER },
    ...[0.75, 1.55, 2.35].flatMap((y): Shape[] => [
      { kind: 'block', x: 0, y, z: z + 0.13, w: 2.3, h: 0.6, d: 0.1, color: MUD_DARK },
      { kind: 'block', x: 0, y: y - 0.05, z: z + 0.24, w: 2.44, h: 0.07, d: 0.3, color: WOOD, surface: 'wood' },
      ...[-0.85, -0.42, 0, 0.42, 0.85].map((x, i) => pot(x, y + 0.02, z + 0.26, 0.62 + ((i * 7 + y * 10) % 3) * 0.09)),
    ]),
    ...triangles(3.5, z, -1.4, 1.4, 'x', 0.3),
  ];
}

/** دلة قهوة / A coffee pot */
const pot = (x: number, y: number, z: number, s = 1): Shape => ({
  kind: 'turned', x, y, z, sides: 12, color: GOLD, profile: [[0, 0.2], [0.05, 0.24], [0.2, 0.22], [0.36, 0.1], [0.42, 0.11], [0.5, 0.15], [0.56, 0.08], [0.66, 0.025], [0.72, 0.035], [0.76, 0]].map(([h, r]) => [h * s, r * s] as const),
});

/** سجادة سدو بخطوط متوازية / A sadu rug with parallel bands */
function sadu(x: number, z: number, w: number, d: number, y: number): Shape[] {
  const bands: [number, Rgb][] = [[1, INDIGO], [0.95, RED], [0.72, CREAM], [0.69, INDIGO], [0.6, RED], [0.38, CREAM], [0.35, DARK], [0.28, RED]];
  return [
    ...bands.map(([k, color], i): Shape => ({ kind: 'block', x, y: y + i * 0.004, z, w: w * k, h: 0.012, d: i ? d - 0.16 : d, color, surface: 'thatch' })),
    ...[-0.82, 0.82].flatMap((side) => Array.from({ length: Math.floor(d / 0.42) }, (_, i): Shape => ({
      kind: 'block', x: x + (side * w) / 2, y: y + 0.036, z: z - d / 2 + 0.28 + i * 0.42, yaw: Math.PI / 4, w: 0.17, h: 0.006, d: 0.17, color: CREAM,
    }))),
  ];
}

/** مجلس واحد: مرتبة ومسند خلفي وتكأة / One seat: a mattress, a back cushion and an armrest; صورته نحو +z / facing +z */
export const SEAT: Shape[] = [
  { kind: 'block', x: 0, y: 0, z: 0, w: 1.72, h: 0.24, d: 1.25, round: 0.09, color: [0.55, 0.13, 0.1], surface: 'thatch' },
  ...[-0.66, -0.5, 0.5, 0.66].map((x): Shape => ({ kind: 'block', x, y: 0.005, z: 0, w: 0.06, h: 0.242, d: 1.262, round: 0.02, color: CREAM, surface: 'thatch' })),
  { kind: 'block', x: 0, y: 0.24, z: -0.62, w: 1.66, h: 0.62, d: 0.26, round: 0.1, tilt: -0.12, color: RED, surface: 'thatch' },
  ...[-0.55, 0, 0.55].map((x): Shape => ({ kind: 'plate', outline: 'triangle', x, y: 0.42, z: -0.49, tilt: -0.12, w: 0.24, h: 0.24, d: 0.02, color: CREAM })),
  { kind: 'block', x: 0.72, y: 0.24, z: 0.05, w: 0.3, h: 0.3, d: 0.6, round: 0.08, color: INDIGO, surface: 'thatch' },
];

export const HALL_SHAPES: Shape[] = (() => {
  const { half, back, front, height } = HALL;
  const depth = front - back;
  const mid = (front + back) / 2;
  const wall = (x: number, z: number, w: number, d: number): Shape[] => [
    { kind: 'block', x, y: 0, z, w, h: height, d, color: MUD },
    // وزرة داكنة تحمي أسفل الجدار / A dark dado at the wall's foot
    { kind: 'block', x, y: 0, z, w: w + 0.06, h: 0.95, d: d + 0.06, color: MUD_DARK },
    { kind: 'block', x, y: 0.95, z, w: w + 0.09, h: 0.07, d: d + 0.09, color: PLASTER },
    { kind: 'block', x, y: 3.72, z, w: w + 0.09, h: 0.07, d: d + 0.09, color: PLASTER },
  ];
  return [
    { kind: 'block', x: 0, y: -0.1, z: mid, w: half * 2 + 1, h: 0.1, d: depth, color: MUD_PALE, surface: 'stone' },
    ...wall(0, back, half * 2 + 0.8, 0.4),
    ...wall(-half - 0.2, mid, 0.4, depth), ...wall(half + 0.2, mid, 0.4, depth),
    ...[-half + 0.02, half - 0.02].flatMap((x) => [...triangles(3.8, x, back, front, 'z', 0.34), ...triangles(1.03, x, back, front, 'z', 0.16)]),
    ...triangles(3.8, back + 0.24, -half, half, 'x', 0.34),
    ...triangles(1.03, back + 0.24, -half, -1.5, 'x', 0.16), ...triangles(1.03, back + 0.24, 1.5, half, 'x', 0.16),
    ...WINDOWS.flatMap((w) => frame(w.x, w.y, w.z, w.yaw, w.s)),
    ...hearthWall(),
    ...banner(-2.25, back + 0.5, 3.3), ...banner(2.25, back + 0.5, 3.3),
    // السقف: جذوع أثل فوقها سعف / The ceiling: tamarisk trunks under palm matting
    { kind: 'block', x: 0, y: height, z: mid, w: half * 2 + 1, h: 0.1, d: depth, color: [0.66, 0.5, 0.3], surface: 'thatch' },
    ...Array.from({ length: 13 }, (_, i): Shape => ({ kind: 'turned', x: -half, y: height - 0.12, z: back + 0.7 + i * 0.62, roll: -Math.PI / 2, sides: 8, color: i % 2 ? WOOD : WOOD_DARK, surface: 'wood', profile: [[0, 0.11], [half * 2, 0.1]] })),
    // عمودان جصيان في ركني الصدر / Two gypsum columns at the far corners
    ...[-1, 1].flatMap((s): Shape[] => [
      { kind: 'turned', x: s * 5.1, y: 0, z: back + 1, sides: 16, color: PLASTER, profile: [[0, 0.36], [0.25, 0.36], [0.3, 0.26], [3.7, 0.24], [3.95, 0.4], [4.6, 0.46]] },
    ]),
    ...sadu(0, 0.1, 5, 6.2, 0),
    // الموقد: حوض حجري فيه جمر ودلال وفناجين / The hearth: a stone basin with embers, pots and cups
    { kind: 'block', x: HEARTH.x, y: 0.04, z: HEARTH.z, w: 1.7, h: 0.17, d: 0.95, round: 0.07, color: [0.62, 0.56, 0.49], surface: 'stone' },
    { kind: 'block', x: HEARTH.x, y: 0.16, z: HEARTH.z, w: 1.44, h: 0.06, d: 0.7, round: 0.05, color: DARK },
    ...Array.from({ length: 16 }, (_, i): Shape => ({ kind: 'block', x: HEARTH.x - 0.5 + (i % 6) * 0.2, y: 0.2, z: HEARTH.z - 0.18 + Math.floor(i / 6) * 0.17, yaw: i * 1.3, w: 0.13, h: 0.07, d: 0.1, color: i % 3 ? EMBER : DARK })),
    pot(-0.42, 0.22, HEARTH.z, 1), pot(0.05, 0.22, HEARTH.z - 0.04, 0.8), pot(0.46, 0.22, HEARTH.z + 0.02, 0.66),
    { kind: 'turned', x: 0.2, y: 0.05, z: HEARTH.z + 1.05, sides: 20, color: GOLD, profile: [[0, 0.3], [0.03, 0.42], [0.06, 0.43], [0.04, 0.38], [0.04, 0]] },
    ...[[0.05, 0], [0.3, 0.12], [0.34, -0.12], [0.12, -0.17]].map(([x, z]): Shape => ({ kind: 'turned', x: x + 0.02, y: 0.09, z: HEARTH.z + 1.05 + z, sides: 10, color: PLASTER, profile: [[0, 0.03], [0.09, 0.06], [0.08, 0.05], [0.02, 0]] })),
  ];
})();
