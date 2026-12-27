// مسؤولية الملف: رحلات الصيد الخاصة — ما تحتاجه، وانطلاقها من المخيم، وعودتها بصيدها إلى المخازن
// File responsibility: special hunting trips — what they need, setting out from the camp, and bringing their catch to the stores

import { formatNumber } from '../utils/format';
import { unload } from './caravans';
import { huntingCamps, pay, type Check } from './economy';
import { governmentLevelOf } from './levels';
import type { AnimalKind, GameDefinitions, GameState, Hunt } from './types';
import { catchable, departHunt, huntsNow } from './wildlife';

/** الرحلات التي في البر؛ والعائدة تنتظر مكانًا في المخزن لا تُحسب / Trips still out; one back and waiting for store room is not counted */
export const huntsOut = (state: GameState, now: number): Hunt[] => huntsNow(state).filter((h) => h.returns > now);

export function checkHunt(state: GameState, defs: GameDefinitions, kind: AnimalKind, now: number): Check {
  const camps = huntingCamps(state, defs, now);
  if (governmentLevelOf(defs, state) < kind.governmentLevel) return { ok: false, reason: `تُفتح عند مستوى الحكم ${formatNumber(kind.governmentLevel)}` };
  if (!camps) return { ok: false, reason: 'تحتاج مخيم صيد عاملًا' };
  if (huntsOut(state, now).length >= camps) return { ok: false, reason: 'صيادو المخيم في رحلة؛ لكل مخيم رحلة واحدة' };
  if (!catchable(state, defs, kind)) return { ok: false, reason: 'القطيع قليل الآن؛ اتركه يتكاثر' };
  const short = Object.entries(kind.cost).find(([id, n]) => (state.resources[id] ?? 0) < n);
  return short ? { ok: false, reason: `ينقص ${defs.resources.find((r) => r.id === short[0])?.name ?? short[0]}` } : { ok: true };
}

/** بعد نجاح الفحص / After the check succeeds */
export const sendHunt = (state: GameState, defs: GameDefinitions, kind: AnimalKind, now: number, id: string): GameState =>
  departHunt({ ...state, resources: pay(state.resources, kind.cost) }, defs, kind, now, id);

/** العائدون الآن: صيدهم إلى المخازن، وما لم يتسع ينتظر / Those back now: their catch goes to the stores, and what did not fit waits */
export function advanceHunts(state: GameState, defs: GameDefinitions, since: number, now: number): { state: GameState; back: Hunt[] } {
  const hunts = huntsNow(state);
  if (!hunts.some((h) => h.returns <= now)) return { state, back: [] };
  let current = state;
  const back: Hunt[] = [];
  const left: Hunt[] = [];
  for (const hunt of hunts) {
    if (hunt.returns > now) { left.push(hunt); continue; }
    if (hunt.returns > since) back.push(hunt);
    const stored = unload(current, defs, hunt.goods, false, now);
    current = stored.state;
    if (Object.keys(stored.left).length) left.push({ ...hunt, goods: stored.left });
  }
  return { state: { ...current, wild: { herds: current.wild?.herds ?? {}, hunts: left } }, back };
}
