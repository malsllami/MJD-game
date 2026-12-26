// مسؤولية الملف: الحماية خارج السور كمنطق نقي — أبراج المراقبة العاملة، والمدى الذي يحميه كل برج، وما بقي خارج السور بلا حماية
// File responsibility: protection outside the wall as pure logic — the working watch towers, the reach each one protects, and what is left outside the wall unprotected

import { buildingStatus, tileKey } from './economy';
import { enclosedTiles } from './outskirts';
import type { BuildingDef, GameDefinitions, GameState, PlacedBuilding } from './types';

interface Tile {
  x: number;
  z: number;
}

export const isWatchTower = (def: BuildingDef | undefined): boolean => def?.model === 'watch-tower';

const towerIds = (defs: GameDefinitions): Set<string> => new Set(defs.buildings.filter(isWatchTower).map((b) => b.id));

/** الأبراج التي يقف عليها رامٍ إن وُجد: مكتملة ويصلها طريق / The towers an archer can man: finished and reached by a road */
export function watchTowers(state: GameState, defs: GameDefinitions, now: number): PlacedBuilding[] {
  const ids = towerIds(defs);
  return state.buildings.filter((b) => ids.has(b.buildingId) && buildingStatus(b, state, defs, now).kind === 'operating');
}

/** هل المربع ضمن مدى برج؟ المدى دائرة حول مربعه / Is the tile within a tower's reach? The reach is a circle around its tile */
export const inReach = (defs: GameDefinitions, tower: Tile, tile: Tile): boolean => Math.hypot(tile.x - tower.x, tile.z - tower.z) <= defs.world.watchTowerReach + 0.5;

/** مربعات المدى كلها / Every tile in the reach */
export function reachTiles(defs: GameDefinitions, tower: Tile): string[] {
  const r = Math.ceil(defs.world.watchTowerReach);
  const span = Array.from({ length: r * 2 + 1 }, (_, i) => i - r);
  return span.flatMap((dx) => span.map((dz) => ({ x: tower.x + dx, z: tower.z + dz }))).filter((t) => inReach(defs, tower, t)).map((t) => tileKey(t.x, t.z));
}

/** المباني خارج السور المغلق، دون الأبراج؛ وبلا سور مغلق لا خارج له / Buildings outside the closed wall, towers aside; with no closed wall there is no outside */
export function outerBuildings(state: GameState, defs: GameDefinitions): PlacedBuilding[] {
  const inside = enclosedTiles(state, defs);
  if (!inside.size) return [];
  const ids = towerIds(defs);
  return state.buildings.filter((b) => !ids.has(b.buildingId) && !inside.has(tileKey(b.x, b.z)));
}

/** ما خارج السور ولا يبلغه مدى أي برج / What lies outside the wall beyond every tower's reach */
export function unprotected(state: GameState, defs: GameDefinitions, now: number): PlacedBuilding[] {
  const towers = watchTowers(state, defs, now);
  return outerBuildings(state, defs).filter((b) => !towers.some((t) => inReach(defs, t, b)));
}
