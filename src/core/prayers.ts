// مسؤولية الملف: أوقات الصلاة كمنطق نقي — مواعيد الشيت بتوقيت اللعبة، ولحظة رفع الأذان، ومشي المصلين إلى المسجد ووقوفهم وعودتهم. عرض وصوت فقط بلا أثر على الاقتصاد
// File responsibility: prayer times as pure logic — the sheet's times in game hours, the moment the adhan is called, and worshippers walking to the mosque, standing and returning. Display and sound only, no economic effect

import { cornersOf, roadRoute } from './commute';
import type { Spot } from './gate-plan';
import type { GameDefinitions, GameState, PlacedBuilding } from './types';

/** قفزة في الساعة أكبر من هذه لا تُرفع لها صلاة فاتت، بالساعات / A jump in time larger than this calls no missed prayer, in hours */
const LONGEST_STEP = 0.5;
/** مدة الوقوف في المسجد بالساعات، وأطول طريق إليه بالمربعات / How long they stand at the mosque in hours, and the longest way to it in tiles */
const STAY = 0.3;
const FARTHEST = 11;
/** أكثر المصلين ظهورًا، وساكن من كل كم يخرج / The most worshippers shown, and one of how many residents comes */
const MAX_SHOWN = 12;
const ONE_OF = 4;

/** «5:37» إلى ساعات مرتبة؛ وما لا يُقرأ يُترك / "5:37" into sorted hours; what cannot be read is dropped */
export function prayerHours(times: readonly string[]): number[] {
  return times
    .map((t) => /^\s*(\d{1,2}):(\d{2})\s*$/.exec(t))
    .flatMap((m) => (m && +m[1] < 24 && +m[2] < 60 ? [+m[1] + +m[2] / 60] : []))
    .sort((a, b) => a - b);
}

/** هل دخل وقت صلاة بين لحظتين متتاليتين / Whether a prayer's time came in between two successive moments */
export function adhanDue(before: number, now: number, times: readonly number[]): boolean {
  const step = (now - before + 24) % 24;
  return step > 0 && step <= LONGEST_STEP && times.some((t) => { const since = (now - t + 24) % 24; return since < step; });
}

/** المساجد المكتملة / The finished mosques */
export const mosquesOf = (state: Pick<GameState, 'buildings'>, defs: GameDefinitions, now: number): PlacedBuilding[] =>
  state.buildings.filter((b) => b.buildingId === defs.world.mosqueBuilding && b.completesAt <= now);

/** مصلٍّ بطريقه من باب بيته، وترتيبه في الصف / A worshipper with the way from their home, and their place in the row */
export interface Worshipper {
  id: string;
  way: string[];
  mosque: PlacedBuilding;
  slot: number;
}

export type Worship = { at: 'way'; d: number; back: boolean } | { at: 'mosque' } | null;

/** المصلون من سكان البيوت القريبة على الطرق؛ كلٌّ إلى أقرب مسجد / Worshippers from homes near by road; each to the nearest mosque */
export function congregation(state: GameState, defs: GameDefinitions, links: ReadonlyMap<string, string[]>, now: number): Worshipper[] {
  const mosques = mosquesOf(state, defs, now);
  if (!mosques.length) return [];
  const housing = new Set(defs.buildings.filter((b) => b.housing).map((b) => b.id));
  const homes = state.buildings
    .filter((b) => housing.has(b.buildingId) && b.completesAt <= now && (b.residents ?? 0) >= 1)
    .flatMap((home) => {
      const way = roadRoute(links, cornersOf(home), mosques);
      if (!way || way.length - 1 > FARTHEST) return [];
      const end = way[way.length - 1];
      return [{ home, way, mosque: mosques.find((m) => cornersOf(m).includes(end))! }];
    })
    .sort((a, b) => a.way.length - b.way.length);
  const out: Worshipper[] = [];
  const row = new Map<string, number>();
  // واحد من كل بيت ثم الثاني، حتى الحد / One from each home, then a second, up to the limit
  for (let round = 0; out.length < MAX_SHOWN; round++) {
    const sending = homes.filter((h) => (h.home.residents ?? 0) / ONE_OF > round);
    if (!sending.length) break;
    for (const { home, way, mosque } of sending) {
      if (out.length >= MAX_SHOWN) break;
      const slot = row.get(mosque.uid) ?? 0;
      row.set(mosque.uid, slot + 1);
      out.push({ id: `pray:${home.uid}:${round}`, way, mosque, slot });
    }
  }
  return out;
}

/** أين المصلي الآن: يخرج مع الأذان، ويقف، ثم يعود؛ أو null وهو في بيته / Where a worshipper is now: leaves at the adhan, stands, then returns; or null at home */
export function worshipAt({ way }: Pick<Worshipper, 'way'>, hour: number, times: readonly number[], pace: number): Worship {
  const length = way.length - 1;
  const walk = length / pace;
  for (const t of times) {
    const since = (hour - t + 24) % 24;
    if (since < walk) return { at: 'way', d: since * pace, back: false };
    if (since < walk + STAY) return { at: 'mosque' };
    if (since < walk * 2 + STAY) return { at: 'way', d: length - (since - walk - STAY) * pace, back: true };
  }
  return null;
}

/** موضع المصلي في الصفوف بالمتر من وسط المسجد وواجهته نحو +z / A worshipper's place in the rows, in metres from the mosque's middle, its front facing +z */
export const rowPlace = (slot: number): Spot => ({ x: -1.9 + (slot % 4) * 1.1, z: 2.9 - Math.floor(slot / 4) * 1.15 });

