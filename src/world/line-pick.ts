// مسؤولية الملف: اختيار ما يُرسم على الحواف بالضغط قربه حيث يظهر — الأسوار والقنوات والجداول أولًا ثم الطرق. منطق نقي
// File responsibility: picking what is drawn on edges by tapping near where it appears — walls, canals and streams first, then roads. Pure logic

import { edgeCorners } from '../core/economy';
import type { GameState, PlacedRoad } from '../core/types';
import type { PathPoint } from './winding-path';

/** الطرق كثيرة وعريضة، فتُختار من مسافة أقرب حتى تبقى المربعات سهلة الضغط / Roads are many and wide, so they are picked from closer in, keeping tiles easy to tap */
const ROAD_SHARE = 0.65;

/** بعد نقطة عن قطعة مستقيمة / A point's distance to a straight piece */
export function distanceToPiece(at: PathPoint, a: PathPoint, b: PathPoint): number {
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  const t = Math.max(0, Math.min(1, ((at.x - a.x) * dx + (at.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(at.x - (a.x + dx * t), at.z - (a.z + dz * t));
}

/** أقرب قطعة ضمن المسافة، أو undefined؛ shown موضع ظهور زاوية الطريق / The nearest piece within the distance, or undefined; shown is where a road's corner appears */
export function lineNear(state: GameState, at: PathPoint, within: number, shown: (x: number, z: number) => PathPoint): PlacedRoad | undefined {
  const nearest = (pieces: PlacedRoad[], reach: number, place: (x: number, z: number) => PathPoint) => {
    let best: PlacedRoad | undefined;
    let bestD = reach;
    for (const p of pieces) {
      const [a, b] = edgeCorners(p.edge).map(([x, z]) => place(x, z));
      const d = distanceToPiece(at, a, b);
      if (d <= bestD) [best, bestD] = [p, d];
    }
    return best;
  };
  return nearest(state.walls, within, (x, z) => ({ x, z })) ?? nearest(state.roads, within * ROAD_SHARE, shown);
}
