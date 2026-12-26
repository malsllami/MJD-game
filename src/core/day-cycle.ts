// مسؤولية الملف: يوم المدينة كمنطق نقي — حالة البوابة والسوق، وموضع كل عامل وقافلة عند ساعة معينة. مدخله ساعة اللعبة وحدها، ولا يقرأ
// ساعة الجهاز، ولا يمس الإنتاج أو المخزون أو الحفظ
// File responsibility: the city's day as pure logic — the gate's and market's state, and where each worker and caravan is at a given hour.
// Its only input is the game hour; it never reads the device clock and never touches production, stock or saves
//
// الأوقات بساعات اللعبة (0 إلى 24)، والمسافات بالمربعات. / Times are game hours (0 to 24); distances are tiles.

import type { WorldSettings } from './types';

/** ساعات العمل / Opening hours */
export interface DayHours {
  gateOpen: number;
  gateClose: number;
  marketOpen: number;
  marketClose: number;
}

/** مدة حركة المصراعين، وأقصى انتظار للعائدين بعد موعد الإغلاق، ومدة الدخول من فتحة الحراسة / How long the leaves swing, the longest wait for those returning after closing time, and the time to pass the wicket */
export const SWING = 0.25;
export const GRACE = 0.5;
export const WICKET = 0.12;
/** ما يحتاجه آخر عابر ليبتعد عن المصراعين / What the last one through needs to get clear of the leaves */
const CLEAR = 0.08;
/** أقصر يوم للبوابة، وآخر موعد إغلاق يتسع بعده الانتظار قبل منتصف الليل / The gate's shortest day, and the latest closing that leaves room to wait before midnight */
const SHORTEST_DAY = 4;
const LATEST_CLOSE = 23;
/** آخر دخول معتاد قبل الإغلاق، ونهاية العمل قبله، وأقصر عمل يستحق الخروج / The usual last entry before closing, the end of work before it, and the shortest work worth going out for */
const LAST_ENTRY = 0.25;
const WORK_END = 1;
const SHORTEST_WORK = 1;
/** تفريغ الحمولة في المخزن، وبدء نقل الموارد بعد فتح البوابة / Unloading at the store, and when hauling starts after the gate opens */
const UNLOAD = 0.06;
const HAUL_FROM = 2.5;
/** أقصى تأخر لخروج العامل بعد فتح البوابة / The latest a worker leaves after the gate opens */
const LAST_OUT = 2;
/** موعد خروج كل مهنة بعد فتح البوابة / When each trade goes out after the gate opens */
const TRADE_DELAY: Record<string, number> = { farmer: 0, shepherd: 0.15, herder: 0.2, carpenter: 0.45, miner: 0.85, smith: 1.15 };
const OTHER_DELAY = 0.6;
/** الفاصل بين عمال المبنى الواحد، وتفاوت كل عامل / The gap between one building's workers, and each worker's own variation */
const SLOT_GAP = 0.07;
const OWN_DELAY = 0.2;

type Hourly = Pick<WorldSettings, 'gateOpenHour' | 'gateCloseHour' | 'marketOpenHour' | 'marketCloseHour'>;

/** ساعات العمل من الشيت؛ والقيم المتعارضة تُضبط لتبقى الدورة سليمة / Opening hours from the sheet; clashing values are adjusted so the cycle stays sound */
export function dayHours(world: Hourly): DayHours {
  const gateOpen = clamp(world.gateOpenHour, 0, LATEST_CLOSE - SHORTEST_DAY);
  const gateClose = clamp(world.gateCloseHour, gateOpen + SHORTEST_DAY, LATEST_CLOSE);
  // السوق الخارجي يعمل والبوابة مفتوحة / The outer market trades while the gate is open
  const marketOpen = clamp(world.marketOpenHour, gateOpen + SWING, gateClose - 1);
  return { gateOpen, gateClose, marketOpen, marketClose: clamp(world.marketCloseHour, marketOpen + 0.5, gateClose - 0.5) };
}

/** مربعات في ساعة اللعبة من سرعة بالمربعات في الثانية؛ ويوم بطول صفر يتبع اليوم الحقيقي / Tiles per game hour from a speed in tiles per second; a zero day length follows the real day */
export function pacePerHour(tilesPerSecond: number, dayLengthMinutes: number): number {
  return tilesPerSecond * (dayLengthMinutes > 0 ? (dayLengthMinutes * 60) / 24 : 3600);
}

// ===== البوابة والسوق / The gate and the market =====

/** مفتوحة، أو إغلاق جارٍ (لا خروج جديد وانتظار العائدين)، أو مغلقة / Open, closing (nobody new goes out, those returning are awaited), or closed */
export interface GateState {
  state: 'open' | 'closing' | 'closed';
  /** انفتاح المصراعين من 0 إلى 1 / How open the leaves are, 0 to 1 */
  open: number;
}

/** البوابة عند ساعة؛ lastIn دخول آخر عائد، ولا يتحرك المصراعان قبل أن يبتعد عنهما / The gate at an hour; lastIn is when the last returner enters, and the leaves do not move until they are clear */
export function gateAt(hour: number, hours: DayHours, lastIn = 0): GateState {
  if (hour < hours.gateOpen) return { state: 'closed', open: 0 };
  if (hour < hours.gateClose) return { state: 'open', open: Math.min(1, (hour - hours.gateOpen) / SWING) };
  const shut = clamp(lastIn + CLEAR, hours.gateClose, hours.gateClose + GRACE);
  if (hour >= shut + SWING) return { state: 'closed', open: 0 };
  return { state: 'closing', open: Math.min(1, 1 - (hour - shut) / SWING) };
}

/** هل السوق مفتوح؛ order يفتح الأكشاك ويغلقها واحدًا بعد آخر / Is the market open; order opens and closes stalls one after another */
export function marketOpenAt(hour: number, hours: DayHours, order = 0): boolean {
  return hour >= hours.marketOpen + order * SLOT_GAP && hour < hours.marketClose + order * SLOT_GAP;
}

// ===== يوم العامل / A worker's day =====

/** رحلة عامل: مسافات طريقه الفعلي / A worker's trip: the distances of their real route */
export interface Trip {
  id: string;
  trade: string;
  /** ترتيبه بين عمال مبناه / Their order among the building's workers */
  slot: number;
  /** مكان العمل خارج السور / The workplace is outside the wall */
  outside: boolean;
  /** يعمل في السوق بساعاته / Works at the market, keeping its hours */
  market: boolean;
  /** ينقل إنتاج المبنى أثناء النهار / Hauls the building's output during the day */
  hauls: boolean;
  /** من المسكن إلى البوابة، ومنها إلى العمل؛ وداخل السور كلها في الثانية / Home to gate, then gate to work; inside the wall it is all in the second */
  toGate: number;
  toWork: number;
  /** العودة: من العمل إلى البوابة، ثم إلى المخزن، ثم إلى المسكن / Returning: work to gate, then to the store, then home */
  backToGate: number;
  toStore: number;
  toHome: number;
}

export interface DayPlan extends Trip {
  pace: number;
  /** بدء نقل الموارد / When hauling starts */
  haulFrom: number;
  /** الموعد النهائي لدخول المتأخر / The deadline for a latecomer to enter */
  deadline: number;
  leave: number;
  arrive: number;
  back: number;
}

/** موضع العامل: d مسافة على طريق الذهاب (out) أو طريق العودة (back، haul) / Where a worker is: d is the distance along the way out, or along the way back (back, haul) */
export type Whereabouts =
  | { at: 'home' }
  | { at: 'work' }
  | { at: 'out'; d: number }
  | { at: 'back' | 'haul'; d: number; loaded: boolean; /** يفرغ حمولته / Unloading */ resting: boolean }
  /** يدخل من فتحة الحراسة / Entering by the guards' wicket */
  | { at: 'wicket'; t: number };

/**
 * يوم عامل من طول طريقه وسرعته، أو null إن لم يتسع اليوم لذهابه وعودته قبل الإغلاق. الأبعد يبدأ العودة أولًا
 * A worker's day from their route's length and pace, or null when the day cannot fit going and returning before closing. The farther starts back first
 */
export function planDay<T extends Trip>(trip: T, hours: DayHours, pace: number): (T & DayPlan) | null {
  const { toGate, toWork, backToGate, slot } = trip;
  const deadline = hours.gateClose + GRACE;
  const spread = slot * SLOT_GAP;
  const way = (toGate + toWork) / pace;
  if (trip.market) {
    // لا يصل بائع السوق الخارجي إلى البوابة قبل انفتاحها / An outer market vendor never reaches the gate before it is open
    const leave = Math.max(0, hours.marketOpen - way - spread, trip.outside ? hours.gateOpen + SWING - toGate / pace : 0);
    return { ...trip, pace, haulFrom: hours.gateOpen + HAUL_FROM, deadline, leave, arrive: leave + way, back: Math.max(leave + way, hours.marketClose + spread) };
  }
  const delay = Math.min(LAST_OUT, (TRADE_DELAY[trip.trade] ?? OTHER_DELAY) + spread + fraction(trip.id) * OWN_DELAY);
  // يصل إلى البوابة بعد أن تنفتح تمامًا / They reach the gate once it is fully open
  const leave = Math.max(0, hours.gateOpen + SWING + delay - (trip.outside ? toGate / pace : 0));
  const arrive = leave + way;
  const home = backToGate / pace;
  // ضعف زمن الطريق قبل آخر دخول: فالأبعد يبدأ أولًا ولا يصل الجميع معًا / Twice the way before the last entry: the farther start first and they do not all arrive together
  const back = Math.min(hours.gateClose - WORK_END, hours.gateClose - LAST_ENTRY - home - Math.min(home, 1)) - spread;
  if (trip.outside && back - arrive < SHORTEST_WORK) return null;
  return { ...trip, pace, haulFrom: hours.gateOpen + HAUL_FROM, deadline, leave, arrive, back: Math.max(back, arrive) };
}

/** ساعة عبور البوابة دخولًا / When they come in through the gate */
export const gateInAt = (p: DayPlan): number => p.back + p.backToGate / p.pace;

/** موضع العامل عند ساعة / Where a worker is at an hour */
export function whereIs(p: DayPlan, hour: number): Whereabouts {
  if (hour < p.leave) return { at: 'home' };
  if (hour < p.arrive) return { at: 'out', d: (hour - p.leave) * p.pace };
  if (hour < p.back) return (p.hauls && hauling(p, hour)) || { at: 'work' };
  if (p.outside && gateInAt(p) > p.deadline && hour >= p.deadline) {
    const t = (hour - p.deadline) / WICKET;
    return t < 1 ? { at: 'wicket', t } : homeward(p, p.backToGate + (hour - p.deadline - WICKET) * p.pace);
  }
  return homeward(p, (hour - p.back) * p.pace);
}

/** بعد d من طريق العودة، مع وقفة التفريغ عند المخزن / After walking d of the way back, with the pause at the store */
function homeward(p: DayPlan, d: number): Whereabouts {
  const store = p.backToGate + p.toStore;
  if (d < store) return { at: 'back', d, loaded: true, resting: false };
  const pause = UNLOAD * p.pace;
  if (d < store + pause) return { at: 'back', d: store, loaded: true, resting: true };
  const past = d - pause;
  return past < store + p.toHome ? { at: 'back', d: past, loaded: false, resting: false } : { at: 'home' };
}

/** رحلات النقل بين العمل والمخزن: دورات كاملة فقط، فيكون في عمله عند وقت العودة / Hauling trips between work and store: whole rounds only, so they are at work when it is time to return */
function hauling(p: DayPlan, hour: number): Whereabouts | null {
  const way = (p.backToGate + p.toStore) / p.pace;
  const round = 2 * way + 2 * UNLOAD;
  const from = Math.max(p.arrive, p.haulFrom);
  const rounds = Math.floor((p.back - from) / round);
  if (way <= 0 || hour < from || hour >= from + rounds * round) return null;
  const t = (hour - from) % round;
  const store = way * p.pace;
  if (t < UNLOAD) return { at: 'haul', d: 0, loaded: true, resting: true };
  if (t < UNLOAD + way) return { at: 'haul', d: (t - UNLOAD) * p.pace, loaded: true, resting: false };
  if (t < 2 * UNLOAD + way) return { at: 'haul', d: store, loaded: true, resting: true };
  return { at: 'haul', d: Math.max(0, store - (t - 2 * UNLOAD - way) * p.pace), loaded: false, resting: false };
}

/** هل العامل خارج السور؛ ومن يدخل من فتحة الحراسة لا يُعد خارجه / Is the worker outside the wall; one entering by the wicket is not counted outside */
export function isOutside(p: DayPlan, hour: number): boolean {
  if (!p.outside) return false;
  const w = whereIs(p, hour);
  if (w.at === 'out') return w.d > p.toGate;
  return w.at === 'work' || ((w.at === 'back' || w.at === 'haul') && w.d < p.backToGate);
}

/** يعود الآن: زال مبناه أو طريقه وهو في الخارج / Heads back now: the building or road vanished while they were out */
export function recall<P extends DayPlan>(p: P, hour: number): P {
  const w = whereIs(p, hour);
  const whole = p.toGate + p.toWork;
  // من لم يتجاوز البوابة بعد يكمل إلى عمله ثم يُستدعى / Whoever has not passed the gate yet goes on, and is recalled after
  if (w.at === 'out' && (!p.outside || w.d <= p.toGate)) return p;
  const back = w.at === 'out' ? hour - Math.max(0, whole - w.d) / p.pace : w.at === 'haul' ? hour - w.d / p.pace : w.at === 'work' ? hour : p.back;
  return { ...p, arrive: Math.min(p.arrive, back), back };
}

/**
 * سجل اليوم: خطة واحدة لكل عامل. من هو في الطريق يكمل رحلته ولو تغيّرت القرية، ومن زال عمله يعود، وكل شيء يُنسى مع بداية يوم جديد
 * The day's roster: one plan per worker. Whoever is on the road finishes the trip even if the village changes, whoever lost their work returns, and all is forgotten when a new day begins
 */
export class DayRoster<P extends DayPlan = DayPlan> {
  private plans = new Map<string, P>();
  private hour = 0;
  private readonly wicket = new Set<string>();

  /** المتأخرون الذين أدخلهم الحراس اليوم، في ذاكرة المشهد فقط / Today's latecomers let in by the guards, in scene memory only */
  get latecomers(): ReadonlySet<string> {
    return this.wicket;
  }

  get all(): readonly P[] {
    return [...this.plans.values()];
  }

  /** دخول آخر عائد اليوم / When today's last returner enters */
  get lastIn(): number {
    return Math.max(0, ...this.all.filter((p) => p.outside).map(gateInAt));
  }

  sync(fresh: readonly P[], hour: number): void {
    if (hour < this.hour) {
      this.plans.clear();
      this.wicket.clear();
    }
    this.hour = hour;
    const next = new Map(fresh.map((p) => [p.id, p]));
    for (const [id, old] of this.plans) {
      const { at } = whereIs(old, hour);
      if (at === 'home') continue;
      if (at === 'out' || at === 'back' || at === 'wicket' || at === 'haul') next.set(id, next.has(id) || old.back <= hour ? old : recall(old, hour));
      else {
        const now = next.get(id);
        // خطة جديدة تجعله في الطريق وهو في عمله: يبدأ العودة الآن من موضعه / A new plan that puts them on the road while at work: they start back now, from where they are
        if (!now) next.set(id, recall(old, hour));
        else if (whereIs(now, hour).at !== 'work') next.set(id, whereIs(now, hour).at === 'haul' ? now : { ...now, arrive: Math.min(now.arrive, hour), back: hour });
      }
    }
    this.plans = next;
    for (const p of next.values()) if (p.outside && hour >= p.deadline && gateInAt(p) > p.deadline) this.wicket.add(p.id);
  }
}

// ===== القوافل / Caravans =====

/** طريق القافلة: من الخارج إلى نقطة الانتظار، ثم البوابة، ثم السوق / A caravan's route: from outside to the waiting place, then the gate, then the market */
export interface CaravanRoute {
  toWait: number;
  toGate: number;
  toMarket: number;
}

/** موضع القافلة: d مسافة على طريق الدخول، وinward اتجاهها / Where a caravan is: d is the distance along the way in, and inward its direction */
export type CaravanState = { at: 'away' } | { at: 'moving' | 'waiting' | 'trading'; d: number; inward: boolean };

/** مدة التجارة داخل المدينة، وأقصرها، ومدة الوقوف خارجها إن لم يتسع الوقت / Trading time inside, its shortest, and the stay outside when there is no time */
const TRADE = 2.2;
const SHORTEST_TRADE = 0.4;
const REST = 0.3;

/**
 * القافلة عند ساعة، وقد ظهرت عند arrives. لا تبدأ العبور إلا إن اتسع الوقت لدخولها وخروجها قبل الإغلاق، وإلا وقفت خارجًا ثم رجعت؛ ولا تتوقف بين المصراعين
 * A caravan at an hour, having appeared at arrives. It starts crossing only when there is time to enter and leave before closing; otherwise it waits outside and turns back; it never stops between the leaves
 */
export function caravanAt(hour: number, arrives: number, route: CaravanRoute, hours: DayHours, pace: number): CaravanState {
  const { toWait, toGate, toMarket } = route;
  const waitAt = arrives + toWait / pace;
  if (hour < arrives) return { at: 'away' };
  if (hour < waitAt) return { at: 'moving', d: (hour - arrives) * pace, inward: true };
  const inner = (toGate + toMarket) / pace;
  // يدخل بعد انفتاح البوابة، ويخرج منها قبل موعد إغلاقها / Enters once the gate is open and is out of it before closing time
  const enter = Math.max(waitAt + REST, hours.gateOpen + SWING);
  const lastLeave = hours.gateClose - CLEAR - inner;
  const leave = Math.min(enter + inner + TRADE, lastLeave);
  const enters = leave - (enter + inner) >= SHORTEST_TRADE;
  const outFrom = enters ? leave + inner : waitAt + 2 * REST;
  if (hour >= outFrom) {
    const d = toWait - (hour - outFrom) * pace;
    return d > 0 ? { at: 'moving', d, inward: false } : { at: 'away' };
  }
  if (!enters || hour < enter) return { at: 'waiting', d: toWait, inward: true };
  if (hour < enter + inner) return { at: 'moving', d: toWait + (hour - enter) * pace, inward: true };
  if (hour < leave) return { at: 'trading', d: toWait + toGate + toMarket, inward: true };
  return { at: 'moving', d: toWait + toGate + toMarket - (hour - leave) * pace, inward: false };
}

// ===== توزيع الشخصيات / Casting =====

/** يملأ الحد من المجموعات بترتيب أولويتها، فتُخفّض الأقل أولوية عند الامتلاء / Fills the limit from groups in priority order, so the least important shrink first */
export function castWithin<T>(groups: readonly (readonly T[])[], max: number): T[] {
  return groups.flat().slice(0, Math.max(0, max));
}

const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

/** رقم ثابت من 0 إلى 1 لكل معرف / A stable number from 0 to 1 per id */
function fraction(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}
