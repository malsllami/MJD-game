// مسؤولية الملف: هندسة أشكال الواحة — يحوّل قائمة أشكال إلى مصفوفات رؤوس مدمجة (موضع، اتجاه، خامة، لون) بلا اعتماد على محرك الرسم
// File responsibility: oasis shape geometry — turns a list of shapes into merged vertex arrays (position, normal, texture, colour), engine-free
//
// كل الأشكال تشترك في خامة واحدة من أربع خانات، فيكفي مجسم واحد لمبنى كامل. الجدران تدكن قرب الأرض لتبدو راسخة عليها.
// All shapes share one four-cell texture, so one mesh is enough for a whole building. Walls darken near the ground so they sit on it.

import { scatter, WOOD, type Rgb, type Shape, type Surface } from '../assets/oasis-shapes';

export interface Geometry {
  positions: number[];
  normals: number[];
  uvs: number[];
  colors: number[];
  indices: number[];
}

type V3 = [number, number, number];
/** نقطة على محيط الشكل واتجاهها للخارج / An outline point and its outward direction */
interface Rim { x: number; z: number; nx: number; nz: number }

/** خانة كل نقش في الخامة / Each pattern's cell in the texture */
export const SURFACE_CELLS: Record<Surface, readonly [number, number]> = { mud: [0, 0], thatch: [1, 0], stone: [0, 1], wood: [1, 1] };
/** الأمتار التي تغطيها خانة واحدة، وهامش يمنع تسرب الخانات المجاورة / Metres one cell covers, and a margin against bleeding between cells */
const CELL_METRES = 8;
const CELL_MARGIN = 0.03;
/** لون أسفل الجدار نسبة لأعلاه / A wall's foot colour relative to its top */
const FOOT_SHADE = 0.76;

class Sink {
  readonly g: Geometry = { positions: [], normals: [], uvs: [], colors: [], indices: [] };
  private origin: V3 = [0, 0, 0];
  private spin: V3 = [0, 0, 0];
  private cell: readonly [number, number] = SURFACE_CELLS.mud;
  private span = CELL_METRES;

  /** بدء شكل: موضعه ودورانه ونقشه وأكبر أبعاده / Start a shape: its place, rotation, pattern and largest extent */
  begin(s: Shape, extent: number): void {
    this.origin = [s.x, s.y, s.z];
    this.spin = [s.yaw ?? 0, s.tilt ?? 0, s.roll ?? 0];
    this.cell = SURFACE_CELLS[s.surface ?? 'mud'];
    this.span = Math.max(CELL_METRES, extent * 1.02);
  }

  private turn([x, y, z]: V3): V3 {
    const [yaw, tilt, roll] = this.spin;
    if (roll) [x, y] = [x * Math.cos(roll) - y * Math.sin(roll), x * Math.sin(roll) + y * Math.cos(roll)];
    if (tilt) [y, z] = [y * Math.cos(tilt) - z * Math.sin(tilt), y * Math.sin(tilt) + z * Math.cos(tilt)];
    if (yaw) [x, z] = [x * Math.cos(yaw) + z * Math.sin(yaw), z * Math.cos(yaw) - x * Math.sin(yaw)];
    return [x, y, z];
  }

  vertex(p: V3, n: V3, c: Rgb, shade = 1): number {
    const [ax, ay, az] = n.map(Math.abs);
    const [s, t] = ay > ax && ay > az ? [p[0], p[2]] : ax > az ? [p[2], p[1]] : [p[0], p[1]];
    const inCell = (v: number) => CELL_MARGIN + (1 - 2 * CELL_MARGIN) * Math.min(1, Math.max(0, 0.5 + v / this.span));
    const w = this.turn(p);
    const l = Math.hypot(...n) || 1;
    const g = this.g;
    g.positions.push(w[0] + this.origin[0], w[1] + this.origin[1], w[2] + this.origin[2]);
    g.normals.push(...this.turn([n[0] / l, n[1] / l, n[2] / l]));
    g.uvs.push((this.cell[0] + inCell(s)) / 2, (this.cell[1] + inCell(t)) / 2);
    g.colors.push(c[0] * shade, c[1] * shade, c[2] * shade, 1);
    return g.positions.length / 3 - 1;
  }

  triangle(a: V3, b: V3, c: V3, n: V3, color: Rgb, shades: V3 = [1, 1, 1]): void {
    this.g.indices.push(this.vertex(a, n, color, shades[0]), this.vertex(b, n, color, shades[1]), this.vertex(c, n, color, shades[2]));
  }

  quad(a: V3, b: V3, c: V3, d: V3, n: V3, color: Rgb, low = 1, high = 1): void {
    const i = [this.vertex(a, n, color, low), this.vertex(b, n, color, low), this.vertex(c, n, color, high), this.vertex(d, n, color, high)];
    this.g.indices.push(i[0], i[1], i[2], i[0], i[2], i[3]);
  }

  /** شريط بين محيطين على ارتفاعين؛ up مقدار توجه سطحه لأعلى / A band between two rims at two heights; up is how far it faces upward */
  band(lower: Rim[], y0: number, upper: Rim[], y1: number, color: Rgb, s0: number, s1: number): void {
    const n = lower.length;
    const inset = Math.max(...lower.map((p, i) => Math.hypot(p.x - upper[i].x, p.z - upper[i].z)));
    const inward = Math.hypot(upper[0].x, upper[0].z) <= Math.hypot(lower[0].x, lower[0].z) ? 1 : -1;
    const base = this.g.positions.length / 3;
    for (let i = 0; i <= n; i++) {
      const a = lower[i % n];
      const b = upper[i % n];
      const rise = y1 - y0;
      this.vertex([a.x, y0, a.z], [a.nx * rise, inset * inward, a.nz * rise], color, s0);
      this.vertex([b.x, y1, b.z], [b.nx * rise, inset * inward, b.nz * rise], color, s1);
      if (i < n) this.g.indices.push(base + i * 2, base + i * 2 + 2, base + i * 2 + 1, base + i * 2 + 1, base + i * 2 + 2, base + i * 2 + 3);
    }
  }

  cap(rim: Rim[], y: number, color: Rgb, shade = 1): void {
    const c = this.vertex([0, y, 0], [0, 1, 0], color, shade);
    const first = c + 1;
    for (const p of rim) this.vertex([p.x, y, p.z], [0, 1, 0], color, shade);
    for (let i = 0; i < rim.length; i++) this.g.indices.push(c, first + i, first + ((i + 1) % rim.length));
  }
}

/** محيط مستطيل بزوايا مستديرة / A rounded rectangle's outline */
function roundedRect(w: number, d: number, r: number): Rim[] {
  const radius = Math.max(0.01, Math.min(r, w / 2, d / 2));
  const out: Rim[] = [];
  for (const [q, sx, sz] of [[0, 1, 1], [1, -1, 1], [2, -1, -1], [3, 1, -1]]) {
    for (let i = 0; i <= 2; i++) {
      const a = (q + i / 2) * (Math.PI / 2);
      out.push({ x: sx * (w / 2 - radius) + Math.cos(a) * radius, z: sz * (d / 2 - radius) + Math.sin(a) * radius, nx: Math.cos(a), nz: Math.sin(a) });
    }
  }
  return out;
}

const circle = (r: number, sides: number, squash = 1): Rim[] => Array.from({ length: sides }, (_, i) => {
  const a = (i / sides) * Math.PI * 2;
  return { x: Math.cos(a) * r, z: Math.sin(a) * r * squash, nx: Math.cos(a), nz: Math.sin(a) };
});

/** يدمج كل الأشكال في مصفوفات واحدة / Merges every shape into one set of arrays */
export function shapeGeometry(shapes: readonly Shape[]): Geometry {
  const sink = new Sink();
  for (const s of shapes) draw(sink, s);
  return sink.g;
}

function draw(sink: Sink, s: Shape): void {
  switch (s.kind) {
    case 'room': {
      sink.begin(s, Math.max(s.w, s.d, s.h));
      const at = (inset: number) => roundedRect(s.w - inset * 2, s.d - inset * 2, Math.max(0.05, s.round - inset * 0.5));
      const b = s.batter;
      const lip = Math.min(0.16, s.round * 0.4);
      const thick = 0.42;
      // جدار يدكن أسفله، ثم حافة ملساء، ثم باطن السترة، ثم السطح / A wall darker at its foot, a smooth lip, the parapet's inside, then the roof
      const foot = Math.min(0.9, s.h * 0.3);
      sink.band(at(0), 0, at(b * (foot / s.h)), foot, s.color, FOOT_SHADE, 0.97);
      sink.band(at(b * (foot / s.h)), foot, at(b), s.h - lip, s.color, 0.97, 1.03);
      sink.band(at(b), s.h - lip, at(b + lip), s.h, s.color, 1.03, 1.12);
      sink.band(at(b + lip), s.h, at(b + thick - 0.05), s.h, s.color, 1.12, 1.1);
      sink.band(at(b + thick - 0.05), s.h, at(b + thick), s.h - s.parapet, s.color, 0.95, 0.74);
      sink.cap(at(b + thick), s.h - s.parapet, s.roof, 0.93);
      return;
    }
    case 'block': {
      sink.begin(s, Math.max(s.w, s.d, s.h));
      const b = s.batter ?? 0;
      if (s.round) {
        const lip = Math.min(s.round * 0.55, s.h * 0.4);
        const at = (inset: number) => roundedRect(s.w - inset * 2, s.d - inset * 2, Math.max(0.03, s.round! - inset));
        sink.band(at(0), 0, at(b), s.h - lip, s.color, FOOT_SHADE + 0.06, 1);
        sink.band(at(b), s.h - lip, at(b + lip * 0.35), s.h - lip * 0.3, s.color, 1, 1.06);
        sink.band(at(b + lip * 0.35), s.h - lip * 0.3, at(b + lip), s.h, s.color, 1.06, 1.1);
        sink.cap(at(b + lip), s.h, s.color, 1.1);
        return;
      }
      const [x, z, X, Z] = [s.w / 2, s.d / 2, s.w / 2 - b, s.d / 2 - b];
      const low = 0.86;
      sink.quad([-x, 0, z], [x, 0, z], [X, s.h, Z], [-X, s.h, Z], [0, 0, 1], s.color, low);
      sink.quad([x, 0, -z], [-x, 0, -z], [-X, s.h, -Z], [X, s.h, -Z], [0, 0, -1], s.color, low);
      sink.quad([x, 0, z], [x, 0, -z], [X, s.h, -Z], [X, s.h, Z], [1, 0, 0], s.color, low);
      sink.quad([-x, 0, -z], [-x, 0, z], [-X, s.h, Z], [-X, s.h, -Z], [-1, 0, 0], s.color, low);
      sink.quad([-X, s.h, Z], [X, s.h, Z], [X, s.h, -Z], [-X, s.h, -Z], [0, 1, 0], s.color);
      return;
    }
    case 'turned': {
      sink.begin(s, s.profile[s.profile.length - 1][0]);
      const height = s.profile[s.profile.length - 1][0] || 1;
      for (let i = 1; i < s.profile.length; i++) {
        const [y0, r0] = s.profile[i - 1];
        const [y1, r1] = s.profile[i];
        const shade = (y: number) => 0.84 + 0.2 * (y / height);
        sink.band(circle(r0, s.sides, s.squash), y0, circle(r1, s.sides, s.squash), y1, s.color, shade(y0), shade(y1));
      }
      const [top, r] = s.profile[s.profile.length - 1];
      if (r > 0) sink.cap(circle(r, s.sides, s.squash), top, s.color);
      return;
    }
    case 'plate':
      sink.begin(s, Math.max(s.w, s.h));
      drawPlate(sink, s);
      return;
    case 'cloth':
      sink.begin(s, Math.max(s.w, s.d));
      drawCloth(sink, s);
      return;
    case 'tuft': {
      sink.begin(s, s.h);
      for (let i = 0; i < s.blades; i++) {
        const a = (i / s.blades) * Math.PI * 2 + scatter(i + s.x) * 0.8;
        const lean = s.spread * (0.45 + 0.55 * scatter(i * 3 + s.z));
        const [cx, cz] = [Math.cos(a), Math.sin(a)];
        const wide = Math.max(0.05, s.h * 0.13);
        const tip = s.h * (0.7 + 0.3 * scatter(i * 7 + s.x));
        sink.triangle([-cz * wide, 0, cx * wide], [cz * wide, 0, -cx * wide], [cx * lean, tip, cz * lean], [cx * 0.4, 1, cz * 0.4], s.color, [0.62, 0.62, 1.12]);
      }
      return;
    }
    case 'palm':
      drawPalm(sink, s);
  }
}

/** لوح بسمك: وجهان وحافة / A plate with thickness: two faces and a rim */
function drawPlate(sink: Sink, s: Extract<Shape, { kind: 'plate' }>): void {
  const { w, h } = s;
  const arch = Array.from({ length: 7 }, (_, i) => {
    const a = (i / 6) * Math.PI;
    return [Math.cos(a) * (w / 2), h - w / 2 + Math.sin(a) * (w / 2)] as [number, number];
  });
  const outline: [number, number][] = s.outline === 'triangle' ? [[-w / 2, 0], [w / 2, 0], [0, h]]
    : s.outline === 'merlon' ? [[-w / 2, 0], [w / 2, 0], [w * 0.42, h * 0.5], [w * 0.17, h * 0.92], [0, h], [-w * 0.17, h * 0.92], [-w * 0.42, h * 0.5]]
      : [[-w / 2, 0], [w / 2, 0], ...arch];
  const z = s.d / 2;
  for (const side of [1, -1]) {
    for (let i = 1; i < outline.length - 1; i++) {
      const [a, b, c] = [outline[0], outline[i], outline[i + 1]];
      sink.triangle([a[0], a[1], z * side], [b[0], b[1], z * side], [c[0], c[1], z * side], [0, 0, side], s.color);
    }
  }
  for (let i = 1; i < outline.length; i++) {
    const a = outline[i];
    const b = outline[(i + 1) % outline.length];
    sink.quad([a[0], a[1], z], [a[0], a[1], -z], [b[0], b[1], -z], [b[0], b[1], z], [b[1] - a[1], a[0] - b[0], 0], s.color);
  }
}

/** قماش مرتخٍ بين حافتيه بخطوط متبادلة / Cloth sagging between its edges in alternating stripes */
function drawCloth(sink: Sink, s: Extract<Shape, { kind: 'cloth' }>): void {
  const stripes = s.stripe ? Math.max(4, Math.round(s.w / 0.45)) : 4;
  const rows = 4;
  const y = (u: number, v: number) => -s.drop * v - s.sag * Math.sin(Math.PI * v) * (0.6 + 0.4 * Math.sin(Math.PI * u));
  for (let i = 0; i < stripes; i++) {
    const color = s.stripe && i % 2 ? s.stripe : s.color;
    for (let j = 0; j < rows; j++) {
      const p = (a: number, b: number): V3 => [(a / stripes - 0.5) * s.w, y(a / stripes, b / rows), (b / rows - 0.5) * s.d];
      sink.quad(p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1), [0, 1, 0.25], color);
    }
    // هدب أمامي متدلٍّ / A hanging front fringe
    const x0 = (i / stripes - 0.5) * s.w;
    const x1 = ((i + 1) / stripes - 0.5) * s.w;
    const front = y(0.5, 1);
    sink.quad([x0, front - 0.26, s.d / 2], [x1, front - 0.26, s.d / 2], [x1, front, s.d / 2], [x0, front, s.d / 2], [0, 0.3, 1], color, 0.85);
  }
}

/** نخلة: جذع منحنٍ بحلقات، وسعف مقوس بوريقات، وعذوق تمر / A palm: a curved ringed trunk, arching fronds with leaflets, and date bunches */
function drawPalm(sink: Sink, s: Extract<Shape, { kind: 'palm' }>): void {
  sink.begin(s, s.h);
  const lean = s.h * 0.09;
  const spine = (t: number): V3 => [lean * t * t, s.h * t, 0];
  // النخلة البعيدة بجذع أبسط لأنها بضعة بكسلات / A far palm's trunk is simpler, being only a few pixels
  const far = s.leaflets < 6;
  const rings = far ? 2 : 6;
  const trunk: Rgb = [0.66, 0.5, 0.34];
  for (let i = 0; i < rings; i++) {
    const shifted = (t: number, r: number) => circle(r, far ? 4 : 7).map((p) => ({ ...p, x: p.x + spine(t)[0] }));
    // كل حلقة أوسع أعلاها فتظهر آثار السعف القديم / Each ring flares at its top, showing the old frond scars
    const r = (t: number) => 0.27 - 0.09 * t;
    const [t0, t1] = [i / rings, (i + 1) / rings];
    sink.band(shifted(t0, r(t0) * 0.88), s.h * t0, shifted(t1, r(t1) * 1.12), s.h * t1, trunk, 0.72, 1.05);
  }
  const top = spine(1);
  for (let i = 0; i < s.fronds; i++) {
    const a = i * 2.39996 + scatter(i) * 0.3;
    // السعف العلوي قائم والسفلي متدلٍّ / Upper fronds rise, lower ones droop
    const rise = 1 - i / s.fronds;
    const length = 2.5 + 0.7 * scatter(i + 5);
    const [cx, cz] = [Math.cos(a), Math.sin(a)];
    const along = (q: number): V3 => {
      const reach = length * q * (1 - 0.18 * q);
      return [top[0] + cx * reach, top[1] + (0.25 + rise * 1.35) * q * length * 0.5 - q * q * length * (0.42 + 0.3 * (1 - rise)), top[2] + cz * reach];
    };
    const shade = 0.78 + 0.34 * rise;
    for (let j = 0; j < s.leaflets; j++) {
      const q0 = 0.1 + 0.9 * (j / s.leaflets);
      const q1 = 0.1 + 0.9 * ((j + 1.25) / s.leaflets);
      const p0 = along(q0);
      const p1 = along(Math.min(1, q1));
      const wide = 0.62 * Math.sin(Math.PI * (0.18 + 0.72 * q0));
      const tipAt = along(Math.min(1.08, q1 + 0.1));
      for (const side of [-1, 1]) {
        const tip: V3 = [tipAt[0] - cz * wide * side, tipAt[1] - wide * 0.45, tipAt[2] + cx * wide * side];
        sink.triangle(p0, p1, tip, [cx * 0.25 - cz * side * 0.35, 1, cz * 0.25 + cx * side * 0.35], s.color, [shade * 0.8, shade * 0.92, shade * 1.15]);
      }
    }
  }
  if (far) return;
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1 + 0.5;
    const at: V3 = [top[0] + Math.cos(a) * 0.36, top[1] - 0.62, top[2] + Math.sin(a) * 0.36];
    for (let k = 0; k < 4; k++) {
      const b = (k / 4) * Math.PI * 2;
      const c = b + Math.PI / 2;
      const [px, pz, qx, qz] = [Math.cos(b) * 0.17, Math.sin(b) * 0.17, Math.cos(c) * 0.17, Math.sin(c) * 0.17];
      sink.triangle([at[0] + px, at[1], at[2] + pz], [at[0] + qx, at[1], at[2] + qz], [at[0], at[1] + 0.5, at[2]], [px + qx, 0.2, pz + qz], WOOD);
      sink.triangle([at[0] + px, at[1], at[2] + pz], [at[0] + qx, at[1], at[2] + qz], [at[0], at[1] - 0.25, at[2]], [px + qx, -0.2, pz + qz], [0.75, 0.36, 0.14]);
    }
  }
}
