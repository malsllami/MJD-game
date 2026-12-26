// مسؤولية الملف: حيوانات الحظائر — تبيت عند حظيرتها، ويخرج الغنم والبقر مع الراعي صباحًا من البوابة إلى المرعى ويعود مساءً؛ بصرية فقط بلا أثر اقتصادي
// File responsibility: barn animals — they sleep at their barn, and sheep and cows go out by the gate with the shepherd to pasture in the morning and return in the evening; visual only

import { TransformNode, Vector3, type Scene, type ShadowGenerator } from '@babylonjs/core';
import { styleOf } from '../assets/catalog';
import type { ModelLibrary } from '../assets/model-library';
import { buildingStatus } from '../core/economy';
import { whereIs, type Whereabouts } from '../core/day-cycle';
import type { Spot } from '../core/gate-plan';
import { PASTURE_HALF } from '../core/pasture';
import type { GameDefinitions, GameState, World } from '../core/types';
import { sampleHeight, tileCenter, worldHalfExtents } from '../core/world-gen';
import { WALK_SPEED, type CityDay, type Commuter } from './city-day';

/** أنماط المباني التي ترعى حولها الحيوانات، وعددها / Building styles animals graze around, and how many */
const HERDS: Record<string, number> = { barn: 8, 'house-herder': 2 };
const HORSE = 'animals/Horse.glb';
const KINDS = ['animals/Sheep.glb', 'animals/Cow.glb', 'animals/Sheep.glb', HORSE, 'animals/Sheep.glb'];
/** طول الحيوان بالنسبة لضلع المربع / Animal length vs tile side */
const SIZE = 0.13;
/** سرعة المشي بالمربعات في الثانية، ومدى التجوال حول الحظيرة / Walking speed in tiles per second, and the roaming radius */
const SPEED = 0.06;
const ROAM = 0.55;
/** سرعة السير مع الراعي، وبُعد أول القطيع عنه وما بين اثنين منه، وتفرقه على الطريق، بالمربعات / Speed with the shepherd, the first animal's gap to them and between two, and the spread across the road, in tiles */
const HERDED = WALK_SPEED * 1.5;
const FIRST_GAP = 0.22;
const GAP = 0.13;
const SPREAD = 0.075;

interface Animal {
  root: TransformNode;
  home: Vector3;
  /** يخرج مع الراعي؛ والخيل تبقى / Goes out with the shepherd; horses stay */
  led: boolean;
  target: Vector3;
  rest: number;
  phase: number;
}

export class Animals {
  private readonly herds = new Map<string, Animal[]>();
  private hour = 0;

  constructor(
    private readonly scene: Scene, private readonly world: World, private readonly library: ModelLibrary, private readonly shadows: ShadowGenerator | null, private readonly day: CityDay,
    /** موضع على طريق الراعي / A place on the shepherd's route */
    private readonly route: (plan: Commuter, where: Exclude<Whereabouts, { at: 'home' | 'work' }>) => { at: Vector3; dir: Vector3 },
  ) {
    scene.onBeforeRenderObservable.add(() => this.step(scene.getEngine().getDeltaTime() / 1000));
  }

  /** قطيع لكل حظيرة عاملة، ويختفي إذا توقفت أو هُدمت / A herd per operating barn, gone when it stops or is demolished */
  sync(state: GameState, defs: GameDefinitions, now: number): void {
    const byId = new Map(defs.buildings.map((b) => [b.id, b]));
    const alive = new Set<string>();
    for (const b of state.buildings) {
      const def = byId.get(b.buildingId);
      const count = def ? HERDS[styleOf(def)] ?? 0 : 0;
      if (!count || buildingStatus(b, state, defs, now).kind !== 'operating') continue;
      alive.add(b.uid);
      if (this.herds.has(b.uid)) continue;
      const c = tileCenter(this.world, b.x, b.z);
      const home = new Vector3(c.x, 0, c.z);
      const herd: Animal[] = [];
      for (let i = 0; i < count; i++) {
        const kind = KINDS[(i + b.x) % KINDS.length];
        const root = new TransformNode(`animal-${b.uid}-${i}`, this.scene);
        const start = this.around(home);
        root.position.copyFrom(start);
        herd.push({ root, home, led: kind !== HORSE, target: this.around(home), rest: Math.random() * 3, phase: Math.random() * 6 });
        void this.library.spawn(kind, { footprint: this.world.settings.tileSize * SIZE }).then(({ root: model, meshes }) => {
          if (root.isDisposed()) return model.dispose();
          model.parent = root;
          for (const m of meshes) this.shadows?.addShadowCaster(m);
        });
      }
      this.herds.set(b.uid, herd);
    }
    for (const [uid, herd] of this.herds) {
      if (alive.has(uid)) continue;
      for (const a of herd) a.root.dispose();
      this.herds.delete(uid);
    }
  }

  /** أين القطعان الآن بالمربعات، لأصواتها / Where the flocks are now in tiles, for their sounds */
  get places(): Spot[] {
    return [...this.herds.values()].flatMap(([first]) => (first ? [tileSpot(this.world, first.root.position)] : []));
  }

  /** نقطة عشوائية حول موضع / A random spot around a place */
  private around(home: Vector3, reach = ROAM): Vector3 {
    const a = Math.random() * Math.PI * 2;
    const r = (0.25 + Math.random() * (reach - 0.25)) * this.world.settings.tileSize;
    return new Vector3(home.x + Math.cos(a) * r, 0, home.z + Math.sin(a) * r);
  }

  /** كل حيوان: على الطريق مع راعيه، أو يرعى حيث هو / Every animal: on the road with its shepherd, or grazing where it is */
  private step(dt: number): void {
    if (!this.herds.size) return;
    const { hour } = this.day;
    // قفزة في الوقت: كل قطيع يظهر في موضعه الصحيح مباشرة / A jump in time: every flock appears straight at its right place
    const jumped = Math.abs(hour - this.hour) > 0.25;
    this.hour = hour;
    const { shepherds } = this.day;
    for (const [uid, herd] of this.herds) {
      const plan = shepherds.get(uid);
      herd.forEach((a, i) => {
        if (!plan || !a.led) return this.graze(a, a.home, ROAM, dt, jumped);
        // تتبع الراعي ذهابًا وتسبقه عودة، فيدخل هو آخرهم / They follow the shepherd out and go before them back, so the shepherd enters last
        const gap = (FIRST_GAP + i * GAP) / plan.pace;
        const where = whereIs(plan, hour < plan.arrive + gap ? hour - gap : hour + gap);
        if (where.at === 'work') return this.graze(a, tilePlace(this.world, plan.work), PASTURE_HALF, dt, jumped);
        if (where.at === 'home') return this.graze(a, tilePlace(this.world, plan.home), ROAM, dt, jumped);
        const { at, dir } = this.route(plan, where);
        const side = dir.lengthSquared() > 0 ? new Vector3(dir.z, 0, -dir.x).normalize().scale((((i % 3) - 1) * SPREAD - SPREAD) * this.world.settings.tileSize) : Vector3.Zero();
        a.rest = 0;
        a.target.copyFrom(at.add(side));
        this.walk(a, dt, HERDED, jumped);
      });
    }
  }

  /** مشي ثم رعي ثم مشي حول موضع / Walk, then graze, then walk again around a place */
  private graze(a: Animal, home: Vector3, reach: number, dt: number, jumped: boolean): void {
    const s = this.world.settings.tileSize;
    const strayed = Math.hypot(a.target.x - home.x, a.target.z - home.z) > reach * s * 1.05;
    if (strayed) {
      a.target = this.around(home, reach);
      a.rest = 0;
    }
    if (a.rest > 0 && !jumped) {
      a.rest -= dt;
      return;
    }
    // من ابتعد عن مرعاه يعود إليه بسرعة السير / One far from its ground returns at walking pace
    const far = Math.hypot(a.root.position.x - home.x, a.root.position.z - home.z) > reach * s * 1.3;
    if (this.walk(a, dt, far ? HERDED : SPEED, jumped)) return;
    a.rest = 2 + Math.random() * 5;
    a.target = this.around(home, reach);
  }

  /** خطوة نحو الهدف؛ يعيد false عند بلوغه / A step toward the target; returns false once there */
  private walk(a: Animal, dt: number, speed: number, jumped: boolean): boolean {
    const s = this.world.settings.tileSize;
    const p = a.root.position;
    const to = a.target.subtract(p);
    to.y = 0;
    const dist = to.length();
    const stride = dt * speed * s;
    const there = jumped || dist <= stride;
    p.addInPlace(there ? to : to.scale(stride / dist));
    a.phase += dt;
    // خطوة خفيفة صعودًا ونزولًا أثناء المشي / A slight bob while walking
    p.y = Math.max(0, sampleHeight(this.world, p.x, p.z)) + (there ? 0 : Math.abs(Math.sin(a.phase * 7)) * s * 0.006);
    if (dist > 1e-3 && !jumped) a.root.rotation.y = Math.atan2(to.x, to.z);
    return !there;
  }
}

/** وسط مربع في المشهد / A tile's middle in the scene */
function tilePlace(world: World, t: Spot): Vector3 {
  const c = tileCenter(world, t.x, t.z);
  return new Vector3(c.x, 0, c.z);
}

/** موضع في المشهد بالمربعات / A scene position in tiles */
export function tileSpot(world: World, p: Vector3): Spot {
  const { halfX, halfZ } = worldHalfExtents(world);
  return { x: (p.x + halfX) / world.settings.tileSize, z: (p.z + halfZ) / world.settings.tileSize };
}
