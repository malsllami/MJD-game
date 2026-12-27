// مسؤولية الملف: ما يُحفظ بين المدينة وقراها — أين اللاعب الآن، وموضع خريطة العالم، ومفتاح حفظ كل قرية وقياسها
// File responsibility: what is kept between the city and its villages — where the player is, the world map's position, and each village's save slot and measure

import type { VillageMeasure } from '../core/types';

const PLACE_KEY = 'majd:place';
const MAP_KEY = 'majd:map';
const VILLAGE_PREFIX = 'nation-game:village:';

/** موضع خريطة العالم عند مغادرتها / The world map's position when left */
export interface MapView {
  alpha: number;
  radius: number;
  x: number;
  z: number;
  selected: string | null;
}

/** التخزين قد يكون محظورًا فلا يوقف اللعبة / Storage may be blocked, which must not stop the game */
function attempt<T>(run: () => T, otherwise: T): T {
  try {
    return run();
  } catch {
    return otherwise;
  }
}

export const villageSaveKey = (id: string): string => `${VILLAGE_PREFIX}${id}:v1`;
const measureKey = (id: string): string => `${VILLAGE_PREFIX}${id}:measure`;

/** القرية التي دخلها اللاعب، أو null في مدينته؛ إغلاق اللعبة يعيده إلى مدينته / The village the player entered, or null in their city; closing the game returns them home */
export const currentPlace = (): string | null => attempt(() => sessionStorage.getItem(PLACE_KEY), null);

/** الانتقال إلى قرية أو العودة إلى المدينة / Go to a village or back to the city */
export function goTo(village: string | null): void {
  attempt(() => (village ? sessionStorage.setItem(PLACE_KEY, village) : sessionStorage.removeItem(PLACE_KEY)), undefined);
  location.reload();
}

export const saveMapView = (view: MapView): void => attempt(() => sessionStorage.setItem(MAP_KEY, JSON.stringify(view)), undefined);

/** موضع الخريطة المحفوظ، ويُمسح بعد قراءته / The saved map position, cleared once read */
export const takeMapView = (): MapView | null => attempt(() => {
  const raw = sessionStorage.getItem(MAP_KEY);
  sessionStorage.removeItem(MAP_KEY);
  return raw ? (JSON.parse(raw) as MapView) : null;
}, null);

export const saveMeasure = (id: string, measure: VillageMeasure): void => attempt(() => localStorage.setItem(measureKey(id), JSON.stringify(measure)), undefined);

export const loadMeasure = (id: string): VillageMeasure | null => attempt(() => {
  const raw = localStorage.getItem(measureKey(id));
  const m = raw ? (JSON.parse(raw) as VillageMeasure) : null;
  return m && typeof m.population === 'number' && typeof m.output === 'object' ? m : null;
}, null);

/** يمسح حفظ القرى مع بدء دولة جديدة / Wipes the villages' saves when a new nation starts */
export const clearVillages = (): void => attempt(() => {
  for (const key of Object.keys(localStorage)) if (key.startsWith(VILLAGE_PREFIX)) localStorage.removeItem(key);
}, undefined);
