// مسؤولية الملف: وسط المدينة الجديد بعد التوسع كمنطق نقي — متى يُقترح، وأين، وما يُحجز حوله
// File responsibility: the city's new middle after growing, as pure logic — when it is suggested, where, and what is reserved around it

import { CENTRE_AROUND, CENTRE_FRONT, edgeTiles, isWaterTile, tileKey } from './economy';
import { outsideTiles } from './main-gates';
import { isOutwork } from './outskirts';
import type { GameDefinitions, GameState, World } from './types';
import { isRampart } from './wall-spacing';

export interface CentreSite {
  x: number;
  z: number;
}

/** اقتراح مركز: موضعه، ومربعات مجمع الحكم، وما يُحجز حوله، والمباني التي تشغله / A suggested centre: its place, the compound's tiles, what is reserved around it, and the buildings on it */
export interface CentrePlan {
  site: CentreSite;
  compound: string[];
  reserve: string[];
  occupied: string[];
  /** بُعده عن المركز الحالي بالمربعات / Its distance from the present centre, in tiles */
  away: number;
}

/** أبعد موضع عن الوسط الحسابي يُجرَّب، وثمن كل مبنى يشغل الموضع بالمربعات / The farthest place from the exact middle that is tried, and what each building on a place weighs, in tiles */
const SEARCH = 5;
const OCCUPIED = 0.15;

const square = (x0: number, x1: number, z0: number, z1: number): string[] => {
  const out: string[] = [];
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) out.push(tileKey(x, z));
  return out;
};
export const compoundAt = ({ x, z }: CentreSite, r: number): string[] => square(x - r, x + r, z - r, z + r);
/** كل ما يُحجز للمركز، ومنه المجمع نفسه / Everything reserved for the centre, the compound included */
export const reserveAt = ({ x, z }: CentreSite, r: number): string[] => square(x - r - CENTRE_AROUND, x + r + CENTRE_AROUND, z - r - CENTRE_AROUND - CENTRE_FRONT, z + r + CENTRE_AROUND);

/** مربعات المدينة داخل سورها المغلق، أو null إن كان مفتوحًا أو بقي سور قديم داخله / The city's tiles inside its closed wall, or null when it is open or an old wall still stands inside */
export function walledCity(state: GameState, defs: GameDefinitions): Set<string> | null {
  const byId = new Map(defs.buildings.map((b) => [b.id, b]));
  const ramparts = state.walls.filter((w) => isRampart(byId.get(w.buildingId)));
  if (!ramparts.length) return null;
  const outside = outsideTiles(state, defs);
  if (outside.has(tileKey(state.settlement.x, state.settlement.z))) return null;
  const within = (k: string) => !outside.has(k);
  if (ramparts.some((w) => edgeTiles(w.edge).every(([x, z]) => within(tileKey(x, z))))) return null;
  const city = new Set<string>();
  const queue = [tileKey(state.settlement.x, state.settlement.z)];
  for (const key of queue) {
    if (city.has(key) || outside.has(key)) continue;
    city.add(key);
    const [x, z] = key.split(',').map(Number);
    queue.push(tileKey(x + 1, z), tileKey(x - 1, z), tileKey(x, z + 1), tileKey(x, z - 1));
  }
  return city;
}

/**
 * المركز المقترح: أقرب موضع يتسع للمجمع وما حوله من وسط المدينة المسوّرة، بلا ماء ولا قناة ولا بئر ولا منشأة لا تُنقل.
 * null ما دام السور مفتوحًا، أو بقي السور القديم، أو كان الفرق أقل من recentreDistance
 * The suggested centre: the place nearest the walled city's middle that fits the compound and its surroundings, with no water, canal, well or facility that cannot move.
 * null while the wall is open, the old wall remains, or the difference is under recentreDistance
 */
export function suggestCentre(state: GameState, defs: GameDefinitions, world: World): CentrePlan | null {
  const city = walledCity(state, defs);
  if (!city) return null;
  const tiles = [...city].map((k) => k.split(',').map(Number));
  const mean = (i: number) => tiles.reduce((n, t) => n + t[i], 0) / tiles.length;
  const [mx, mz] = [mean(0), mean(1)];
  const { x: sx, z: sz, radius: r = 0 } = state.settlement;
  if (Math.hypot(mx - sx, mz - sz) < defs.world.recentreDistance) return null;

  const byId = new Map(defs.buildings.map((b) => [b.id, b]));
  const at = new Map(state.buildings.map((b) => [tileKey(b.x, b.z), b]));
  const fixed = (k: string) => {
    const def = byId.get(at.get(k)?.buildingId ?? '');
    return !!def && (def.model === 'well' || isOutwork(def));
  };
  const channels = state.walls.filter((w) => !isRampart(byId.get(w.buildingId))).map((w) => edgeTiles(w.edge).map(([x, z]) => tileKey(x, z)));
  let best: { plan: CentrePlan; score: number } | null = null;
  for (let z = Math.round(mz) - SEARCH; z <= Math.round(mz) + SEARCH; z++) {
    for (let x = Math.round(mx) - SEARCH; x <= Math.round(mx) + SEARCH; x++) {
      const site = { x, z };
      const away = Math.hypot(x - sx, z - sz);
      if (away < defs.world.recentreDistance) continue;
      const reserve = reserveAt(site, r);
      if (reserve.some((k) => { const [tx, tz] = k.split(',').map(Number); return !city.has(k) || isWaterTile(world, tx, tz); })) continue;
      const compound = compoundAt(site, r);
      const body = new Set(compound);
      if (compound.some(fixed) || channels.some((sides) => sides.every((k) => body.has(k)))) continue;
      const occupied = reserve.flatMap((k) => at.get(k)?.uid ?? []);
      const score = Math.hypot(x - mx, z - mz) + occupied.length * OCCUPIED;
      if (!best || score < best.score) best = { plan: { site, compound, reserve, occupied, away }, score };
    }
  }
  return best?.plan ?? null;
}
