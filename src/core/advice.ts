// مسؤولية الملف: توصيات المستشارين كمنطق نقي — كل توصية من حالة المدينة الفعلية: المشكلة ومواضعها، وسببها، وأثر إهمالها، وحلها وتكلفته، مرتبة بالخطورة ثم الأثر
// File responsibility: the advisors' recommendations as pure logic — each from the city's real state: the problem and its places, its cause, the harm of neglect, the remedy and its cost, ordered by severity then impact

import { ARCHER, postingOf, postsIn } from './garrison';
import { freeBeds, lowestRank } from './army';
import { checkDeal, checkJoin, checkScout, dealLimit } from './caravans';
import {
  autoRoadPath, buildingStatus, capacityAt, civilGuardNow, hasBarracks, hasSchool, hospitalBedsNow, housingCapacity, isRoad, isUnderConstruction, isUnlocked, netRates, placeRoadPath, soldierBedsNow,
  staffingAt, tradesNow, type BuildingStatus,
} from './economy';
import { governmentLevel, governmentLevelOf, isUpgradable, isUpgrading } from './levels';
import { weakPoints } from './defence-report';
import { CURRENCY } from './market';
import { unprotected, isWatchTower } from './outer-guard';
import { buildingUpgradeCost, checkUpgrade, upgradeRequirements } from './progression';
import { checkPost, cityDefence, roadAtRisk, threatsNow, threatStrength } from './raids';
import { hasNeed, isJoined, realmOf } from './realm';
import { trainingSeconds } from './training';
import type { AdviceAction, BuildingDef, GameDefinitions, GameState, PlacedBuilding, World } from './types';
import { wallLevelRows } from './wall-strength';
import { formatDuration, formatNumber } from '../utils/format';

type Amounts = Record<string, number>;
export type Severity = 'urgent' | 'important' | 'chance';
export interface Spot { x: number; z: number }

export interface Advice {
  /** ثابت ما دامت المشكلة نفسها قائمة / Stable while the same problem stands */
  id: string;
  advisor: string;
  /** القرية، أو null للمدينة / The village, or null for the city */
  city: string | null;
  severity: Severity;
  /** الأثر من 0 إلى 100 / Impact, 0 to 100 */
  impact: number;
  title: string;
  cause: string;
  neglect: string;
  remedy: string;
  /** كل المواضع المتأثرة، وأولها موضع الكاميرا / Every affected place; the camera goes to the first */
  spots: Spot[];
  /** يغيب حين لا حل يُنفذ من الديوان الآن / Absent when nothing can be carried out from the council now */
  action?: AdviceAction;
  cost: Amounts;
  seconds: number;
}

type Draft = Omit<Advice, 'advisor' | 'city'>;
interface Case {
  state: GameState;
  defs: GameDefinitions;
  /** أرض المدينة؛ تغيب لقرية تُقرأ من بعيد / The city's land; absent for a village read from afar */
  world?: World;
  now: number;
  statuses: Map<string, BuildingStatus>;
  defOf: (b: PlacedBuilding) => BuildingDef | undefined;
}

/** أقل من هذا من الوقت حتى النفاد عاجل، بالدقائق / Running out sooner than this is urgent, in minutes */
const SOON = 30;
/** امتلاء المخزن الذي يستحق التنبيه، والفائض الذي يصلح للبيع / The fill worth a warning, and the surplus worth selling */
const FULL = 0.9;
const SPARE = 0.5;
const RANK: Record<Severity, number> = { urgent: 0, important: 1, chance: 2 };

/** عدد مع معدوده / A number with its noun */
export const counted = (n: number, one: string, two: string, few: string, many: string): string =>
  n === 1 ? one : n === 2 ? two : `${formatNumber(n)} ${n % 100 >= 3 && n % 100 <= 10 ? few : many}`;
const buildingsText = (n: number): string => counted(n, 'مبنى واحد', 'مبنيان', 'مبانٍ', 'مبنى');

const times = (cost: Amounts, n: number): Amounts => Object.fromEntries(Object.entries(cost).map(([id, c]) => [id, c * n]));
const spotsOf = (list: readonly PlacedBuilding[]): Spot[] => list.map(({ x, z }) => ({ x, z }));

interface Remedy { remedy: string; action?: AdviceAction; cost: Amounts; seconds: number }

/** حل بمبنى: ترقية أدنى القائم مستوى، وإلا بناء واحد جديد؛ prefer يقدّم البناء / A remedy by building: upgrade the lowest standing one, otherwise build another; prefer puts building first */
function byBuilding({ state, defs, now, defOf }: Case, fits: (def: BuildingDef) => boolean, prefer: 'upgrade' | 'build' = 'upgrade'): Remedy {
  const top = governmentLevel(defs, state).maxBuildingLevel;
  const best = state.buildings
    .filter((b) => { const d = defOf(b); return !!d && fits(d) && isUpgradable(d) && !isUnderConstruction(b, now) && !isUpgrading(b, now) && (b.level ?? 1) < Math.min(top, defs.buildingLevels.length); })
    .sort((a, b) => (a.level ?? 1) - (b.level ?? 1))[0];
  const fresh = defs.buildings.find((d) => fits(d) && isUnlocked(d, state, defs, now));
  const upgrade = (): Remedy => {
    const name = defOf(best)!.name;
    const to = (best.level ?? 1) + 1;
    return { remedy: `ترقية ${name} إلى المستوى ${formatNumber(to)}`, action: { kind: 'upgrade', uid: best.uid }, ...buildingUpgradeCost(defs, best.buildingId, to) };
  };
  if (best && (prefer === 'upgrade' || !fresh)) return upgrade();
  if (fresh) return { remedy: `بناء ${fresh.name} في موقع تختاره`, action: { kind: 'build', building: fresh.id }, cost: fresh.cost, seconds: fresh.buildSeconds };
  return { remedy: 'رقِّ مبنى الحكم ليُفتح ما يلزم من المباني', cost: {}, seconds: 0 };
}

const publicHomes = (c: Case): Remedy => byBuilding(c, (d) => d.housing > 0 && d.profession === c.defs.world.publicTrade);

// ===== العسكري / Military =====

/** تجنيد عدد من نوع، أو ما يسبقه: ثكنة أو أسرّة أو سكان / Recruit some of a type, or what must come first: barracks, beds or people */
function bySoldiers(c: Case, typeId: string, wanted: number): Remedy {
  const { state, defs, now } = c;
  const type = defs.soldierTypes.find((t) => t.id === typeId)!;
  if (type !== lowestRank(defs) && !hasBarracks(state, defs, now)) return byBuilding(c, (d) => d.id === defs.world.barracksBuilding, 'build');
  const beds = freeBeds(state, defs, soldierBedsNow(state, defs, now), typeId);
  if (beds < 1) return byBuilding(c, (d) => d.soldierBeds > 0 && (type === lowestRank(defs) || d.id !== defs.world.guardsHouse));
  const free = tradesNow(state, defs, now)[defs.world.publicTrade] ?? 0;
  if (free < 1) return publicHomes(c);
  const count = Math.min(wanted, beds, free);
  return { remedy: `تجنيد ${formatNumber(count)} من ${type.name}، ${formatDuration(type.trainSeconds)}`, action: { kind: 'recruit', type: typeId, count }, cost: times(type.cost, count), seconds: type.trainSeconds };
}

function military(c: Case): Draft[] {
  const { state, defs, now } = c;
  const lowest = lowestRank(defs);
  if (!lowest) return [];
  const out: Draft[] = [];
  const posts = postsIn(state, defs, now);
  const posting = postingOf(state, defs, posts.gates, posts.corners, civilGuardNow(state, defs, now).onDuty, posts.outposts.length);
  const weak = weakPoints(state, defs, posting, now);
  const threat = Math.max(0, ...threatsNow(defs, state).map((t) => threatStrength(defs, state, t)));
  const defence = cityDefence(state, defs, now);
  const exposed = threat > defence;
  const pending = (type: string) => (state.recruits ?? []).filter((r) => r.type === type).length;
  const guards = posting.guardsNeeded - posting.guards - posting.civil - pending(lowest.id);
  if (guards > 0) {
    out.push({
      id: 'guards', severity: exposed ? 'urgent' : 'important', impact: 85, title: `البوابات ينقصها ${counted(guards, 'حارس واحد', 'حارسان', 'حراس', 'حارسًا')}`,
      cause: `عند البوابات ${formatNumber(posting.guards + posting.civil)} من ${formatNumber(posting.guardsNeeded)} حراس تحتاجهم`, neglect: 'مداخل المدينة مكشوفة عند السرقات والعصابات',
      spots: weak.filter((w) => w.place.startsWith('البوابة')).map((w) => w.at), ...bySoldiers(c, lowest.id, guards),
    });
  }
  const archers = posting.archersNeeded - posting.archers - pending(ARCHER);
  if (archers > 0 && defs.soldierTypes.some((t) => t.id === ARCHER)) {
    out.push({
      id: 'archers', severity: exposed ? 'urgent' : 'important', impact: 80, title: `الأبراج ينقصها ${counted(archers, 'رامٍ واحد', 'راميان', 'رماة', 'راميًا')}`,
      cause: `على الأبراج ${formatNumber(posting.archers)} من ${formatNumber(posting.archersNeeded)} مواضع`, neglect: 'جهات من السور بلا مراقبة، وتقل فرصة صد الاعتداء',
      spots: weak.filter((w) => w.place.includes('برج') || w.place.includes('أبراج') || w.lack.includes('رام')).map((w) => w.at), ...bySoldiers(c, ARCHER, archers),
    });
  }
  const gaps = weak.filter((w) => w.place.startsWith('السور') || w.place === 'المدينة');
  if (gaps.length) {
    out.push({
      id: 'gaps', severity: 'urgent', impact: 90, title: 'السور غير مغلق', cause: gaps[0].lack, neglect: 'ينزل دفاع المدينة إلى النصف حتى يُغلق',
      remedy: 'أكمل السور من قائمة البناء عند الأطراف المفتوحة', spots: gaps.map((g) => g.at), cost: {}, seconds: 0,
    });
  }
  const outside = unprotected(state, defs, now);
  if (outside.length && defs.buildings.some(isWatchTower)) {
    out.push({
      id: 'outside', severity: 'important', impact: 55, title: `${buildingsText(outside.length)} خارج السور بلا حماية`, cause: 'لا يبلغها مدى أي برج مراقبة',
      neglect: 'الذئاب واللصوص يبلغونها قبل الجنود', spots: spotsOf(outside), ...byBuilding(c, isWatchTower, 'build'),
    });
  }
  const hurt = state.wounded?.length ?? 0;
  const beds = hospitalBedsNow(state, defs, now);
  if (hurt > beds && defs.world.hospitalBuilding) {
    out.push({
      id: 'wounded', severity: 'important', impact: 60, title: `${counted(hurt - beds, 'مصاب واحد', 'مصابان', 'مصابين', 'مصابًا')} بلا سرير`, cause: `في المستشفى ${formatNumber(beds)} من الأسرّة، والمصابون ${formatNumber(hurt)}`,
      neglect: 'يطول شفاؤهم ويبقون خارج القتال', spots: spotsOf(state.buildings.filter((b) => b.buildingId === defs.world.hospitalBuilding)), ...byBuilding(c, (d) => d.id === defs.world.hospitalBuilding),
    });
  }
  return out;
}

// ===== الاقتصادي / Economy =====

/** عمال لمهنة: تدريب المتفرغين، وإلا سكن لأهلها / Workers for a trade: train the idle, otherwise homes for its people */
function byWorkers(c: Case, profession: string, missing: number): Remedy {
  const { state, defs, now } = c;
  const { publicTrade, trainingGold } = defs.world;
  const free = publicTrade && profession !== publicTrade ? tradesNow(state, defs, now)[publicTrade] ?? 0 : 0;
  if (free >= 1) {
    const count = Math.min(missing, free);
    const seconds = trainingSeconds(defs, hasSchool(state, defs, now));
    const name = defs.professions.find((p) => p.id === profession)?.name ?? profession;
    return { remedy: `تدريب ${counted(count, 'ساكن واحد', 'ساكنين', 'سكان', 'ساكنًا')} على مهنة ${name}، ${formatDuration(seconds)}`, action: { kind: 'train', profession, count }, cost: { [CURRENCY]: trainingGold * count }, seconds };
  }
  return byBuilding(c, (d) => d.housing > 0 && d.profession === profession, 'build');
}

function shortStaffed(c: Case, mine: (def: BuildingDef) => boolean): Draft[] {
  const { state, defs, now, defOf } = c;
  const crew = staffingAt(state, defs, now);
  const groups = new Map<string, { missing: number; needed: number; at: PlacedBuilding[] }>();
  for (const b of state.buildings) {
    const def = defOf(b);
    const kind = c.statuses.get(b.uid)?.kind;
    if (!def?.profession || !mine(def) || (kind !== 'operating' && kind !== 'understaffed')) continue;
    const { assigned, needed } = crew.get(b.uid) ?? { assigned: 0, needed: 0 };
    if (assigned >= needed) continue;
    const g = groups.get(def.profession) ?? { missing: 0, needed: 0, at: [] };
    groups.set(def.profession, { missing: g.missing + needed - assigned, needed: g.needed + needed, at: assigned ? [...g.at, b] : [b, ...g.at] });
  }
  return [...groups].map(([profession, g]) => {
    const left = g.missing - (state.training ?? []).filter((t) => t.profession === profession).length;
    const name = defs.professions.find((p) => p.id === profession)?.name ?? profession;
    const idle = g.at.some((b) => c.statuses.get(b.uid)?.kind === 'understaffed');
    return { profession, left, name, idle, ...g };
  }).filter((g) => g.left > 0).map((g): Draft => ({
    id: `staff:${g.profession}`, severity: g.idle ? 'urgent' : 'important', impact: Math.round(40 + 40 * (g.missing / g.needed)),
    title: `${buildingsText(g.at.length)} ${g.at.length === 1 ? 'ينقصه' : g.at.length === 2 ? 'ينقصهما' : 'ينقصها'} ${g.name}`, cause: `المطلوب ${formatNumber(g.needed)} من هذه المهنة، والناقص ${formatNumber(g.missing)}`,
    neglect: g.idle ? 'مبنى متوقف بالكامل لأن لا أحد يعمل فيه' : 'تعمل هذه المباني بجزء من إنتاجها', spots: spotsOf(g.at), ...byWorkers(c, g.profession, g.left),
  }));
}

function economy(c: Case): Draft[] {
  const { state, defs, now, defOf } = c;
  const out: Draft[] = shortStaffed(c, (d) => d.profession !== 'trader');
  const rates = netRates(state, defs, now);
  const caps = capacityAt(state, defs, now);
  for (const r of defs.resources) {
    const stock = state.resources[r.id] ?? 0;
    const net = rates[r.id] ?? 0;
    const makers = state.buildings.filter((b) => (defOf(b)?.production[r.id] ?? 0) > 0);
    if (net < -0.05) {
      const minutes = stock / -net;
      const users = state.buildings.filter((b) => (defOf(b)?.consumption[r.id] ?? 0) > 0);
      if (minutes > 24 * 60) continue;
      out.push({
        id: `short:${r.id}`, severity: minutes <= SOON ? 'urgent' : 'important', impact: Math.round(95 - Math.min(50, minutes / 10)), title: `${r.name} ينقص كل دقيقة`,
        cause: `الاستهلاك يزيد على الإنتاج بمقدار ${formatNumber(Math.ceil(-net))} في الدقيقة`, neglect: minutes < 1 ? 'المخزون نفد، ومن يعتمد عليه يتوقف' : `ينفد المخزون بعد ${formatDuration(Math.round(minutes * 60))}، ثم يتوقف من يعتمد عليه`,
        spots: spotsOf(makers.length ? makers : users), ...byBuilding(c, (d) => (d.production[r.id] ?? 0) > 0),
      });
    } else if (r.id !== CURRENCY && net > 0 && Number.isFinite(caps[r.id]) && stock >= caps[r.id] * FULL) {
      out.push({
        id: `full:${r.id}`, severity: 'chance', impact: 35, title: `مخزن ${r.name} يقترب من الامتلاء`, cause: `فيه ${formatNumber(Math.floor((stock / caps[r.id]) * 100))}٪ من سعته`,
        neglect: 'ما يُنتج فوق السعة يضيع', spots: spotsOf(state.buildings.filter((b) => (defOf(b)?.storage[r.id] ?? 0) > 0)), ...byBuilding(c, (d) => (d.storage[r.id] ?? 0) > 0),
      });
    }
  }
  const room = housingCapacity(state, defs, now) - Math.floor(state.population);
  const next = defs.governmentLevels[governmentLevelOf(defs, state)];
  if (room <= 0 && next && state.population < next.population) {
    out.push({
      id: 'homes', severity: 'important', impact: 65, title: 'المساكن امتلأت', cause: `السكان ${formatNumber(Math.floor(state.population))}، ولا سرير شاغر`, neglect: 'يتوقف نمو السكان والترقية التالية للحكم',
      spots: spotsOf(state.buildings.filter((b) => (defOf(b)?.housing ?? 0) > 0)), ...publicHomes(c),
    });
  }
  return out;
}

// ===== التجاري / Trade =====

function trade(c: Case): Draft[] {
  const { state, defs, now } = c;
  const out: Draft[] = shortStaffed(c, (d) => d.profession === 'trader');
  const caps = capacityAt(state, defs, now);
  for (const v of defs.villages) {
    const record = realmOf(state).villages[v.id];
    if (!record) continue;
    const here = [state.settlement];
    if (hasNeed(record) && !realmOf(state).trips.some((t) => t.village === v.id && (t.kind === 'sell' || t.kind === 'gift'))) {
      const wanted = Object.keys(record.need).filter((r) => record.need[r] > 0 && defs.marketPrices.some((p) => p.resourceId === r))
        .map((resource) => ({ resource, amount: Math.min(dealLimit(defs, state, v, 'sell', resource), Math.floor((state.resources[resource] ?? 0) - (Number.isFinite(caps[resource]) ? caps[resource] * (1 - SPARE) * 0.4 : 0))) }))
        .filter((d) => d.amount > 0 && checkDeal(defs, state, v, 'sell', d.resource, d.amount).ok).sort((a, b) => b.amount - a.amount)[0];
      if (wanted) {
        const name = defs.resources.find((r) => r.id === wanted.resource)?.name ?? wanted.resource;
        const joined = isJoined(record);
        out.push({
          id: `need:${v.id}`, severity: joined ? 'important' : 'chance', impact: joined ? 60 : 45, title: `${v.name} تحتاج ${name}`, cause: `لديك ${formatNumber(Math.floor(state.resources[wanted.resource]))} في المخزن`,
          neglect: joined ? 'ينزل ولاؤها، ويقل ما ترسله إلى المملكة' : 'تفوتك فرصة ذهب وولاء قبل أن يتغير احتياجها', remedy: `قافلة بيع تحمل ${formatNumber(wanted.amount)} ${name}`, spots: here,
          action: { kind: 'deal', deal: 'sell', village: v.id, resource: wanted.resource, amount: wanted.amount }, cost: { ...defs.world.caravanCost, [wanted.resource]: (defs.world.caravanCost[wanted.resource] ?? 0) + wanted.amount }, seconds: 0,
        });
      }
    }
    if (roadAtRisk(state, defs, v.id)) {
      const check = checkPost({ ...state, resources: { ...state.resources, ...defs.world.roadPostCost } }, defs, v.id);
      out.push({
        id: `road:${v.id}`, severity: 'important', impact: 70, title: `طريق ${v.name} معرض للكمائن`, cause: 'تمر عليه القوافل بلا نقطة حراسة', neglect: 'قد تخسر القافلة جزءًا من حمولتها',
        remedy: check.ok ? `نقطة حراسة فيها ${formatNumber(defs.world.roadPostSoldiers)} من الجنود` : check.reason, spots: here, ...(check.ok && { action: { kind: 'post' as const, village: v.id } }), cost: defs.world.roadPostCost, seconds: 0,
      });
    }
    if (checkJoin(defs, state, v).ok) {
      out.push({ id: `join:${v.id}`, severity: 'chance', impact: 90, title: `${v.name} مستعدة للانضمام`, cause: 'بلغ ولاؤها الحد المطلوب، والحامية متوفرة', neglect: 'يتأخر نصيب المملكة من إنتاجها', remedy: 'اقبل انضمامها من خريطة العالم', spots: here, cost: {}, seconds: 0 });
    }
  }
  return out;
}

// ===== الهندسي / Engineering =====

/** أفضل طريق مفتوح للطرق التلقائية / The road used for automatic paths */
export const roadFor = (state: GameState, defs: GameDefinitions, now: number): BuildingDef | undefined => defs.buildings.find((b) => isRoad(b) && isUnlocked(b, state, defs, now));

function engineering(c: Case): Draft[] {
  const { state, defs, world, now } = c;
  const out: Draft[] = [];
  const cut = state.buildings.filter((b) => c.statuses.get(b.uid)?.kind === 'disconnected');
  if (cut.length) {
    const road = roadFor(state, defs, now);
    const base = { id: 'roads', severity: 'urgent' as const, impact: 88, title: `${buildingsText(cut.length)} بلا طريق`, cause: 'لا يصلها طريق متصل بمبنى الحكم', neglect: 'لا تعمل ولا تنتج حتى تتصل', spots: spotsOf(cut) };
    // كل وصلة تُحسب بعد سابقتها حتى لا يُدفع ثمن قطعة مرتين / Each link is worked out after the last, so no piece is paid for twice
    let after = state;
    let pieces = 0;
    const uids: string[] = [];
    if (road && world) {
      const rich = { ...state, resources: Object.fromEntries(Object.keys(state.resources).map((r) => [r, 1e9])) };
      after = rich;
      for (const b of cut) {
        const path = autoRoadPath(defs, world, after, road, b, now);
        if (!path?.length) continue;
        let n = 0;
        const laid = placeRoadPath(after, defs, world, road, path, now, () => `plan-${b.uid}-${n++}`);
        if (laid.stoppedBy) continue;
        after = laid.state;
        pieces += laid.placed;
        uids.push(b.uid);
      }
    }
    out.push(uids.length
      ? { ...base, remedy: `رصف ${formatNumber(pieces)} قطعة طريق تصلها بالشبكة`, action: { kind: 'connect', uids }, cost: times(road!.cost, pieces), seconds: road!.buildSeconds }
      : { ...base, remedy: 'لا مسار تلقائي لها؛ ارسم طريقًا بأداة الطرق أو انقلها', cost: {}, seconds: 0 });
  }
  const { next } = wallLevelRows(defs, state, now);
  const threat = Math.max(0, ...threatsNow(defs, state).map((t) => threatStrength(defs, state, t)));
  const defence = cityDefence(state, defs, now);
  if (next && threat > defence && state.walls.length && governmentLevelOf(defs, state) >= next.governmentLevel && !(state.wallStrength && state.wallStrength.completesAt > now)) {
    out.push({
      id: 'wall', severity: 'important', impact: 72, title: 'السور أضعف من التهديد', cause: `قوة الدفاع ${formatNumber(Math.round(defence))}، وأقوى تهديد ${formatNumber(Math.round(threat))}`, neglect: 'تزيد خسارة المخزون والإصابات عند الهجوم',
      remedy: `تدعيم السور كله إلى «${next.name}»`, spots: [state.settlement], action: { kind: 'strengthen' }, cost: next.cost, seconds: next.seconds,
    });
  }
  const upgrade = upgradeRequirements(defs, state, now);
  if (upgrade && checkUpgrade(defs, state, now).ok) {
    out.push({
      id: 'government', severity: 'chance', impact: 95, title: `مبنى الحكم جاهز للترقية إلى ${upgrade.stage}`, cause: 'اكتملت شروط السكان والمباني والموارد', neglect: 'تتأخر المباني والأرض التي يفتحها المستوى التالي',
      remedy: 'ترقية مبنى الحكم الآن', spots: [state.settlement], action: { kind: 'government' }, cost: defs.governmentLevels[governmentLevelOf(defs, state)].upgradeCost, seconds: 0,
    });
  }
  return out;
}

// ===== المعرفي / Knowledge =====

function knowledge(c: Case): Draft[] {
  const { state, defs, now } = c;
  const out: Draft[] = [];
  const { schoolBuilding, publicTrade } = defs.world;
  const schools = state.buildings.filter((b) => b.buildingId === schoolBuilding);
  const idle = tradesNow(state, defs, now)[publicTrade] ?? 0;
  if (schoolBuilding && !schools.length && idle >= 1 && defs.buildings.some((d) => d.id === schoolBuilding && isUnlocked(d, state, defs, now))) {
    out.push({
      id: 'school', severity: 'chance', impact: 50, title: 'المدينة بلا مدرسة', cause: `${counted(idle, 'ساكن واحد', 'ساكنان', 'سكان', 'ساكنًا')} يمكن تدريبهم على المهن`, neglect: 'يبقى تدريب المهن بطيئًا',
      spots: [state.settlement], ...byBuilding(c, (d) => d.id === schoolBuilding, 'build'),
    });
  }
  const unseen = defs.villages.filter((v) => (realmOf(state).villages[v.id]?.intel ?? 0) < 3);
  const next = unseen.find((v) => checkScout(defs, { ...state, resources: { ...state.resources, ...defs.world.scoutCost } }, v).ok);
  if (next) {
    const known = realmOf(state).villages[next.id];
    out.push({
      id: `scout:${next.id}`, severity: 'chance', impact: known ? 45 : 58, title: known ? `معلومات ${next.name} غير مؤكدة` : 'إقليم قريب لم يُستكشف', cause: known ? 'الأخبار جزئية أو قديمة' : 'بلغ الحكم مستوى يسمح باستكشافه',
      neglect: 'لا تجارة ولا انضمام بلا معلومات', remedy: 'إرسال فرقة مستكشفين', spots: [state.settlement], action: { kind: 'scout', village: next.id }, cost: defs.world.scoutCost, seconds: 0,
    });
  }
  return out;
}

/** مستشار الشيت ومنطقه؛ والمالي يجمع توصيات الجميع في بيت المال / The sheet's advisor and its logic; the financial one gathers everyone's in the treasury */
const ADVISE: Record<string, (c: Case) => Draft[]> = { military, economy, trade, engineering, knowledge };

export const byWeight = (a: Pick<Advice, 'severity' | 'impact'>, b: Pick<Advice, 'severity' | 'impact'>): number => RANK[a.severity] - RANK[b.severity] || b.impact - a.impact;

/** توصيات مدينة واحدة، الأخطر ثم الأكبر أثرًا / One city's recommendations: the most severe, then the greatest impact */
export function adviceFor(state: GameState, defs: GameDefinitions, now: number, world?: World, city: string | null = null): Advice[] {
  const byId = new Map(defs.buildings.map((b) => [b.id, b]));
  const c: Case = { state, defs, world, now, statuses: new Map(state.buildings.map((b) => [b.uid, buildingStatus(b, state, defs, now)])), defOf: (b) => byId.get(b.buildingId) };
  return defs.advisors.flatMap((a) => (ADVISE[a.id]?.(c) ?? []).map((d): Advice => ({ ...d, id: city ? `${city}/${d.id}` : d.id, advisor: a.id, city }))).sort(byWeight);
}
