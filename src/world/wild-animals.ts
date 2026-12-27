// مسؤولية الملف: ما يظهر في البر حول المدينة — أرانب وظباء وذئاب بقدر وفرتها على الأرض الخالية خارج السور، والعصابة حول نارها أمام البوابة. عرض فقط
// File responsibility: what shows in the wild around the city — rabbits, gazelles and wolves by their abundance on clear land outside the wall, and the band around its fire before the gate; display only

import { TransformNode, Vector3, type Scene, type ShadowGenerator } from '@babylonjs/core';
import { spear } from '../assets/soldier-gear';
import { DARK, GOLD, RED, WOOD_DARK, type Rgb, type Shape } from '../assets/oasis-shapes';
import { TILE_METRES } from '../assets/village-kit';
import { tileKey } from '../core/economy';
import { gatePoint, type Opening, type Spot } from '../core/gate-plan';
import { governmentLevelOf } from '../core/levels';
import { enclosedTiles } from '../core/outskirts';
import type { GameDefinitions, GameState, World } from '../core/types';
import { abundance } from '../core/wildlife';
import { sampleHeight, worldHalfExtents } from '../core/world-gen';
import { shapeMesh } from './oasis-mesh';

const block = (x: number, y: number, z: number, w: number, h: number, d: number, color: Rgb, more: Partial<{ tilt: number; roll: number; round: number }> = {}): Shape => ({ kind: 'block', x, y, z, w, h, d, color, ...more });
const legs = (w: number, d: number, h: number, thick: number, color: Rgb): Shape[] => [-1, 1].flatMap((sx) => [-1, 1].map((sz) => block(sx * w, 0, sz * d, thick, h, thick, color)));

const TAN: Rgb = [0.86, 0.62, 0.38];
const BELLY: Rgb = [1.05, 0.98, 0.88];
const HARE: Rgb = [0.72, 0.6, 0.46];
const GREY: Rgb = [0.5, 0.47, 0.44];

/** الحيوانات بالمتر ومقدمتها نحو +z، أكبر من الحقيقة قليلًا لتُرى / The animals in metres facing +z, a little larger than life so they show */
const FIGURES: Record<string, { shapes: Shape[]; most: number; speed: number }> = {
  rabbit: {
    most: 5, speed: 1.6,
    shapes: [
      block(0, 0.08, 0, 0.3, 0.32, 0.5, HARE, { round: 0.1 }), block(0, 0.28, 0.3, 0.22, 0.24, 0.24, HARE, { round: 0.07 }),
      ...[-0.06, 0.06].map((x) => block(x, 0.48, 0.25, 0.06, 0.3, 0.05, HARE, { tilt: -0.25 })), block(0, 0.2, -0.28, 0.13, 0.13, 0.1, BELLY, { round: 0.04 }),
    ],
  },
  gazelle: {
    most: 5, speed: 1.1,
    shapes: [
      ...legs(0.15, 0.42, 0.75, 0.08, TAN), block(0, 0.7, 0, 0.42, 0.42, 1.15, TAN, { round: 0.14 }), block(0, 0.66, 0, 0.36, 0.12, 0.9, BELLY, { round: 0.05 }),
      block(0, 1, 0.55, 0.17, 0.55, 0.2, TAN, { tilt: 0.35 }), block(0, 1.42, 0.78, 0.18, 0.2, 0.36, TAN, { round: 0.06 }),
      ...[-0.07, 0.07].map((x) => block(x, 1.6, 0.66, 0.04, 0.42, 0.04, DARK, { tilt: -0.3 })), block(0, 0.95, -0.6, 0.1, 0.16, 0.05, BELLY),
    ],
  },
  wolf: {
    most: 3, speed: 0.9,
    shapes: [
      ...legs(0.15, 0.38, 0.5, 0.1, GREY), block(0, 0.45, 0, 0.38, 0.4, 1.05, GREY, { round: 0.12 }), block(0, 0.68, 0.6, 0.32, 0.32, 0.36, GREY, { round: 0.08 }),
      block(0, 0.7, 0.85, 0.15, 0.15, 0.24, DARK), ...[-0.1, 0.1].map((x) => block(x, 0.97, 0.54, 0.08, 0.14, 0.05, GREY)), block(0, 0.55, -0.68, 0.11, 0.12, 0.5, GREY, { tilt: 0.4 }),
    ],
  },
};

/** رجل ملثم برمحه / A veiled man with his spear */
const RAIDER: Shape[] = [
  { kind: 'turned', x: 0, y: 0, z: 0, sides: 8, color: [0.3, 0.24, 0.2], profile: [[0, 0.3], [0.9, 0.24], [1.35, 0.26], [1.45, 0.1]] },
  { kind: 'turned', x: 0, y: 1.42, z: 0, sides: 8, color: RED, profile: [[0, 0.13], [0.14, 0.18], [0.3, 0.12], [0.36, 0]] }, ...spear(),
];
const FIRE: Shape[] = [
  ...[0, 1.05, 2.1].map((yaw): Shape => ({ kind: 'block', x: 0, y: 0.05, z: 0, w: 1.1, h: 0.14, d: 0.14, yaw, color: WOOD_DARK, surface: 'wood' })),
  { kind: 'turned', x: 0, y: 0.15, z: 0, sides: 6, color: GOLD, profile: [[0, 0.24], [0.35, 0.18], [0.85, 0]] }, { kind: 'turned', x: 0.1, y: 0.15, z: 0.08, sides: 5, color: RED, profile: [[0, 0.2], [0.55, 0]] },
];
const RAIDERS = 6;
/** موضع العصابة: على طول السور وبعدها عنه بالمربعات / The band's place: along the wall and out from it, in tiles */
const CAMP: [number, number] = [2.4, 7];
const ROAM = 0.9;
/** ما بين موضعي قطيعين بالمربعات / The space between two herds' places, in tiles */
const APART = 4;

/** مواضع القطعان: أرض الدولة الخالية خارج السور، الأبعد أولًا / The herds' places: the nation's clear land outside the wall, the farthest first */
export function wildPlaces(state: GameState, defs: GameDefinitions, blocked: ReadonlySet<string>, count: number): Spot[] {
  const inside = enclosedTiles(state, defs);
  if (!inside.size) return [];
  const { x: cx, z: cz } = state.settlement;
  const clear = (x: number, z: number) => !blocked.has(tileKey(x, z)) && !inside.has(tileKey(x, z));
  const land = state.territory.map((k) => k.split(',').map(Number)).filter(([x, z]) => [-1, 0, 1].every((dx) => [-1, 0, 1].every((dz) => clear(x + dx, z + dz))))
    .sort((a, b) => Math.hypot(b[0] - cx, b[1] - cz) - Math.hypot(a[0] - cx, a[1] - cz) || a[0] - b[0] || a[1] - b[1]);
  const places: Spot[] = [];
  for (const [x, z] of land) {
    if (places.length >= count) break;
    if (places.every((p) => Math.hypot(p.x - x, p.z - z) >= APART)) places.push({ x: x + 0.5, z: z + 0.5 });
  }
  return places;
}

interface Beast { root: TransformNode; home: Vector3; target: Vector3; rest: number; phase: number; speed: number }

export class WildAnimals {
  private readonly beasts = new Map<string, Beast[]>();
  private places: Spot[] = [];
  private band: TransformNode | null = null;
  private readonly metre: number;

  constructor(private readonly scene: Scene, private readonly world: World, private readonly shadows: ShadowGenerator | null) {
    this.metre = world.settings.tileSize / TILE_METRES;
    scene.onBeforeRenderObservable.add(() => this.step(Math.min(0.1, scene.getEngine().getDeltaTime() / 1000)));
  }

  /** تتبع البناء: القطعان تبتعد عما بُني / Follows building: herds keep away from what was built */
  place(state: GameState, defs: GameDefinitions, blocked: ReadonlySet<string>): void {
    if (defs.animals.length) this.places = wildPlaces(state, defs, blocked, Object.keys(FIGURES).length * 2);
  }

  sync(state: GameState, defs: GameDefinitions, gate: Opening | null): void {
    const level = governmentLevelOf(defs, state);
    // الذئاب في أبعد موضع / Wolves take the farthest place
    const kinds = defs.animals.filter((a) => FIGURES[a.id]).sort((a, b) => Number(b.role === 'danger') - Number(a.role === 'danger'));
    kinds.forEach((kind, i) => {
      const { most, speed, shapes } = FIGURES[kind.id];
      const place = this.places[i];
      const want = level >= kind.governmentLevel && place ? Math.ceil(most * abundance(state.wild, kind)) : 0;
      const herd = this.beasts.get(kind.id) ?? [];
      const home = place && this.at(place);
      while (herd.length > want) herd.pop()!.root.dispose();
      for (const b of herd) if (home) b.home = home;
      while (home && herd.length < want) herd.push(this.beast(kind.id, shapes, home, speed));
      this.beasts.set(kind.id, herd);
    });
    const near = !!state.raids?.band && !!gate;
    if (near && !this.band) this.band = this.camp(this.at(gatePoint(gate, state.settlement, ...CAMP)));
    if (!near && this.band) {
      this.band.dispose();
      this.band = null;
    }
  }

  private at(p: Spot): Vector3 {
    const { halfX, halfZ } = worldHalfExtents(this.world);
    const s = this.world.settings.tileSize;
    const v = new Vector3(p.x * s - halfX, 0, p.z * s - halfZ);
    v.y = Math.max(0, sampleHeight(this.world, v.x, v.z));
    return v;
  }

  private figure(name: string, shapes: readonly Shape[], parent: TransformNode): void {
    const mesh = shapeMesh(this.scene, `shapes:${name}`, shapes);
    mesh.isPickable = false;
    mesh.scaling.setAll(this.metre);
    mesh.parent = parent;
    this.shadows?.addShadowCaster(mesh);
  }

  private beast(name: string, shapes: readonly Shape[], home: Vector3, speed: number): Beast {
    const root = new TransformNode(`wild-${name}`, this.scene);
    this.figure(name, shapes, root);
    root.position.copyFrom(this.around(home));
    root.rotation.y = Math.random() * Math.PI * 2;
    return { root, home, target: this.around(home), rest: Math.random() * 4, phase: Math.random() * 6, speed };
  }

  private camp(at: Vector3): TransformNode {
    const root = new TransformNode('raid-band', this.scene);
    root.position.copyFrom(at);
    const fire = new TransformNode('raid-fire', this.scene);
    fire.parent = root;
    this.figure('raid-fire', FIRE, fire);
    for (let i = 0; i < RAIDERS; i++) {
      const a = (i / RAIDERS) * Math.PI * 2;
      const man = new TransformNode(`raider-${i}`, this.scene);
      man.parent = root;
      const [x, z] = [Math.cos(a) * 2.1 * this.metre, Math.sin(a) * 2.1 * this.metre];
      man.position.set(x, Math.max(0, sampleHeight(this.world, at.x + x, at.z + z)) - at.y, z);
      man.rotation.y = Math.atan2(-x, -z);
      this.figure('raider', RAIDER, man);
    }
    return root;
  }

  private around(home: Vector3): Vector3 {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * ROAM * this.world.settings.tileSize;
    return new Vector3(home.x + Math.cos(a) * r, 0, home.z + Math.sin(a) * r);
  }

  /** رعي ثم انتقال قصير / Graze, then a short move */
  private step(dt: number): void {
    for (const herd of this.beasts.values()) {
      for (const b of herd) {
        if (b.rest > 0) { b.rest -= dt; continue; }
        const p = b.root.position;
        const to = b.target.subtract(p);
        to.y = 0;
        const left = to.length();
        const stride = b.speed * this.metre * dt;
        if (left <= stride) {
          b.rest = 2 + Math.random() * 6;
          b.target = this.around(b.home);
          continue;
        }
        p.addInPlace(to.scale(stride / left));
        b.phase += dt;
        p.y = Math.max(0, sampleHeight(this.world, p.x, p.z)) + Math.abs(Math.sin(b.phase * 6)) * 0.07 * this.metre;
        b.root.rotation.y = Math.atan2(to.x, to.z);
      }
    }
  }
}
