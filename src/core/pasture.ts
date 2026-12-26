// مسؤولية الملف: الرعي خارج السور كمنطق نقي — مراعٍ ثابتة خالية أمام البوابة، ورحلة راعي كل حظيرة بقطيعه إليها على الطرق وعبر البوابة
// File responsibility: grazing outside the wall as pure logic — fixed clear pastures before the gate, and each barn's shepherd leading the flock there along the roads and through the gate
//
// الراعي أحد عمال الحظيرة الفعليين، ولا أثر لخروجه على إنتاجها. / The shepherd is one of the barn's real workers, and going out does not affect its production.

import { cornersOf, gatheringPlace, roadRoute, roundTrip, type Commute } from './commute';
import { buildingStatus, isUnderConstruction, staffingAt, tileKey } from './economy';
import { gatePoint, MARKET_DEPTH, type Obstacles, type Opening, type Spot } from './gate-plan';
import { enclosedTiles } from './outskirts';
import type { GameDefinitions, GameState } from './types';

/** مهنة صاحب القطيع في الشيت، ومهنته الظاهرة وهو يرعى / The flock keeper's profession in the sheet, and the trade shown while grazing */
const HERDER = 'herder';
export const SHEPHERD = 'shepherd';
/** نصف ضلع المرعى بالمربعات / A pasture's half side in tiles */
export const PASTURE_HALF = 0.9;
/** مواضع المراعي: [على طول السور، نحو الخارج]، وراء صفي السوق / Pasture places: [along the wall, outward], past the market's rows */
const PLACES: [number, number][] = [[-3.2, 5.4], [3.2, 5.4], [-3.2, 7.6], [3.2, 7.6], [-5.4, 6], [5.4, 6]];

/** المراعي الخالية من المباني والماء، هي والطريق إليها من آخر ممر السوق / Pastures free of buildings and water, along with the way to them from the market lane's end */
export function pasturesFor(gate: Opening, centre: Spot, obstacles: Obstacles): Spot[] {
  const free = (p: Spot) => !obstacles.tiles.has(tileKey(Math.floor(p.x), Math.floor(p.z)));
  const end = gatePoint(gate, centre, 0, MARKET_DEPTH);
  return PLACES.map(([along, out]) => gatePoint(gate, centre, along, out)).filter((p) => {
    const ground = [-PASTURE_HALF, 0, PASTURE_HALF].flatMap((dx) => [-PASTURE_HALF, 0, PASTURE_HALF].map((dz) => ({ x: p.x + dx, z: p.z + dz })));
    const way = [0.25, 0.5, 0.75].map((t) => ({ x: end.x + (p.x - end.x) * t, z: end.z + (p.z - end.z) * t }));
    return [...ground, ...way].every(free);
  });
}

/** مربعات مرعى / A pasture's tiles */
export const pastureTiles = (p: Spot): string[] =>
  [...new Set([-PASTURE_HALF, 0, PASTURE_HALF].flatMap((dx) => [-PASTURE_HALF, 0, PASTURE_HALF].map((dz) => tileKey(Math.floor(p.x + dx), Math.floor(p.z + dz)))))];

/**
 * رحلة راعٍ لكل حظيرة عاملة فيها راعٍ، ما دام لها مرعى. القطيع يبيت في حظيرته إن كانت داخل السور، وإلا فعند بيت الراعي أو ساحة الحكم
 * A shepherd's trip per operating barn that has a herder, while pastures last. The flock sleeps at its barn when that is inside the wall, otherwise by the herder's home or the compound's square
 */
export function flockTrips(state: GameState, defs: GameDefinitions, now: number, links: ReadonlyMap<string, string[]>, gate: Opening, pastures: readonly Spot[]): Commute[] {
  const byId = new Map(defs.buildings.map((b) => [b.id, b]));
  const crew = staffingAt(state, defs, now);
  const inside = enclosedTiles(state, defs);
  const pen = state.buildings.find((b) => byId.get(b.buildingId)?.housing && byId.get(b.buildingId)?.profession === HERDER && !isUnderConstruction(b, now));
  const lane = Array.from({ length: MARKET_DEPTH }, (_, i) => { const p = gatePoint(gate, state.settlement, 0, i + 1); return tileKey(p.x, p.z); });
  const barns = state.buildings.filter((b) => {
    const def = byId.get(b.buildingId);
    return def?.profession === HERDER && def.workers > 0 && (crew.get(b.uid)?.assigned ?? 0) > 0 && buildingStatus(b, state, defs, now).kind === 'operating';
  });
  return barns.slice(0, pastures.length).flatMap((b, i): Commute[] => {
    const home: Spot = inside.has(tileKey(b.x, b.z)) ? b : pen ?? gatheringPlace(state);
    const way = roadRoute(links, cornersOf(home), [], [tileKey(gate.x, gate.z)]);
    if (!way) return [];
    const pasture = pastures[i];
    const end = gatePoint(gate, state.settlement, 0, MARKET_DEPTH);
    const place = { x: home.x, z: home.z };
    return [{
      id: `flock:${b.uid}`, buildingUid: b.uid, buildingId: b.buildingId, trade: SHEPHERD, slot: i, outside: true, market: false, hauls: false,
      home: place, work: { x: pasture.x - 0.5, z: pasture.z - 0.5 }, store: place,
      ...roundTrip([...way, ...lane], way.length - 1, Math.hypot(pasture.x - end.x, pasture.z - end.z)),
    }];
  });
}
