// مسؤولية الملف: الكاميرا الاستراتيجية — تحريك وتدوير وتقريب، بالفأرة واللمس ولوحة المفاتيح
// File responsibility: strategy camera — pan, rotate and zoom via mouse, touch and keyboard

import { ArcRotateCamera, Scene, Vector3 } from '@babylonjs/core';
import { APP_CONFIG } from '../config/app.config';

type CameraConfig = typeof APP_CONFIG.camera;

/** ميل الكاميرا حين تلتقط صورة موضع / The camera's tilt when it pictures a place */
const PICTURE_BETA = 1.02;

/** مفاتيح التحريك: WASD والأسهم / Pan keys: WASD and arrows */
const PAN_KEYS: Record<string, [number, number]> = {
  KeyW: [0, 1], ArrowUp: [0, 1],
  KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
};

/**
 * كاميرا تدور حول نقطة على الأرض وتبقى داخل حدود العالم
 * Orbit camera around a ground target, clamped to world bounds
 *
 * الفأرة: سحب أيسر للتدوير، سحب أيمن للتحريك، العجلة للتقريب
 * Mouse: left-drag rotates, right-drag pans, wheel zooms
 * اللمس: إصبع للتدوير، إصبعان للتحريك والتقريب / Touch: one finger rotates, two fingers pan & pinch
 * المفاتيح: WASD/الأسهم للتحريك، Q/E للتدوير / Keys: WASD/arrows pan, Q/E rotate
 */
export class StrategyCamera {
  readonly camera: ArcRotateCamera;
  private readonly keys = new Set<string>();
  /** الموضع الذي تنتقل إليه الكاميرا، أو null / Where the camera is gliding to, or null */
  private glide: { radius: number; x: number; z: number } | null = null;
  /** منطقة اللعب التي يبقى مركز النظر داخلها، أو null فالعالم كله / The play area the look-at point stays within, or null for the whole world */
  private area: { minX: number; maxX: number; minZ: number; maxZ: number } | null = null;

  constructor(
    scene: Scene,
    canvas: HTMLCanvasElement,
    private readonly bounds: { halfX: number; halfZ: number },
    start: { x: number; z: number },
    private readonly tileSize: number,
    private readonly cfg: CameraConfig = APP_CONFIG.camera,
  ) {
    const cam = new ArcRotateCamera('camera', -Math.PI / 2, cfg.startBeta, cfg.startRadiusTiles * tileSize, new Vector3(start.x, 0, start.z), scene);
    // حدود آمنة: لا أقرب من مستوى الشارع، ولا أبعد من مدى الضباب أو من حد المربعات / Safe limits: no closer than street level, no farther than the fog or the tile cap
    cam.lowerRadiusLimit = cfg.minRadius;
    cam.upperRadiusLimit = Math.min(
      Math.max(bounds.halfX, bounds.halfZ) * 2 * cfg.maxRadiusFactor, cfg.fogClearance / Math.max(1e-4, scene.fogDensity), cfg.maxRadiusTiles * tileSize,
    );
    cam.lowerBetaLimit = cfg.minBeta;
    cam.upperBetaLimit = cfg.maxBeta;
    cam.wheelDeltaPercentage = 0.01;
    cam.pinchDeltaPercentage = 0.004;
    cam.panningSensibility = 40;
    cam.mapPanning = true;
    cam.angularSensibilityX = 1600;
    cam.angularSensibilityY = 1600;
    cam.minZ = 0.5;
    // مدى الرؤية أبعد من حافة البحر حتى لا يُقطع البحر البعيد / View distance beyond the sea's edge so the far sea is never clipped
    cam.maxZ = Math.max(bounds.halfX, bounds.halfZ) * 24;
    cam.inputs.removeByType('ArcRotateCameraKeyboardMoveInput');
    cam.attachControl(canvas, true);
    this.camera = cam;

    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    // أي تحكم مباشر يوقف الانتقال / Any direct control stops the glide
    for (const type of ['pointerdown', 'wheel']) canvas.addEventListener(type, () => (this.glide = null), { passive: true });
    window.addEventListener('blur', () => this.keys.clear());
    scene.onBeforeRenderObservable.add(() => this.update(scene.getEngine().getDeltaTime() / 1000));
  }

  /** تدوير أفقي بخطوة ثابتة: 1 أو -1 / Rotate horizontally by one step */
  rotate(direction: 1 | -1): void {
    this.camera.alpha += direction * this.cfg.rotateStep;
  }

  /**
   * المستوى التالي للعرض: أقرب (1) أو أبعد (-1)؛ والأبعد يتوسط أرض الدولة كلها. العجلة والأصابع تبقى حرة بين المستويات
   * The next view level: nearer (1) or farther (-1); the farthest centres on the whole nation. The wheel and pinch stay free between levels
   */
  zoom(direction: 1 | -1): void {
    const levels = this.cfg.levelsTiles.map((t) => Math.min(t * this.tileSize, this.camera.upperRadiusLimit ?? Infinity));
    const now = this.glide?.radius ?? this.camera.radius;
    const next = direction > 0 ? levels.filter((r) => r < now * 0.97).at(-1) : levels.find((r) => r > now * 1.03);
    if (next === undefined) return;
    const whole = next === levels.at(-1) && this.area;
    const { target } = this.camera;
    this.glide = { radius: next, x: whole ? (whole.minX + whole.maxX) / 2 : target.x, z: whole ? (whole.minZ + whole.maxZ) / 2 : target.z };
  }

  /** حصر مركز النظر في منطقة (حدود الدولة) / Keep the look-at point within an area (the nation's borders) */
  setArea(area: { minX: number; maxX: number; minZ: number; maxZ: number }): void {
    this.area = area;
  }

  /** نقل مركز النظر إلى نقطة على الخريطة / Move the look-at point to a map position */
  focus(x: number, z: number): void {
    this.glide = null;
    this.camera.target.x = x;
    this.camera.target.z = z;
    this.clamp();
  }

  /**
   * انتقال هادئ إلى موضع؛ shift يزيحه عن وسط الشاشة بنسبة من ارتفاعها حتى لا تغطيه بطاقة
   * A quiet glide to a place; shift moves it off the screen's centre, as a share of its height, so a card does not cover it
   */
  glideTo(x: number, z: number, radius: number, shift: { x: number; y: number }): void {
    this.glide = { radius, x, z };
    this.shift(shift, radius);
  }

  /** إزاحة ما تنظر إليه الكاميرا على الشاشة؛ صفر يعيده إلى الوسط / Offsets what the camera looks at on the screen; zero brings it back to the centre */
  shift(by: { x: number; y: number }, radius = this.camera.radius): void {
    const height = 2 * radius * Math.tan(this.camera.fov / 2);
    this.camera.targetScreenOffset.set(by.x * height, by.y * height);
  }

  /** زيارة خاطفة لموضع ثم العودة، لالتقاط صورته / A momentary visit to a place and back, to picture it */
  visit(x: number, z: number, radius: number, run: () => void): void {
    const { camera } = this;
    const before = { glide: this.glide, target: camera.target.clone(), radius: camera.radius, beta: camera.beta, offset: camera.targetScreenOffset.clone() };
    this.glide = null;
    camera.target.x = x;
    camera.target.z = z;
    camera.radius = radius;
    camera.beta = PICTURE_BETA;
    camera.targetScreenOffset.set(0, 0);
    try {
      run();
    } finally {
      this.glide = before.glide;
      camera.target.copyFrom(before.target);
      camera.radius = before.radius;
      camera.beta = before.beta;
      camera.targetScreenOffset.copyFrom(before.offset);
    }
  }

  private onKey(e: KeyboardEvent, down: boolean): void {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (down && e.code === 'KeyQ') this.rotate(-1);
    else if (down && e.code === 'KeyE') this.rotate(1);
    else if (PAN_KEYS[e.code]) down ? this.keys.add(e.code) : this.keys.delete(e.code);
  }

  /** تحريك بالمفاتيح نسبةً لاتجاه الكاميرا، ثم إبقاؤها داخل الحدود / Camera-relative key panning, then clamp */
  private update(dt: number): void {
    if (this.glide) {
      const { target } = this.camera;
      const k = 1 - Math.exp(-dt * this.cfg.glideRate);
      this.camera.radius += (this.glide.radius - this.camera.radius) * k;
      target.x += (this.glide.x - target.x) * k;
      target.z += (this.glide.z - target.z) * k;
      if (Math.abs(this.glide.radius - this.camera.radius) < 0.05) this.glide = null;
    }
    if (this.keys.size) {
      this.glide = null;
      let fx = 0;
      let fz = 0;
      for (const k of this.keys) {
        fx += PAN_KEYS[k][0];
        fz += PAN_KEYS[k][1];
      }
      const forward = this.camera.target.subtract(this.camera.position);
      forward.y = 0;
      forward.normalize();
      const right = new Vector3(forward.z, 0, -forward.x);
      const speed = this.camera.radius * this.cfg.keyPanSpeed * dt;
      this.camera.target.addInPlace(forward.scale(fz * speed)).addInPlace(right.scale(fx * speed));
    }
    this.clamp();
  }

  private clamp(): void {
    const t = this.camera.target;
    const a = this.area ?? { minX: -this.bounds.halfX, maxX: this.bounds.halfX, minZ: -this.bounds.halfZ, maxZ: this.bounds.halfZ };
    t.x = Math.min(a.maxX, Math.max(a.minX, t.x));
    t.z = Math.min(a.maxZ, Math.max(a.minZ, t.z));
    t.y = 0;
  }
}
