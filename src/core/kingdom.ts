// مسؤولية الملف: نظرة المستشارين على المملكة كلها كمنطق نقي — مدنها كأجزاء، وتقرير كل مستشار مجموعًا على ما يختاره اللاعب منها
// File responsibility: the advisors' view of the whole kingdom as pure logic — its cities as parts, and each advisor's report summed over those the player picks

import { adviceFor, byWeight, type Advice } from './advice';
import { armySize } from './army';
import { councilOf } from './decisions';
import { hasSchool, housingCapacity, isRoad, isUnderConstruction, netRates, tradesNow } from './economy';
import { CURRENCY } from './market';
import { cityDefence, roadAtRisk, threatsNow, threatStrength } from './raids';
import { isJoined, realmOf } from './realm';
import type { GameDefinitions, GameState, World } from './types';
import { wallLevelRows } from './wall-strength';

/** مدينة في المملكة: العاصمة بلا معرّف، أو قرية منضمة / A city of the kingdom: the capital has no id, a joined village does */
export interface CityPart {
  id: string | null;
  name: string;
  state: GameState;
  defs: GameDefinitions;
  /** أرض العاصمة وحدها حاضرة / Only the capital's land is at hand */
  world?: World;
}

export interface Figure {
  label: string;
  value: number;
  /** نص بدل الرقم / Text instead of a number */
  text?: string;
  tone?: 'good' | 'bad';
}

export const kingdomAdvice = (parts: readonly CityPart[], now: number): Advice[] =>
  parts.flatMap((p) => adviceFor(p.state, p.defs, now, p.world, p.id)).sort(byWeight);

/** التوصيات التي لم يُتخذ فيها قرار بعد / Recommendations with no decision taken yet */
export function awaiting(state: GameState, advice: readonly Advice[]): Advice[] {
  const running = new Set(councilOf(state).active.map((d) => d.advice));
  return advice.filter((a) => !running.has(a.id));
}

const sum = (parts: readonly CityPart[], of: (p: CityPart) => number): number => parts.reduce((n, p) => n + of(p), 0);
const strongest = (p: CityPart): number => Math.max(0, ...threatsNow(p.defs, p.state).map((t) => threatStrength(p.defs, p.state, t)));

/** حال المملكة في أرقام / The kingdom's state in figures */
export function summaryOf(parts: readonly CityPart[], now: number): Figure[] {
  const defence = sum(parts, (p) => cityDefence(p.state, p.defs, now));
  const threat = Math.max(0, ...parts.map(strongest));
  const gold = sum(parts, (p) => netRates(p.state, p.defs, now)[CURRENCY] ?? 0);
  return [
    { label: 'السكان', value: sum(parts, (p) => Math.floor(p.state.population)) },
    { label: 'الدفاع', value: Math.round(defence), tone: defence >= threat ? 'good' : 'bad' },
    { label: 'الذهب في الدقيقة', value: Math.round(gold), tone: gold >= 0 ? 'good' : 'bad' },
    { label: 'قرارات جارية', value: sum(parts, (p) => councilOf(p.state).active.length) },
  ];
}

type Report = (parts: readonly CityPart[], now: number) => Figure[];

const REPORTS: Record<string, Report> = {
  military: (parts, now) => {
    const threat = Math.max(0, ...parts.map(strongest));
    return [
      { label: 'الجنود', value: sum(parts, (p) => armySize(p.state)) },
      { label: 'قوة الدفاع', value: Math.round(sum(parts, (p) => cityDefence(p.state, p.defs, now))) },
      { label: 'أقوى تهديد', value: Math.round(threat) },
      { label: 'المصابون', value: sum(parts, (p) => p.state.wounded?.length ?? 0) },
    ];
  },
  economy: (parts, now) => {
    const rates = parts.flatMap((p) => Object.values(netRates(p.state, p.defs, now)));
    return [
      { label: 'موارد تزيد', value: rates.filter((r) => r > 0.05).length, tone: 'good' },
      { label: 'موارد تنقص', value: rates.filter((r) => r < -0.05).length, tone: rates.some((r) => r < -0.05) ? 'bad' : undefined },
      { label: 'أسرّة شاغرة', value: Math.max(0, Math.floor(sum(parts, (p) => housingCapacity(p.state, p.defs, now) - p.state.population))) },
      { label: 'بلا مهنة', value: sum(parts, (p) => tradesNow(p.state, p.defs, now)[p.defs.world.publicTrade] ?? 0) },
    ];
  },
  trade: (parts) => [
    { label: 'قوافل في الطريق', value: sum(parts, (p) => realmOf(p.state).trips.length) },
    { label: 'أسواق', value: sum(parts, (p) => p.state.buildings.filter((b) => b.buildingId === p.defs.world.marketBuilding).length) },
    { label: 'قرى منضمة', value: sum(parts, (p) => Object.values(realmOf(p.state).villages).filter(isJoined).length) },
    { label: 'طرق خطرة', value: sum(parts, (p) => p.defs.villages.filter((v) => roadAtRisk(p.state, p.defs, v.id)).length) },
  ],
  engineering: (parts, now) => {
    const capital = parts.find((p) => p.state.walls.length) ?? parts[0];
    return [
      { label: 'المباني', value: sum(parts, (p) => p.state.buildings.filter((b) => !isRoad(p.defs.buildings.find((d) => d.id === b.buildingId))).length) },
      { label: 'قيد الإنشاء', value: sum(parts, (p) => p.state.buildings.filter((b) => isUnderConstruction(b, now)).length) },
      { label: 'قطع الطرق', value: sum(parts, (p) => p.state.roads.length) },
      { label: 'السور', value: 0, text: capital?.state.walls.length ? wallLevelRows(capital.defs, capital.state, now).current?.name ?? 'قائم' : 'لا سور' },
    ];
  },
  knowledge: (parts, now) => [
    { label: 'قرى معروفة', value: sum(parts, (p) => Object.keys(realmOf(p.state).villages).length) },
    { label: 'في التدريب', value: sum(parts, (p) => p.state.training?.filter((t) => t.completesAt > now).length ?? 0) },
    { label: 'مدن فيها مدرسة', value: parts.filter((p) => hasSchool(p.state, p.defs, now)).length },
    { label: 'فرق استكشاف', value: sum(parts, (p) => realmOf(p.state).trips.filter((t) => t.kind === 'scout').length) },
  ],
};

/** تقرير مستشار؛ ومن لا تقرير له يُعرض حال المملكة / An advisor's report; one without a report shows the kingdom's state */
export const reportOf = (advisor: string, parts: readonly CityPart[], now: number): Figure[] => (REPORTS[advisor] ?? summaryOf)(parts, now);
