// مسؤولية الملف: مواقع بناء السور الجارية كمنطق نقي — خطوط القطع التي تُبنى معًا، وارتفاع كل قطعة الآن، وعدد من يبنيها
// File responsibility: running wall works as pure logic — the lines of pieces built together, how high each piece stands now, and how many build it

import { edgeCorners, isUnderConstruction } from './economy';
import type { GameState, PlacedRoad } from './types';

export interface WallWork {
  id: string;
  edges: string[];
  /** طرفا الخط بالمربعات / The line's two ends, in tiles */
  from: { x: number; z: number };
  to: { x: number; z: number };
  startedAt: number;
  completesAt: number;
  crew: number;
}

/** كم قطعة ترتفع معًا / How many pieces rise together */
const RISING_TOGETHER = 2.5;
/** أقل فريق وأكبره، وقطع كل عامل إضافي / The smallest and largest crew, and the pieces per extra worker */
const CREW = [2, 4] as const;
const PIECES_PER_WORKER = 4;
const PIECES_PER_PILE = 3;
/** بُعد الأكوام عن السور نحو القرية بالمربعات / How far the piles lie from the wall toward the village, in tiles */
export const PILE_OFF = 0.5;

/** تقدم العمل من 0 إلى 1 / The work's progress from 0 to 1 */
export const workProgress = (work: { startedAt: number; completesAt: number }, now: number): number =>
  Math.min(1, Math.max(0, (now - work.startedAt) / Math.max(1, work.completesAt - work.startedAt)));

/** ارتفاع القطعة ذات الترتيب index من 0 إلى 1، قطعة بعد قطعة على طول الخط / How high the piece at index stands from 0 to 1, one after another along the line */
export const raisedAt = (work: WallWork, index: number, now: number): number =>
  Math.min(1, Math.max(0, (workProgress(work, now) * (work.edges.length + RISING_TOGETHER) - index) / RISING_TOGETHER));

/** أكوام المواد على طول الخط، بُعد كل منها عن أوله بالمربعات / The material piles along the line, each one's distance from its start in tiles */
export function pilesOf(work: WallWork): number[] {
  const length = work.edges.length;
  const count = Math.ceil(length / PIECES_PER_PILE);
  return Array.from({ length: count }, (_, i) => ((i + 0.5) * length) / count);
}

/** مواقع البناء الآن: كل خط مستقيم متصل بدأ معًا موقع / The sites now: each straight joined line begun together is one */
export function wallWorks(state: GameState, now: number): WallWork[] {
  const groups = new Map<string, { at: number; piece: PlacedRoad }[]>();
  for (const piece of state.walls) {
    if (!isUnderConstruction(piece, now)) continue;
    const flat = piece.edge[0] === 'h';
    const [x, z] = piece.edge.slice(2).split(',').map(Number);
    const key = `${piece.edge[0]}${flat ? z : x}|${piece.startedAt}|${piece.completesAt}`;
    groups.set(key, [...(groups.get(key) ?? []), { at: flat ? x : z, piece }]);
  }
  const out: WallWork[] = [];
  for (const [key, group] of groups) {
    group.sort((a, b) => a.at - b.at);
    let run: typeof group = [];
    const close = () => {
      if (!run.length) return;
      const edges = run.map((r) => r.piece.edge);
      const [[ax, az]] = edgeCorners(edges[0]);
      const [, [bx, bz]] = edgeCorners(edges[edges.length - 1]);
      const { startedAt, completesAt } = run[0].piece;
      out.push({ id: `${key}|${run[0].at}`, edges, from: { x: ax, z: az }, to: { x: bx, z: bz }, startedAt, completesAt, crew: Math.min(CREW[1], CREW[0] + Math.floor(edges.length / PIECES_PER_WORKER)) });
      run = [];
    };
    for (const item of group) {
      if (run.length && item.at !== run[run.length - 1].at + 1) close();
      run.push(item);
    }
    close();
  }
  return out;
}
