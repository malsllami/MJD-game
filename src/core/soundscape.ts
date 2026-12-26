// مسؤولية الملف: مزيج أصوات المدينة كمنطق نقي — علوّ كل صوت من ساعة اللعبة وقرب الكاميرا مما يصدره. أصوات خافتة في الخلفية، ولا أثر لها على شيء
// File responsibility: the city's sound mix as pure logic — each sound's loudness from the game hour and how near the camera is to its source. Quiet background sounds that affect nothing

import type { DayHours } from './day-cycle';
import type { Spot } from './gate-plan';

/** أصوات مستمرة، وأصوات تُسمع مرة / Continuous sounds, and sounds heard once */
export type Loop = 'market' | 'birds' | 'cart' | 'flock';
export type Call = 'rooster' | 'sheep' | 'lamb' | 'cow' | 'horse' | 'hammer' | 'saw' | 'gate';

/** ما يُسمع في المدينة الآن، والمواضع بالمربعات / What can be heard in the city now, places in tiles */
export interface Scene {
  hour: number;
  /** ما تنظر إليه الكاميرا، وبُعدها عنه / What the camera looks at, and how far it is */
  focus: Spot;
  distance: number;
  /** أسواق مفتوحة، وعربات تسير، وقطعان، ومواقع بناء / Open markets, moving carts, flocks and building sites */
  markets: Spot[];
  carts: Spot[];
  flocks: Spot[];
  sites: Spot[];
}

/** علوّ كل صوت نسبة إلى غيره / Each sound's loudness relative to the others */
const LOOPS: Record<Loop, number> = { market: 0.6, birds: 0.35, cart: 0.4, flock: 0.35 };
const CALLS: Record<Call, number> = { rooster: 0.35, sheep: 0.35, lamb: 0.3, cow: 0.35, horse: 0.35, hammer: 0.45, saw: 0.22, gate: 0.5 };
/** بُعد يهبط عنده الصوت إلى النصف، وبُعد لا يُسمع بعده، بالمربعات / The distance halving a sound, and the one past which it is unheard, in tiles */
const HALF_AT = 2.5;
const SILENT_AT = 12;
/** ابتعاد الكاميرا الذي يبدأ عنده الخفوت، وما يبقى في أبعد منظر / The camera distance where fading starts, and what is left in the farthest view */
const NEAR_VIEW = 5;
const FAR_VIEW = 16;
const FAR_LEFT = 0.3;
/** الطيور حول ساعات النهار، والديك حول الفجر / Birds around daytime, the rooster around dawn */
const BIRDS_BEFORE = 0.5;
const ROOSTER: [number, number] = [-1, 1.2];

/** خفوت مصدر ببعده عن مركز النظر / A source's fading with its distance from the look-at point */
export function nearness(focus: Spot, at: Spot): number {
  const d = Math.hypot(at.x - focus.x, at.z - focus.z);
  if (d >= SILENT_AT) return 0;
  return (1 - d / SILENT_AT) / (1 + (d / HALF_AT) ** 2);
}

/** خفوت كل شيء مع ابتعاد الكاميرا / Everything fading as the camera pulls away */
export const viewLevel = (distance: number): number => 1 - (1 - FAR_LEFT) * Math.min(1, Math.max(0, (distance - NEAR_VIEW) / (FAR_VIEW - NEAR_VIEW)));

const nearest = (scene: Scene, places: Spot[]): number => Math.max(0, ...places.map((p) => nearness(scene.focus, p)));

/** علوّ الأصوات المستمرة من 0 إلى 1 / The continuous sounds' loudness, 0 to 1 */
export function loopLevels(scene: Scene, hours: DayHours): Record<Loop, number> {
  const view = viewLevel(scene.distance);
  const day = Math.min(1, Math.max(0, scene.hour - hours.gateOpen + BIRDS_BEFORE), Math.max(0, hours.gateClose - scene.hour));
  return {
    market: LOOPS.market * view * nearest(scene, scene.markets),
    birds: LOOPS.birds * view * day,
    cart: LOOPS.cart * view * nearest(scene, scene.carts),
    flock: LOOPS.flock * view * nearest(scene, scene.flocks),
  };
}

/** الأصوات التي يمكن أن تُسمع الآن مرة، وعلوّ كل منها؛ الديك عند الفجر والخيل قرب العربات والمواشي قرب القطيع / The one-off sounds possible now with their loudness: the rooster at dawn, horses by the carts, livestock by the flock */
export function callLevels(scene: Scene, hours: DayHours): Partial<Record<Call, number>> {
  const view = viewLevel(scene.distance);
  const flock = nearest(scene, scene.flocks) * view;
  const since = scene.hour - hours.gateOpen;
  const all: Partial<Record<Call, number>> = {
    rooster: since >= ROOSTER[0] && since <= ROOSTER[1] ? CALLS.rooster * view : 0,
    sheep: CALLS.sheep * flock, lamb: CALLS.lamb * flock, cow: CALLS.cow * flock,
    horse: CALLS.horse * view * nearest(scene, scene.carts),
  };
  return Object.fromEntries(Object.entries(all).filter(([, level]) => level > AUDIBLE)) as Partial<Record<Call, number>>;
}

/** أقل علوّ يُسمع / The least loudness worth playing */
const AUDIBLE = 0.02;

/** علوّ أدوات البناء عند أقرب موقع، والبوابة عند موضعها / The building tools' loudness at the nearest site, and the gate's at its place */
export const workLevel = (scene: Scene, tool: 'hammer' | 'saw'): number => CALLS[tool] * viewLevel(scene.distance) * nearest(scene, scene.sites);
export const gateLevel = (scene: Scene, gate: Spot): number => CALLS.gate * viewLevel(scene.distance) * nearness(scene.focus, gate);

/** الأذان يُسمع في المدينة كلها، وأعلى قرب المسجد / The adhan is heard all over the city, louder near the mosque */
export const adhanLevel = (scene: Scene, mosques: Spot[]): number => ADHAN[0] + (ADHAN[1] - ADHAN[0]) * nearest(scene, mosques);
const ADHAN: [number, number] = [0.9, 1.5];
