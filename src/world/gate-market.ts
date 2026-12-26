// مسؤولية الملف: رسم السوق الخارجي عند البوابة — أكشاك خشب وسعف متفرقة ونقطة انتظار للقوافل؛ كل شكل مجسم واحد بنسخ رقيقة، فإخفاء كشك أو إغلاقه لا يعيد إنشاء شيء
// File responsibility: draws the outer market at the gate — scattered timber and thatch stalls and the caravans' waiting place; each shape is one mesh with thin instances, so hiding or closing a stall recreates nothing

import { Matrix, Quaternion, Vector3, type Mesh, type Scene, type ShadowGenerator } from '@babylonjs/core';
import { STALL_FRAME, STALL_KINDS, STALL_PACKED, stallOpen, WAITING_PLACE } from '../assets/oasis-market';
import type { Shape } from '../assets/oasis-shapes';
import { TILE_METRES } from '../assets/village-kit';
import type { StallSite } from '../core/gate-plan';
import type { World } from '../core/types';
import { sampleHeight, worldHalfExtents } from '../core/world-gen';
import { shapeMesh } from './oasis-mesh';

/** كشك مرسوم: خالٍ مما يحجبه، ومفتوح الآن / A drawn stall: clear of anything blocking it, and open now */
export interface StallState {
  site: StallSite;
  clear: boolean;
  open: boolean;
}

/** حجم الكشك قريبًا وبعيدًا، والمسافة التي يكبر بينها بالمربعات، ودرجات الحجم / A stall's size near and far, the camera distances it grows between in tiles, and the size steps */
const NEAR_SIZE = 1.2;
const FAR_SIZE = 1.65;
const GROW_FROM = 6;
const GROW_TO = 14;
const SIZE_STEPS = 20;

export class GateMarket {
  private signature = '';
  /** حجم الأكشاك حسب بعد الكاميرا / The stalls' size by camera distance */
  private size = NEAR_SIZE;
  /** مجسم كل شكل، يُنشأ مرة واحدة / Each shape's mesh, created once */
  private readonly meshes = new Map<string, Mesh>();

  constructor(private readonly scene: Scene, private readonly world: World, private readonly shadows: ShadowGenerator | null) {}

  /** يضبط النسخ الظاهرة عند تغيّر حالة الأكشاك فقط / Sets the visible instances only when the stalls' state changes */
  show(stalls: readonly StallState[], waiting: StallSite | null): void {
    const key = (s: StallSite) => `${s.x.toFixed(3)},${s.z.toFixed(3)},${s.kind}`;
    const signature = `${this.size}|${stalls.map((s) => `${key(s.site)}${Number(s.clear)}${Number(s.open)}`).join(';')}|${waiting ? key(waiting) : ''}`;
    if (signature === this.signature) return;
    this.signature = signature;
    const clear = stalls.filter((s) => s.clear);
    this.draw('frame', STALL_FRAME, clear.map((s) => s.site));
    this.draw('packed', STALL_PACKED, clear.filter((s) => !s.open).map((s) => s.site));
    STALL_KINDS.forEach((kind, i) => this.draw(kind, () => stallOpen(kind), clear.filter((s) => s.open && s.site.kind === i).map((s) => s.site)));
    this.draw('waiting', WAITING_PLACE, waiting ? [waiting] : []);
  }

  /** تكبر الأكشاك تدريجيًا كلما ابتعدت الكاميرا، فتبقى مميزة في المنظر البعيد / Stalls grow gradually as the camera pulls away, staying recognisable from afar */
  setDistance(tiles: number): void {
    const t = Math.min(1, Math.max(0, (tiles - GROW_FROM) / (GROW_TO - GROW_FROM)));
    this.size = Math.round((NEAR_SIZE + (FAR_SIZE - NEAR_SIZE) * t) * SIZE_STEPS) / SIZE_STEPS;
  }

  private draw(name: string, shapes: Shape[] | (() => Shape[]), sites: StallSite[]): void {
    let mesh = this.meshes.get(name);
    if (!sites.length) {
      mesh?.setEnabled(false);
      return;
    }
    if (!mesh) {
      mesh = shapeMesh(this.scene, `gate-market-${name}`, typeof shapes === 'function' ? shapes() : shapes);
      mesh.makeGeometryUnique();
      mesh.isPickable = false;
      this.shadows?.addShadowCaster(mesh);
      this.meshes.set(name, mesh);
    }
    const { tileSize } = this.world.settings;
    const { halfX, halfZ } = worldHalfExtents(this.world);
    const scale = new Vector3(1, 1, 1).scale((tileSize / TILE_METRES) * this.size);
    const buffer = new Float32Array(sites.length * 16);
    sites.forEach((s, i) => {
      const [x, z] = [s.x * tileSize - halfX, s.z * tileSize - halfZ];
      Matrix.Compose(scale, Quaternion.FromEulerAngles(0, s.yaw, 0), new Vector3(x, Math.max(0, sampleHeight(this.world, x, z)), z)).copyToArray(buffer, i * 16);
    });
    mesh.thinInstanceSetBuffer('matrix', buffer, 16, true);
    mesh.thinInstanceRefreshBoundingInfo();
    mesh.setEnabled(true);
  }
}
