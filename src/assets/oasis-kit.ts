// مسؤولية الملف: أشكال مباني الواحة لكل نمط في الشيت بثلاث مراحل — طين بسيط، ثم طين بطوابق علوية، ثم نجدي بشرفات بيضاء
// File responsibility: the oasis building looks for every sheet style in three steps — plain mud, mud with upper storeys, then Najdi with white merlons
//
// كل مبنى ثلاث طبقات أو أربع (أساس، جدران، سقف وطوابق، تفاصيل) تظهر بالترتيب أثناء الإنشاء، وكل طبقة مجسم واحد مدمج فيبقى الرسم خفيفًا.
// Each building is three or four layers (base, walls, roof and storeys, details) appearing in order while it is built; each layer is one merged mesh, so drawing stays light.

import {
  awning, banner, basket, beams, boulder, CREAM, crate, DARK, door, GOLD, jar, lantern, LEAF, LEAF_DRY, log, lowWall, MUD, MUD_DARK, MUD_PALE, MUD_RED, palm, PLASTER, pole, rail, RED, REED, ROCK, room, rug, scatter, shelter,
  spout, squareTower, STONE, TEAL, THATCH, tuft, vents, WHEAT, windowFrame, windowPane, WOOD, WOOD_DARK, type Manner, type Rgb, type RoomSpec, type Shape,
} from './oasis-shapes';
import { centralMarket } from './oasis-market';
import { TILE_METRES, WATER_SURFACE, type Assembly, type KitPiece } from './village-kit';

/** بادئة مسار القطع المرسومة من الأشكال / The path prefix of pieces drawn from shapes */
export const SHAPES = 'shapes:';
/** بادئة طبقة زجاج النوافذ التي تضيء ليلًا / The path prefix of window-pane layers, which glow at night */
export const PANES = 'shapes:panes:';

/** ارتفاع برج المراقبة بالمتر، وسطحه الذي يقف عليه الرامي تحت سترته / The watch tower's height in metres, and the roof the archer stands on below its parapet */
const WATCH_TOWER_HEIGHT = 7.4;
export const WATCH_TOWER_TOP = WATCH_TOWER_HEIGHT - 0.6;

/** لاحقتا طبقتي السوق: بضائع النهار ومصاريع الليل / The market's two layer suffixes: the day's goods and the night's shutters */
export const GOODS = ':goods';
export const SHUTTERS = ':shutters';

/** طبقات مبنى: ما يُرسم في كل مرحلة، وزجاج نوافذه / A building's layers: what each stage draws, and its window panes */
interface Layers {
  base?: Shape[];
  walls?: Shape[];
  upper?: Shape[];
  detail?: Shape[];
  panes?: Shape[];
  /** بركة ماء: مركزها وقطرها / A pool: its centre and diameter */
  water?: { x: number; z: number; size: number };
}

/** يجمع طبقات مبنى بمقياس المتر الواحد لكل المباني، فالأكبر يبدو أكبر فعلًا / Gathers a building's layers at one metre scale for all, so a bigger one really looks bigger */
function building(name: string, l: Layers): Assembly {
  const layer = (kind: string, shapes: Shape[] | undefined, prefix = SHAPES): KitPiece[] => (shapes?.length ? [{ path: `${prefix}${name}:${kind}`, x: 0, z: 0, shapes }] : []);
  return {
    pieces: [
      ...layer('base', l.base), ...layer('walls', l.walls), ...layer('upper', l.upper), ...layer('panes', l.panes, PANES), ...layer('detail', l.detail),
      ...(l.water ? [{ path: WATER_SURFACE, x: l.water.x, z: l.water.z, fit: l.water.size }] : []),
    ],
    extent: TILE_METRES,
    size: 1,
  };
}

// ===== البيت / The house =====

interface HouseSpec {
  w: number;
  d: number;
  h?: number;
  x?: number;
  z?: number;
  color?: Rgb;
  /** غرفة علوية / An upper room */
  up?: { w: number; d: number; h: number; x?: number; z?: number };
  /** درج خارجي على الجانب الأيمن / An outside stair on the right side */
  stairs?: boolean;
  /** زخرفة الباب والنوافذ (0 إلى 2) / The door's and windows' decoration (0 to 2) */
  look?: number;
  /** ما على السطح الخالي: جلسة أو مظلة سعف، وموضعه / What stands on the free roof: a sitting place or a thatch shade, and where */
  roof?: { kind: 'majlis' | 'shade'; x: number; z: number };
}

/** جلسة على السطح ببساط ووسائد، أو مظلة سعف منخفضة / A rooftop sitting place with a rug and cushions, or a low thatch shade */
function roofTop({ kind, x, z }: NonNullable<HouseSpec['roof']>, y: number): Shape[] {
  const items: Shape[] = kind === 'majlis'
    ? [...rug(x, z, 1.7, 1.4), ...[-0.55, 0.55].map((o, i): Shape => ({ kind: 'block', x: x + o, y: 0.14, z: z - 0.5, w: 0.7, h: 0.26, d: 0.34, round: 0.1, color: i ? CREAM : RED }))]
    : [...[-0.85, 0.85].flatMap((a) => [-0.75, 0.75].map((b) => pole(x + a, z + b, 1.75, 0.07))), { kind: 'block', x, y: 1.72, z, w: 2.2, h: 0.2, d: 2, round: 0.25, tilt: 0.06, color: THATCH, surface: 'thatch' }, jar(x + 0.4, z, 0.7)];
  return items.map((s) => ({ ...s, y: s.y + y }));
}

/** بيت كامل: غرفة وباب ونوافذ وجذوع سقف، وغرفة علوية ودرج عند الطلب / A whole house: a room, door, windows and roof logs, with an upper room and a stair on request */
export function house(manner: Manner, s: HouseSpec): Required<Pick<Layers, 'base' | 'walls' | 'upper' | 'panes'>> {
  const { w, d, h = manner === 'najdi' ? 3.7 : 3.2, x = 0, z = 0, color = MUD, look = 0 } = s;
  const front = z + d / 2 - 0.05;
  const base: Shape[] = [{ kind: 'block', x, y: 0, z, w: w + 0.5, h: 0.22, d: d + 0.5, round: 0.5, color: MUD_DARK }];
  const walls = [...room(manner, { x, z, w, h, d, color }), ...door(manner, x - w * 0.12, front, 0, 1.15, 2.05, look)];
  const upper = manner === 'oasis' ? beams(x, h - 0.85, front, w) : [];
  walls.push(...vents(manner, x + w * 0.28, manner === 'najdi' ? 2.45 : 2.02, front - 0.06), spout(x + w / 2, h - 0.62, z - d * 0.22, 1), spout(x - w / 2, h - 0.62, z + d * 0.18, -1));
  // فانوس بجانب الباب يضيء ليلًا مع النوافذ / A lantern beside the door, lit at night with the windows
  const panes: Shape[] = [lantern(x - w * 0.12 + 1.1, 1.75, front + 0.12)];
  // نافذة واحدة، أو نافذتان ضيقتان متجاورتان / One window, or two narrow ones side by side
  const window = (wx: number, wy: number, wz: number, yaw: number, into: Shape[]) => {
    const [size, offsets] = look % 2 ? [0.4, [-0.42, 0.42]] : [0.62, [0]];
    for (const o of offsets) {
      const [px, pz] = [wx + Math.cos(yaw) * o, wz - Math.sin(yaw) * o];
      into.push(...windowFrame(manner, px, wy, pz, yaw, size));
      panes.push(windowPane(px, wy, pz, yaw, size));
    }
  };
  if (s.roof) upper.push(...roofTop({ ...s.roof, x: x + s.roof.x, z: z + s.roof.z }, h - (manner === 'najdi' ? 0.48 : 0.62)));
  window(x + w * 0.28, 1.25, front, 0, walls);
  window(x + w / 2 - 0.05, 1.3, z, Math.PI / 2, walls);
  window(x - w / 2 + 0.05, 1.3, z, -Math.PI / 2, walls);
  if (s.up) {
    const u = s.up;
    const ux = x + (u.x ?? 0);
    const uz = z + (u.z ?? 0);
    const top = h - 0.45;
    upper.push(...room(manner, { x: ux, y: top, z: uz, w: u.w, h: u.h, d: u.d, color }));
    window(ux, top + 1, uz + u.d / 2 - 0.06, 0, upper);
    window(ux + u.w / 2 - 0.06, top + 1, uz, Math.PI / 2, upper);
  }
  if (s.stairs) {
    const steps = 8;
    for (let i = 0; i < steps; i++) walls.push({ kind: 'block', x: x + w / 2 + 0.35, y: 0, z: z + d / 2 - 0.5 - i * 0.42, w: 0.8, h: ((i + 1) * (h - 0.5)) / steps, d: 0.44, color: MUD_DARK });
  }
  return { base, walls, upper, panes };
}

const plain = (manner: Manner, spec: RoomSpec): Shape[] => room(manner, { color: MUD_DARK, ...spec });

// ===== الزرع والماء / Crops and water =====

/** حقل: أتلام تربة عليها صفوف زرع داخل حافة طين / A field: soil ridges with crop rows inside a mud border */
function field(name: string, crop: Rgb, tall: boolean): Assembly {
  const half = 3.9;
  const soil: Shape[] = [];
  const crops: Shape[] = [];
  for (let r = 0; r < 7; r++) {
    const x = (r - 3) * 1.12;
    soil.push({ kind: 'block', x, y: 0, z: 0, w: 0.72, h: 0.2, d: half * 2 - 0.4, round: 0.3, color: [0.52, 0.35, 0.22] });
    for (let i = 0; i < 9; i++) {
      const j = scatter(r * 17 + i);
      crops.push({ ...tuft(x + (j - 0.5) * 0.2, (i - 4) * 0.82, tall ? 0.95 + j * 0.25 : 0.6 + j * 0.25, tall ? 0.22 : 0.6, tall ? 6 : 11, crop), y: 0.16 });
    }
  }
  const edge: Shape[] = [-1, 1].flatMap((s) => [
    { kind: 'block', x: 0, y: 0, z: s * half, w: half * 2 + 0.3, h: 0.3, d: 0.34, round: 0.15, color: MUD_DARK } as Shape,
    { kind: 'block', x: s * half, y: 0, z: 0, w: 0.34, h: 0.3, d: half * 2, round: 0.15, color: MUD_DARK } as Shape,
  ]);
  return building(name, { base: [...edge, ...soil], detail: crops });
}

const reeds = (x: number, z: number, n = 3): Shape[] => Array.from({ length: n }, (_, i) => tuft(x + (scatter(x + i) - 0.5) * 0.9, z + (scatter(z + i * 3) - 0.5) * 0.9, 0.9 + scatter(i + x) * 0.6, 0.35, 7, REED));

/** بئر: حافة حجارة مستديرة ورافعة خشبية بحبل ودلو؛ في النجدي تحت مظلة سعف مستديرة / A well: a round stone rim and a timber windlass with rope and bucket; under a round thatch roof when Najdi */
export function wellShapes(manner: Manner): Shape[] {
  const out: Shape[] = [];
  const stones = 12;
  for (let ring = 0; ring < 2; ring++) {
    for (let i = 0; i < stones; i++) {
      const a = ((i + ring * 0.5) / stones) * Math.PI * 2;
      const v = scatter(i + ring * 20);
      const shade = 0.88 + v * 0.24;
      out.push({ kind: 'block', x: Math.cos(a) * 1.25, y: ring * 0.42, z: Math.sin(a) * 1.25, yaw: -a + Math.PI / 2, w: 0.68, h: 0.4 + v * 0.05, d: 0.5, round: 0.14, color: [STONE[0] * shade, STONE[1] * shade, STONE[2] * shade], surface: 'stone' });
    }
  }
  out.push(
    pole(-1.5, 0, 2.5, 0.11), pole(1.5, 0, 2.5, 0.11),
    { kind: 'turned', x: 1.65, y: 2.15, z: 0, roll: Math.PI / 2, profile: [[0, 0.12], [3.3, 0.12]], sides: 8, color: WOOD, surface: 'wood' },
    { kind: 'turned', x: 0.45, y: 2.15, z: 0, roll: Math.PI / 2, profile: [[0, 0.24], [0.9, 0.24]], sides: 8, color: THATCH, surface: 'thatch' },
    { kind: 'turned', x: 0, y: 1.15, z: 0, profile: [[0, 0.025], [0.95, 0.025]], sides: 4, color: THATCH },
    { kind: 'turned', x: 0, y: 0.78, z: 0, profile: [[0, 0.15], [0.36, 0.2]], sides: 8, color: WOOD, surface: 'wood' },
  );
  if (manner === 'najdi') out.push({ kind: 'turned', x: 0, y: 2.5, z: 0, profile: [[0, 2.15], [0.12, 2.1], [1.35, 0.12], [1.4, 0]], sides: 14, color: THATCH, surface: 'thatch' });
  else out.push(jar(2.1, 0.7, 0.9), jar(1.9, 1.35, 0.7), boulder(-2, 0.9, 0.35));
  return out;
}

/** أغنام في حظيرة تُرسم حيواناتها في animals، فهنا السياج والمظلة فقط / A pen whose animals are drawn by animals; only the rails and canopy are here */
function railFence(half: number, gate = 0.8): Shape[] {
  const out: Shape[] = [];
  const posts = 6;
  for (let i = 0; i <= posts; i++) {
    const p = (i / posts - 0.5) * half * 2;
    for (const s of [-1, 1]) {
      if (s < 0 || Math.abs(p) > gate) out.push(pole(p, s * half, 1.25 + scatter(i + s) * 0.2, 0.09));
      out.push(pole(s * half, p, 1.25 + scatter(i * 3 + s) * 0.2, 0.09));
    }
  }
  for (const y of [0.5, 0.95]) {
    out.push(rail(0, y, -half, half * 2, true), rail(-half, y, 0, half * 2, false), rail(half, y, 0, half * 2, false));
    for (const s of [-1, 1]) out.push(rail((s * (half + gate)) / 2, y, half, half - gate, true));
  }
  return out;
}

/** تنور أو كور: قبة طين بفوهة متوهجة ومدخنة / A kiln: a mud dome with a glowing mouth and a flue */
const kiln = (x: number, z: number): Shape[] => [
  { kind: 'turned', x, y: 0, z, sides: 12, color: MUD_DARK, profile: [[0, 1.15], [0.6, 1.2], [1.2, 0.95], [1.65, 0.45], [2.7, 0.34], [2.75, 0.2]] },
  { kind: 'plate', outline: 'arch', x, y: 0.1, z: z + 1.08, w: 0.85, h: 0.9, d: 0.3, color: DARK },
  { kind: 'turned', x, y: 0.12, z: z + 1.2, sides: 6, color: [1.6, 0.7, 0.18], profile: [[0, 0.24], [0.42, 0]] },
];

const logPile = (x: number, z: number, length = 2.4): Shape[] => [log(x - length / 2, 0, z - 0.42, length), log(x - length / 2, 0, z, length), log(x - length / 2, 0, z + 0.42, length), log(x - length / 2, 0.36, z - 0.21, length), log(x - length / 2, 0.36, z + 0.21, length), log(x - length / 2, 0.72, z, length)];

/** كومة حجارة منحوتة / A stack of dressed stone */
const stoneStack = (x: number, z: number): Shape[] => [[-0.55, 0], [0.55, 0], [0, 0.55]].map(([dx, y]): Shape => ({ kind: 'block', x: x + dx, y, z, w: 1, h: 0.52, d: 1.3, color: STONE, surface: 'stone' }));
/** ألوان السبائك / Ingot colours */
const IRON: Rgb = [0.5, 0.54, 0.6];
const COPPER: Rgb = [0.8, 0.46, 0.27];
const SILVER: Rgb = [0.86, 0.89, 0.92];

// ===== الأنماط / Styles =====

type LookSet = Record<string, Assembly[]>;
/** ألوان الطين، والمهن مرتبة ليختلف بيت كل مهنة عن الأخرى / The mud colours, and the trades in order so each trade's home differs */
const MUDS = [MUD, MUD_PALE, MUD_RED];
const TRADES = ['farmer', 'carpenter', 'smith', 'miner', 'trader', 'herder'];

/** كل أنماط الشيت بطراز واحد؛ grown يضيف طابقًا علويًا لبيوت الطين / Every sheet style in one manner; grown adds an upper storey to mud houses */
function looks(manner: Manner, grown = manner === 'najdi'): LookSet {
  const najdi = manner === 'najdi';
  const n = (name: string) => `${manner}${grown && !najdi ? '-grown' : ''}-${name}`;
  /** السوق المركزي: ترتيبان مختلفان لممره وصفيه / The central market: two arrangements of its lane and rows */
  const market = (name: string, mirrored: boolean): Assembly => {
    const { goods, shutters, ...layers } = centralMarket(manner, najdi ? 2 : grown ? 1 : 0, mirrored);
    const layer = (kind: string, shapes: Shape[]): KitPiece => ({ path: `${SHAPES}${name}${kind}`, x: 0, z: 0, shapes });
    const whole = building(name, layers);
    return { ...whole, pieces: [...whole.pieces, layer(GOODS, goods), layer(SHUTTERS, shutters)] };
  };
  const up = (w: number, d: number, x: number, z = -0.3) => ({ w, d, h: najdi ? 2.9 : 2.4, x, z });

  /** بيت مهنة: بيت أصغر وأدوات المهنة أمامه أو بجانبه / A trade's home: a smaller house with the trade's tools beside it */
  const trade = (name: string, detail: Shape[]): Assembly[] => [TRADES.indexOf(name)].map((i) => building(n(`house-${name}`), { ...house(manner, { w: 5.4, d: 4.8, x: -0.8, z: -1.1, color: MUDS[i % MUDS.length], up: grown ? up(2.8, 3, i % 2 ? 1 : -0.8) : undefined, look: i, roof: i % 3 === 2 ? undefined : { kind: i % 2 ? 'shade' : 'majlis', x: grown && i % 2 ? -1.4 : 1.5, z: -0.2 } }), detail }));

  /** مبنى عام: قاعة بطابق علوي وراية وساحة أمامية / A public building: a hall with an upper storey, a banner and a forecourt */
  const hall = (name: string, detail: Shape[] = []): Assembly => {
    const h = house(manner, { w: 7.4, d: 5.6, h: najdi ? 4.2 : 3.6, z: -1, up: { w: 4, d: 3.6, h: 2.8, x: -1, z: -0.4 } });
    return building(n(name), { ...h, detail: [...banner(3.3, 2.6, 4.6), jar(-3.2, 2.5), jar(-3.7, 2.9, 0.8), ...detail] });
  };

  /** خمسة بيوت مختلفة التخطيط؛ set يبدّل لون طينها وزخرفة أبوابها ونوافذها وما على أسطحها / Five differently planned houses; set changes their mud, doors, windows and roofs */
  const homes = (set: number): Assembly[] => {
    const id = (name: string) => n(set ? `${name}${set}` : name);
    const color = (i: number) => MUDS[(i + set) % MUDS.length];
    return [
      building(id('house-a'), { ...house(manner, { w: 6.2, d: 5.4, x: -0.4, z: -0.9, color: color(0), up: up(3, 3.4, -1.3), stairs: true, look: set, roof: { kind: set ? 'shade' : 'majlis', x: 1.6, z: -0.2 } }), detail: [...awning(-1.1, 2.9, 2.8, 1.8, 2.35), jar(2.4, 2.4), jar(2.9, 2.9, 0.75), tuft(-3.7, 2.6, 0.7, 0.5, 9, LEAF)] }),
      building(id('house-b'), {
        ...house(manner, { w: 5, d: 5, x: 1.2, z: -1.2, color: color(1), up: grown ? up(2.7, 3, 1.1) : undefined, look: set + 1, roof: grown ? undefined : { kind: set ? 'majlis' : 'shade', x: 0.6, z: 0 } }),
        detail: [...plain(manner, { x: -2.6, z: -1.6, w: 2.7, h: 2.5, d: 4 }), ...lowWall('oasis', -2.4, 3.3, 3, true, 1.2), ...lowWall('oasis', -3.8, 1.9, 2.9, false, 1.2), palm(-2.5, 1.9, 4.4, 11), jar(3.2, 2.3, 0.9)],
      }),
      building(id('house-c'), { ...house(manner, { w: 5.8, d: 4.6, x: 0, z: -1.4, color: color(2), up: grown ? up(2.6, 2.8, 1.3) : undefined, look: set + 2, roof: { kind: set ? 'majlis' : 'shade', x: -1.4, z: 0 } }), detail: [...shelter(1.3, 2.4, 3, 2.2, 2.2), crate(1.8, 2.3, 0.7), jar(0.7, 2.6, 0.8), tuft(-2.6, 1.9, 0.8, 0.55, 9, LEAF), tuft(-3.3, 1.6, 0.6, 0.5, 8, LEAF_DRY)] }),
      // بيت ضيق أعلى من جيرانه / A narrow house taller than its neighbours
      building(id('house-d'), { ...house(manner, { w: 4.6, d: 4.8, h: najdi ? 4.4 : 3.8, x: -1.2, z: -1, color: color(1), look: set, up: { ...up(3.4, 3.4, 0), h: grown ? 3 : 2.2 } }), detail: [...plain(manner, { x: 2.4, z: -1.8, w: 2.4, h: 2.3, d: 3 }), ...basket(1.6, 1.4, GOLD, 0.9), ...basket(2.4, 1.7, RED, 0.8), jar(0.8, 2.3, 0.9), ...lowWall('oasis', 3.6, 0.9, 2.4, false, 1)] }),
      // بيتان متلاصقان بممر مظلل بينهما / Two joined houses with a shaded passage between them
      building(id('house-e'), { ...house(manner, { w: 3.6, d: 5.6, x: -1.9, z: -0.8, color: color(0), up: grown ? up(2.6, 2.8, 0) : undefined, look: set + 1 }), detail: [...plain(manner, { x: 2.3, z: -1.2, w: 2.8, h: 2.7, d: 4.6, color: color(2) }), ...door(manner, 2.3, 1.08, 0, 1, 1.85), ...beams(0.4, 2.25, 0.9, 1.6), { kind: 'block', x: 0.4, y: 2.3, z: -0.8, w: 1.7, h: 0.16, d: 3.4, color: THATCH, surface: 'thatch' }, jar(0.5, 1.8, 0.8), tuft(3.4, 1.9, 0.7, 0.5, 9, LEAF)] }),
    ];
  };

  return {
    house: [...homes(0), ...homes(1)],
    'house-farmer': trade('farmer', [...[0, 1, 2, 3].flatMap((i) => [tuft(-2.6 + i * 0.9, 2.7, 0.6, 0.4, 7, LEAF), tuft(-2.6 + i * 0.9, 3.4, 0.6, 0.4, 7, WHEAT)]), jar(2.7, 1), crate(2.9, 2.1, 0.7), ...reeds(3.2, -2.4, 2)]),
    'house-carpenter': trade('carpenter', [...logPile(-1.5, 2.9), { kind: 'block', x: 2.9, y: 0, z: 1.6, w: 1.2, h: 0.85, d: 2.1, color: WOOD, surface: 'wood' }, { kind: 'block', x: 2.9, y: 0.85, z: 1.6, w: 0.35, h: 0.06, d: 2.6, color: THATCH, surface: 'wood' }]),
    'house-smith': trade('smith', [...kiln(2.8, 0.2), crate(-2.6, 2.4, 0.7), { kind: 'block', x: 0.8, y: 0, z: 2.8, w: 0.45, h: 0.6, d: 0.45, color: WOOD_DARK, surface: 'wood' }, { kind: 'block', x: 0.8, y: 0.6, z: 2.8, w: 0.85, h: 0.24, d: 0.32, color: [0.3, 0.3, 0.33] }]),
    'house-miner': trade('miner', [boulder(2.9, 1.5, 0.75), boulder(2.2, 2.6, 0.5), boulder(3.4, 2.5, 0.42), crate(-2.8, 2.3, 0.8)]),
    'house-trader': trade('trader', [...awning(0.4, 2.9, 3.6, 1.7, 2.4), crate(-0.6, 2.9, 0.7), crate(0.4, 2.9, 0.7), jar(1.5, 2.9, 0.8), jar(3, 0.5)]),
    'house-herder': trade('herder', [rail(1.4, 0.95, 3.4, 5, true), rail(1.4, 0.5, 3.4, 5, true), ...[-1, 0.6, 2.2, 3.8].map((x) => pole(x, 3.4, 1.3)), rail(3.8, 0.95, 1.6, 3.6, false), pole(3.8, 0, 1.3), ...reeds(2.6, 2, 2)]),

    civic: [hall('civic', [...shelter(0.4, 3.1, 3.4, 1.8, 2.5)]), hall('civic-b', [palm(-3.1, 2.9, 4.6, 11), palm(1.7, 2.7, 4.7, 11)])],
    // سكن الحراس: بيت صغير ببرج مراقبة ملاصق / The guards' house: a small home with a watch tower against it
    'house-guard': [building(n('house-guard'), {
      walls: [...plain(manner, { x: 1, z: -1.2, w: 4.6, h: 2.9, d: 4 }), ...door(manner, 1, 0.85, 0, 1.2, 2.1), ...squareTower(manner, -2.4, -1.4, 2.2, 5.4), ...windowFrame(manner, 2.5, 1.3, 0.85)],
      panes: [windowPane(2.5, 1.3, 0.85), windowPane(-2.4, 3.2, -0.42)],
      detail: [...banner(-3.6, 1.4, 4), ...weaponRack(-1.6, 2.4), jar(3, 2, 0.9), crate(2.2, 2.4, 0.7)],
    })],
    // سكن الجنود: مهجعان متقابلان حول فناء تدريب / The soldiers' house: two facing dormitories around a drill yard
    'house-soldier': [building(n('house-soldier'), {
      base: lowWall(manner, 0, -3.5, 7, true, 1.4),
      walls: [...[-2.6, 2.6].flatMap((x, i): Shape[] => [...plain(manner, { x, z: -0.9, w: 2.5, h: 3, d: 5.2 }), ...door(manner, x, 1.75, 0, 1, 2), ...windowFrame(manner, x - (i ? 1.28 : -1.28), 1.4, -1, i ? -Math.PI / 2 : Math.PI / 2)])],
      panes: [-1, 1].map((s) => windowPane(s * 1.32, 1.4, -1, -s * Math.PI / 2)),
      detail: [...banner(0, 2.9, 4.4), ...weaponRack(0, -2.4), ...target(0, 0.4), jar(3.4, 2.6, 0.9), crate(-3.2, 2.6, 0.7)],
    })],
    // برج المراقبة: برج مربع على قاعدة حجرية بسلم وراية وموقد إشارة / The watch tower: a square tower on a stone footing, with a ladder, a banner and a signal brazier
    'watch-tower': [building(n('watch-tower'), {
      base: [{ kind: 'block', x: 0, y: 0, z: -0.6, w: 4.6, h: 0.5, d: 4.6, round: 0.3, color: ROCK }],
      walls: [...squareTower(manner, 0, -0.6, 3.4, WATCH_TOWER_HEIGHT), ...door(manner, 0, 1.12, 0, 1, 1.9)],
      panes: [windowPane(0, 4.6, 0.72, 0, 0.5)],
      detail: [...banner(-2.9, 1.9, 5), ...weaponRack(2.6, 2.4), jar(-2.4, 2.8, 0.8), crate(3.1, 0.6, 0.7), boulder(3.3, -2.8, 0.6), boulder(-3.2, -2.6, 0.5)],
    })],
    // مخيم الصيد: ظلتان من سعف حول موقد، ومنشر جلود وهدف تدريب / The hunting camp: two palm shelters round a hearth, a hide-drying rail and a practice target
    'hunting-camp': [building(n('hunting-camp'), {
      base: [{ kind: 'block', x: 0, y: 0, z: 0, w: 1.3, h: 0.16, d: 1.3, round: 0.5, color: ROCK }],
      walls: [],
      detail: [
        ...shelter(-2.2, -1.7, 3.2, 2.6, 2.4), ...shelter(2.3, -1.9, 2.8, 2.4, 2.3), ...rug(-2.2, -1.6, 2.2, 1.2),
        pole(-3.2, 2.4, 1.7), pole(-0.9, 2.4, 1.7), { kind: 'block', x: -2.05, y: 1.62, z: 2.4, w: 2.5, h: 0.09, d: 0.09, color: WOOD_DARK, surface: 'wood' },
        ...[-2.7, -2, -1.35].map((x, i): Shape => ({ kind: 'block', x, y: 0.75, z: 2.4, w: 0.5, h: 0.85, d: 0.06, color: [WOOD, MUD_PALE, WOOD_DARK][i] })),
        ...target(2.6, 2.3), ...weaponRack(2.3, 0.3), jar(0.6, -2.6, 0.8), crate(3.4, 0.9, 0.7), boulder(-0.6, 0.7, 0.35), boulder(0.7, 0.5, 0.3),
      ],
    })],
    // المدرسة: فصلان متقابلان حول فناء بظلة، ومجلس حصير وألواح خشبية / The school: two facing classrooms around a shaded yard, with mats and wooden boards
    school: [building(n('school'), {
      base: [...lowWall(manner, -2.7, 3.8, 2.2, true, 1.1), ...lowWall(manner, 2.7, 3.8, 2.2, true, 1.1)],
      walls: [...plain(manner, { x: 0, z: -2.5, w: 7.6, h: 3.4, d: 2.8 }), ...plain(manner, { x: -2.9, z: 0.9, w: 2, h: 2.8, d: 4, color: MUD_PALE }), ...door(manner, 0, -1.06, 0, 1.4, 2.2, 1), ...door(manner, -1.86, 1.6, Math.PI / 2, 1, 1.9, 1), ...[-2.1, 2.1].flatMap((x) => windowFrame(manner, x, 1.5, -1.06))],
      panes: [-2.1, 2.1].map((x) => windowPane(x, 1.5, -1.06)),
      detail: [
        ...shelter(1.7, 0.7, 3.4, 2.6, 2.6), ...[0.1, 0.95].flatMap((z) => rug(1.7, z, 2.8, 0.6)),
        // لوح الدرس على حامله وكتب على صندوق / The lesson board on its stand, and books on a crate
        pole(0.5, -0.65, 1.9, 0.05), pole(1.7, -0.65, 1.9, 0.05), { kind: 'block', x: 1.1, y: 0.9, z: -0.6, w: 1.5, h: 0.95, d: 0.08, color: WOOD_DARK, surface: 'wood' }, { kind: 'block', x: 1.1, y: 0.98, z: -0.55, w: 1.3, h: 0.78, d: 0.06, color: TEAL },
        crate(3.3, -0.5, 0.7), ...[RED, TEAL, GOLD].map((color, i): Shape => ({ kind: 'block', x: 3.3, y: 0.6 + i * 0.1, z: -0.5, yaw: i * 0.4, w: 0.44, h: 0.1, d: 0.32, color })),
        palm(3.2, 2.9, 4.3, 11), ...banner(-1.3, 3.4, 4),
      ],
    })],
    // المستشفى: جناحان وقاعة وسطى، وراية بيضاء بهلال أحمر، وأسرّة تحت ظلة / The hospital: two wings and a middle hall, a white flag with a red crescent, and beds under a shade
    hospital: [building(n('hospital'), {
      walls: [...plain(manner, { x: 0, z: -1.9, w: 4, h: 4.2, d: 3.8, color: MUD_PALE }), ...[-3, 3].flatMap((x) => [...plain(manner, { x, z: -1.2, w: 2.2, h: 3, d: 4.8, color: MUD_PALE }), ...door(manner, x, 1.25, 0, 1, 1.95, 1)]), ...door(manner, 0, 0.04, 0, 1.6, 2.4, 1)],
      panes: [-1.2, 1.2].map((x) => windowPane(x, 3, 0.02, 0, 0.5)),
      detail: [
        { kind: 'block', x: 0, y: 2.85, z: 0.1, w: 1.15, h: 0.95, d: 0.08, color: PLASTER }, ...crescent(0, 3.36, 0.17, 0.27, RED, Math.PI / 2),
        ...shelter(0, 2.9, 4.6, 1.7, 2.5),
        ...[-1.4, 0, 1.4].flatMap((x): Shape[] => [{ kind: 'block', x, y: 0.12, z: 2.9, w: 0.75, h: 0.24, d: 1.5, color: WOOD, surface: 'wood' }, { kind: 'block', x, y: 0.36, z: 2.9, w: 0.7, h: 0.12, d: 1.42, color: CREAM }, { kind: 'block', x, y: 0.46, z: 2.4, w: 0.55, h: 0.12, d: 0.3, color: PLASTER }]),
        jar(3.4, 2.5, 0.9), jar(2.9, 3.1, 0.7), tuft(-3.3, 2.7, 0.7, 0.5, 9, LEAF),
      ],
    })],
    // المسجد: مصلى بشرفات، وصحن مسور أمامه، ومئذنة مستديرة بهلال / The mosque: a prayer hall, a walled court before it, and a round minaret with a crescent
    mosque: [building(n('mosque'), {
      base: [...lowWall(manner, -3.9, 1.6, 4.4, false, 1.3), ...lowWall(manner, 3.9, 1.6, 4.4, false, 1.3), ...lowWall(manner, -2.6, 3.8, 2.4, true, 1.3), ...lowWall(manner, 2.6, 3.8, 2.4, true, 1.3)],
      walls: [...plain(manner, { x: 0.5, z: -2.2, w: 6.6, h: 3.6, d: 3.6, color: MUD_PALE }), ...[-1.7, 0.5, 2.7].flatMap((x) => door(manner, x, -0.36, 0, 1.25, 2.3))],
      upper: minaret(-3.1, -1.1),
      panes: [windowPane(-0.6, 2.7, -0.36, 0, 0.4), windowPane(1.6, 2.7, -0.36, 0, 0.4)],
      detail: [...[0.55, 1.7, 2.85].flatMap((z) => rug(0, z, 6.4, 0.95)), palm(3.1, 3, 4.2, 11)],
    })],
    // الثكنة: ساحة مسورة ببرجين وقاعة وسلاح وأهداف رماية / The barracks: a walled yard with two towers, a hall, arms and archery targets
    barracks: [building(n('barracks'), {
      base: [...lowWall(manner, -3.8, 0.9, 5, false, 1.7), ...lowWall(manner, 3.8, 0.9, 5, false, 1.7), ...lowWall(manner, -2.6, 3.5, 2.2, true, 1.7), ...lowWall(manner, 2.6, 3.5, 2.2, true, 1.7)],
      walls: [...plain(manner, { x: 0, z: -2.1, w: 5.4, h: 3.8, d: 3 }), ...door(manner, 0, -0.55, 0, 1.6, 2.4), ...squareTower(manner, -3.1, -2.4, 1.9, 5.8), ...squareTower(manner, 3.1, -2.4, 1.9, 5.8), ...[-1.8, 1.8].flatMap((x) => windowFrame(manner, x, 1.6, -0.55))],
      panes: [-1.8, 1.8].map((x) => windowPane(x, 1.6, -0.55)),
      detail: [...banner(-1.3, 3.6, 4.6), ...banner(1.3, 3.6, 4.6), ...weaponRack(-2.6, 0.6), ...target(2.4, 0.4), ...target(2.4, 2), crate(-2.8, 2.4, 0.8)],
    })],
    development: [hall('development', [...awning(0.2, 3.1, 3.6, 1.8, 2.5, GOLD), crate(-0.6, 3.1, 0.7), crate(0.7, 3.2, 0.6)])],
    tower: [
      building(n('tower'), { ...house(manner, { w: 6.4, d: 5.8, h: 4.2, z: -0.6, up: { w: 5, d: 4.6, h: 3.6, z: -0.2 } }), detail: [...room(manner, { x: -0.8, y: 6.9, z: -0.9, w: 2.8, h: 2.4, d: 2.8 }), jar(2.6, 3), palm(-3, 2.9, 4.4, 11)] }),
    ],
    palace: [
      building(n('palace'), {
        ...house(manner, { w: 7.6, d: 5.6, h: 4.4, z: -1, up: { w: 5, d: 3.6, h: 3, z: -0.4 } }),
        detail: [...squareTower(manner, -3.4, 1.5, 2, 6.6), ...squareTower(manner, 3.4, 1.5, 2, 6.6), ...banner(-1.8, 3.2, 4.8), ...banner(1.4, 3.2, 4.8)],
      }),
    ],
    bank: [building(n('bank'), { ...house(manner, { w: 5.4, d: 5.2, h: 4.2, x: 0.7, z: -0.9 }), detail: [...squareTower(manner, -2.7, -1.6, 2.6, 6.8), jar(2.4, 2.5), ...banner(-2.8, 2.6, 4.2)] })],

    industry: [building(n('industry'), { ...house(manner, { w: 6.6, d: 4.4, z: -1.8 }), detail: [...shelter(-1.6, 2.2, 4, 3, 2.7), ...logPile(-1.6, 2.2), crate(2.4, 1.7), crate(3.2, 2.4, 0.7), crate(2.5, 1.7, 0.6, 0.68)] })],
    sawmill: [
      building(n('sawmill'), {
        base: [{ kind: 'block', x: 0, y: 0, z: 0, w: 7.6, h: 0.14, d: 7, round: 0.6, color: MUD_DARK }],
        walls: [...plain(manner, { x: -1.9, z: -2, w: 3.6, h: 2.8, d: 2.8 }), ...door(manner, -1.9, -0.65)],
        detail: [...shelter(1.9, -1.2, 3.4, 4, 2.6), log(0.7, 0.75, -1.2, 2.6, 0.24), { kind: 'block', x: 1.2, y: 0, z: -1.2, w: 0.2, h: 0.75, d: 1, color: WOOD, surface: 'wood' }, { kind: 'block', x: 2.8, y: 0, z: -1.2, w: 0.2, h: 0.75, d: 1, color: WOOD, surface: 'wood' }, ...logPile(-1.7, 2.3, 3), ...logPile(2.2, 2.6, 2.2)],
      }),
    ],
    smithy: [
      building(n('smithy'), {
        ...house(manner, { w: 4.8, d: 4.2, x: -1.4, z: -1.6 }),
        detail: [...kiln(2.5, -1.4), ...awning(0.4, 2.2, 4, 2.4, 2.6, [0.62, 0.42, 0.26], undefined), { kind: 'block', x: 0.6, y: 0, z: 2.1, w: 0.5, h: 0.62, d: 0.5, color: WOOD_DARK, surface: 'wood' }, { kind: 'block', x: 0.6, y: 0.62, z: 2.1, w: 1, h: 0.26, d: 0.36, color: [0.3, 0.3, 0.33] }, jar(-1.2, 2.3, 0.9), crate(2.9, 1.6, 0.7)],
      }),
    ],
    barn: [building(n('barn'), { walls: [...plain(manner, { x: -2, z: -2.6, w: 3.4, h: 2.5, d: 2.2 }), ...door(manner, -2, -1.55, 0, 1, 1.8)], base: railFence(4), detail: [...awning(1.8, -2, 3.4, 2.6, 2.3, [0.86, 0.74, 0.55], [0.7, 0.5, 0.34]), { kind: 'block', x: 2, y: 0, z: 1.9, w: 2, h: 0.45, d: 0.6, color: WOOD, surface: 'wood' }, { kind: 'block', x: 2, y: 0.42, z: 1.9, w: 1.8, h: 0.14, d: 0.42, color: THATCH, surface: 'thatch' }] })],
    field: [field(n('field-green'), [0.46, 0.68, 0.24], false), field(n('field-wheat'), WHEAT, true)],
    market: [market(n('market'), false), market(n('market-b'), true)],
    tent: [
      building(n('tent'), {
        // بيت شعر: قماش داكن بخطوط فاتحة على أعمدة، وبساط أحمر أمامه / A hair tent: dark cloth with pale stripes on poles, and a red rug before it
        walls: [pole(-2.6, -0.4, 2.6), pole(0, -0.4, 2.8), pole(2.6, -0.4, 2.6), pole(-2.8, 1.8, 1.8), pole(2.8, 1.8, 1.8)],
        upper: [
          { kind: 'cloth', x: 0, y: 2.75, z: 0.75, w: 6.4, d: 2.5, drop: 0.85, sag: 0.18, color: [0.26, 0.19, 0.16], stripe: [0.36, 0.27, 0.22] },
          { kind: 'cloth', x: 0, y: 2.75, z: -1.6, yaw: Math.PI, w: 6.4, d: 2.4, drop: 2.1, sag: 0.1, color: [0.26, 0.19, 0.16], stripe: [0.36, 0.27, 0.22] },
        ],
        detail: [{ kind: 'block', x: 0, y: 0, z: 1.1, w: 3.8, h: 0.07, d: 2.2, color: RED }, { kind: 'block', x: 0, y: 0.02, z: 1.1, w: 3.3, h: 0.07, d: 1.7, color: CREAM }, { kind: 'block', x: 0, y: 0.04, z: 1.1, w: 2.8, h: 0.07, d: 1.2, color: RED }, ...[0, 1, 2, 3, 4].map((i) => boulder(Math.cos(i * 1.26) * 0.5 + 2.2, Math.sin(i * 1.26) * 0.5 + 3.4, 0.22, i)), jar(-2.6, 2.8, 0.8)],
      }),
    ],
    well: [building(n('well'), { walls: wellShapes(manner), water: { x: 0, z: 0, size: 1.9 } })],
    quarry: [
      building(n('quarry'), {
        base: [boulder(-2.1, -1.8, 1.9, 1), boulder(0.6, -2.5, 1.6, 2), boulder(-3.2, 0.6, 1.1, 3), boulder(2.6, -1.4, 1, 4), boulder(-1.2, 0.5, 0.6, 5), boulder(1, 0.2, 0.5, 6)],
        detail: [...shelter(2.4, 2.2, 2.8, 2.3, 2.3), crate(2.2, 2.2, 0.8), { kind: 'block', x: -1.4, y: 0, z: 2.4, w: 1, h: 0.6, d: 0.7, color: STONE, surface: 'stone' }, { kind: 'block', x: -0.3, y: 0, z: 2.8, w: 1, h: 0.6, d: 0.7, color: STONE, surface: 'stone' }, { kind: 'block', x: -0.9, y: 0.6, z: 2.6, w: 1, h: 0.55, d: 0.7, color: STONE, surface: 'stone' }],
      }),
    ],
    'oil-rig': [
      building(n('oil-rig'), {
        base: [...lowWall('oasis', 0, -1.9, 3.8, true, 0.7), ...lowWall('oasis', 0, 1.9, 3.8, true, 0.7), ...lowWall('oasis', -1.9, 0, 3.8, false, 0.7), ...lowWall('oasis', 1.9, 0, 3.8, false, 0.7), { kind: 'block', x: 0, y: 0, z: 0, w: 3.5, h: 0.25, d: 3.5, color: [0.1, 0.08, 0.08] }],
        walls: [...[-1, 1].flatMap((a) => [-1, 1].map((b): Shape => ({ kind: 'turned', x: a * 1.5, y: 0, z: b * 1.5, tilt: -b * 0.25, roll: a * 0.25, profile: [[0, 0.12], [5, 0.09]], sides: 6, color: WOOD, surface: 'wood' }))), rail(0, 4.75, 0, 1.2, true, 0.1), { kind: 'turned', x: 0, y: 1, z: 0, profile: [[0, 0.03], [3.7, 0.03]], sides: 4, color: THATCH }],
        detail: [jar(3, 1.2, 1.1), jar(3.2, 2, 1), jar(2.6, 2.6, 0.9), crate(-3.1, 2.2)],
      }),
    ],
    'storage-farm': [
      // صوامع حبوب بقباب طين / Grain silos with mud domes
      building(n('storage-farm'), {
        base: [{ kind: 'block', x: 0, y: 0, z: 0, w: 7.8, h: 0.25, d: 6.8, round: 0.8, color: MUD_DARK }],
        walls: [[-2.2, -1.4, 1.65], [1.5, -1.6, 1.8], [-0.4, 1.4, 1.45]].flatMap(([x, z, r]): Shape[] => [
          { kind: 'turned', x, y: 0.2, z, sides: 14, color: MUD, profile: [[0, r], [2.2, r * 0.97], [2.9, r * 0.8], [3.4, r * 0.45], [3.6, r * 0.12], [3.95, r * 0.1], [4, 0]] },
          { kind: 'plate', outline: 'arch', x, y: 0.2, z: z + r - 0.02, w: 0.75, h: 1.25, d: 0.2, color: WOOD, surface: 'wood' },
          ...(najdi ? triangleRing(x, 1.9, z, r) : []),
        ]),
        detail: [jar(2.5, 1.8, 1.1), jar(3.2, 1.2, 0.9), crate(2.9, 2.6, 0.7), { kind: 'turned', x: -2.8, y: 0.2, z: 1.9, sides: 9, color: THATCH, surface: 'thatch', profile: [[0, 0.75], [0.7, 0.6], [1.1, 0.1]] }],
      }),
    ],
    'storage-materials': [building(n('storage-materials'), { walls: [...plain(manner, { x: -1.9, z: -1.6, w: 4, h: 3, d: 4.2 }), ...door(manner, -1.9, 0.45, 0, 1.6, 2.1)], detail: [...shelter(2.2, -1.2, 3.4, 4.2, 2.7), ...logPile(2.2, -1.8, 2.6), { kind: 'block', x: 2.2, y: 0, z: 0.1, w: 2.2, h: 0.8, d: 0.9, color: STONE, surface: 'stone' }, crate(-2.8, 2.2), crate(-1.8, 2.5, 0.7), jar(-0.6, 2.4), boulder(2.6, 2.6, 0.55), boulder(1.7, 2.9, 0.42)] })],
    'storage-wood': [
      // سقيفة سعف مفتوحة فوق أكوام جذوع، ومكتب أمين المخزن / An open palm-roofed shed over log piles, and the keeper's room
      building(n('storage-wood'), {
        walls: [...plain(manner, { x: -2.6, z: -1.9, w: 2.4, h: 2.7, d: 2.6 }), ...door(manner, -2.6, -0.55, 0, 1.1, 2)],
        detail: [...shelter(1.3, -1.2, 4.6, 4, 3), ...logPile(1.3, -2.1, 3.4), ...logPile(1.3, -0.4, 3.4), ...logPile(1.6, 2.4, 2.8), crate(-2.6, 1.6), crate(-1.7, 2.2, 0.7)],
      }),
    ],
    'storage-stone': [
      // فناء بسور منخفض وصفوف حجارة منحوتة / A low-walled yard with rows of dressed stone
      building(n('storage-stone'), {
        base: [...lowWall(manner, 0, -3.1, 7, true, 1.3), ...lowWall(manner, -3.4, 0, 6, false, 1.3), ...lowWall(manner, 3.4, 0, 6, false, 1.3)],
        walls: [...plain(manner, { x: -1.9, z: -1.7, w: 2.6, h: 2.7, d: 2.4 }), ...door(manner, -1.9, -0.45, 0, 1.1, 2)],
        detail: [...stoneStack(1.6, -1.9), ...stoneStack(1.6, 0.3), ...stoneStack(-1.8, 1.7), boulder(2.5, 2.4, 0.6, 3), boulder(1.5, 2.7, 0.4, 7)],
      }),
    ],
    'storage-metal': [
      // خزنة طين متينة ببرج حراسة وصناديق وسبائك / A sturdy mud vault with a watch tower, crates and ingots
      building(n('storage-metal'), {
        walls: [...plain(manner, { x: 0.6, z: -1.2, w: 5, h: 3.3, d: 4 }), ...door(manner, 0.6, 0.85, 0, 1.5, 2.2), ...squareTower(manner, -2.7, -1.8, 1.9, 5.2)],
        detail: [
          crate(-1.6, 2, 0.8), crate(2.8, 2, 0.9), crate(2.8, 2, 0.6, 0.76),
          ...[[0, IRON], [1, COPPER], [2, SILVER]].flatMap(([i, color]): Shape[] => [0, 0.2].map((y): Shape => ({ kind: 'block', x: -0.5 + (i as number) * 0.95, y, z: 2.5, w: 0.75 - y, h: 0.2, d: 0.45, color: color as Rgb }))),
        ],
      }),
    ],
    'storage-water': [
      // خزان مرتفع الحافة بماء ظاهر وجرار حوله / A raised cistern showing its water, with jars around it
      building(n('storage-water'), {
        // الرصيف إطار حول الماء حتى لا يغطيه / The paving is a frame around the water so it never covers it
        base: [[0, -2.75, 7, 1.1], [0, 2.75, 7, 1.1], [-2.95, 0, 1.1, 4.4], [2.95, 0, 1.1, 4.4]].map(([x, z, w, d]): Shape => ({ kind: 'block', x, y: 0, z, w, h: 0.22, d, color: STONE, surface: 'stone' })),
        walls: [...lowWall(manner, 0, -2.2, 5, true, 1), ...lowWall(manner, 0, 2.2, 5, true, 1), ...lowWall(manner, -2.4, 0, 4.6, false, 1), ...lowWall(manner, 2.4, 0, 4.6, false, 1)],
        detail: [jar(-3.1, 2.7, 1.1), jar(-2.3, 2.9, 0.9), jar(3.1, 2.7, 1), jar(3, -2.8, 0.9), ...shelter(-3, -2.6, 1.6, 1.4, 2.4)],
        water: { x: 0, z: 0, size: 5 },
      }),
    ],
    'storage-central': [
      // بيت مال كبير: قاعة ببرجين وفناء مسور فيه صوامع وصناديق، أكبر من كل مخزن فرعي / A great store: a hall with two towers and a walled yard of silos and crates, larger than any sub-store
      building(n('storage-central'), {
        base: [{ kind: 'block', x: 0, y: 0, z: 0, w: 8, h: 0.22, d: 7.8, round: 0.3, color: STONE, surface: 'stone' }, ...lowWall(manner, -2.6, 3.5, 2.6, true, 1.2), ...lowWall(manner, 2.6, 3.5, 2.6, true, 1.2), ...lowWall(manner, -3.8, 1.6, 3.6, false, 1.2), ...lowWall(manner, 3.8, 1.6, 3.6, false, 1.2)],
        walls: [
          ...plain(manner, { x: 0, z: -1.9, w: 5, h: 4.1, d: 3.4 }), ...door(manner, 0, -0.15, 0, 1.8, 2.6),
          // باب تحميل ونافذتان في الظهر، فلا يبدو أصم حين يواجه طريقًا خلفه / A loading door and two windows at the back, so it is not blank when it faces a road behind it
          ...door(manner, 0, -3.6, Math.PI, 1.5, 2.2), ...[-1.6, 1.6].flatMap((x) => windowFrame(manner, x, 1.6, -3.6, Math.PI)),
          ...squareTower(manner, -3, -2.2, 1.9, 6), ...squareTower(manner, 3, -2.2, 1.9, 6),
          ...[-2.6, 2.6].flatMap((x): Shape[] => [
            { kind: 'turned', x, y: 0.2, z: 1.5, sides: 14, color: MUD, profile: [[0, 0.95], [1.7, 0.92], [2.3, 0.7], [2.7, 0.3], [2.95, 0]] },
            { kind: 'plate', outline: 'arch', x, y: 0.2, z: 2.42, w: 0.6, h: 1, d: 0.18, color: WOOD, surface: 'wood' },
          ]),
        ],
        panes: [-1.6, 1.6].map((x) => windowPane(x, 1.6, -3.6, Math.PI)),
        detail: [crate(-1, 1.2, 0.8), crate(-1, 1.2, 0.6, 0.76), crate(1, 0.9, 0.8), jar(1.1, 2, 0.9), jar(-1.2, 2.2, 0.8)],
      }),
    ],
    utility: [building(n('utility'), { base: [{ kind: 'block', x: 0, y: 0, z: 0, w: 7.6, h: 0.5, d: 6.4, round: 0.4, color: STONE, surface: 'stone' }], walls: [...squareTower(manner, -1.9, -0.6, 3, 6), ...plain(manner, { x: 1.8, z: -0.8, w: 3.4, h: 3, d: 3.6 }), ...door(manner, 1.8, 0.95)], detail: [jar(3.2, 2, 1, 0.5), jar(2.5, 2.3, 0.8, 0.5)] })],

    pond: [building(n('pond'), { detail: [...pondShore()], water: { x: 0, z: 0, size: 7.4 } })],
    garden: [building(n('garden'), { base: gardenBeds(manner), detail: [palm(-2.6, -2.6, 5, 12), palm(2.6, -2.4, 4.4, 12), palm(-2.5, 2.6, 4.2, 11), ...shelter(2.2, 2.3, 2.6, 2.2, 2.3), { kind: 'block', x: 2.2, y: 0, z: 2.2, w: 1.8, h: 0.42, d: 0.5, color: WOOD, surface: 'wood' }] })],
    park: [building(n('park'), { base: gardenBeds(manner), detail: [...pondRing(1.5), palm(-2.6, -2.6, 5.2, 12), palm(2.5, -2.6, 4.8, 12), palm(-2.6, 2.6, 4.5, 12), palm(2.4, 2.4, 5, 12)], water: { x: 0, z: 0, size: 2.7 } })],
  };
}

/** حامل رماح ودروع / A rack of spears and shields */
function weaponRack(x: number, z: number): Shape[] {
  return [
    pole(x - 0.8, z, 1.3), pole(x + 0.8, z, 1.3), rail(x, 1.1, z, 1.7, true),
    ...[-0.55, -0.2, 0.2, 0.55].map((o) => pole(x + o, z + 0.12, 2)),
    ...[-0.4, 0.4].map((o): Shape => ({ kind: 'plate', outline: 'arch', x: x + o, y: 0.25, z: z + 0.25, w: 0.5, h: 0.65, d: 0.1, color: RED })),
  ];
}

/** مئذنة طين مستديرة تضيق نحو أعلاها، بشرفة وشريطين جصيين وقبة وهلال / A round mud minaret narrowing upward, with a balcony, two plaster bands, a dome and a crescent */
function minaret(x: number, z: number): Shape[] {
  const ring = (y: number, r: number, h: number): Shape => ({ kind: 'turned', x, y, z, sides: 14, color: PLASTER, profile: [[0, r], [h, r]] });
  return [
    { kind: 'turned', x, y: 0, z, sides: 14, color: MUD, profile: [[0, 1.05], [0.4, 1], [8.2, 0.68], [8.35, 0.98], [8.75, 0.98], [8.78, 0.55], [10.3, 0.5]] },
    ring(3, 0.94, 0.22), ring(6, 0.82, 0.22), ring(8.55, 1.01, 0.22),
    { kind: 'turned', x, y: 10.3, z, sides: 14, color: PLASTER, profile: [[0, 0.62], [0.12, 0.62], [0.5, 0.5], [0.85, 0.26], [1.05, 0.04]] },
    pole(x, z, 0.7, 0.035, 11.3),
    ...crescent(x, 12.3, z, 0.3, GOLD),
  ];
}

/** هلال: قوس من قطع صغيرة، مفتوح إلى أعلى ما لم يُدَر / A crescent: an arc of small pieces, open upward unless turned */
function crescent(x: number, y: number, z: number, r: number, color: Rgb, turn = 0): Shape[] {
  return Array.from({ length: 9 }, (_, i): Shape => {
    const a = Math.PI * (0.78 + (i / 8) * 1.44) + turn;
    const thick = 0.1 + 0.09 * Math.sin((i / 8) * Math.PI);
    return { kind: 'block', x: x + Math.cos(a) * r, y: y + Math.sin(a) * r - 0.07, z, w: thick, h: 0.14, d: 0.07, color };
  });
}

/** هدف رماية من القش على حامل / A straw archery target on a stand */
function target(x: number, z: number): Shape[] {
  return [
    pole(x - 0.35, z, 1.5), pole(x + 0.35, z, 1.5),
    { kind: 'block', x, y: 0.55, z: z + 0.1, w: 1, h: 1, d: 0.22, color: THATCH, surface: 'thatch' },
    { kind: 'block', x, y: 0.88, z: z + 0.2, w: 0.34, h: 0.34, d: 0.08, color: RED },
  ];
}

/** مثلثات بيضاء حول صومعة مستديرة / White triangles around a round silo */
function triangleRing(x: number, y: number, z: number, r: number): Shape[] {
  const n = Math.round(r * 9);
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return { kind: 'plate', outline: 'triangle', x: x + Math.sin(a) * r * 0.985, y, z: z + Math.cos(a) * r * 0.985, yaw: a, w: 0.32, h: 0.32, d: 0.08, color: PLASTER };
  });
}

/** حجارة وقصب متفرقة على شاطئ بركة / Stones and reeds scattered on a pond's shore */
function pondShore(): Shape[] {
  const out: Shape[] = [];
  for (let i = 0; i < 17; i++) {
    const a = (i / 17) * Math.PI * 2 + scatter(i) * 0.3;
    const r = 3.55 + scatter(i * 5) * 0.4;
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    if (i % 3 === 0) out.push(...reeds(x, z, 2));
    else out.push(boulder(x, z, 0.24 + scatter(i * 9) * 0.38, i));
  }
  return out;
}

const pondRing = (r: number): Shape[] => Array.from({ length: 12 }, (_, i) => {
  const a = (i / 12) * Math.PI * 2;
  return { kind: 'block', x: Math.cos(a) * r, y: 0, z: Math.sin(a) * r, yaw: -a + Math.PI / 2, w: r * 0.54, h: 0.5, d: 0.4, round: 0.12, color: STONE, surface: 'stone' };
});

/** أحواض حديقة خضراء بشجيرات وزهور داخل حافة / Green garden beds with shrubs and flowers inside a border */
function gardenBeds(manner: Manner): Shape[] {
  const out: Shape[] = [...lowWall(manner, 0, -4, 8, true, 0.55), ...lowWall('oasis', -4, 0, 8, false, 0.45), ...lowWall('oasis', 4, 0, 8, false, 0.45)];
  for (let i = 0; i < 26; i++) {
    const x = (scatter(i) - 0.5) * 7.2;
    const z = (scatter(i + 40) - 0.5) * 7.2;
    // ممر أوسط مفتوح / An open middle path
    if (Math.abs(x) < 0.9 || Math.hypot(x, z) < 2) continue;
    out.push(tuft(x, z, 0.4 + scatter(i * 3) * 0.5, 0.45, 9, i % 5 === 0 ? RED : i % 4 === 0 ? GOLD : LEAF));
  }
  return out;
}

/** أشكال المستوطنة، ثم القرية، ثم البلدة النجدية / The settlement's, the village's, then the Najdi town's looks */
export const OASIS_LOOKS: LookSet = looks('oasis');
export const VILLAGE_LOOKS: LookSet = looks('oasis', true);
export const NAJDI_LOOKS: LookSet = looks('najdi');

// ===== الطبيعة / Nature =====

/** نباتات وصخور الواحة: مفصّلة للقريب وخفيفة للبعيد / Oasis plants and rocks: detailed near, light far */
export const OASIS_NATURE: Record<string, Shape[]> = {
  'palm-tall': [palm(0, 0, 7.4, 15), tuft(0.3, 0.2, 0.6, 0.5, 8, LEAF_DRY)],
  'palm-mid': [palm(0, 0, 5.6, 14)],
  'palm-pair': [palm(-0.7, 0, 6.6, 13), palm(0.8, 0.5, 4.6, 12), tuft(0, 0.6, 0.9, 0.7, 10, LEAF)],
  'palm-far': [{ ...palm(0, 0, 6.4, 13), leaflets: 2 } as Shape],
  shrub: [tuft(0, 0, 0.95, 0.9, 14, LEAF), tuft(0.5, 0.3, 0.7, 0.7, 10, REED), tuft(-0.4, 0.4, 0.6, 0.6, 9, LEAF)],
  'dry-bush': [tuft(0, 0, 0.75, 0.8, 13, LEAF_DRY), tuft(0.4, -0.3, 0.5, 0.5, 8, THATCH)],
  grass: [tuft(0, 0, 0.5, 0.35, 8, REED), tuft(0.6, 0.4, 0.42, 0.3, 7, LEAF), tuft(-0.5, 0.5, 0.45, 0.3, 7, LEAF_DRY)],
  rocks: [boulder(0, 0, 0.7, 3), boulder(0.9, 0.4, 0.42, 5), boulder(-0.5, 0.8, 0.3, 8, ROCK)],
  outcrop: [boulder(0, 0, 1.7, 3), boulder(1.7, 0.7, 1.1, 5, STONE), boulder(-1.2, 1.3, 0.8, 8), boulder(-1.4, -0.9, 1, 12, STONE), boulder(0.8, -1.5, 0.6, 15)],
};
/** مسار نوع طبيعة مرسوم من الأشكال / The path of a nature kind drawn from shapes */
export const natureShape = (name: keyof typeof OASIS_NATURE & string): string => `${SHAPES}nature:${name}`;
