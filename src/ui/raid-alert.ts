// مسؤولية الملف: تنبيه العصابة القادمة — الوقت الباقي وقوتها، وخطط المواجهة ليعتمد اللاعب إحداها
// File responsibility: the approaching band's alert — the time left and its strength, with the plans for the player to approve one

import type { Check } from '../core/economy';
import { checkPlan, cityDefence, planChance, ransomOf, threatStrength } from '../core/raids';
import type { GameDefinitions, GameState, RaidPlan } from '../core/types';
import { formatDuration, formatNumber } from '../utils/format';
import { esc } from '../utils/html';
import { icon } from './icons';
import { liveHtml } from './live-html';

const percent = (n: number): string => `${formatNumber(Math.round(n * 100))}٪`;

export class RaidAlert {
  private open = true;
  private note = '';

  constructor(private readonly el: HTMLElement, private readonly context: () => { defs: GameDefinitions; state: GameState; now: number }, choose: (plan: RaidPlan) => Check) {
    el.className = 'raid-alert glass';
    el.setAttribute('role', 'alert');
    el.hidden = true;
    el.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      if (target.closest('[data-fold]')) this.open = !this.open;
      const plan = target.closest<HTMLButtonElement>('[data-plan]')?.dataset.plan as RaidPlan | undefined;
      if (plan) {
        const result = choose(plan);
        this.note = result.ok ? '' : result.reason;
        if (result.ok) this.open = false;
      }
      this.refresh();
    });
  }

  refresh(): void {
    const { defs, state, now } = this.context();
    const band = state.raids?.band;
    const kind = defs.threats.find((t) => t.id === band?.kind);
    this.el.hidden = !band || !kind;
    if (!band || !kind) {
      this.open = true;
      return;
    }
    const left = formatDuration(Math.max(0, Math.ceil((band.lands - now) / 1000)));
    const plans: { id: RaidPlan; name: string; text: string }[] = [
      { id: 'wall', name: 'الدفاع من السور', text: `فرصة الصد ${percent(planChance(state, defs, 'wall', now))} · إصابات أقل` },
      { id: 'sally', name: 'الخروج إليهم', text: `فرصة الصد ${percent(planChance(state, defs, 'sally', now))} · إصابات أكثر` },
      { id: 'ransom', name: 'دفع فدية', text: `${formatNumber(ransomOf(state, defs))} ذهب ويرحلون الآن` },
    ];
    this.el.classList.toggle('folded', !this.open);
    const chosen = plans.find((p) => p.id === band.plan);
    const body = this.open
      ? `<p>قوتهم ${formatNumber(Math.round(threatStrength(defs, state, kind)))} وقوة دفاعك ${formatNumber(Math.round(cityDefence(state, defs, now)))}. إن لم تختر، يدافع الجنود من السور.</p>
        <div class="ra-plans">${plans.map((p) => `<button type="button" data-plan="${p.id}" aria-pressed="${p.id === band.plan}" ${checkPlan(state, defs, p.id).ok ? '' : 'disabled'}><b>${p.name}</b><small>${p.text}</small></button>`).join('')}</div>${this.note ? `<p class="warn">${esc(this.note)}</p>` : ''}`
      : '';
    liveHtml(this.el, `<button type="button" class="ra-head" data-fold aria-expanded="${this.open}">${icon('shield')}<b>${esc(kind.name)} تصل بعد ${left}</b><small>${chosen ? chosen.name : 'اختر خطة'}</small></button>${body}`);
  }
}
