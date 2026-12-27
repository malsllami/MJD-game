// مسؤولية الملف: جلسة اللعب — تحتفظ بحالة الدولة وتطبّق عليها الأوامر وتحفظها، بلا أي علاقة بالرسم أو الواجهة
// File responsibility: play session — holds nation state, applies actions to it and saves it; no rendering or UI

import {
  advance, annexTile, checkAnnex, checkMove, checkPlacement, createInitialState, demolishBuilding, demolishRoads, moveBuilding,
  checkTorch, moveTorch, placeBuilding, placeRoadPath, placeTorch, placeWallPath, removeTorch, resumeAfterAbsence, surveyTile, civilGuardNow, hasBarracks, hasSchool, soldierBedsNow, tradesNow,
  type Check, type Resume, type RoadPathResult,
} from '../core/economy';
import { planCity, type CityPlan, type LayoutId } from '../core/city-planner';
import { checkClearing, startClearing } from '../core/frontier';
import { checkTrade, trade, type Side } from '../core/market';
import { openOutskirts } from '../core/outskirts';
import { checkBuildingUpgrade, checkUpgrade, upgradeBuilding, upgradeGovernment } from '../core/progression';
import type { BuildingDef, Decision, Deposit, GameDefinitions, GameState, Hunt, Incident, RaidPlan, RaidRule, Tile, Village, VillageMeasure, World } from '../core/types';
import { checkRecruit, recruit } from '../core/army';
import { advanceRealm, checkDeal, checkJoin, checkScout, sendDeal, sendGuards, sendScout, type Deal, type RealmEvent } from '../core/caravans';
import { realmOf, villageById } from '../core/realm';
import { advanceHunts, checkHunt, sendHunt } from '../core/hunting';
import { advanceRaids, buildPost, checkPlan, checkPost, choosePlan, raidsOf } from '../core/raids';
import { animalById } from '../core/wildlife';
import { checkVolunteer, withVolunteers } from '../core/civil-guard';
import { postingOf, postsIn } from '../core/garrison';
import { checkTraining, releaseTrained, startTraining } from '../core/training';
import { waterTheHomes } from '../core/village-water';
import { moveLine, moveWallToBorder, type LinePlan } from '../core/line-move';
import { guardRoads } from '../core/road-guard';
import { suggestCentre, type CentrePlan } from '../core/city-centre';
import { planClearing, planGroupMove, type GroupMove } from '../core/group-move';
import { planCentreMove, type CentreMove } from '../core/move-centre';
import { checkWallUpgrade, strengthenWall } from '../core/wall-strength';
import { closeGate, planGate, wholeGates, type GatePlan } from '../core/main-gates';
import { layWallRoad } from '../core/wall-road';
import { isRampart, spaceOldWall } from '../core/wall-spacing';
import type { Advice } from '../core/advice';
import { advanceDecisions, approve, cancel, checkApprove, fundedFor, setReserve, siteChosen } from '../core/decisions';
import type { SaveService } from '../services/save-service';

/** كيف بدأت الجلسة / How the session started */
export type SessionStart = { kind: 'new' } | { kind: 'resumed'; resume: Resume };

/** خبر يُروى للاعب / A piece of news told to the player */
export type GameNews = RealmEvent | { kind: 'raid'; incident: Incident } | { kind: 'hunt'; hunt: Hunt } | { kind: 'decision'; decision: Decision };

export class GameSession {
  private constructor(
    private readonly defs: GameDefinitions,
    private readonly world: World,
    private readonly saves: SaveService,
    private current: GameState,
    readonly start: SessionStart,
  ) {
    this.persist();
  }

  /** متابعة دولة محفوظة مع حساب الغياب / Continue a saved nation, crediting the absence */
  static resume(defs: GameDefinitions, world: World, saves: SaveService, saved: GameState, now: number): GameSession {
    let n = 0;
    const uid = () => `outskirts-${n++}`;
    // الحفظ الأقدم تُفتح له أرض العمل خارج السور وقناة البيوت مرة واحدة / An older save gets the land outside the wall and the homes' channel once
    const opened = openOutskirts(spaceOldWall(saved, defs), defs, world, now, uid);
    const ready = opened.outskirts && !saved.outskirts ? waterTheHomes(opened, defs, now, uid) : opened;
    const resume = resumeAfterAbsence(ready, defs, world, now);
    const session = new GameSession(defs, world, saves, resume.state, { kind: 'resumed', resume });
    session.moved = Math.min(saved.lastTick, now);
    return session;
  }

  /** دولة جديدة في الموقع المختار / New nation at the chosen site */
  static create(defs: GameDefinitions, world: World, saves: SaveService, site: { x: number; z: number }, now: number): GameSession {
    return GameSession.begin(defs, world, saves, createInitialState(defs, world, site, now));
  }

  /** البدء من حالة جاهزة، مثل قرية تأسست / Begin from a ready state, such as a founded village */
  static begin(defs: GameDefinitions, world: World, saves: SaveService, state: GameState): GameSession {
    return new GameSession(defs, world, saves, state, { kind: 'new' });
  }

  get state(): GameState {
    return this.current;
  }

  /** حساب الزمن حتى الآن / Advance time up to now */
  tick(now: number): void {
    this.current = advance(this.current, this.defs, this.world, now);
    const since = this.moved || now;
    this.moved = now;
    // الاعتداء قبل وصول القوافل، فالكمين يصيب ما كان في الطريق / Raids come before caravans arrive, so an ambush hits what was still on the road
    const raids = advanceRaids(this.current, this.defs, now);
    const realm = advanceRealm(raids.state, this.defs, now);
    const hunts = advanceHunts(realm.state, this.defs, since, now);
    // القرارات بعد وصول ما في الطريق، فتجد مواردها حاضرة / Decisions come after arrivals, so they find their resources in place
    const council = advanceDecisions(hunts.state, this.defs, this.world, now, () => crypto.randomUUID());
    this.current = council.state;
    const news: GameNews[] = [
      ...raids.incidents.map((incident) => ({ kind: 'raid' as const, incident })), ...realm.events, ...hunts.back.map((hunt) => ({ kind: 'hunt' as const, hunt })),
      ...council.done.map((decision) => ({ kind: 'decision' as const, decision })),
    ];
    this.events.push(...news);
    if (news.length) this.persist();
  }

  /** آخر وقت حُسب في هذه الجلسة، ويبدأ من آخر حفظ / The last time worked out in this session, starting from the last save */
  private moved = 0;
  private readonly events: GameNews[] = [];
  /** ما حدث على طرق القرى منذ آخر سؤال / What happened on the villages' roads since last asked */
  takeEvents(): GameNews[] {
    return this.events.splice(0);
  }

  /** ينفّذ أمرًا على قرية بعد فحصه / Carries out an order on a village after its check */
  private order(id: string, now: number, check: (v: Village) => Check, run: (v: Village) => GameState): Check {
    this.tick(now);
    const village = villageById(this.defs, id);
    if (!village) return { ok: false, reason: 'القرية غير معروفة' };
    const result = check(village);
    if (result.ok) {
      this.current = run(village);
      this.persist();
    }
    return result;
  }

  /** إرسال مستكشفين إلى قرية / Send scouts to a village */
  scout(id: string, now: number): Check {
    return this.order(id, now, (v) => checkScout(this.defs, this.current, v), (v) => sendScout(this.current, this.defs, v, now, crypto.randomUUID()));
  }

  /** إرسال قافلة بيع أو شراء أو هدية / Send a caravan that sells, buys or gives */
  deal(id: string, deal: Deal, resource: string, amount: number, escort: number, now: number): Check {
    return this.order(id, now, (v) => checkDeal(this.defs, this.current, v, deal, resource, amount, escort), (v) => sendDeal(this.current, this.defs, v, deal, resource, amount, now, crypto.randomUUID(), escort));
  }

  /** نقطة حراسة على طريق قرية / A guard post on a village's road */
  guardRoad(id: string, now: number): Check {
    return this.order(id, now, () => checkPost(this.current, this.defs, id), () => buildPost(this.current, this.defs, id));
  }

  /** رحلة صيد خاصة / A special hunting trip */
  hunt(id: string, now: number): Check {
    this.tick(now);
    const kind = animalById(this.defs, id);
    if (!kind) return { ok: false, reason: 'الصيد غير معروف' };
    const check = checkHunt(this.current, this.defs, kind, now);
    if (check.ok) {
      this.current = sendHunt(this.current, this.defs, kind, now, crypto.randomUUID());
      this.persist();
    }
    return check;
  }

  /** خطة مواجهة العصابة / The plan against the band */
  planRaid(plan: RaidPlan, now: number): Check {
    this.tick(now);
    const check = checkPlan(this.current, this.defs, plan);
    if (check.ok) {
      this.current = choosePlan(this.current, this.defs, plan, now);
      this.persist();
    }
    return check;
  }

  /** قاعدة الرد على الاعتداء الصغير / The rule for answering small raids */
  setRaidRule(rule: RaidRule): void {
    this.current = { ...this.current, raids: { ...raidsOf(this.current), rule } };
    this.persist();
  }

  /** قبول انضمام قرية: تنطلق حاميتها إليها / Accept a village joining: its garrison sets out */
  join(id: string, now: number): Check {
    return this.order(id, now, (v) => checkJoin(this.defs, this.current, v), (v) => sendGuards(this.current, this.defs, v, now, crypto.randomUUID()));
  }

  /** ما قيس داخل قرية عند آخر دخول / What was measured inside a village on the last entry */
  recordMeasure(id: string, measured: VillageMeasure): void {
    const realm = realmOf(this.current);
    const record = realm.villages[id];
    if (record?.joinedAt === undefined) return;
    this.current = { ...this.current, realm: { ...realm, villages: { ...realm.villages, [id]: { ...record, measured } } } };
  }

  /** محاولة وضع مبنى / Try to place a building */
  place(building: BuildingDef, tile: Tile, now: number): Check {
    this.tick(now);
    // مبنى قرره الديوان يُدفع مما حُجز له / A building the council decided on is paid from what was held for it
    const before = this.current;
    const funded = fundedFor(before, building.id);
    const check = checkPlacement(this.defs, this.world, funded, building, tile, now);
    if (check.ok) {
      const uid = crypto.randomUUID();
      this.current = siteChosen(before, placeBuilding(funded, building, tile, now, uid), building.id, uid, now);
      this.persist();
    }
    return check;
  }

  /** الحالة التي يُعاين بها مبنى، ومعها ما حجزه الديوان له / The state a building is previewed with, including what the council holds for it */
  stateFor(building: BuildingDef): GameState {
    return fundedFor(this.current, building.id);
  }

  // ===== ديوان الحكم / The council =====

  /** اعتماد توصية، ويبدأ حجزها فورًا / Approve a recommendation; reserving starts at once */
  approve(advice: Advice, now: number): Check {
    this.tick(now);
    const check = checkApprove(this.current, advice);
    if (check.ok) {
      this.current = approve(this.current, advice, now, crypto.randomUUID());
      this.tick(now);
      this.persist();
    }
    return check;
  }

  cancelDecision(id: string, now: number): void {
    this.tick(now);
    this.current = cancel(this.current, id, now);
    this.persist();
  }

  setReserve(percent: number): void {
    this.current = setReserve(this.current, percent);
    this.persist();
  }

  /** رسم طريق على حواف بين المربعات / Lay a road along edges between tiles */
  placeRoad(road: BuildingDef, edges: string[], now: number): RoadPathResult {
    this.tick(now);
    const result = placeRoadPath(this.current, this.defs, this.world, road, edges, now, () => crypto.randomUUID());
    this.current = result.state;
    if (result.placed) this.persist();
    return result;
  }

  /** هدم الطرق والأسوار على حواف / Remove the roads and walls on edges */
  demolishRoads(edges: string[], now: number): { removed: number; needed: number } {
    this.tick(now);
    const { free, needed } = guardRoads(this.current, this.defs, wholeGates(this.current, this.defs, edges), now);
    const { state, removed } = demolishRoads(this.current, this.defs, free);
    this.current = state;
    if (removed) this.persist();
    return { removed, needed: needed.length };
  }

  /** ما يصل مبنى أو بوابة من هذه الحواف فلا يُهدم / Which of these edges join a building or gate, so they are not demolished */
  neededRoads(edges: string[], now: number): string[] {
    this.tick(now);
    return guardRoads(this.current, this.defs, wholeGates(this.current, this.defs, edges), now).needed;
  }

  /** مسح الموارد حول مربع؛ يعيد المكامن الجديدة أو سبب الرفض / Survey around a tile; returns new deposits or the refusal */
  survey(tile: Tile, now: number): { found: Deposit[] } | { reason: string } {
    this.tick(now);
    const result = surveyTile(this.current, this.defs, this.world, tile);
    if ('reason' in result) return result;
    this.current = result.state;
    this.persist();
    return { found: result.found };
  }

  /** هدم مبنى / Demolish a building */
  demolish(uid: string, now: number): void {
    this.tick(now);
    this.current = demolishBuilding(this.current, this.defs, uid);
    this.persist();
  }

  /** محاولة نقل مبنى / Try to move a building */
  move(uid: string, tile: Tile, now: number): Check {
    this.tick(now);
    const check = checkMove(this.defs, this.world, this.current, uid, tile, now);
    if (check.ok) {
      this.current = moveBuilding(this.current, this.defs, uid, tile, now);
      this.persist();
    }
    return check;
  }

  /** محاولة ضم مربع للدولة / Try to annex a tile */
  /** رسم سور أو بوابة على حواف / Draw a wall or gate along edges */
  placeWall(wall: BuildingDef, edges: string[], now: number): RoadPathResult {
    this.tick(now);
    let n = 0;
    const result = placeWallPath(this.current, this.defs, this.world, wall, edges, now, () => `w${now.toString(36)}-${n++}`);
    // السور يأتي معه طريقه الحجري مجانًا / The wall brings its stone road with it, for free
    this.current = result.placed && isRampart(wall) ? layWallRoad(result.state, this.defs, this.world, now, wall.buildSeconds) : result.state;
    if (result.placed) this.persist();
    return result;
  }

  /** خطة نقل قطع مرسومة، بلا تغيير شيء / A plan for moving drawn pieces, changing nothing */
  planLine(edges: readonly string[], by: { x: number; z: number }, now: number): LinePlan {
    this.tick(now);
    return moveLine(this.current, this.defs, this.world, wholeGates(this.current, this.defs, edges), by, now, this.pieceIds(now));
  }

  /** خطة نقل السور كله إلى حدود القرية / A plan for moving the whole wall to the village's border */
  planBorder(now: number): LinePlan {
    this.tick(now);
    return moveWallToBorder(this.current, this.defs, this.world, now, this.pieceIds(now));
  }

  /** اعتماد خطة نقل بعد حسابها من جديد على الحالة الآن / Approve a move plan, worked out again on the present state */
  applyLine(replan: () => LinePlan): Check {
    const plan = replan();
    if (!plan.ok) return { ok: false, reason: plan.reason };
    this.current = plan.state;
    this.persist();
    return { ok: true };
  }

  /** خطة تخطيط المدينة على نموذج، بلا تغيير شيء / A plan of the city on a layout model, changing nothing */
  planCity(layout: LayoutId, now: number): CityPlan {
    this.tick(now);
    return planCity(this.current, this.defs, this.world, layout, now, this.pieceIds(now));
  }

  /** اعتماد نموذج: يُحسب من جديد على القرية الآن، ثم تُستبدل الحالة مرة واحدة / Approves a layout: worked out again on the village now, then the state is replaced in one step */
  applyCity(layout: LayoutId, now: number): CityPlan {
    const plan = this.planCity(layout, now);
    if (plan.ok) {
      this.current = plan.state;
      this.persist();
    }
    return plan;
  }

  private centre: { walls: GameState['walls']; size: number; plan: CentrePlan | null } | null = null;
  /** المركز المقترح للمدينة؛ يُحسب من جديد حين يتغير السور أو الأرض فقط / The city's suggested centre; worked out again only when the wall or the land changes */
  suggestedCentre(): CentrePlan | null {
    const { walls, territory } = this.current;
    if (this.centre?.walls !== walls || this.centre.size !== territory.length) this.centre = { walls, size: territory.length, plan: suggestCentre(this.current, this.defs, this.world) };
    return this.centre.plan;
  }

  /** خطة نقل مجموعة أو إخلاء موقع المركز، بلا تغيير شيء / A plan for moving a group or clearing the centre's site, changing nothing */
  planGroup(uids: readonly string[], target: { x: number; z: number }, now: number): GroupMove {
    this.tick(now);
    return planGroupMove(this.current, this.defs, this.world, uids, target, now);
  }

  planClearing(now: number): GroupMove {
    this.tick(now);
    return planClearing(this.current, this.defs, this.world, now);
  }

  /** خطة نقل المركز كاملة، بلا تغيير شيء / The whole centre move's plan, changing nothing */
  planCentreMove(now: number): CentreMove {
    this.tick(now);
    return planCentreMove(this.current, this.defs, this.world, now, this.pieceIds(now));
  }

  /** اعتماد خطة نقل مبانٍ بعد حسابها من جديد على الحالة الآن / Approve a building move plan, worked out again on the present state */
  applyMoves(replan: () => GroupMove): Check {
    const plan = replan();
    if (!plan.ok) return { ok: false, reason: plan.reason };
    this.current = plan.state;
    this.persist();
    return { ok: true };
  }

  /** حجز موقع المركز الجديد، أو إلغاء الحجز بلا موقع / Reserve the new centre's site, or drop the reservation when given none */
  reserveCentre(site?: { x: number; z: number }): void {
    const { centreSite: _old, ...rest } = this.current;
    this.current = site ? { ...rest, centreSite: { x: site.x, z: site.z } } : rest;
    this.persist();
  }

  private pieceIds(now: number): () => string {
    let n = 0;
    return () => `m${now.toString(36)}-${n++}`;
  }

  /** ترقية مبنى الحكم إلى المستوى التالي / Upgrade the government building to the next level */
  upgrade(now: number): Check {
    this.tick(now);
    const check = checkUpgrade(this.defs, this.current, now);
    if (check.ok) {
      this.current = upgradeGovernment(this.current, this.defs, this.world);
      this.persist();
    }
    return check;
  }

  /** وضع شعلة في نقطة، أو نقل شعلة إليها حين يُعطى uid / Place a torch at a point, or move one there when a uid is given */
  placeTorch(torch: BuildingDef, at: { x: number; z: number }, now: number, movingUid?: string): Check {
    this.tick(now);
    const check = checkTorch(this.defs, this.current, torch, at, now, movingUid);
    if (check.ok) {
      this.current = movingUid ? moveTorch(this.current, movingUid, at) : placeTorch(this.current, torch, at, now, crypto.randomUUID());
      this.persist();
    }
    return check;
  }

  /** خطة بوابة رئيسية وسطها زاوية، بلا تغيير شيء؛ from أضلاع بوابة تُنقل / A plan for a main gate centred on a corner, changing nothing; from holds a moving gate's edges */
  planGate(corner: { x: number; z: number }, now: number, from: readonly string[] = []): GatePlan {
    this.tick(now);
    return planGate(this.current, this.defs, this.world, corner, now, this.pieceIds(now), from);
  }

  /** اعتماد بوابة بعد حسابها من جديد على الحالة الآن / Approve a gate, worked out again on the present state */
  placeGate(corner: { x: number; z: number }, now: number, from: readonly string[] = []): Check {
    const plan = this.planGate(corner, now, from);
    if (!plan.ok) return { ok: false, reason: plan.reason };
    this.current = plan.state;
    this.persist();
    return { ok: true };
  }

  /** تحويل بوابة كاملة إلى سور / Turn a whole gate into wall */
  closeGate(edge: string, wall: BuildingDef, now: number): Check {
    this.tick(now);
    const { check, state } = closeGate(this.current, this.defs, edge, wall, now);
    if (check.ok) {
      this.current = state;
      this.persist();
    }
    return check;
  }

  /** إزالة شعلة / Remove a torch */
  removeTorch(uid: string, now: number): void {
    this.tick(now);
    this.current = removeTorch(this.current, this.defs, uid);
    this.persist();
  }

  /** ترقية مبنى مستوى واحدًا / Upgrade a building one level */
  upgradeBuilding(uid: string, now: number): Check {
    this.tick(now);
    const check = checkBuildingUpgrade(this.defs, this.current, uid, now);
    if (check.ok) {
      this.current = upgradeBuilding(this.current, this.defs, uid, now);
      this.persist();
    }
    return check;
  }

  /** بيع أو شراء في السوق / Buy or sell at the market */
  trade(resourceId: string, amount: number, side: Side, now: number): Check {
    this.tick(now);
    const check = checkTrade(this.current, this.defs, resourceId, amount, side, now);
    if (check.ok) {
      this.current = trade(this.current, this.defs, resourceId, amount, side);
      this.persist();
    }
    return check;
  }

  /** تدريب عامل من المساكن العامة على مهنة / Train a public-home labourer in a trade */
  train(profession: string, now: number): Check {
    this.tick(now);
    const check = checkTraining(this.defs, this.current, tradesNow(this.current, this.defs, now), profession);
    if (check.ok) {
      this.current = startTraining(this.current, this.defs, profession, hasSchool(this.current, this.defs, now), now);
      this.persist();
    }
    return check;
  }

  /** تجنيد عامل جنديًا من نوع / Recruit a labourer as a soldier of a type */
  recruit(type: string, now: number): Check {
    this.tick(now);
    const s = this.current;
    const { defs } = this;
    const check = checkRecruit(defs, s, type, { labourers: tradesNow(s, defs, now)[defs.world.publicTrade] ?? 0, beds: soldierBedsNow(s, defs, now), barracks: hasBarracks(s, defs, now) });
    if (check.ok) {
      this.current = recruit(s, defs, type, now);
      this.persist();
    }
    return check;
  }

  /** تدعيم السور كله مستوى واحدًا / Strengthen the whole wall one level */
  strengthen(now: number): Check {
    this.tick(now);
    const check = checkWallUpgrade(this.defs, this.current, now);
    if (check.ok) {
      this.current = strengthenWall(this.defs, this.current, now);
      this.persist();
    }
    return check;
  }

  /** متطوع جديد في الحراسة المدنية، أو إعادة متطوع إلى عمله / A new civil guard volunteer, or one returned to work */
  volunteer(change: 1 | -1, now: number): Check {
    this.tick(now);
    const s = this.current;
    const { defs } = this;
    const check: Check = change > 0 ? checkVolunteer(s, postingOf(s, defs, postsIn(s, defs, now).gates, 0).guardsNeeded, civilGuardNow(s, defs, now).free) : { ok: true };
    if (check.ok) {
      this.current = withVolunteers(s, change);
      this.persist();
    }
    return check;
  }

  /** إعادة مدرب إلى العمال / Return a trained resident to the labourers */
  releaseTrained(profession: string, now: number): void {
    this.tick(now);
    this.current = releaseTrained(this.current, profession);
    this.persist();
  }

  /** بدء قطع قطعة غابة لضمها / Start clearing a forest parcel to annex it */
  clear(tile: Tile, now: number): Check {
    this.tick(now);
    const check = checkClearing(this.defs, this.world, this.current, tile, now);
    if (check.ok) {
      this.current = startClearing(this.current, this.defs, this.world, tile, now, crypto.randomUUID());
      this.persist();
    }
    return check;
  }

  annex(tile: Tile, now: number): Check {
    this.tick(now);
    const check = checkAnnex(this.defs, this.world, this.current, tile);
    if (check.ok) {
      this.current = annexTile(this.current, this.defs, this.world, tile);
      this.persist();
    }
    return check;
  }

  persist(): void {
    if (!this.abandoned) this.saves.save(this.current);
  }

  /** ترك الدولة الحالية: يُمسح الحفظ ويتوقف الحفظ التلقائي / Abandon the nation: wipe the save and stop autosaving */
  abandon(): void {
    this.abandoned = true;
    this.saves.clear();
  }

  private abandoned = false;
}
