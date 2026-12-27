// مسؤولية الملف: لوحة "داخل المبنى" الجانبية بتبويبات — يعرض كل مبنى ما يعمله من حالة الدولة الحقيقية:
// مبنى الحكم (الدولة، الترقية، الجيش)، السكن (أفراده ومهنتهم)، مبنى العمل (العمال والإنتاج)، مركز التطوير (المهام)،
// السوق (البيع والشراء)، المخازن (الكميات والسعة)، وتبويب "المبنى" للنقل والهدم
// File responsibility: the tabbed "inside the building" side panel — each building shows what it does from the real nation state:
// government (nation, upgrade, army), housing (residents and trade), work buildings (workers and output), the development centre
// (tasks), the market (buying and selling), stores (amounts and capacity), plus a "building" tab to move and demolish

import { isCentralStore, type Tiers } from '../core/central-store';
import { buildingStatus, capacityAt, isRoad, isUnderConstruction, netRates, stageById, staffingAt, unlockGaps, type Check, richnessOf, movePercent, isFertile, stockTiers, hasBarracks, hasSchool, soldierBedsNow, tradesNow, civilGuardNow, hospitalBedsNow } from '../core/economy';
import { checkTrade, CURRENCY, hasMarket, type Side } from '../core/market';
import { factorsOf, governmentLevel, housingAt, isUpgradable, isUpgrading, levelOf, levelRow } from '../core/levels';
import { expansionQuota } from '../core/frontier';
import { canalNetwork, irrigationFactor, isIrrigated } from '../core/irrigation';
import { buildingUpgradeCost, checkBuildingUpgrade, upgradeRequirements } from '../core/progression';
import type { BuildingDef, PlacedBuilding, RaidRule } from '../core/types';
import { checkHunt } from '../core/hunting';
import { cityDefence, raidsOf, soldiersAway, threatsNow, threatStrength } from '../core/raids';
import { abundance, campYield, herdOf, huntsNow, tripKinds } from '../core/wildlife';
import { healingLeft } from '../core/wounded';
import { goodsText, incidentText } from './raid-text';
import { armyFood, armySize, checkRecruit } from '../core/army';
import { checkVolunteer } from '../core/civil-guard';
import { checkWallUpgrade, isStrengthening, wallLevelRows } from '../core/wall-strength';
import { weakPoints } from '../core/defence-report';
import { postingOf, postsIn, type Posting } from '../core/garrison';
import { inReach, isWatchTower, outerBuildings } from '../core/outer-guard';
import { checkTraining, isPublicHome, trainingSeconds } from '../core/training';
import { formatDuration, formatNumber, parseNumber } from '../utils/format';
import { esc } from '../utils/html';
import type { CentrePlan } from '../core/city-centre';
import { LAYOUTS, type CityPlan, type LayoutId } from '../core/city-planner';
import { liveHtml } from './live-html';
import { GROUPS, planPicture } from './plan-preview';
import { icon } from './icons';
import type { PanelContext } from './ministries-panel';
import { signed, table } from './table';

/** ما تعرضه اللوحة: مبنى الحكم أو مبنى موضوع / What the panel shows: the government building or a placed building */
export type PanelTarget = { kind: 'government' } | { kind: 'building'; uid: string };

/** أوامر اللوحة التي ينفذها المتحكم / Panel commands carried out by the controller */
export interface PanelActions {
  upgrade(): Check;
  upgradeBuilding(uid: string): Check;
  trade(resourceId: string, amount: number, side: Side): Check;
  /** تدريب عامل على مهنة، أو إعادة مدرب إلى العمال / Train a labourer in a trade, or return a trained one to the labourers */
  train(profession: string): Check;
  release(profession: string): void;
  /** تجنيد عامل جنديًا من نوع / Recruit a labourer as a soldier of a type */
  recruit(type: string): Check;
  /** متطوع جديد في الحراسة المدنية، أو إعادته إلى عمله / A new civil guard volunteer, or one returned to work */
  volunteer(change: 1 | -1): Check;
  /** تدعيم السور كله مستوى واحدًا / Strengthen the whole wall one level */
  strengthen(): Check;
  /** رحلة صيد خاصة، وقاعدة الرد على الاعتداء الصغير / A special hunting trip, and the rule for answering small raids */
  hunt(id: string): Check;
  raidRule(rule: RaidRule): void;
  /** يعرض موضعًا على الخريطة / Shows a place on the map */
  show(x: number, z: number): void;
  /** خطة نموذج تخطيط للعرض، ثم معاينته على الأرض / A layout model's plan for showing, then its preview on the ground */
  plan(layout: LayoutId): CityPlan;
  previewLayout(layout: LayoutId): void;
  /** المركز الجديد: المقترح والمحجوز، ومعاينته على الأرض، وإلغاء حجزه / The new centre: suggested and reserved, its preview on the ground, and dropping the reservation */
  centre(): { suggested: CentrePlan | null; reserved: boolean; occupied: number };
  clearCentre(): void;
  /** معاينة نقل القصر وما يتبعه إلى الموقع المحجوز / Preview moving the palace and what follows it to the reserved site */
  moveCentre(): void;
  previewCentre(): void;
  releaseCentre(): void;
  move(uid: string): void;
  /** كم مبنى من نوعه يمكن نقله معه؛ صفر لما لا يُنقل / How many of its kind can move with it; zero for what cannot move */
  groupSize(uid: string): number;
  moveGroup(uid: string): void;
  demolish(uid: string): void;
}

type Kind = 'hunting' | 'hospital' | 'government' | 'army' | 'command' | 'watch' | 'housing' | 'work' | 'development' | 'market' | 'storage';
interface Tab {
  id: string;
  name: string;
  body: () => string;
  /** شريط ثابت أعلى المحتوى خارج التمرير، للأمر الأهم / A fixed strip above the scrolling part, for the main command */
  lead?: () => string;
}

export class BuildingPanel {
  private target: PanelTarget | null = null;
  private tab = '';
  private resource = '';
  private pendingDemolish = 0;
  private message = '';
  private planned = { key: '', cards: '' };

  constructor(
    private readonly el: HTMLElement,
    private readonly context: () => PanelContext,
    private readonly picture: (def: BuildingDef) => Promise<string>,
    private readonly actions: PanelActions,
    private readonly onClose: () => void,
  ) {
    el.addEventListener('click', (e) => this.onClick(e.target as HTMLElement));
  }

  get current(): PanelTarget | null {
    return this.target;
  }

  open(target: PanelTarget): void {
    this.target = target;
    this.tab = '';
    this.message = '';
    this.pendingDemolish = 0;
    this.el.hidden = false;
    // الأجزاء ثابتة ويتغير محتواها فقط، فيبقى موضع التمرير / The parts stay and only their content changes, so the scroll position holds
    this.el.innerHTML = `
      <header class="bp-head">
        <span class="bp-pic" data-pic></span>
        <div class="bp-title" data-title></div>
        <button type="button" class="icon-btn" data-close aria-label="إغلاق">✕</button>
      </header>
      <nav class="tabs bp-tabs" role="tablist"></nav>
      <div class="bp-lead" hidden></div>
      <div class="bp-body"></div>`;
    this.showPicture();
    this.render(true);
  }

  close(): void {
    this.target = null;
    this.el.hidden = true;
    this.el.innerHTML = '';
  }

  /** تحديث المحتوى دون إزعاج الكتابة في حقل الكمية / Refresh without disturbing typing in the amount field */
  refresh(): void {
    if (!this.target) return;
    if (this.el.contains(document.activeElement) && document.activeElement instanceof HTMLInputElement) return;
    this.render(false);
  }

  private placed(): PlacedBuilding | null {
    const t = this.target;
    return t?.kind === 'building' ? this.context().state.buildings.find((b) => b.uid === t.uid) ?? null : null;
  }

  private kindOf(def: BuildingDef): Kind {
    const { world } = this.context().defs;
    if (def.id === world.marketBuilding) return 'market';
    if (def.id === world.huntingCamp) return 'hunting';
    if (def.id === world.hospitalBuilding && this.context().defs.soldierTypes.length) return 'hospital';
    if (def.id === world.commandBuilding) return 'command';
    if (isWatchTower(def)) return 'watch';
    if (def.id === world.developmentBuilding) return 'development';
    if (Object.keys(def.storage).length) return 'storage';
    if (def.housing > 0) return 'housing';
    if (def.soldierBeds > 0) return 'army';
    return 'work';
  }

  /** صورة المبنى تُطلب مرة عند فتح النافذة / The building's picture is requested once, when the panel opens */
  private showPicture(): void {
    const id = this.placed()?.buildingId;
    const def = this.context().defs.buildings.find((b) => b.id === id);
    const slot = this.part('[data-pic]');
    if (def && !isRoad(def)) void this.picture(def).then((src) => { slot.innerHTML = `<img src="${src}" alt="">`; }).catch(() => undefined);
    else slot.innerHTML = icon(def ? 'road' : 'shield');
  }

  private part(selector: string): HTMLElement {
    return this.el.querySelector<HTMLElement>(selector)!;
  }

  /** now: استجابة لضغطة اللاعب، فلا ينتظر رفع إصبعه / now: the answer to the player's tap, so it does not wait for the finger to lift */
  private render(now: boolean): void {
    const ctx = this.context();
    const placed = this.placed();
    if (this.target?.kind === 'building' && !placed) return this.close();
    const def = placed ? ctx.defs.buildings.find((b) => b.id === placed.buildingId)! : null;
    const kind: Kind = def ? this.kindOf(def) : 'government';
    const tabs = this.tabsFor(kind, def, placed);
    if (!tabs.some((t) => t.id === this.tab)) this.tab = tabs[0].id;
    const active = tabs.find((t) => t.id === this.tab)!;
    const name = def?.name ?? (ctx.defs.world.governmentName || ctx.defs.world.capitalName);
    const status = placed ? this.statusText(placed) : `${ctx.defs.world.capitalName} · ${governmentLevel(ctx.defs, ctx.state).name}`;
    liveHtml(this.part('[data-title]'), `<h2>${esc(name)}</h2><small>${esc(status)}</small>`, now);
    const nav = this.part('.bp-tabs');
    nav.style.gridTemplateColumns = `repeat(${tabs.length}, minmax(0, 1fr))`;
    liveHtml(nav, tabs.map((t) => `<button type="button" role="tab" data-tab="${t.id}" aria-selected="${t.id === this.tab}">${esc(t.name)}</button>`).join(''), now);
    liveHtml(this.part('.bp-body'), active.body(), now);
    // نتيجة الأمر مع زره في الشريط الثابت، فتُرى مهما كان التمرير / A command's result sits with its button in the fixed strip, seen wherever the scroll is
    const lead = `${active.lead?.() ?? ''}${this.message ? `<p class="panel-note bp-msg">${esc(this.message)}</p>` : ''}`;
    const strip = this.part('.bp-lead');
    strip.hidden = !lead;
    liveHtml(strip, lead, now);
  }

  private statusText(placed: PlacedBuilding): string {
    const ctx = this.context();
    const level = `المستوى ${formatNumber(levelOf(placed, ctx.now))}`;
    if (isUpgrading(placed, ctx.now)) return `${level} · يُرقّى · ${formatDuration(Math.ceil((placed.upgradeCompletesAt! - ctx.now) / 1000))}`;
    return `${level} · ${this.statusOnly(placed)}`;
  }

  private statusOnly(placed: PlacedBuilding): string {
    const ctx = this.context();
    const status = buildingStatus(placed, ctx.state, ctx.defs, ctx.now);
    const profession = (id: string) => ctx.defs.professions.find((p) => p.id === id)?.name ?? id;
    const resource = (id: string) => ctx.defs.resources.find((r) => r.id === id)?.name ?? id;
    switch (status.kind) {
      case 'constructing': return `تحت الإنشاء · ${formatDuration(Math.ceil((placed.completesAt - ctx.now) / 1000))}`;
      case 'disconnected': return 'متوقف · لا يصله طريق متصل بمبنى الحكم';
      case 'stopped': return `متوقف · ينقصه ${status.missing.map(resource).join('، ')}`;
      case 'understaffed': return `متوقف · ينقصه عمال (${profession(status.profession)})`;
      default: return 'يعمل';
    }
  }

  private tabsFor(kind: Kind, def: BuildingDef | null, placed: PlacedBuilding | null): Tab[] {
    const building: Tab = { id: 'building', name: 'المبنى', body: () => this.levelSection(def!, placed!) + this.buildingTab(def!) };
    switch (kind) {
      case 'government':
        return [
          { id: 'nation', name: 'الدولة', body: () => this.centreCard() + this.nationTab() },
          { id: 'upgrade', name: 'الترقية', body: () => this.upgradeTab(), lead: () => this.upgradeLead() },
          { id: 'army', name: 'الجيش', body: () => this.armyTab() },
        ];
      case 'hunting':
        return [{ id: 'hunting', name: 'الصيد', body: () => this.huntingTab() }, { id: 'work', name: 'العمل', body: () => this.workTab(def!, placed!) }, building];
      case 'hospital':
        return [{ id: 'hospital', name: 'المصابون', body: () => this.hospitalTab() }, building];
      case 'watch':
        return [{ id: 'watch', name: 'الحراسة', body: () => this.watchTab(placed!) }, building];
      case 'command':
        return [{ id: 'command', name: 'القيادة', body: () => this.commandTab(placed!) }, { id: 'army', name: 'الجنود', body: () => this.armyTab() }, building];
      case 'army':
        return [{ id: 'army', name: 'الجنود', body: () => this.armyTab() }, building];
      case 'housing':
        return [
          { id: 'residents', name: 'السكان', body: () => this.residentsTab(def!, placed!) },
          ...(isPublicHome(def!, this.context().defs) ? [{ id: 'training', name: 'التدريب', body: () => this.trainingTab() }] : []),
          building,
        ];
      case 'development':
        return [{ id: 'tasks', name: 'المهام', body: () => this.upgradeTab() + this.lockedList(), lead: () => this.upgradeLead() }, { id: 'layout', name: 'التخطيط', body: () => this.layoutTab() }, building];
      case 'market':
        return [{ id: 'trade', name: 'التجارة', body: () => this.tradeTab() }, { id: 'work', name: 'العمال', body: () => this.workTab(def!, placed!) }, building];
      case 'storage':
        return [{ id: 'stock', name: 'المخزون', body: () => this.storageTab(def!, placed!) }, building];
      default:
        return [{ id: 'work', name: 'العمل', body: () => this.workTab(def!, placed!) }, building];
    }
  }

  /** بيانات الدولة العامة / The nation's general data */
  private nationTab(): string {
    const { defs, state, now } = this.context();
    const byId = new Map(defs.buildings.map((b) => [b.id, b]));
    const done = state.buildings.filter((b) => !isUnderConstruction(b, now));
    const count = (pick: (d: BuildingDef) => boolean) => done.filter((b) => { const d = byId.get(b.buildingId); return !!d && pick(d); }).length;
    const professions = tradesNow(state, defs, now);
    const rates = netRates(state, defs, now);
    const caps = capacityAt(state, defs, now);
    const stats: [string, string][] = [
      ['المرحلة', stageById(defs, state.stage).name],
      ['مستوى الحكم', governmentLevel(defs, state).name],
      ['أقصى مستوى للمباني', formatNumber(governmentLevel(defs, state).maxBuildingLevel)],
      ...(() => {
        const quota = expansionQuota(defs, state, now);
        return quota.allowed === null ? [] : [['قطع التوسع', `${formatNumber(quota.used)} من ${formatNumber(quota.allowed)}`] as [string, string]];
      })(),
      ['السكان', formatNumber(Math.floor(state.population))],
      ['المباني المكتملة', formatNumber(done.length)],
      ['المزارع والحظائر', formatNumber(count((d) => d.workers > 0 && (d.profession === 'farmer' || d.profession === 'herder')))],
      ['المناجم والمنقبون', formatNumber(count((d) => !!d.requiresDeposit))],
      ['قطع الطرق', formatNumber(state.roads.length)],
      ['مساحة الدولة', `${formatNumber(state.territory.length)} مربعًا`],
      ['الخزينة', `${formatNumber(Math.floor(state.resources[CURRENCY] ?? 0))} ذهب`],
    ];
    const people = defs.professions.map((p) => [esc(p.name), formatNumber(professions[p.id] ?? 0)]).filter((r) => r[1] !== formatNumber(0));
    const economy = defs.resources.map((r) => [
      `${icon(r.icon)} ${esc(r.name)}`,
      `${formatNumber(Math.floor(state.resources[r.id] ?? 0))}${Number.isFinite(caps[r.id]) ? ` / ${formatNumber(caps[r.id])}` : ''}`,
      signed(rates[r.id] ?? 0),
    ]);
    return `<dl class="stats">${stats.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      <h3>السكان حسب المهنة</h3>${people.length ? table(['المهنة', 'العدد'], people) : '<p class="panel-note">لا سكان بعد؛ ابنِ مساكن.</p>'}
      <h3>الاقتصاد</h3>${table(['المورد', 'المخزون / السعة', 'الصافي في الدقيقة'], economy)}`;
  }

  /** نماذج التخطيط بصور محسوبة من القرية نفسها؛ تُحسب مرة لكل تغيّر في القرية / Layout models with pictures worked out from the village itself; computed once per change in the village */
  private layoutTab(): string {
    const { state, defs } = this.context();
    const key = JSON.stringify([state.buildings.map((b) => [b.uid, b.x, b.z, b.level]), state.roads.length, state.walls.length, state.territory.length]);
    if (key !== this.planned.key) this.planned = { key, cards: LAYOUTS.map((l) => ({ ...l, plan: this.actions.plan(l.id) })).map(({ id, name, about, plan }) => {
      const done = !plan.ok && !plan.moved.length;
      const note = plan.moved.length ? `ينقل ${formatNumber(plan.moved.length)} مبنى` : plan.reason;
      return `<button type="button" class="layout-card" data-layout="${id}" ${done ? 'disabled' : ''}>${planPicture(plan, defs)}<b>${esc(name)}</b><small>${esc(about)}</small><small class="fx">${esc(note)}</small></button>`;
    }).join('') };
    const legend = Object.values(GROUPS).map((g) => `<span><i style="background:${g.color}"></i>${esc(g.name)}</span>`).join('');
    return `<p class="panel-note">اختر نموذجًا لتراه على الأرض مع تكلفته. لا يتغير شيء حتى تعتمده.</p><div class="legend">${legend}</div><div class="layouts">${this.planned.cards}</div>`;
  }

  /** بطاقة المركز الجديد، تظهر حين يبعد وسط المدينة عن مبنى الحكم أو حين يُحجز موقع / The new centre's card, shown when the city's middle is away from the government building or a site is reserved */
  private centreCard(): string {
    const { suggested, reserved, occupied } = this.actions.centre();
    if (!suggested && !reserved) return '';
    const text = reserved ? `موقع المركز الجديد محجوز، ولا يُبنى فيه شيء. ${occupied ? `يشغله ${formatNumber(occupied)} مبنى` : 'الموقع خالٍ'}` : `وسط المدينة صار أبعد من مبنى الحكم بنحو ${formatNumber(Math.round(suggested!.away))} مربعات`;
    return `<h3>مركز المدينة</h3><p class="panel-note">${esc(text)}</p><div class="bp-pair">${suggested ? '<button type="button" class="text-btn" data-centre="show">راجع الموقع المقترح</button>' : ''}${reserved && occupied ? '<button type="button" class="text-btn ok" data-centre="clear">أخلِ الموقع</button>' : ''}${reserved && !occupied ? '<button type="button" class="text-btn ok" data-centre="move">انقل المركز</button>' : ''}${reserved ? '<button type="button" class="text-btn" data-centre="release">إلغاء الحجز</button>' : ''}</div>`;
  }

  /** شروط الترقية / Upgrade conditions */
  private upgradeTab(): string {
    const { defs, state, now } = this.context();
    const req = upgradeRequirements(defs, state, now);
    if (!req) return '<p class="panel-note">بلغ مبنى الحكم أعلى مستوى.</p>';
    const list = req.items.map((r) => `<li class="${r.met ? 'done' : ''}"><i>${r.met ? '✓' : ''}</i>${esc(r.label)}</li>`).join('');
    return `<p class="panel-note">الترقية إلى ${esc(req.stage)}: أُنجز ${formatNumber(req.items.filter((r) => r.met).length)} من ${formatNumber(req.items.length)}</p><ul class="tasks">${list}</ul>`;
  }

  /** زر الترقية، ومعه ما ينقص حين يكون معطلًا / The upgrade button, with what is missing while it is disabled */
  private upgradeLead(): string {
    const { defs, state, now } = this.context();
    const req = upgradeRequirements(defs, state, now);
    if (!req) return '';
    if (this.target?.kind !== 'government') return '<p class="panel-note">تتم الترقية من مبنى الحكم عند اكتمال الشروط.</p>';
    const missing = req.items.filter((r) => !r.met);
    const note = missing.length ? `<p class="panel-note warn">ينقص: ${esc(missing.slice(0, 2).map((r) => r.label).join('، '))}${missing.length > 2 ? ` و${formatNumber(missing.length - 2)} غيرها` : ''}</p>` : '';
    return `<button type="button" class="text-btn bp-main" data-act="upgrade" ${missing.length ? 'disabled' : ''}>ترقية مبنى الحكم إلى «${esc(req.stage)}»</button>${note}`;
  }

  /** المباني التي ستُفتح وما ينقصها / Buildings that will unlock and what they lack */
  private lockedList(): string {
    const { defs, state, now } = this.context();
    const order = stageById(defs, state.stage).order;
    const locked = defs.buildings.filter((b) => !isRoad(b) && stageById(defs, b.stage).order <= order && unlockGaps(b, state, defs, now).length);
    if (!locked.length) return '';
    return `<h3>مبانٍ ستُفتح</h3><ul class="tasks">${locked.map((b) => `<li><i></i>${esc(b.name)}: ${esc(unlockGaps(b, state, defs, now).join('، '))}</li>`).join('')}</ul>`;
  }

  private residentsTab(def: BuildingDef, placed: PlacedBuilding): string {
    const { defs, now } = this.context();
    const profession = defs.professions.find((p) => p.id === def.profession)?.name ?? 'عامة';
    const isPublic = isPublicHome(def, defs);
    const residents = Math.floor(placed.residents ?? 0);
    const capacity = housingAt(def, factorsOf(defs, placed, now).population);
    const consumption = Object.entries(def.consumption).map(([id, n]) => `${formatNumber(n)} ${defs.resources.find((r) => r.id === id)?.name ?? id}`).join('، ');
    return `<dl class="stats">
        <div><dt>السكان</dt><dd>${formatNumber(residents)} من ${formatNumber(capacity)}</dd></div>
        <div><dt>المهنة</dt><dd>${esc(profession)}</dd></div>
      </dl>
      <i class="meter wide" style="--p:${Math.round((residents / Math.max(1, capacity)) * 100)}%"></i>
      <p class="panel-note">${consumption ? `يستهلك في الدقيقة: ${esc(consumption)}` : 'لا يستهلك موارد'}. ${isPublic ? 'سكانه عمال، ويمكن تدريبهم على أي مهنة من تبويب «التدريب».' : 'سكانه يعملون في مباني مهنتهم.'}</p>`;
  }

  /** تدريب العمال: لكل مهنة من لديك ومن تحتاجه مبانيها، وزرا التدريب والإعادة / Training labourers: per trade, who you have and who its buildings need, with train and return buttons */
  private trainingTab(): string {
    const { defs, state, now } = this.context();
    const { publicTrade, trainingGold } = defs.world;
    const pool = tradesNow(state, defs, now);
    const needs: Record<string, number> = {};
    const crew = staffingAt(state, defs, now);
    for (const b of state.buildings) {
      const trade = defs.buildings.find((d) => d.id === b.buildingId)?.profession;
      if (trade) needs[trade] = (needs[trade] ?? 0) + (crew.get(b.uid)?.needed ?? 0);
    }
    const learning = (id: string) => (state.training ?? []).filter((t) => t.profession === id && t.completesAt > now);
    const rows = defs.professions.filter((p) => p.id !== publicTrade).map((p) => {
      const busy = learning(p.id);
      const have = pool[p.id] ?? 0;
      const need = needs[p.id] ?? 0;
      const check = checkTraining(defs, state, pool, p.id);
      return [
        `${icon(p.icon)} ${esc(p.name)}`,
        `<span class="${have < need ? 'neg' : ''}">${formatNumber(have)} / ${formatNumber(need)}</span>${busy.length ? `<br><small>يتدرب ${formatNumber(busy.length)} · ${formatDuration(Math.ceil((Math.min(...busy.map((t) => t.completesAt)) - now) / 1000))}</small>` : ''}`,
        `<span class="steps"><button type="button" class="step" data-release="${esc(p.id)}" aria-label="إعادة ${esc(p.name)} إلى العمال" ${(state.trained?.[p.id] ?? 0) > 0 ? '' : 'disabled'}>−</button><button type="button" class="step" data-train="${esc(p.id)}" aria-label="تدريب ${esc(p.name)}" ${check.ok ? '' : 'disabled'}>+</button></span>`,
      ];
    });
    const free = pool[publicTrade] ?? 0;
    const school = hasSchool(state, defs, now);
    return `<p class="panel-note">العمال: ${formatNumber(free)}، تحتاج مبانيهم ${formatNumber(needs[publicTrade] ?? 0)}. تدريب الواحد ${formatNumber(trainingGold)} ذهب ومدته ${formatDuration(trainingSeconds(defs, school))}${school ? ' بفضل المدرسة' : ''}.</p>${table(['المهنة', 'لديك / تحتاج', 'تدريب'], rows)}`;
  }

  /** الجيش: العدد والأسرّة والغذاء، ثم كل نوع بعدده وتجهيزه وزر تجنيده / The army: size, beds and food, then each type with its number, equipment and recruit button */
  private armyTab(): string {
    const { defs, state, now } = this.context();
    if (!defs.soldierTypes.length) return `<div class="empty">${icon('army')}<p>لم يُنشأ جيش بعد.</p></div>`;
    const beds = soldierBedsNow(state, defs, now);
    const situation = { labourers: tradesNow(state, defs, now)[defs.world.publicTrade] ?? 0, beds, barracks: hasBarracks(state, defs, now) };
    const name = (id: string) => defs.resources.find((r) => r.id === id)?.name ?? id;
    const reasons = new Set<string>();
    const civil = civilGuardNow(state, defs, now);
    const posting = this.postingNow();
    const joining = checkVolunteer(state, posting.guardsNeeded, civil.free);
    const rows = defs.soldierTypes.map((t) => {
      const busy = (state.recruits ?? []).filter((r) => r.type === t.id && r.completesAt > now);
      const check = checkRecruit(defs, state, t.id, situation);
      if (!check.ok) reasons.add(check.reason);
      return [
        `${esc(t.name)}<br><small>${esc(Object.entries(t.cost).map(([id, n]) => `${formatNumber(n)} ${name(id)}`).join('، '))}</small>`,
        `${formatNumber(state.army?.[t.id] ?? 0)}${busy.length ? `<br><small>يُجنَّد ${formatNumber(busy.length)} · ${formatDuration(Math.ceil((Math.min(...busy.map((r) => r.completesAt)) - now) / 1000))}</small>` : ''}`,
        `<button type="button" class="step" data-recruit="${esc(t.id)}" aria-label="تجنيد ${esc(t.name)}" ${check.ok ? '' : 'disabled'}>+</button>`,
      ];
    });
    // الحراسة المدنية: عمال يتناوبون بلا تجهيز ولا سرير / The civil guard: labourers taking turns, with no equipment or bed
    rows.push([
      'حراسة مدنية<br><small>نصفهم يحرس ونصفهم يعمل</small>',
      `${formatNumber(civil.enrolled)}${civil.enrolled ? `<br><small>في النوبة ${formatNumber(civil.onDuty)}</small>` : ''}`,
      `<span class="steps"><button type="button" class="step" data-volunteer="-1" aria-label="إعادة متطوع إلى عمله" ${civil.enrolled ? '' : 'disabled'}>−</button><button type="button" class="step" data-volunteer="1" aria-label="متطوع جديد" ${joining.ok ? '' : 'disabled'}>+</button></span>`,
    ]);
    const hungry = (state.hungryMinutes ?? 0) > 0 ? `<p class="panel-note warn">نفد غذاء الجنود، فتنزل رتبة جندي كل ${formatNumber(defs.world.demotionMinutes)} دقائق حتى يتوفر.</p>` : '';
    const posted = armySize(state) || civil.enrolled ? `<p class="panel-note">حراس البوابات ${formatNumber(posting.guards)} من ${formatNumber(posting.guardsNeeded)}${posting.civil ? ` ومعهم ${formatNumber(posting.civil)} من المتطوعين` : ''} · رماة الأبراج ${formatNumber(posting.archers)} من ${formatNumber(posting.archersNeeded)} · دوريات من اثنين: ${formatNumber(posting.patrols)} · في الثكنة ${formatNumber(posting.reserve)}</p>` : '';
    const blocked = reasons.size ? `<p class="panel-note warn">${esc([...reasons].join('. '))}.</p>` : '';
    return `<dl class="stats">
        <div><dt>الجنود / الأسرّة</dt><dd>${formatNumber(armySize(state))} / ${formatNumber(beds.any + beds.guards)}</dd></div>
        <div><dt>غذاؤهم في الدقيقة</dt><dd>${formatNumber(Math.round(armyFood(state, defs) * 10) / 10)}</dd></div>
      </dl>${hungry}${blocked}${table(['النوع', 'العدد', 'تجنيد'], rows)}${posted}${this.securityCard()}${this.wallCard()}
      <p class="panel-note">التجهيز يُدفع مرة واحدة بلا راتب. المجند عامل من المساكن العامة يترك المهن نهائيًا. العمال المتفرغون: ${formatNumber(situation.labourers)}.</p>`;
  }

  /** الأمن: قوة الدفاع، وقاعدة الحراس للاعتداء الصغير، وآخر ما وقع / Security: the defence, the guards' rule for small raids, and what happened lately */
  private securityCard(): string {
    const { defs, state, now } = this.context();
    const kinds = threatsNow(defs, state);
    if (!kinds.length) return '';
    const raids = raidsOf(state);
    const strongest = Math.max(...kinds.map((k) => (k.role === 'ambush' ? 0 : threatStrength(defs, state, k))));
    const rule = (id: RaidRule, name: string) => `<button type="button" class="chip${raids.rule === id ? ' on' : ''}" data-rule="${id}" aria-pressed="${raids.rule === id}">${name}</button>`;
    const log = raids.log.slice(0, 5).map((i) => `<li class="${i.won ? 'done' : ''}"><i>${i.won ? '✓' : ''}</i>${esc(incidentText(defs, i))} <small>قبل ${formatDuration(Math.max(1, Math.floor((now - i.at) / 1000)))}</small></li>`).join('');
    const away = soldiersAway(state, defs);
    return `<h3>الأمن</h3><dl class="stats">
        <div><dt>قوة الدفاع</dt><dd>${formatNumber(Math.round(cityDefence(state, defs, now)))}</dd></div>
        <div><dt>أقوى تهديد الآن</dt><dd>${formatNumber(Math.round(strongest))}</dd></div>
        <div><dt>المصابون</dt><dd>${formatNumber(state.wounded?.length ?? 0)}</dd></div>
        ${away ? `<div><dt>على الطرق</dt><dd>${formatNumber(away)}</dd></div>` : ''}
      </dl><p class="panel-note">عند السرقة: ${raids.rule === 'pursue' ? 'المطاردة أقوى، وإصاباتها أكثر' : 'لزوم المواضع أقل إصابات'}.</p>
      <div class="chips">${rule('hold', 'لزوم المواضع')}${rule('pursue', 'المطاردة')}</div>${log ? `<ul class="tasks raid-log">${log}</ul>` : '<p class="panel-note">لم يقع اعتداء بعد.</p>'}`;
  }

  /** الصيد: القطعان ووفرتها، ثم الرحلات الخاصة / Hunting: the herds and their abundance, then the special trips */
  private huntingTab(): string {
    const { defs, state, now } = this.context();
    const reasons = new Set<string>();
    const herds = defs.animals.map((a) => [`${esc(a.name)}<br><small>${esc(a.description)}</small>`, `${formatNumber(Math.floor(herdOf(state.wild, a)))} / ${formatNumber(a.max)}`, `${formatNumber(Math.round(abundance(state.wild, a) * 100))}٪`]);
    const trips = tripKinds(defs).map((a) => {
      const check = checkHunt(state, defs, a, now);
      if (!check.ok) reasons.add(`${a.name}: ${check.reason}`);
      const gain = goodsText(defs, { food: a.food * a.perTrip, gold: a.gold * a.perTrip });
      return [`${esc(a.name)}<br><small>${esc(goodsText(defs, a.cost))}</small>`, `${formatDuration(a.tripMinutes * 60)}<br><small>${esc(gain)}</small>`, `${formatNumber(a.riskPercent)}٪`, `<button type="button" class="chip" data-hunt="${esc(a.id)}" aria-label="رحلة صيد ${esc(a.name)}" ${check.ok ? '' : 'disabled'}>انطلق</button>`];
    });
    const out = huntsNow(state).map((h) => `<li><i></i>رحلة ${esc(defs.animals.find((a) => a.id === h.kind)?.name ?? '')} ${h.returns > now ? `تعود بعد ${formatDuration(Math.ceil((h.returns - now) / 1000))}` : 'عادت وتنتظر مكانًا في المخزن'}</li>`).join('');
    return `<dl class="stats"><div><dt>إنتاج المخيم من طاقته</dt><dd>${formatNumber(Math.round(campYield(state.wild, defs) * 100))}٪</dd></div></dl>
      ${table(['الحيوان', 'العدد', 'الوفرة'], herds)}<p class="panel-note">كثرة المخيمات تقلل القطعان فيقل صيدها، وهي تتكاثر حين يخف الصيد.</p>
      <h3>رحلات خاصة</h3>${out ? `<ul class="tasks">${out}</ul>` : ''}${table(['الرحلة', 'المدة والصيد', 'المخاطرة', 'إرسال'], trips)}
      ${reasons.size ? `<p class="panel-note warn">${esc([...reasons].join('. '))}.</p>` : ''}<p class="panel-note">المخاطرة احتمال العودة بنصف الصيد.</p>`;
  }

  /** المستشفى: الأسرّة، وكل مصاب ومتى يعود / The hospital: beds, and each wounded soldier with when they return */
  private hospitalTab(): string {
    const { defs, state, now } = this.context();
    const beds = hospitalBedsNow(state, defs, now);
    const wounded = state.wounded ?? [];
    const rows = wounded.map((w, i) => [esc(defs.soldierTypes.find((t) => t.id === w.type)?.name ?? w.type), i < beds ? 'على سرير' : 'ينتظر سريرًا', formatDuration(Math.ceil(healingLeft(w.left, i, beds) / 1000))]);
    return `<dl class="stats">
        <div><dt>المصابون</dt><dd>${formatNumber(wounded.length)}</dd></div>
        <div><dt>الأسرّة</dt><dd>${formatNumber(beds)}</dd></div>
      </dl>${rows.length ? table(['الجندي', 'الحال', 'يعود بعد'], rows) : '<p class="panel-note">لا مصابين الآن.</p>'}
      <p class="panel-note">المصاب لا يقاتل حتى يُشفى. العلاج على سرير ${formatNumber(defs.world.healMinutes)} دقائق، وبلا سرير ثلاثة أمثالها. ترقية المستشفى تزيد أسرّته.</p>`;
  }

  /** متانة السور الآن، وما تضيفه الترقية التالية وتكلفتها / The wall's strength now, with what the next upgrade adds and costs */
  private wallCard(): string {
    const { defs, state, now } = this.context();
    const { current, next } = wallLevelRows(defs, state, now);
    if (!current) return '';
    const name = (id: string) => defs.resources.find((r) => r.id === id)?.name ?? id;
    const check = checkWallUpgrade(defs, state, now);
    const running = isStrengthening(state, now);
    const body = running && next
      ? `<p class="panel-note">يُدعَّم إلى ${esc(next.name)} · ${formatDuration(Math.ceil((state.wallStrength!.completesAt - now) / 1000))}</p>`
      : next
        ? `<p class="panel-note">${esc(next.name)}: ${esc(next.description)}. المتانة ${formatNumber(next.strength)} · ${formatDuration(next.seconds)} · ${esc(Object.entries(next.cost).map(([id, n]) => `${formatNumber(n)} ${name(id)}`).join('، '))}</p>
        ${check.ok ? '' : `<p class="panel-note warn">${esc(check.reason)}.</p>`}<button type="button" class="text-btn bp-main" data-strengthen ${check.ok ? '' : 'disabled'}>تدعيم السور كله</button>`
        : '<p class="panel-note">بلغ أعلى متانة.</p>';
    return `<h3>متانة السور والبوابات</h3><dl class="stats">
        <div><dt>المستوى</dt><dd>${esc(current.name)}</dd></div>
        <div><dt>المتانة</dt><dd>${formatNumber(current.strength)}</dd></div>
      </dl>${body}`;
  }

  /** توزيع الجيش الآن، ومعه المتطوعون في نوبتهم / The army's posting now, with the volunteers on shift */
  private postingNow(): Posting {
    const { defs, state, now } = this.context();
    const posts = postsIn(state, defs, now);
    return postingOf(state, defs, posts.gates, posts.corners, civilGuardNow(state, defs, now).onDuty, posts.outposts.length);
  }

  /** القيادة: أين يقف كل جندي، ثم نقاط ضعف السور وكل واحدة تُعرض على الخريطة / Command: where every soldier stands, then the wall's weak points, each shown on the map */
  private commandTab(placed: PlacedBuilding): string {
    const { defs, state, now } = this.context();
    if (buildingStatus(placed, state, defs, now).kind !== 'operating') return `<div class="empty">${icon('shield')}<p>يظهر التقرير حين يعمل المركز. ${esc(this.statusOnly(placed))}</p></div>`;
    const p = this.postingNow();
    const weak = weakPoints(state, defs, p, now);
    const rows = [
      [`البوابات${p.civil ? `<br><small>منهم ${formatNumber(p.civil)} متطوعون</small>` : ''}`, formatNumber(p.guards + p.civil), formatNumber(p.guardsNeeded)],
      ['الأبراج', formatNumber(p.archers), formatNumber(p.archersNeeded)],
      ['الدوريات', formatNumber(p.patrols * 2), '—'],
      ['الثكنة', formatNumber(p.reserve), '—'],
    ];
    const list = weak.length
      ? `<h3>نقاط الضعف</h3>${table(['الموضع', 'النقص', 'الخريطة'], weak.map((w) => [esc(w.place), esc(w.lack), `<button type="button" class="chip" data-show="${w.at.x},${w.at.z}" aria-label="عرض ${esc(w.place)}">عرض</button>`]))}`
      : '<p class="panel-note">السور مغلق، وكل بوابة وبرج عليه حراسته كاملة.</p>';
    return `<dl class="stats">
        <div><dt>عدد الجنود</dt><dd>${formatNumber(armySize(state))}</dd></div>
        <div><dt>نقاط الضعف</dt><dd>${formatNumber(weak.length)}</dd></div>
      </dl>${this.securityCard()}${table(['الموقع', 'الموجود', 'المطلوب'], rows)}${list}${this.wallCard()}`;
  }

  /** برج المراقبة: هل عليه رامٍ، وما يحميه من المباني خارج السور / The watch tower: whether an archer mans it, and the buildings it protects outside the wall */
  private watchTab(placed: PlacedBuilding): string {
    const { defs, state, now } = this.context();
    const posts = postsIn(state, defs, now);
    const order = posts.outposts.findIndex((t) => t.uid === placed.uid);
    // رماة البوابات والزوايا قبل أبراج المراقبة / Gate and corner archers come before the watch towers
    const p = this.postingNow();
    const manned = order >= 0 && p.archers > p.archersNeeded - posts.outposts.length + order;
    const names = new Map(defs.buildings.map((b) => [b.id, b.name]));
    const count = new Map<string, number>();
    for (const b of outerBuildings(state, defs).filter((o) => inReach(defs, placed, o))) count.set(b.buildingId, (count.get(b.buildingId) ?? 0) + 1);
    const list = count.size ? table(['يحميه', 'العدد'], [...count].map(([id, n]) => [esc(names.get(id) ?? id), formatNumber(n)])) : '<p class="panel-note warn">لا مبنى خارج السور ضمن مداه. انقله قرب المزارع أو المراعي.</p>';
    const note = manned ? '' : `<p class="panel-note warn">${order < 0 ? esc(this.statusOnly(placed)) : `ينقصه رامٍ. الرماة ${formatNumber(p.archers)} من ${formatNumber(p.archersNeeded)}، والبوابات وأبراج السور أولًا`}.</p>`;
    return `<dl class="stats">
        <div><dt>الرامي</dt><dd>${manned ? 'في موضعه' : 'غائب'}</dd></div>
        <div><dt>المدى</dt><dd>${formatNumber(defs.world.watchTowerReach)} مربعات</dd></div>
      </dl>${note}${list}`;
  }

  private workTab(def: BuildingDef, placed: PlacedBuilding): string {
    const { defs, state, now } = this.context();
    const crew = staffingAt(state, defs, now).get(placed.uid);
    const efficiency = buildingStatus(placed, state, defs, now).kind === 'operating' ? crew?.efficiency ?? 1 : 0;
    // كامل الطاقة يشمل مضاعف مستوى المبنى / Full capacity includes the building's level factor
    const factor = factorsOf(defs, placed, now).production * richnessOf(state, placed, def, defs) * irrigationFactor(defs, placed, def, canalNetwork(state, defs, now).edges);
    const resource = (id: string) => defs.resources.find((r) => r.id === id);
    const flows = [
      ...Object.entries(def.production).map(([id, n]) => [`${icon(resource(id)?.icon ?? id)} ${esc(resource(id)?.name ?? id)}`, signed(n * factor * efficiency), formatNumber(n * factor)]),
      ...Object.entries(def.consumption).map(([id, n]) => [`${icon(resource(id)?.icon ?? id)} ${esc(resource(id)?.name ?? id)}`, signed(-n * factor * efficiency), formatNumber(-n * factor)]),
    ];
    const profession = defs.professions.find((p) => p.id === def.profession)?.name;
    const workers = crew && crew.needed
      ? `<div><dt>العمال (${esc(profession ?? '')})</dt><dd>${formatNumber(crew.assigned)} من ${formatNumber(crew.needed)}</dd></div>`
      : '<div><dt>العمال</dt><dd>لا يحتاج عمالًا</dd></div>';
    // المزرعة: خصوبة الأرض للكمية، والري للسرعة / A farm: the land's fertility for the amount, irrigation for the speed
    const farmInfo = def.model === 'field'
      ? `<div><dt>الأرض</dt><dd>${isFertile(state, placed.x, placed.z) ? 'خصبة' : 'عادية'} · ${formatNumber(Math.round(richnessOf(state, placed, def, defs) * 100))}٪</dd></div>
         <div><dt>الري</dt><dd>${isIrrigated(placed, canalNetwork(state, defs, now).edges) ? `مروية · سرعة ${formatNumber(defs.world.irrigationSpeedPercent)}٪` : 'غير مروية'}</dd></div>`
      : '';
    return `<dl class="stats">${workers}<div><dt>الكفاءة</dt><dd>${formatNumber(Math.round(efficiency * 100))}٪</dd></div>${farmInfo}</dl>
      ${flows.length ? table(['المورد', 'الآن في الدقيقة', 'بكامل الطاقة'], flows) : '<p class="panel-note">لا ينتج ولا يستهلك موارد.</p>'}`;
  }

  /** البيع والشراء بأسعار الشيت / Buying and selling at sheet prices */
  private tradeTab(): string {
    const { defs, state, now } = this.context();
    if (!hasMarket(state, defs, now)) return `<div class="empty">${icon('trade')}<p>السوق لا يعمل الآن؛ تحتاج تجارًا من سكن التجار وطريقًا متصلًا.</p></div>`;
    const caps = capacityAt(state, defs, now);
    const prices = defs.marketPrices;
    if (!prices.some((p) => p.resourceId === this.resource)) this.resource = prices[0]?.resourceId ?? '';
    const name = (id: string) => defs.resources.find((r) => r.id === id)?.name ?? id;
    const rows = prices.map((p) => [
      `<button type="button" class="chip ${p.resourceId === this.resource ? 'on' : ''}" data-res="${esc(p.resourceId)}">${esc(name(p.resourceId))}</button>`,
      `${formatNumber(Math.floor(state.resources[p.resourceId] ?? 0))}${Number.isFinite(caps[p.resourceId]) ? ` / ${formatNumber(caps[p.resourceId])}` : ''}`,
      formatNumber(p.buyPrice),
      formatNumber(p.sellPrice),
    ]);
    return `${table(['المورد', 'المخزون / السعة', 'شراء', 'بيع'], rows)}
      <label class="bp-label" for="bp-qty">الكمية لـ «${esc(name(this.resource))}» (أرقام عربية أو إنجليزية)</label>
      <input id="bp-qty" class="bp-input" inputmode="numeric" autocomplete="off" data-qty>
      <p class="panel-note">رصيدك ${formatNumber(Math.floor(state.resources[CURRENCY] ?? 0))} ذهب</p>
      <div class="bp-pair">
        <button type="button" class="text-btn ok" data-act="buy">شراء</button>
        <button type="button" class="text-btn sell" data-act="sell">بيع</button>
      </div>`;
  }

  /** ما يخزنه المخزن ومخزون الدولة من كل مورد / What the store holds and the nation's stock of each resource */
  private storageTab(def: BuildingDef, placed: PlacedBuilding): string {
    const { defs, state, now } = this.context();
    const caps = capacityAt(state, defs, now);
    const running = buildingStatus(placed, state, defs, now).kind === 'operating';
    const tiers = stockTiers(state, defs, now);
    if (tiers && isCentralStore(def)) return this.centralTab(tiers, running);
    const rows = Object.entries(def.storage).map(([id, n]) => {
      const r = defs.resources.find((x) => x.id === id);
      return [`${icon(r?.icon ?? id)} ${esc(r?.name ?? id)}`, formatNumber(Math.floor(state.resources[id] ?? 0)), formatNumber(caps[id]), `+${formatNumber(n * factorsOf(defs, placed, now).production)}`];
    });
    return `${running ? '' : '<p class="panel-note warn">المخزن لا يعمل الآن فلا تُحسب سعته.</p>'}${table(['المورد', 'المخزون', 'سعة الدولة', 'يضيف هذا المخزن'], rows)}`;
  }

  /** المخزن المركزي: ما فيه، وما في الفرعية، ومتى ينتقل / The central store: what it holds, what the sub-stores hold, and when stock moves */
  private centralTab(tiers: Record<string, Tiers>, running: boolean): string {
    const { defs } = this.context();
    const amount = (n: number, cap: number) => `${formatNumber(Math.floor(n))}${Number.isFinite(cap) ? ` / ${formatNumber(cap)}` : ''}`;
    const rows = defs.resources.filter((r) => tiers[r.id]).map((r) => { const t = tiers[r.id]; return [`${icon(r.icon)} ${esc(r.name)}`, amount(t.central, t.centralCap), amount(t.sub, t.subCap)]; });
    return `${running ? '' : '<p class="panel-note warn">المخزن لا يعمل الآن فلا يدخله فائض. ما فيه محفوظ ويُصرف منه.</p>'}<p class="panel-note">يدخله ما زاد عن سعة المخازن الفرعية، ويزودها حين يهبط المورد فيها عن ${formatNumber(defs.world.centralRefillPercent)}٪ من سعتها.</p>${table(['المورد', 'المركزي', 'الفرعية'], rows)}`;
  }

  /**
   * مستوى المبنى وترقيته: ما تضيفه، وتكلفتها ومدتها، أو سبب تعذرها (ومنه أن مبنى الحكم لم يبلغ المستوى المطلوب)
   * The building's level and upgrade: what it adds, its cost and time, or why it is not possible (including the government's level)
   */
  private levelSection(def: BuildingDef, placed: PlacedBuilding): string {
    const { defs, state, now } = this.context();
    if (!isUpgradable(def) || defs.buildingLevels.length < 2) return '';
    const level = levelOf(placed, now);
    const top = Math.min(defs.buildingLevels.length, governmentLevel(defs, state).maxBuildingLevel);
    const head = `<dl class="stats"><div><dt>المستوى</dt><dd>${formatNumber(level)} من ${formatNumber(defs.buildingLevels.length)}</dd></div>
      <div><dt>يسمح مبنى الحكم حتى</dt><dd>المستوى ${formatNumber(top)}</dd></div></dl>`;
    if (isUpgrading(placed, now)) return `${head}<p class="panel-note">تجري الترقية إلى المستوى ${formatNumber(placed.level!)}؛ تكتمل بعد ${formatDuration(Math.ceil((placed.upgradeCompletesAt! - now) / 1000))}.</p>`;
    const next = (placed.level ?? 1) + 1;
    if (next > defs.buildingLevels.length) return `${head}<p class="panel-note">المبنى في أعلى مستوى.</p>`;
    const now1 = levelRow(defs, level);
    const then = levelRow(defs, next);
    const { cost, seconds } = buildingUpgradeCost(defs, def.id, next);
    const costText = Object.entries(cost).map(([id, n]) => `${formatNumber(n)} ${defs.resources.find((r) => r.id === id)?.name ?? id}`).join('، ') || 'مجانًا';
    const gains = [
      Object.keys(def.production).length || Object.keys(def.storage).length ? `الإنتاج ×${formatNumber(Math.round((then.productionFactor / now1.productionFactor) * 100) / 100)}` : '',
      def.housing || def.workers ? `السكان والعمال ×${formatNumber(Math.round((then.populationFactor / now1.populationFactor) * 100) / 100)}` : '',
      then.style !== now1.style && then.style === 'stone' ? 'يتحول إلى مبنى حجري' : '',
    ].filter(Boolean).join('، ');
    const check = checkBuildingUpgrade(defs, state, placed.uid, now);
    return `${head}<p class="panel-note">الترقية إلى المستوى ${formatNumber(next)}: ${esc(gains)} · ${esc(costText)} · ${formatDuration(seconds)}</p>
      ${check.ok ? '' : `<p class="panel-note warn">${esc(check.reason)}</p>`}
      <button type="button" class="text-btn bp-main" data-act="level-up" ${check.ok ? '' : 'disabled'}>ترقية إلى المستوى ${formatNumber(next)}</button>`;
  }

  private buildingTab(def: BuildingDef): string {
    const { defs } = this.context();
    const refund = Object.entries(def.cost).map(([id, n]) => `${formatNumber(Math.floor((n * defs.world.demolishRefundPercent) / 100))} ${defs.resources.find((r) => r.id === id)?.name ?? id}`).join('، ');
    const confirming = this.pendingDemolish > Date.now();
    return `<p class="panel-note">النقل يكلّف ${formatNumber(movePercent(defs, this.context().state, this.context().now))}٪ من تكلفة البناء، والهدم يسترد ${formatNumber(defs.world.demolishRefundPercent)}٪ (${esc(refund || 'لا شيء')}).</p>
      <div class="bp-pair">
        <button type="button" class="text-btn ok" data-act="move">نقل</button>
        ${this.actions.groupSize(this.placed()?.uid ?? '') > 1 ? '<button type="button" class="text-btn" data-act="move-group">نقل مجموعة</button>' : ''}
        <button type="button" class="text-btn sell" data-act="demolish">${confirming ? 'اضغط مرة أخرى للتأكيد' : 'هدم'}</button>
      </div>`;
  }

  private onClick(t: HTMLElement): void {
    if (t.closest('[data-close]')) {
      this.close();
      return this.onClose();
    }
    const tab = t.closest<HTMLElement>('[data-tab]')?.dataset.tab;
    if (tab) {
      this.tab = tab;
      this.message = '';
      this.render(true);
      this.part('.bp-body').scrollTop = 0;
      return;
    }
    const res = t.closest<HTMLElement>('[data-res]')?.dataset.res;
    if (res) {
      this.resource = res;
      return this.render(true);
    }
    const train = t.closest<HTMLButtonElement>('[data-train]')?.dataset.train;
    if (train) {
      const result = this.actions.train(train);
      this.message = result.ok ? '' : result.reason;
      return this.render(true);
    }
    const recruitType = t.closest<HTMLButtonElement>('[data-recruit]')?.dataset.recruit;
    if (recruitType) {
      const result = this.actions.recruit(recruitType);
      this.message = result.ok ? '' : result.reason;
      return this.render(true);
    }
    const volunteer = t.closest<HTMLButtonElement>('[data-volunteer]')?.dataset.volunteer;
    if (volunteer) {
      const result = this.actions.volunteer(volunteer === '1' ? 1 : -1);
      this.message = result.ok ? '' : result.reason;
      return this.render(true);
    }
    const hunt = t.closest<HTMLButtonElement>('[data-hunt]')?.dataset.hunt;
    if (hunt) {
      const result = this.actions.hunt(hunt);
      this.message = result.ok ? '' : result.reason;
      return this.render(true);
    }
    const rule = t.closest<HTMLElement>('[data-rule]')?.dataset.rule;
    if (rule) {
      this.actions.raidRule(rule as RaidRule);
      return this.render(true);
    }
    if (t.closest('[data-strengthen]')) {
      const result = this.actions.strengthen();
      this.message = result.ok ? '' : result.reason;
      return this.render(true);
    }
    const show = t.closest<HTMLElement>('[data-show]')?.dataset.show;
    if (show) {
      const [x, z] = show.split(',').map(Number);
      this.close();
      return this.actions.show(x, z);
    }
    const release = t.closest<HTMLButtonElement>('[data-release]')?.dataset.release;
    if (release) {
      this.actions.release(release);
      return this.render(true);
    }
    const layout = t.closest<HTMLElement>('[data-layout]')?.dataset.layout;
    if (layout) {
      this.close();
      return this.actions.previewLayout(layout as LayoutId);
    }
    const centre = t.closest<HTMLElement>('[data-centre]')?.dataset.centre;
    if (centre === 'show') {
      this.close();
      return this.actions.previewCentre();
    }
    if (centre === 'clear') {
      this.close();
      return this.actions.clearCentre();
    }
    if (centre === 'move') {
      this.close();
      return this.actions.moveCentre();
    }
    if (centre === 'release') {
      this.actions.releaseCentre();
      return this.render(true);
    }
    const act = t.closest<HTMLButtonElement>('[data-act]')?.dataset.act;
    if (!act) return;
    const placed = this.placed();
    if (act === 'upgrade') {
      const result = this.actions.upgrade();
      this.message = result.ok ? 'تمت ترقية مبنى الحكم' : result.reason;
    } else if (act === 'level-up' && placed) {
      const result = this.actions.upgradeBuilding(placed.uid);
      this.message = result.ok ? 'بدأت الترقية' : result.reason;
    } else if (act === 'buy' || act === 'sell') {
      const amount = parseNumber(this.el.querySelector<HTMLInputElement>('[data-qty]')?.value ?? '');
      const { defs, state, now } = this.context();
      const check = Number.isFinite(amount) ? checkTrade(state, defs, this.resource, amount, act, now) : { ok: false as const, reason: 'أدخل كمية صحيحة' };
      const result = check.ok ? this.actions.trade(this.resource, amount, act) : check;
      this.message = result.ok ? `تمت الصفقة: ${act === 'buy' ? 'شراء' : 'بيع'} ${formatNumber(amount)}` : result.reason;
    } else if (act === 'move-group' && placed) {
      this.close();
      return this.actions.moveGroup(placed.uid);
    } else if (act === 'move' && placed) {
      this.actions.move(placed.uid);
      return this.close();
    } else if (act === 'demolish' && placed) {
      if (this.pendingDemolish < Date.now()) this.pendingDemolish = Date.now() + 4000;
      else {
        this.actions.demolish(placed.uid);
        return this.close();
      }
    }
    this.render(true);
  }
}
