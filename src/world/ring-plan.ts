// مسؤولية الملف: مخطط الطريق المحيطي كمنطق نقي — يلاصق السور من الداخل، يتسع عند البوابة ويضيق عند البيوت
// File responsibility: the ring road's plan as pure logic — hugging the wall's inner face, wider at the gate and narrower beside homes

import { edgeCorners, tileKey } from '../core/economy';
import type { PathPoint } from './winding-path';

/** بعد حافته الخارجية عن خط الشبكة نحو السور / How far its outer side lies from the grid line toward the wall */
const OUTER = 0.97;
/** العرض بالمربعات: يمر فيه عربتان، وأضيق بجوار مبنى، وأوسع حسب البعد عن البوابة / Widths in tiles: two carts pass; narrower beside a building, wider by distance from the gate */
const WIDTH = 0.48;
const BESIDE_HOMES = 0.42;
const NEAR_GATE = [0.8, 0.66, 0.54];

export interface RingCorner {
  key: string;
  outer: PathPoint;
  inner: PathPoint;
  /** اتجاه السور من خط الشبكة / Which way the wall lies from the grid line */
  side: PathPoint;
  width: number;
  /** طريق داخلي يتفرع من هذه الزاوية / An inner street branches off at this corner */
  branch: boolean;
  gate: number;
}

export interface RingPlan {
  edges: string[];
  spans: [RingCorner, RingCorner][];
}

/** roads كل الحواف، وmoved زوايا الطريق الملاصق للسور، وbuilt مربعات المباني، وgates زوايا البوابات على خط السور / roads are all edges, moved the wall-side corners, built the building tiles, gates the gate corners on the wall line */
export function planRing(roads: readonly string[], moved: ReadonlyMap<string, PathPoint>, built: ReadonlySet<string>, gates: readonly string[]): RingPlan {
  const ends = (edge: string) => edgeCorners(edge).map(([x, z]) => tileKey(x, z));
  const edges = roads.filter((e) => ends(e).every((k) => moved.has(k)));
  const ring = new Set(edges);
  const branches = new Set(roads.filter((e) => !ring.has(e)).flatMap(ends));
  const gatePoints = gates.map((k) => k.split(',').map(Number));
  const corners = new Map<string, RingCorner>();
  const corner = (key: string): RingCorner => {
    const known = corners.get(key);
    if (known) return known;
    const [x, z] = key.split(',').map(Number);
    const at = moved.get(key)!;
    const side = { x: Math.sign(at.x - x), z: Math.sign(at.z - z) };
    const gate = Math.min(Infinity, ...gatePoints.map(([gx, gz]) => Math.abs(gx - x - side.x) + Math.abs(gz - z - side.z)));
    const homes = [[0, 0], [-1, 0], [0, -1], [-1, -1]].some(([dx, dz]) => built.has(tileKey(x + dx, z + dz)));
    const width = NEAR_GATE[gate] ?? (homes ? BESIDE_HOMES : WIDTH);
    const out = (d: number) => ({ x: x + side.x * d, z: z + side.z * d });
    const made = { key, side, gate, width, outer: out(OUTER), inner: out(OUTER - width), branch: branches.has(key) };
    corners.set(key, made);
    return made;
  };
  return { edges, spans: edges.map((e) => ends(e).map(corner) as [RingCorner, RingCorner]) };
}
