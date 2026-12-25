// مسؤولية الملف: رسم طريق مجاني مكتمل فورًا، لما تهيئه اللعبة نفسها عند التأسيس أو فتح أرض جديدة
// File responsibility: laying a free road that is complete at once, for what the game itself prepares at founding or when opening new land

import { placeRoadPath } from './economy';
import type { BuildingDef, GameDefinitions, GameState, World } from './types';

/** يرسم الحواف المسموحة ويعيد الموارد كما كانت / Lays the allowed edges and leaves resources as they were */
export function layFreeRoad(state: GameState, defs: GameDefinitions, world: World, road: BuildingDef, edges: string[], now: number, uid: () => string): GameState {
  if (!edges.length) return state;
  const before = new Set(state.roads);
  const free = { ...state, resources: Object.fromEntries(defs.resources.map((r) => [r.id, Infinity])) };
  const laid = placeRoadPath(free, defs, world, road, edges, now, uid).state;
  return { ...laid, resources: state.resources, roads: laid.roads.map((r) => (before.has(r) ? r : { ...r, completesAt: now })) };
}
