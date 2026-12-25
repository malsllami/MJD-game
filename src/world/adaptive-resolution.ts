// مسؤولية الملف: دقة عرض تتكيف مع الجهاز — تنخفض تدريجيًا إذا نزل معدل الإطارات عن الهدف، وتعود إلى أصلها إذا تحسّن الأداء
// File responsibility: resolution that adapts to the device — lowered step by step when the frame rate drops below target, and restored when it improves
//
// تخص المشهد ثلاثي الأبعاد وحده؛ النصوص والأزرار عناصر صفحة فتبقى حادة. / Only the 3D scene is affected; text and buttons are page elements and stay sharp.

import type { Engine } from '@babylonjs/core';

/** الهدف 30 إطارًا؛ تحت الأدنى نخفض، وفوق الأعلى نستعيد فورًا / The target is 30 FPS; below the low mark we reduce, above the high mark we restore at once */
const LOW_FPS = 28;
const HIGH_FPS = 50;
/** مدة كل قياس بالثواني، ومهلة التحميل قبل أول قياس / Each measurement's length in seconds, and the loading grace before the first */
const WINDOW = 2;
const GRACE = 8;
const STEP = 1.15;
/** أقصى تخفيض لكل بُعد عن الدقة الأصلية / The most each dimension is reduced from the original resolution */
export const MAX_REDUCTION = 1.75;
/** قياسات مستقرة قبل تجربة دقة أعلى، وأقصاها بعد تجارب فاشلة / Steady measurements before trying a higher resolution, and the most after failed tries */
const PATIENCE = 5;
const MAX_PATIENCE = 40;
/** إطار أطول من هذا توقف مؤقت (تبويب مخفي أو تحميل) فلا يُحسب / A frame longer than this is a pause (hidden tab or loading) and is ignored */
const PAUSE_MS = 400;

/**
 * يقرر التخفيض من كل قياس. بين الحدين يجرّب خطوة أعلى بعد استقرار، حتى تستعيد الأجهزة المقيدة بـ30 إطارًا دقتها؛
 * وإن فشلت التجربة تراجع وانتظر أطول
 * Decides the reduction from each measurement. Between the marks it tries one step up after a steady spell, so devices capped at 30 FPS regain
 * their resolution; if the try fails it steps back and waits longer
 */
export class ResolutionGovernor {
  reduction = 1;
  private steady = 0;
  private patience = PATIENCE;
  private trying = false;

  next(fps: number): number {
    if (fps < LOW_FPS) {
      if (this.trying) this.patience = Math.min(MAX_PATIENCE, this.patience * 2);
      this.set(Math.min(MAX_REDUCTION, this.reduction * STEP), false);
    } else if (this.reduction > 1 && (fps > HIGH_FPS || ++this.steady >= this.patience)) {
      this.set(Math.max(1, this.reduction / STEP), true);
    } else this.trying &&= this.steady < 2;
    return this.reduction;
  }

  private set(reduction: number, trying: boolean): void {
    this.reduction = reduction < 1.001 ? 1 : reduction;
    this.steady = 0;
    this.trying = trying;
  }
}

export function adaptResolution(engine: Engine): ResolutionGovernor {
  const base = engine.getHardwareScalingLevel();
  const governor = new ResolutionGovernor();
  let time = -GRACE;
  let frames = 0;
  engine.onEndFrameObservable.add(() => {
    const ms = engine.getDeltaTime();
    if (ms > PAUSE_MS) return;
    time += ms / 1000;
    if (time <= 0) return;
    frames++;
    if (time < WINDOW) return;
    const before = governor.reduction;
    const next = governor.next(frames / time);
    time = 0;
    frames = 0;
    if (next !== before) engine.setHardwareScalingLevel(base * next);
  });
  return governor;
}
