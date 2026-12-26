// مسؤولية الملف: اختبار يوم المدينة — البوابة والعودة قبل الإغلاق والمتأخر والقوافل، وتكرار الدورة ثلاثة أيام على قرية حقيقية دون أثر على الاقتصاد
// File responsibility: tests the city's day — the gate, returning before closing, latecomers and caravans, and three repeated days on a real village with no effect on the economy

import { describe, expect, it } from 'vitest';
import { seedDefinitions } from '../test/gas-harness';
import { commutes, crossingOf } from './commute';
import {
  caravanAt, castWithin, dayHours, DayRoster, gateAt, gateInAt, GRACE, isOutside, marketOpenAt, pacePerHour, planDay, recall, SWING, whereIs, WICKET, type DayPlan, type Trip,
} from './day-cycle';
import { advance, createInitialState, staffingAt, tileKey } from './economy';
import { enclosedTiles } from './outskirts';
import { suggestStartSites } from './start-sites';
import type { GameState } from './types';
import { generateWorld } from './world-gen';

const defs = seedDefinitions();
const hours = dayHours(defs.world);
const PACE = pacePerHour(0.32, defs.world.dayLengthMinutes);
const T0 = 1_000_000;
const world = generateWorld(defs.world, defs.terrain, defs.deposits);
const village = createInitialState(defs, world, suggestStartSites(world, defs)[0], T0);
/** الاقتصاد مستقر: سكان في مساكنهم وعمال في مبانيهم / A settled economy: residents in homes and workers at buildings */
const settled = advance(village, defs, world, T0 + 5 * 60_000);
const NOW = settled.lastTick;

const trip = (over: Partial<Trip> = {}): Trip => ({ id: 'f:0', trade: 'farmer', slot: 0, outside: true, market: false, hauls: false, toGate: 5, toWork: 4, backToGate: 4, toStore: 3, toHome: 3, ...over });
const plan = (over: Partial<Trip> = {}): DayPlan => planDay(trip(over), hours, PACE)!;
const plansOf = (state: GameState): DayPlan[] => commutes(state, defs, NOW).flatMap((c) => planDay(c, hours, PACE) ?? []);
const range = (from: number, to: number, step: number) => Array.from({ length: Math.ceil((to - from) / step) }, (_, i) => from + i * step);

describe('ساعات الشيت', () => {
  it('القيم الأصلية كما هي، والمتعارضة تُضبط', () => {
    expect(hours).toEqual({ gateOpen: 5.5, gateClose: 18.5, marketOpen: 6.5, marketClose: 17.5 });
    const odd = dayHours({ gateOpenHour: 20, gateCloseHour: 3, marketOpenHour: -4, marketCloseHour: 40 });
    expect(odd.gateClose).toBeGreaterThan(odd.gateOpen);
    expect(odd.marketOpen).toBeGreaterThan(odd.gateOpen);
    expect(odd.marketClose).toBeLessThan(odd.gateClose);
    expect(odd.gateClose + GRACE + SWING + WICKET).toBeLessThan(24);
  });

  it('ساعات أخرى تحرك اليوم كله معها', () => {
    const late = dayHours({ gateOpenHour: 8, gateCloseHour: 21, marketOpenHour: 9, marketCloseHour: 20 });
    const p = planDay(trip(), late, PACE)!;
    expect(gateAt(7, late).state).toBe('closed');
    expect(p.leave + p.toGate / PACE).toBeGreaterThanOrEqual(8);
    expect(gateInAt(p)).toBeLessThan(21);
  });
});

describe('البوابة', () => {
  it.each([[5, 'closed', 0], [5.75, 'open', 1], [6.5, 'open', 1], [12, 'open', 1], [23, 'closed', 0], [0, 'closed', 0]] as const)('عند %f: %s', (hour, state, open) => {
    expect(gateAt(hour, hours, 18)).toEqual({ state, open });
  });

  it('تنتظر آخر عائد مفتوحة، ثم تغلق، ولا تتجاوز الموعد النهائي', () => {
    expect(gateAt(18.7, hours, 18.8)).toEqual({ state: 'closing', open: 1 });
    expect(gateAt(18.8, hours, 18.8).open).toBe(1);
    expect(gateAt(18.9 + SWING, hours, 18.8).state).toBe('closed');
    expect(gateAt(19, hours, 21).open).toBe(1);
    expect(gateAt(19 + SWING, hours, 21).state).toBe('closed');
    // بلا أحد في الخارج تبدأ الإغلاق فورًا / With nobody outside it starts at once
    expect(gateAt(18.5 + SWING, hours, 0).state).toBe('closed');
  });

  it('السوق يفتح ويغلق كشكًا بعد كشك', () => {
    expect(marketOpenAt(6.5, hours)).toBe(true);
    expect(marketOpenAt(6.5, hours, 3)).toBe(false);
    expect(marketOpenAt(17.5, hours)).toBe(false);
    expect(marketOpenAt(23, hours, 5)).toBe(false);
  });
});

describe('العودة قبل الإغلاق', () => {
  it('الأبعد يبدأ العودة أولًا ويدخل الجميع قبل الإغلاق', () => {
    const far = [3, 8, 14, 20].map((d) => plan({ toWork: d, backToGate: d }));
    far.forEach((p, i) => {
      expect(gateInAt(p)).toBeLessThanOrEqual(hours.gateClose);
      if (i) expect(p.back).toBeLessThan(far[i - 1].back);
    });
  });

  it('من لا يتسع يومه لا يخرج', () => {
    expect(planDay(trip({ toWork: 130, backToGate: 130 }), hours, PACE)).toBeNull();
  });

  it('المتأخر ينتقل عند 19:00 إلى فتحة الحراسة ولا يُعد في الخارج، ثم يصل بيته', () => {
    const p = recall(plan({ toWork: 18, backToGate: 18 }), 12);
    const late: DayPlan = { ...p, back: 18.4 };
    expect(gateInAt(late)).toBeGreaterThan(late.deadline);
    expect(isOutside(late, 18.9)).toBe(true);
    expect(whereIs(late, 19.05).at).toBe('wicket');
    for (const h of range(19, 24, 0.01)) expect(isOutside(late, h)).toBe(false);
    expect(whereIs(late, 23).at).toBe('home');
    const roster = new DayRoster();
    roster.sync([late], 18.9);
    expect(roster.latecomers.size).toBe(0);
    roster.sync([late], 19.05);
    expect([...roster.latecomers]).toEqual([late.id]);
    roster.sync([plan()], 0.1);
    expect(roster.latecomers.size).toBe(0);
  });

  it('زوال المبنى أو الطريق يعيده من موضعه دون قفزة', () => {
    const p = plan({ toWork: 12, backToGate: 12 });
    for (const [h, name] of [[p.leave + (p.toGate + 6) / PACE, 'out'], [12, 'work']] as const) {
      const roster = new DayRoster();
      roster.sync([p], h);
      expect(whereIs(p, h).at).toBe(name);
      roster.sync([], h);
      const [r] = roster.all;
      const w = whereIs(r, h + 1e-6);
      expect(w.at).toBe('back');
      const travelled = name === 'out' ? 6 : 12;
      if (w.at === 'back') expect(12 - w.d).toBeCloseTo(travelled, 2);
      // يصل بيته ثم يُنسى / They get home, then are forgotten
      roster.sync([], 22);
      expect(roster.all).toEqual([]);
    }
  });

  it('ناقل المورد يعود إلى عمله قبل وقت العودة', () => {
    const p = plan({ hauls: true });
    const seen = new Set(range(p.arrive, p.back, 0.01).map((h) => whereIs(p, h).at));
    expect(seen).toEqual(new Set(['work', 'haul']));
    expect(whereIs(p, p.back - 1e-6).at).toBe('work');
  });
});

describe('القوافل', () => {
  const route = { toWait: 3, toGate: 2, toMarket: 6 };
  const pace = pacePerHour(0.22, defs.world.dayLengthMinutes);
  const inGate = (s: ReturnType<typeof caravanAt>) => s.at !== 'away' && s.d > route.toWait + route.toGate - 0.4 && s.d < route.toWait + route.toGate + 0.4;

  it('لا تكون بين المصراعين إلا والبوابة مفتوحة تمامًا، ولا تتوقف بينهما', () => {
    for (const arrives of range(0, 24, 0.5)) {
      for (const h of range(0, 24, 0.01)) {
        const s = caravanAt(h, arrives, route, hours, pace);
        if (!inGate(s)) continue;
        expect(gateAt(h, hours).open, `arrives ${arrives} at ${h}`).toBe(1);
        expect(s.at).toBe('moving');
      }
    }
  });

  it('قبيل الإغلاق تنتظر خارجًا ثم ترجع، ونهارًا تدخل وتتاجر', () => {
    const states = (arrives: number) => new Set(range(arrives, 24, 0.02).map((h) => caravanAt(h, arrives, route, hours, pace).at));
    expect(states(17.8)).toEqual(new Set(['moving', 'waiting', 'away']));
    expect(states(8).has('trading')).toBe(true);
  });

  it('تتحرك بلا قفزات', () => {
    let last: number | null = null;
    for (const h of range(8, 24, 0.01)) {
      const s = caravanAt(h, 8, route, hours, pace);
      if (s.at === 'away') { last = null; continue; }
      if (last !== null) expect(Math.abs(s.d - last)).toBeLessThan(pace * 0.011);
      last = s.d;
    }
  });
});

it('حد الشخصيات يخفّض الأقل أولوية أولًا', () => {
  const groups = [Array(10).fill('w'), Array(4).fill('g'), Array(5).fill('t'), Array(9).fill('p')];
  expect(castWithin(groups, 20)).toHaveLength(20);
  expect(castWithin(groups, 20).filter((r) => r === 'p')).toHaveLength(1);
  expect(castWithin(groups, 12).join('')).toBe('wwwwwwwwwwgg');
});

describe('رحلات القرية الفعلية', () => {
  const inside = enclosedTiles(settled, defs);

  it('عمال بعددهم الفعلي فقط، ومن يعمل خارج السور يعبر بوابته', () => {
    const list = commutes(settled, defs, NOW);
    const crew = staffingAt(settled, defs, NOW);
    expect(list.some((c) => c.outside)).toBe(true);
    for (const b of settled.buildings) expect(list.filter((c) => c.buildingUid === b.uid).length).toBeLessThanOrEqual(Math.ceil(crew.get(b.uid)?.assigned ?? 0));
    for (const c of list.filter((q) => q.outside)) {
      expect(inside.has(tileKey(c.work.x, c.work.z))).toBe(false);
      expect(crossingOf(c.out, inside)).toBeGreaterThanOrEqual(0);
      expect(c.out.length - 1 + 1).toBeCloseTo(c.toGate + c.toWork);
      expect(c.back.length - 0.5).toBeCloseTo(c.backToGate + c.toStore);
    }
  });

  it('بلا سكان لا عامل، وبلا طرق لا أحد في الخارج، وبلا مسكن يبدأ من نقطة التجمع', () => {
    const empty = { ...settled, population: 0, buildings: settled.buildings.map((b) => ({ ...b, residents: 0 })) };
    expect(commutes(empty, defs, NOW)).toEqual([]);
    expect(commutes({ ...settled, roads: [] }, defs, NOW).filter((c) => c.outside)).toEqual([]);
    const only = commutes(settled, defs, NOW);
    expect(only.every((c) => inside.has(tileKey(c.home.x, c.home.z)))).toBe(true);
  });

  it('بلا سور لا أحد خارجه ولا أحد يُمنع', () => {
    const open = commutes({ ...settled, walls: [] }, defs, NOW);
    expect(open.length).toBeGreaterThan(0);
    expect(open.every((c) => !c.outside)).toBe(true);
  });

  it('لا أحد خارج السور بعد إغلاق البوابة أو قبل فتحها، ولا بين مصراعين يتحركان', () => {
    const plans = plansOf(settled);
    const lastIn = Math.max(...plans.filter((p) => p.outside).map(gateInAt));
    for (const h of range(0, 24, 0.01)) {
      const gate = gateAt(h, hours, lastIn);
      if (gate.open < 1) expect(plans.filter((p) => isOutside(p, h)), `at ${h}`).toEqual([]);
    }
  });

  it('الخروج موزع لا دفعة واحدة', () => {
    const outs = plansOf(settled).filter((p) => p.outside).map((p) => p.leave + p.toGate / p.pace).sort((a, b) => a - b);
    expect(outs.at(-1)! - outs[0]).toBeGreaterThan(0.5);
    for (const t of outs) expect(outs.filter((o) => Math.abs(o - t) < 0.03).length).toBeLessThanOrEqual(3);
  });
});

describe('اختبار تكرار الدورة لثلاثة أيام متتالية', () => {
  /** عبور كل عامل والبوابة، من سلسلة ساعات متتابعة / Each worker's and the gate's crossings over a run of hours */
  const run = (steps: number[]) => {
    const fresh = plansOf(settled);
    const roster = new DayRoster();
    const days = [0, 1, 2].map(() => ({ out: new Map<string, number>(), in: new Map<string, number>(), left: new Map<string, number>(), home: new Map<string, number>(), opened: 0, closed: 0, cast: 0, dawn: '' }));
    let state = settled;
    let before = new Map<string, boolean>();
    let away = new Set<string>();
    const count = (m: Map<string, number>, id: string) => m.set(id, (m.get(id) ?? 0) + 1);
    let open = false;
    const dayMs = defs.world.dayLengthMinutes * 60_000;
    for (const t of steps) {
      const day = days[Math.floor(t / 24)];
      const hour = t % 24;
      state = advance(state, defs, world, NOW + (t / 24) * dayMs);
      roster.sync(fresh, hour);
      const outside = new Map(roster.all.map((p) => [p.id, isOutside(p, hour)]));
      for (const [id, now] of outside) {
        if (now && !before.get(id)) count(day.out, id);
        if (!now && before.get(id)) count(day.in, id);
      }
      before = outside;
      const gone = new Set(roster.all.filter((p) => whereIs(p, hour).at !== 'home').map((p) => p.id));
      for (const id of gone) if (!away.has(id)) count(day.left, id);
      for (const id of away) if (!gone.has(id)) count(day.home, id);
      away = gone;
      const gate = gateAt(hour, hours, roster.lastIn).state !== 'closed';
      if (gate && !open) day.opened++;
      if (!gate && open) day.closed++;
      open = gate;
      if (!day.dawn) day.dawn = JSON.stringify(roster.all);
      day.cast = roster.all.length;
    }
    return { days, state };
  };

  it.each([['خطوات صغيرة', 0.02], ['خطوات متقطعة كأن اللعبة أُغلقت وفُتحت', 1.7]])('%s', { timeout: 20_000 }, (_, step) => {
    const steps = range(0.01, 72, step);
    const { days, state } = run(steps);
    const everyone = plansOf(settled).map((p) => p.id).sort();
    // ناقل الموارد يعبر البوابة ذهابًا وإيابًا أثناء عمله / A hauler crosses the gate back and forth as part of the work
    const haulers = new Set(plansOf(settled).filter((p) => p.hauls).map((p) => p.id));
    const outsiders = plansOf(settled).filter((p) => p.outside).map((p) => p.id).sort();
    expect(outsiders.length).toBeGreaterThan(3);
    for (const day of days) {
      expect([...day.out.keys()].sort()).toEqual(outsiders);
      expect([...day.in.keys()].sort()).toEqual(outsiders);
      for (const m of [day.left, day.home]) {
        expect([...m.keys()].sort()).toEqual(everyone);
        expect([...m.values()].every((n) => n === 1)).toBe(true);
      }
      for (const m of [day.out, day.in]) expect([...m].filter(([id, n]) => n !== 1 && !haulers.has(id))).toEqual([]);
      expect([day.opened, day.closed]).toEqual([1, 1]);
      expect(day.cast).toBe(days[0].cast);
      expect(day.dawn).toBe(days[0].dawn);
    }
    // الاقتصاد بلا الدورة، بالخطوات نفسها، يصل إلى الحالة نفسها / The economy without the cycle, in the same steps, ends in the same state
    let plain = settled;
    for (const t of steps) plain = advance(plain, defs, world, NOW + (t / 24) * defs.world.dayLengthMinutes * 60_000);
    expect(state).toEqual(plain);
  });
});
