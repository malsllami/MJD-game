// مسؤولية الملف: الاعتداءات كمنطق نقي — إشارات ثم ذئاب وسرقات وكمائن ثم عصابات. الصغير يُعالج بقاعدة اللاعب، والكبير لا يقع إلا وهو داخل اللعبة وبخطة يعتمدها.
// لا يُهدم مبنى ولا يموت أحد، ولا يتجاوز ما يُفقد في الاعتداء الواحد حد الشيت من المخزون
// File responsibility: raids as pure logic — signs, then wolves, thefts and ambushes, then bands. Small ones follow the player's rule; large ones only happen while they are in the game, with a plan they approve.
// No building falls and nobody dies, and one raid never takes more than the sheet's limit of the stock

import type { Check } from './economy';
import { civilGuardNow, pay } from './economy';
import { governmentLevelOf } from './levels';
import { CURRENCY } from './market';
import { enclosedTiles } from './outskirts';
import { unprotected } from './outer-guard';
import { HOUR_MS, isJoined, MINUTE_MS, realmOf, routeOf, villageById, type RouteState } from './realm';
import type { GameDefinitions, GameState, Incident, Raids, RaidPlan, RaidRule, ThreatKind, Trip, Village } from './types';
import { wallLevelRows } from './wall-strength';
import { animalById, abundance, luck } from './wildlife';
import { wound } from './wounded';

type Amounts = Record<string, number>;
/** انقطاع أطول من هذا يعني أن اللعبة كانت مغلقة / A break longer than this means the game was closed */
const AWAY_MS = 2 * MINUTE_MS;
/** مهلة العائد قبل أي عصابة / The grace a returning player gets before any band */
const GRACE_MS = 5 * MINUTE_MS;
const LOG_SIZE = 12;
/** قوة المتطوع مقابل الحارس / A volunteer's strength against a guard's */
const VOLUNTEER = 0.5;
/** أثر كل خطة: في القوة، وفي عدد المصابين / What each plan does: to the strength, and to the number wounded */
export const PLANS: Record<Exclude<RaidPlan, 'ransom'>, { power: number; wounds: number }> = { wall: { power: 1, wounds: 0.5 }, sally: { power: 1.4, wounds: 1.5 } };
const RULES: Record<RaidRule, { power: number; wounds: number }> = { hold: { power: 1, wounds: 0.5 }, pursue: { power: 1.35, wounds: 1.5 } };

export const raidsOf = (state: GameState): Raids => state.raids ?? { tick: 0, next: {}, rule: 'hold', log: [] };
/** الاعتداءات التي بلغها مستوى الحكم / The threats the government level has reached */
export const threatsNow = (defs: GameDefinitions, state: GameState): ThreatKind[] => defs.threats.filter((t) => governmentLevelOf(defs, state) >= t.governmentLevel);
export const ambushKind = (defs: GameDefinitions, state: GameState): ThreatKind | undefined => threatsNow(defs, state).find((t) => t.role === 'ambush');

// ===== القوة / Strength =====

/** الجنود المشغولون خارج المدينة: مرافقو القوافل ونقاط الطرق / Soldiers busy outside the city: caravan escorts and road posts */
export function soldiersAway(state: GameState, defs: GameDefinitions): number {
  const realm = realmOf(state);
  return realm.trips.reduce((n, t) => n + (t.escort ?? 0), 0) + Object.values(realm.villages).filter((v) => v.post).length * defs.world.roadPostSoldiers;
}

const soldiers = (state: GameState): number => Object.values(state.army ?? {}).reduce((a, n) => a + n, 0);
/** الجنود الذين يمكن إرسالهم الآن / Soldiers who can be sent now */
export const soldiersFree = (state: GameState, defs: GameDefinitions): number => Math.max(0, soldiers(state) - soldiersAway(state, defs));

/** قوة الجيش بالرتب: الحارس واحد وتزيد الرتبة واحدًا / The army's strength by rank: a guard counts one, each rank one more */
const armyPower = (state: GameState, defs: GameDefinitions): number => defs.soldierTypes.reduce((sum, t, rank) => sum + (state.army?.[t.id] ?? 0) * (rank + 1), 0);

/** قوة الدفاع عن المدينة الآن: الجيش الحاضر والمتطوعون، يضربها السور بمتانته، وبلا سور مغلق تنزل إلى النصف / The city's defence now: the army present and volunteers, multiplied by the wall's strength; with no closed wall it halves */
export function cityDefence(state: GameState, defs: GameDefinitions, now: number): number {
  const all = soldiers(state);
  const present = all ? soldiersFree(state, defs) / all : 0;
  const wall = enclosedTiles(state, defs).size ? (wallLevelRows(defs, state, now).current?.strength ?? 100) / 100 : 0.5;
  return (armyPower(state, defs) * present + civilGuardNow(state, defs, now).onDuty * VOLUNTEER) * wall;
}

/** قوة المعتدين: تكبر مع مستوى الحكم / The raiders' strength: it grows with the government level */
export const threatStrength = (defs: GameDefinitions, state: GameState, kind: ThreatKind): number =>
  kind.strength * (1 + (kind.growthPercent / 100) * Math.max(0, governmentLevelOf(defs, state) - kind.governmentLevel));

/** فرصة الصد من 0 إلى 1 / The chance of repelling, 0 to 1 */
export const repelChance = (defence: number, strength: number): number => (defence <= 0 ? 0 : defence / (defence + strength));

// ===== الخسارة / Loss =====

/** نسبة ما يُؤخذ، ولا تتجاوز حد الاعتداء الواحد / The share taken, never above one raid's limit */
const lossShare = (defs: GameDefinitions, kind: ThreatKind): number => Math.max(0, Math.min(kind.lossPercent, defs.world.raidMaxLossPercent)) / 100;

function take(state: GameState, ids: string[], share: number): { state: GameState; lost: Amounts } {
  const lost: Amounts = {};
  for (const id of ids) {
    const n = Math.floor((state.resources[id] ?? 0) * share);
    if (n > 0) lost[id] = n;
  }
  if (!Object.keys(lost).length) return { state, lost };
  const resources = pay(state.resources, lost);
  // المخزن المركزي جزء من المخزون، فلا يزيد عليه / The central store is part of the stock, so it never exceeds it
  const central = state.central && Object.fromEntries(Object.entries(state.central).map(([id, n]) => [id, Math.min(n, resources[id] ?? 0)]));
  return { state: { ...state, resources, ...(central && { central }) }, lost };
}

/** ما يُسرق: موارد تُحمل باليد، لا الماء ولا الكهرباء / What gets stolen: goods carried by hand, not water or power */
const lootable = (defs: GameDefinitions, state: GameState): string[] => defs.resources.map((r) => r.id).filter((id) => !['water', 'power'].includes(id) && (state.resources[id] ?? 0) >= 1);

function injure(state: GameState, defs: GameDefinitions, kind: ThreatKind, chance: number, factor: number): { state: GameState; hurt: number } {
  // خُمس الجنود الحاضرين على الأكثر / At most a fifth of the soldiers present
  const most = Math.floor(soldiersFree(state, defs) / 5);
  return wound(state, defs, Math.min(most, Math.round((kind.woundPercent / 100) * threatStrength(defs, state, kind) * (1 - chance) * factor)));
}

const note = (state: GameState, incident: Incident): GameState => ({ ...state, raids: { ...raidsOf(state), log: [incident, ...raidsOf(state).log].slice(0, LOG_SIZE) } });

// ===== الاعتداءات الصغيرة / Small raids =====

/** الذئاب تقصد الحظائر المكشوفة خارج السور / Wolves go for exposed barns outside the wall */
function wolves(state: GameState, defs: GameDefinitions, kind: ThreatKind, at: number): GameState {
  const bare = unprotected(state, defs, at).filter((b) => defs.buildings.find((d) => d.id === b.buildingId)?.profession === 'herder');
  const wolf = defs.animals.find((a) => a.role === 'danger');
  const pack = wolf ? abundance(state.wild, animalById(defs, wolf.id)!) : 1;
  if (!bare.length || pack <= 0.2) return state;
  const { state: next, lost } = take(state, ['food'], lossShare(defs, kind) * pack);
  return Object.keys(lost).length ? note(next, { kind: kind.id, at, won: false, lost, hurt: 0 }) : next;
}

function theft(state: GameState, defs: GameDefinitions, kind: ThreatKind, at: number): GameState {
  const rule = RULES[raidsOf(state).rule];
  const seed = `${kind.id}:${at}`;
  const chance = repelChance(cityDefence(state, defs, at) * rule.power, threatStrength(defs, state, kind));
  const { state: after, hurt } = injure(state, defs, kind, chance, rule.wounds);
  if (luck(seed) < chance) return note(after, { kind: kind.id, at, won: true, lost: {}, hurt });
  const goods = lootable(defs, state);
  const pick = goods[Math.floor(luck(`${seed}:what`) * goods.length)];
  const { state: next, lost } = take(after, pick ? [pick] : [], lossShare(defs, kind));
  return note(next, { kind: kind.id, at, won: false, lost, hurt });
}

/** الرحلات التي قد يُكمن لها: على الطريق وتحمل بضاعة وطريقها بلا نقطة حراسة / Trips that may be ambushed: on the road, laden, with no guard post on their way */
const exposed = (state: GameState, at: number): Trip[] => realmOf(state).trips.filter((t) =>
  t.kind !== 'guards' && at >= t.departs && at < t.returns && !realmOf(state).villages[t.village]?.post && Object.keys((t.reached ? t.back : t.cargo) ?? {}).length > 0);

function ambush(state: GameState, defs: GameDefinitions, kind: ThreatKind, at: number): GameState {
  const trips = exposed(state, at);
  const seed = `${kind.id}:${at}`;
  const trip = trips[Math.floor(luck(`${seed}:who`) * trips.length)];
  if (!trip) return state;
  const chance = repelChance((trip.escort ?? 0) * 2 * RULES[raidsOf(state).rule].power, threatStrength(defs, state, kind));
  if (luck(seed) < chance) return note(state, { kind: kind.id, at, won: true, lost: {}, hurt: 0, village: trip.village });
  const load = (trip.reached ? trip.back : trip.cargo) ?? {};
  // نصيب من الحمولة، ولا يتجاوز من أي مورد الحد نفسه من مخزون المدينة / A share of the load, and of no resource more than the same limit of the city's stock
  const share = Object.entries(load).reduce((s, [id, n]) => Math.min(s, ((state.resources[id] ?? 0) * defs.world.raidMaxLossPercent) / 100 / n), Math.max(0, kind.lossPercent) / 100);
  const lost = Object.fromEntries(Object.entries(load).map(([id, n]) => [id, Math.floor(n * share)]).filter(([, n]) => (n as number) > 0)) as Amounts;
  if (!Object.keys(lost).length) return state;
  const less = (goods: Amounts) => Object.fromEntries(Object.entries(goods).map(([id, n]) => [id, Math.max(0, n - (lost[id] ?? Math.floor(n * share)))]));
  // ما ضاع في الذهاب ينقص ثمنه في العودة / What is lost on the way out lowers what comes back
  const robbed: Trip = { ...trip, ...(!trip.reached && { cargo: less(trip.cargo) }), ...(trip.back && { back: less(trip.back) }) };
  const realm = realmOf(state);
  return note({ ...state, realm: { ...realm, trips: realm.trips.map((t) => (t === trip ? robbed : t)) } }, { kind: kind.id, at, won: false, lost, hurt: 0, village: trip.village });
}

const strike = (state: GameState, defs: GameDefinitions, kind: ThreatKind, at: number): GameState => {
  if (kind.role === 'wolves') return wolves(state, defs, kind, at);
  if (kind.role === 'theft') return theft(state, defs, kind, at);
  if (kind.role === 'ambush') return ambush(state, defs, kind, at);
  return kind.role === 'signs' ? note(state, { kind: kind.id, at, won: true, lost: {}, hurt: 0 }) : state;
};

// ===== العصابة / The band =====

/** فدية تُدفع فيرحلون / A ransom paid so they leave */
export const ransomOf = (state: GameState, defs: GameDefinitions): number => Math.floor(((state.resources[CURRENCY] ?? 0) * defs.world.ransomPercent) / 100);

/** فرصة كل خطة قتال / Each fighting plan's chance */
export const planChance = (state: GameState, defs: GameDefinitions, plan: Exclude<RaidPlan, 'ransom'>, now: number): number => {
  const kind = defs.threats.find((t) => t.id === state.raids?.band?.kind);
  return kind ? repelChance(cityDefence(state, defs, now) * PLANS[plan].power, threatStrength(defs, state, kind)) : 0;
};

export function checkPlan(state: GameState, defs: GameDefinitions, plan: RaidPlan): Check {
  if (!state.raids?.band) return { ok: false, reason: 'لا عصابة قريبة الآن' };
  if (plan === 'sally' && !soldiersFree(state, defs)) return { ok: false, reason: 'لا جنود في المدينة يخرجون' };
  if (plan === 'ransom' && !ransomOf(state, defs)) return { ok: false, reason: 'لا ذهب للفدية' };
  return { ok: true };
}

/** يعتمد اللاعب خطة: الفدية تصرفهم فورًا، والقتال ينتظر وصولهم / The player approves a plan: a ransom sends them off at once, a fight waits for their arrival */
export function choosePlan(state: GameState, defs: GameDefinitions, plan: RaidPlan, now: number): GameState {
  const raids = raidsOf(state);
  const band = raids.band!;
  if (plan !== 'ransom') return { ...state, raids: { ...raids, band: { ...band, plan } } };
  const gold = ransomOf(state, defs);
  const { band: _paid, ...rest } = raids;
  return note({ ...state, resources: pay(state.resources, { [CURRENCY]: gold }), raids: rest }, { kind: band.kind, at: now, won: false, lost: { [CURRENCY]: gold }, hurt: 0, ransom: true });
}

function clash(state: GameState, defs: GameDefinitions, now: number): GameState {
  const { band, ...rest } = raidsOf(state);
  const kind = defs.threats.find((t) => t.id === band!.kind);
  const calm = { ...state, raids: rest };
  if (!kind) return calm;
  const plan = PLANS[band!.plan === 'sally' ? 'sally' : 'wall'];
  const chance = repelChance(cityDefence(state, defs, now) * plan.power, threatStrength(defs, state, kind));
  const { state: after, hurt } = injure(calm, defs, kind, chance, plan.wounds);
  if (luck(`${kind.id}:${band!.lands}`) < chance) return note(after, { kind: kind.id, at: now, won: true, lost: {}, hurt });
  const { state: next, lost } = take(after, lootable(defs, state), lossShare(defs, kind));
  return note(next, { kind: kind.id, at: now, won: false, lost, hurt });
}

// ===== الزمن / Time =====

/** ما بين اعتداء وآخر: مدة الشيت بتفاوت النصف / Between one raid and the next: the sheet's time, varying by half */
const gapMs = (kind: ThreatKind, from: number): number => Math.max(1, kind.everyMinutes) * MINUTE_MS * (0.75 + 0.5 * luck(`${kind.id}:gap:${from}`));

/** يقدم الاعتداءات حتى now ويعيد ما وقع، الأقدم أولًا / Moves the raids forward to now and returns what happened, oldest first */
export function advanceRaids(state: GameState, defs: GameDefinitions, now: number): { state: GameState; incidents: Incident[] } {
  const kinds = threatsNow(defs, state);
  if (!kinds.length) return { state, incidents: [] };
  const before = raidsOf(state);
  if (now <= before.tick) return { state, incidents: [] };
  const away = before.tick > 0 && now - before.tick > AWAY_MS;
  const from = Math.max(before.tick, now - defs.world.offlineCapHours * HOUR_MS);
  const seen = before.log[0];
  let current: GameState = state;
  let next = { ...before.next };
  // من غادر والعصابة قادمة تنصرف عنه / If the player left while a band was coming, it turns away
  if (away && before.band) {
    const { band: _gone, ...rest } = before;
    current = { ...current, raids: rest };
  }
  const due: { kind: ThreatKind; at: number }[] = [];
  for (const kind of kinds) {
    let at = next[kind.id] ?? now + gapMs(kind, now);
    if (kind.large) {
      if (away) at = Math.max(at, now + GRACE_MS);
      else if (at <= now && !raidsOf(current).band) {
        current = { ...current, raids: { ...raidsOf(current), band: { kind: kind.id, lands: now + defs.world.raidWarningSeconds * 1000 } } };
        at = now + gapMs(kind, now);
      }
    } else for (; at <= now; at += gapMs(kind, at)) if (at >= from) due.push({ kind, at });
    next = { ...next, [kind.id]: at };
  }
  due.sort((a, b) => a.at - b.at);
  // في الغياب لا يقع إلا عدد محدود / While away only a limited number happen
  for (const { kind, at } of away ? due.slice(0, defs.world.awayRaidsMax) : due) current = strike(current, defs, kind, at);
  const band = raidsOf(current).band;
  if (band && now >= band.lands) current = clash(current, defs, now);
  const after = raidsOf(current);
  const fresh = seen ? after.log.slice(0, Math.max(0, after.log.indexOf(seen) < 0 ? after.log.length : after.log.indexOf(seen))) : after.log;
  return { state: { ...current, raids: { ...after, tick: now, next } }, incidents: [...fresh].reverse() };
}

// ===== حماية الطرق / Road protection =====

export function checkPost(state: GameState, defs: GameDefinitions, villageId: string): Check {
  const record = realmOf(state).villages[villageId];
  if (!villageById(defs, villageId) || !record) return { ok: false, reason: 'استكشف القرية أولًا' };
  if (record.post) return { ok: false, reason: 'على الطريق نقطة حراسة' };
  if (soldiersFree(state, defs) < defs.world.roadPostSoldiers) return { ok: false, reason: 'لا يكفي الجنود المتفرغون لحراسة الطريق' };
  const short = Object.entries(defs.world.roadPostCost).find(([id, n]) => (state.resources[id] ?? 0) < n);
  return short ? { ok: false, reason: `ينقص ${defs.resources.find((r) => r.id === short[0])?.name ?? short[0]}` } : { ok: true };
}

export function buildPost(state: GameState, defs: GameDefinitions, villageId: string): GameState {
  const realm = realmOf(state);
  return { ...state, resources: pay(state.resources, defs.world.roadPostCost), realm: { ...realm, villages: { ...realm.villages, [villageId]: { ...realm.villages[villageId], post: true } } } };
}

/** هل الطريق معرض للكمائن؟ / Is the road open to ambushes? */
export const roadAtRisk = (state: GameState, defs: GameDefinitions, villageId: string): boolean => {
  const record = realmOf(state).villages[villageId];
  return !!record && !record.post && !!ambushKind(defs, state) && (isJoined(record) || realmOf(state).trips.some((t) => t.village === villageId && t.kind !== 'scout'));
};

/** حالة الطريق على الخريطة، والخطر يسبق النشاط / The road's state on the map, danger coming before activity */
export const roadState = (defs: GameDefinitions, state: GameState, village: Village, now: number): RouteState => (roadAtRisk(state, defs, village.id) ? 'danger' : routeOf(defs, state, village, now));
