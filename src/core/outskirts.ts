// مسؤولية الملف: أرض الاستخراج خارج السور كمنطق نقي — مزارع ببئر على جانب من طريق البوابة، ومحاجر ومناجم وحطب على الجانب الآخر؛ وداخل السور المغلق للبيوت والأسواق والمخازن
// File responsibility: the working land outside the wall as pure logic — farms with a well on one side of the gate road, quarries, mines and timber on the other; inside a closed wall is for homes, markets and stores

import { autoRoadPath, buildingAt, isRoad, isWaterTile, tileKey } from './economy';
import { layFreeRoad } from './free-road';
import { clearingParcel, isForestMode } from './frontier';
import { isRampart, isWallSpaced } from './wall-spacing';
import type { BuildingDef, Deposit, GameDefinitions, GameState, World } from './types';

/** أقل مربعات خصبة تستحق فتح الأرض: بئر ومزرعتان / The fewest fertile tiles worth opening: a well and two farms */
const MIN_FERTILE = 3;
const split = (key: string) => key.split(',').map(Number) as [number, number];
const NEXT = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/** هل يعمل المبنى على الأرض نفسها (مزرعة أو محجر أو منجم أو حطب)؟ / Does the building work the land itself (a farm, quarry, mine or timber camp)? */
export const isOutwork = (def: BuildingDef): boolean => def.model === 'field' || !!def.requiresDeposit;

/** آخر حساب لكل سور؛ يُعاد حين يتغير السور أو الأرض أو المركز / Each wall's last result, redone when the wall, land or centre changes */
const enclosures = new WeakMap<GameState['walls'], { territory: GameState['territory']; centre: string; defs: GameDefinitions; inside: ReadonlySet<string> }>();

/** مربعات داخل السور المغلق حول مبنى الحكم؛ فارغة إن كان في السور ثغرة / The tiles inside a closed wall around the government; empty when the wall has a gap */
export function enclosedTiles(state: GameState, defs: GameDefinitions): ReadonlySet<string> {
  const centre = tileKey(state.settlement.x, state.settlement.z);
  const known = enclosures.get(state.walls);
  if (known && known.territory === state.territory && known.centre === centre && known.defs === defs) return known.inside;
  const inside = findEnclosed(state, defs);
  enclosures.set(state.walls, { territory: state.territory, centre, defs, inside });
  return inside;
}

function findEnclosed(state: GameState, defs: GameDefinitions): Set<string> {
  const ramparts = new Set(state.walls.filter((w) => isRampart(defs.buildings.find((b) => b.id === w.buildingId))).map((w) => w.edge));
  if (!ramparts.size) return new Set();
  const land = state.territory.map(split);
  const [xs, zs] = [land.map(([x]) => x), land.map(([, z]) => z)];
  // ما بلغ خارج أرض الدولة بمربعين فقد خرج من السور / Reaching two tiles past the nation's land means the wall was left behind
  const [x0, x1, z0, z1] = [Math.min(...xs) - 2, Math.max(...xs) + 2, Math.min(...zs) - 2, Math.max(...zs) + 2];
  const start = tileKey(state.settlement.x, state.settlement.z);
  const inside = new Set([start]);
  const queue = [start];
  while (queue.length) {
    const [x, z] = split(queue.pop()!);
    if (x <= x0 || x >= x1 || z <= z0 || z >= z1) return new Set();
    for (const [dx, dz] of NEXT) {
      const edge = dx ? `v:${Math.max(x, x + dx)},${z}` : `h:${x},${Math.max(z, z + dz)}`;
      const key = tileKey(x + dx, z + dz);
      if (ramparts.has(edge) || inside.has(key)) continue;
      inside.add(key);
      queue.push(key);
    }
  }
  return inside;
}

/** المربعات الممنوعة على المزارع والمناجم: داخل السور، متى كانت للقرية أرض عمل خارجه / Tiles barred to farms and mines: inside the wall, once the village has working land outside it */
export const barredToOutworks = (state: GameState, defs: GameDefinitions): ReadonlySet<string> => (state.outskirts ? enclosedTiles(state, defs) : new Set());

/** يقسم المربعات على المكامن بالتساوي شرائح متجاورة / Splits the tiles evenly between the deposits as adjacent strips */
const strips = (tiles: string[], parts: number): string[][] =>
  Array.from({ length: parts }, (_, i) => tiles.slice(Math.floor((i * tiles.length) / parts), Math.floor(((i + 1) * tiles.length) / parts)));

/**
 * يفتح أرض العمل مرة واحدة على جانبي طريق البوابة: قطع كاملة من شبكة الغابة تنضم للدولة؛ جانب خصب ببئر يصلها طريق، وجانب لمكامن البداية.
 * المكمن الداخلي الخالي ينتقل إلى الخارج، وما عليه منشأة يبقى معها. لا يمس ما بناه اللاعب؛ وإن ضاق الجانبان بماء أو مبانٍ تعود الحالة كما هي
 * Opens the working land once, on both sides of the gate road: whole parcels of the forest grid join the nation; one side fertile with a well
 * reached by a road, the other for the starter deposits. An empty deposit inside moves out, one holding a facility stays with it. Nothing the
 * player built is touched; if water or buildings crowd the sides, the state is returned as is
 */
export function openOutskirts(state: GameState, defs: GameDefinitions, world: World, now: number, uid: () => string): GameState {
  const rule = defs.frontierResources.find((r) => r.nearWater);
  const type = rule && defs.deposits.find((d) => d.id === rule.depositTypeId);
  if (state.outskirts || !rule || !type || !isWallSpaced(defs) || !isForestMode(defs)) return state;

  const { x: sx, z: sz } = state.settlement;
  const r = state.settlement.radius ?? 0;
  const reach = defs.stages[0].territoryRadius;
  const size = Math.max(1, defs.world.annexBlockSize);
  const { tilesX, tilesZ } = world.settings;
  // أول صف خارج حدود القرية الأولى جهة البوابة / The first row past the first village's border on the gate side
  const front = sz - reach - 1;
  const taken = new Set([...world.deposits, ...(state.foundDeposits ?? [])].flatMap((d) => d.tiles).concat((state.clearings ?? []).flatMap((c) => c.tiles)));
  const inside = enclosedTiles(state, defs);
  const water = new Set(defs.terrain.filter((t) => t.isWater).map((t) => t.id));
  const free = (x: number, z: number) => {
    const key = tileKey(x, z);
    return x >= 0 && z >= 0 && x < tilesX && z < tilesZ && !water.has(world.tiles[z * tilesX + x].terrainId)
      && !taken.has(key) && !inside.has(key) && !isWaterTile(world, x, z) && !buildingAt(state, x, z);
  };
  const wet = (key: string) => world.ponds.includes(key) || world.springs.includes(key);
  const parcel = (x: number, z: number) => clearingParcel(defs, world, state, { x, z }).map((t) => tileKey(t.x, t.z));
  // ساحتان على كل جانب، القريبة ثم التي بعدها؛ يُحسب منهما ما يصله البر من البوابة، عمودًا عمودًا، مع ترك صف للسور وطريقه
  // Two plots on each side, the near one then the next; only tiles the gate reaches over dry land count, column by column, leaving a row to the wall and its road
  const plots = [1, -1].flatMap((side) => [0, 1].map((step) => {
    const near = (n: number) => (side > 0 ? sx + r + 1 + n * size : sx - r - size - n * size);
    const x0 = near(step);
    const land = [parcel(sx, front), ...Array.from({ length: step + 1 }, (_, n) => [parcel(near(n), front), parcel(near(n), front - size)]).flat()].flat();
    const dry = new Set(land.filter((k) => !wet(k)));
    const reached = new Set([tileKey(sx, front), tileKey(sx - 1, front)].filter((k) => dry.has(k)));
    for (const key of reached) for (const [dx, dz] of NEXT) {
      const next = tileKey(split(key)[0] + dx, split(key)[1] + dz);
      if (dry.has(next)) reached.add(next);
    }
    const tiles: string[] = [];
    for (let x = x0; x < x0 + size; x++) for (let z = front - 2; z > front - 2 * size; z--) if (free(x, z) && reached.has(tileKey(x, z))) tiles.push(tileKey(x, z));
    return { x0, land, tiles, score: tiles.length - step * size };
  })).sort((p, q) => q.score - p.score);
  const [farmSide, mineSide] = plots;
  const starters = world.deposits.filter((d) => Math.max(Math.abs(d.x - sx), Math.abs(d.z - sz)) <= reach);
  if (farmSide.tiles.length < MIN_FERTILE || mineSide.tiles.length < starters.length) return state;

  const owned = new Set(state.territory);
  const outskirts = [...new Set([...farmSide.land, ...mineSide.land])].filter((k) => !owned.has(k));

  // البئر أقرب مربع إلى وسط الحقول / The well takes the tile nearest the middle of the fields
  const [cx, cz] = [farmSide.x0 + (size - 1) / 2, front - size];
  const off = (k: string) => Math.hypot(split(k)[0] - cx, split(k)[1] - cz);
  const wellKey = [...farmSide.tiles].sort((a, b) => off(a) - off(b))[0];
  const [wx, wz] = split(wellKey);
  const richness = Math.round(((rule.minRichness + rule.maxRichness) / 2) * 100) / 100;
  const fertile: Deposit = { id: `outskirts-${type.id}`, typeId: type.id, resourceId: type.resourceId, x: wx, z: wz, tiles: farmSide.tiles.filter((k) => k !== wellKey), richness };
  const mines = strips(mineSide.tiles, starters.length).map((tiles, i): Deposit => {
    const [x, z] = split(tiles[Math.floor(tiles.length / 2)]);
    return { ...starters[i], id: `outskirts-${starters[i].id}`, x, z, tiles, richness: 1 };
  });
  // البيت فوق المكمن لا يستغله؛ منشأته وحدها تبقيه مكانه / A home on a deposit does not work it; only its own facility keeps it there
  const works = (id: string, resourceId: string) => defs.buildings.find((b) => b.id === id)?.requiresDeposit === resourceId;
  const empty = starters.filter((d) => !state.buildings.some((b) => works(b.buildingId, d.resourceId) && d.tiles.includes(tileKey(b.x, b.z))));

  let next: GameState = {
    ...state,
    outskirts,
    movedDeposits: empty.map((d) => d.id),
    territory: [...state.territory, ...outskirts],
    foundDeposits: [...(state.foundDeposits ?? []), fertile, ...mines],
  };
  const well = defs.buildings.find((b) => b.model === 'well');
  if (well) next = { ...next, buildings: [...next.buildings, { uid: uid(), buildingId: well.id, x: wx, z: wz, startedAt: now, completesAt: now, level: 1 }] };
  const road = defs.buildings.find((b) => isRoad(b) && b.stage === defs.stages[0].id);
  if (road) next = layFreeRoad(next, defs, world, road, autoRoadPath(defs, world, next, road, { x: wx, z: wz }, now) ?? [], now, uid);
  return next;
}
