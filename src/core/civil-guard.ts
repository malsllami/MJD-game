// مسؤولية الملف: الحراسة المدنية كمنطق نقي — متطوعون من عمال المساكن العامة يحرسون البوابات بنوبتين: نصفهم في الحراسة ونصفهم في عمله، بلا تجهيز ولا ترك للمهن
// File responsibility: the civil guard as pure logic — volunteers from the public homes' labourers keep the gates in two shifts: half on duty, half at work, with no equipment and without leaving their trade

import type { GameState } from './types';

/** نوبتان في اليوم / Two shifts a day */
const SHIFTS = 2;
type Volunteers = Pick<GameState, 'civilGuard'>;
export type VolunteerCheck = { ok: true } | { ok: false; reason: string };

/** المتطوعون الموجودون فعلًا؛ إن قلّ العمال يُحسب الموجود منهم فقط / The volunteers actually present; with fewer labourers only those present count */
export const volunteers = (state: Volunteers, labourers: number): number => Math.min(state.civilGuard ?? 0, Math.max(0, Math.floor(labourers)));

/** من هم في نوبتهم الآن، ولا يعملون أثناءها / Those on their shift now, who do not work meanwhile */
export const onDuty = (state: Volunteers, labourers: number): number => Math.ceil(volunteers(state, labourers) / SHIFTS);

/** نوبة الساعة: النهار أو الليل، ويتبدل معها الواقفون / The hour's shift: day or night, those standing changing with it */
export const shiftOf = (hour: number): number => (hour >= 6 && hour < 18 ? 0 : 1);

/** هل يمكن أن يتطوع عامل آخر؟ posts مواضع البوابات، وfree من بلا حراسة ولا تدريب / Can another labourer volunteer? posts are the gates' places, free those neither guarding nor training */
export function checkVolunteer(state: Volunteers, posts: number, free: number): VolunteerCheck {
  if (!posts) return { ok: false, reason: 'الحراسة المدنية تحتاج بوابة رئيسية' };
  if ((state.civilGuard ?? 0) >= posts * SHIFTS) return { ok: false, reason: 'اكتملت نوبات البوابات كلها' };
  if (free < 1) return { ok: false, reason: 'لا يوجد عامل متفرغ للتطوع' };
  return { ok: true };
}

/** يضيف متطوعًا أو يعيده إلى عمله / Adds a volunteer or returns one to work */
export const withVolunteers = (state: GameState, change: 1 | -1): GameState => ({ ...state, civilGuard: Math.max(0, (state.civilGuard ?? 0) + change) });
