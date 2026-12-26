// مسؤولية الملف: صورة مصغرة لخطة تخطيط من بيانات القرية نفسها — المباني بلون مجموعتها، والشوارع، والسور، ومجمع الحكم
// File responsibility: a small picture of a layout plan from the village's own data — buildings in their group's colour, streets, the wall and the compound

import { groupOf, type CityPlan, type Group } from '../core/city-planner';
import { edgeCorners, isRoad, isWall } from '../core/economy';
import { isCanal } from '../core/irrigation';
import { villageTiles } from '../core/line-move';
import type { GameDefinitions } from '../core/types';

/** لون كل مجموعة واسمها، في الصورة وعلى الأرض / Each group's colour and name, in the picture and on the ground */
export const GROUPS: Record<Group, { name: string; color: string }> = {
  home: { name: 'سكن', color: '#e9b872' },
  trade: { name: 'تجارة', color: '#e0605a' },
  store: { name: 'تخزين', color: '#7fb7d8' },
  service: { name: 'خدمات', color: '#8fd08f' },
};

export function planPicture(plan: CityPlan, defs: GameDefinitions): string {
  const byId = new Map(defs.buildings.map((b) => [b.id, b]));
  const { state } = plan;
  const land = villageTiles(state, defs);
  const village = new Set(land);
  const at = land.map((k) => k.split(',').map(Number));
  const [x0, x1] = [Math.min(...at.map(([x]) => x)) - 1.3, Math.max(...at.map(([x]) => x)) + 2.3];
  const [z0, z1] = [Math.min(...at.map(([, z]) => z)) - 1.3, Math.max(...at.map(([, z]) => z)) + 2.3];
  // الشمال أعلى الصورة، فمحور z معكوس / North is up, so z is flipped
  const y = (z: number) => z1 - z;
  const box = (x: number, z: number, size: number, color: string, inset = 0.1) => `<rect x="${x - x0 + inset}" y="${y(z + size) + inset}" width="${size - inset * 2}" height="${size - inset * 2}" rx=".16" fill="${color}"/>`;
  const path = (edges: string[], color: string, width: number) => {
    const d = edges.map((e) => edgeCorners(e).map(([x, z], i) => `${i ? 'L' : 'M'}${x - x0} ${y(z)}`).join('')).join('');
    return d ? `<path d="${d}" stroke="${color}" stroke-width="${width}" stroke-linecap="round" fill="none"/>` : '';
  };
  const near = (edge: string) => edgeCorners(edge).every(([x, z]) => x >= x0 && x <= x0 + (x1 - x0) && z >= z0 && z <= z1);
  const walls = state.walls.filter((w) => near(w.edge));
  const r = state.settlement.radius ?? 0;
  return `<svg viewBox="0 0 ${x1 - x0} ${z1 - z0}" role="img" aria-label="توزيع النموذج">
    ${path(state.roads.filter((p) => near(p.edge) && isRoad(byId.get(p.buildingId)!)).map((p) => p.edge), '#cdb98d', 0.26)}
    ${path(walls.filter((w) => isCanal(byId.get(w.buildingId))).map((w) => w.edge), '#6fb7d6', 0.16)}
    ${path(walls.filter((w) => isWall(byId.get(w.buildingId)!) && !isCanal(byId.get(w.buildingId))).map((w) => w.edge), '#a9744a', 0.3)}
    ${box(state.settlement.x - r, state.settlement.z - r, r * 2 + 1, '#c9a961', 0.15)}
    ${state.buildings.filter((b) => village.has(`${b.x},${b.z}`)).map((b) => box(b.x, b.z, 1, GROUPS[groupOf(byId.get(b.buildingId)!, defs)].color)).join('')}
  </svg>`;
}
