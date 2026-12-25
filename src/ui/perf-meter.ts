// مسؤولية الملف: عدّاد أداء للتجربة على الجوال الحقيقي، يظهر فقط عند فتح اللعبة بـ ‎?perf — الإطارات، وأبطأ إطار، ودقة العرض
// File responsibility: a performance meter for trying the game on a real phone, shown only when it is opened with ?perf — frame rate, slowest frames and render resolution

import type { Engine } from '@babylonjs/core';

const REFRESH_MS = 1000;

export function showPerfMeter(engine: Engine, reduction: () => number): void {
  const box = document.createElement('output');
  box.dir = 'ltr';
  box.style.cssText = 'position:fixed;left:8px;top:50%;z-index:99;padding:6px 10px;border-radius:10px;background:rgb(0 0 0 / .7);color:#fff;font:700 12px/1.5 monospace;white-space:pre;pointer-events:none';
  document.body.append(box);
  let times: number[] = [];
  let lowest = Infinity;
  let last = performance.now();
  engine.onEndFrameObservable.add(() => {
    times.push(engine.getDeltaTime());
    const now = performance.now();
    if (now - last < REFRESH_MS) return;
    const fps = (times.length * 1000) / (now - last);
    // الثواني العشر الأولى تحميل فلا تدخل في الأدنى / The first ten seconds are loading, so they never count as the lowest
    if (now > 10_000) lowest = Math.min(lowest, fps);
    const slow = times.sort((a, b) => a - b)[Math.floor(times.length * 0.95)];
    box.textContent = `FPS ${fps.toFixed(0)}  min ${Number.isFinite(lowest) ? lowest.toFixed(0) : '-'}\n95% ${slow.toFixed(0)} ms\n${engine.getRenderWidth()}x${engine.getRenderHeight()} (${Math.round(100 / reduction())}%)`;
    times = [];
    last = now;
  });
}
