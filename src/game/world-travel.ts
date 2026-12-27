// مسؤولية الملف: السفر بين المدينة وقراها — فتح خريطة العالم وإيقاف مشهد المدينة خلفها، ودخول القرى والعودة، ورواية ما يحدث على الطرق
// File responsibility: travelling between the city and its villages — opening the world map while the city's scene pauses behind it, entering villages and returning, and telling what happens on the roads

import type { GameDefinitions, Village } from '../core/types';
import { measureVillage } from '../core/village-city';
import { goTo, saveMapView, saveMeasure, takeMapView } from '../services/village-store';
import { icon } from '../ui/icons';
import type { Toast } from '../ui/toast';
import { WorldMap } from '../ui/world-map';
import { formatNumber } from '../utils/format';
import { esc } from '../utils/html';
import type { GameScene } from '../world/game-scene';
import { huntText, incidentText } from '../ui/raid-text';
import type { GameNews, GameSession } from './game-session';

/** ما بين خبر وآخر، بالملي ثانية / The time between one piece of news and the next, in ms */
const NEWS_MS = 4000;

/** أين تجري اللعبة: المدينة، أو قرية يزورها اللاعب أو يديرها / Where the game runs: the city, or a village the player visits or runs */
export interface Place {
  village: Village;
  joined: boolean;
}

export interface Travel {
  /** يروي ما حدث على الطرق / Tells what happened on the roads */
  tell(): void;
  /** يحفظ قياس القرية التي يديرها اللاعب / Saves the measure of the village the player runs */
  save(now: number): void;
  /** بعد رفع غطاء البداية: تعود الخريطة إلى موضعها إن عاد اللاعب من قرية / After the start cover lifts: the map returns to its place when coming back from a village */
  arrive(): void;
}

export function mountTravel(root: HTMLElement, defs: GameDefinitions, game: GameScene, session: GameSession, toast: Toast, place: Place | null): Travel {
  if (place) return insideVillage(root, defs, session, toast, place);
  if (!defs.villages.length) {
    root.querySelector<HTMLElement>('[data-action="world"]')?.remove();
    return { tell: () => {}, save: () => {}, arrive: () => {} };
  }
  const el = document.createElement('section');
  el.className = 'world-map';
  el.hidden = true;
  el.setAttribute('aria-label', 'خريطة العالم');
  root.append(el);
  const map = new WorldMap(el, () => ({ defs, state: session.state, now: Date.now() }), {
    scout: (id) => session.scout(id, Date.now()),
    deal: (id, deal, resource, amount, escort) => session.deal(id, deal, resource, amount, escort, Date.now()),
    guardRoad: (id) => session.guardRoad(id, Date.now()),
    join: (id) => session.join(id, Date.now()),
    enter: (id, view) => {
      session.tick(Date.now());
      session.persist();
      saveMapView(view);
      goTo(id);
    },
    closed: () => game.setPaused(false),
  });
  const open = (view = takeMapView()) => {
    game.setPaused(true);
    map.open(view);
  };
  root.addEventListener('click', (e) => (e.target as HTMLElement).closest('[data-action="world"]') && !map.isOpen && open(null));
  // الأخبار تُروى واحدًا بعد آخر، وتنتظر رفع غطاء البداية / News is told one after another, and waits for the start cover to lift
  const news: GameNews[] = [];
  let next = Infinity;
  const nameOf = (id: string) => defs.villages.find((v) => v.id === id)?.name ?? '';
  return {
    tell: () => {
      news.push(...session.takeEvents());
      const now = performance.now();
      if (!news.length || now < next) return;
      next = now + NEWS_MS;
      const event = news.shift()!;
      toast.show(newsText(event, defs, nameOf), 6000);
    },
    save: () => {},
    arrive: () => {
      next = performance.now() + NEWS_MS;
      const view = takeMapView();
      if (view) open(view);
    },
  };
}

/** خبر أي حدث / Any event's news */
function newsText(event: GameNews, defs: GameDefinitions, nameOf: (id: string) => string): string {
  if (event.kind === 'raid') return incidentText(defs, event.incident);
  if (event.kind === 'hunt') return huntText(defs, event.hunt);
  if (event.kind === 'decision') return `اكتمل قرار الديوان: ${event.decision.title}${event.decision.solved ? '، وزالت المشكلة' : ''}`;
  return story(event, nameOf(event.village), defs);
}

function story(event: Exclude<GameNews, { kind: 'raid' | 'hunt' | 'decision' }>, name: string, defs: GameDefinitions): string {
  if (event.kind === 'found') return `عاد المستكشفون بخبر «${name}». افتح خريطة العالم لتراها`;
  if (event.kind === 'scouted') return `عاد المستكشفون بأخبار جديدة عن ${name}`;
  if (event.kind === 'joined') return `وصلت الحامية، وانضمت ${name} إلى المملكة! يمكنك الآن البناء فيها`;
  if (event.kind === 'ready') return `${name} تعرض الانضمام إلى مملكتك. اقبله من خريطة العالم`;
  if (event.kind !== 'returned') return '';
  const goods = Object.entries(event.goods).map(([id, n]) => `${formatNumber(Math.floor(n))} ${defs.resources.find((r) => r.id === id)?.name ?? id}`).join('، ');
  if (event.trip === 'tribute') return `وصل نصيب المملكة من ${name}: ${goods}`;
  return goods ? `عادت القافلة من ${name} ومعها ${goods}` : `سلّمت القافلة هديتك إلى ${name} وعادت`;
}

/** داخل قرية: لافتة العودة، والزيارة قبل الانضمام للمشاهدة فقط / Inside a village: the way back; before joining, a visit is only for looking */
function insideVillage(root: HTMLElement, defs: GameDefinitions, session: GameSession, toast: Toast, { village, joined }: Place): Travel {
  root.classList.add('in-village');
  root.classList.toggle('visiting', !joined);
  const bar = document.createElement('div');
  bar.className = 'village-bar glass';
  bar.innerHTML = `<b>${esc(village.name)}</b><small>${joined ? esc(village.specialty) : 'زيارة'}</small><button type="button" class="text-btn">${icon('globe')}خريطة العالم</button>`;
  const save = (now: number) => joined && saveMeasure(village.id, measureVillage(session.state, defs, joined, now));
  bar.querySelector('button')!.addEventListener('click', () => {
    session.tick(Date.now());
    session.persist();
    save(Date.now());
    goTo(null);
  });
  root.append(bar);
  return {
    tell: () => {},
    save,
    arrive: () => toast.show(joined ? `أنت في ${village.name}؛ ابنِ فيها كما تبني في مدينتك. نحو ${formatNumber(defs.world.tributePercent)}٪ من إنتاجها نصيب المملكة` : `تزور ${village.name}. البناء فيها يبدأ بعد انضمامها`, 7000),
  };
}
