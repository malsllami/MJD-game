// مسؤولية الملف: مجسمات أشكال الواحة — مادة واحدة مشتركة بخامة من أربعة نقوش تُرسم بالكود (طين، سعف، حجر، خشب)، وزجاج النوافذ المضيء ليلًا
// File responsibility: meshes for oasis shapes — one shared material with a four-pattern texture drawn in code (mud, thatch, stone, wood), and the window panes lit at night

import { Color3, DynamicTexture, Geometry as SharedGeometry, Mesh, StandardMaterial, VertexData, type Scene } from '@babylonjs/core';
import { PANES } from '../assets/oasis-kit';
import { scatter, type Shape } from '../assets/oasis-shapes';
import { shapeGeometry, SURFACE_CELLS } from './shape-geometry';

/** اسم مادة الزجاج يحوي الاسم الذي يضيئه day-night ليلًا / The pane material's name contains the one day-night lights up */
const PANE_MATERIAL = 'oasis-MI_WindowGlass';
const DARK_PANE_MATERIAL = 'oasis-pane-dark';
const CELL = 512;

/**
 * مجسم واحد من قائمة أشكال؛ الأشكال بنفس الاسم تتشارك هندستها في الذاكرة
 * One mesh from a list of shapes; shapes under the same name share their geometry in memory
 */
export function shapeMesh(scene: Scene, name: string, shapes: readonly Shape[]): Mesh {
  const mesh = new Mesh(name, scene);
  const id = `geometry:${name}`;
  let geometry = scene.getGeometryById(id);
  if (!geometry) {
    const g = shapeGeometry(shapes);
    const data = new VertexData();
    data.positions = g.positions;
    data.normals = g.normals;
    data.uvs = g.uvs;
    data.colors = g.colors;
    data.indices = g.indices;
    geometry = new SharedGeometry(id, scene, data, false);
  }
  geometry.applyToMesh(mesh);
  mesh.material = name.startsWith(PANES) ? paneMaterial(scene, true) : oasisMaterial(scene);
  return mesh;
}

/** اسم الخامة المشتركة / The shared texture's name */
const SURFACES = 'oasis-surfaces';

/** المادة المشتركة لكل عمارة الواحة ونباتها؛ اللون من الرؤوس / The shared material of all oasis buildings and plants; colour comes from the vertices */
export function oasisMaterial(scene: Scene): StandardMaterial {
  return sharedMaterial(scene, 'oasis', 6);
}

/** مادة النبات: الأشكال نفسها بأضواء أقل، لأن آلاف السعفات المتراكبة أثقل ما يُرسم / The plants' material: the same look with fewer lights, since thousands of overlapping fronds are the heaviest thing drawn */
export function plantMaterial(scene: Scene): StandardMaterial {
  return sharedMaterial(scene, 'oasis-plants', 3);
}

/** مادة واحدة لكل اسم، والخامة المرسومة مشتركة لأن نسخها ينتج خامة لا تجهز أبدًا / One material per name, sharing the drawn texture: a cloned one never becomes ready */
function sharedMaterial(scene: Scene, name: string, lights: number): StandardMaterial {
  const existing = scene.getMaterialByName(name) as StandardMaterial | null;
  if (existing) return existing;
  const m = new StandardMaterial(name, scene);
  m.diffuseTexture = scene.getTextureByName(SURFACES) ?? surfaceTexture(scene);
  m.specularColor = Color3.Black();
  // السعف والقماش يُريان من الجهتين / Fronds and cloth are seen from both sides
  m.backFaceCulling = false;
  m.maxSimultaneousLights = lights;
  return m;
}

/** زجاج يضيء ليلًا، أو معتم لمبنى لا أحد فيه / Panes that glow at night, or dark ones for a building with nobody in it */
export function paneMaterial(scene: Scene, lit: boolean): StandardMaterial {
  const name = lit ? PANE_MATERIAL : DARK_PANE_MATERIAL;
  const existing = scene.getMaterialByName(name) as StandardMaterial | null;
  if (existing) return existing;
  const m = new StandardMaterial(name, scene);
  m.diffuseColor = new Color3(0.14, 0.1, 0.08);
  m.specularColor = new Color3(0.1, 0.1, 0.1);
  m.backFaceCulling = false;
  return m;
}

/** خامة فاتحة محايدة من أربع خانات يلونها كل شكل بلونه / A light neutral four-cell texture that each shape tints */
function surfaceTexture(scene: Scene): DynamicTexture {
  const t = new DynamicTexture(SURFACES, { width: CELL * 2, height: CELL * 2 }, scene, true);
  const ctx = t.getContext() as CanvasRenderingContext2D;
  let step = 0;
  const next = () => scatter(++step);
  const cell = (surface: keyof typeof SURFACE_CELLS, base: string, draw: () => void) => {
    const [cx, cy] = SURFACE_CELLS[surface];
    ctx.save();
    // الخامة تُقلب رأسيًا عند الرفع / The texture is flipped vertically on upload
    ctx.translate(cx * CELL, (1 - cy) * CELL);
    ctx.beginPath();
    ctx.rect(0, 0, CELL, CELL);
    ctx.clip();
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, CELL, CELL);
    draw();
    ctx.restore();
  };
  const tone = (alpha: number) => (next() > 0.5 ? `rgba(255,250,238,${alpha})` : `rgba(70,45,25,${alpha})`);
  const blot = (r: number, alpha: number, stretch = 1) => {
    ctx.fillStyle = tone(alpha);
    ctx.beginPath();
    ctx.ellipse(next() * CELL, next() * CELL, r * stretch, r, next() * 3, 0, 7);
    ctx.fill();
  };
  // طين: بقع لياسة عريضة ناعمة وتبن دقيق وشقوق شعرية / Mud: broad soft plaster patches, fine straw and hairline cracks
  cell('mud', '#dcd6cc', () => {
    for (let i = 0; i < 260; i++) blot(12 + next() * 42, 0.028, 1.7);
    for (let i = 0; i < 1500; i++) blot(0.6 + next() * 1.7, 0.13, 1.4);
    ctx.lineWidth = 1;
    for (let i = 0; i < 420; i++) {
      ctx.strokeStyle = tone(0.2);
      const [x, y, a] = [next() * CELL, next() * CELL, next() * 6];
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * 6, y + Math.sin(a) * 6);
      ctx.stroke();
    }
  });
  const strands = (count: number, length: number, alpha: number) => {
    for (let i = 0; i < count; i++) {
      ctx.fillStyle = tone(alpha);
      ctx.fillRect(next() * CELL, next() * CELL - length / 2, 1 + next() * 2, length * (0.4 + next() * 0.6));
    }
  };
  cell('thatch', '#d6cdbb', () => strands(3800, 60, 0.24));
  cell('wood', '#d2cabd', () => strands(1300, 220, 0.15));
  // حجر: صفوف كتل بفواصل داكنة / Stone: courses of blocks with dark joints
  cell('stone', '#8d8478', () => {
    const rows = 14;
    const h = CELL / rows;
    for (let r = 0; r < rows; r++) {
      for (let x = -next() * 40; x < CELL;) {
        const w = 34 + next() * 34;
        const v = Math.round(196 + next() * 44);
        ctx.fillStyle = `rgb(${v},${v - 4},${v - 12})`;
        ctx.beginPath();
        ctx.roundRect(x + 1.5, r * h + 1.5, w - 3, h - 3, 6);
        ctx.fill();
        x += w;
      }
    }
    for (let i = 0; i < 900; i++) blot(0.8 + next() * 2.4, 0.12);
  });
  t.update();
  t.anisotropicFilteringLevel = 8;
  return t;
}
