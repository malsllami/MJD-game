// مسؤولية الملف: رسم أسوار القرية وبواباتها التي يبنيها اللاعب على حواف المربعات، بطراز يتطور مع مستوى الحكم — سور طين منخفض،
// ثم سور أعلى بدعائم وأبراج، ثم سور نجدي بشرفات بيضاء وأبراج مزخرفة؛ وعند كل بوابة رئيسية مواقد نار تضيء المنطقة ليلًا.
// البوابة على ضلعين متجاورين رئيسية ببرجين ومصراعين، وعلى ضلع واحد صغيرة بفتحة أضيق وفانوس.
// File responsibility: draws the village walls and gates the player builds on tile edges, in a look that evolves with the government level —
// a low mud wall, then a taller one with buttresses and towers, then a Najdi wall with white merlons and decorated towers; every main gate has
// fire braziers that light the area at night. A gate on two adjacent edges is a main gate with two towers and door leaves; on one edge it is a
// small gate with a narrower opening and a lantern. Wall lengths are thin instances of one section, so drawing stays light

import { Color3, Matrix, Mesh, MeshBuilder, PointLight, Quaternion, StandardMaterial, TransformNode, Vector3, type Scene, type ShadowGenerator } from '@babylonjs/core';
import { banner, MUD, MUD_DARK, PLASTER, scatter, squareTower, STONE, triangleBand, WOOD, WOOD_DARK, type Manner, type Shape } from '../assets/oasis-shapes';
import { edgeCorners, isUnderConstruction, tileKey } from '../core/economy';
import type { BuildingDef, GameState, WallStyle, World } from '../core/types';
import { sampleHeight, worldHalfExtents } from '../core/world-gen';
import { TILE_METRES } from '../assets/village-kit';
import type { NightLights } from './day-night';
import { shapeMesh } from './oasis-mesh';
import { wallInSight, type Sight, type WallBody } from './wall-pick';

/** مقاسات كل طراز بالمتر؛ tower صفر بلا أبراج / Each style's measurements in metres; a zero tower means none */
const STYLES: Record<WallStyle, { height: number; width: number; tower: number; manner: Manner }> = {
  stakes: { height: 1.5, width: 0.5, tower: 0, manner: 'oasis' },
  palisade: { height: 2.7, width: 0.75, tower: 5.2, manner: 'oasis' },
  stone: { height: 3.3, width: 0.95, tower: 7.2, manner: 'najdi' },
};
/** طول مقطع السور المتكرر بالمتر / The repeated wall section's length in metres */
const SECTION = 2.2;
/** نصف عرض فتحة البوابة الرئيسية والصغيرة بالمتر / Half the main and the small gate opening in metres */
const GATE_HALF = 2.2;
const SMALL_GATE_HALF = 1.2;
/** الأبراج على الزوايا كل هذا العدد من الأضلاع على الأقل / Towers on corners at least this many edges apart */
const TOWER_EVERY = 3;
/** لون اللهب وضوء المصباح ليلًا / The flame colour and the lamp light at night */
const FIRE = new Color3(1, 0.52, 0.16);
const LAMP = new Color3(1, 0.84, 0.5);
/** زيادة ارتفاع أبراج البوابة الرئيسية والصغيرة عن السور بالمتر / How much taller the main and small gates stand than the wall, in metres */
const GATE_RISE = 2.8;
const SMALL_GATE_RISE = 0.7;
/** تفاوت ارتفاع مقاطع سور الطين / How much mud wall sections vary in height */
const UNEVEN = 0.09;
/** نصف سماكة الضغط على السور بالمربعات / The tap's half thickness on a wall, in tiles */
const TAP_HALF = 0.1;
/** مدى ضوء البوابة بالمربعات / The gate light's reach in tiles */
const GATE_LIGHT_TILES = 2.6;

interface Segment {
  a: Vector3;
  b: Vector3;
}

export class VillageWall {
  private root: TransformNode | null = null;
  private signature = '';
  private readonly metre: number;
  private readonly lamps: PointLight[] = [];
  private night = 0;
  private bodies: WallBody[] = [];

  constructor(
    private readonly scene: Scene,
    private readonly world: World,
    private readonly defs: Map<string, BuildingDef>,
    lights: NightLights,
    private readonly shadows: ShadowGenerator | null,
  ) {
    this.metre = world.settings.tileSize / TILE_METRES;
    lights.add(this.material('flame'), FIRE);
    lights.add(this.material('lantern'), LAMP);
    lights.watch((level) => {
      this.night = level;
      for (const l of this.lamps) l.intensity = 1.6 * level;
    });
  }

  /** يعيد الرسم عند تغيّر الأسوار المكتملة أو الطراز / Redraws when the finished walls or the style change */
  sync(state: GameState, now: number, style: WallStyle | null): void {
    const look = style ?? 'stakes';
    const built = state.walls.filter((w) => !isUnderConstruction(w, now));
    const model = (id: string) => this.defs.get(id)?.model;
    const walls = built.filter((w) => model(w.buildingId) === 'wall').map((w) => w.edge).sort();
    const gates = built.filter((w) => model(w.buildingId) === 'gate').map((w) => w.edge).sort();
    const signature = `${look}|${walls.join(';')}|${gates.join(';')}`;
    if (signature === this.signature) return;
    this.signature = signature;
    this.root?.dispose();
    for (const l of this.lamps) l.dispose();
    this.lamps.length = 0;
    this.root = null;
    const height = STYLES[look].height;
    this.bodies = [...walls.map((edge) => ({ edge, height: height * this.metre })), ...gates.map((edge) => ({ edge, height: (height + SMALL_GATE_RISE) * this.metre }))];
    if (!walls.length && !gates.length) return;
    this.root = new TransformNode('village-wall', this.scene);
    const openings = gateOpenings(gates);
    this.drawWall(look, this.segments([...walls, ...gates], openings.map((o) => ({ at: this.point(o.x, o.z), half: o.main ? GATE_HALF : SMALL_GATE_HALF }))));
    if (STYLES[look].tower) this.drawTowers(look, walls);
    for (const o of openings) this.drawGate(look, o);
  }

  /** ضلع السور المرسوم تحت شعاع النظر، من أسفله إلى أعلاه، أو null / The drawn wall edge under the view ray, foot to top, or null */
  pick(sight: Sight): string | null {
    return wallInSight(this.bodies, sight, (x, z) => this.point(x, z), TAP_HALF * this.world.settings.tileSize);
  }

  /** نقطة على الشبكة (قد تكون كسرية) فوق سطح الأرض / A grid point (possibly fractional) on the ground surface */
  private point(cx: number, cz: number): Vector3 {
    const { tileSize } = this.world.settings;
    const { halfX, halfZ } = worldHalfExtents(this.world);
    const x = cx * tileSize - halfX;
    const z = cz * tileSize - halfZ;
    return new Vector3(x, Math.max(0, sampleHeight(this.world, x, z)), z);
  }

  /** الأضلاع مقطوعة حول فتحات البوابات / The edges cut around the gate openings */
  private segments(edges: string[], gates: { at: Vector3; half: number }[]): Segment[] {
    const out: Segment[] = [];
    for (const edge of edges) {
      const [[ax, az], [bx, bz]] = edgeCorners(edge);
      const a = this.point(ax, az);
      const b = this.point(bx, bz);
      const length = Vector3.Distance(a, b);
      // مواضع الفتحات على الضلع (من 0 إلى طوله) / Opening positions along the edge (0 to its length)
      const cuts = gates
        .filter((g) => Math.abs(Vector3.Cross(b.subtract(a), g.at.subtract(a)).length()) < 1e-3 * length * length)
        .map((g) => ({ t: Vector3.Dot(g.at.subtract(a), b.subtract(a)) / length, gap: g.half * this.metre }))
        .filter((c) => c.t > -c.gap && c.t < length + c.gap)
        .sort((p, q) => p.t - q.t);
      let from = 0;
      for (const { t, gap } of cuts) {
        if (t - gap > from) out.push({ a: Vector3.Lerp(a, b, from / length), b: Vector3.Lerp(a, b, (t - gap) / length) });
        from = Math.max(from, t + gap);
      }
      if (from < length) out.push({ a: Vector3.Lerp(a, b, from / length), b });
    }
    return out;
  }

  /** جسم السور: مقطع طين واحد يتكرر على طول كل قطعة ويتمدد قليلًا ليملأها / The wall body: one mud section repeated along each piece, stretched slightly to fill it */
  private drawWall(style: WallStyle, segments: Segment[]): void {
    const m = this.metre;
    const matrices: Matrix[] = [];
    for (const { a, b } of segments) {
      const length = Vector3.Distance(a, b);
      if (length < 0.05) continue;
      const turn = Quaternion.FromEulerAngles(0, Math.atan2(b.x - a.x, b.z - a.z), 0);
      const count = Math.max(1, Math.round(length / (SECTION * m)));
      for (let i = 0; i < count; i++) {
        const at = Vector3.Lerp(a, b, (i + 0.5) / count);
        // سور الطين يرتفع وينخفض قليلًا على طوله، والنجدي مستوٍ / A mud wall rises and dips a little along its length; the Najdi one is level
        const rise = STYLES[style].manner === 'oasis' ? 1 + (scatter(at.x * 1.7 + at.z * 2.3) - 0.5) * 2 * UNEVEN : 1;
        matrices.push(Matrix.Compose(new Vector3(m, m * rise, length / count / SECTION), turn, at));
      }
    }
    this.instances(shapeMesh(this.scene, `wall-section-${style}`, sectionShapes(style)), null, matrices);
  }

  /** أبراج مربعة على زوايا السور / Square towers on the wall's corners */
  private drawTowers(style: WallStyle, edges: string[]): void {
    const { tower, manner } = STYLES[style];
    const picked: [number, number][] = [];
    for (const c of turningCorners(edges)) {
      const [x, z] = c.split(',').map(Number);
      if (!picked.some(([px, pz]) => Math.max(Math.abs(px - x), Math.abs(pz - z)) < TOWER_EVERY)) picked.push([x, z]);
    }
    const scale = new Vector3(this.metre, this.metre, this.metre);
    this.instances(shapeMesh(this.scene, `wall-tower-${style}`, squareTower(manner, 0, 0, 2.9, tower)), null, picked.map(([x, z]) => Matrix.Compose(scale, Quaternion.Identity(), this.point(x, z))));
  }

  /**
   * البوابة: برجان وعارضة ومصراعان مفتوحان للداخل، وأمامها ووراءها مواقد نار وضوء ليلي؛ والصغيرة دعامتان وفانوس
   * The gate: two towers, a lintel and leaves opened inward, with fire braziers on both faces and a night light; a small gate is two piers and a lantern
   */
  private drawGate(style: WallStyle, opening: Opening): void {
    const m = this.metre;
    const p = this.point(opening.x, opening.z);
    const turn = Quaternion.FromEulerAngles(0, opening.horizontal ? 0 : Math.PI / 2, 0);
    const scale = new Vector3(m, m, m);
    const kind = opening.main ? 'main' : 'small';
    this.instances(shapeMesh(this.scene, `gate-${kind}-${style}`, gateShapes(style, opening.main)), null, [Matrix.Compose(scale, turn, p)]);
    /** نقطة بالمتر من مركز البوابة / A point in metres from the gate's centre */
    const at = (along: number, up: number, out: number) => p.add((opening.horizontal ? new Vector3(along, up, out) : new Vector3(out, up, -along)).scale(m));

    if (!opening.main) {
      const lantern = Matrix.Compose(new Vector3(0.36 * m, 0.48 * m, 0.36 * m), Quaternion.Identity(), at(SMALL_GATE_HALF + 0.35, STYLES[style].height * 0.8, 0.62));
      this.instances(MeshBuilder.CreateBox('lantern', { size: 1 }, this.scene), this.material('lantern'), [lantern], false);
      return;
    }
    const flames = BRAZIERS.map(([x, z]) => Matrix.Compose(new Vector3(0.62 * m, 1.05 * m, 0.62 * m), Quaternion.Identity(), at(x, 1.75, z)));
    this.instances(MeshBuilder.CreateCylinder('flame', { height: 1, diameterTop: 0, diameterBottom: 1, tessellation: 7 }, this.scene), this.material('flame'), flames, false);
    const light = new PointLight('gate-light', at(0, 2.6, 0), this.scene);
    light.diffuse = FIRE;
    light.specular = Color3.Black();
    light.range = GATE_LIGHT_TILES * this.world.settings.tileSize;
    light.intensity = 1.6 * this.night;
    this.lamps.push(light);
  }

  /** شكل واحد بنسخ رقيقة كثيرة / One shape drawn as many thin instances */
  private instances(mesh: Mesh, material: StandardMaterial | null, matrices: Matrix[], castShadow = true): void {
    if (!matrices.length) {
      mesh.dispose();
      return;
    }
    mesh.parent = this.root;
    // null يبقي مادة الواحة المشتركة / null keeps the shared oasis material
    if (material) mesh.material = material;
    else mesh.makeGeometryUnique();
    mesh.isPickable = false;
    const buffer = new Float32Array(matrices.length * 16);
    matrices.forEach((mx, i) => mx.copyToArray(buffer, i * 16));
    mesh.thinInstanceSetBuffer('matrix', buffer, 16, true);
    mesh.thinInstanceRefreshBoundingInfo();
    if (castShadow) this.shadows?.addShadowCaster(mesh);
  }

  /** مادتا اللهب والفانوس، يضيئهما الليل / The flame and lantern materials, lit by night */
  private material(kind: 'flame' | 'lantern'): StandardMaterial {
    const name = `village-wall-${kind}`;
    const existing = this.scene.getMaterialByName(name) as StandardMaterial | null;
    if (existing) return existing;
    const m = new StandardMaterial(name, this.scene);
    m.specularColor = Color3.Black();
    m.diffuseColor = kind === 'flame' ? new Color3(0.95, 0.45, 0.12) : new Color3(0.92, 0.86, 0.66);
    return m;
  }
}

/** مقطع سور على محور z: جسم بحافة مستديرة، ودعامة في الوسيط، وشرفات ومثلثات في النجدي / A wall section along z: a soft-topped body, a buttress in the middle style, merlons and triangles when Najdi */
function sectionShapes(style: WallStyle): Shape[] {
  const { height: h, width: w, manner } = STYLES[style];
  const out: Shape[] = [{ kind: 'block', x: 0, y: 0, z: 0, w, h, d: SECTION + w * 0.2, batter: w * 0.1, color: MUD_DARK }];
  if (style !== 'stakes') out.push({ kind: 'block', x: 0, y: 0, z: 0, w: w + 0.5, h: h * 0.72, d: 0.55, round: 0.18, batter: 0.16, color: MUD_DARK });
  // قمة مستديرة بلون أفتح / A rounded, lighter coping
  out.push({ kind: 'turned', x: 0, y: h - 0.02, z: -SECTION / 2, tilt: Math.PI / 2, profile: [[0, w * 0.42], [SECTION, w * 0.42]], sides: 8, color: MUD });
  if (manner === 'najdi') {
    for (const z of [-0.75, 0, 0.75].map((v) => (v * SECTION) / 2.25)) {
      out.push({ kind: 'plate', outline: 'merlon', x: 0, y: h + w * 0.3, z, yaw: Math.PI / 2, w: 0.64, h: 0.66, d: 0.3, color: PLASTER });
      for (const s of [-1, 1]) out.push({ kind: 'plate', outline: 'triangle', x: s * w * 0.42, y: h - 0.75, z, yaw: Math.PI / 2, w: 0.36, h: 0.36, d: 0.08, color: PLASTER });
    }
  }
  return out;
}

/** مواضع المواقد من مركز البوابة الرئيسية بالمتر / The braziers' places from the main gate's centre in metres */
const BRAZIERS: [number, number][] = [[-GATE_HALF - 0.9, 1.9], [GATE_HALF + 0.9, 1.9], [-GATE_HALF - 0.9, -1.9], [GATE_HALF + 0.9, -1.9]];

/** بوابة على محور x / A gate along x */
function gateShapes(style: WallStyle, main: boolean): Shape[] {
  const { height, width, manner } = STYLES[style];
  const najdi = manner === 'najdi';
  const half = main ? GATE_HALF : SMALL_GATE_HALF;
  const pier = main ? 2 : 0.95;
  const tall = height + (main ? GATE_RISE : SMALL_GATE_RISE);
  const out: Shape[] = [-1, 1].flatMap((s) => (main ? squareTower(manner, s * (half + 0.9), 0, pier, tall) : [{ kind: 'block', x: s * (half + 0.35), y: 0, z: 0, w: pier, h: tall, d: width + 0.4, round: 0.2, batter: 0.06, color: MUD } as Shape]));
  if (!main) return [...out, { kind: 'block', x: 0, y: tall - 0.5, z: 0, w: half * 2 + 0.4, h: 0.28, d: 0.36, color: WOOD, surface: 'wood' }];
  const lintel = Math.min(tall - 1.1, 3.4);
  if (najdi) {
    out.push({ kind: 'block', x: 0, y: lintel, z: 0, w: half * 2 + 0.3, h: 1, d: 1.1, color: MUD }, ...triangleBand(0, lintel + 0.35, 0, half * 2, 1.12, 0.36));
    for (let i = -3; i <= 3; i++) out.push({ kind: 'plate', outline: 'merlon', x: i * 0.62, y: lintel + 0.95, z: 0, w: 0.56, h: 0.6, d: 0.3, color: PLASTER });
  } else {
    out.push({ kind: 'block', x: 0, y: lintel, z: 0, w: half * 2 + 1, h: 0.36, d: 0.5, color: WOOD, surface: 'wood' });
  }
  out.push(...banner(-half - 1.4, 1.15, 4.6), ...banner(half + 0.3, 1.15, 4.6));
  // مصراعان مفتوحان / Two open leaves
  for (const s of [-1, 1]) out.push({ kind: 'block', x: s * (half - 0.12), y: 0.05, z: -1, w: 0.14, h: lintel - 0.2, d: 1.9, color: WOOD_DARK, surface: 'wood' });
  for (const [x, z] of BRAZIERS) out.push({ kind: 'turned', x, y: 0, z, sides: 9, color: STONE, surface: 'stone', profile: [[0, 0.36], [0.2, 0.26], [0.95, 0.24], [1.25, 0.5], [1.3, 0.44]] });
  return out;
}

/** فتحة بوابة: مركزها على الشبكة واتجاه السور عندها / A gate opening: its grid centre and the wall's direction there */
interface Opening {
  x: number;
  z: number;
  horizontal: boolean;
  /** رئيسية (ضلعان فأكثر) أو صغيرة (ضلع واحد) / Main (two edges or more) or small (one edge) */
  main: boolean;
}

/**
 * فتحات البوابات: كل سلسلة أضلاع بوابة متجاورة على خط واحد بوابة واحدة في منتصفها (فضلعا البوابة عند نهاية طريق تتوسطهما زاويته)
 * Gate openings: each run of adjacent gate edges on one line is a single gate at its middle (so two gate edges at a road's end centre on its corner)
 */
export function gateOpenings(gates: string[]): Opening[] {
  const left = new Set(gates);
  const out: Opening[] = [];
  for (const start of gates) {
    if (!left.has(start)) continue;
    const horizontal = start[0] === 'h';
    const [, rest] = start.split(':');
    const [sx, sz] = rest.split(',').map(Number);
    // السلسلة تمتد على طول الخط في الاتجاهين / The run extends along the line both ways
    let lo = horizontal ? sx : sz;
    let hi = lo;
    const key = (i: number) => (horizontal ? `h:${i},${sz}` : `v:${sx},${i}`);
    while (left.has(key(lo - 1))) lo--;
    while (left.has(key(hi + 1))) hi++;
    for (let i = lo; i <= hi; i++) left.delete(key(i));
    const mid = (lo + hi + 1) / 2;
    const main = hi > lo;
    out.push(horizontal ? { x: mid, z: sz, horizontal, main } : { x: sx, z: mid, horizontal, main });
  }
  return out;
}

/** زوايا السور التي يتغير عندها اتجاهه / Wall corners where its direction turns */
function turningCorners(edges: string[]): string[] {
  const dirs = new Map<string, Set<string>>();
  for (const e of edges) {
    for (const [x, z] of edgeCorners(e)) {
      const k = tileKey(x, z);
      dirs.set(k, (dirs.get(k) ?? new Set()).add(e[0]));
    }
  }
  return [...dirs].filter(([, d]) => d.size > 1).map(([k]) => k).sort();
}
