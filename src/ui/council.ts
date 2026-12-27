// مسؤولية الملف: نافذة ديوان الحكم — المجلس داخل القصر، وموجز التوصيات، وبيت المال، وتتبع القرارات
// File responsibility: the council's window — the council inside the palace, the brief of recommendations, the treasury, and following the decisions

import type { Advice } from '../core/advice';
import { councilOf, finishedOf, goalOf, MOST_RESERVE, phaseOf, progressOf, reserveOf, type Phase } from '../core/decisions';
import type { Check } from '../core/economy';
import { awaiting, kingdomAdvice, reportOf, summaryOf, type CityPart, type Figure } from '../core/kingdom';
import { accounts, balance, type Account, type Course } from '../core/treasury';
import type { Advisor, Decision } from '../core/types';
import { formatCompact, formatDualDate, formatDuration, formatNumber } from '../utils/format';
import { esc } from '../utils/html';
import { CouncilScene } from '../world/council-scene';
import { actionText, price, SEAL_DEFS, seal, tag } from './council-marks';
import { icon } from './icons';
import { liveHtml } from './live-html';
import { signed, table } from './table';

export interface CouncilActions {
  approve(advice: Advice): Check;
  cancel(id: string): void;
  setReserve(percent: number): void;
  /** اختيار موقع مبنى قرره الديوان / Choosing the site of a building the council decided on */
  site(building: string): void;
  /** عرض التوصية في موضعها من المدينة / Shows the recommendation at its place in the city */
  look(advice: Advice | null): void;
  enter(village: string): void;
  /** صورة موضع من المدينة نفسها / A picture of a place, from the city itself */
  picture(spot: { x: number; z: number }): string;
  closed(): void;
}

/** أجزاء المملكة الآن؛ الأولى العاصمة / The kingdom's parts now; the first is the capital */
export type CouncilContext = () => { parts: CityPart[]; now: number };

type Tab = 'hall' | 'brief' | 'treasury' | 'decisions';
const TABS: { id: Tab | 'eye'; name: string; icon: string }[] = [
  { id: 'hall', name: 'الديوان', icon: 'palace' }, { id: 'brief', name: 'الموجز', icon: 'tasks' }, { id: 'eye', name: 'عين المستشار', icon: 'eye' },
  { id: 'treasury', name: 'بيت المال', icon: 'gold' }, { id: 'decisions', name: 'القرارات', icon: 'chart' },
];
const TITLES: Record<Tab, string> = { hall: 'ديوان الحكم', brief: 'موجز التوصيات', treasury: 'بيت المال', decisions: 'تتبع القرارات' };
const REFRESH_MS = 1000;
/** قياس صور المواضع، وما بين صورة وأخرى حتى لا يتعطل السحب / The place pictures' size, and the pause between them so scrolling stays smooth */
const PICTURE = { width: 420, height: 180, every: 160, ahead: 1.6 } as const;
const KINGDOM = 'all';
const CAPITAL = 'capital';
const RESERVE_STEP = 5;
const FINANCE = 'finance';
const SEAL_LIFT = 6;

const COURSE: Record<Course, string> = { raise: 'زد إنتاجه', seek: 'ابحث عنه', hold: 'فائض', steady: 'متوازن' };
const STEPS: { phase: Phase; name: string }[] = [
  { phase: 'waiting', name: 'اعتُمد' }, { phase: 'reserved', name: 'حُجزت موارده' }, { phase: 'running', name: 'بدأ التنفيذ' }, { phase: 'done', name: 'اكتمل' },
];

export class Council {
  private tab: Tab = 'hall';
  private scope = KINGDOM;
  private advisor: string | null = null;
  private opened: string | null = null;
  private note = '';
  /** توصيات الخطة المختارة؛ null قبل أول موازنة / The chosen plan's recommendations; null before the first balance */
  private plan: Set<string> | null = null;
  private scene: CouncilScene | null = null;
  private readonly pictures = new Map<string, string>();
  private timer = 0;
  private camera = 0;

  constructor(private readonly el: HTMLElement, private readonly context: CouncilContext, private readonly actions: CouncilActions) {
    el.addEventListener('click', (e) => this.onClick(e.target as HTMLElement));
    window.addEventListener('keydown', (e) => e.key === 'Escape' && this.isOpen && this.close());
  }

  get isOpen(): boolean {
    return !this.el.hidden;
  }

  open(tab: Tab = this.tab): void {
    this.tab = tab;
    this.note = '';
    this.plan = null;
    this.pictures.clear();
    this.el.hidden = false;
    this.el.innerHTML = `${SEAL_DEFS}
      <header class="cn-head"><div data-title></div><button type="button" class="cn-x" data-close aria-label="إغلاق">${icon('close')}</button></header>
      <nav class="cn-scope" data-scopes aria-label="نطاق العرض"></nav>
      <div class="cn-stage" data-stage><canvas></canvas><div class="cn-seals" data-seals></div></div>
      <div class="cn-body" data-body></div>
      <div class="cn-foot" data-foot hidden></div>
      <nav class="cn-tabs">${TABS.map((t) => `<button type="button" data-tab="${t.id}">${icon(t.icon)}<span>${t.name}</span></button>`).join('')}</nav>`;
    this.go(tab);
    this.timer = window.setInterval(() => this.render(false), REFRESH_MS);
    this.camera = window.setInterval(() => this.takePicture(), PICTURE.every);
  }

  close(quiet = false): void {
    window.clearInterval(this.timer);
    window.clearInterval(this.camera);
    this.scene?.dispose();
    this.scene = null;
    this.el.hidden = true;
    this.el.innerHTML = '';
    if (!quiet) this.actions.closed();
  }

  // ===== الأوامر / Commands =====

  private go(tab: Tab): void {
    this.tab = tab;
    this.note = '';
    this.el.dataset.view = tab;
    const stage = this.part('[data-stage]');
    stage.hidden = tab !== 'hall';
    if (tab === 'hall') {
      this.scene ??= new CouncilScene(stage.querySelector('canvas')!, this.capital.defs.advisors, () => this.pinSeals());
      this.scene.resize();
    }
    this.scene?.setActive(tab === 'hall');
    this.part('[data-body]').scrollTop = 0;
    this.render(true);
  }

  private onClick(t: HTMLElement): void {
    const of = (name: string) => t.closest<HTMLElement>(`[data-${name}]`)?.dataset[name];
    if (t.closest('[data-close]')) return this.close();
    const tab = of('tab') as Tab | 'eye' | undefined;
    if (tab === 'eye') return this.actions.look(null);
    if (tab) return this.go(tab);
    const scope = of('scope');
    const advisor = of('advisor');
    const fold = of('fold');
    const toggle = of('toggle');
    const step = of('reserve');
    const cancel = of('cancel');
    const site = of('site');
    const village = of('enter');
    if (village) return this.actions.enter(village);
    if (site) return this.actions.site(site);
    const act = of('approve') ?? of('look');
    const advice = act && this.advice.find((a) => a.id === act);
    if (advice && t.closest('[data-look]')) return this.actions.look(advice);
    if (advice) this.answer(this.actions.approve(advice), 'اعتُمد القرار. تابعه في «القرارات»');
    else if (scope) this.scope = scope;
    else if (advisor === FINANCE) return this.go('treasury');
    else if (advisor) this.advisor = this.advisor === advisor ? null : advisor;
    else if (fold) this.opened = this.opened === fold ? '' : fold;
    else if (toggle) this.plan = new Set(this.plan?.has(toggle) ? [...this.plan].filter((id) => id !== toggle) : [...(this.plan ?? []), toggle]);
    else if (step) this.actions.setReserve(reserveOf(this.capital.state, this.capital.defs) + Number(step));
    else if (cancel) this.actions.cancel(cancel);
    else if (t.closest('[data-balance]')) {
      this.plan = this.balanced();
      this.note = this.plan.size ? 'اختيرت أهم التوصيات التي يكفيها المتاح' : 'المتاح لا يكفي أي توصية الآن دون المساس بالاحتياطي';
    } else if (t.closest('[data-approve-plan]')) this.approvePlan();
    else return;
    this.scene?.choose(this.advisor);
    this.render(true);
  }

  private answer(check: Check, done: string): void {
    this.note = check.ok ? done : check.reason;
  }

  private approvePlan(): void {
    const chosen = this.fundable().filter((a) => this.plan?.has(a.id));
    const approved = chosen.filter((a) => this.actions.approve(a).ok).length;
    this.plan = new Set();
    this.go('decisions');
    this.note = `اعتُمدت الخطة: ${formatNumber(approved)} من القرارات`;
  }

  // ===== البيانات / Data =====

  private get capital(): CityPart {
    return this.context().parts[0];
  }

  private get parts(): CityPart[] {
    const { parts } = this.context();
    return this.scope === KINGDOM ? parts : parts.filter((p) => (p.id ?? CAPITAL) === this.scope);
  }

  private get advice(): Advice[] {
    return kingdomAdvice(this.parts, this.context().now);
  }

  /** ما يُموَّل من بيت مال العاصمة / What the capital's treasury can fund */
  private fundable(): Advice[] {
    const { parts, now } = this.context();
    return awaiting(parts[0].state, kingdomAdvice([parts[0]], now)).filter((a) => a.action);
  }

  private balanced(): Set<string> {
    const { state, defs } = this.capital;
    return new Set(balance(state, defs, this.context().now, this.fundable()).map((a) => a.id));
  }

  private advisorOf(id: string): Advisor {
    return this.capital.defs.advisors.find((a) => a.id === id) ?? { id, name: '', focus: '', color: '#5d7078' };
  }

  private cityName(id: string | null): string {
    return this.context().parts.find((p) => p.id === id)?.name ?? '';
  }

  private part(selector: string): HTMLElement {
    return this.el.querySelector<HTMLElement>(selector)!;
  }

  // ===== العرض / Rendering =====

  private render(now: boolean): void {
    const { parts } = this.context();
    const waiting = awaiting(this.capital.state, this.advice);
    const urgent = waiting.filter((a) => a.severity === 'urgent').length;
    const running = councilOf(this.capital.state).active.length;
    const subtitle: Record<Tab, string> = {
      hall: urgent ? `${formatNumber(urgent)} من الأمور العاجلة تنتظر قرارك` : waiting.length ? 'لا أمر عاجلًا، وتوصيات تنتظر نظرك' : 'المدينة بخير، ولا توصيات الآن',
      brief: `${formatNumber(waiting.length)} توصية، الأخطر ثم الأكبر أثرًا`,
      treasury: 'خطة واحدة من كل المستشارين',
      decisions: running ? `${formatNumber(running)} قيد التنفيذ` : 'لا قرار قيد التنفيذ',
    };
    liveHtml(this.part('[data-title]'), `<h2>${TITLES[this.tab]}</h2><p>${subtitle[this.tab]}</p>`, now);
    const scopes = this.part('[data-scopes]');
    scopes.hidden = parts.length < 2 || this.tab === 'decisions';
    liveHtml(scopes, [{ id: KINGDOM, name: 'المملكة كلها' }, ...parts.map((p) => ({ id: p.id ?? CAPITAL, name: p.name }))]
      .map((s) => `<button type="button" data-scope="${esc(s.id)}" aria-pressed="${s.id === this.scope}">${esc(s.name)}</button>`).join(''), now);
    for (const b of this.el.querySelectorAll<HTMLElement>('.cn-tabs [data-tab]')) b.setAttribute('aria-current', String(b.dataset.tab === this.tab));
    const note = this.note ? `<p class="cn-note" role="status">${esc(this.note)}</p>` : '';
    const body = { hall: () => this.hall(waiting), brief: () => this.brief(waiting), treasury: () => this.treasury(), decisions: () => this.decisions() }[this.tab]();
    if (liveHtml(this.part('[data-body]'), note + body, now)) for (const slot of this.el.querySelectorAll<HTMLElement>('[data-pic]')) this.fill(slot, false);
    const foot = this.part('[data-foot]');
    foot.hidden = this.tab !== 'treasury' || this.scope !== KINGDOM && this.scope !== CAPITAL;
    if (!foot.hidden) liveHtml(foot, this.planFoot(), now);
    if (this.tab === 'hall') liveHtml(this.part('[data-seals]'), this.capital.defs.advisors.map((a) => {
      const own = waiting.filter((x) => x.advisor === a.id);
      return `<button type="button" data-advisor="${esc(a.id)}" aria-pressed="${a.id === this.advisor}" aria-label="المستشار ${esc(a.name)}">${seal(a, 40)}<b>${esc(a.name)}</b>${own.length ? `<i class="${own.some((x) => x.severity === 'urgent') ? 'urgent' : ''}">${formatNumber(own.length)}</i>` : ''}</button>`;
    }).join(''), now);
  }

  /** الأختام فوق رؤوس أصحابها في كل إطار / The seals above their owners' heads, every frame */
  private pinSeals(): void {
    if (!this.scene) return;
    for (const h of this.scene.heads()) {
      const el = this.el.querySelector<HTMLElement>(`[data-seals] [data-advisor="${h.id}"]`);
      if (el) el.style.transform = `translate(${h.x}px, ${h.y - SEAL_LIFT}px) translate(-50%, -100%)`;
    }
  }

  private figures(list: Figure[]): string {
    return `<dl class="cn-figures">${list.map((f) => `<div class="${f.tone ?? ''}"><dd>${f.text ? esc(f.text) : formatCompact(f.value)}</dd><dt>${esc(f.label)}</dt></div>`).join('')}</dl>`;
  }

  private hall(waiting: Advice[]): string {
    const { now } = this.context();
    const a = this.advisor ? this.advisorOf(this.advisor) : null;
    const mine = a ? waiting.filter((x) => x.advisor === a.id) : waiting.slice(0, 3);
    const head = a
      ? `<div class="cn-who">${seal(a, 46)}<div><h3>المستشار ${esc(a.name)}</h3><small>${esc(a.focus)}</small></div></div>${this.figures(reportOf(a.id, this.parts, now))}`
      : `<h3>حال المملكة</h3>${this.figures(summaryOf(this.parts, now))}<h3>أهم ما ينتظر قرارك</h3>`;
    const list = mine.map((x, i) => this.card(x, this.opened === null ? i === 0 : this.opened === x.id)).join('');
    const more = !a && waiting.length > mine.length ? `<button type="button" class="cn-btn ghost" data-tab="brief">كل التوصيات (${formatNumber(waiting.length)})</button>` : '';
    return head + (list || `<p class="cn-empty">${a ? 'لا توصية لديه الآن' : 'لا شيء ينتظر قرارك الآن'}</p>`) + more;
  }

  private brief(waiting: Advice[]): string {
    if (!waiting.length) return '<p class="cn-empty">لا توصيات الآن، وكل شيء يسير كما ينبغي</p>';
    return `<div class="cn-brief">${waiting.map((x) => this.card(x, true, true)).join('')}</div>`;
  }

  private rows(x: Advice): string {
    return `<dl class="cn-why"><dt>السبب</dt><dd>${esc(x.cause)}</dd><dt>إن أُهمل</dt><dd>${esc(x.neglect)}</dd><dt>الحل</dt><dd>${esc(x.remedy)}</dd></dl>`;
  }

  /** بطاقة توصية؛ المطوية عنوانها فقط / A recommendation's card; folded, only its title */
  private card(x: Advice, open: boolean, pictured = false): string {
    const a = this.advisorOf(x.advisor);
    const { state, defs } = this.capital;
    const free = Object.fromEntries(accounts(state, defs, this.context().now, []).map((r) => [r.id, r.available]));
    const spot = x.city ? undefined : x.spots[0];
    const buttons = x.city
      ? `<button type="button" class="cn-btn" data-enter="${esc(x.city)}">ادخل ${esc(this.cityName(x.city))}</button>`
      : `${x.action ? `<button type="button" class="cn-btn" data-approve="${esc(x.id)}">اعتمد</button>` : ''}${spot ? `<button type="button" class="cn-btn ghost" data-look="${esc(x.id)}">اعرض الموضع</button>` : ''}`;
    const top = `${seal(a, 34)}<span><small>${esc(a.name)}${x.city ? ` · ${esc(this.cityName(x.city))}` : ''}</small><b>${esc(x.title)}</b></span>${tag(x.severity)}`;
    return `<article class="cn-card ${x.severity}">
      ${pictured && spot ? `<div class="cn-pic" data-pic="${spot.x},${spot.z}"></div>` : ''}
      ${pictured ? `<div class="cn-top">${top}</div>` : `<button type="button" class="cn-top" data-fold="${esc(x.id)}" aria-expanded="${open}">${top}</button>`}
      ${open ? `${this.rows(x)}${x.action ? price(defs, x.cost, x.city ? undefined : free) : ''}<div class="cn-acts">${buttons}</div>` : ''}
    </article>`;
  }

  // ===== بيت المال / The treasury =====

  private treasury(): string {
    const { now, parts } = this.context();
    const part = this.scope === KINGDOM ? parts[0] : this.parts[0];
    const { state, defs } = part;
    if (part.id) return `<h3>خزينة ${esc(part.name)}</h3>${this.ledger(accounts(state, defs, now, []), part)}`;
    this.plan ??= this.balanced();
    const options = this.fundable();
    const chosen = options.filter((a) => this.plan!.has(a.id));
    const rows = accounts(state, defs, now, chosen, part.world);
    const reserve = reserveOf(state, defs);
    const others = this.scope === KINGDOM && parts.length > 1
      ? `<h3>خزائن القرى المنضمة</h3>${table(['القرية', ...defs.resources.slice(0, 4).map((r) => r.name)], parts.slice(1).map((p) => [esc(p.name), ...defs.resources.slice(0, 4).map((r) => formatCompact(Math.floor(p.state.resources[r.id] ?? 0)))]))}`
      : '';
    return `<h3>من المخزون إلى القرار</h3>${this.flow(rows, chosen)}
      <div class="cn-plan">${options.map((x) => `<button type="button" role="switch" data-toggle="${esc(x.id)}" aria-checked="${this.plan!.has(x.id)}"><i></i><span><b>${esc(x.title)}</b>${price(defs, x.cost)}</span>${tag(x.severity)}</button>`).join('') || '<p class="cn-empty">لا توصيات تحتاج تمويلًا الآن</p>'}</div>
      <h3>حساب كل مورد</h3>${this.ledger(rows, part)}
      <p class="cn-hint">المتوقع هو صافي ${formatNumber(defs.world.councilForecastMinutes)} دقيقة قادمة. المحجوز لقرارات اعتُمدت، وهو خارج الرصيد.</p>
      <div class="cn-reserve"><span><b>الاحتياطي</b><small>من سعة كل مخزن، ولا تمسه الخطة</small></span>
        <button type="button" data-reserve="${-RESERVE_STEP}" ${reserve <= 0 ? 'disabled' : ''} aria-label="إنقاص">${icon('minus')}</button><b>${formatNumber(reserve)}٪</b>
        <button type="button" data-reserve="${RESERVE_STEP}" ${reserve >= MOST_RESERVE ? 'disabled' : ''} aria-label="زيادة">${icon('plus')}</button></div>${others}`;
  }

  private ledger(rows: Account[], { defs }: CityPart): string {
    const known = rows.filter((r) => r.stock || r.net || r.held || r.plan);
    return table(['المورد', 'الرصيد', 'الاحتياطي', 'المحجوز', 'المتاح', 'المتوقع', 'بعد الخطة'], known.map((r) => {
      const def = defs.resources.find((d) => d.id === r.id)!;
      return [
        `<span class="cn-res"><i style="color:${esc(def.color)}">${icon(def.icon)}</i>${esc(def.name)}</span><small class="cn-course ${r.course}">${COURSE[r.course]}</small>`,
        formatCompact(r.stock), formatCompact(r.reserve), r.held ? formatCompact(r.held) : '—', formatCompact(r.available), signed(r.expected),
        `<b class="${r.left < 0 ? 'neg' : ''}">${r.left < 0 ? '−' : ''}${formatCompact(Math.abs(r.left))}</b>`,
      ];
    }));
  }

  /** ما يخرج من كل مورد إلى كل مستشار؛ عرض الخط من نصيبه في المتاح / What flows from each resource to each advisor; a line's width is its share of the available */
  private flow(rows: Account[], chosen: Advice[]): string {
    const { defs } = this.capital;
    const from = rows.filter((r) => r.plan > 0).sort((a, b) => b.plan / Math.max(1, b.available) - a.plan / Math.max(1, a.available)).slice(0, 5);
    const to = defs.advisors.filter((a) => chosen.some((x) => x.advisor === a.id && from.some((r) => x.cost[r.id])));
    if (!from.length || !to.length) return '<p class="cn-empty">اختر توصية لترى ما تأخذه من كل مورد</p>';
    const step = 62;
    const height = Math.max(from.length, to.length) * step;
    const y = (i: number, n: number) => (height * (i + 0.5)) / n;
    const lines = from.flatMap((r, i) => to.map((a, j) => {
      const amount = chosen.filter((x) => x.advisor === a.id).reduce((n, x) => n + (x.cost[r.id] ?? 0), 0);
      if (!amount) return '';
      const width = Math.max(2.5, Math.min(22, (amount / Math.max(1, r.available)) * 26));
      const color = esc(defs.resources.find((d) => d.id === r.id)!.color);
      const [y1, y2] = [y(i, from.length) + (j - (to.length - 1) / 2) * 7, y(j, to.length) + (i - (from.length - 1) / 2) * 6];
      return `<path d="M268 ${y1}C170 ${y1} 160 ${y2} 62 ${y2}" stroke="${color}" stroke-width="${width.toFixed(1)}"/>`;
    })).join('');
    return `<div class="cn-flow" style="height:${height}px"><svg viewBox="0 0 330 ${height}" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>
      ${from.map((r, i) => { const d = defs.resources.find((x) => x.id === r.id)!; return `<span class="from" style="top:${y(i, from.length)}px"><i style="color:${esc(d.color)}">${icon(d.icon)}</i>${esc(d.name)}<small>${formatCompact(r.plan)}</small></span>`; }).join('')}
      ${to.map((a, j) => `<span class="to" style="top:${y(j, to.length)}px" title="${esc(a.name)}">${seal(a, 48)}</span>`).join('')}</div>`;
  }

  private planFoot(): string {
    const { state, defs, world } = this.capital;
    const chosen = this.fundable().filter((a) => this.plan?.has(a.id));
    const short = accounts(state, defs, this.context().now, chosen, world).filter((r) => r.left < 0 && r.plan > 0).map((r) => defs.resources.find((d) => d.id === r.id)!.name);
    const text = !chosen.length ? 'لم تختر أي توصية' : short.length ? `الخطة تتجاوز المتاح من ${short.join(' و')}، وينتظر الزائد حتى يتوفر` : 'الاحتياطي محفوظ، والخطة لا تمسه';
    return `<p class="${short.length ? 'warn' : 'good'}">${esc(text)}</p><div class="cn-acts"><button type="button" class="cn-btn" data-approve-plan ${chosen.length ? '' : 'disabled'}>اعتمد الخطة</button><button type="button" class="cn-btn ghost" data-balance>وازنها لي</button></div>`;
  }

  // ===== القرارات / Decisions =====

  private nameOf = (uid: string): string => {
    const { state, defs } = this.capital;
    const id = state.buildings.find((b) => b.uid === uid)?.buildingId;
    return defs.buildings.find((b) => b.id === id)?.name ?? 'المبنى';
  };

  private decisions(): string {
    const { state } = this.capital;
    const { active, log } = councilOf(state);
    return `<h3>قيد التنفيذ</h3>${active.map((d) => this.decision(d)).join('') || '<p class="cn-empty">ما تعتمده يظهر هنا بمراحله حتى يكتمل</p>'}
      <h3>السجل</h3>${log.map((d) => this.logged(d)).join('') || '<p class="cn-empty">لم يكتمل قرار بعد</p>'}`;
  }

  private decision(d: Decision): string {
    const { now } = this.context();
    const { state, defs } = this.capital;
    const phase = phaseOf(d);
    const at = STEPS.findIndex((s) => s.phase === phase);
    const done = progressOf(d, state, now);
    const goal = goalOf(d);
    const end = Math.max(0, ...d.ends);
    const facts = [
      goal > 1 && finishedOf(d, now) ? `اكتمل ${formatNumber(finishedOf(d, now))} من ${formatNumber(goal)}` : '',
      phase === 'running' && end > now ? `يبقى ${formatDuration(Math.ceil((end - now) / 1000))}` : '',
    ].filter(Boolean).join(' · ');
    const wanted = d.action.kind === 'build' && phase === 'reserved' ? d.action.building : '';
    return `<article class="cn-card">
      <div class="cn-top">${seal(this.advisorOf(d.advisor), 34)}<span><small>${esc(d.title)}</small><b>${esc(actionText(defs, d.action, this.nameOf))}</b></span>${phase === 'running' ? `<em>${formatNumber(Math.floor(done * 100))}٪</em>` : ''}</div>
      <ol class="cn-steps">${STEPS.map((s, i) => `<li class="${i < at ? 'past' : i === at ? 'now' : ''}">${s.name}</li>`).join('')}</ol>
      ${phase === 'running' ? `<i class="cn-bar" style="--p:${Math.round(done * 100)}%"></i>` : ''}
      ${facts ? `<p class="cn-facts">${facts}</p>` : ''}${d.note ? `<p class="cn-wait">${esc(d.note)}</p>` : ''}
      ${price(defs, d.cost)}
      ${d.startedAt ? '' : `<div class="cn-acts">${wanted ? `<button type="button" class="cn-btn" data-site="${esc(wanted)}">اختر الموقع</button>` : ''}<button type="button" class="cn-btn ghost" data-cancel="${esc(d.id)}">إلغاء واسترداد المحجوز</button></div>`}
    </article>`;
  }

  private logged(d: Decision): string {
    const { defs } = this.capital;
    const date = formatDualDate(new Date(d.doneAt ?? d.approvedAt));
    const took = d.doneAt && !d.cancelled ? `استغرق ${formatDuration(Math.max(0, Math.round((d.doneAt - d.approvedAt) / 1000)))}` : '';
    const result = d.cancelled ? ['ملغى', ''] : d.solved ? ['زالت المشكلة', 'good'] : ['المشكلة ما زالت قائمة', 'bad'];
    return `<article class="cn-log ${result[1]}">${seal(this.advisorOf(d.advisor), 28)}<span><b>${esc(actionText(defs, d.action, this.nameOf))}</b><small>${esc(d.title)}</small><small>${date.gregorian} · ${date.hijri}${took ? ` · ${took}` : ''}</small></span><em>${result[0]}</em></article>`;
  }

  // ===== صور المواضع / Place pictures =====

  /** صورة واحدة كل مرة، لبطاقة على الشاشة أو قريبة منها / One picture at a time, for a card on the screen or near it */
  private takePicture(): void {
    if (this.tab !== 'brief') return;
    const slot = [...this.el.querySelectorAll<HTMLElement>('[data-pic]')].find((el) => !el.firstChild && el.getBoundingClientRect().top < innerHeight * PICTURE.ahead);
    if (!slot) return;
    const [x, z] = slot.dataset.pic!.split(',').map(Number);
    if (!this.pictures.has(slot.dataset.pic!)) this.pictures.set(slot.dataset.pic!, this.actions.picture({ x, z }));
    this.fill(slot, true);
  }

  /** يضع الصورة الملتقطة في مكانها؛ fresh تظهر بتدرج أول مرة / Puts a taken picture in its place; fresh ones fade in the first time */
  private fill(slot: HTMLElement, fresh: boolean): void {
    const src = this.pictures.get(slot.dataset.pic!);
    if (!src) return;
    const img = new Image();
    img.src = src;
    img.alt = '';
    img.className = fresh ? 'fresh' : '';
    slot.replaceChildren(img);
  }

  static readonly picture = PICTURE;
}
