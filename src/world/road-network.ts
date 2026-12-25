// مسؤولية الملف: شبكة الطرق على حدود المربعات — شريط متصل بين زوايا الشبكة بتقاطعات وحواف (إلا ما ترسمه خامة الأرض)، وإنارة الطرقات
// ليلًا: فوانيس على الشوارع المرصوفة ومشاعل يضعها اللاعب
// File responsibility: the road network on tile edges — a continuous ribbon between grid corners with junctions and kerbs (unless the ground
// texture paints it), and street lighting at night: lanterns on paved streets and torches the player places

import { Color3, GlowLayer, Mesh, MeshBuilder, Scene, StandardMaterial, VertexData } from '@babylonjs/core';
import { edgeCorners, tileKey } from '../core/economy';
import type { BuildingDef, GameState, World } from '../core/types';
import { sampleHeight, worldHalfExtents } from '../core/world-gen';
import type { NightLights } from './day-night';
import type { RoadLayout } from './road-layout';

/** عرض الطريق وحوافه كنسبة من ضلع المربع / Road and kerb widths as fractions of a tile side */
const ROAD_WIDTH = 0.22;
const KERB_WIDTH = 0.03;
const LIFT = 0.08;
const SEGMENTS = 4;

/** شكل كل نمط طريق / Look of each road style */
const STYLES: Record<string, Color3> = { road: new Color3(0.46, 0.43, 0.38), 'paved-road': new Color3(0.62, 0.55, 0.45) };
/** الطراز الذي تصطف على جانبه الفوانيس / The style lined with lanterns */
const LIT_STYLE = 'paved-road';
const KERB = new Color3(0.8, 0.78, 0.74);
const LAMP_LIGHT = new Color3(1, 0.82, 0.45);
const TORCH_LIGHT = new Color3(1, 0.5, 0.12);
const TORCH_POST = new Color3(0.36, 0.24, 0.14);

/** بعد فانوس الطريق المحيطي عن وسطه نحو السور بالمربعات / A ring road lantern's distance from the road's middle toward the wall, in tiles */
const BY_WALL = 0.17;

/** هندسة تُجمع ثم تتحول إلى مجسم واحد / Geometry gathered then turned into one mesh */
class Builder {
  readonly positions: number[] = [];
  readonly indices: number[] = [];

  constructor(private readonly world: World, private readonly lift: number) {}

  /** شريط من A إلى B بعرض width، مزاح جانبيًا بـ offset، يتبع الأرض / A strip from A to B, shifted sideways, following the ground */
  strip(ax: number, az: number, bx: number, bz: number, width: number, offset = 0): void {
    const len = Math.hypot(bx - ax, bz - az) || 1;
    const px = -(bz - az) / len;
    const pz = (bx - ax) / len;
    const base = this.positions.length / 3;
    for (let i = 0; i <= SEGMENTS; i++) {
      const t = i / SEGMENTS;
      const cx = ax + (bx - ax) * t + px * offset;
      const cz = az + (bz - az) * t + pz * offset;
      for (const side of [-1, 1]) {
        const x = cx + px * (width / 2) * side;
        const z = cz + pz * (width / 2) * side;
        this.positions.push(x, Math.max(0, sampleHeight(this.world, x, z)) + this.lift, z);
      }
    }
    for (let i = 0; i < SEGMENTS; i++) {
      const a = base + i * 2;
      this.indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }

  build(name: string, scene: Scene, material: StandardMaterial): Mesh | null {
    if (!this.indices.length) return null;
    const mesh = new Mesh(name, scene);
    const data = new VertexData();
    data.positions = this.positions;
    data.indices = this.indices;
    const normals: number[] = [];
    VertexData.ComputeNormals(this.positions, this.indices, normals);
    data.normals = normals;
    data.applyToMesh(mesh);
    mesh.material = material;
    mesh.receiveShadows = true;
    mesh.isPickable = false;
    return mesh;
  }
}

export class RoadNetwork {
  private meshes: Mesh[] = [];
  private signature = '';
  private readonly materials = new Map<string, StandardMaterial>();
  private readonly postMat: StandardMaterial;
  private readonly lampMat: StandardMaterial;
  private readonly torchPostMat: StandardMaterial;
  private readonly torchMat: StandardMaterial;

  constructor(
    private readonly scene: Scene,
    private readonly world: World,
    private readonly defs: Map<string, BuildingDef>,
    lights: NightLights,
    private readonly layout: RoadLayout,
    /** أنماط تُرسم على خامة الأرض بدل مجسم (الطريق الترابي في العالم المستوي) / Styles painted on the ground texture instead of a mesh */
    private readonly painted: Set<string> = new Set(),
  ) {
    this.postMat = this.material('lamp-post', TORCH_POST);
    this.lampMat = this.material('lamp-head', new Color3(0.9, 0.88, 0.8));
    // أعمدة الإنارة تضيء تلقائيًا مع حلول الظلام / Street lamps switch on automatically at dusk
    lights.add(this.lampMat, LAMP_LIGHT);
    this.torchPostMat = this.material('torch-post', TORCH_POST);
    this.torchMat = this.material('torch-flame', new Color3(0.9, 0.45, 0.1));
    lights.add(this.torchMat, TORCH_LIGHT);
  }

  /** حواف كل نمط طريق / Edges of each road style */
  edgesByStyle(state: GameState): Map<string, Set<string>> {
    const out = new Map<string, Set<string>>();
    for (const r of state.roads) {
      const style = this.defs.get(r.buildingId)?.model ?? '';
      if (!STYLES[style]) continue;
      if (!out.has(style)) out.set(style, new Set());
      out.get(style)!.add(r.edge);
    }
    return out;
  }

  /** إعادة الرسم عند تغيّر الطرق أو الشعلات المكتملة فقط / Redraw only when roads or finished torches change */
  sync(state: GameState, now: number): void {
    const all = this.edgesByStyle(state);
    const styles = new Map([...all].filter(([style]) => !this.painted.has(style)));
    const torchCorners = (state.torches ?? []).filter((t) => t.completesAt <= now).map((t) => t.corner).sort();
    const signature = [...all].map(([s, set]) => `${s}:${[...set].sort().join(';')}`).join('|') + `|t:${torchCorners.join(';')}|${JSON.stringify(this.layout.corners)}`;
    if (signature === this.signature) return;
    this.signature = signature;
    for (const m of this.meshes) m.dispose();
    this.meshes = [];

    const s = this.world.settings.tileSize;
    const { halfX, halfZ } = worldHalfExtents(this.world);
    const w = ROAD_WIDTH * s;
    const k = KERB_WIDTH * s;
    const at = (x: number, z: number): [number, number] => [x * s - halfX, z * s - halfZ];
    const shown = (x: number, z: number) => {
      const p = this.layout.shown(x, z);
      return at(p.x, p.z);
    };
    const kerbs = new Builder(this.world, LIFT * 1.3);
    const lamps = [...(all.get(LIT_STYLE) ?? [])].map((edge): [number, number] => {
      const corners = edgeCorners(edge);
      const [[ax, az], [bx, bz]] = corners.map(([x, z]) => shown(x, z));
      const aside = w / 2 + s * 0.05;
      // فانوس الطريق المحيطي عند قدم السور، خارج مسار العربات مهما اتسع الطريق / The ring road's lantern stands at the wall's foot, off the carts' way however wide the road gets
      const across = edge.startsWith('h') ? 'z' : 'x';
      const [first, second] = corners.map(([x, z]) => this.layout.shown(x, z)[across] - (across === 'z' ? z : x));
      const side = first > 0 && second > 0 ? BY_WALL * s : first < 0 && second < 0 ? -BY_WALL * s : aside;
      return [(ax + bx) / 2 + (across === 'x' ? side : 0), (az + bz) / 2 + (across === 'z' ? side : 0)];
    });
    const joints = new Set<string>();

    for (const [style, edges] of styles) {
      const surface = new Builder(this.world, LIFT);
      for (const edge of edges) {
        const [[ax, az], [bx, bz]] = edgeCorners(edge).map(([x, z]) => shown(x, z));
        surface.strip(ax, az, bx, bz, w);
        // الحواف تقصر عند الأطراف حتى لا تقطع التقاطع / Kerbs stop short of the ends so junctions stay clear
        const dx = Math.sign(bx - ax) * (w / 2);
        const dz = Math.sign(bz - az) * (w / 2);
        kerbs.strip(ax + dx, az + dz, bx - dx, bz - dz, k, (w - k) / 2);
        kerbs.strip(ax + dx, az + dz, bx - dx, bz - dz, k, -(w - k) / 2);

        for (const [x, z] of edgeCorners(edge)) {
          const key = tileKey(x, z);
          if (joints.has(key)) continue;
          joints.add(key);
          // مربع التقاطع عند الزاوية / The junction square at the corner
          const [cx, cz] = shown(x, z);
          surface.strip(cx - w / 2, cz, cx + w / 2, cz, w);
        }
      }
      const mesh = surface.build(`roads-${style}`, this.scene, this.material(`road-${style}`, STYLES[style]));
      if (mesh) this.meshes.push(mesh);
    }
    const kerb = kerbs.build('road-kerbs', this.scene, this.material('road-kerbs', KERB));
    if (kerb) this.meshes.push(kerb);
    if (lamps.length) this.meshes.push(...this.buildLamps(lamps, this.postMat, this.lampMat));
    // الشعلات التي يضعها اللاعب في مواضع حرة / The torches the player places at free spots
    const torches = torchCorners.map((k) => {
      const [x, z] = k.split(',').map(Number);
      return at(x, z);
    });
    if (torches.length) this.meshes.push(...this.buildLamps(torches, this.torchPostMat, this.torchMat, 1.6));
  }

  /** عمود برأس مضيء في كل موضع (مصباح أو مشعل) / A post with a glowing head at each spot (a lamp or a torch) */
  private buildLamps(spots: [number, number][], postMat: StandardMaterial, headMat: StandardMaterial, scale = 1): Mesh[] {
    const s = this.world.settings.tileSize;
    const posts: Mesh[] = [];
    const heads: Mesh[] = [];
    for (const [px, pz] of spots) {
      const ground = Math.max(0, sampleHeight(this.world, px, pz));
      const h = s * 0.2 * scale;
      const post = MeshBuilder.CreateCylinder('post', { diameter: s * 0.016 * scale, height: h, tessellation: 5 }, this.scene);
      post.position.set(px, ground + h / 2, pz);
      posts.push(post);
      const head = MeshBuilder.CreateSphere('lamp', { diameter: s * 0.045 * scale, segments: 4 }, this.scene);
      head.position.set(px, ground + h, pz);
      heads.push(head);
    }
    const merge = (parts: Mesh[], mat: StandardMaterial) => {
      const m = Mesh.MergeMeshes(parts, true, true)!;
      m.material = mat;
      m.isPickable = false;
      return m;
    };
    const glowing = merge(heads, headMat);
    // رؤوس الإنارة وحدها تتوهج ليلًا / Only the lamp heads glow at night
    for (const layer of this.scene.effectLayers) if (layer instanceof GlowLayer) layer.addIncludedOnlyMesh(glowing);
    return [merge(posts, postMat), glowing];
  }

  private material(name: string, color: Color3): StandardMaterial {
    let m = this.materials.get(name);
    if (!m) {
      m = new StandardMaterial(name, this.scene);
      m.diffuseColor = color;
      m.specularColor = new Color3(0.04, 0.04, 0.04);
      m.backFaceCulling = false;
      m.zOffset = -2;
      this.materials.set(name, m);
    }
    return m;
  }
}
