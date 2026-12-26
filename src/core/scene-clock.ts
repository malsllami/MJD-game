// مسؤولية الملف: ساعة المشهد كمنطق نقي — ليل المدينة ونهارها يتقدمان واللعبة معروضة فقط، ويستأنفان من حيث توقفا. لا علاقة لها بالإنتاج أو البناء
// File responsibility: the scene's clock as pure logic — the city's day and night advance only while the game is shown and resume where they stopped.
// It has nothing to do with production or construction

/** بداية أول يوم: السابعة وبضع دقائق صباحًا، بعد فتح البوابة / The first day's start: a little past seven, after the gate opens */
export const FIRST_MORNING = 0.3;
/** أطول قفزة بين إطارين تُحسب؛ ما فوقها غياب (لعبة مغلقة أو في الخلفية) / The longest gap between two frames that counts; anything beyond is absence (closed or in the background) */
const LONGEST_FRAME_MS = 2000;
const DAY_SECONDS = 86_400;

export class SceneClock {
  private last: number | null = null;
  private current: number;

  /** dayLengthMinutes مدة اليوم بالدقائق، وصفر يتبع ساعة الجهاز؛ saved آخر وقت محفوظ / The day's length in minutes, zero following the device clock; saved is the last stored time */
  constructor(private readonly dayLengthMinutes: number, saved: number | null = null) {
    this.current = saved !== null && saved >= 0 && saved < 1 ? saved : FIRST_MORNING;
  }

  /** جزء اليوم: 0 منتصف الليل، 0.5 الظهر / Day fraction: 0 midnight, .5 noon */
  get fraction(): number {
    return this.current;
  }

  /** يبدأ صباح مدينة جديدة / Start a new city's morning */
  restart(): void {
    this.current = FIRST_MORNING;
  }

  /** يتقدم مع كل إطار معروض / Advances with every shown frame */
  tick(now: Date): number {
    if (this.dayLengthMinutes <= 0) {
      this.current = (now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()) / DAY_SECONDS;
      return this.current;
    }
    const time = now.getTime();
    const gap = this.last === null ? 0 : time - this.last;
    const passed = gap > 0 && gap <= LONGEST_FRAME_MS ? gap : 0;
    this.last = time;
    this.current = (this.current + passed / (this.dayLengthMinutes * 60_000)) % 1;
    return this.current;
  }
}
