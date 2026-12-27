// مسؤولية الملف: واجهة خريطة العالم — أسماء الأقاليم وحلقة الثقة ومدة الطريق، وبطاقة القرية بأوامرها، والرحلات الجارية
// File responsibility: the world map's interface — region names with the trust ring and travel time, the village card and its orders, and the running trips

import { checkDeal, checkJoin, checkScout, dealGold, dealLimit, playerTrips, type Deal } from '../core/caravans';
import type { Check } from '../core/economy';
import { governmentLevelOf } from '../core/levels';
import { isJoined, realmOf, travelMs, tributeRates, trustOf, villageFigures, type RouteState, type Trust } from '../core/realm';
import { ambushKind, checkPost, roadState, soldiersFree } from '../core/raids';
import type { GameDefinitions, GameState, TripKind, Village } from '../core/types';
import type { MapView } from '../services/village-store';
import { formatDuration, formatNumber, parseNumber } from '../utils/format';
import { esc } from '../utils/html';
import { ROUTE_COLORS, WorldMapScene } from '../world/world-map-scene';
import { icon } from './icons';
import { liveHtml } from './live-html';

export interface WorldMapActions {
  scout(id: string): Check;
  deal(id: string, deal: Deal, resource: string, amount: number, escort: number): Check;
  guardRoad(id: string): Check;
  join(id: string): Check;
  enter(id: string, view: MapView): void;
  closed(): void;
}

const TRUST_TEXT: Record<Trust, string> = { none: 'غير معروفة', low: 'منخفضة · سماع غير مؤكد', medium: 'متوسطة · جزئية أو قديمة', high: 'مرتفعة · مؤكدة وحديثة' };
const ROUTE_TEXT: Record<RouteState, string> = { active: 'تجاري نشط', scouting: 'يحتاج إلى استطلاع', danger: 'معرض للخطر', unknown: 'غير مكتشف' };
const TRIP_TEXT: Record<TripKind, string> = { scout: 'مستكشفون', sell: 'قافلة بيع', gift: 'هدية', buy: 'قافلة شراء', guards: 'حامية', tribute: 'نصيب المملكة' };
const DEALS: { id: Deal; name: string }[] = [{ id: 'sell', name: 'بيع' }, { id: 'gift', name: 'هدية' }, { id: 'buy', name: 'شراء' }];
const SIDES = ['الشرق', 'الشمال الشرقي', 'الشمال', 'الشمال الغربي', 'الغرب', 'الجنوب الغربي', 'الجنوب', 'الجنوب الشرقي'];
const REFRESH_MS = 500;
const lasting = (ms: number): string => formatDuration(Math.ceil(ms / 1000));

export class WorldMap {
  private scene: WorldMapScene | null = null;
  private selected: string | null = null;
  private deal: Deal = 'sell';
  private resource = '';
  private amount = '';
  private escort = 0;
  private note = '';
  private timer = 0;

  constructor(private readonly el: HTMLElement, private readonly context: () => { defs: GameDefinitions; state: GameState; now: number }, private readonly actions: WorldMapActions) {
    el.addEventListener('click', (e) => this.click(e.target as HTMLElement));
    el.addEventListener('input', (e) => {
      const input = e.target as HTMLInputElement;
      if (input.name !== 'amount') return;
      this.amount = input.value;
      this.renderQuote();
    });
  }

  get isOpen(): boolean {
    return !!this.scene;
  }

  open(view: MapView | null): void {
    if (this.scene) return;
    this.selected = view?.selected ?? null;
    this.el.hidden = false;
    this.el.innerHTML = `<canvas aria-label="خريطة العالم"></canvas>
      <div class="wm-labels" data-labels></div>
      <header class="wm-title glass">${icon('globe')}<b>أقاليم العالم</b></header>
      <button type="button" class="icon-btn wm-close glass" data-wm="close" aria-label="إغلاق الخريطة">${icon('close')}</button>
      <div class="wm-legend glass">${(Object.keys(ROUTE_TEXT) as RouteState[]).map((k) => `<span><i style="background:${ROUTE_COLORS[k]}"></i>${ROUTE_TEXT[k]}</span>`).join('')}</div>
      <div class="wm-trips glass" data-trips hidden></div>
      <section class="wm-card glass" data-card aria-live="polite"></section>`;
    this.scene = new WorldMapScene(this.el.querySelector('canvas')!, view, (id) => this.select(id || null), () => this.frame());
    this.refresh();
    this.timer = window.setInterval(() => this.refresh(), REFRESH_MS);
  }

  close(): void {
    if (!this.scene) return;
    window.clearInterval(this.timer);
    this.scene.dispose();
    this.scene = null;
    this.el.hidden = true;
    this.el.innerHTML = '';
    this.actions.closed();
  }

  private select(id: string | null): void {
    this.selected = id;
    this.note = '';
    this.amount = '';
    this.resource = '';
    this.deal = 'sell';
    this.refresh();
    if (id) this.scene?.focus(id);
  }

  private village(): Village | undefined {
    return this.context().defs.villages.find((v) => v.id === this.selected);
  }

  private click(target: HTMLElement): void {
    const label = target.closest<HTMLElement>('[data-region]');
    if (label) return this.select(label.dataset.region!);
    const button = target.closest<HTMLElement>('[data-wm]');
    if (!button) return;
    const act = button.dataset.wm!;
    (document.activeElement as HTMLElement | null)?.blur();
    if (act === 'close') return this.close();
    if (act === 'unselect') return this.select(null);
    const v = this.village();
    if (!v) return;
    if (act === 'enter') return this.actions.enter(v.id, { ...this.scene!.view, selected: v.id });
    if (act === 'scout') this.report(this.actions.scout(v.id), 'انطلق المستكشفون');
    else if (act === 'post') this.report(this.actions.guardRoad(v.id), 'أُقيمت نقطة الحراسة، والطريق آمن');
    else if (act.startsWith('escort:')) this.escort = Math.max(0, this.escort + Number(act.slice(7)));
    else if (act === 'join') this.report(this.actions.join(v.id), 'قبلت الانضمام، وانطلقت الحامية إلى القرية');
    else if (act === 'send') {
      const result = this.actions.deal(v.id, this.deal, this.resource, parseNumber(this.amount), this.escort);
      if (result.ok) this.escort = 0;
      if (result.ok) this.amount = '';
      this.report(result, 'انطلقت القافلة');
    } else if (act === 'max') {
      const { defs, state } = this.context();
      this.amount = String(dealLimit(defs, state, v, this.deal, this.resource));
    } else if (act.startsWith('deal:')) {
      this.deal = act.slice(5) as Deal;
      this.resource = '';
      this.amount = '';
      this.note = '';
    } else if (act.startsWith('res:')) this.resource = act.slice(4);
    this.refresh();
  }

  private report(result: Check, done: string): void {
    this.note = result.ok ? `<p class="wm-note ok">${esc(done)}</p>` : `<p class="wm-note">${esc(result.reason)}</p>`;
  }

  // ===== العرض / Rendering =====

  refresh(): void {
    if (!this.scene) return;
    const { defs, state, now } = this.context();
    const { villages, trips } = realmOf(state);
    this.scene.show({
      cityLevel: governmentLevelOf(defs, state),
      regions: defs.villages.map((v) => ({
        id: v.id, angle: v.angle, distance: v.distance, barrier: v.barrier, color: v.color, known: !!villages[v.id], joined: isJoined(villages[v.id]),
        homes: Math.min(14, 3 + 2 * villageFigures(defs, v, villages[v.id]).level), route: roadState(defs, state, v, now),
      })),
    });
    const level = governmentLevelOf(defs, state);
    const labels = defs.villages.map((v) => {
      const record = villages[v.id];
      const ring = `--trust:${Math.round(trustOf(defs, record, now).value * 100)}%;--c:${esc(v.color)}`;
      const under = record ? lasting(travelMs(defs, v, 'sell')) : level < v.discoverLevel ? `عند مستوى الحكم ${formatNumber(v.discoverLevel)}` : 'أرسل مستكشفين';
      return `<button type="button" class="wm-label${record ? '' : ' dim'}" data-region="${esc(v.id)}" aria-pressed="${v.id === this.selected}">
        <i class="ring" style="${ring}">${record ? icon(v.icon) : '<b>؟</b>'}</i><b>${record ? esc(v.name) : 'غير معروف'}</b><small>${under}</small></button>`;
    }).join('');
    liveHtml(this.el.querySelector<HTMLElement>('[data-labels]')!, `${labels}<span class="wm-label city" data-city><b>${esc(defs.world.capitalName)}</b></span>`);
    const list = this.el.querySelector<HTMLElement>('[data-trips]')!;
    list.hidden = !trips.length;
    liveHtml(list, `<b>في الطريق: ${formatNumber(playerTrips(state).length)} من ${formatNumber(defs.world.maxCaravans)}</b>${trips.map((t) => {
      const name = defs.villages.find((v) => v.id === t.village)?.name ?? '';
      const going = !t.reached && now < t.arrives;
      const left = (going ? t.arrives : t.returns) - now;
      const known = villages[t.village];
      return `<span>${TRIP_TEXT[t.kind]} · ${known ? esc(name) : 'جهة مجهولة'}<small>${left <= 0 ? 'تنتظر مكانًا في المخزن' : `${going ? 'تصل' : 'تعود'} بعد ${lasting(left)}`}</small></span>`;
    }).join('')}`);
    this.renderCard();
    this.renderQuote();
  }

  private frame(): void {
    if (!this.scene) return;
    const { state } = this.context();
    this.scene.moveTrips(realmOf(state).trips, Date.now());
    this.el.querySelectorAll<HTMLElement>('.wm-label').forEach((label) => {
      const p = this.scene!.project(label.dataset.region ?? null);
      label.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -100%)`;
      label.style.visibility = p.visible ? 'visible' : 'hidden';
    });
  }

  private renderCard(): void {
    const el = this.el.querySelector<HTMLElement>('[data-card]')!;
    const v = this.village();
    el.hidden = !v;
    if (!v) return;
    const typing = document.activeElement?.closest('[data-card]') && (document.activeElement as HTMLInputElement).name === 'amount';
    if (typing) return;
    const scroll = el.querySelector('.wm-body')?.scrollTop ?? 0;
    if (liveHtml(el, this.card(v))) {
      const body = el.querySelector('.wm-body');
      if (body) body.scrollTop = scroll;
      const input = el.querySelector<HTMLInputElement>('[name="amount"]');
      if (input) input.value = this.amount;
    }
  }

  private card(v: Village): string {
    const { defs, state, now } = this.context();
    const record = realmOf(state).villages[v.id];
    const name = (id: string) => esc(defs.resources.find((r) => r.id === id)?.name ?? id);
    const list = (goods: Record<string, number>) => Object.entries(goods).filter(([, n]) => n >= 1).map(([id, n]) => `${formatNumber(Math.floor(n))} ${name(id)}`).join('، ');
    const side = SIDES[Math.round(v.angle / 45) % 8];
    const scout = checkScout(defs, state, v);
    const scoutButton = `<button type="button" class="wm-btn" data-wm="scout" ${scout.ok ? '' : 'disabled'}>أرسل مستكشفين<small>${list(defs.world.scoutCost)} · ${lasting(2 * travelMs(defs, v, 'scout'))} ذهابًا وإيابًا</small></button>`;
    const why = scout.ok ? '' : `<p class="wm-note">${esc(scout.reason)}</p>`;
    const head = (title: string, sub: string) => `<header><div><h2>${title}</h2><small>${sub}</small></div><button type="button" class="icon-btn" data-wm="unselect" aria-label="إغلاق البطاقة">${icon('close')}</button></header>`;
    if (!record) return `${head('غير معروف', `جهة ${side}`)}<div class="wm-body"><p>لا أخبار من هذه الجهة بعد. يعود المستكشفون بما يرونه، ومعرفتك تزيد مع كل رحلة.</p>${this.note || why}</div><footer>${scoutButton}</footer>`;

    const trust = trustOf(defs, record, now);
    const figures = villageFigures(defs, v, record);
    const joined = isJoined(record);
    const known = record.intel >= 2;
    const sure = record.intel >= 3 || joined;
    const row = (k: string, value: string) => `<div><span>${k}</span><b>${value}</b></div>`;
    // السكان تقريبيون حتى تتأكد المعلومات / Population is approximate until confirmed
    const people = sure ? formatNumber(figures.population) : known ? `نحو ${formatNumber(Math.round(figures.population / 10) * 10)}` : 'غير معروف';
    const relation = joined ? 'منضمة إلى المملكة' : record.loyalty >= defs.world.loyaltyToJoin ? 'تعرض الانضمام' : record.loyalty > 0 ? 'صديقة' : 'محايدة';
    const facts = [
      row('السكان', people),
      row('المنتج', known ? `${name(v.product)}${sure ? ` · ${formatNumber(Math.round(figures.output[v.product] ?? 0))} في الدقيقة` : ''}` : 'غير معروف'),
      row('مستوى التطور', sure ? formatNumber(figures.level) : 'غير معروف'),
      row('العلاقة', relation),
      row('المسافة', `${formatNumber(v.distance)} كم · ${lasting(travelMs(defs, v, 'sell'))}`),
      row('الطريق', ROUTE_TEXT[roadState(defs, state, v, now)]),
      row('الثقة في المعلومات', TRUST_TEXT[trust.grade]),
      ...(known ? [row('تحتاج', list(record.need) || 'مكتفية الآن')] : []),
      ...(joined ? [row('الحامية', `${formatNumber(Object.values(record.guards ?? {}).reduce((a, n) => a + n, 0))} جنديًا`), row('ترسل في الدقيقة', list(tributeRates(defs, v, record)) || '—')] : []),
    ].join('');
    const loyalty = `<div class="wm-loyalty"><span>الولاء للمملكة</span><b>${formatNumber(Math.floor(record.loyalty))} من ${formatNumber(100)}</b><i style="--p:${Math.min(100, record.loyalty)}%;--mark:${defs.world.loyaltyToJoin}%"></i></div>`;
    const post = checkPost(state, defs, v.id);
    const posting = record.post
      ? `<p class="wm-note ok">على الطريق نقطة حراسة فيها ${formatNumber(defs.world.roadPostSoldiers)} من الجنود، فلا كمائن.</p>`
      : ambushKind(defs, state) ? `<button type="button" class="wm-btn" data-wm="post" ${post.ok ? '' : 'disabled'}>أقم نقطة حراسة على الطريق<small>${post.ok ? `${list(defs.world.roadPostCost)} · ${formatNumber(defs.world.roadPostSoldiers)} من الجنود` : esc(post.reason)}</small></button>` : '';
    const join = joined ? '' : checkJoin(defs, state, v);
    const joinPart = !join || !sure ? '' : `<button type="button" class="wm-btn gold" data-wm="join" ${join.ok ? '' : 'disabled'}>اقبل انضمامها<small>${join.ok ? `${formatNumber(v.guards)} جنود يبقون فيها لحمايتها` : esc(join.reason)}</small></button>`;
    return `${head(esc(v.name), `${esc(v.specialty)} · جهة ${side}`)}
      <div class="wm-body"><p>${esc(v.description)}</p><div class="wm-facts">${facts}</div>${loyalty}${known ? this.trade(v, name) : why}${posting}${this.note}</div>
      <footer>${joinPart}<button type="button" class="wm-btn" data-wm="enter">ادخل القرية<small>${joined ? 'ابنِ فيها وأدرها' : 'زيارة'}</small></button>${joined ? '' : scoutButton}</footer>`;
  }

  /** نموذج القافلة: نوعها وموردها وكميتها / The caravan form: its kind, resource and amount */
  private trade(v: Village, name: (id: string) => string): string {
    const record = realmOf(this.context().state).villages[v.id]!;
    const options = this.deal === 'buy' ? [v.product] : Object.keys(record.need).filter((id) => record.need[id] > 0);
    if (!options.includes(this.resource)) this.resource = options[0] ?? '';
    const tabs = DEALS.map((d) => `<button type="button" data-wm="deal:${d.id}" aria-pressed="${d.id === this.deal}">${d.name}</button>`).join('');
    if (!options.length) return `<div class="wm-trade"><nav>${tabs}</nav><p class="wm-note">القرية مكتفية الآن، وسيظهر احتياجها من جديد.</p></div>`;
    const offer = this.deal === 'buy' ? `المعروض ${formatNumber(Math.floor(record.stock))}` : '';
    const { defs, state } = this.context();
    const most = Math.min(defs.world.maxEscort, soldiersFree(state, defs));
    this.escort = Math.min(this.escort, most);
    // المرافقة تظهر حين تبدأ الكمائن / The escort shows once ambushes begin
    const escort = !ambushKind(defs, state) || record.post ? '' : `<div class="wm-res"><span>المرافقون</span><button type="button" data-wm="escort:-1" aria-label="مرافق أقل" ${this.escort ? '' : 'disabled'}>−</button><b>${formatNumber(this.escort)}</b><button type="button" data-wm="escort:1" aria-label="مرافق أكثر" ${this.escort < most ? '' : 'disabled'}>+</button><small>المتفرغون ${formatNumber(soldiersFree(state, defs))}</small></div>`;
    return `<div class="wm-trade"><nav>${tabs}</nav>
      <div class="wm-res">${options.map((id) => `<button type="button" data-wm="res:${esc(id)}" aria-pressed="${id === this.resource}">${name(id)}</button>`).join('')}<small>${offer}</small></div>
      <div class="wm-send"><input name="amount" inputmode="numeric" autocomplete="off" placeholder="الكمية" aria-label="الكمية" /><button type="button" data-wm="max">الأقصى</button><button type="button" class="gold" data-wm="send">أرسل</button></div>
      ${escort}<p class="wm-quote" data-quote></p></div>`;
  }

  /** ثمن الكمية المكتوبة أو سبب تعذرها / The typed amount's price, or why it cannot be sent */
  private renderQuote(): void {
    const el = this.el.querySelector<HTMLElement>('[data-quote]');
    const v = this.village();
    if (!el || !v) return;
    const { defs, state } = this.context();
    const amount = parseNumber(this.amount);
    const limit = `أكثر ما يمكن إرساله الآن ${formatNumber(dealLimit(defs, state, v, this.deal, this.resource))}`;
    if (!this.amount.trim()) return void (el.textContent = limit);
    const check = checkDeal(defs, state, v, this.deal, this.resource, amount, this.escort);
    const gold = formatNumber(dealGold(defs, this.deal, this.resource, amount));
    el.textContent = !check.ok ? check.reason : this.deal === 'gift' ? 'بلا مقابل، وترفع الولاء أكثر من البيع' : this.deal === 'buy' ? `تدفع ${gold} ذهب` : `تعود بـ${gold} ذهب`;
  }
}
