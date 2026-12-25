// مسؤولية الملف: هالات ضوء دافئة على الأرض ليلًا عند أبواب المباني والمشاعل — نسخ خفيفة من قرص واحد بدل أضواء حقيقية تثقل الجوال
// File responsibility: warm pools of light on the ground at night by doors and torches — light copies of one disc instead of real lights that would
// weigh on phones

import { Color3, Constants, DynamicTexture, Matrix, MeshBuilder, Quaternion, StandardMaterial, Vector3, type Mesh, type Scene } from '@babylonjs/core';
import type { NightLights } from './day-night';

const GLOW = new Color3(0.62, 0.36, 0.13);
/** ارتفاع القرص فوق الأرض / The disc's height above the ground */
const LIFT = 0.07;

/** موضع ضوء ونصف قطره / A light's place and radius */
export interface Pool {
  at: Vector3;
  radius: number;
}

export class LightPools {
  private readonly disc: Mesh;
  private signature = '';
  private count = 0;
  private night = 0;

  constructor(scene: Scene, lights: NightLights) {
    const material = new StandardMaterial('light-pool', scene);
    material.diffuseColor = Color3.Black();
    material.specularColor = Color3.Black();
    material.disableLighting = true;
    material.opacityTexture = fadeTexture(scene);
    // الضوء يُضاف إلى لون الأرض ولا يغطيه / Light adds to the ground's colour rather than covering it
    material.alphaMode = Constants.ALPHA_ADD;
    material.zOffset = -2;
    this.disc = MeshBuilder.CreateGround('light-pools', { width: 2, height: 2 }, scene);
    this.disc.material = material;
    this.disc.isPickable = false;
    this.disc.setEnabled(false);
    lights.add(material, GLOW);
    lights.watch((level) => {
      this.night = level;
      this.show();
    });
  }

  sync(pools: Pool[]): void {
    const signature = pools.map((p) => `${p.at.x.toFixed(1)},${p.at.z.toFixed(1)},${p.radius.toFixed(1)}`).join(';');
    if (signature === this.signature) return;
    this.signature = signature;
    this.count = pools.length;
    if (pools.length) {
      const data = new Float32Array(pools.length * 16);
      pools.forEach((p, i) => Matrix.Compose(new Vector3(p.radius, 1, p.radius), Quaternion.Identity(), p.at.add(new Vector3(0, LIFT, 0))).copyToArray(data, i * 16));
      this.disc.thinInstanceSetBuffer('matrix', data, 16, true);
      this.disc.thinInstanceRefreshBoundingInfo();
    }
    this.show();
  }

  /** لا يُرسم شيء نهارًا / Nothing is drawn by day */
  private show(): void {
    this.disc.setEnabled(this.count > 0 && this.night > 0.01);
  }
}

function fadeTexture(scene: Scene): DynamicTexture {
  const size = 64;
  const t = new DynamicTexture('light-pool-fade', size, scene, true);
  const ctx = t.getContext() as CanvasRenderingContext2D;
  const fade = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  fade.addColorStop(0, 'rgba(255,255,255,0.95)');
  fade.addColorStop(0.4, 'rgba(255,255,255,0.42)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, size, size);
  t.hasAlpha = true;
  t.update();
  return t;
}
