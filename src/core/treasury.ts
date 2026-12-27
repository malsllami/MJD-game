// مسؤولية الملف: بيت المال كمنطق نقي — لكل مورد: المتاح والاحتياطي والمحجوز والمتوقع والباقي بعد الخطة، وأين يزيد الإنتاج وأين يبقى وما الذي يُبحث عنه، وموازنة الخطة
// File responsibility: the treasury as pure logic — for each resource the available, reserve, held, expected and what the plan leaves; where output should grow, stay, or be sought; and balancing the plan

import type { Advice } from './advice';
import { councilOf, heldNow, reserveAmounts } from './decisions';
import { capacityAt, knownDeposits, netRates } from './economy';
import type { GameDefinitions, GameState, World } from './types';

type Amounts = Record<string, number>;
export type Course = 'raise' | 'seek' | 'hold' | 'steady';

export interface Account {
  id: string;
  stock: number;
  capacity: number;
  /** ما لا تمسه الخطة / What the plan never touches */
  reserve: number;
  /** خارج المخزون، لقرارات اعتُمدت / Outside the stock, for approved decisions */
  held: number;
  /** ما يُصرف منه بحرية / Free to spend */
  available: number;
  /** الصافي في الدقيقة، والمتوقع إضافته خلال المدة / Net per minute, and what the horizon should add */
  net: number;
  expected: number;
  /** تكلفة الخطة المختارة، والمتاح بعدها / The chosen plan's cost, and what is available after it */
  plan: number;
  left: number;
  course: Course;
}

const HIGH = 0.9;

export const planCost = (plan: readonly Pick<Advice, 'cost'>[]): Amounts => {
  const out: Amounts = {};
  for (const { cost } of plan) for (const [id, n] of Object.entries(cost)) out[id] = (out[id] ?? 0) + n;
  return out;
};

/** حساب كل مورد؛ القرارات المعتمدة التي لم تُحجز بعد تُطرح من المتاح / Each resource's account; approved decisions not yet reserved come off the available */
export function accounts(state: GameState, defs: GameDefinitions, now: number, plan: readonly Advice[], world?: World): Account[] {
  const caps = capacityAt(state, defs, now);
  const rates = netRates(state, defs, now);
  const floor = reserveAmounts(state, defs, now);
  const held = heldNow(state);
  const owed = planCost(councilOf(state).active.filter((d) => !d.held && !d.startedAt));
  const cost = planCost(plan);
  const makes = (id: string) => state.buildings.some((b) => (defs.buildings.find((d) => d.id === b.buildingId)?.production[id] ?? 0) > 0);
  const deposits = new Set(world ? knownDeposits(world, state).map((d) => d.resourceId) : []);
  return defs.resources.map((r): Account => {
    const stock = Math.floor(state.resources[r.id] ?? 0);
    const capacity = caps[r.id] ?? Infinity;
    const net = rates[r.id] ?? 0;
    const available = Math.max(0, stock - (floor[r.id] ?? 0) - (owed[r.id] ?? 0));
    const flow = net * defs.world.councilForecastMinutes;
    const expected = Math.round(flow < 0 ? Math.max(-stock, flow) : Math.min(Math.max(0, capacity - stock), flow));
    const left = available - (cost[r.id] ?? 0);
    const producer = defs.buildings.find((d) => (d.production[r.id] ?? 0) > 0);
    const unseen = !!world && !!producer?.requiresDeposit && !deposits.has(producer.requiresDeposit);
    const course: Course = !makes(r.id) && unseen ? 'seek' : net < 0 || left < 0 ? 'raise' : stock >= capacity * HIGH ? 'hold' : 'steady';
    return { id: r.id, stock, capacity, reserve: floor[r.id] ?? 0, held: Math.round(held[r.id] ?? 0), available, net, expected, plan: cost[r.id] ?? 0, left, course };
  });
}

/** موازنة: تأخذ التوصيات بترتيبها ما دام المتاح يكفيها / Balancing: takes recommendations in order while the available covers them */
export function balance(state: GameState, defs: GameDefinitions, now: number, advice: readonly Advice[]): Advice[] {
  const free = Object.fromEntries(accounts(state, defs, now, []).map((a) => [a.id, a.available]));
  const running = new Set(councilOf(state).active.map((d) => d.advice));
  return advice.filter((a) => {
    if (!a.action || a.city || running.has(a.id) || Object.entries(a.cost).some(([id, n]) => (free[id] ?? 0) < n)) return false;
    for (const [id, n] of Object.entries(a.cost)) free[id] -= n;
    return true;
  });
}
