// مسؤولية الملف: مفردات عمارة الواحة كبيانات — أشكال أولية (غرفة طين، كتلة، أسطوانة، قماش، نخلة...) وما يُركَّب منها: أبواب
// ونوافذ وشرفات ومظلات وجرار. لا رسم هنا؛ shape-geometry يحوّلها إلى رؤوس ومثلثات
// File responsibility: the oasis architecture vocabulary as data — primitive shapes (mud room, block, cylinder, cloth, palm...) and what is
// composed from them: doors, windows, parapets, awnings and jars. No drawing here; shape-geometry turns them into vertices and triangles
//
// الوحدات بالمتر، وواجهة المبنى نحو +z، و y أسفل الشكل. / Units are metres, a building's front faces +z, and y is a shape's bottom.

export type Rgb = readonly [number, number, number];
/** نقش السطح في الخامة المشتركة / The surface pattern in the shared texture */
export type Surface = 'mud' | 'thatch' | 'stone' | 'wood';

interface Placed {
  x: number;
  y: number;
  z: number;
  /** دوران حول الرأسي، ثم ميل حول x، ثم حول z / Turn about the vertical, tilt about x, roll about z */
  yaw?: number;
  tilt?: number;
  roll?: number;
  color: Rgb;
  surface?: Surface;
}

export type Shape =
  /** غرفة طين: جدران مائلة قليلًا بزوايا مستديرة وسترة سميكة حول سطح غائر / A mud room: slightly battered walls, rounded corners and a thick parapet around a sunken roof */
  | (Placed & { kind: 'room'; w: number; h: number; d: number; round: number; batter: number; parapet: number; roof: Rgb })
  /** كتلة بحواف حادة أو مستديرة / A block with sharp or rounded edges */
  | (Placed & { kind: 'block'; w: number; h: number; d: number; round?: number; batter?: number })
  /** جسم دوّار: نصف القطر عند كل ارتفاع / A turned body: the radius at each height */
  | (Placed & { kind: 'turned'; profile: readonly (readonly [number, number])[]; sides: number; squash?: number })
  /** لوح بمقطع مدبب أو مقوس (شرفة، مثلث زخرفة، قوس) / A plate with a pointed or arched outline (merlon, motif, arch) */
  | (Placed & { kind: 'plate'; w: number; h: number; d: number; outline: 'triangle' | 'merlon' | 'arch' })
  /** قماش مرتخٍ بخطوط، y ارتفاع حافته الخلفية وdrop هبوط الأمامية / Sagging striped cloth; y is its back edge, drop how far the front falls */
  | (Placed & { kind: 'cloth'; w: number; d: number; drop: number; sag: number; stripe?: Rgb })
  /** خصلة أوراق: زرع أو قصب أو شجيرة / A tuft of blades: crop, reed or shrub */
  | (Placed & { kind: 'tuft'; h: number; spread: number; blades: number })
  | (Placed & { kind: 'palm'; h: number; fronds: number; leaflets: number });

// ===== الألوان / Colours =====

export const MUD: Rgb = [0.86, 0.66, 0.45];
/** تفاوت طين البيوت: أفتح قشّي، وأدفأ مائل للحمرة / Houses' mud varies: a paler straw tone and a warmer reddish one */
export const MUD_PALE: Rgb = [0.95, 0.77, 0.55];
export const MUD_RED: Rgb = [0.84, 0.59, 0.4];
export const MUD_DARK: Rgb = [0.75, 0.55, 0.36];
export const MUD_ROOF: Rgb = [0.94, 0.77, 0.56];
export const PLASTER: Rgb = [1.12, 1.06, 0.95];
export const STONE: Rgb = [0.82, 0.76, 0.67];
export const ROCK: Rgb = [0.74, 0.65, 0.54];
export const WOOD: Rgb = [0.5, 0.33, 0.2];
export const WOOD_DARK: Rgb = [0.34, 0.22, 0.13];
export const THATCH: Rgb = [0.92, 0.75, 0.44];
export const DARK: Rgb = [0.16, 0.11, 0.08];
export const RED: Rgb = [0.72, 0.18, 0.13];
export const CREAM: Rgb = [1.02, 0.93, 0.76];
export const GOLD: Rgb = [0.95, 0.72, 0.24];
export const LEAF: Rgb = [0.4, 0.58, 0.22];
export const LEAF_DRY: Rgb = [0.62, 0.62, 0.32];
export const REED: Rgb = [0.5, 0.64, 0.28];
export const WHEAT: Rgb = [0.98, 0.78, 0.32];
export const TEAL: Rgb = [0.24, 0.46, 0.44];

/** رقم شبه عشوائي ثابت من 0 إلى 1 / A stable pseudo-random number from 0 to 1 */
export const scatter = (n: number): number => {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};

// ===== العمارة / Architecture =====

/** طراز البناء: طين بسيط، أو نجدي بشرفات وزخارف جصية بيضاء / Building manner: plain mud, or Najdi with white plaster merlons and motifs */
export type Manner = 'oasis' | 'najdi';

export interface RoomSpec {
  x?: number;
  y?: number;
  z?: number;
  w: number;
  h: number;
  d: number;
  color?: Rgb;
}

/** غرفة بطرازها: السترة المستديرة في الواحة، والشرفات البيضاء وشريط المثلثات في النجدي / A room in its manner: a soft parapet, or white merlons and a triangle band */
export function room(manner: Manner, s: RoomSpec): Shape[] {
  const { x = 0, y = 0, z = 0, w, h, d, color = MUD } = s;
  const najdi = manner === 'najdi';
  const batter = h * (najdi ? 0.045 : 0.03);
  const out: Shape[] = [{ kind: 'room', x, y, z, w, h, d, color, roof: MUD_ROOF, round: najdi ? 0.18 : 0.5, batter, parapet: najdi ? 0.4 : 0.55 }];
  if (najdi) out.push(...crown(x, y + h, z, w - batter * 2, d - batter * 2), ...triangleBand(x, y + h - 0.95, z, w - batter * 1.7, d - batter * 1.7));
  return out;
}

/** أضلاع مستطيل: موضع كل نقطة على طوله واتجاهها للخارج / A rectangle's sides: evenly spaced spots facing outward */
function around(w: number, d: number, step: number): { x: number; z: number; yaw: number }[] {
  const out: { x: number; z: number; yaw: number }[] = [];
  const nx = Math.max(2, Math.round(w / step));
  const nz = Math.max(2, Math.round(d / step));
  for (let i = 0; i < nx; i++) for (const s of [-1, 1]) out.push({ x: ((i + 0.5) / nx - 0.5) * w, z: (s * d) / 2, yaw: s > 0 ? 0 : Math.PI });
  for (let i = 0; i < nz; i++) for (const s of [-1, 1]) out.push({ x: (s * w) / 2, z: ((i + 0.5) / nz - 0.5) * d, yaw: (s * Math.PI) / 2 });
  return out;
}

/** تاج من الشرفات البيضاء على حافة السطح / A crown of white merlons along the roof edge */
export function crown(x: number, y: number, z: number, w: number, d: number, size = 0.55): Shape[] {
  return around(w - 0.34, d - 0.34, size * 1.35).map((p) => ({ kind: 'plate', outline: 'merlon', x: x + p.x, y: y - 0.04, z: z + p.z, yaw: p.yaw, w: size, h: size * 1.05, d: 0.24, color: PLASTER }));
}

/** شريط مثلثات بيضاء تحت السترة / A band of white triangles below the parapet */
export function triangleBand(x: number, y: number, z: number, w: number, d: number, size = 0.34): Shape[] {
  return around(w, d, size * 1.9).map((p) => ({ kind: 'plate', outline: 'triangle', x: x + p.x, y, z: z + p.z, yaw: p.yaw, w: size, h: size, d: 0.08, color: PLASTER }));
}

/** ألوان شرائط الأبواب النجدية، تختلف من بيت لآخر / The Najdi doors' band colours, differing from house to house */
const DOOR_BANDS: Rgb[][] = [[RED, GOLD, RED], [TEAL, CREAM, TEAL], [GOLD, RED, GOLD]];

/**
 * باب خشبي بعتبة علوية، وبإطار جصي مقوس في النجدي؛ look يغيّر زخرفته: سادة، أو بشرائط ملونة، أو بمصراعين
 * A timber door with a lintel, in an arched plaster frame when Najdi; look changes its decoration: plain, painted bands, or two leaves
 */
export function door(manner: Manner, x: number, z: number, yaw = 0, w = 1.15, h = 2.05, look = 0): Shape[] {
  const nx = Math.sin(yaw);
  const nz = Math.cos(yaw);
  const bands = DOOR_BANDS[look % DOOR_BANDS.length];
  if (manner === 'najdi') {
    return [
      { kind: 'plate', outline: 'arch', x, y: 0, z, yaw, w: w + 0.6, h: h + 0.6, d: 0.22, color: PLASTER },
      { kind: 'plate', outline: 'arch', x: x + nx * 0.07, y: 0, z: z + nz * 0.07, yaw, w, h: h + 0.12, d: 0.22, color: WOOD, surface: 'wood' },
      // شرائط ملونة كأبواب نجد القديمة / Painted bands as on old Najdi doors
      ...[0.55, 1.05, 1.5].map((y, i): Shape => ({ kind: 'block', x: x + nx * 0.09, y, z: z + nz * 0.09, yaw, w: w * 0.78, h: 0.11, d: 0.22, color: bands[i] })),
    ];
  }
  const detail: Shape[][] = [
    [],
    [0.5, 1.45].map((y) => ({ kind: 'block', x: x + nx * 0.03, y, z: z + nz * 0.03, yaw, w: w * 0.86, h: 0.1, d: 0.24, color: bands[0] })),
    [{ kind: 'block', x: x + nx * 0.03, y: 0.05, z: z + nz * 0.03, yaw, w: 0.06, h: h - 0.1, d: 0.24, color: DARK }],
  ];
  return [
    ...detail[look % detail.length],
    { kind: 'block', x, y: 0, z, yaw, w, h, d: 0.24, color: look % 3 === 2 ? WOOD_DARK : WOOD, surface: 'wood' },
    { kind: 'block', x, y: h, z, yaw, w: w + 0.55, h: 0.24, d: 0.36, color: WOOD_DARK, surface: 'wood' },
    { kind: 'block', x: x + nx * 0.22, y: 0, z: z + nz * 0.22, yaw, w: w + 0.4, h: 0.14, d: 0.6, color: STONE, surface: 'stone' },
  ];
}

/** إطار نافذة؛ الزجاج المضيء ليلًا تضيفه windowPane / A window's surround; the pane that glows at night is added by windowPane */
export function windowFrame(manner: Manner, x: number, y: number, z: number, yaw = 0, s = 0.62): Shape[] {
  return manner === 'najdi'
    ? [{ kind: 'block', x, y: y - 0.16, z, yaw, w: s + 0.34, h: s * 1.35 + 0.32, d: 0.14, color: PLASTER }]
    : [{ kind: 'block', x, y: y + s * 1.25, z, yaw, w: s + 0.45, h: 0.17, d: 0.28, color: WOOD_DARK, surface: 'wood' }];
}

/** لون الرأس أبيض: عتمة الزجاج من مادته، وإلا أطفأ اللون الداكن توهجه ليلًا / White vertices: the pane's darkness comes from its material, or a dark colour would kill its night glow */
export const windowPane = (x: number, y: number, z: number, yaw = 0, s = 0.62): Shape => ({
  kind: 'block', x: x + Math.sin(yaw) * 0.03, y, z: z + Math.cos(yaw) * 0.03, yaw, w: s, h: s * 1.3, d: 0.16, color: [1, 1, 1],
});

/** فانوس معلّق؛ يُرسم في طبقة الزجاج فيضيء ليلًا / A hanging lantern; drawn in the pane layer so it glows at night */
export const lantern = (x: number, y: number, z: number): Shape => ({ kind: 'turned', x, y, z, sides: 6, color: [1, 1, 1], profile: [[0, 0.07], [0.06, 0.13], [0.28, 0.13], [0.38, 0]] });

/** جذوع السقف البارزة من الجدار الأمامي / Roof logs poking out of the front wall */
export function beams(x: number, y: number, z: number, w: number): Shape[] {
  const n = Math.max(2, Math.round(w / 0.95));
  return Array.from({ length: n }, (_, i) => ({
    kind: 'turned', x: x + ((i + 0.5) / n - 0.5) * (w - 0.7), y, z: z - 0.2, tilt: Math.PI / 2, profile: [[0, 0.1], [0.62, 0.09], [0.63, 0]], sides: 6, color: WOOD, surface: 'wood',
  }));
}

export const pole = (x: number, z: number, h: number, r = 0.09, y = 0): Shape => ({ kind: 'turned', x, y, z, profile: [[0, r * 1.15], [h, r]], sides: 6, color: WOOD, surface: 'wood' });
/** عارضة أفقية من نقطة إلى نقطة على محور x أو z / A horizontal rail along x or z */
export const rail = (x: number, y: number, z: number, length: number, alongX: boolean, r = 0.06): Shape => ({
  kind: 'block', x, y: y - r, z, w: alongX ? length : r * 2, d: alongX ? r * 2 : length, h: r * 2, color: WOOD, surface: 'wood',
});

/** مظلة قماش مخططة على أعمدة / A striped cloth awning on poles */
export function awning(x: number, z: number, w: number, d: number, h: number, color: Rgb = RED, stripe: Rgb | undefined = CREAM): Shape[] {
  const front = h - 0.45;
  return [
    ...[-1, 1].flatMap((s) => [pole(x + (s * w) / 2, z + d / 2, front + 0.05, 0.07), pole(x + (s * w) / 2, z - d / 2, h + 0.05, 0.07)]),
    { kind: 'cloth', x, y: h, z, w: w + 0.3, d: d + 0.4, drop: 0.45, sag: 0.16, color, stripe },
  ];
}

/** مظلة سعف على جذوع / A palm-thatch shelter on trunks */
export function shelter(x: number, z: number, w: number, d: number, h: number): Shape[] {
  return [
    ...[-1, 1].flatMap((a) => [-1, 1].map((b) => pole(x + a * (w / 2 - 0.15), z + b * (d / 2 - 0.15), h, 0.11))),
    rail(x, h, z + d / 2 - 0.15, w + 0.3, true, 0.08), rail(x, h, z - d / 2 + 0.15, w + 0.3, true, 0.08),
    { kind: 'block', x, y: h + 0.05, z, w: w + 0.7, h: 0.26, d: d + 0.7, round: 0.3, tilt: 0.05, color: THATCH, surface: 'thatch' },
  ];
}

/** جرة فخار / A clay jar */
export const jar = (x: number, z: number, s = 1, y = 0): Shape => ({
  kind: 'turned', x, y, z, sides: 9, color: [0.78, 0.47, 0.28], profile: [[0, 0.16 * s], [0.22 * s, 0.32 * s], [0.45 * s, 0.33 * s], [0.66 * s, 0.17 * s], [0.78 * s, 0.21 * s], [0.78 * s, 0.13 * s]],
});
/** سلة خوص مملوءة / A filled palm-leaf basket */
export const basket = (x: number, z: number, fill: Rgb, s = 1, y = 0): Shape[] => [
  { kind: 'turned', x, y, z, sides: 9, color: THATCH, surface: 'thatch', profile: [[0, 0.24 * s], [0.32 * s, 0.36 * s], [0.32 * s, 0.3 * s]] },
  { kind: 'turned', x, y: y + 0.24 * s, z, sides: 8, color: fill, profile: [[0, 0.3 * s], [0.12 * s, 0.2 * s], [0.17 * s, 0]] },
];
/** بساط بحاشية فاتحة / A rug with a pale border */
export const rug = (x: number, z: number, w: number, d: number): Shape[] => [[0, RED], [0.35, CREAM], [0.6, RED]].map(([inset, color], i) => ({
  kind: 'block', x, y: 0.1 + i * 0.02, z, w: w - (inset as number), h: 0.05, d: d - (inset as number), color: color as Rgb,
}));
/** فتحات تهوية صغيرة أعلى الجدار: مثلثات في النجدي ومربعات في الطين / Small vents high on the wall: triangles when Najdi, squares in plain mud */
export const vents = (manner: Manner, x: number, y: number, z: number): Shape[] => [-0.36, 0, 0.36].map((o) => (manner === 'najdi'
  ? { kind: 'plate', outline: 'triangle', x: x + o, y, z, w: 0.24, h: 0.26, d: 0.18, color: DARK }
  : { kind: 'block', x: x + o, y, z, w: 0.17, h: 0.17, d: 0.18, color: DARK }));
/** مرزاب خشبي يصرف ماء السطح من الجانب / A timber spout draining the roof from the side */
export const spout = (x: number, y: number, z: number, side: number): Shape => ({ kind: 'block', x: x + side * 0.3, y, z, w: 0.95, h: 0.13, d: 0.2, roll: side * -0.12, color: WOOD_DARK, surface: 'wood' });
/** صخرة منخفضة غير منتظمة / A low uneven boulder */
export const boulder = (x: number, z: number, r: number, seed = x * 3.1 + z, color: Rgb = ROCK): Shape => ({
  kind: 'turned', x, y: -r * 0.12, z, yaw: scatter(seed) * 6, squash: 0.68 + scatter(seed + 1) * 0.3, sides: 7, color,
  profile: [[0, r * 0.92], [r * 0.4, r], [r * 0.8, r * 0.66], [r * 0.98, r * 0.28], [r, 0]],
});
export const tuft = (x: number, z: number, h: number, spread: number, blades: number, color: Rgb): Shape => ({ kind: 'tuft', x, y: 0, z, yaw: scatter(x * 5 + z) * 6, h, spread, blades, color });
export const palm = (x: number, z: number, h: number, fronds = 13): Shape => ({ kind: 'palm', x, y: 0, z, yaw: scatter(x + z * 7) * 6, h, fronds, leaflets: 7, color: LEAF });

/** جذع مقطوع مستلقٍ على محور x / A felled log lying along x */
export const log = (x: number, y: number, z: number, length: number, r = 0.2): Shape => ({
  kind: 'turned', x: x + length / 2, y: y + r, z, roll: Math.PI / 2, sides: 7, color: [0.6, 0.42, 0.26], surface: 'wood', profile: [[0, 0], [0.001, r], [length, r * 0.92], [length + 0.001, 0]],
});
export const crate = (x: number, z: number, s = 0.8, y = 0): Shape => ({ kind: 'block', x, y, z, yaw: scatter(x + z) * 0.6, w: s, h: s * 0.85, d: s, color: [0.68, 0.48, 0.29], surface: 'wood' });

/** سور طين منخفض؛ في النجدي بشرفات / A low mud wall; with merlons when Najdi */
export function lowWall(manner: Manner, x: number, z: number, length: number, alongX: boolean, h = 1.3): Shape[] {
  // مقاطع قصيرة حتى لا يتمدد نقش الطين / Short sections so the mud pattern never stretches
  const n = Math.max(1, Math.ceil(length / 7));
  const part = length / n;
  const out: Shape[] = [];
  for (let i = 0; i < n; i++) {
    const o = (i + 0.5 - n / 2) * part;
    out.push({ kind: 'block', x: x + (alongX ? o : 0), y: 0, z: z + (alongX ? 0 : o), w: alongX ? part + 0.05 : 0.5, d: alongX ? 0.5 : part + 0.05, h, round: 0.2, batter: 0.05, color: MUD_DARK });
  }
  if (manner === 'najdi') {
    const m = Math.max(1, Math.round(length / 0.95));
    for (let i = 0; i < m; i++) {
      const o = ((i + 0.5) / m - 0.5) * length;
      out.push({ kind: 'plate', outline: 'merlon', x: x + (alongX ? o : 0), y: h - 0.05, z: z + (alongX ? 0 : o), yaw: alongX ? 0 : Math.PI / 2, w: 0.56, h: 0.5, d: 0.26, color: PLASTER });
    }
  }
  return out;
}

/** برج مربع يضيق نحو أعلاه، بتاج أبيض وأشرطة مثلثات / A square tower narrowing upward, with a white crown and triangle bands */
export function squareTower(manner: Manner, x: number, z: number, w: number, h: number): Shape[] {
  const batter = w * 0.13;
  const top = w - batter * 2;
  const out: Shape[] = [{ kind: 'room', x, y: 0, z, w, h, d: w, color: MUD, roof: MUD_ROOF, round: manner === 'najdi' ? 0.2 : 0.45, batter, parapet: 0.6 }];
  if (manner === 'najdi') {
    out.push(...crown(x, h, z, top, top, 0.5), ...triangleBand(x, h - 1.1, z, top + 0.12, top + 0.12, 0.36), ...triangleBand(x, h * 0.55, z, w - batter * 1.08, w - batter * 1.08, 0.3));
  }
  return out;
}

/** راية حمراء بنخلة ذهبية على سارية / A red banner with a golden palm on a pole */
export function banner(x: number, z: number, h: number, y = 0): Shape[] {
  return [
    pole(x, z, h, 0.07, y), rail(x + 0.55, y + h - 0.12, z, 1.3, true, 0.04),
    { kind: 'block', x: x + 0.6, y: y + h - 2.3, z, w: 1.05, h: 2.1, d: 0.04, color: RED },
    // نخلة: جذع وسبع سعفات متفرعة من رأسه / A palm: a trunk and seven fronds fanning from its top
    { kind: 'block', x: x + 0.6, y: y + h - 1.85, z, w: 0.09, h: 0.75, d: 0.08, color: GOLD },
    ...[-1.95, -1.3, -0.65, 0, 0.65, 1.3, 1.95].map((roll): Shape => ({ kind: 'plate', outline: 'triangle', x: x + 0.6, y: y + h - 1.12, z, roll, w: 0.16, h: 0.42, d: 0.08, color: GOLD })),
  ];
}
