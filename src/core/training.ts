// مسؤولية الملف: تدريب سكان المساكن العامة على المهن كمنطق نقي — من تدرّب، ومن يتدرب الآن، ومن بقي عاملًا.
// يُحفظ عدد المدربين لكل مهنة فقط، ويُحسب المتاح من السكان الفعليين؛ فلا يزيد التدريب ساكنًا ولا ينقصه
// File responsibility: training the public homes' residents in trades as pure logic — who is trained, who is training now, and who is still a labourer.
// Only the number trained per trade is saved, and what is available comes from the real residents; so training never adds or loses a resident

import { onDuty } from './civil-guard';
import { CURRENCY } from './market';
import type { BuildingDef, GameDefinitions, GameState } from './types';

type Counts = Record<string, number>;
export type TrainingCheck = { ok: true } | { ok: false; reason: string };

/** الحقول التي يعتمد عليها التدريب من الحالة / The state fields training depends on */
type Trainees = Pick<GameState, 'trained' | 'training' | 'civilGuard'>;

/** مسكن عام: سكانه عمال يُدرَّبون على أي مهنة / A public home: its residents are labourers who can train in any trade */
export const isPublicHome = (def: BuildingDef, defs: GameDefinitions): boolean => def.housing > 0 && !!defs.world.publicTrade && def.profession === defs.world.publicTrade;

/** ينهي ما اكتمل من التدريب حتى now / Finishes the training completed by now */
export function settleTraining<T extends Trainees>(state: T, now: number): T {
  const done = state.training?.filter((t) => t.completesAt <= now);
  if (!done?.length) return state;
  const trained: Counts = { ...state.trained };
  for (const t of done) trained[t.profession] = (trained[t.profession] ?? 0) + 1;
  return { ...state, trained, training: state.training!.filter((t) => t.completesAt > now) };
}

/**
 * سكان كل مهنة بعد التدريب: المدربون ينتقلون من العمال إلى مهنهم، ومن يتدرب لا يعمل حتى ينتهي.
 * إن قلّ العمال عن المدربين (هُدم مسكن) يُحسب الموجود منهم فقط
 * Residents per trade after training: the trained move from the labourers to their trades, and trainees do not work until they finish.
 * When there are fewer labourers than trained (a home was demolished), only those present count
 */
export function trainedPool(pool: Counts, state: Trainees, publicTrade: string, now: number): Counts {
  if (!publicTrade || (!state.trained && !state.training?.length && !state.civilGuard)) return pool;
  const { trained = {}, training = [] } = settleTraining(state, now);
  const out = { ...pool };
  let left = out[publicTrade] ?? 0;
  for (const [id, n] of Object.entries(trained)) {
    const present = Math.min(n, left);
    out[id] = (out[id] ?? 0) + present;
    left -= present;
  }
  left = Math.max(0, left - training.length);
  // ومن في نوبة حراسة لا يعمل أثناءها / And those on guard do not work meanwhile
  out[publicTrade] = left - onDuty(state, left);
  return out;
}

/** مدة تدريب ساكن بالثواني؛ المدرسة العاملة تقصّرها / Seconds to train a resident; a running school shortens it */
export const trainingSeconds = (defs: GameDefinitions, school: boolean): number =>
  Math.max(1, Math.round((defs.world.trainingSeconds * (school ? defs.world.schoolTrainingPercent : 100)) / 100));

/** هل يمكن تدريب عامل على هذه المهنة الآن؟ pool سكان كل مهنة بعد التدريب / Can a labourer train in this trade now? pool is residents per trade after training */
export function checkTraining(defs: GameDefinitions, state: GameState, pool: Counts, profession: string): TrainingCheck {
  const { publicTrade, trainingGold } = defs.world;
  if (profession === publicTrade || !defs.professions.some((p) => p.id === profession)) return { ok: false, reason: 'هذه ليست مهنة يُدرَّب عليها' };
  if ((pool[publicTrade] ?? 0) < 1) return { ok: false, reason: 'لا يوجد عامل متفرغ؛ ابنِ مساكن عامة أو انتظر وصول سكانها' };
  if ((state.resources[CURRENCY] ?? 0) < trainingGold) return { ok: false, reason: `الذهب غير كافٍ؛ يحتاج التدريب ${trainingGold}` };
  return { ok: true };
}

/** يبدأ تدريب عامل ويدفع تكلفته (بعد نجاح الفحص) / Starts training a labourer and pays for it (after the check passes) */
export function startTraining(state: GameState, defs: GameDefinitions, profession: string, school: boolean, now: number): GameState {
  return {
    ...state,
    resources: { ...state.resources, [CURRENCY]: (state.resources[CURRENCY] ?? 0) - defs.world.trainingGold },
    training: [...(state.training ?? []), { profession, completesAt: now + trainingSeconds(defs, school) * 1000 }],
  };
}

/** يعيد مدربًا إلى العمال بلا تكلفة / Returns a trained resident to the labourers, free */
export function releaseTrained(state: GameState, profession: string): GameState {
  const n = state.trained?.[profession] ?? 0;
  return n < 1 ? state : { ...state, trained: { ...state.trained, [profession]: n - 1 } };
}
