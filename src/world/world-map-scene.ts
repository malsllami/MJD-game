// مسؤولية الملف: مشهد خريطة العالم المجسم — المدينة في الوسط، والقرى أقاليم مستقلة حولها، وبينها جبال وأنهار وصحارى، والقوافل على طرقها.
// له محركه ولوحته، فيُنشأ عند الفتح ويُزال عند الإغلاق ولا يثقل مشهد المدينة
// File responsibility: the world map's diorama — the city in the middle, the villages as separate regions around it, with mountains, rivers and deserts between, and caravans on their roads.
// It has its own engine and canvas, created on opening and disposed on closing, so it never weighs on the city's scene

import {
  ArcRotateCamera, Camera, Color3, Color4, DirectionalLight, Engine, HemisphericLight, Matrix, Mesh, MeshBuilder, PointerEventTypes, Scene, StandardMaterial, TransformNode, Vector3,
} from '@babylonjs/core';
import type { RouteState } from '../core/realm';
import type { Barrier, Trip } from '../core/types';
import type { MapView } from '../services/village-store';

/** إقليم كما يُرسم / A region as drawn */
export interface Region {
  id: string;
  angle: number;
  distance: number;
  barrier: Barrier;
  color: string;
  known: boolean;
  joined: boolean;
  homes: number;
  route: RouteState;
}

export interface WorldView {
  regions: Region[];
  /** مستوى المدينة يكبّر جزيرتها / The city's level grows its island */
  cityLevel: number;
}

/** لون الطريق حسب حالته / The road's colour by its state */
export const ROUTE_COLORS: Record<RouteState, string> = { active: '#7cc06a', scouting: '#e0a548', danger: '#d0584a', unknown: '#6d7f86' };

const TAU = Math.PI * 2;
const CITY_HALF = 4.6;
const VILLAGE_HALF = 2.9;
/** أبعاد الكاميرا: الميل، وأقرب مسافة وأبعدها / Camera: tilt, nearest and farthest */
const BETA = 0.88;
const NEAR = 18;
const FAR = 110;
/** انتقال الكاميرا إلى إقليم، بالجزء المتبقي في الثانية / How the camera glides to a region, as the part left after a second */
const GLIDE = 0.02;
/** بُعد الكاميرا عند اختيار إقليم / The camera's distance when a region is chosen */
const CLOSE = 44;
const TAP_PX = 8;

/** بُعد الإقليم على الخريطة: يتبع مسافته الحقيقية مع تقريب البعيد / A region's place on the map: follows its real distance, drawing far ones nearer */
const reach = (distance: number): number => 8 + Math.sqrt(distance) * 1.75;
const placeOf = (r: { angle: number; distance: number }): Vector3 => {
  const a = (r.angle * Math.PI) / 180;
  return new Vector3(Math.cos(a) * reach(r.distance), 0, Math.sin(a) * reach(r.distance));
};

/** رقم ثابت لكل موضع فلا يتغير الشكل بين فتح وآخر / A stable number per spot, so shapes never change between openings */
const noise = (seed: number): number => {
  const s = Math.sin(seed * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
};
const seedOf = (id: string): number => [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7);

export class WorldMapScene {
  private readonly engine: Engine;
  private readonly scene: Scene;
  private readonly camera: ArcRotateCamera;
  private readonly materials = new Map<string, StandardMaterial>();
  private root: TransformNode | null = null;
  private parts: Mesh[] = [];
  private regions: Region[] = [];
  private readonly carts = new Map<string, TransformNode>();
  private drawn = '';
  private goal: Vector3 | null = null;
  private readonly onResize = () => this.engine.resize();

  constructor(private readonly canvas: HTMLCanvasElement, view: MapView | null, onPick: (id: string | null) => void, private readonly onFrame: () => void) {
    this.engine = new Engine(canvas, true, { stencil: false }, false);
    this.engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 2));
    const scene = (this.scene = new Scene(this.engine));
    scene.clearColor = Color4.FromHexString('#12232aff');
    const tall = canvas.clientHeight > canvas.clientWidth;
    const camera = (this.camera = new ArcRotateCamera('map', view?.alpha ?? -Math.PI / 2, BETA, view?.radius ?? (tall ? 76 : 62), new Vector3(view?.x ?? 0, 0, view?.z ?? 0), scene));
    // بالطول يُضبط المشهد على العرض حتى تظهر القرى على الجانبين / Upright, the view is fitted to the width so the villages on both sides show
    if (tall) camera.fovMode = Camera.FOVMODE_HORIZONTAL_FIXED;
    camera.lowerBetaLimit = 0.35;
    camera.upperBetaLimit = 1.15;
    camera.lowerRadiusLimit = NEAR;
    camera.upperRadiusLimit = FAR;
    camera.panningDistanceLimit = 26;
    camera.panningAxis = new Vector3(1, 0, 1);
    camera.panningSensibility = 90;
    camera.wheelDeltaPercentage = 0.01;
    camera.pinchDeltaPercentage = 0.006;
    camera.useNaturalPinchZoom = true;
    camera.attachControl(canvas, true);
    const sky = new HemisphericLight('sky', new Vector3(0.2, 1, 0.1), scene);
    sky.intensity = 0.5;
    sky.groundColor = new Color3(0.4, 0.42, 0.46);
    const sun = new DirectionalLight('sun', new Vector3(-0.6, -1, 0.45), scene);
    sun.intensity = 0.62;
    sun.diffuse = new Color3(1, 0.93, 0.8);
    let down = { x: 0, y: 0 };
    scene.onPointerObservable.add((info) => {
      const e = info.event as PointerEvent;
      if (info.type === PointerEventTypes.POINTERDOWN) {
        down = { x: e.clientX, y: e.clientY };
        this.goal = null;
      }
      else if (info.type === PointerEventTypes.POINTERUP && Math.hypot(e.clientX - down.x, e.clientY - down.y) <= TAP_PX) {
        const hit = scene.pick(scene.pointerX, scene.pointerY, (m) => m.name.startsWith('pick:'));
        onPick(hit?.pickedMesh ? hit.pickedMesh.name.slice(5) : null);
      }
    });
    this.engine.runRenderLoop(() => {
      if (this.goal) {
        Vector3.LerpToRef(camera.target, this.goal, 1 - GLIDE ** Math.min(0.1, this.engine.getDeltaTime() / 1000), camera.target);
        camera.radius += (Math.min(camera.radius, CLOSE) - camera.radius) * 0.12;
        if (Vector3.Distance(camera.target, this.goal) < 0.05) this.goal = null;
      }
      scene.render();
      this.onFrame();
    });
    window.addEventListener('resize', this.onResize);
  }

  /** موضع الكاميرا الآن ليُستعاد / The camera's position now, to be restored */
  get view(): Omit<MapView, 'selected'> {
    const { alpha, radius, target } = this.camera;
    return { alpha, radius, x: target.x, z: target.z };
  }

  /** تقترب الكاميرا من إقليم؛ وبالطول يعلو فوق البطاقة السفلية / The camera drifts toward a region; upright, it is lifted above the bottom sheet */
  focus(id: string): void {
    const region = this.regions.find((r) => r.id === id);
    if (!region) return;
    const tall = this.canvas.clientHeight > this.canvas.clientWidth;
    const toward = this.camera.target.subtract(this.camera.position).multiplyByFloats(1, 0, 1).normalize();
    this.goal = placeOf(region).scale(0.85).subtract(toward.scale(tall ? Math.min(this.camera.radius, CLOSE) * 0.5 : 0));
  }

  /** يعيد الرسم حين يتغير ما يُعرف أو تتغير الطرق فقط / Redraws only when what is known or the roads change */
  show(view: WorldView): void {
    const key = JSON.stringify(view);
    if (key === this.drawn) return;
    this.drawn = key;
    this.root?.dispose();
    this.root = new TransformNode('regions', this.scene);
    this.regions = view.regions;
    this.parts = [];
    this.city(view.cityLevel);
    for (const r of view.regions) {
      this.road(r);
      this.region(r);
    }
    this.merge();
  }

  /** القوافل على طرقها الآن / The caravans on their roads now */
  moveTrips(trips: readonly Trip[], now: number): void {
    const seen = new Set<string>();
    for (const t of trips) {
      const region = this.regions.find((r) => r.id === t.village);
      if (!region || now >= t.returns) continue;
      seen.add(t.id);
      const cart = this.carts.get(t.id) ?? this.cart(t);
      const out = t.kind !== 'tribute' && now < t.arrives;
      const start = out ? t.departs : t.arrives;
      const span = Math.max(1, (out ? t.arrives : t.returns) - start);
      const k = Math.min(1, Math.max(0, (now - start) / span));
      const [from, to] = this.ends(region);
      Vector3.LerpToRef(out ? from : to, out ? to : from, k, cart.position);
      cart.position.y = 0.42;
      const dir = (out ? to : from).subtract(out ? from : to);
      cart.rotation.y = Math.atan2(dir.x, dir.z);
    }
    for (const [id, cart] of this.carts) if (!seen.has(id)) {
      cart.dispose();
      this.carts.delete(id);
    }
  }

  /** موضع إقليم (أو المدينة بـ null) على الشاشة / A region's (or, with null, the city's) place on the screen */
  project(id: string | null): { x: number; y: number; visible: boolean } {
    const region = this.regions.find((r) => r.id === id);
    const at = region ? placeOf(region) : Vector3.Zero();
    at.y = region ? 1.6 : 3.8;
    const [w, h] = [this.engine.getRenderWidth(), this.engine.getRenderHeight()];
    const p = Vector3.Project(at, Matrix.IdentityReadOnly, this.scene.getTransformMatrix(), this.camera.viewport.toGlobal(w, h));
    return { x: (p.x * this.canvas.clientWidth) / w, y: (p.y * this.canvas.clientHeight) / h, visible: p.z > 0 && p.z < 1 };
  }

  dispose(): void {
    window.removeEventListener('resize', this.onResize);
    this.engine.stopRenderLoop();
    this.scene.dispose();
    this.engine.dispose();
  }

  // ===== الرسم / Drawing =====

  private material(hex: string): StandardMaterial {
    const known = this.materials.get(hex);
    if (known) return known;
    const m = new StandardMaterial(hex, this.scene);
    m.diffuseColor = Color3.FromHexString(hex);
    m.specularColor = Color3.Black();
    this.materials.set(hex, m);
    return m;
  }

  private put(mesh: Mesh, hex: string, x: number, y: number, z: number): Mesh {
    mesh.material = this.material(hex);
    mesh.position.set(x, y, z);
    this.parts.push(mesh);
    return mesh;
  }

  private box(hex: string, x: number, y: number, z: number, w: number, h: number, d: number, turn = 0): void {
    this.put(MeshBuilder.CreateBox('b', { width: w, height: h, depth: d }, this.scene), hex, x, y + h / 2, z).rotation.y = turn;
  }

  private cone(hex: string, x: number, y: number, z: number, bottom: number, h: number, sides: number, top = 0, turn = 0): void {
    const m = this.put(MeshBuilder.CreateCylinder('c', { diameterBottom: bottom, diameterTop: top, height: h, tessellation: sides }, this.scene), hex, x, y + h / 2, z);
    m.rotation.y = turn;
    if (sides < 9) m.convertToFlatShadedMesh();
  }

  /** لوح أرض مجسم: سطح ملوّن فوق تراب / A slab of land: a coloured top over earth */
  private slab(x: number, z: number, half: number, top: string, turn = 0): void {
    this.box(top, x, -0.25, z, half * 2, 0.35, half * 2, turn);
    this.box('#a87443', x, -1.15, z, half * 2, 0.9, half * 2, turn);
    this.box('#75492a', x, -2.0, z, half * 1.84, 0.85, half * 1.84, turn);
  }

  private house(x: number, z: number, s: number, seed: number): void {
    const h = s * (0.75 + noise(seed) * 0.5);
    const tone = ['#d9a066', '#cf935a', '#e2b07a'][Math.floor(noise(seed + 3) * 3)];
    this.box(tone, x, 0.1, z, s, h, s);
    this.box('#b87a45', x, 0.1 + h, z, s * 1.06, s * 0.1, s * 1.06);
    this.box('#5c3b22', x, 0.1, z - s / 2 - 0.01, s * 0.24, s * 0.4, 0.04);
  }

  private palm(x: number, z: number, seed: number): void {
    const h = 0.9 + noise(seed) * 0.6;
    this.cone('#8a6239', x, 0.1, z, 0.16, h, 5, 0.1);
    for (let i = 0; i < 6; i++) {
      const leaf = this.put(MeshBuilder.CreateBox('leaf', { width: 0.85, height: 0.04, depth: 0.2 }, this.scene), i % 2 ? '#5f8f45' : '#6fa552', x, 0.1 + h, z);
      const a = (i / 6) * TAU + seed;
      leaf.position.x += Math.cos(a) * 0.34;
      leaf.position.z += Math.sin(a) * 0.34;
      leaf.rotation.set(0, -a, -0.42);
    }
  }

  private city(level: number): void {
    this.slab(0, 0, CITY_HALF, '#dcb47c');
    this.box('#c98f58', 0, 0.1, 0.2, 2.1, 1.5, 2.1);
    this.box('#d9a066', 0, 1.6, 0.2, 1.4, 1, 1.4);
    this.cone('#e9c46a', 0, 2.6, 0.2, 1.1, 0.7, 12);
    // المدينة تكبر مع مستواها / The city grows with its level
    const homes = Math.min(22, 6 + level);
    for (let i = 0; i < homes; i++) {
      const a = i * 2.399;
      const r = 1.9 + 0.34 * Math.sqrt(i) + noise(i) * 0.3;
      this.house(Math.cos(a) * r, Math.sin(a) * r, 0.55 + noise(i + 9) * 0.28, i);
    }
    const w = CITY_HALF - 0.25;
    for (const [x, z, sx, sz] of [[0, w, w * 2, 0.22], [w, 0, 0.22, w * 2], [-w, 0, 0.22, w * 2], [-(w + 0.7) / 2, -w, w - 0.7, 0.22], [(w + 0.7) / 2, -w, w - 0.7, 0.22]]) this.box('#c08a55', x, 0.1, z, sx, 0.7, sz);
    for (const [x, z] of [[w, w], [-w, w], [w, -w], [-w, -w], [0.75, -w], [-0.75, -w]]) this.box('#b57d49', x, 0.1, z, 0.6, 1.15, 0.6);
    this.pickBox('', 0, 0, CITY_HALF);
  }

  private region(r: Region): void {
    const { x, z } = placeOf(r);
    const seed = seedOf(r.id);
    this.pickBox(r.id, x, z, VILLAGE_HALF + 0.4);
    if (!r.known) return this.clouds(x, z, seed);
    this.slab(x, z, VILLAGE_HALF, r.color);
    for (let i = 0; i < r.homes; i++) {
      const a = i * 2.399 + seed;
      const d = 0.35 + 0.52 * Math.sqrt(i);
      this.house(x + Math.cos(a) * d, z + Math.sin(a) * d, 0.5 + noise(i + seed) * 0.22, i + seed);
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + noise(seed + i);
      this.palm(x + Math.cos(a) * 2.3, z + Math.sin(a) * 2.3, seed + i);
    }
    // راية المملكة على القرية المنضمة / The kingdom's banner over a joined village
    if (r.joined) {
      this.cone('#6d4a2a', x, 0.1, z, 0.12, 3, 6, 0.1);
      this.box('#2c8a5f', x + 0.5, 2.3, z, 0.95, 0.65, 0.06);
      this.box('#e9d39b', x + 0.5, 2.55, z, 0.96, 0.12, 0.08);
    }
  }

  private clouds(x: number, z: number, seed: number): void {
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + noise(seed + i);
      const r = i ? 1.2 + noise(seed + i * 3) * 1.1 : 0;
      const size = 1.8 + noise(seed + i * 5) * 1.2;
      this.put(MeshBuilder.CreateIcoSphere('cloud', { radius: size / 2, subdivisions: 2 }, this.scene), i % 2 ? '#64767e' : '#788a92', x + Math.cos(a) * r, 0.3 + noise(seed + i) * 0.5, z + Math.sin(a) * r).scaling.y = 0.66;
    }
  }

  /** طرفا الطريق عند حافتي المدينة والقرية / The road's ends at the city's and the village's edges */
  private ends(r: Region): [Vector3, Vector3] {
    const at = placeOf(r);
    const dir = at.normalizeToNew();
    const edge = (half: number) => half / Math.max(Math.abs(dir.x), Math.abs(dir.z));
    return [dir.scale(edge(CITY_HALF)), at.subtract(dir.scale(edge(VILLAGE_HALF)))];
  }

  private road(r: Region): void {
    const [from, to] = this.ends(r);
    const length = Vector3.Distance(from, to);
    const dir = to.subtract(from).normalize();
    const turn = Math.atan2(dir.x, dir.z);
    const color = ROUTE_COLORS[r.route];
    // المعروف طريق متصل، والمجهول نقاط / A known road is solid, an unknown one is dots
    if (r.known) {
      const mid = from.add(to).scale(0.5);
      this.box('#c79a62', mid.x, -0.12, mid.z, 0.95, 0.22, length + 0.3, turn);
      this.box(color, mid.x, 0.1, mid.z, 0.4, 0.06, length + 0.3, turn);
      this.barrier(r, Vector3.Lerp(from, to, 0.52), dir);
    } else for (let d = 0.6; d < length; d += 1.1) this.box(color, from.x + dir.x * d, 0, from.z + dir.z * d, 0.3, 0.08, 0.3, turn);
  }

  /** ما يعبره الطريق: جبال أو نهر أو صحراء أو غابة / What the road crosses: mountains, a river, desert or forest */
  private barrier(r: Region, at: Vector3, dir: Vector3): void {
    if (r.barrier === 'none') return;
    const side = new Vector3(-dir.z, 0, dir.x);
    const seed = seedOf(r.id);
    const turn = Math.atan2(dir.x, dir.z);
    const spot = (across: number, along: number) => at.add(side.scale(across)).add(dir.scale(along));
    if (r.barrier === 'river') {
      this.box('#3f8fa8', at.x, -0.32, at.z, 7.5, 0.24, 1.7, turn);
      this.box('#5fb0c4', at.x, -0.1, at.z, 7.5, 0.05, 0.9, turn);
      for (const s of [-0.6, 0.6]) { const p = spot(s, 0); this.box('#8a6239', p.x, 0.1, p.z, 0.1, 0.35, 2.1, turn); }
      return;
    }
    const ground = r.barrier === 'desert' ? '#e0bd84' : r.barrier === 'forest' ? '#5f8149' : '#8f8a80';
    this.box(ground, at.x, -0.4, at.z, 6.4, 0.34, 3.6, turn);
    for (let i = 0; i < 12; i++) {
      const across = (i % 2 ? 1 : -1) * (1 + noise(seed + i) * 2);
      const p = spot(across, (noise(seed + i * 7) - 0.5) * 3);
      const size = 0.7 + noise(seed + i * 3);
      if (r.barrier === 'mountain') {
        const h = size * 1.9;
        this.cone(i % 3 ? '#8d857b' : '#766f68', p.x, -0.1, p.z, size * 1.6, h, 5, 0, i);
        if (h > 2.3) this.cone('#e9ecec', p.x, -0.1 + h * 0.72, p.z, size * 0.48, h * 0.3, 5, 0, i);
      } else if (r.barrier === 'desert') {
        this.put(MeshBuilder.CreateIcoSphere('dune', { radius: size * 0.75, subdivisions: 2 }, this.scene), i % 2 ? '#e8c890' : '#d6ae72', p.x, -0.1, p.z).scaling.y = 0.42;
      } else {
        this.cone('#6b4a2c', p.x, -0.1, p.z, 0.16, 0.5, 5, 0.14);
        this.cone(i % 2 ? '#44703a' : '#527f45', p.x, 0.25, p.z, size * 0.9, size * 1.4, 7);
      }
    }
  }

  private pickBox(id: string, x: number, z: number, half: number): void {
    const m = MeshBuilder.CreateBox(`pick:${id}`, { width: half * 2, height: 3, depth: half * 2 }, this.scene);
    m.position.set(x, 1, z);
    m.visibility = 0;
    m.parent = this.root;
  }

  private cart(t: Trip): TransformNode {
    const node = new TransformNode(`trip:${t.id}`, this.scene);
    const part = (hex: string, w: number, h: number, d: number, y: number, z: number) => {
      const m = MeshBuilder.CreateBox('part', { width: w, height: h, depth: d }, this.scene);
      m.material = this.material(hex);
      m.position.set(0, y, z);
      m.parent = node;
      m.isPickable = false;
    };
    // المستكشفون والجنود فرسان، والبقية عربات / Scouts and soldiers ride; the rest are carts
    if (t.kind === 'scout' || t.kind === 'guards') {
      const cloth = t.kind === 'scout' ? '#e9d39b' : '#a5483d';
      for (const z of [-0.45, 0.45]) {
        part('#6b4527', 0.26, 0.42, 0.7, 0.2, z);
        part(cloth, 0.26, 0.46, 0.26, 0.64, z);
      }
    } else {
      part('#6b4527', 0.7, 0.26, 1.05, 0.2, -0.2);
      part(t.kind === 'tribute' ? '#2c8a5f' : '#f0e6d0', 0.66, 0.46, 0.9, 0.55, -0.2);
      part('#8a5f3a', 0.26, 0.42, 0.62, 0.2, 0.75);
    }
    this.carts.set(t.id, node);
    return node;
  }

  /** يدمج القطع حسب خامتها فتُرسم بأوامر قليلة / Merges pieces by material so they draw in a few calls */
  private merge(): void {
    const groups = new Map<StandardMaterial, Mesh[]>();
    for (const m of this.parts) groups.set(m.material as StandardMaterial, [...(groups.get(m.material as StandardMaterial) ?? []), m]);
    for (const [material, meshes] of groups) {
      const one = Mesh.MergeMeshes(meshes, true, true);
      if (!one) continue;
      one.material = material;
      one.parent = this.root;
      one.isPickable = false;
      one.freezeWorldMatrix();
    }
    this.parts = [];
  }
}
