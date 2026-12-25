// مسؤولية الملف: تأسيس القرية عند بداية اللعبة — طريق رئيسي من ساحة مبنى الحكم إلى حدود القرية، والمباني الابتدائية موزعة
// على أرضها المناسبة (المنشآت على مكامنها، والمساكن قرب مبنى الحكم وقرب عملها)، وطرق تصلها، كلها قائمة ومجانية
// File responsibility: founding the village at the start — a main road from the government forecourt to the village edge, the
// starting buildings spread over suitable land (facilities on their deposits, homes near the government and their work), and roads
// to reach them, all standing and free

import {
  autoRoadPath, buildingAt, depositAt, edgeBetween, edgeCorners, isRoad, isSettlementTile, isWaterTile, tileKey,
} from './economy';
import { layFreeRoad } from './free-road';
import { housingAt, levelRow } from './levels';
import { isOutwork, openOutskirts } from './outskirts';
import { zoneTest } from './placement-guide';
import { waterTheHomes } from './village-water';
import { borderEdges, isWallSpaced, wallReach } from './wall-spacing';
import type { BuildingDef, GameDefinitions, GameState, PlacedBuilding, World } from './types';

/** بعد المربعين بالخطوات (الأقطار خطوة) / Tile distance in steps (diagonals count as one) */
const steps = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z));

/** المسافة التي تُعد بعدها المباني متفرقة / The spacing beyond which buildings count as spread out */
const SPREAD = 3;
/** أكثر بيوت متلاصقة حول بيت واحد، فيبقى الحي متفرقًا بأزقة / The most homes touching one home, so a quarter keeps its alleys */
const MAX_NEIGHBOURS = 2;

/**
 * يؤسس القرية على حالة بداية بلا مبانٍ؛ بلا مبانٍ ابتدائية في البيانات (خادم أقدم) تعود الحالة كما هي
 * Founds the village on an empty start state; with no starting buildings in the data (older server) the state is returned as is
 */
export function foundVillage(state: GameState, defs: GameDefinitions, world: World, now: number): GameState {
  const starters = defs.startBuildings.map((id) => defs.buildings.find((b) => b.id === id)).filter((b): b is BuildingDef => !!b);
  if (!starters.length) return state;
  const road = defs.buildings.find((b) => isRoad(b) && b.stage === defs.stages[0].id);
  let current = state;
  let n = 0;
  const uid = () => `start-${n++}`;
  if (road) {
    current = layFreeRoad(current, defs, world, road, mainRoad(current), now, uid);
    // طريق دائري على حدود القرية يفصل مبانيها عن السور؛ ما لا تسمح به الأرض يُترك / A ring road on the village border keeps its buildings off the wall; edges the land refuses are skipped
    if (isWallSpaced(defs)) for (const edge of borderEdges(new Set(current.territory))) current = layFreeRoad(current, defs, world, road, [edge], now, uid);
  }

  // بئر القرية يُنسخ إلى الحالة مصدرًا دائمًا للري / The village well is copied into the state as a lasting irrigation source
  current = { ...current, springs: world.springs.filter((k) => current.territory.includes(k)) };
  const place = (def: BuildingDef) => {
    const tile = bestTile(current, defs, world, def, now);
    if (!tile) return;
    const placed: PlacedBuilding = { uid: uid(), buildingId: def.id, x: tile.x, z: tile.z, startedAt: now, completesAt: now, level: 1 };
    if (def.housing) placed.residents = housingAt(def, levelRow(defs, 1).populationFactor);
    current = { ...current, buildings: [...current.buildings, placed] };
    // كل مبنى ابتدائي يصله طريق، ولو لم يحتجه للعمل، حتى تصل إليه الحركة والنقل / Every starting building gets a road, even when it runs without one, so movement and hauling reach it
    if (road) current = layFreeRoad(current, defs, world, road, autoRoadPath(defs, world, current, road, tile, now) ?? [], now, uid);
  };
  const inner = starters.filter((b) => !isOutwork(b));
  for (const def of [...inner.filter((b) => !b.housing), ...inner.filter((b) => b.housing)]) place(def);
  current = buildWall(current, defs, now, uid);
  // المزارع والمحاجر والمناجم خارج السور على أرضها / Farms, quarries and mines outside the wall on their land
  current = openOutskirts(current, defs, world, now, uid);
  starters.filter(isOutwork).forEach(place);
  current = waterTheHomes(current, defs, now, uid);
  const population = current.buildings.reduce((sum, b) => sum + (b.residents ?? 0), 0);
  return { ...current, population, wallSpaced: true };
}

/**
 * سور القرية الأولى على بُعد مربع من حدودها كقطع سور عادية يهدمها اللاعب أو يعيد رسمها، وبوابة قبالة الطريق الرئيسي؛
 * التوسع بعد ذلك لا يبني سورًا تلقائيًا
 * The first village's wall, a tile outside its border, as ordinary wall pieces the player can bulldoze or redraw, and a gate facing the
 * main road; later growth builds no wall automatically
 */
function buildWall(state: GameState, defs: GameDefinitions, now: number, uid: () => string): GameState {
  const wall = defs.buildings.find((b) => b.model === 'wall');
  const gate = defs.buildings.find((b) => b.model === 'gate');
  if (!wall) return state;
  const enclosed = isWallSpaced(defs) ? wallReach(state.territory) : new Set(state.territory);
  const roads = new Set(state.roads.map((r) => r.edge));
  // البوابة على ضلعي الحدود عند نهاية الطريق الرئيسي (أقصى الجنوب على خطه) / The gate on the two border edges at the main road's end (its southmost corner)
  const south = Math.min(...[...enclosed].map((k) => Number(k.split(',')[1])));
  const end = tileKey(state.settlement.x, south);
  const atGate = (edge: string) => !!gate && edgeCorners(edge).some(([x, z]) => tileKey(x, z) === end);
  const walls = borderEdges(enclosed).filter((e) => !roads.has(e)).map((edge) => ({
    uid: uid(), buildingId: atGate(edge) ? gate!.id : wall.id, edge, startedAt: now, completesAt: now,
  }));
  return { ...state, walls: [...state.walls, ...walls] };
}

/**
 * الطريق الرئيسي: من منتصف واجهة المجمع (نحو ‎-z‎ حيث تتجه ساحته) مستقيمًا إلى حدود القرية، وعنده تقوم البوابة
 * The main road: from the middle of the compound's front (toward -z, where its forecourt faces) straight to the village edge, where the gate stands
 */
function mainRoad(state: GameState): string[] {
  const owned = new Set(state.territory);
  const { x, z } = state.settlement;
  const r = state.settlement.radius ?? 0;
  const edges: string[] = [];
  for (let cz = z - r; owned.has(tileKey(x, cz - 1)) && owned.has(tileKey(x - 1, cz - 1)); cz--) edges.push(edgeBetween({ x, z: cz }, { x, z: cz - 1 }));
  return edges;
}

/**
 * ملاءمة المربع لحي سكني: قريب من الطريق الرئيسي أمام المجمع، بجوار بيت أو بيتين لا أكثر، مع تفاوت ثابت يكسر الصفوف
 * How well a tile suits a residential quarter: near the main road before the compound, beside a home or two but no more, with a stable variation that breaks up rows
 */
function quarterScore(state: GameState, defs: GameDefinitions, def: BuildingDef, tile: { x: number; z: number }): number {
  const { x: sx, z: sz } = state.settlement;
  // صفوف المربعات بين المربع والطريق الرئيسي الذي يمر على خط sx / Tiles between this one and the main road, which runs along line sx
  const aside = tile.x >= sx ? tile.x - sx : sx - 1 - tile.x;
  const behind = Math.max(0, tile.z - (sz - (state.settlement.radius ?? 0) - 1));
  const near = state.buildings.filter((b) => steps(b, tile) <= 1).length;
  const crowd = !def.housing ? -near * 4 : near > MAX_NEIGHBOURS ? -30 : near ? 5 : 0;
  const variation = (Math.imul(tile.x * 73856093 ^ tile.z * 19349663 ^ defs.world.seed, 2654435761) >>> 0) / 2 ** 32;
  return crowd + variation * 7 - aside * 2.5 - behind * 4;
}

/**
 * أفضل مربع للمبنى: أرضه أو مكمنه، خارج حلقة التوسعة حول المجمع، ضمن منطقته المقترحة؛ المنشآت متباعدة
 * والأقرب إلى مبنى الحكم أولى، والبيوت أحياء على جانبي الطريق الرئيسي مع ميل كل بيت نحو عمل مهنته
 * The best tile: its land or deposit, outside the growth ring around the compound, in its suggested zone; facilities are spaced out, nearer to
 * the government first, and homes form quarters beside the main road, each leaning toward its trade's work building
 */
function bestTile(state: GameState, defs: GameDefinitions, world: World, def: BuildingDef, now: number): { x: number; z: number } | null {
  const inZone = zoneTest(defs, state, def, now);
  const ring = (state.settlement.radius ?? 0) + 1;
  const work = def.housing && def.profession
    ? state.buildings.filter((b) => defs.buildings.find((d) => d.id === b.buildingId && d.profession === def.profession && !d.housing))
    : [];
  let best: { x: number; z: number } | null = null;
  let bestScore = -Infinity;
  for (const key of state.territory) {
    const [x, z] = key.split(',').map(Number);
    const tile = world.tiles[z * world.settings.tilesX + x];
    if (isSettlementTile(state, x, z) || buildingAt(state, x, z) || isWaterTile(world, x, z) || steps({ x, z }, state.settlement) <= ring) continue;
    if (def.requiresDeposit ? !depositAt(world, state, x, z, def.requiresDeposit) : !def.allowedTerrain.includes(tile.terrainId)) continue;
    const nearest = Math.min(SPREAD, ...state.buildings.map((b) => steps(b, { x, z })));
    let score = inZone && inZone(x, z) ? 100 : 0;
    // البيوت والمرافق بلا مهنة أحياء على جانبي الطريق الرئيسي، والمنشآت متفرقة حول القرية / Homes and unstaffed amenities form quarters beside the main road; facilities spread around the village
    if (def.requiresDeposit || (def.profession && !def.housing)) score += nearest * 10 - steps({ x, z }, state.settlement) * 0.5;
    else score += quarterScore(state, defs, def, { x, z });
    if (work.length) score -= Math.min(...work.map((b) => steps(b, { x, z }))) * 1.5;
    if (score > bestScore) {
      bestScore = score;
      best = { x, z };
    }
  }
  return best;
}
