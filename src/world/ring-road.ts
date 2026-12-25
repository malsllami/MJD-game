// مسؤولية الملف: حواف الطريق المحيطي — رصيف حجري منخفض ومجرى تصريف بمحاذاته، ونخيل متباعد خلفه خارج مسار العربات
// File responsibility: the ring road's edging — a low stone kerb with a drain beside it, and spaced palms behind it, off the carts' way

import { Matrix, Quaternion, Vector3, type Mesh, type Scene, type ShadowGenerator } from '@babylonjs/core';
import { palm, scatter, type Shape } from '../assets/oasis-shapes';
import { TILE_METRES } from '../assets/village-kit';
import type { World } from '../core/types';
import { sampleHeight, worldHalfExtents } from '../core/world-gen';
import { shapeMesh } from './oasis-mesh';
import type { RingPlan } from './ring-plan';

/** طول حجر الرصيف بالمتر، ونصف الفتحة عند تفرع شارع بالمربعات / A kerb stone's length in metres, and half the opening at a branching street, in tiles */
const STONE_LENGTH = 1.15;
const OPENING = 0.3;
/** بعد النخلة خلف الرصيف بالمربعات، وأقرب نخلة إلى البوابة، ونسبة الزوايا التي عليها نخلة / A palm's distance behind the kerb in tiles, the nearest one to the gate, and the share of corners holding one */
const PALM_BACK = 0.17;
const PALM_FROM_GATE = 3;
const PALM_SHARE = 0.5;
const KERB: [number, number, number] = [0.98, 0.84, 0.62];
const DRAIN: [number, number, number] = [0.4, 0.31, 0.21];

export class RingRoad {
  private meshes: Mesh[] = [];
  private signature = '';
  private version = 0;

  constructor(private readonly scene: Scene, private readonly world: World, private readonly shadows: ShadowGenerator | null) {}

  /** يعيد الرسم عند تغيّر المخطط فقط / Redraws only when the plan changes */
  sync(plan: RingPlan): void {
    const signature = JSON.stringify(plan.spans);
    if (signature === this.signature) return;
    this.signature = signature;
    for (const m of this.meshes) m.dispose();
    this.meshes = [];
    if (!plan.spans.length) return;
    const { tileSize } = this.world.settings;
    const metre = tileSize / TILE_METRES;
    // اسم جديد لكل رسم لأن الهندسة تُشارك بالاسم / A new name per draw, since geometry is shared by name
    const kerb = shapeMesh(this.scene, `ring-kerb-${this.version++}`, this.edging(plan));
    kerb.scaling.setAll(metre);
    this.keep(kerb);
    this.palms(plan, metre);
  }

  /** حجارة الرصيف ومجرى التصريف بمحاذاتها من جهة الطريق / Kerb stones and the drain along their road side */
  private edging(plan: RingPlan): Shape[] {
    const out: Shape[] = [];
    plan.spans.forEach(([a, b], n) => {
      const [p, q] = [this.metres(a.inner), this.metres(b.inner)];
      const length = Math.hypot(q.x - p.x, q.z - p.z);
      const [ux, uz] = [(q.x - p.x) / length, (q.z - p.z) / length];
      const from = a.branch ? OPENING * TILE_METRES : 0;
      const to = length - (b.branch ? OPENING * TILE_METRES : 0);
      if (to - from < STONE_LENGTH) return;
      const yaw = Math.atan2(-uz, ux);
      const count = Math.round((to - from) / STONE_LENGTH);
      const step = (to - from) / count;
      for (let i = 0; i < count; i++) {
        const t = from + (i + 0.5) * step;
        const shade = 0.88 + scatter(n * 13 + i) * 0.22;
        out.push({ kind: 'block', x: p.x + ux * t, y: this.ground(p.x + ux * t, p.z + uz * t), z: p.z + uz * t, yaw, w: step * 0.95, h: 0.24 + scatter(n * 7 + i) * 0.08, d: 0.36, color: [KERB[0] * shade, KERB[1] * shade, KERB[2] * shade] });
      }
      const mid = (from + to) / 2;
      const flat = a.side.x === b.side.x && b.side.x !== 0 && Math.abs(ux) < 0.5;
      const toRoad = flat ? { x: a.side.x, z: 0 } : { x: 0, z: a.side.z };
      out.push({ kind: 'block', x: p.x + ux * mid + toRoad.x * 0.36, y: this.ground(p.x + ux * mid, p.z + uz * mid), z: p.z + uz * mid + toRoad.z * 0.36, yaw, w: to - from, h: 0.05, d: 0.3, color: DRAIN, surface: 'stone' });
    });
    return out;
  }

  private palms(plan: RingPlan, metre: number): void {
    const spots = new Map(plan.spans.flat().filter((c) => !c.branch && c.gate >= PALM_FROM_GATE).map((c) => [c.key, c]));
    const matrices = [...spots.values()].filter((c) => scatter(c.inner.x * 3.1 + c.inner.z * 7.7) < PALM_SHARE).map((c) => {
      const at = this.metres({ x: c.inner.x - c.side.x * PALM_BACK, z: c.inner.z - c.side.z * PALM_BACK });
      const size = metre * (0.8 + scatter(at.x + at.z * 3) * 0.45);
      return Matrix.Compose(new Vector3(size, size, size), Quaternion.RotationYawPitchRoll(scatter(at.x * 2 + at.z) * 6, 0, 0), new Vector3(at.x * metre, this.ground(at.x, at.z) * metre, at.z * metre));
    });
    if (!matrices.length) return;
    const mesh = shapeMesh(this.scene, 'ring-palm', [palm(0, 0, 5.4, 13)]);
    mesh.makeGeometryUnique();
    mesh.thinInstanceAdd(matrices);
    mesh.thinInstanceRefreshBoundingInfo();
    this.keep(mesh);
  }

  private keep(mesh: Mesh): void {
    mesh.isPickable = false;
    this.shadows?.addShadowCaster(mesh);
    this.meshes.push(mesh);
  }

  /** ارتفاع الأرض بالمتر عند نقطة بالمتر / The ground's height in metres at a point in metres */
  private ground(x: number, z: number): number {
    const metre = this.world.settings.tileSize / TILE_METRES;
    return Math.max(0, sampleHeight(this.world, x * metre, z * metre)) / metre;
  }

  /** من إحداثيات المربعات إلى أمتار حول مركز العالم / From tile coordinates to metres around the world's centre */
  private metres(p: { x: number; z: number }): { x: number; z: number } {
    const { tileSize } = this.world.settings;
    const { halfX, halfZ } = worldHalfExtents(this.world);
    return { x: ((p.x * tileSize - halfX) / tileSize) * TILE_METRES, z: ((p.z * tileSize - halfZ) / tileSize) * TILE_METRES };
  }
}
