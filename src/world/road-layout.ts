// مسؤولية الملف: أين تظهر زوايا الطرق — الطريق المحاذي للسور يلاصقه من الداخل، وما سواه يبقى على خط شبكته. منطق نقي
// File responsibility: where road corners appear — a road running beside the wall hugs its inner face, any other stays on its grid line. Pure logic

import { edgeCorners, tileKey } from '../core/economy';
import type { GameState } from '../core/types';
import type { PathPoint } from './winding-path';

/** مقدار اقتراب الطريق من السور الذي يبعد عنه مربعًا / How far a road moves toward a wall one tile away */
export const WALL_HUG = 0.74;

export class RoadLayout {
  private moved = new Map<string, PathPoint>();

  /** الزوايا المزاحة، مرتبة / The moved corners, sorted */
  get corners(): [string, PathPoint][] {
    return [...this.moved].sort(([a], [b]) => a.localeCompare(b));
  }

  /** يعيد حساب المواضع؛ ramparts أضلاع الأسوار والبوابات / Recomputes positions; ramparts are the wall and gate edges */
  sync(state: Pick<GameState, 'roads' | 'buildings' | 'settlement'>, ramparts: ReadonlySet<string>): void {
    const built = new Set(state.buildings.map((b) => tileKey(b.x, b.z)));
    const shifts = new Map<string, PathPoint>();
    for (const { edge } of state.roads) {
      const [[x, z]] = edgeCorners(edge);
      const flat = edge.startsWith('h');
      for (const side of [-1, 1]) {
        const wall = flat ? `h:${x},${z + side}` : `v:${x + side},${z}`;
        const between = flat ? tileKey(x, Math.min(z, z + side)) : tileKey(Math.min(x, x + side), z);
        // السور أبعد عن مركز القرية من الطريق؛ فالطريق خارجه لا يلتصق به / The wall lies farther from the village centre than the road, so a road outside does not hug it
        const inward = (flat ? z - state.settlement.z : x - state.settlement.x) * side > 0;
        if (!inward || !ramparts.has(wall) || built.has(between)) continue;
        for (const [cx, cz] of edgeCorners(edge)) {
          const key = tileKey(cx, cz);
          const shift = shifts.get(key) ?? { x: 0, z: 0 };
          shifts.set(key, shift);
          shift[flat ? 'z' : 'x'] = side * WALL_HUG;
        }
      }
    }
    this.moved = new Map([...shifts].map(([key, shift]) => {
      const [x, z] = key.split(',').map(Number);
      return [key, { x: x + shift.x, z: z + shift.z }];
    }));
  }

  /** موضع ظهور زاوية / Where a corner appears */
  shown(x: number, z: number): PathPoint {
    return this.moved.get(tileKey(x, z)) ?? { x, z };
  }

  /** الزاوية الأقرب ظهورًا إلى نقطة، فتصيب أداة الرسم والهدم الطريق الذي يراه اللاعب / The corner appearing nearest a point, so drawing and bulldozing hit the road the player sees */
  nearest(at: PathPoint): PathPoint {
    let best = { x: Math.round(at.x), z: Math.round(at.z) };
    let bestD = Infinity;
    for (const x of [Math.floor(at.x), Math.floor(at.x) + 1]) {
      for (const z of [Math.floor(at.z), Math.floor(at.z) + 1]) {
        const p = this.shown(x, z);
        const d = Math.hypot(p.x - at.x, p.z - at.z);
        if (d < bestD) [best, bestD] = [{ x, z }, d];
      }
    }
    return best;
  }
}
