// مسؤولية الملف: ربط ديوان الحكم باللعبة — زره وشارته، وفتح نافذته وعين المستشار، وتنفيذ ما يعتمده اللاعب
// File responsibility: connecting the council to the game — its button and badge, opening its window and the advisor's eye, and carrying out what the player approves

import type { Advice } from '../core/advice';
import { awaiting, kingdomAdvice, type CityPart } from '../core/kingdom';
import type { BuildingDef, GameDefinitions, World } from '../core/types';
import { capitalOf, joinedVillages } from '../services/kingdom-source';
import { goTo } from '../services/village-store';
import { AdvisorEye } from '../ui/advisor-eye';
import { Council } from '../ui/council';
import { formatNumber } from '../utils/format';
import type { GameScene } from '../world/game-scene';
import type { GameSession } from './game-session';

/** ما بين حساب وآخر للشارة، بالملي ثانية / The time between one count for the badge and the next, in ms */
const BADGE_MS = 10_000;

export interface CouncilHall {
  /** المدينة تُعرض بعين المستشار الآن، فلا تُفتح مبانيها / The city is under the advisor's eye now, so its buildings do not open */
  readonly looking: boolean;
  refresh(now: number): void;
}

interface Links {
  pickBuilding(def: BuildingDef): void;
  /** يغلق ما هو مفتوح في المدينة / Closes whatever is open in the city */
  clear(): void;
  picture(def: BuildingDef): Promise<string>;
  changed(): void;
  /** نافذة تغطي المدينة فُتحت أو أُغلقت / A window covering the city opened or closed */
  covered(on: boolean): void;
}

export function mountCouncil(root: HTMLElement, defs: GameDefinitions, world: World, game: GameScene, session: GameSession, links: Links, allowed: boolean): CouncilHall {
  const button = root.querySelector<HTMLElement>('[data-action="council"]');
  if (!defs.advisors.length || !allowed) {
    button?.remove();
    return { looking: false, refresh: () => {} };
  }
  const section = (className: string, label: string): HTMLElement => {
    const el = document.createElement('section');
    el.className = className;
    el.hidden = true;
    el.setAttribute('aria-label', label);
    root.append(el);
    return el;
  };
  // القرى لا تتغير واللاعب في عاصمته، فتُقرأ مرة عند الفتح / Villages do not change while the player is in the capital, so they are read once on opening
  let villages: CityPart[] = [];
  const capital = () => capitalOf(defs, session.state, world);
  const approve = (advice: Advice) => {
    const result = session.approve(advice, Date.now());
    if (result.ok) links.changed();
    return result;
  };
  const leave = () => {
    game.setPaused(false);
    root.classList.remove('eyeing');
    links.covered(false);
  };
  const council = new Council(section('council', 'ديوان الحكم'), () => ({ parts: [capital(), ...villages], now: Date.now() }), {
    approve,
    cancel: (id) => {
      session.cancelDecision(id, Date.now());
      links.changed();
    },
    setReserve: (percent) => session.setReserve(percent),
    site: (id) => {
      const def = defs.buildings.find((b) => b.id === id);
      council.close();
      if (def) links.pickBuilding(def);
    },
    look: (advice) => {
      council.close(true);
      game.setPaused(false);
      root.classList.add('eyeing');
      eye.open(advice);
    },
    enter: (village) => {
      session.tick(Date.now());
      session.persist();
      goTo(village);
    },
    picture: (spot) => game.picture(spot, Council.picture.width, Council.picture.height),
    closed: leave,
  });
  const show = () => {
    links.clear();
    villages = joinedVillages(defs, session.state);
    game.setPaused(true);
    links.covered(true);
    council.open();
  };
  const eye = new AdvisorEye(section('council-eye', 'عين المستشار'), game, world, () => ({ capital: capital(), now: Date.now() }), {
    approve,
    picture: links.picture,
    back: () => {
      eye.close();
      leave();
      show();
    },
    close: () => {
      eye.close();
      leave();
    },
  });
  root.addEventListener('click', (e) => (e.target as HTMLElement).closest('[data-action="council"]') && !council.isOpen && show());
  const badge = button?.querySelector<HTMLElement>('[data-badge]');
  let counted = 0;
  return {
    get looking() {
      return eye.isOpen;
    },
    refresh: (now) => {
      if (!badge || now - counted < BADGE_MS) return;
      counted = now;
      // بلا أرض العالم فلا تُحسب مسارات الطرق لأجل عدد / Without the land, so no road paths are worked out for a mere count
      const urgent = awaiting(session.state, kingdomAdvice([{ ...capital(), world: undefined }], now)).filter((a) => a.severity === 'urgent').length;
      badge.hidden = !urgent;
      badge.textContent = formatNumber(urgent);
    },
  };
}
