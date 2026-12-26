// مسؤولية الملف: السوق المركزي — ممر تجاري بين صفين: سوق غذاء على جانب، وورشتا حداد ونجار على الآخر؛ ينمو مع مستوى المبنى داخل مربعه
// File responsibility: the central market — a trading lane between two rows: a food market on one side, a smith's and a carpenter's workshop on the other; it grows with the building's level inside its tile
//
// الورش شكلية لا تنتج شيئًا. البضائع تُجمع والمصاريع تُغلق ليلًا كطبقتين منفصلتين. / The workshops are only visual. Goods are taken in and shutters closed at night, as two separate layers.

import {
  basket, boulder, CREAM, crate, DARK, GOLD, jar, lantern, LEAF, log, MUD, MUD_DARK, MUD_PALE, MUD_RED, PLASTER, pole, rail, RED, room, scatter, STONE, TEAL, THATCH, tuft, WHEAT, WOOD, WOOD_DARK,
  type Manner, type Rgb, type Shape,
} from './oasis-shapes';

export interface MarketLayers {
  base: Shape[];
  walls: Shape[];
  upper: Shape[];
  panes: Shape[];
  goods: Shape[];
  shutters: Shape[];
}

/** وسط صف المحلات عن محور الممر، وعمق المحل، وواجهته نحو الممر / A row's middle from the lane's axis, a shop's depth, and its face on the lane */
const ROW = 3;
const DEPTH = 2.5;
const FACE = ROW - DEPTH / 2;
const DATES: Rgb = [0.42, 0.22, 0.12];
const IRON: Rgb = [0.3, 0.3, 0.33];
const COAL: Rgb = [1, 0.42, 0.12];

type Food = 'dates' | 'grain' | 'crops' | 'animal';
const FOODS: Food[] = ['dates', 'grain', 'crops', 'animal'];
const AWNINGS: Record<Food, [Rgb, Rgb]> = { dates: [RED, CREAM], grain: [GOLD, CREAM], crops: [TEAL, CREAM], animal: [[0.5, 0.34, 0.22], [0.86, 0.76, 0.58]] };
const MUDS: Rgb[] = [MUD, MUD_PALE, MUD_RED];

/** بضاعة كل محل على مصطبته؛ x نحو الممر / Each shop's goods on its counter; x points to the lane */
function wares(food: Food, x: number, z: number, w: number): Shape[] {
  const at = [-0.32, 0, 0.32].map((o) => z + o * w);
  switch (food) {
    case 'dates':
      return [...at.flatMap((q, i) => basket(x, q, i === 1 ? [0.62, 0.36, 0.14] : DATES, 0.78, 0.62)), jar(x, z + w * 0.46, 0.5, 0.62)];
    case 'grain':
      // أكياس حبوب مفتوحة / Open grain sacks
      return at.map((q, i): Shape => ({ kind: 'turned', x, y: i === 1 ? 0.62 : 0, z: q, sides: 8, color: i === 1 ? WHEAT : CREAM, profile: [[0, 0.24], [0.3, 0.32], [0.55, 0.26], [0.62, 0.3], [0.62, 0]] }));
    case 'crops':
      return [...at.flatMap((q, i) => basket(x, q, [LEAF, RED, GOLD][i], 0.76, 0.62)), tuft(x, z + w * 0.44, 1, 0.2, 7, LEAF)];
    default:
      // جرار سمن ولبن، وصوف معلّق / Jars of ghee and milk, and hanging wool
      return [jar(x, at[0], 0.7, 0.62), jar(x, at[1], 0.55, 0.62), ...at.slice(1).map((q): Shape => ({ kind: 'block', x: x - Math.sign(x) * 0.05, y: 1.35, z: q + 0.2, w: 0.12, h: 0.55, d: 0.42, round: 0.05, color: CREAM }))];
  }
}

/**
 * محل طيني يفتح على الممر: غرفة بفتحة ومصطبة ومظلة، ومصراع خشبي لليل. side جهة الصف (-1 أو 1)، وwalled يبني جدرانه
 * A mud shop opening on the lane: a room with an opening, a counter and an awning, and a timber shutter for the night. side is the row (-1 or 1); walled builds its walls
 */
function shop(out: MarketLayers, manner: Manner, side: number, z: number, w: number, h: number, food: Food, i: number, walled = true): void {
  const face = side * FACE;
  const yaw = -side * Math.PI / 2;
  const wide = w * 0.72;
  if (walled) out.walls.push(...room(manner, { x: side * ROW, z, w: DEPTH, h, d: w - 0.08, color: MUDS[i % MUDS.length] }));
  out.walls.push({ kind: 'block', x: face, y: 0.2, z, w: 0.1, h: 1.75, d: wide, color: DARK });
  out.walls.push({ kind: 'block', x: face - side * 0.02, y: 1.95, z, w: 0.2, h: 0.2, d: wide + 0.4, color: manner === 'najdi' ? PLASTER : WOOD_DARK, ...(manner === 'najdi' ? {} : { surface: 'wood' as const }) });
  out.walls.push({ kind: 'block', x: face - side * 0.3, y: 0, z, w: 0.6, h: 0.62, d: wide, round: 0.06, color: MUD_DARK });
  const [color, stripe] = AWNINGS[food];
  out.goods.push({ kind: 'cloth', x: face - side * 0.42, y: 2.3, z, yaw, w: wide + 0.3, d: 0.95, drop: 0.35, sag: 0.08, color, stripe }, ...wares(food, face - side * 0.32, z, wide));
  out.shutters.push(...shutter(face - side * 0.07, z, wide));
}

/** مصراعان خشبيان بعارضتين / A pair of timber shutters with two battens */
const shutter = (x: number, z: number, w: number): Shape[] => [
  { kind: 'block', x, y: 0.62, z, w: 0.1, h: 1.35, d: w, color: WOOD, surface: 'wood' },
  ...[0.85, 1.6].map((y): Shape => ({ kind: 'block', x, y, z, w: 0.16, h: 0.12, d: w * 0.94, color: WOOD_DARK, surface: 'wood' })),
];

/** سقيفة ورشة: ظهر من طين وسقف سعف على جذعين، مفتوحة على الممر / A workshop shed: a mud back and a thatch roof on two trunks, open to the lane */
function shed(out: MarketLayers, manner: Manner, side: number, z: number, w: number, h: number): void {
  out.walls.push({ kind: 'block', x: side * (ROW + DEPTH / 2 - 0.15), y: 0, z, w: 0.36, h, d: w - 0.1, round: 0.12, batter: 0.03, color: MUD_DARK });
  if (manner === 'najdi') out.walls.push(...[-1, 1].map((s): Shape => ({ kind: 'block', x: side * (ROW + 0.35), y: 0, z: z + s * (w / 2 - 0.16), w: DEPTH - 0.9, h: h * 0.96, d: 0.26, color: MUD })));
  out.walls.push(...[-1, 1].map((s) => pole(side * (FACE + 0.12), z + s * (w / 2 - 0.2), h - 0.1, 0.1)), rail(side * (FACE + 0.12), h - 0.08, z, w - 0.1, false, 0.08));
  out.upper.push({ kind: 'block', x: side * (ROW + 0.02), y: h - 0.02, z, w: DEPTH + 0.35, h: 0.24, d: w, round: 0.2, roll: side * 0.05, color: THATCH, surface: 'thatch' });
}

/** ورشة الحداد: كور بفتحة جمر، وسندان على جذع، وحوض ماء / The smith's shop: a forge with a glowing mouth, an anvil on a stump and a quenching tub */
function smith(out: MarketLayers, manner: Manner, side: number, z: number, w: number, h: number): void {
  shed(out, manner, side, z, w, h);
  const x = side * (ROW + 0.45);
  out.walls.push(
    { kind: 'turned', x, y: 0, z: z - w * 0.2, sides: 9, color: MUD_RED, profile: [[0, 0.62], [0.7, 0.6], [1.15, 0.36], [1.5, 0.22], [h + 0.5, 0.18], [h + 0.5, 0.1]] },
    { kind: 'block', x: x - side * 0.56, y: 0.34, z: z - w * 0.2, w: 0.14, h: 0.36, d: 0.46, color: COAL },
    { kind: 'turned', x: side * (FACE + 0.55), y: 0, z: z + w * 0.17, sides: 8, color: WOOD_DARK, surface: 'wood', profile: [[0, 0.24], [0.52, 0.22], [0.52, 0]] },
    { kind: 'block', x: side * (FACE + 0.55), y: 0.52, z: z + w * 0.17, w: 0.3, h: 0.24, d: 0.72, color: IRON },
    { kind: 'turned', x: side * (ROW + 0.55), y: 0, z: z + w * 0.3, sides: 9, color: WOOD, surface: 'wood', profile: [[0, 0.3], [0.5, 0.34], [0.5, 0.26], [0.4, 0]] },
  );
  // أدوات معلقة على الجدار الخلفي / Tools hanging on the back wall
  out.goods.push(...[-0.2, 0.05, 0.3].map((o, i): Shape => ({ kind: 'block', x: side * (ROW + DEPTH / 2 - 0.38), y: 1.05 + (i % 2) * 0.15, z: z + o * w, w: 0.08, h: 0.7, d: 0.14, color: i === 1 ? WOOD : IRON })));
}

/** ورشة النجار: طاولة عليها لوح ومنشار، وألواح مسنودة، وجذوع / The carpenter's shop: a bench with a plank and saw, leaning boards, and logs */
function carpenter(out: MarketLayers, manner: Manner, side: number, z: number, w: number, h: number): void {
  shed(out, manner, side, z, w, h);
  const x = side * (ROW - 0.35);
  out.walls.push(
    { kind: 'block', x, y: 0.72, z, w: 0.85, h: 0.12, d: w * 0.66, color: WOOD, surface: 'wood' },
    ...[-1, 1].map((s): Shape => ({ kind: 'block', x, y: 0, z: z + s * w * 0.26, w: 0.7, h: 0.72, d: 0.14, color: WOOD_DARK, surface: 'wood' })),
    ...[0, 1, 2].map((i): Shape => ({ kind: 'block', x: side * (ROW + 0.78), y: 0, z: z - w * 0.3 + i * 0.34, w: 0.09, h: 1.7 - i * 0.18, d: 0.27, roll: side * 0.16, color: [0.66 - i * 0.05, 0.46 - i * 0.04, 0.28], surface: 'wood' })),
  );
  out.goods.push({ kind: 'block', x, y: 0.84, z: z + 0.1, w: 0.3, h: 0.07, d: w * 0.74, color: THATCH, surface: 'wood' }, { kind: 'block', x: x - side * 0.26, y: 0.84, z: z - 0.3, w: 0.06, h: 0.16, d: 0.6, color: IRON }, crate(side * (ROW + 0.55), z + w * 0.3, 0.6));
}

/** لفائف سعف وقماش فوق الممر، متباعدة فتترك ضوءًا بينها / Thatch and cloth strips over the lane, spaced to let light through */
function laneShade(manner: Manner, spots: number[], h: number): Shape[] {
  return spots.flatMap((z, i): Shape[] => [
    rail(0, h, z - 0.55, FACE * 2 + 0.3, true, 0.06), rail(0, h, z + 0.55, FACE * 2 + 0.3, true, 0.06),
    i % 2 && manner === 'najdi'
      ? { kind: 'block', x: 0, y: h + 0.04, z, w: FACE * 2 - 0.1, h: 0.05, d: 1.3, color: RED }
      : { kind: 'block', x: 0, y: h + 0.02, z, w: FACE * 2 + 0.1, h: 0.13, d: 1.35, round: 0.1, color: THATCH, surface: 'thatch' },
  ]);
}

/**
 * سوق بمرحلته (0 مستوطنة، 1 قرية، 2 نجدي)؛ mirrored يبدّل الجانبين وترتيب المحلات فلا يتطابق سوقان متجاوران
 * A market at its step (0 settlement, 1 village, 2 Najdi); mirrored swaps the sides and shop order so neighbouring markets differ
 */
export function centralMarket(manner: Manner, step: 0 | 1 | 2, mirrored: boolean): MarketLayers {
  const food = mirrored ? 1 : -1;
  const out: MarketLayers = { base: [], walls: [], upper: [], panes: [], goods: [], shutters: [] };
  const h = [2.45, 2.8, 3.3][step];
  const paved = step > 0;
  out.base.push(
    { kind: 'block', x: 0, y: 0, z: 0, w: 8.8, h: 0.1, d: 8.6, round: 0.6, color: MUD_DARK },
    // أرض الممر تمتد من الطريق إلى آخر السوق / The lane's floor runs from the road to the market's end
    { kind: 'block', x: 0, y: 0.02, z: 0.1, w: FACE * 2 - 0.2, h: 0.11, d: 8.7, color: paved ? [1, 0.86, 0.64] : [0.95, 0.76, 0.52], ...(paved ? { surface: 'stone' as const } : {}) },
  );

  // سوق الغذاء: محلان، ثم ثلاثة، ثم أربعة / The food market: two shops, then three, then four
  const count = step + 2;
  const width = Math.min(2.8, 8.2 / count);
  const order = mirrored ? [2, 0, 3, 1] : [0, 1, 2, 3];
  // النجدي مبنى واحد لصف الغذاء كله / The Najdi one is a single building for the whole food row
  const single = step === 2;
  if (single) out.walls.push(...room(manner, { x: food * ROW, z: 0, w: DEPTH, h, d: count * width - 0.08 }));
  for (let i = 0; i < count; i++) {
    const z = (i - (count - 1) / 2) * width;
    shop(out, manner, food, z, width, h + (i % 2 ? 0 : 0.25), FOODS[order[i]], i + (mirrored ? 1 : 0), !single);
    if (step === 0) out.goods.push(...basket(food * (FACE - 0.75), z + 0.9, i ? GOLD : LEAF, 0.7));
  }

  // سوق الحرف / The crafts market
  const bay = [2.8, 3, 2.7][step];
  const first = step === 2 ? -2.75 : -bay / 2 - 0.05;
  const second = step === 2 ? 0 : bay / 2 + 0.05;
  (mirrored ? carpenter : smith)(out, manner, -food, first, bay, h - 0.1);
  (mirrored ? smith : carpenter)(out, manner, -food, second, bay, h - 0.1);
  if (step === 1) out.walls.push(log(-food * ROW - 0.7, 0, -3.6, 1.5, 0.2), log(-food * ROW - 0.6, 0.36, -3.6, 1.3, 0.18));
  if (step === 2) {
    // محل المصنوعات في صدر السوق، وغرفة علوية فوقه / The finished goods' shop at the front, with an upper room over it
    shop(out, manner, -food, 2.75, bay, h, 'animal', 2);
    out.upper.push(...room(manner, { x: -food * ROW, y: h - 0.45, z: 2.75, w: 2.1, h: 2.2, d: 2.2 }));
    // قوس المدخل على أول الممر / The entrance arch at the head of the lane
    out.upper.push(...[-1, 1].map((s): Shape => ({ kind: 'block', x: s * (FACE - 0.1), y: 0, z: 4.15, w: 0.5, h: 3, d: 0.4, color: MUD })), { kind: 'block', x: 0, y: 2.7, z: 4.15, w: FACE * 2 + 0.3, h: 0.6, d: 0.42, color: MUD }, ...[-1, -0.35, 0.35, 1].map((x): Shape => ({ kind: 'plate', outline: 'triangle', x: x * 1.2, y: 2.82, z: 4.38, w: 0.34, h: 0.34, d: 0.08, color: PLASTER })));
  }

  // الممر: ظل متقطع وفوانيس، وبسطة في وسطه / The lane: broken shade and lanterns, and a mat in its middle
  out.upper.push(...laneShade(manner, [[-1.6], [-2.4, 0.9], [-2.6, 1.1]][step], h - 0.12));
  const lamps = [[1.6], [-0.8, 2.6], [-1.5, 0.85, 3.2]][step];
  out.panes.push(...lamps.map((z) => lantern(0, h - 0.62, z)));
  out.upper.push(...lamps.map((z) => rail(0, h - 0.2, z, FACE * 2 + 0.2, true, 0.04)));
  out.goods.push(jar(0.5 * food, -3.6, 0.8), jar(0.15 * food, -3.85, 0.6), ...(step ? [boulder(-0.55 * food, -3.8, 0.2, 4, STONE)] : []));
  return out;
}

/** أنواع أكشاك سوق البوابة / The gate market's stall kinds */
export type StallKind = 'crops' | 'dates' | 'animal' | 'tools';
export const STALL_KINDS: StallKind[] = ['crops', 'dates', 'animal', 'tools'];

/** الطاولة أمام المظلة لا تحتها، فتُرى البضاعة والبائع من أعلى؛ وسطها وارتفاع سطحها / The table stands before the shade, not under it, so goods and vendor are seen from above; its middle and top height */
const TABLE = 1.5;
const TOP = 0.74;
/** هيكل كشك بدائي يبقى ليلًا: أربعة جذوع مائلة قليلًا وطاولة / A primitive stall's frame that stays at night: four slightly crooked trunks and a table */
export const STALL_FRAME: Shape[] = [
  ...[[-1.25, -1.35, 2.1], [1.2, -1.4, 2.2], [-1.2, 0.2, 1.9], [1.25, 0.15, 1.85]].map(([x, z, h], i): Shape => ({ ...pole(x, z, h, 0.08), roll: (scatter(i) - 0.5) * 0.12, tilt: (scatter(i + 5) - 0.5) * 0.1 })),
  { kind: 'block', x: 0, y: TOP - 0.1, z: TABLE, w: 2.7, h: 0.1, d: 0.95, color: WOOD, surface: 'wood' },
  ...[-1.15, 1.15].map((x): Shape => ({ kind: 'block', x, y: 0, z: TABLE, w: 0.12, h: TOP - 0.1, d: 0.7, color: WOOD_DARK, surface: 'wood' })),
];
/** ليلًا: السعف ملفوف على الطاولة / At night: the thatch rolled up on the table */
export const STALL_PACKED: Shape[] = [{ kind: 'turned', x: -1, y: TOP + 0.2, z: TABLE, roll: -Math.PI / 2, sides: 8, color: THATCH, surface: 'thatch', profile: [[0, 0], [0.001, 0.2], [2, 0.2], [2.001, 0]] }];

/** نهارًا: مظلة سعف وبضاعة الكشك أمامه وعلى طاولته / By day: a thatch shade with the stall's goods before it and on its table */
export function stallOpen(kind: StallKind): Shape[] {
  const { goods, cloth } = stallLook(kind);
  // سعف في الخلف وقماش مخطط بلون النوع في الأمام، فيُعرف الكشك من بعيد / Thatch behind and striped cloth in the kind's colour in front, so a stall reads from afar
  return [
    { kind: 'block', x: 0, y: 2.02, z: -1.05, w: 3.1, h: 0.18, d: 1.3, round: 0.25, tilt: 0.09, color: THATCH, surface: 'thatch' },
    { kind: 'cloth', x: 0, y: 2.16, z: 0.05, w: 3.2, d: 1.1, drop: 0.3, sag: 0.08, color: cloth, stripe: CREAM },
    ...goods,
  ];
}

/** بضاعة ملونة فوق الطاولة، وفائضها على الأرض بجانبها / Colourful goods on the table, with the surplus on the ground beside it */
function stallLook(kind: StallKind): { goods: Shape[]; cloth: Rgb } {
  const heap = (x: number, fill: Rgb, z = TABLE, s = 1.05): Shape[] => basket(x, z, fill, s, TOP);
  // كيس مفتوح يفيض بما فيه / An open sack brimming with its contents
  const sack = (x: number, z: number, fill: Rgb): Shape[] => [
    { kind: 'turned', x, y: 0, z, sides: 8, color: CREAM, profile: [[0, 0.3], [0.3, 0.38], [0.6, 0.3], [0.62, 0.24]] },
    { kind: 'turned', x, y: 0.58, z, sides: 8, color: fill, profile: [[0, 0.28], [0.12, 0.17], [0.18, 0]] },
  ];
  switch (kind) {
    case 'crops':
      return { cloth: TEAL, goods: [...heap(-0.95, LEAF), ...heap(-0.32, RED), ...heap(0.32, GOLD), ...heap(0.95, LEAF), ...sack(-1.85, 1.3, WHEAT), ...sack(1.85, 1.1, WHEAT), tuft(1.75, 1.8, 0.7, 0.3, 9, LEAF)] };
    case 'dates':
      return { cloth: RED, goods: [...heap(-0.95, DATES), ...heap(-0.32, [0.66, 0.36, 0.12]), ...heap(0.32, DATES), ...heap(0.95, GOLD), ...basket(-1.85, 1.35, DATES, 1.3), jar(1.8, 1.45, 0.95), jar(1.7, 0.9, 0.7)] };
    case 'animal':
      return { cloth: GOLD, goods: [
        jar(-1.05, TABLE, 0.62, TOP), jar(-0.62, TABLE + 0.1, 0.5, TOP),
        // أقراص جبن، ثم جزز صوف / Rounds of cheese, then fleeces
        ...[-0.1, 0.22].map((x, k): Shape => ({ kind: 'turned', x, y: TOP, z: TABLE + (k ? 0.2 : -0.15), sides: 10, color: [0.95, 0.82, 0.45], profile: [[0, 0.17], [0.14, 0.17], [0.14, 0]] })),
        ...[0.65, 1.08].map((x): Shape => ({ kind: 'block', x, y: TOP, z: TABLE, w: 0.4, h: 0.3, d: 0.66, round: 0.14, color: CREAM })),
        { kind: 'block', x: -1.85, y: 0.02, z: 1.5, w: 0.8, h: 0.09, d: 1, round: 0.2, color: [0.45, 0.3, 0.2] }, jar(1.8, 1.4, 1),
      ] };
    default:
      return { cloth: [0.24, 0.32, 0.55], goods: [
        ...[-1.1, -0.8, -0.5, -0.2].map((x, k): Shape => ({ kind: 'block', x, y: TOP, z: TABLE, w: 0.13, h: 0.09, d: 0.75, yaw: k * 0.12 - 0.18, color: k % 2 ? WOOD : IRON })),
        ...[0.25, 0.62].map((x): Shape => ({ kind: 'turned', x, y: TOP, z: TABLE, sides: 9, color: [0.72, 0.42, 0.2], profile: [[0, 0.12], [0.16, 0.2], [0.3, 0.13], [0.32, 0.17], [0.32, 0]] })),
        crate(1.08, TABLE, 0.42, TOP), crate(-1.85, 1.4, 0.7), ...basket(1.8, 1.3, THATCH, 1.1),
        ...[-1.95, -1.75, -1.55].map((x): Shape => ({ kind: 'block', x, y: 0, z: 0.75, w: 0.09, h: 1.5, d: 0.09, tilt: -0.2, color: WOOD, surface: 'wood' })),
      ] };
  }
}

/** نقطة انتظار القوافل: مربط ومعلف وماء / The caravans' waiting place: a hitching rail, fodder and water */
export const WAITING_PLACE: Shape[] = [
  pole(-1.4, 0, 1.15), pole(1.4, 0, 1.15), rail(0, 0.95, 0, 3.1, true),
  { kind: 'block', x: -0.6, y: 0, z: 0.95, w: 1.5, h: 0.42, d: 0.55, color: WOOD, surface: 'wood' }, { kind: 'block', x: -0.6, y: 0.4, z: 0.95, w: 1.35, h: 0.12, d: 0.42, color: THATCH, surface: 'thatch' },
  { kind: 'block', x: 1.1, y: 0, z: 0.95, w: 1.1, h: 0.4, d: 0.6, color: STONE, surface: 'stone' }, { kind: 'block', x: 1.1, y: 0.36, z: 0.95, w: 0.9, h: 0.06, d: 0.42, color: [0.3, 0.45, 0.42] },
];
