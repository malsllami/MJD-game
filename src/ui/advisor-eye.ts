// مسؤولية الملف: عين المستشار — المدينة نفسها وعليها ختم كل مشكلة في موضعها، ونطاقها وكل ما تأثر بها، وبطاقة المبنى وحالته والتوصية
// File responsibility: the advisor's eye — the city itself with every problem's seal at its place, its scope and all it affects, and a card with the building, its state and the recommendation

import { Color3, type Vector3 } from '@babylonjs/core';
import type { Advice, Spot } from '../core/advice';
import { buildingAt, tileKey, type Check } from '../core/economy';
import { awaiting, kingdomAdvice, type CityPart } from '../core/kingdom';
import type { BuildingDef, World } from '../core/types';
import { formatNumber } from '../utils/format';
import { esc } from '../utils/html';
import type { GameScene } from '../world/game-scene';
import { TileSetFill } from '../world/tile-set-fill';
import { TileSetOutline } from '../world/tile-set-outline';
import { statusText } from './building-status-text';
import { price, SEAL_DEFS, seal, tag } from './council-marks';
import { icon } from './icons';
import { liveHtml } from './live-html';

const REFRESH_MS = 1000;
/** بُعد الكاميرا عن الموضع بالمربعات، ومع كل المدينة / The camera's distance from a place in tiles, and with the whole city */
const NEAR_TILES = 8.5;
/** ما فوق هذا من المواضع يُلوَّن بلا أختام صغيرة / Beyond this many, places are tinted without small marks */
const MOST_MARKS = 24;
/** أختام في موضع واحد تتجاور بدل أن تتراكب، بالبكسل / Seals on one place sit side by side instead of stacking, in pixels */
const BESIDE = 38;

interface Pin { el: HTMLElement; anchor: Vector3; beside: number }

export class AdvisorEye {
  private chosen: string | null = null;
  private spot = 0;
  private note = '';
  private pins: Pin[] = [];
  private drawn = '';
  private timer = 0;
  private readonly scopes = new Map<string, TileSetFill>();
  private readonly edge: TileSetOutline;

  constructor(
    private readonly el: HTMLElement,
    private readonly game: GameScene,
    private readonly world: World,
    private readonly context: () => { capital: CityPart; now: number },
    private readonly actions: { approve(advice: Advice): Check; picture(def: BuildingDef): Promise<string>; back(): void; close(): void },
  ) {
    this.edge = new TileSetOutline(game.scene, world, new Color3(0.98, 0.86, 0.6), 0.5, 0.22);
    el.addEventListener('click', (e) => this.onClick(e.target as HTMLElement));
    game.scene.onAfterRenderObservable.add(() => this.follow());
  }

  get isOpen(): boolean {
    return !this.el.hidden;
  }

  open(advice: Advice | null): void {
    this.el.hidden = false;
    this.el.innerHTML = `${SEAL_DEFS}<header class="cn-head"><div><h2>عين المستشار</h2><p data-sub></p></div><button type="button" class="cn-x" data-close aria-label="إغلاق">${icon('close')}</button></header>
      <div class="ce-pins" data-pins></div><section class="ce-card" data-card></section>`;
    this.drawn = '';
    this.note = '';
    this.pick(advice?.id ?? this.list()[0]?.id ?? null);
    this.timer = window.setInterval(() => this.render(false), REFRESH_MS);
  }

  close(): void {
    window.clearInterval(this.timer);
    this.el.hidden = true;
    this.el.innerHTML = '';
    this.pins = [];
    this.game.camera.shift({ x: 0, y: 0 });
    this.edge.clear();
    for (const fill of this.scopes.values()) fill.clear();
  }

  private list(): Advice[] {
    const { capital, now } = this.context();
    return awaiting(capital.state, kingdomAdvice([capital], now)).filter((a) => a.spots.length);
  }

  private pick(id: string | null, spot = 0): void {
    this.chosen = id;
    this.spot = spot;
    this.render(true);
    const at = this.list().find((a) => a.id === id)?.spots[spot];
    if (!at) return;
    const p = this.game.tileAnchor(at);
    // البطاقة أسفل الشاشة طولًا وعلى يمينها عرضًا، فيُزاح الموضع إلى الجزء المكشوف / The card is at the bottom upright and on the right sideways, so the place moves into the open part
    const tall = innerHeight > innerWidth;
    this.game.camera.glideTo(p.x, p.z, NEAR_TILES * this.world.settings.tileSize, tall ? { x: 0, y: 0.2 } : { x: (-0.2 * innerWidth) / innerHeight, y: 0 });
  }

  private onClick(t: HTMLElement): void {
    if (t.closest('[data-close]')) return this.actions.close();
    if (t.closest('[data-back]')) return this.actions.back();
    const pin = t.closest<HTMLElement>('[data-pin]');
    if (pin) {
      this.note = '';
      return this.pick(pin.dataset.pin!, Number(pin.dataset.spot ?? 0));
    }
    const list = this.list();
    const advice = list.find((a) => a.id === this.chosen);
    const step = t.closest<HTMLElement>('[data-step]');
    if (step && advice) return this.pick(advice.id, (this.spot + Number(step.dataset.step) + advice.spots.length) % advice.spots.length);
    if (t.closest('[data-approve]') && advice) {
      const check = this.actions.approve(advice);
      this.note = check.ok ? 'اعتُمد القرار. تابعه في الديوان' : check.reason;
      this.pick(check.ok ? this.list()[0]?.id ?? null : advice.id);
    }
  }

  private render(now: boolean): void {
    const list = this.list();
    const advice = list.find((a) => a.id === this.chosen);
    liveHtml(this.el.querySelector<HTMLElement>('[data-sub]')!, list.length ? `${formatNumber(list.length)} من المشكلات والفرص في مواضعها` : 'لا مشكلة في المدينة الآن', now);
    this.mark(list, advice);
    const replaced = liveHtml(this.el.querySelector<HTMLElement>('[data-card]')!, this.card(advice), now);
    if (replaced && advice) this.showPicture(advice.spots[this.spot]);
  }

  /** الأختام على الأرض، ونطاق المشكلة المختارة / The seals on the land, and the chosen problem's scope */
  private mark(list: Advice[], chosen?: Advice): void {
    const key = JSON.stringify([list.map((a) => [a.id, a.spots[0]]), chosen?.id, chosen?.spots, this.spot]);
    if (key === this.drawn) return;
    this.drawn = key;
    const { defs } = this.context().capital;
    const root = this.el.querySelector<HTMLElement>('[data-pins]')!;
    root.innerHTML = '';
    this.pins = [];
    const taken = new Map<string, number>();
    const put = (at: Spot, id: string, spot: number, html: string, className: string) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = className;
      el.dataset.pin = id;
      el.dataset.spot = String(spot);
      el.innerHTML = html;
      root.append(el);
      const place = tileKey(at.x, at.z);
      const beside = taken.get(place) ?? 0;
      taken.set(place, beside + 1);
      this.pins.push({ el, anchor: this.game.tileAnchor(at), beside });
    };
    if (chosen && chosen.spots.length <= MOST_MARKS) chosen.spots.forEach((s, i) => i !== this.spot && put(s, chosen.id, i, '', 'ce-dot'));
    for (const a of list) {
      const own = a.id === chosen?.id;
      const advisor = defs.advisors.find((x) => x.id === a.advisor);
      if (advisor) put(own ? a.spots[this.spot] ?? a.spots[0] : a.spots[0], a.id, own ? this.spot : 0, `${seal(advisor, own ? 54 : 38)}<i></i>`, `ce-pin ${a.severity}${own ? ' on' : ''}`);
    }
    const tiles = chosen ? [...new Set(chosen.spots.map((s) => tileKey(Math.floor(s.x), Math.floor(s.z))))] : [];
    const color = defs.advisors.find((x) => x.id === chosen?.advisor)?.color ?? '';
    for (const [c, fill] of this.scopes) if (c !== color) fill.clear();
    if (chosen && color) {
      const fill = this.scopes.get(color) ?? new TileSetFill(this.game.scene, this.world, Color3.FromHexString(color), 0.5, 0.16);
      this.scopes.set(color, fill);
      fill.show(tiles);
    }
    this.edge.show(tiles);
  }

  private follow(): void {
    if (!this.isOpen) return;
    for (const { el, anchor, beside } of this.pins) {
      const p = this.game.project(anchor);
      el.style.visibility = p.visible ? 'visible' : 'hidden';
      el.style.transform = `translate(${p.x + beside * BESIDE}px, ${p.y}px) translate(-50%, ${el.classList.contains('ce-dot') ? '-50%' : '-100%'})`;
    }
  }

  private card(a?: Advice): string {
    const note = this.note ? `<p class="cn-note" role="status">${esc(this.note)}</p>` : '';
    const back = '<button type="button" class="cn-btn ghost" data-back>إلى الديوان</button>';
    if (!a) return `${note}<p class="cn-empty">لا مشكلة تحتاج نظرك الآن</p><div class="cn-acts">${back}</div>`;
    const { capital: { state, defs }, now } = this.context();
    const at = a.spots[this.spot] ?? a.spots[0];
    const placed = buildingAt(state, Math.floor(at.x), Math.floor(at.z));
    const def = defs.buildings.find((b) => b.id === placed?.buildingId);
    const many = a.spots.length > 1
      ? `<nav><button type="button" data-step="-1" aria-label="السابق">${icon('down')}</button><span>${formatNumber(this.spot + 1)} من ${formatNumber(a.spots.length)}</span><button type="button" data-step="1" aria-label="التالي">${icon('down')}</button></nav>` : '';
    const place = `<div class="ce-place">${def ? '<span class="ce-thumb" data-thumb></span>' : ''}<div><b>${esc(def?.name ?? defs.advisors.find((x) => x.id === a.advisor)?.focus ?? '')}</b><small>${placed ? esc(statusText(placed, state, defs, now)) : 'موضع المشكلة'}</small></div>${many}</div>`;
    return `${note}${place}<div class="ce-title"><h3>${esc(a.title)}</h3>${tag(a.severity)}</div>
      <dl class="cn-why"><dt>السبب</dt><dd>${esc(a.cause)}</dd><dt>إن أُهمل</dt><dd>${esc(a.neglect)}</dd><dt>الحل</dt><dd>${esc(a.remedy)}</dd></dl>
      ${a.action ? price(defs, a.cost) : ''}<div class="cn-acts">${a.action ? '<button type="button" class="cn-btn" data-approve>اعتمد</button>' : ''}${back}</div>`;
  }

  private showPicture(at: Spot | undefined): void {
    const { state, defs } = this.context().capital;
    const def = at && defs.buildings.find((b) => b.id === buildingAt(state, Math.floor(at.x), Math.floor(at.z))?.buildingId);
    const slot = this.el.querySelector<HTMLElement>('[data-thumb]');
    if (def && slot) void this.actions.picture(def).then((src) => { slot.innerHTML = `<img src="${src}" alt="">`; }).catch(() => undefined);
  }
}
