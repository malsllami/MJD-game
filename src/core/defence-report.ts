// مسؤولية الملف: تقرير مركز القيادة كمنطق نقي — نقاط الضعف في السور: فتحاته، والبوابات الناقصة الحراس أو الرماة، وأبراج الزوايا الخالية، وموضع كل منها
// File responsibility: the command centre's report as pure logic — the wall's weak points: its gaps, gates short of guards or archers, empty corner towers, and where each one is

import { edgeCorners, tileKey } from './economy';
import { cityGate, otherGates, type Opening, type Spot } from './gate-plan';
import { postsIn, type Posting } from './garrison';
import { marketGateEdges, SIDE_NAMES, sideOf } from './main-gates';
import { enclosedTiles } from './outskirts';
import type { GameDefinitions, GameState } from './types';
import { formatNumber } from '../utils/format';
import { unprotected } from './outer-guard';
import { isRampart } from './wall-spacing';

/** نقطة ضعف: موضعها على شبكة المربعات، وما ينقصها / A weak point: its place on the tile grid, and what it lacks */
export interface WeakPoint {
  at: Spot;
  place: string;
  lack: string;
}

/** من يقف عند كل موضع بترتيب المشهد نفسه: البوابات أولًا ثم أبراج الزوايا / Who stands at each place, in the scene's own order: gates first, then the corner towers */
const filled = (total: number, index: number, size: number): number => Math.min(size, Math.max(0, total - index * size));

const people = (n: number, one: string, two: string, many: string): string => (n === 1 ? one : n === 2 ? two : `${formatNumber(n)} ${many}`);

/** أطراف السور المفتوحة: عقدة لا يصلها إلا ضلع واحد / The wall's open ends: a corner only one edge reaches */
function openEnds(edges: readonly string[]): Spot[] {
  const reach = new Map<string, { at: Spot; n: number }>();
  for (const [x, z] of edges.flatMap((e) => edgeCorners(e))) {
    const k = tileKey(x, z);
    reach.set(k, { at: { x, z }, n: (reach.get(k)?.n ?? 0) + 1 });
  }
  return [...reach.values()].filter(({ n }) => n === 1).map(({ at }) => at);
}

/** ربع المدينة الذي فيه البرج / The city's quarter a tower stands in */
const quarterOf = (at: Spot, centre: Spot): string => `${at.z > centre.z ? 'الشمال' : 'الجنوب'} ${at.x > centre.x ? 'الشرقي' : 'الغربي'}`;

function gapsIn(state: GameState, defs: GameDefinitions): WeakPoint[] {
  if (enclosedTiles(state, defs).size) return [];
  const edges = state.walls.filter((w) => isRampart(defs.buildings.find((b) => b.id === w.buildingId))).map((w) => w.edge);
  if (!edges.length) return [{ at: state.settlement, place: 'المدينة', lack: 'لا سور يحيط بها' }];
  const ends = openEnds(edges);
  return ends.length ? ends.map((at) => ({ at, place: `السور في ${quarterOf(at, state.settlement)}`, lack: 'طرفه مفتوح' })) : [{ at: state.settlement, place: 'السور', lack: 'لا يحيط بمبنى الحكم' }];
}

/** نقاط الضعف الآن، الأخطر أولًا / The weak points now, the most dangerous first */
export function weakPoints(state: GameState, defs: GameDefinitions, posting: Posting, now: number): WeakPoint[] {
  const centre = state.settlement;
  const edges = marketGateEdges(state, defs);
  const first = cityGate(edges, centre);
  const gates: Opening[] = [...(first ? [first] : []), ...otherGates(edges, centre)];
  const perGate = gates.length ? posting.guardsNeeded / gates.length : 0;
  const atGates = gates.flatMap((gate, i): WeakPoint[] => {
    const guards = perGate - filled(posting.guards + posting.civil, i, perGate);
    const archers = perGate - filled(posting.archers, i, perGate);
    const lacks = [guards && people(guards, 'حارس', 'حارسان', 'حراس'), archers && people(archers, 'رامٍ', 'راميان', 'رماة')].filter(Boolean);
    return lacks.length ? [{ at: { x: gate.x, z: gate.z }, place: `البوابة ${SIDE_NAMES[sideOf(gate, centre)]}`, lack: `ينقصها ${lacks.join(' و')}` }] : [];
  });
  const { towers: corners, outposts } = postsIn(state, defs, now);
  const spare = Math.max(0, posting.archers - gates.length * perGate);
  const quarters = new Map<string, Spot[]>();
  for (const at of corners.slice(spare)) {
    const q = quarterOf(at, centre);
    quarters.set(q, [...(quarters.get(q) ?? []), at]);
  }
  const towers = [...quarters].map(([q, spots]) => ({ at: spots[0], place: spots.length === 1 ? `برج ${q}` : `أبراج ${q}`, lack: `ينقصها ${people(spots.length, 'رامٍ', 'راميان', 'رماة')}` }));
  const bare = outposts.slice(Math.max(0, spare - corners.length)).map((t) => ({ at: t, place: `برج المراقبة في ${quarterOf(t, centre)}`, lack: 'بلا رامٍ' }));
  const open = unprotected(state, defs, now);
  const outside = open.length ? [{ at: open[0], place: 'خارج السور', lack: open.length === 1 ? 'مبنى بلا برج مراقبة' : `${people(open.length, '', 'مبنيان', open.length > 10 ? 'مبنى' : 'مبانٍ')} بلا برج مراقبة` }] : [];
  return [...gapsIn(state, defs), ...atGates, ...towers.map((t) => (t.place.startsWith('برج ') ? { ...t, lack: 'بلا رامٍ' } : t)), ...bare, ...outside];
}
