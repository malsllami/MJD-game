// مسؤولية الملف: القرارات المعتمدة كمنطق نقي — حجز مواردها فوق الاحتياطي، ثم بدؤها وتقدمها واكتمالها وسجلها
// المحجوز يخرج من المخزون ويبقى للقرار وحده، ويعود كاملًا إن أُلغي
// File responsibility: approved decisions as pure logic — reserving their resources above the reserve, then starting, progressing, completing and logging them.
// What is held leaves the stock and belongs to the decision alone, and returns in full when cancelled

import { adviceFor, roadFor, type Advice } from './advice';
import { checkRecruit, recruit } from './army';
import { checkDeal, checkScout, sendDeal, sendScout } from './caravans';
import { autoRoadPath, buildingStatus, capacityAt, hasBarracks, hasSchool, placeRoadPath, soldierBedsNow, tradesNow, type Check } from './economy';
import { checkBuildingUpgrade, checkUpgrade, upgradeBuilding, upgradeGovernment } from './progression';
import { buildPost, checkPost } from './raids';
import { realmOf, villageById } from './realm';
import { checkTraining, startTraining } from './training';
import type { Council, Decision, GameDefinitions, GameState, World } from './types';
import { checkWallUpgrade, strengthenWall } from './wall-strength';

type Amounts = Record<string, number>;
export type Phase = 'waiting' | 'reserved' | 'running' | 'done' | 'cancelled';
const LOG_SIZE = 30;
/** أعلى احتياطي يختاره اللاعب / The highest reserve the player may choose */
export const MOST_RESERVE = 60;

export const councilOf = (state: GameState): Council => state.council ?? { active: [], log: [] };
export const reserveOf = (state: GameState, defs: GameDefinitions): number => councilOf(state).reserve ?? defs.world.councilReservePercent;
const withCouncil = (state: GameState, change: Partial<Council>): GameState => ({ ...state, council: { ...councilOf(state), ...change } });

export const phaseOf = (d: Decision): Phase => (d.cancelled ? 'cancelled' : d.doneAt ? 'done' : d.startedAt ? 'running' : d.held ? 'reserved' : 'waiting');

/** ما يُنجز من القرار من 0 إلى 1 / How much of the decision is done, 0 to 1 */
export function progressOf(d: Decision, state: GameState, now: number): number {
  if (d.doneAt) return 1;
  if (!d.startedAt) return 0;
  const trip = d.link && realmOf(state).trips.find((t) => t.id === d.link);
  if (trip) return Math.min(1, (now - trip.departs) / Math.max(1, trip.returns - trip.departs));
  const goal = goalOf(d);
  const span = (end: number) => Math.min(1, Math.max(0, (now - d.startedAt!) / Math.max(1, end - d.startedAt!)));
  return d.ends.length ? d.ends.reduce((sum, end) => sum + span(end), 0) / Math.max(goal, d.ends.length) : 0;
}

export const goalOf = (d: Decision): number => (d.action.kind === 'recruit' || d.action.kind === 'train' ? d.action.count : 1);
export const finishedOf = (d: Decision, now: number): number => d.ends.filter((e) => e <= now).length;

const sum = (a: Amounts, b: Amounts, sign = 1): Amounts => {
  const out = { ...a };
  for (const [id, n] of Object.entries(b)) out[id] = (out[id] ?? 0) + sign * n;
  return out;
};

/** المحجوز لكل القرارات / Held for all decisions */
export const heldNow = (state: GameState): Amounts => councilOf(state).active.reduce((all, d) => sum(all, d.held ?? {}), {} as Amounts);

/** احتياطي كل مورد بالكمية / Each resource's reserve as an amount */
export function reserveAmounts(state: GameState, defs: GameDefinitions, now: number): Amounts {
  const caps = capacityAt(state, defs, now);
  const share = reserveOf(state, defs) / 100;
  return Object.fromEntries(defs.resources.map((r) => [r.id, Number.isFinite(caps[r.id]) ? Math.floor(caps[r.id] * share) : 0]));
}

/** اعتماد توصية / Approve a recommendation */
export function checkApprove(state: GameState, advice: Advice): Check {
  if (!advice.action) return { ok: false, reason: advice.remedy };
  if (councilOf(state).active.some((d) => d.advice === advice.id)) return { ok: false, reason: 'هذا القرار قيد التنفيذ' };
  return { ok: true };
}

export function approve(state: GameState, advice: Advice, now: number, id: string): GameState {
  const decision: Decision = { id, advice: advice.id, advisor: advice.advisor, title: advice.title, action: advice.action!, cost: advice.cost, approvedAt: now, ends: [] };
  return withCouncil(state, { active: [...councilOf(state).active, decision] });
}

export const setReserve = (state: GameState, percent: number): GameState => withCouncil(state, { reserve: Math.min(MOST_RESERVE, Math.max(0, Math.round(percent))) });

/** إلغاء ما لم يبدأ، وإعادة محجوزه / Cancel what has not started, returning what it holds */
export function cancel(state: GameState, id: string, now: number): GameState {
  const council = councilOf(state);
  const d = council.active.find((x) => x.id === id);
  if (!d || d.startedAt) return state;
  const { held, note: _, ...rest } = d;
  return {
    ...state, resources: sum(state.resources, held ?? {}),
    council: { ...council, active: council.active.filter((x) => x !== d), log: [{ ...rest, cancelled: true, doneAt: now }, ...council.log].slice(0, LOG_SIZE) },
  };
}

// ===== التنفيذ / Carrying out =====

interface Step { state: GameState; begun: boolean; ends?: number[]; link?: string; note?: string }
const wait = (state: GameState, check: Check): Step => ({ state, begun: false, note: check.ok ? undefined : check.reason });

/** خطوة تنفيذ واحدة بموارد القرار / One step of carrying a decision out, on its own resources */
function carryOut(state: GameState, defs: GameDefinitions, world: World, d: Decision, now: number, uid: () => string): Step {
  const a = d.action;
  if (a.kind === 'recruit' || a.kind === 'train') {
    let current = state;
    const ends: number[] = [];
    let blocked: Check = { ok: true };
    while (d.ends.length + ends.length < a.count) {
      const pool = tradesNow(current, defs, now);
      blocked = a.kind === 'train' ? checkTraining(defs, current, pool, a.profession)
        : checkRecruit(defs, current, a.type, { labourers: pool[defs.world.publicTrade] ?? 0, beds: soldierBedsNow(current, defs, now), barracks: hasBarracks(current, defs, now) });
      if (!blocked.ok) break;
      const next = a.kind === 'train' ? startTraining(current, defs, a.profession, hasSchool(current, defs, now), now) : recruit(current, defs, a.type, now);
      const queue = a.kind === 'train' ? next.training : next.recruits;
      if (next === current || !queue?.length) break;
      ends.push(queue[queue.length - 1].completesAt);
      current = next;
    }
    return { state: current, begun: ends.length > 0, ends, note: blocked.ok ? undefined : blocked.reason };
  }
  if (a.kind === 'upgrade') {
    const check = checkBuildingUpgrade(defs, state, a.uid, now);
    if (!check.ok) return wait(state, check);
    const next = upgradeBuilding(state, defs, a.uid, now);
    return { state: next, begun: true, link: a.uid, ends: [next.buildings.find((b) => b.uid === a.uid)?.upgradeCompletesAt ?? now] };
  }
  if (a.kind === 'strengthen') {
    const check = checkWallUpgrade(defs, state, now);
    if (!check.ok) return wait(state, check);
    const next = strengthenWall(defs, state, now);
    return { state: next, begun: true, ends: [next.wallStrength!.completesAt] };
  }
  if (a.kind === 'government') {
    const check = checkUpgrade(defs, state, now);
    return check.ok ? { state: upgradeGovernment(state, defs, world), begun: true, ends: [now] } : wait(state, check);
  }
  if (a.kind === 'connect') {
    const road = roadFor(state, defs, now);
    let current = state;
    const cut = a.uids.map((u) => state.buildings.find((b) => b.uid === u)).filter((b) => b && buildingStatus(b, state, defs, now).kind === 'disconnected');
    if (!road) return wait(state, { ok: false, reason: 'لا طريق مفتوح للبناء بعد' });
    if (!cut.length) return { state, begun: true, ends: [now] };
    const before = new Set(state.roads.map((r) => r.uid));
    let reason = 'لا مسار صالح يصلها الآن';
    for (const b of cut) {
      const path = autoRoadPath(defs, world, current, road, b!, now);
      if (!path?.length) continue;
      const laid = placeRoadPath(current, defs, world, road, path, now, uid);
      if (laid.stoppedBy) reason = laid.stoppedBy;
      else current = laid.state;
    }
    const ends = current.roads.filter((r) => !before.has(r.uid)).map((r) => r.completesAt);
    return ends.length ? { state: current, begun: true, ends: [Math.max(...ends)] } : wait(state, { ok: false, reason });
  }
  if (a.kind === 'build') return { state, begun: false, note: 'اختر موقع البناء' };
  const village = villageById(defs, a.village);
  if (!village) return wait(state, { ok: false, reason: 'القرية غير معروفة' });
  if (a.kind === 'post') {
    const check = checkPost(state, defs, a.village);
    return check.ok ? { state: buildPost(state, defs, a.village), begun: true, ends: [now] } : wait(state, check);
  }
  const link = uid();
  const check = a.kind === 'scout' ? checkScout(defs, state, village) : checkDeal(defs, state, village, a.deal, a.resource, a.amount);
  if (!check.ok) return wait(state, check);
  return { state: a.kind === 'scout' ? sendScout(state, defs, village, now, link) : sendDeal(state, defs, village, a.deal, a.resource, a.amount, now, link), begun: true, link };
}

/** يعيد المحجوز إلى المخزون مؤقتًا ليدفع به القرار / Returns what is held to the stock for a moment, so the decision pays with it */
const lend = (state: GameState, held: Amounts): GameState => ({ ...state, resources: sum(state.resources, held) });
/** ما بقي من المحجوز بعد الدفع، والمخزون بلا هذا الباقي / What is left of the hold after paying, and the stock without it */
function settle(before: GameState, after: GameState, held: Amounts): { state: GameState; held: Amounts } {
  const left = Object.fromEntries(Object.entries(held).map(([id, n]) => [id, Math.max(0, n - Math.max(0, (before.resources[id] ?? 0) - (after.resources[id] ?? 0)))]));
  return { state: { ...after, resources: sum(after.resources, left, -1) }, held: left };
}

function reserve(state: GameState, defs: GameDefinitions, d: Decision, now: number): { state: GameState; decision: Decision } {
  const floor = reserveAmounts(state, defs, now);
  const short = Object.entries(d.cost).filter(([id, n]) => (state.resources[id] ?? 0) - n < (floor[id] ?? 0)).map(([id]) => defs.resources.find((r) => r.id === id)?.name ?? id);
  if (short.length) return { state, decision: { ...d, note: `ينتظر حتى يزيد ${short.join(' و')} فوق الاحتياطي` } };
  return { state: { ...state, resources: sum(state.resources, d.cost, -1) }, decision: { ...d, held: { ...d.cost }, reservedAt: now, note: undefined } };
}

/** هل اكتمل ما بدأ؟ / Has what started finished? */
function finishedAt(state: GameState, d: Decision, now: number): number | null {
  const a = d.action;
  if (!d.startedAt) return null;
  if (a.kind === 'deal' || a.kind === 'scout') return realmOf(state).trips.some((t) => t.id === d.link) ? null : now;
  if (a.kind === 'build') {
    const b = state.buildings.find((x) => x.uid === d.link);
    return !b ? now : b.completesAt <= now ? b.completesAt : null;
  }
  const last = Math.max(...d.ends);
  return d.ends.length >= goalOf(d) && last <= now ? last : null;
}

/** تقدم كل القرارات حتى الآن، الأقدم اعتمادًا أولًا / Every decision's progress up to now, the earliest approved first */
export function advanceDecisions(state: GameState, defs: GameDefinitions, world: World, now: number, uid: () => string): { state: GameState; done: Decision[] } {
  if (!state.council?.active.length) return { state, done: [] };
  let current = state;
  const active: Decision[] = [];
  const done: Decision[] = [];
  for (const saved of state.council.active) {
    let d = saved;
    if (!d.held && !d.startedAt) ({ state: current, decision: d } = reserve(current, defs, d, now));
    if (d.held && d.ends.length < goalOf(d) && !(d.startedAt && d.link)) {
      const lent = lend(current, d.held);
      const step = carryOut(lent, defs, world, d, now, uid);
      const { state: paid, held } = settle(lent, step.state, d.held);
      current = paid;
      d = { ...d, held, ends: [...d.ends, ...(step.ends ?? [])], note: step.note, ...(step.link && { link: step.link }), ...(step.begun && !d.startedAt && { startedAt: now }) };
    }
    const at = finishedAt(current, d, now);
    if (at === null) {
      active.push(d);
      continue;
    }
    const { held, note: _, ...rest } = d;
    current = lend(current, held ?? {});
    done.push({ ...rest, doneAt: at });
  }
  if (done.length) {
    const left = new Set(adviceFor(current, defs, now).map((a) => a.id));
    for (const d of done) d.solved = !left.has(d.advice);
  }
  const council = councilOf(current);
  return { state: { ...current, council: { ...council, active, log: [...[...done].reverse(), ...council.log].slice(0, LOG_SIZE) } }, done };
}

// ===== البناء بموقع يختاره اللاعب / Building where the player chooses =====

const siteWanted = (state: GameState, building: string): Decision | undefined => councilOf(state).active.find((d) => d.action.kind === 'build' && d.action.building === building && d.held && !d.link);

/** الحالة ومعها ما حُجز لهذا المبنى / The state with what was held for this building */
export const fundedFor = (state: GameState, building: string): GameState => {
  const d = siteWanted(state, building);
  return d ? lend(state, d.held!) : state;
};

/** يربط المبنى الموضوع بقراره بعد دفعه من المحجوز / Ties the placed building to its decision after paying from the hold */
export function siteChosen(before: GameState, after: GameState, building: string, uid: string, now: number): GameState {
  const d = siteWanted(before, building);
  if (!d) return after;
  const { state, held } = settle(lend(before, d.held!), after, d.held!);
  const placed = after.buildings.find((b) => b.uid === uid);
  return withCouncil(state, { active: councilOf(before).active.map((x) => (x.id === d.id ? { ...x, held, link: uid, startedAt: now, note: undefined, ends: [placed?.completesAt ?? now] } : x)) });
}
