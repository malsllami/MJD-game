// اختبارات حماية الطرق المتصلة: لا ينقطع مبنى مهما هُدم أو نُقل / Joined road guard tests: no building is cut off whatever is demolished or moved
import { describe, expect, it } from 'vitest';
import { seedDefinitions } from '../test/gas-harness';
import { buildingStatus, createInitialState, demolishRoads, edgeBetween, edgeTiles, isRoad, isSettlementTile, isWaterTile, tileKey } from './economy';
import { moveLine } from './line-move';
import { guardRoads, joinedPlaces, layDetours } from './road-guard';
import type { World } from './types';
import { suggestStartSites } from './start-sites';
import type { GameState } from './types';
import { generateWorld } from './world-gen';

const defs = seedDefinitions();
const T0 = 1_000_000;
const villages = [defs.world.seed, 11, 222].flatMap((seed) => {
  const settings = { ...defs.world, seed };
  const world = generateWorld(settings, defs.terrain, defs.deposits);
  return suggestStartSites(world, { ...defs, world: settings }).slice(0, 2).map((site) => {
    const s = createInitialState({ ...defs, world: settings }, world, site, T0);
    return { world, state: { ...s, resources: Object.fromEntries(defs.resources.map((r) => [r.id, 9000])) } as GameState };
  });
});
const intact = (before: GameState, after: GameState) => {
  const now = joinedPlaces(after, defs, T0);
  return [...joinedPlaces(before, defs, T0)].every((uid) => now.has(uid)) && after.buildings.every((b) => buildingStatus(b, after, defs, T0).kind !== 'disconnected');
};

/** أرض خالية: مجمع في الوسط، وشارع منه نحو الشرق عليه مبنيان / Open land: a compound in the middle, and a street from it eastward with two buildings on it */
const { world, state: full } = villages[0];
const { x: sx, z: sz, radius: r = 0 } = full.settlement;
const roadId = defs.buildings.find((b) => isRoad(b))!.id;
const piece = (edge: string) => ({ uid: edge, buildingId: roadId, edge, startedAt: 0, completesAt: 0 });
const line = (x0: number, x1: number, z: number) => Array.from({ length: x1 - x0 }, (_, i) => edgeBetween({ x: x0 + i, z }, { x: x0 + i + 1, z }));
const land = Array.from({ length: 25 * 25 }, (_, i) => tileKey(sx - 12 + (i % 25), sz - 12 + Math.floor(i / 25)));
const plain: World = { ...world, ponds: [], springs: [], deposits: [], tiles: world.tiles.map((t) => ({ ...t, terrainId: 'plain' })) };
const edgeX = sx + r + 1;
const home = (uid: string, x: number, z: number) => ({ uid, buildingId: 'houses', x, z, startedAt: 0, completesAt: 0, level: 1 });
const bare: GameState = { ...full, territory: land, walls: [], outskirts: undefined, buildings: [home('a', edgeX + 4, sz), home('b', edgeX + 5, sz)], roads: line(edgeX, edgeX + 6, sz).map(piece) };
const cut = (s: GameState, edges: string[]): GameState => ({ ...s, roads: s.roads.filter((q) => !edges.includes(q.edge)) });
const detour = (s: GameState, gone: string[]) => layDetours(s, cut(s, gone), defs, plain, T0, new Set(gone));

describe('اختيار البديل / choosing the alternative', () => {
  it('أقل قطع جديدة: يعيد استعمال ما بقي من الطريق بدل طريق جديد كامل / fewest new pieces: what is left of the road is reused rather than laid anew', () => {
    const found = detour(bare, [line(edgeX + 1, edgeX + 2, sz)[0]])!;
    // التفاف حول قطعة واحدة: ثلاث قطع / Going around one piece takes three
    expect(found.edges).toHaveLength(3);
    expect(found.cost).toEqual(Object.fromEntries(Object.entries(defs.buildings.find((b) => b.id === roadId)!.cost).map(([id, n]) => [id, n * 3])));
  });

  it('المتأثرون كلهم معًا يتشاركون طريقًا واحدًا، والبوابة منهم / all those affected share one road, the gate among them', () => {
    const gate = defs.buildings.find((b) => b.model === 'gate')!.id;
    const gx = edgeX + 6;
    const gated: GameState = { ...bare, walls: [{ ...piece(`v:${gx},${sz}`), uid: 'g', buildingId: gate }] };
    expect(joinedPlaces(gated, defs, T0)).toEqual(new Set(['a', 'b', 'gate:g']));
    const gone = line(edgeX, edgeX + 6, sz);
    const found = detour(gated, gone)!;
    expect(joinedPlaces(found.state, defs, T0)).toEqual(new Set(['a', 'b', 'gate:g']));
    // طريق واحد مواز بطول الستة يمر بالمبنيين والبوابة / One parallel road of six passes both buildings and the gate
    expect(found.edges.length).toBeLessThanOrEqual(6);
  });

  it('لا يمر فوق قناة ولا بوابة ولا سور ولا ماء ولا مجمع الحكم / it never runs over a canal, gate, wall, water or the compound', () => {
    for (const { world: w, state } of villages) for (const { edge } of state.roads.slice(0, 25)) {
      const found = layDetours(state, cut(state, [edge]), defs, w, T0, new Set([edge]));
      if (!found) continue;
      const walls = new Set(state.walls.map((q) => q.edge));
      expect(found.edges.some((e) => walls.has(e) || e === edge)).toBe(false);
      expect(found.edges.some((e) => edgeTiles(e).every(([x, z]) => isSettlementTile(state, x, z) || isWaterTile(w, x, z)))).toBe(false);
      expect(found.state.walls).toBe(state.walls);
      expect(joinedPlaces(found.state, defs, T0).size).toBeGreaterThanOrEqual(joinedPlaces(state, defs, T0).size);
    }
  });

  it('يُحسب أثناء السحب بلا تأخير حتى مع انقطاع القرية كلها / it is quick enough to follow a drag even with the whole village cut off', () => {
    const { world: w, state } = villages[1];
    const gone = state.roads.filter((q) => q.edge.startsWith(`v:${state.settlement.x},`)).map((q) => q.edge);
    const begun = performance.now();
    layDetours(state, cut(state, gone), defs, w, T0, new Set(gone));
    expect(performance.now() - begun).toBeLessThan(2000);
  });

  it('متأثر واحد بلا مسار يمنع الكل / a single place with no way refuses the whole', () => {
    // أرض b جزيرة لا تتصل إلا بالقطعة المقطوعة / b's land is an island joined only by the cut piece
    const island = new Set([tileKey(edgeX + 5, sz), tileKey(edgeX + 5, sz - 1)]);
    const s: GameState = { ...bare, territory: land.filter((k) => island.has(k) || Number(k.split(',')[0]) <= edgeX + 2) };
    expect(detour(s, line(edgeX + 1, edgeX + 5, sz))).toBeNull();
  });
});

describe('الطرق المتصلة لا تنقطع / joined roads are never cut', () => {
  it('هدم كل الطرق دفعة واحدة يبقي ما يصل المباني والبوابة / demolishing every road at once keeps what joins the buildings and the gate', () => {
    for (const { state } of villages) {
      const { free, needed } = guardRoads(state, defs, state.roads.map((r) => r.edge), T0);
      expect(needed.length).toBeGreaterThan(0);
      const after = demolishRoads(state, defs, free).state;
      expect(after.roads).toHaveLength(needed.length);
      expect(intact(state, after)).toBe(true);
      expect(guardRoads(after, defs, needed, T0).free).toEqual([]);
    }
  });

  it('الأسوار والقنوات تُهدم كما كانت / walls and canals are demolished as before', () => {
    const { state } = villages[0];
    const edges = state.walls.map((w) => w.edge);
    expect(guardRoads(state, defs, edges, T0)).toEqual({ free: edges, needed: [] });
  });

  it('نقل أي قطعة طريق في أي اتجاه: إما يبقى كل مبنى موصولًا فورًا، أو يُمنع بسببه / moving any road piece any way: either every building stays joined at once, or it is refused with why', () => {
    let detours = 0;
    for (const { world, state } of villages.slice(0, 3)) for (const { edge } of state.roads) for (const by of [{ x: 1, z: 0 }, { x: 0, z: 1 }, { x: -1, z: 0 }]) {
      const plan = moveLine(state, defs, world, [edge], by, T0, () => 'n');
      if (!plan.ok) {
        expect(plan.reason).not.toBe('');
        continue;
      }
      expect(intact(state, plan.state)).toBe(true);
      expect(plan.state.roads.some((r) => r.edge === edge)).toBe(false);
      const stone = defs.buildings.find((b) => isRoad(b))!.cost.stone;
      expect(state.resources.stone - plan.state.resources.stone).toBe(plan.detour.length * stone);
      if (plan.detour.length) detours++;
    }
    expect(detours).toBeGreaterThan(0);
    // يجرب كل القطع في ثلاث قرى، فمهلته أوسع لخادم النشر / It tries every piece in three villages, so slower servers get more time
  }, 20_000);
});
