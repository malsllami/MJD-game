// مسؤولية الملف: موقع المخزن المتخصص — داخل السور قرب من ينتج موارده، وإن كانت منشآتهم خارج السور فقرب مساكنهم
// File responsibility: a specialised store's place — inside the wall near whoever produces its resources, or near their homes when they work outside it

import { tileKey } from './economy';
import { enclosedTiles } from './outskirts';
import type { BuildingDef, GameDefinitions, GameState, PlacedBuilding } from './types';

/** هل ينتج المبنى شيئًا مما يحفظه المخزن؟ / Does the building produce anything the store keeps? */
const feeds = (def: BuildingDef, store: BuildingDef): boolean => Object.keys(store.storage).some((id) => (def.production[id] ?? 0) > 0);

/**
 * المباني التي يُبنى المخزن قربها: منتجو موارده داخل السور، وإلا مساكن مهنهم داخله؛ وبلا سور مغلق تُحسب القرية كلها داخلًا
 * The buildings a store goes near: producers of its resources inside the wall, else their trades' homes inside it; with no closed wall the whole village counts
 */
export function storeAnchors(state: GameState, defs: GameDefinitions, store: BuildingDef, inside = enclosedTiles(state, defs)): PlacedBuilding[] {
  const byId = new Map(defs.buildings.map((b) => [b.id, b]));
  const within = state.buildings.filter((b) => !inside.size || inside.has(tileKey(b.x, b.z)));
  const pick = (test: (def: BuildingDef) => boolean) => within.filter((b) => {
    const def = byId.get(b.buildingId);
    return !!def && def.id !== store.id && test(def);
  });
  const producers = pick((def) => feeds(def, store));
  if (producers.length) return producers;
  const trades = new Set(defs.buildings.filter((def) => feeds(def, store) && def.profession).map((def) => def.profession));
  return pick((def) => def.housing > 0 && trades.has(def.profession));
}

/**
 * دالة تحكم على مربع: هل هو داخل السور وعلى مسافة storeReach أو أقل من أحد هذه المباني؟ وnull إن لم يوجد منها شيء
 * A per-tile test: is it inside the wall and within storeReach of one of those buildings? null when there are none
 */
export function storeTest(state: GameState, defs: GameDefinitions, store: BuildingDef): ((x: number, z: number) => boolean) | null {
  const reach = defs.world.storeReach;
  if (reach <= 0) return null;
  const inside = enclosedTiles(state, defs);
  const anchors = storeAnchors(state, defs, store, inside);
  if (!anchors.length) return null;
  return (x, z) => (!inside.size || inside.has(tileKey(x, z))) && anchors.some((b) => Math.max(Math.abs(b.x - x), Math.abs(b.z - z)) <= reach);
}
