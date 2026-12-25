// مسؤولية الملف: سطوح الماء الطبيعية — بركة بشاطئ متموج يتدرج من ضحل شفاف إلى عميق، ومجرى متعرج يذوب عند ضفتيه، ومادة الماء المتموجة
// File responsibility: natural water surfaces — a pond with a wavering shore grading from clear shallows to depth, a winding stream that fades at its banks, and the rippling water material

import { Color3, DynamicTexture, Mesh, StandardMaterial, Texture, VertexData, type Scene } from '@babylonjs/core';
import { createNoise } from '../core/noise';
import type { PathPoint } from './winding-path';

/** ألوان الضحل والعميق / Shallow and deep colours */
const SHALLOW = [0.52, 0.55, 0.4] as const;
const DEEP = [0.2, 0.32, 0.25] as const;
/** قيمة الحقل عند خط الشاطئ، ومدى تأثير كل مربع بركة بالمربعات / The field's value at the shoreline, and each pond tile's reach in tiles */
export const SHORE_LEVEL = 0.42;
const REACH = 1.05;
/** أقصى انحراف لشاطئ البركة الكبيرة عن حدود مربعاتها / How far a large pond's shore strays from its tiles' edges */
const SHORE_DRIFT = 0.8;
/** نصف قطر بركة من مربع واحد بالمربعات / A one-tile pond's radius in tiles */
export const POND_RADIUS = 0.62;
const SAMPLES_PER_TILE = 9;
/** سرعة انسياب التموج في البرك والمجاري / The ripple's drift speed in ponds and in streams */
const POND_DRIFT = 0.005;
const STREAM_DRIFT = 0.16;
/** تكرار التموج لكل مربع بركة؛ الواسع لا يُظهر نقشًا متكررًا عند انعكاس الشمس / Ripple repeats per pond tile; wide ones show no repeating pattern in the sun's glint */
const POND_RIPPLE = 0.21;

const mix = (t: number): [number, number, number] => [0, 1, 2].map((i) => SHALLOW[i] + (DEEP[i] - SHALLOW[i]) * t) as [number, number, number];
const ramp = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** حقل البركة: يكبر نحو العمق، وتلتحم المربعات المتجاورة، وتموّج الضوضاء الشاطئ / The pond field: grows toward depth, merges neighbouring tiles, and noise wavers the shore */
export function pondField(centres: readonly PathPoint[], seed: number): (x: number, z: number) => number {
  const noise = createNoise(seed + 606, 3);
  // البركة الكبيرة ينحني شاطئها، وحوض المربع الواحد يبقى مستديرًا / A large pond's shore bends; a one-tile basin stays round
  const drift = centres.length > 1 ? SHORE_DRIFT * 2 : 0;
  return (px, pz) => {
    const x = px + (noise(px * 0.8 + 70, pz * 0.8) - 0.5) * drift;
    const z = pz + (noise(px * 0.8, pz * 0.8 + 90) - 0.5) * drift;
    let sum = 0;
    for (const c of centres) {
      const q = 1 - ((x - c.x) ** 2 + (z - c.z) ** 2) / (REACH * REACH);
      if (q > 0) sum += q * q;
    }
    return sum ? sum + (noise(x * 2.3 + 40, z * 2.3 + 40) - 0.5) * 0.34 : 0;
  };
}

interface Buffers {
  positions: number[];
  colors: number[];
  uvs: number[];
  indices: number[];
}

function waterMesh(scene: Scene, name: string, b: Buffers, material: StandardMaterial): Mesh {
  const mesh = new Mesh(name, scene);
  const data = new VertexData();
  data.positions = b.positions;
  data.colors = b.colors;
  data.uvs = b.uvs;
  data.indices = b.indices;
  data.normals = b.positions.map((_, i) => (i % 3 === 1 ? 1 : 0));
  data.applyToMesh(mesh);
  mesh.hasVertexAlpha = true;
  mesh.material = material;
  mesh.isPickable = false;
  return mesh;
}

/** بركة على مربعات centres؛ unit ضلع المربع بوحدات المشهد، وplace تحوّل إحداثيات المربعات إلى موضع / A pond over the centre tiles; place turns tile coordinates into a position */
export function pondMesh(scene: Scene, centres: readonly PathPoint[], seed: number, place: (x: number, z: number) => [number, number, number]): Mesh {
  const field = pondField(centres, seed);
  const b: Buffers = { positions: [], colors: [], uvs: [], indices: [] };
  const ids = new Map<string, number>();
  const step = 1 / SAMPLES_PER_TILE;
  const cells = new Set<string>();
  const reach = Math.ceil((REACH + SHORE_DRIFT) * SAMPLES_PER_TILE);
  for (const c of centres) {
    const [ci, cj] = [Math.round(c.x / step), Math.round(c.z / step)];
    for (let i = -reach; i < reach; i++) for (let j = -reach; j < reach; j++) cells.add(`${ci + i},${cj + j}`);
  }
  const at = (i: number, j: number): number => {
    const key = `${i},${j}`;
    let index = ids.get(key);
    if (index === undefined) {
      const [x, z] = [i * step, j * step];
      const depth = field(x, z) - SHORE_LEVEL;
      index = b.positions.length / 3;
      ids.set(key, index);
      b.positions.push(...place(x, z));
      b.colors.push(...mix(ramp(0.02, 0.5, depth)), 0.94 * ramp(-0.05, 0.16, depth));
      b.uvs.push(x * POND_RIPPLE, z * POND_RIPPLE);
    }
    return index;
  };
  for (const cell of cells) {
    const [i, j] = cell.split(',').map(Number);
    if (![[0, 0], [1, 0], [0, 1], [1, 1]].some(([di, dj]) => field((i + di) * step, (j + dj) * step) > SHORE_LEVEL - 0.05)) continue;
    const [p, q, r, s] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
    b.indices.push(p, q, r, p, r, s);
  }
  return waterMesh(scene, 'pond', b, waterMaterial(scene, 'pond', POND_DRIFT, POND_DRIFT * 0.6));
}

/** مقطع المجرى: البعد عن الوسط نسبة لنصف العرض، والعمق، والشفافية / The stream's cross-section: distance from the middle over half the width, depth, and opacity */
const SECTION = [[-1.35, 0, 0], [-0.9, 0.05, 0.5], [-0.3, 0.7, 0.9], [0.3, 0.7, 0.9], [0.9, 0.05, 0.5], [1.35, 0, 0]] as const;

/** نقاط المسار التي يتلاشى عليها الطرف الحر / Path points over which a free end fades */
const FADE_POINTS = 4;

export interface Stream {
  path: PathPoint[];
  /** نصف العرض بالمربعات / Half the width in tiles */
  half: number;
  /** مجرى مبني: عرضه ثابت وحوافه مستقيمة / A built channel: constant width and straight sides */
  built?: boolean;
}

/** كل المجاري في مجسم واحد؛ العرض يتفاوت على طولها / Every stream in one mesh; widths vary along them */
export function streamMesh(scene: Scene, streams: readonly Stream[], seed: number, place: (x: number, z: number) => [number, number, number]): Mesh {
  const noise = createNoise(seed + 909, 2);
  const b: Buffers = { positions: [], colors: [], uvs: [], indices: [] };
  // الطرف الحر يضيق ويتلاشى في الأرض، والمشترك مع مجرى آخر يبقى مفتوحًا / A free end narrows and fades into the ground; one shared with another stream stays open
  const joins = new Map<string, number>();
  const key = (p: PathPoint) => `${p.x.toFixed(2)},${p.z.toFixed(2)}`;
  for (const { path } of streams) for (const end of [path[0], path[path.length - 1]]) joins.set(key(end), (joins.get(key(end)) ?? 0) + 1);
  const fade = (path: PathPoint[], i: number) => {
    const from = joins.get(key(path[0]))! < 2 ? ramp(-0.5, FADE_POINTS, i) : 1;
    const to = joins.get(key(path[path.length - 1]))! < 2 ? ramp(-0.5, FADE_POINTS, path.length - 1 - i) : 1;
    return from * to;
  };
  for (const { path, half, built } of streams) {
    let run = 0;
    const base = b.positions.length / 3;
    path.forEach((p, i) => {
      const [a, c] = [path[Math.max(0, i - 1)], path[Math.min(path.length - 1, i + 1)]];
      const length = Math.hypot(c.x - a.x, c.z - a.z) || 1;
      const [nx, nz] = [-(c.z - a.z) / length, (c.x - a.x) / length];
      if (i) run += Math.hypot(p.x - path[i - 1].x, p.z - path[i - 1].z);
      const open = fade(path, i);
      const wide = half * (built ? 1 : 0.78 + 0.5 * noise(p.x * 2.6, p.z * 2.6)) * (0.35 + 0.65 * open);
      SECTION.forEach(([off, depth, alpha], k) => {
        // كل ضفة تتموج وحدها / Each bank wavers on its own
        const waver = built ? 1 : 1 + (noise(p.x * 5 + k * 9, p.z * 5) - 0.5) * 0.35;
        b.positions.push(...place(p.x + nx * wide * off * waver, p.z + nz * wide * off * waver));
        b.colors.push(...mix(depth * open), alpha * open);
        b.uvs.push(run * 2.2, k * 0.24);
      });
      if (!i) return;
      const n = SECTION.length;
      for (let k = 0; k < n - 1; k++) {
        const q = base + (i - 1) * n + k;
        b.indices.push(q, q + 1, q + n, q + 1, q + n + 1, q + n);
      }
    });
  }
  return waterMesh(scene, 'streams', b, waterMaterial(scene, 'stream', -STREAM_DRIFT, 0));
}

/** مادة ماء بلون الرؤوس وشفافيتها وتموج ينساب / A water material using vertex colour and opacity with a drifting ripple */
function waterMaterial(scene: Scene, kind: string, driftU: number, driftV: number): StandardMaterial {
  const name = `water-${kind}`;
  const existing = scene.getMaterialByName(name) as StandardMaterial | null;
  if (existing) return existing;
  const m = new StandardMaterial(name, scene);
  m.specularColor = new Color3(0.26, 0.27, 0.25);
  m.specularPower = 40;
  m.backFaceCulling = false;
  m.zOffset = -2;
  const ripple = rippleTexture(scene);
  m.bumpTexture = ripple;
  scene.onBeforeRenderObservable.add(() => {
    const seconds = scene.getEngine().getDeltaTime() / 1000;
    ripple.uOffset = (ripple.uOffset + driftU * seconds) % 1;
    ripple.vOffset = (ripple.vOffset + driftV * seconds) % 1;
  });
  return m;
}

/** خريطة تموج ناعمة متكررة بلا فاصل / A soft seamless ripple normal map */
function rippleTexture(scene: Scene): DynamicTexture {
  const size = 128;
  const t = new DynamicTexture('ripple', { width: size, height: size }, scene, true);
  const ctx = t.getContext() as CanvasRenderingContext2D;
  const img = ctx.createImageData(size, size);
  // أمواج جيبية بترددات صحيحة تتكرر بلا فاصل / Sine waves at whole frequencies tile without a seam
  const waves = [[2, 3, 0.4], [5, -2, 1.7], [-3, 6, 2.9], [7, 5, 4.1], [-8, 3, 5.3]];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let dx = 0;
      let dy = 0;
      for (const [fx, fy, phase] of waves) {
        const c = Math.cos(((fx * x + fy * y) / size) * Math.PI * 2 + phase);
        dx += c * Math.sign(fx) * 0.22;
        dy += c * Math.sign(fy) * 0.22;
      }
      const i = (y * size + x) * 4;
      img.data[i] = 128 + dx * 60;
      img.data[i + 1] = 128 + dy * 60;
      img.data[i + 2] = 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  t.update();
  t.wrapU = Texture.WRAP_ADDRESSMODE;
  t.wrapV = Texture.WRAP_ADDRESSMODE;
  t.level = 0.12;
  return t;
}
