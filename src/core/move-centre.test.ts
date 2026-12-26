// اختبارات نقل مركز المدينة / Tests of moving the city's centre
import { describe, expect, it } from 'vitest';
import { seedDefinitions } from '../test/gas-harness';
import { suggestCentre } from './city-centre';
import { buildingStatus, createInitialState, isSettlementTile, isWaterTile, tileKey } from './economy';
import { clearingParcel } from './frontier';
import { cityGate } from './gate-plan';
import { onCentreSite, planClearing } from './group-move';
import { moveWallToBorder } from './line-move';
import { mainStreet } from '../world/main-street';
import { edgesOf, mainGates, marketGateEdges, palaceDoor, sideOf } from './main-gates';
import { planCentreMove } from './move-centre';
import { joinedPlaces } from './road-guard';
import { suggestStartSites } from './start-sites';
import type { GameState, World } from './types';
import { generateWorld } from './world-gen';

const defs = seedDefinitions();
const T0 = 1_000_000;
let n = 0;
const uid = () => `t${n++}`;
const RICH = 1e6;

/** قرية حقيقية كبرت في جهة، ونُقل سورها إلى حدودها، وحُجز مركزها وأُخلي / A real village grown on one side, its wall moved to its border, its centre reserved and cleared */
function grown(seed: number, dx: number, dz: number, size = 8): { world: World; state: GameState } | null {
  const settings = { ...defs.world, seed };
  const world = generateWorld(settings, defs.terrain, defs.deposits);
  const first = createInitialState({ ...defs, world: settings }, world, suggestStartSites(world, { ...defs, world: settings })[0], T0);
  const { x: sx, z: sz } = first.settlement;
  const reach = defs.stages[0].territoryRadius;
  const land = new Set(first.territory);
  for (let i = 1; i <= size; i++) for (let j = -reach; j <= reach; j++) land.add(dx ? tileKey(sx + dx * (reach + i), sz + j) : tileKey(sx + j, sz + dz * (reach + i)));
  const wide: GameState = { ...first, territory: [...land], resources: Object.fromEntries(defs.resources.map((r) => [r.id, RICH])) };
  const wall = moveWallToBorder(wide, defs, world, T0, uid);
  if (!wall.ok) return null;
  const later = T0 + 1e6;
  const walled = { ...wall.state, resources: wide.resources };
  const site = suggestCentre(walled, defs, world)?.site;
  if (!site) return null;
  const held = { ...walled, centreSite: site };
  const clear = onCentreSite(held, defs).movable.length ? planClearing(held, defs, world, later) : null;
  if (clear && !clear.ok) return null;
  return { world, state: { ...(clear?.state ?? held), resources: wide.resources } };
}
const NOW = T0 + 1e6;
const cases = [defs.world.seed, 11, 222, 3003].flatMap((seed) => ([[1, 0], [-1, 0], [0, 1]] as const).map(([dx, dz]) => ({ name: `${seed} ${dx},${dz}`, made: grown(seed, dx, dz) }))).filter((c) => c.made);

describe('نقل المركز / moving the centre', () => {
  it('ينجح على قرى مختلفة ويبقى كل مبنى وبوابة موصولًا / works on different villages, every building and gate still joined', () => {
    const refused: string[] = [];
    for (const { name, made } of cases) {
      const { world, state } = made!;
      const frozen = JSON.stringify(state);
      const t = performance.now();
      const plan = planCentreMove(state, defs, world, NOW, uid);
      if (process.env.CENTRE_LOG) refused.push(`#${name} ${plan.ok} ${plan.reason} ms${Math.round(performance.now() - t)} gate${plan.gate.length} +${plan.roadsAdded.length} -${plan.roadsRemoved.length} moved${plan.moves.length} stuck${plan.stuck.length} b${state.buildings.length}`);
      expect(JSON.stringify(state)).toBe(frozen);
      if (!plan.ok) { refused.push(`${name}: ${plan.reason}`); continue; }
      const after = plan.state;
      expect(after.settlement).toEqual({ ...state.settlement, ...state.centreSite });
      expect(after.centreSite).toBeUndefined();
      expect(after.origin).toEqual({ x: state.settlement.x, z: state.settlement.z });
      const bare = (s: GameState) => s.buildings.map(({ x: _x, z: _z, ...b }) => b);
      expect(bare(after)).toEqual(bare(state));
      expect(after.population).toBe(state.population);
      expect(new Set(after.buildings.map((b) => tileKey(b.x, b.z))).size).toBe(after.buildings.length);
      expect(new Set(after.roads.map((r) => r.edge)).size).toBe(after.roads.length);
      expect(new Set(after.roads.map((r) => r.uid)).size).toBe(after.roads.length);
      for (const b of after.buildings) {
        expect(isSettlementTile(after, b.x, b.z)).toBe(false);
        const was = state.buildings.find((q) => q.uid === b.uid)!;
        if (was.x !== b.x || was.z !== b.z) expect(isWaterTile(world, b.x, b.z)).toBe(false);
        if (buildingStatus(was, state, defs, NOW).kind !== 'disconnected') expect(buildingStatus(b, after, defs, NOW).kind).not.toBe('disconnected');
      }
      const joined = joinedPlaces(after, defs, NOW);
      for (const id of joinedPlaces({ ...state, walls: after.walls }, defs, NOW)) expect(joined.has(id)).toBe(true);
      const main = new Set(mainGates(after, defs).flatMap(edgesOf));
      for (const w of after.walls) if (main.has(w.edge)) expect(joined.has(`gate:${w.uid}`)).toBe(true);
      // البوابات بعددها، وبوابة القصر أقرب إلى محوره الجديد أو في مكانها / The gates keep their number, and the palace's gate is nearer its new axis or where it was
      expect(mainGates(after, defs)).toHaveLength(mainGates(state, defs).length);
      const off = (s: GameState) => { const g = cityGate(marketGateEdges(s, defs), after.settlement)!; return g.horizontal ? Math.abs(g.x - after.settlement.x) : Math.abs(g.z - after.settlement.z); };
      expect(off(after)).toBeLessThanOrEqual(off(state));
      // الشارع الرئيسي متصل من البوابة إلى مدخل القصر / The main street runs unbroken from the gate to the palace's door
      const gate = cityGate(marketGateEdges(after, defs), after.settlement)!;
      if (sideOf(gate, after.settlement) === 'south') {
        const inner = [tileKey(gate.x, gate.z), tileKey(gate.x, gate.z + 1)];
        expect(inner.some((k) => mainStreet(after.roads.map((r) => r.edge), [k], palaceDoor(after)).length > 0)).toBe(true);
      }
      for (const r of defs.resources) expect(after.resources[r.id]).toBe(RICH - (plan.cost[r.id] ?? 0));
      // شبكة قطع الغابة لا تتحرك مع القصر / The forest parcel grid does not move with the palace
      const spot = { x: state.settlement.x + 20, z: state.settlement.z + 2 };
      expect(clearingParcel(defs, world, after, spot)).toEqual(clearingParcel(defs, world, state, spot));
      // الحفظ ثم الفتح يعيد الحالة نفسها / Saving then opening gives the same state
      expect(JSON.parse(JSON.stringify(after))).toEqual(after);
    }
    if (process.env.CENTRE_LOG) require('node:fs').writeFileSync(process.env.CENTRE_LOG, refused.join('\n'));
    expect(cases.length).toBeGreaterThan(5);
    expect(refused.filter((r) => !r.startsWith('#'))).toEqual([]);
  }, 60000);

  it('ما وراء البوابة يبقى موصولًا حين لا أرض أمام محور القصر / what lies past the gate stays joined when there is no land before the palace\'s axis', () => {
    let beyond = 0;
    for (const { made } of cases.filter((c) => /,0$/.test(c.name))) {
      const { world, state } = made!;
      const farms = new Set(state.outskirts);
      const out = state.buildings.filter((b) => farms.has(tileKey(b.x, b.z)) && joinedPlaces(state, defs, NOW).has(b.uid));
      const plan = planCentreMove(state, defs, world, NOW, uid);
      expect(plan.ok).toBe(true);
      for (const b of out) expect(joinedPlaces(plan.state, defs, NOW).has(b.uid)).toBe(true);
      beyond += out.length;
    }
    expect(beyond).toBeGreaterThan(0);
  }, 60000);

  it('المباني الإدارية تتبع القصر بثمن النقل، والبيوت لا تتحرك / offices follow the palace at the moving price; homes stay', () => {
    const office = defs.buildings.find((d) => d.zone === 'administrative' && !d.requiresDeposit)!;
    let done = 0;
    for (const { made } of cases) {
      const { world, state } = made!;
      const { x, z } = state.settlement;
      const taken = new Set(state.buildings.map((b) => tileKey(b.x, b.z)));
      const spot = [-2, 2].flatMap((dx) => [-1, 0, 1].map((dz) => ({ x: x + dx, z: z + dz }))).find((p) => !taken.has(tileKey(p.x, p.z)) && !isWaterTile(world, p.x, p.z) && Math.abs(p.x - state.centreSite!.x) > 2);
      if (!spot) continue;
      const plan = planCentreMove({ ...state, buildings: [...state.buildings, { uid: 'office', buildingId: office.id, ...spot, startedAt: 0, completesAt: 0, level: 1 }] }, defs, world, NOW, uid);
      if (!plan.ok || plan.stuck.length) continue;
      done++;
      expect(plan.moves.map((m) => m.uid)).toEqual(['office']);
      const at = plan.state.buildings.find((b) => b.uid === 'office')!;
      expect(Math.max(Math.abs(at.x - plan.state.settlement.x), Math.abs(at.z - plan.state.settlement.z))).toBe(2);
      expect(at.z).toBeGreaterThanOrEqual(plan.state.settlement.z - 1);
    }
    expect(done).toBeGreaterThan(0);
  }, 60000);

  it('تُرفض كاملة دون تغيير: بلا حجز، أو والموقع مشغول، أو بقناة، أو بنقص الموارد / refused whole, changing nothing: unreserved, occupied, crossed by a canal, or short of resources', () => {
    const { world, state } = cases[0].made!;
    const site = state.centreSite!;
    const refused = (s: GameState, why: string) => {
      const plan = planCentreMove(s, defs, world, NOW, uid);
      expect(plan.ok).toBe(false);
      expect(plan.state).toBe(s);
      expect(plan.reason).toContain(why);
    };
    const { centreSite: _none, ...free } = state;
    refused(free, 'احجز');
    refused({ ...state, buildings: [...state.buildings, { uid: 'h', buildingId: 'houses', ...site, startedAt: 0, completesAt: 0, level: 1 }] }, 'أخلِ');
    refused({ ...state, walls: [...state.walls, { uid: 'c', buildingId: 'irrigation_canal', edge: `h:${site.x},${site.z}`, startedAt: 0, completesAt: 0 }] }, 'قناة');
    refused({ ...state, resources: Object.fromEntries(defs.resources.map((r) => [r.id, 0])) }, 'الموارد');
  });
});
