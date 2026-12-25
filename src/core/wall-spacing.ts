// مسؤولية الملف: المسافة بين السور والقرية كمنطق نقي — السور على بُعد مربع من حدود الدولة، ويمر بينه وبين المباني طريق دائري
// File responsibility: the space between the wall and the village as pure logic — the wall stands a tile outside the nation's border, with a ring road between it and the buildings

import { edgeTiles, isRoad, tileEdges, tileKey } from './economy';
import type { BuildingDef, GameDefinitions, GameState, PlacedRoad } from './types';

/** الجهات الأربع: ضلع المربع نحوها، ومقدار إزاحته للخارج / The four sides: the tile's edge toward each, and its outward shift */
const SIDES: { dx: number; dz: number; edge: (x: number, z: number) => string }[] = [
  { dx: 0, dz: -1, edge: (x, z) => `h:${x},${z}` },
  { dx: 0, dz: 1, edge: (x, z) => `h:${x},${z + 1}` },
  { dx: -1, dz: 0, edge: (x, z) => `v:${x},${z}` },
  { dx: 1, dz: 0, edge: (x, z) => `v:${x + 1},${z}` },
];
const split = (key: string) => key.split(',').map(Number) as [number, number];

/** سور أو بوابة (لا قناة ولا جدول) / A wall or a gate (not a canal or a stream) */
export const isRampart = (def: BuildingDef | undefined): boolean => def?.model === 'wall' || def?.model === 'gate';

/** المسافة مفعّلة حين يترك الشيت فراغًا بين القرية والغابة / Spacing is on when the sheet leaves a gap between the village and the forest */
export const isWallSpaced = (defs: GameDefinitions): boolean => defs.world.frontierGap >= 1;

/** أضلاع حدود مجموعة مربعات / The border edges of a set of tiles */
export function borderEdges(tiles: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (const key of tiles) {
    const [x, z] = split(key);
    for (const s of SIDES) if (!tiles.has(tileKey(x + s.dx, z + s.dz))) out.push(s.edge(x, z));
  }
  return out.sort();
}

/** مربعات الدولة مع المربع الفارغ حولها، حيث يصل السور / The nation's tiles plus the empty tile around them, as far as the wall reaches */
export function wallReach(territory: readonly string[]): Set<string> {
  const out = new Set(territory);
  for (const key of territory) {
    const [x, z] = split(key);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) out.add(tileKey(x + dx, z + dz));
  }
  return out;
}

/** هل يلاصق الضلع مبنى؟ / Does the edge touch a building? */
export function touchesBuilding(state: GameState, edge: string): boolean {
  const sides = new Set(edgeTiles(edge).map(([x, z]) => tileKey(x, z)));
  return state.buildings.some((b) => sides.has(tileKey(b.x, b.z)));
}

/** هل يلاصق المربع سورًا أو بوابة؟ / Does the tile touch a wall or a gate? */
export function touchesWall(state: GameState, defs: GameDefinitions, x: number, z: number): boolean {
  const sides = new Set(tileEdges(x, z));
  return state.walls.some((w) => sides.has(w.edge) && isRampart(defs.buildings.find((b) => b.id === w.buildingId)));
}

/**
 * ينقل سور الحفظ الأقدم مربعًا إلى الخارج مرة واحدة ويضع مكانه طريقًا: كل قطعة على الحدود تنتقل بنوعها، والزوايا تُكمل مجانًا؛
 * الأسوار الداخلية وما سواها يبقى كما هو
 * Moves an older save's wall one tile outward, once, leaving a road in its place: every border piece moves with its kind and corners are
 * completed for free; inner walls and everything else stay as they are
 */
export function spaceOldWall(state: GameState, defs: GameDefinitions): GameState {
  if (state.wallSpaced || !isWallSpaced(defs)) return state;
  const byId = new Map(defs.buildings.map((b) => [b.id, b]));
  const owned = new Set(state.territory);
  const ramparts = new Map(state.walls.filter((w) => isRampart(byId.get(w.buildingId))).map((w) => [w.edge, w]));
  const taken = new Set(state.walls.map((w) => w.edge));
  const wallId = defs.buildings.find((b) => b.model === 'wall')?.id;
  const moved = new Map<string, PlacedRoad>();
  const left = new Set<string>();

  for (const key of owned) {
    const [x, z] = split(key);
    const open = SIDES.filter((s) => !owned.has(tileKey(x + s.dx, z + s.dz)));
    const walled = open.filter((s) => ramparts.has(s.edge(x, z)));
    for (const s of walled) {
      const piece = ramparts.get(s.edge(x, z))!;
      const target = s.edge(x + s.dx, z + s.dz);
      left.add(piece.edge);
      // في الزوايا الغائرة قد يبقى الهدف ملاصقًا للدولة، فلا سور هناك / In concave corners the target may still touch the nation, so no wall goes there
      if (!taken.has(target) && !owned.has(tileKey(x + s.dx * 2, z + s.dz * 2))) moved.set(target, { ...piece, edge: target });
    }
    // زاوية بارزة: ضلعان يغلقان الركن الجديد / A convex corner: two edges close the new corner
    for (const a of walled.filter((s) => s.dx)) {
      for (const b of walled.filter((s) => s.dz)) {
        const [cx, cz] = [x + a.dx, z + b.dz];
        if (!wallId || owned.has(tileKey(cx, cz))) continue;
        const piece = ramparts.get(a.edge(x, z))!;
        for (const s of [a, b]) {
          const edge = s.edge(cx, cz);
          if (!taken.has(edge)) moved.set(edge, { ...piece, uid: `${piece.uid}-${s.dx ? 'a' : 'b'}`, buildingId: wallId, edge });
        }
      }
    }
  }
  if (!left.size) return { ...state, wallSpaced: true };
  const road = defs.buildings.find((b) => isRoad(b) && b.stage === defs.stages[0].id);
  const roads = new Set(state.roads.map((r) => r.edge));
  const ring = road ? [...left].filter((e) => !roads.has(e)).map((edge): PlacedRoad => ({ ...ramparts.get(edge)!, uid: `ring-${edge}`, buildingId: road.id, edge })) : [];
  return {
    ...state,
    wallSpaced: true,
    walls: [...state.walls.filter((w) => !left.has(w.edge)), ...[...moved.values()].sort((a, b) => a.edge.localeCompare(b.edge))],
    roads: [...state.roads, ...ring],
  };
}
