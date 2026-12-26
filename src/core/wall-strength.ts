// مسؤولية الملف: متانة السور والبوابات كمنطق نقي — مستوى واحد للسور كله يدفعه اللاعب، بمدة وشروط من الشيت، ومواضع أبراج الدعم
// File responsibility: the wall's and gates' strength as pure logic — one level for the whole wall paid by the player, with its time and conditions from the sheet, and the support turrets' places

import { edgeCorners, missingResources, pay, tileKey, type Check } from './economy';
import { activeWorks } from './frontier';
import { towerCorners } from './garrison';
import type { Spot } from './gate-plan';
import { governmentLevelOf } from './levels';
import type { GameDefinitions, GameState, WallLevel } from './types';
import { isRampart } from './wall-spacing';

type Strengthened = Pick<GameState, 'wallStrength'>;

/** مستوى المتانة الآن؛ والترقية الجارية لا تُحسب حتى تكتمل / The strength level now; a running upgrade does not count until it finishes */
export function wallLevelOf(state: Strengthened, now: number): number {
  const work = state.wallStrength;
  if (!work) return 1;
  return work.completesAt <= now ? work.level : work.level - 1;
}

export const isStrengthening = (state: Strengthened, now: number): boolean => !!state.wallStrength && state.wallStrength.completesAt > now;

/** صف المستوى الحالي والتالي من الشيت / The current and next levels' rows from the sheet */
export function wallLevelRows(defs: GameDefinitions, state: Strengthened, now: number): { current: WallLevel | null; next: WallLevel | null } {
  const level = wallLevelOf(state, now);
  const row = (n: number) => defs.wallLevels.find((l) => l.level === n) ?? null;
  return { current: row(level), next: row(level + 1) };
}

/** هل يمكن تدعيم السور الآن؟ / Can the wall be strengthened now? */
export function checkWallUpgrade(defs: GameDefinitions, state: GameState, now: number): Check {
  const { next } = wallLevelRows(defs, state, now);
  if (isStrengthening(state, now)) return { ok: false, reason: 'تدعيم السور جارٍ الآن' };
  if (!next) return { ok: false, reason: 'السور في أعلى متانة' };
  const ramparts = new Set(defs.buildings.filter(isRampart).map((b) => b.id));
  if (!state.walls.some((w) => ramparts.has(w.buildingId))) return { ok: false, reason: 'ابنِ سورًا أولًا' };
  if (governmentLevelOf(defs, state) < next.governmentLevel) {
    const needed = defs.governmentLevels.find((l) => l.level === next.governmentLevel);
    return { ok: false, reason: `يحتاج ترقية الحكم إلى ${needed?.name ?? `المستوى ${next.governmentLevel}`}` };
  }
  if (activeWorks(state, now) >= defs.world.maxConcurrentBuilds) return { ok: false, reason: 'وصلت للحد الأقصى من البناء المتزامن؛ انتظر اكتمال مبنى' };
  const shortage = missingResources(defs, state, next.cost);
  return shortage ? { ok: false, reason: `الموارد غير كافية؛ ينقص ${shortage}` } : { ok: true };
}

/** يدفع التكلفة ويبدأ التدعيم للسور كله (بعد نجاح checkWallUpgrade) / Pays and starts strengthening the whole wall (after checkWallUpgrade) */
export function strengthenWall(defs: GameDefinitions, state: GameState, now: number): GameState {
  const { next } = wallLevelRows(defs, state, now);
  if (!next) return state;
  return { ...state, resources: pay(state.resources, next.cost), wallStrength: { level: next.level, startedAt: now, completesAt: now + next.seconds * 1000 } };
}

/** بُعد أبراج الدعم عن بعضها وعن أبراج الزوايا، وعن البوابات، بالمربعات / How far support turrets stand from each other and the corner towers, and from gates, in tiles */
const TURRET_EVERY = 4;
const OFF_GATE = 2;

/** مواضع أبراج الدعم على امتداد السور المستقيم / The support turrets' places along the straight wall */
export function turretSpots(walls: readonly string[], gates: readonly string[]): Spot[] {
  const taken: Spot[] = towerCorners(walls);
  const openings = gates.flatMap((e) => edgeCorners(e));
  const reach = new Map<string, { at: Spot; n: number }>();
  for (const [x, z] of walls.flatMap((e) => edgeCorners(e))) reach.set(tileKey(x, z), { at: { x, z }, n: (reach.get(tileKey(x, z))?.n ?? 0) + 1 });
  const apart = (a: Spot, b: Spot) => Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z));
  const picked: Spot[] = [];
  const inOrder = [...reach.values()].filter(({ n }) => n === 2).map(({ at }) => at).sort((a, b) => a.x - b.x || a.z - b.z);
  for (const at of inOrder) {
    if (taken.some((t) => apart(t, at) < TURRET_EVERY) || openings.some(([x, z]) => apart({ x, z }, at) < OFF_GATE)) continue;
    picked.push(at);
    taken.push(at);
  }
  return picked;
}
