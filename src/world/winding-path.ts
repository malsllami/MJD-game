// مسؤولية الملف: مسارات متعرجة طبيعية من حواف الشبكة — يجمع الحواف المتجاورة في خطوط متصلة، ويميلها قليلًا، ويلين زواياها. منطق نقي
// File responsibility: natural winding paths from grid edges — joins adjacent edges into continuous lines, sways them slightly and softens their corners. Pure logic
//
// أطراف كل خط (تفرع أو نهاية) تبقى على زاويتها تمامًا، فتلتقي الفروع. / Each line's ends (a fork or a dead end) stay exactly on their corner, so branches meet.

import { edgeCorners, tileKey } from '../core/economy';
import { createNoise } from '../core/noise';

/** نقطة بإحداثيات المربعات / A point in tile coordinates */
export interface PathPoint {
  x: number;
  z: number;
}

/** نقاط كل ضلع، ومرات التليين / Points per edge, and smoothing passes */
const SAMPLES = 8;
const SMOOTHING = 9;

/** زوايا تلتقي عندها مجموعتان من الحواف؛ تُثبَّت في مساراتهما حتى تلتقيا / Corners where two sets of edges meet; pinned in both sets' paths so they join */
export function sharedCorners(...sets: Iterable<string>[]): Set<string> {
  const seen = new Set<string>();
  const shared = new Set<string>();
  for (const set of sets) {
    const own = new Set([...set].flatMap((e) => edgeCorners(e).map(([x, z]) => tileKey(x, z))));
    for (const k of own) (seen.has(k) ? shared : seen).add(k);
  }
  return shared;
}

/**
 * مسارات الحواف؛ sway أقصى ميل عن الخط المستقيم بالمربعات قبل التليين، وpins زوايا يمر بها المسار تمامًا، وmoved زوايا تظهر في غير موضعها
 * The edges' paths; sway is the largest lean off the straight line, in tiles, before smoothing, pins are corners the path passes exactly, and moved holds corners shown elsewhere
 */
export function windingPaths(edges: Iterable<string>, seed: number, sway: number, pins: ReadonlySet<string> = new Set(), moved: ReadonlyMap<string, PathPoint> = new Map()): PathPoint[][] {
  const links = new Map<string, string[]>();
  const link = (a: string, b: string) => links.set(a, [...(links.get(a) ?? []), b]);
  for (const edge of [...new Set(edges)].sort()) {
    const [a, b] = edgeCorners(edge).map(([x, z]) => tileKey(x, z));
    link(a, b);
    link(b, a);
  }
  const used = new Set<string>();
  const ends = (k: string) => links.get(k)!.length !== 2 || pins.has(k);
  const id = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  /** يتبع الخط حتى تفرع أو نهاية أو عودة إلى بدايته / Follows a line to a fork, an end, or back to its start */
  const trace = (from: string, to: string): string[] => {
    const chain = [from, to];
    used.add(id(from, to));
    for (;;) {
      const at = chain[chain.length - 1];
      const next = ends(at) ? undefined : links.get(at)!.find((n) => !used.has(id(at, n)));
      if (!next) return chain;
      used.add(id(at, next));
      chain.push(next);
    }
  };
  const chains: string[][] = [];
  const starts = [...links.keys()];
  // الأطراف والتفرعات أولًا، ثم الحلقات المغلقة / Ends and forks first, then closed loops
  for (const forks of [true, false]) {
    for (const a of starts) {
      if (forks && !ends(a)) continue;
      for (const b of links.get(a)!) if (!used.has(id(a, b))) chains.push(trace(a, b));
    }
  }
  const noise = createNoise(seed + 808, 2);
  return chains.map((chain) => soften(chain.map((k) => {
    const [x, z] = k.split(',').map(Number);
    return moved.get(k) ?? { x, z };
  }), noise, sway));
}

function soften(corners: PathPoint[], noise: (x: number, y: number) => number, sway: number): PathPoint[] {
  let points: PathPoint[] = [corners[0]];
  for (let i = 1; i < corners.length; i++) {
    const [a, b] = [corners[i - 1], corners[i]];
    for (let s = 1; s <= SAMPLES; s++) {
      const t = s / SAMPLES;
      const x = a.x + (b.x - a.x) * t;
      const z = a.z + (b.z - a.z) * t;
      const lean = (noise(x * 1.9 + 31, z * 1.9 + 17) - 0.5) * 2 * sway * (s === SAMPLES ? 0.5 : 1);
      points.push(i === corners.length - 1 && s === SAMPLES ? b : { x: x + (b.z - a.z) * lean, z: z + (b.x - a.x) * lean });
    }
  }
  for (let pass = 0; pass < SMOOTHING; pass++) {
    points = points.map((p, i) => (i === 0 || i === points.length - 1 ? p : { x: (points[i - 1].x + p.x * 2 + points[i + 1].x) / 4, z: (points[i - 1].z + p.z * 2 + points[i + 1].z) / 4 }));
  }
  return points;
}
