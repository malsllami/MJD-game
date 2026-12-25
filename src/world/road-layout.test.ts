// مسؤولية الملف: اختبار مواضع الطرق — طريق السور يلاصقه، والبقية على خطوطها، وأداة الرسم تصيب ما يظهر
// File responsibility: tests road positions — the wall road hugs the wall, others stay on their lines, and the tool hits what is shown

import { expect, it } from 'vitest';
import type { GameState } from '../core/types';
import { RoadLayout, WALL_HUG } from './road-layout';

const layout = (roads: string[], walls: string[], buildings: { x: number; z: number }[] = []) => {
  const l = new RoadLayout();
  l.sync({ roads: roads.map((edge) => ({ edge })), buildings, settlement: { x: 5, z: 5 } } as unknown as GameState, new Set(walls));
  return l;
};
// ركن قرية: السور على الخط 0، والطريق الدائري على الخط 1، وزقاق ينزل منه / A village corner: the wall on line 0, the ring road on line 1, an alley leading off it
const roads = ['h:1,1', 'h:2,1', 'v:1,1', 'v:1,2', 'v:3,1'];
const walls = ['h:0,0', 'h:1,0', 'h:2,0', 'v:0,0', 'v:0,1', 'v:0,2'];

it('الطريق المحاذي للسور يلاصقه، والركن يقترب من الجهتين', () => {
  const l = layout(roads, walls);
  expect(l.shown(2, 1)).toEqual({ x: 2, z: 1 - WALL_HUG });
  expect(l.shown(1, 1)).toEqual({ x: 1 - WALL_HUG, z: 1 - WALL_HUG });
  expect(l.shown(3, 2)).toEqual({ x: 3, z: 2 });
});
it('لا يتحرك بلا سور، ولا فوق مبنى، ولا خارج السور', () => {
  expect(layout(roads, []).corners).toEqual([]);
  expect(layout(['h:5,1'], ['h:5,0'], [{ x: 5, z: 0 }]).corners).toEqual([]);
  expect(layout(['h:5,-1'], ['h:5,0']).corners).toEqual([]);
});
it('الأداة تصيب الطريق الظاهر قرب السور، والسور عند قدمه', () => {
  const l = layout(roads, walls);
  expect(l.nearest({ x: 2, z: 1 - WALL_HUG })).toEqual({ x: 2, z: 1 });
  expect(l.nearest({ x: 2, z: 0.02 })).toEqual({ x: 2, z: 0 });
  expect(l.nearest({ x: 3.1, z: 2.2 })).toEqual({ x: 3, z: 2 });
});
