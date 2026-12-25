// مسؤولية الملف: مادة أرض الواحة تمزج خامات Poly Haven — رمل متنوع اللون في كل مكان، وخضرة حول الماء والأرض الخصبة، ودروب مدكوكة
// تحت الطرق والمباني، وتربة محروثة تحت الحقول وفي مجاري القنوات
// File responsibility: the oasis ground material blending Poly Haven textures — colour-varied sand everywhere, green around water and fertile
// land, packed tracks under roads and buildings, tilled soil under fields and in canal beds
//
// خريطة المزج الأولى ترسم من حالة الدولة، ولا يُعاد رسمها إلا عند تغيّر ما يُرسم؛ والثانية: الأحمر رمل أدكن من بذرة العالم يكسر تكرار
// الخامة، والأخضر عشب حول الماء، ويُمحيان تحت التراب والتربة، والأزرق بلاط حجري لساحة مجمع الحكم.
// The first blend map is painted from the nation's state, repainted only when what it shows changes; in the second, red is darker sand from
// the world seed that breaks up repetition, green is grass around water, both erased under dirt and soil, and blue is stone paving.

import { Color3, DynamicTexture, Texture, type Mesh, type Scene } from '@babylonjs/core';
import { MixMaterial } from '@babylonjs/materials/mix';
import { createNoise } from '../core/noise';
import { scatter } from '../assets/oasis-shapes';
import type { World } from '../core/types';
import { stonePaving } from './stone-paving';
import { WATERWAY } from './waterways';
import { sharedCorners, windingPaths, type PathPoint } from './winding-path';

const TEXTURES = `${import.meta.env.BASE_URL}textures/ground/`;
/** عدد المربعات التي تغطيها خامة الرمل والدروب مرة واحدة / Tiles covered by one repeat of the sand and track textures */
const SAND_REPEAT_TILES = 3;
/** بدائل الأرض بتكرار مختلف حتى لا تتطابق نقوشها / Ground variants repeat differently so their patterns never line up */
const VARIANT_REPEAT_TILES = 4.3;
const SOIL_REPEAT_TILES = 1;
/** الرصف الحجري يتكرر كل مربع / Stone paving repeats every tile */
const PAVING_REPEAT_TILES = 1;
/** تفاوت عرض الأزقة حول العرض الأساسي / How much alley widths vary around the base width */
const ALLEY_VARIATION = 0.3;
/** عرض الشارع المرصوف، وعرض الممر من باب البيت إلى طريقه وخفته، كنسب من المربع / Paved street width, and the width and faintness of a doorstep path, as tile fractions */
const STREET_WIDTH = 0.34;
/** عرض الشارع الرئيسي الترابي وميله، من البوابة إلى الساحة / The main dirt street's width and sway, from the gate to the plaza */
const AVENUE_WIDTH = 0.42;
const AVENUE_SWAY = 0.05;
const FOOTPATH_WIDTH = 0.1;
const FOOTPATH_ALPHA = 0.55;
/** اتساع الخضرة على ضفاف المجاري بالمربعات، وكثافتها / How wide greenery spreads along waterways in tiles, and its density */
const BANK_GREEN = 0.62;
const GREEN_PEAK = 0.85;
/** لون الأرض كلها: أدفأ وأهدأ من المباني / The whole ground's tint: warmer and calmer than the buildings */
const GROUND_TINT = new Color3(0.9, 0.86, 0.79);
/** عدد عينات الضوضاء لكل مربع في خريطة البقع / Noise samples per tile in the patch map */
const PATCH_SAMPLES = 4;
/** حلقات التدرج حول التراب: كل حلقة أوسع وأخف من التي قبلها / Fade rings around dirt: each ring wider and fainter than the last */
const FADE_RINGS = [{ grow: 0.2, alpha: 0.16 }, { grow: 0.13, alpha: 0.24 }, { grow: 0.07, alpha: 0.4 }, { grow: -0.02, alpha: 1 }];

/** ما يُرسم على الأرض / What is painted on the ground */
export interface GroundMarks {
  /** مربعات التراب: المباني ومبنى الحكم / Dirt tiles: buildings and the government building */
  dirt: { x: number; z: number }[];
  /** مربعات التربة المحروثة: الحقول / Tilled soil tiles: fields */
  soil: { x: number; z: number }[];
  /** حواف الدروب الترابية، وعرضها كنسبة من المربع وميلها عن الخط المستقيم / Dirt road edges, their width as a tile fraction and sway off the straight line */
  roads: string[];
  roadWidth?: number;
  roadSway?: number;
  /** الشوارع الرئيسية المرصوفة بالحجر، مستقيمة / The main streets, stone-paved and straight */
  streets?: string[];
  /** الشارع الرئيسي الترابي، أعرض من الأزقة / The main dirt street, wider than the alleys */
  avenue?: string[];
  /** زوايا طرق تظهر في غير موضعها على الشبكة (الطريق الملاصق للسور) / Road corners shown off their grid spot (the road hugging the wall) */
  movedCorners?: [string, PathPoint][];
  /** قطع الطريق المحيطي المرصوف، كل قطعة مضلع بعرضها / The paved ring road's pieces, each a polygon of its own width */
  ring?: PathPoint[][];
  /** ساحة ترابية مفتوحة أمام مجمع الحكم / An open dirt square before the government compound */
  square?: Rect;
  /** ممرات المشاة من أبواب المباني إلى طرقها / Footpaths from the buildings' doors to their roads */
  footpaths?: [PathPoint, PathPoint][];
  /** مستطيلات البلاط الحجري بإحداثيات المربعات / Paving rectangles in tile coordinates */
  paving?: Rect[];
  /** حواف قنوات الري والجداول: مجرى من التربة على ضفتيه خضرة / Canal and stream edges: a bed of soil with green banks */
  canals?: string[];
  streams?: string[];
  /** أفلاج مبنية بحواف حجرية قرب الحقول / Built channels with stone sides, by the fields */
  falaj?: string[];
  /** مواضع خضراء (برك وآبار وأرض خصبة) بنصف قطرها بالمربعات / Green spots (ponds, wells, fertile land) with their radius in tiles */
  green?: (PathPoint & { r: number })[];
}

/** مستطيل بإحداثيات المربعات (قد تكون كسرية) / A rectangle in tile coordinates (may be fractional) */
export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export class GroundPainter {
  private readonly mask: DynamicTexture;
  private readonly patches: DynamicTexture;
  /** بقع الرمل قبل محوها تحت التراب، تُرسم مرة واحدة / Sand patches before erasing under dirt, drawn once */
  private readonly patchBase: HTMLCanvasElement;
  private readonly px: number;
  private readonly seed: number;
  private signature = '';

  constructor(scene: Scene, mesh: Mesh, world: World, resolution: number) {
    const { tilesX, tilesZ, seed } = world.settings;
    this.seed = seed;
    this.px = resolution / Math.max(tilesX, tilesZ);
    const size = { width: Math.round(tilesX * this.px), height: Math.round(tilesZ * this.px) };
    this.mask = new DynamicTexture('ground-mask', size, scene, true);
    this.patches = new DynamicTexture('ground-patches', size, scene, true);
    for (const t of [this.mask, this.patches]) {
      t.wrapU = Texture.CLAMP_ADDRESSMODE;
      t.wrapV = Texture.CLAMP_ADDRESSMODE;
    }
    this.patchBase = patchCanvas(world, size.width, size.height);

    const material = new MixMaterial('ground-mat', scene);
    material.mixTexture1 = this.mask;
    material.mixTexture2 = this.patches;
    const layer = (name: string, repeat: number) => spread(new Texture(`${TEXTURES}${name}_color.jpg`, scene), repeat);
    const spread = (t: Texture, repeat: number) => {
      t.uScale = tilesX / repeat;
      t.vScale = tilesZ / repeat;
      t.anisotropicFilteringLevel = 8;
      return t;
    };
    material.diffuseTexture1 = layer('sand', SAND_REPEAT_TILES);
    material.diffuseTexture2 = layer('track', SAND_REPEAT_TILES);
    material.diffuseTexture3 = layer('soil', SOIL_REPEAT_TILES);
    material.diffuseTexture4 = material.diffuseTexture1;
    material.diffuseTexture5 = layer('sand_dry', VARIANT_REPEAT_TILES);
    material.diffuseTexture6 = layer('grass', VARIANT_REPEAT_TILES);
    material.diffuseTexture7 = spread(stonePaving(scene), PAVING_REPEAT_TILES);
    material.diffuseTexture8 = material.diffuseTexture1;
    material.diffuseColor = GROUND_TINT;
    // الشمس والقمر والضوء المحيط وأضواء البوابات / The sun, moon, ambient light and the gate lights
    material.maxSimultaneousLights = 8;
    material.specularColor = new Color3(0.02, 0.02, 0.02);
    mesh.material = material;
    this.paint({ dirt: [], soil: [], roads: [] });
  }

  /** رسم العلامات على الأرض إن تغيّرت / Paint the marks on the ground if they changed */
  paint(marks: GroundMarks): void {
    const signature = JSON.stringify(marks);
    if (signature === this.signature) return;
    this.signature = signature;
    const ctx = this.mask.getContext() as CanvasRenderingContext2D;
    const { width, height } = this.mask.getSize();
    // الأحمر = الرمل، الأخضر = التراب، الأزرق = التربة، والشفافية كاملة / Red = sand, green = dirt, blue = soil, full alpha
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgb(255,0,0)';
    ctx.fillRect(0, 0, width, height);
    this.drawMarks(ctx, marks, 'rgb(255,255,0)', 'rgb(255,0,255)');
    ctx.globalAlpha = 1;
    this.mask.update(false);

    // البقع تُمحى تحت التراب والتربة حتى لا تغطيهما / Patches are erased under dirt and soil so they never cover them
    const pc = this.patches.getContext() as CanvasRenderingContext2D;
    pc.globalAlpha = 1;
    pc.drawImage(this.patchBase, 0, 0);
    this.drawGreen(pc, marks);
    this.drawMarks(pc, marks, 'rgb(0,0,0)', 'rgb(0,0,0)');
    pc.globalAlpha = 1;
    // البلاط في القناة الزرقاء / Paving in the blue channel
    const px = this.px;
    pc.fillStyle = 'rgb(0,0,255)';
    for (const r of marks.paving ?? []) pc.fillRect(r.x0 * px, r.z0 * px, (r.x1 - r.x0) * px, (r.z1 - r.z0) * px);
    for (const shape of marks.ring ?? []) {
      polygon(pc, shape, px);
      pc.fill();
    }
    if (marks.streets?.length) {
      pc.strokeStyle = 'rgb(0,0,255)';
      pc.lineCap = 'round';
      pc.lineJoin = 'round';
      pc.lineWidth = px * STREET_WIDTH;
      this.trace(pc, marks.streets, 0, roadJoins(marks), new Map(marks.movedCorners));
      pc.stroke();
    }
    this.patches.update(false);
  }

  /** مسار متعرج إلى خط على لوحة الرسم / A winding path into a canvas line */
  private trace(ctx: CanvasRenderingContext2D, edges: string[], sway: number, pins: ReadonlySet<string>, moved?: ReadonlyMap<string, PathPoint>): void {
    ctx.beginPath();
    for (const path of windingPaths(edges, this.seed, sway, pins, moved)) path.forEach((p, i) => (i ? ctx.lineTo(p.x * this.px, p.z * this.px) : ctx.moveTo(p.x * this.px, p.z * this.px)));
  }

  /** خضرة تتلاشى حول الماء والأرض الخصبة / Greenery fading out around water and fertile land */
  private drawGreen(ctx: CanvasRenderingContext2D, marks: GroundMarks): void {
    const px = this.px;
    ctx.save();
    // القناة الخضراء وحدها تتغير / Only the green channel changes
    ctx.globalCompositeOperation = 'lighten';
    for (const g of marks.green ?? []) {
      const fade = ctx.createRadialGradient(g.x * px, g.z * px, 0, g.x * px, g.z * px, g.r * px);
      fade.addColorStop(0, `rgb(0,${255 * GREEN_PEAK},0)`);
      fade.addColorStop(0.55, `rgb(0,${255 * GREEN_PEAK * 0.8},0)`);
      fade.addColorStop(1, 'rgb(0,0,0)');
      ctx.fillStyle = fade;
      ctx.fillRect((g.x - g.r) * px, (g.z - g.r) * px, g.r * 2 * px, g.r * 2 * px);
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const channels = waterMarks(marks);
    for (const { kind, edges } of channels.sets) {
      if (!edges.length) continue;
      this.trace(ctx, edges, WATERWAY[kind].sway, channels.pins);
      for (const [grow, level] of [[1, 0.25], [0.7, 0.55], [0.42, 0.85]]) {
        ctx.lineWidth = px * (WATERWAY[kind].half * 2 + BANK_GREEN * grow);
        ctx.strokeStyle = `rgb(0,${255 * GREEN_PEAK * level},0)`;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /** رسم التراب (المباني والطرق) والتربة بحواف متدرجة / Draw dirt (buildings and roads) and soil with faded edges */
  private drawMarks(ctx: CanvasRenderingContext2D, marks: GroundMarks, dirt: string, soil: string): void {
    const px = this.px;
    // حلقات متتالية تتسع وتخف فيذوب التراب في الرمل تدريجيًا / Successive wider, fainter rings so dirt melts into the sand
    const faded = (draw: (grow: number) => void) => {
      for (const ring of FADE_RINGS) {
        ctx.globalAlpha = ring.alpha;
        draw(px * ring.grow);
      }
    };
    const joins = roadJoins(marks);
    const moved = new Map(marks.movedCorners);
    const channels = waterMarks(marks);
    ctx.fillStyle = dirt;
    ctx.strokeStyle = dirt;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    faded((grow) => {
      for (const t of marks.dirt) roundRect(ctx, t.x * px + px * 0.08 - grow, t.z * px + px * 0.08 - grow, px * 0.84 + grow * 2, px * 0.84 + grow * 2, px * 0.18 + grow);
      const { square } = marks;
      if (square) roundRect(ctx, square.x0 * px - grow, square.z0 * px - grow, (square.x1 - square.x0) * px + grow * 2, (square.z1 - square.z0) * px + grow * 2, px * 0.3 + grow);
      // كل زقاق بعرضه، والشارع المرصوف على فرشة تراب أعرض منه / Each alley has its own width; a paved street lies on a wider dirt bed
      windingPaths(marks.roads, this.seed, marks.roadSway ?? 0.1, joins, moved).forEach((path, i) => {
        ctx.lineWidth = px * (marks.roadWidth ?? 0.24) * (1 + (scatter(i + path.length) - 0.5) * 2 * ALLEY_VARIATION) + grow * 2;
        ctx.beginPath();
        path.forEach((p, k) => (k ? ctx.lineTo(p.x * px, p.z * px) : ctx.moveTo(p.x * px, p.z * px)));
        ctx.stroke();
      });
      // فرشة تراب تحت الطريق المحيطي المرصوف / A dirt bed under the paved ring road
      ctx.lineWidth = Math.max(0.1, grow * 2);
      for (const shape of marks.ring ?? []) {
        polygon(ctx, shape, px);
        ctx.fill();
        if (grow > 0) ctx.stroke();
      }
      ctx.lineWidth = px * AVENUE_WIDTH + grow * 2;
      this.trace(ctx, marks.avenue ?? [], AVENUE_SWAY, joins, moved);
      ctx.stroke();
      ctx.lineWidth = px * (STREET_WIDTH + 0.06) + grow * 2;
      this.trace(ctx, marks.streets ?? [], 0, joins, moved);
      ctx.stroke();
    });
    ctx.globalAlpha = FOOTPATH_ALPHA;
    ctx.lineWidth = px * FOOTPATH_WIDTH;
    ctx.beginPath();
    for (const [a, b] of marks.footpaths ?? []) {
      ctx.moveTo(a.x * px, a.z * px);
      // انحناءة خفيفة كأثر الأقدام / A slight bend, as feet wear it
      const bend = (scatter(a.x * 3 + a.z * 7) - 0.5) * 0.3;
      ctx.quadraticCurveTo(((a.x + b.x) / 2 + (b.z - a.z) * bend) * px, ((a.z + b.z) / 2 + (b.x - a.x) * bend) * px, b.x * px, b.z * px);
    }
    ctx.stroke();
    ctx.fillStyle = soil;
    ctx.strokeStyle = soil;
    faded((grow) => {
      for (const t of marks.soil) roundRect(ctx, t.x * px + px * 0.06 - grow, t.z * px + px * 0.06 - grow, px * 0.88 + grow * 2, px * 0.88 + grow * 2, px * 0.1 + grow);
      // طين رطب على الضفتين يربط الماء بالأرض / Wet mud on both banks ties the water to the land
      for (const { kind, edges } of channels.sets) {
        ctx.lineWidth = px * WATERWAY[kind].half * 3.2 + grow * 0.8;
        this.trace(ctx, edges, WATERWAY[kind].sway, channels.pins);
        ctx.stroke();
      }
    });
  }
}

/** مسار مضلع بإحداثيات المربعات / A polygon's path from tile coordinates */
function polygon(ctx: CanvasRenderingContext2D, shape: PathPoint[], px: number): void {
  ctx.beginPath();
  shape.forEach((p, i) => (i ? ctx.lineTo(p.x * px, p.z * px) : ctx.moveTo(p.x * px, p.z * px)));
  ctx.closePath();
}

/** مستطيل ممتلئ بزوايا مستديرة / A filled rectangle with rounded corners */
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.max(0, Math.min(radius, w / 2, h / 2)));
  ctx.fill();
}

/** زوايا التقاء الأزقة بالشارع الرئيسي والمرصوف / Corners where alleys meet the main and the paved streets */
const roadJoins = (marks: GroundMarks): Set<string> => sharedCorners(marks.roads, marks.avenue ?? [], marks.streets ?? []);

/** المجاري بأنواعها، وزوايا التقائها / The waterways by kind, and the corners where they meet */
function waterMarks(marks: GroundMarks) {
  const sets = [{ kind: 'stream' as const, edges: marks.streams ?? [] }, { kind: 'canal' as const, edges: marks.canals ?? [] }, { kind: 'falaj' as const, edges: marks.falaj ?? [] }];
  return { sets, pins: sharedCorners(...sets.map((s) => s.edges)) };
}

/**
 * بقع الأرض: الأحمر رمل أدكن والأخضر عشب خفيف متفرق، من ضوضاء ناعمة ببذرة العالم، تُكبَّر بتنعيم إلى حجم الخريطة
 * Ground patches: red is darker sand and green sparse light grass, from smooth noise by the world seed, upscaled smoothly to the map size
 */
function patchCanvas(world: World, width: number, height: number): HTMLCanvasElement {
  const { tilesX, tilesZ, seed } = world.settings;
  const w = tilesX * PATCH_SAMPLES;
  const h = tilesZ * PATCH_SAMPLES;
  const dark = createNoise(seed + 303, 4);
  const grass = createNoise(seed + 404, 4);
  const small = document.createElement('canvas');
  small.width = w;
  small.height = h;
  const sctx = small.getContext('2d')!;
  const img = sctx.createImageData(w, h);
  // منحنى يحوّل الضوضاء إلى بقع متفرقة بحواف ناعمة / A curve turning noise into scattered soft-edged patches
  const patch = (n: number, from: number, to: number, peak: number) => Math.round(255 * peak * Math.min(1, Math.max(0, (n - from) / (to - from))));
  for (let z = 0; z < h; z++) {
    for (let x = 0; x < w; x++) {
      const i = (z * w + x) * 4;
      img.data[i] = patch(dark(x * 0.09, z * 0.09), 0.46, 0.72, 0.8);
      img.data[i + 1] = patch(grass(x * 0.06, z * 0.06), 0.56, 0.78, 0.42);
      img.data[i + 3] = 255;
    }
  }
  sctx.putImageData(img, 0, 0);
  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'medium';
  ctx.drawImage(small, 0, 0, width, height);
  return out;
}
