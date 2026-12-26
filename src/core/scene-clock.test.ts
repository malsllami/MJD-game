// اختبارات ساعة المشهد: تتقدم معروضة، وتقف في الغياب، وتستأنف / Scene clock tests: advances while shown, stops when away, resumes
import { describe, expect, it } from 'vitest';
import { FIRST_MORNING, SceneClock } from './scene-clock';

const DAY = 24;
/** يعرض اللعبة مدة بإطارات متتابعة / Show the game for a while, frame after frame */
const show = (clock: SceneClock, from: number, ms: number, frame = 50) => {
  for (let t = 0; t <= ms; t += frame) clock.tick(new Date(from + t));
};

describe('ساعة المشهد / scene clock', () => {
  it('دقيقة معروضة تساوي ساعة في يوم من 24 دقيقة / a shown minute is an hour of a 24-minute day', () => {
    const clock = new SceneClock(DAY, 0.5);
    show(clock, 1_000_000, 60_000);
    expect(clock.fraction).toBeCloseTo(0.5 + 1 / 24, 5);
  });

  it('الإغلاق ثم الفتح بعد ساعات يستأنف الوقت نفسه / closing and opening hours later resumes at the same time', () => {
    const clock = new SceneClock(DAY, 0.8);
    show(clock, 1_000_000, 10_000);
    const reopened = new SceneClock(DAY, clock.fraction);
    reopened.tick(new Date(1_000_000 + 7 * 3_600_000));
    expect(reopened.fraction).toBe(clock.fraction);
  });

  it('البقاء في الخلفية لا يقفز بالوقت، ورجوع ساعة الجهاز لا يعيده / the background does not jump time, nor does the device clock going back', () => {
    const clock = new SceneClock(DAY, 0.4);
    clock.tick(new Date(1_000_000));
    clock.tick(new Date(1_000_000 + 3 * 3_600_000));
    expect(clock.fraction).toBe(0.4);
    const before = clock.fraction;
    clock.tick(new Date(1_000_000));
    expect(clock.fraction).toBe(before);
  });

  it('منتصف الليل يبدأ يومًا جديدًا، والقيمة التالفة تبدأ من الصباح / midnight starts a new day, and a broken value starts in the morning', () => {
    const clock = new SceneClock(DAY, 0.9999);
    show(clock, 0, 1000);
    expect(clock.fraction).toBeLessThan(0.01);
    for (const bad of [null, -1, 1, 7]) expect(new SceneClock(DAY, bad).fraction).toBe(FIRST_MORNING);
  });

  it('يوم بطول صفر يتبع ساعة الجهاز كما كان / a zero-length day still follows the device clock', () => {
    const clock = new SceneClock(0, 0.1);
    expect(clock.tick(new Date(2026, 0, 1, 12, 0, 0))).toBe(0.5);
  });
});
