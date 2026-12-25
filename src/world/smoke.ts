// مسؤولية الملف: دخان خفيف من الأفران وبعض البيوت العاملة — نظام جسيمات واحد لكل القرية، فكلفته أمر رسم واحد مهما كثرت المداخن
// File responsibility: light smoke from kilns and some lived-in houses — one particle system for the whole village, so it costs a single draw call
// however many chimneys there are

import { Color4, DynamicTexture, ParticleSystem, Vector3, type Scene } from '@babylonjs/core';

/** أقصى مداخن تدخن معًا (الأقرب للكاميرا)، وجسيمات كل مدخنة في الثانية / Most chimneys smoking at once (nearest the camera), and each one's puffs per second */
const MAX_SOURCES = 10;
const PUFFS = 3;
const LIFE = 3.6;

export class Smoke {
  private readonly system: ParticleSystem;
  private sources: Vector3[] = [];

  constructor(scene: Scene, metre: number) {
    const s = new ParticleSystem('smoke', Math.ceil(MAX_SOURCES * PUFFS * LIFE * 1.2), scene);
    s.particleTexture = puffTexture(scene);
    s.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    s.emitter = Vector3.Zero();
    s.minLifeTime = LIFE * 0.7;
    s.maxLifeTime = LIFE;
    s.minSize = 0.5 * metre;
    s.maxSize = 0.9 * metre;
    s.addSizeGradient(0, 0.5 * metre);
    s.addSizeGradient(1, 2.4 * metre);
    s.addColorGradient(0, new Color4(0.72, 0.68, 0.62, 0));
    s.addColorGradient(0.2, new Color4(0.72, 0.68, 0.62, 0.26));
    s.addColorGradient(1, new Color4(0.8, 0.77, 0.72, 0));
    s.minAngularSpeed = -0.4;
    s.maxAngularSpeed = 0.4;
    s.startPositionFunction = (_world, position) => {
      const from = this.sources[Math.floor(Math.random() * this.sources.length)];
      if (from) position.copyFrom(from);
    };
    // صعود مائل مع نسمة خفيفة / Rising at a slant on a light breeze
    s.startDirectionFunction = (_world, direction) => {
      direction.set((0.25 + Math.random() * 0.2) * metre, (0.8 + Math.random() * 0.4) * metre, (Math.random() - 0.5) * 0.2 * metre);
    };
    s.minEmitPower = 1;
    s.maxEmitPower = 1;
    this.system = s;
  }

  /** المداخن العاملة الآن، والأقرب إلى موضع النظر أولًا / The chimneys working now, nearest the look-at point first */
  sync(sources: Vector3[], focus: Vector3): void {
    this.sources = sources.sort((a, b) => Vector3.DistanceSquared(a, focus) - Vector3.DistanceSquared(b, focus)).slice(0, MAX_SOURCES);
    this.system.emitRate = this.sources.length * PUFFS;
    if (this.sources.length && !this.system.isStarted()) this.system.start();
    else if (!this.sources.length && this.system.isStarted()) this.system.stop();
  }
}

/** نفثة ناعمة مستديرة / A soft round puff */
function puffTexture(scene: Scene): DynamicTexture {
  const size = 64;
  const t = new DynamicTexture('smoke-puff', size, scene, false);
  const ctx = t.getContext() as CanvasRenderingContext2D;
  const fade = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  fade.addColorStop(0, 'rgba(255,255,255,1)');
  fade.addColorStop(0.5, 'rgba(255,255,255,0.45)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, size, size);
  t.hasAlpha = true;
  t.update();
  return t;
}
