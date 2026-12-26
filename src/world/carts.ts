// مسؤولية الملف: عربات خشبية تجرها خيول — عربات المدينة على طرقها الداخلية نهارًا وتقف ليلًا، وقوافل تدخل من البوابة بمواعيد ثابتة وموضعها دالة في الوقت؛ بصرية فقط بلا أثر اقتصادي
// File responsibility: horse-drawn wooden carts — the town's on its inner roads by day and parked at night, and caravans entering by the gate at fixed times, their place a function of the hour; visual only, no economic effect

import { TransformNode, Vector3, type Scene, type ShadowGenerator } from '@babylonjs/core';
import type { ModelLibrary } from '../assets/model-library';
import { CREAM, jar, rail, THATCH, WOOD, WOOD_DARK, type Shape } from '../assets/oasis-shapes';
import { TILE_METRES } from '../assets/village-kit';
import { caravanAt } from '../core/day-cycle';
import type { Spot } from '../core/gate-plan';
import type { World } from '../core/types';
import { sampleHeight, worldHalfExtents } from '../core/world-gen';
import { CART_SPEED, type CityDay } from './city-day';
import { shapeMesh } from './oasis-mesh';
import type { RoadLayout } from './road-layout';

/** سكان لكل عربة، وأقصى عدد، وأقل زوايا طرق تكفي لسيرها / Residents per cart, most carts, and the fewest road corners worth driving */
const RESIDENTS_PER_CART = 15;
const MAX_CARTS = 8;
const MIN_CORNERS = 5;
/** وصول القوافل بساعة اللعبة وعدد عربات كل قافلة، والفاصل بين العربات بالمربعات / Caravans' arrival hours with their cart counts, and the gap between carts in tiles */
const CARAVANS: [number, number][] = [[7.6, 2], [12.8, 3]];
const GAP = 0.62;
/** ساعات سير عربات المدينة / The hours town carts drive */
const DRIVE: [number, number] = [6, 19];
/** السير على يمين الطريق كنسبة من المربع / Keeping to the right of the road, as a tile fraction */
const LANE = 0.085;
const HORSE = 'animals/Horse.glb';
const HORSE_SIZE = 0.2;
/** موضع الحصان أمام العربة بالمتر / The horse's place ahead of the cart in metres */
const HORSE_AHEAD = 2.3;

/** عجلة خشبية على جانب العربة / A wooden wheel on the cart's side */
const wheel = (side: number): Shape[] => [
  { kind: 'turned', x: side * 0.78 + 0.06, y: 0.5, z: -0.1, roll: Math.PI / 2, sides: 12, color: WOOD_DARK, surface: 'wood', profile: [[0, 0], [0.001, 0.5], [0.12, 0.5], [0.121, 0]] },
  { kind: 'turned', x: side * 0.78 + 0.1, y: 0.5, z: -0.1, roll: Math.PI / 2, sides: 8, color: THATCH, surface: 'wood', profile: [[0, 0], [0.001, 0.15], [0.2, 0.15], [0.201, 0]] },
];
const sack = (x: number, z: number): Shape => ({ kind: 'turned', x, y: 0.72, z, sides: 7, color: CREAM, profile: [[0, 0.24], [0.2, 0.3], [0.42, 0.2], [0.5, 0.07], [0.6, 0.12]] });
/** العربة بالمتر، ومقدمتها نحو +z / The cart in metres, its front facing +z */
const CART: Shape[] = [
  { kind: 'block', x: 0, y: 0.56, z: -0.1, w: 1.25, h: 0.16, d: 2, color: WOOD, surface: 'wood' },
  ...[-1, 1].flatMap((s) => [rail(s * 0.6, 1, -0.1, 2, false), rail(s * 0.6, 0.8, -0.1, 2, false), rail(s * 0.42, 0.72, 1.9, 2.2, false, 0.05), ...wheel(s)]),
  jar(-0.28, -0.7, 0.75, 0.72), jar(0.3, -0.65, 0.65, 0.72), sack(-0.25, 0.05), sack(0.28, 0.2), sack(-0.1, 0.55),
];

interface Cart {
  root: TransformNode;
  from: string;
  to: string;
  t: number;
}

/** عربة قافلة، وترتيبها فيها / A caravan's cart and its place in line */
interface Wagon {
  root: TransformNode;
  arrives: number;
  index: number;
}

export class Carts {
  private readonly carts: Cart[] = [];
  private readonly wagons: Wagon[] = [];
  /** الزوايا المتصلة بكل زاوية عبر الطرق الداخلية / Corners linked to each corner by inner roads */
  private links = new Map<string, string[]>();
  private signature = '';

  constructor(private readonly scene: Scene, private readonly world: World, private readonly library: ModelLibrary, private readonly shadows: ShadowGenerator | null, private readonly layout: RoadLayout, private readonly day: CityDay) {
    scene.onBeforeRenderObservable.add(() => {
      const dt = scene.getEngine().getDeltaTime() / 1000;
      this.move(dt);
      this.travel(dt);
    });
  }

  /** ضبط شبكة الطرق وعدد العربات / Set the road network and the number of carts */
  sync(population: number): void {
    const links = this.day.streets;
    if (this.day.caravan && !this.wagons.length) {
      for (const [arrives, count] of CARAVANS) for (let index = 0; index < count; index++) this.wagons.push({ root: this.build(), arrives, index });
      for (const w of this.wagons) w.root.setEnabled(false);
    }
    const signature = `${Math.floor(population / RESIDENTS_PER_CART)}|${[...links].map(([k, next]) => `${k}>${next.join(' ')}`).join(';')}`;
    if (signature === this.signature) return;
    this.signature = signature;
    this.links = links;
    // العربة على طريق أُزيل تختفي / A cart on a removed road disappears
    for (let i = this.carts.length - 1; i >= 0; i--) {
      if (!links.get(this.carts[i].from)?.includes(this.carts[i].to)) this.carts.splice(i, 1)[0].root.dispose();
    }
    const corners = [...links.keys()].filter((k) => links.get(k)!.length);
    const target = corners.length >= MIN_CORNERS ? Math.min(MAX_CARTS, Math.floor(population / RESIDENTS_PER_CART)) : 0;
    while (this.carts.length > target) this.carts.pop()!.root.dispose();
    while (this.carts.length < target) {
      const from = corners[Math.floor(Math.random() * corners.length)];
      this.carts.push({ root: this.build(), from, to: this.pick(from, null), t: Math.random() });
    }
  }

  /** العربات السائرة الآن، لأصواتها / The carts moving now, for their sounds */
  get moving(): Vector3[] {
    const { hour } = this.day;
    const town = hour >= DRIVE[0] && hour < DRIVE[1] ? this.carts.map((c) => c.root.position) : [];
    return [...town, ...this.wagons.filter((w) => w.root.isEnabled()).map((w) => w.root.position)];
  }

  private build(): TransformNode {
    const { tileSize } = this.world.settings;
    const metre = tileSize / TILE_METRES;
    const root = new TransformNode('cart', this.scene);
    const body = shapeMesh(this.scene, 'shapes:cart', CART);
    body.parent = root;
    body.scaling.setAll(metre);
    body.isPickable = false;
    this.shadows?.addShadowCaster(body);
    void this.library.spawn(HORSE, { footprint: tileSize * HORSE_SIZE }).then(({ root: horse, meshes }) => {
      if (root.isDisposed()) return horse.dispose();
      horse.parent = root;
      horse.position.z = HORSE_AHEAD * metre;
      for (const m of meshes) {
        m.isPickable = false;
        this.shadows?.addShadowCaster(m);
      }
    });
    return root;
  }

  /** الزاوية التالية، مع تجنب الرجوع إلا عند نهاية الطريق / Next corner, avoiding U-turns except at dead ends */
  private pick(from: string, previous: string | null): string {
    const options = this.links.get(from) ?? [];
    const forward = options.filter((k) => k !== previous);
    const list = forward.length ? forward : options;
    return list.length ? list[Math.floor(Math.random() * list.length)] : from;
  }

  private move(dt: number): void {
    const { hour } = this.day;
    // تقف العربات ليلًا على جانب الطريق حيث هي / At night the carts stand at the roadside where they are
    const driving = hour >= DRIVE[0] && hour < DRIVE[1];
    for (const cart of this.carts) {
      if (driving) cart.t += dt * CART_SPEED;
      while (cart.t >= 1) {
        cart.t -= 1;
        const previous = cart.from;
        cart.from = cart.to;
        cart.to = this.pick(cart.from, previous);
      }
      const a = this.corner(cart.from);
      const dir = this.corner(cart.to).subtract(a);
      if (dir.lengthSquared() === 0) continue;
      this.drive(cart.root, a.add(dir.scale(cart.t)), dir, dt);
    }
  }

  /** يضع عربة على يمين طريقها، مع دوران متدرج عند المنعطفات / Puts a cart on the right of its way, easing round the corners */
  private drive(root: TransformNode, at: Vector3, dir: Vector3, dt: number): void {
    const p = at.add(new Vector3(dir.z, 0, -dir.x).normalize().scale(this.world.settings.tileSize * LANE));
    p.y = Math.max(0, sampleHeight(this.world, p.x, p.z));
    root.position.copyFrom(p);
    const turn = Math.atan2(dir.x, dir.z) - root.rotation.y;
    root.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 4);
  }

  /** القوافل: موضع كل عربة من الساعة وطريق القافلة وحدهما / Caravans: each cart's place comes from the hour and the route alone */
  private travel(dt: number): void {
    const { caravan: way, hour, hours, cartPace } = this.day;
    for (const w of this.wagons) {
      const state = way ? caravanAt(hour, w.arrives, way, hours, cartPace) : null;
      const d = state && state.at !== 'away' ? state.d - w.index * GAP : -1;
      const appears = !w.root.isEnabled();
      w.root.setEnabled(d >= 0);
      if (d < 0 || !way || !state || state.at === 'away') continue;
      const { at, dir } = this.along(way.points, d);
      this.drive(w.root, at, state.inward ? dir : dir.scale(-1), appears ? 1 : dt);
    }
  }

  /** النقطة والاتجاه بعد مسافة من طريق / The point and direction after a distance along a way */
  private along(points: Spot[], d: number): { at: Vector3; dir: Vector3 } {
    let left = d;
    for (let i = 1; ; i++) {
      const [a, b] = [points[i - 1], points[i]];
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      if (left > length && i < points.length - 1) {
        left -= length;
        continue;
      }
      const [from, to] = [this.at(a), this.at(b)];
      return { at: Vector3.Lerp(from, to, Math.min(1, left / (length || 1))), dir: to.subtract(from) };
    }
  }

  private corner(key: string): Vector3 {
    const [x, z] = key.split(',').map(Number);
    return this.at({ x, z });
  }

  /** نقطة شبكة حيث يظهر طريقها / A grid point where its road appears */
  private at(p: Spot): Vector3 {
    const { x, z } = this.layout.shown(p.x, p.z);
    const { halfX, halfZ } = worldHalfExtents(this.world);
    const s = this.world.settings.tileSize;
    return new Vector3(x * s - halfX, 0, z * s - halfZ);
  }
}
