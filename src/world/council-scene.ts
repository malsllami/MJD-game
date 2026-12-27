// مسؤولية الملف: مشهد مجلس الحكم داخل القصر — القاعة ومستشاروها جالسين، تقترب الكاميرا ممن يختاره اللاعب
// له محركه ولوحته، فيُنشأ عند الفتح ويُزال عند الإغلاق ولا يثقل مشهد المدينة
// File responsibility: the council's scene inside the palace — the hall with its seated advisors, the camera drifting toward the one the player picks.
// It has its own engine and canvas, created on opening and disposed on closing, so it never weighs on the city's scene

import {
  Color3, Color4, DirectionalLight, Engine, FreeCamera, HemisphericLight, Matrix, Mesh, MeshBuilder, PointLight, Scene, ShadowGenerator, StandardMaterial, Vector3, type TransformNode,
} from '@babylonjs/core';
import { HALL_SHAPES, HEARTH, SEAT, WINDOWS } from '../assets/majlis-shapes';
import type { Advisor } from '../core/types';
import { FigureMaker, loadFaces, type Faces } from './advisor-figure';
import { shapeMesh } from './oasis-mesh';

/** قوس الجلوس: نصفا قطره ونصف زاويته / The seating arc: its radii and half angle */
const ARC = { x: 3.75, z: 3.7, half: 1.34, centre: -0.55 };
const SEAT_TOP = 0.24;
/** موضع الكاميرا وما تنظر إليه؛ وبعدها يتبع عرض اللوحة / Where the camera stands and looks; its distance follows the canvas's shape */
const EYE = new Vector3(0, 2.55, 5.6);
const LOOK = new Vector3(0, 1.35, -2.4);
const HALF_WIDTH = 5.35;
/** كم تميل الكاميرا نحو المختار، وسرعتها / How far the camera leans toward the chosen one, and how fast */
const LEAN = 0.12;
const RATE = 3.2;

interface Seated { id: string; root: TransformNode; head: TransformNode; yaw: number }

export class CouncilScene {
  private readonly engine: Engine;
  private readonly scene: Scene;
  private readonly camera: FreeCamera;
  private readonly look = LOOK.clone();
  private seated: Seated[] = [];
  private chosen: string | null = null;
  private time = 0;
  private gone = false;
  private active = true;
  private readonly onResize = () => this.engine.resize();

  constructor(private readonly canvas: HTMLCanvasElement, advisors: readonly Advisor[], private readonly onFrame: () => void) {
    this.engine = new Engine(canvas, true, { stencil: false }, false);
    this.engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 2));
    const scene = (this.scene = new Scene(this.engine));
    scene.clearColor = Color4.FromHexString('#1a110bff');
    this.camera = new FreeCamera('council', EYE.clone(), scene);
    this.camera.minZ = 0.2;
    const fill = new HemisphericLight('fill', new Vector3(0, 1, 0.5), scene);
    fill.intensity = 0.66;
    fill.diffuse = new Color3(1, 0.92, 0.8);
    fill.groundColor = new Color3(0.42, 0.29, 0.2);
    const sun = new DirectionalLight('sun', new Vector3(0.55, -0.95, -0.5), scene);
    sun.position.set(-5, 9, 6);
    sun.intensity = 0.62;
    sun.diffuse = new Color3(1, 0.9, 0.72);
    const fire = new PointLight('fire', new Vector3(HEARTH.x, 0.9, HEARTH.z + 0.2), scene);
    fire.diffuse = new Color3(1, 0.55, 0.22);
    fire.range = 6;
    const hall = shapeMesh(scene, 'council-hall', HALL_SHAPES);
    hall.receiveShadows = true;
    this.windows();
    const shadows = new ShadowGenerator(1024, sun);
    shadows.usePercentageCloserFiltering = true;
    shadows.bias = 0.004;
    shadows.setDarkness(0.35);
    void loadFaces(scene).catch((): Faces => []).then((faces) => {
      if (this.gone) return;
      const maker = new FigureMaker(scene, faces);
      advisors.forEach((a, i) => this.seat(maker, a, i, advisors.length, shadows));
    });
    scene.onBeforeRenderObservable.add(() => {
      const dt = Math.min(0.1, this.engine.getDeltaTime() / 1000);
      this.time += dt;
      fire.intensity = 0.75 + Math.sin(this.time * 9) * 0.06 + Math.sin(this.time * 23) * 0.04;
      this.breathe(dt);
      this.frame(dt);
    });
    this.engine.runRenderLoop(() => {
      if (!this.active) return;
      scene.render();
      this.onFrame();
    });
    window.addEventListener('resize', this.onResize);
  }

  /** يتوقف الرسم والمجلس مخفي / Drawing stops while the hall is hidden */
  setActive(on: boolean): void {
    this.active = on;
  }

  choose(id: string | null): void {
    this.chosen = id;
  }

  /** موضع أعلى رأس كل مستشار على اللوحة / Where the top of each advisor's head falls on the canvas */
  heads(): { id: string; x: number; y: number }[] {
    const [w, h] = [this.engine.getRenderWidth(), this.engine.getRenderHeight()];
    const view = this.camera.viewport.toGlobal(w, h);
    return this.seated.map(({ id, root }) => {
      const p = Vector3.Project(root.position.add(new Vector3(0, 1.32, 0)), Matrix.IdentityReadOnly, this.scene.getTransformMatrix(), view);
      return { id, x: (p.x * this.canvas.clientWidth) / w, y: (p.y * this.canvas.clientHeight) / h };
    });
  }

  resize(): void {
    this.engine.resize();
  }

  dispose(): void {
    this.gone = true;
    window.removeEventListener('resize', this.onResize);
    this.engine.stopRenderLoop();
    this.scene.dispose();
    this.engine.dispose();
  }

  /** ضوء النهار خلف النوافذ وحزمه داخل القاعة / Daylight behind the windows and its shafts into the hall */
  private windows(): void {
    const glow = new StandardMaterial('daylight', this.scene);
    glow.disableLighting = true;
    glow.emissiveColor = new Color3(1, 0.93, 0.76);
    for (const w of WINDOWS) {
      const pane = MeshBuilder.CreatePlane('pane', { width: 0.86 * w.s, height: 1.3 * w.s, sideOrientation: Mesh.DOUBLESIDE }, this.scene);
      pane.position.set(w.x + Math.sin(w.yaw) * (w.x > 0 ? -0.08 : 0.08), w.y + 0.6 * w.s, w.z + (w.yaw ? 0 : 0.08));
      pane.rotation.y = w.yaw;
      pane.material = glow;
    }
  }

  private seat(maker: FigureMaker, advisor: Advisor, i: number, count: number, shadows: ShadowGenerator): void {
    // الأول عن يمين الناظر، والبقية بعده على القوس / The first sits at the viewer's right, the rest follow along the arc
    const a = count > 1 ? ARC.half - (2 * ARC.half * i) / (count - 1) : 0;
    const at = new Vector3(-Math.sin(a) * ARC.x, 0, ARC.centre - Math.cos(a) * ARC.z);
    const yaw = Math.atan2(HEARTH.x - at.x, HEARTH.z + 2.4 - at.z);
    const seat = shapeMesh(this.scene, 'council-seat', SEAT);
    seat.position.copyFrom(at);
    seat.rotation.y = yaw;
    seat.receiveShadows = true;
    const { root, head } = maker.make(advisor.id, advisor.color, i);
    root.position.set(at.x, SEAT_TOP, at.z);
    root.rotation.y = yaw;
    shadows.addShadowCaster(seat);
    for (const m of root.getChildMeshes()) shadows.addShadowCaster(m);
    this.seated.push({ id: advisor.id, root, head, yaw });
  }

  /** تنفس هادئ، والمختار يلتفت إلى اللاعب والبقية إليه / Quiet breathing; the chosen one turns to the player and the others toward them */
  private breathe(dt: number): void {
    const speaker = this.seated.find((s) => s.id === this.chosen);
    this.seated.forEach((s, i) => {
      s.root.scaling.y = 1 + Math.sin(this.time * 1.4 + i * 1.7) * 0.006;
      const target = !speaker || s === speaker ? this.camera.position : speaker.root.position;
      const want = Math.atan2(target.x - s.root.position.x, target.z - s.root.position.z) - s.yaw;
      const turn = Math.max(-0.7, Math.min(0.7, Math.atan2(Math.sin(want), Math.cos(want))));
      s.head.rotation.y += (turn - s.head.rotation.y) * Math.min(1, dt * 2.5);
      s.head.rotation.x = s === speaker ? Math.sin(this.time * 2.1) * 0.04 : 0;
    });
  }

  private frame(dt: number): void {
    const aspect = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight);
    const speaker = this.seated.find((s) => s.id === this.chosen);
    const goal = speaker ? Vector3.Lerp(LOOK, speaker.root.position.add(new Vector3(0, 0.9, 0)), LEAN) : LOOK;
    Vector3.LerpToRef(this.look, goal, Math.min(1, dt * RATE), this.look);
    this.camera.position.x = this.look.x * 0.5;
    this.camera.setTarget(this.look);
    // تتسع الزاوية حتى يظهر القوس كله في اللوحة الضيقة / The angle opens until the whole arc shows on a narrow canvas
    const half = Math.atan((HALF_WIDTH + Math.abs(this.look.x)) / (EYE.z - ARC.centre));
    this.camera.fov = Math.min(1.15, Math.max(0.62, 2 * Math.atan(Math.tan(half) / aspect)));
  }
}

