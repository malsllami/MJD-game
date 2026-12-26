// مسؤولية الملف: توجيه البناء — منطقة كل مبنى، ومواقعه المسموحة والممنوعة على أرض الدولة، وسبب المنع
// File responsibility: placement guidance — each building's zone, its allowed and barred sites on the nation's land, and why a site is barred

import { buildingAt, checkMove, connectedRoads, type Check, depositAt, hasRoadAccess, isFertile, isSettlementTile, isWaterTile, tileKey } from './economy';
import { barredToOutworks, enclosedTiles, isOutwork } from './outskirts';
import { storeAnchors, storeTest } from './store-sites';
import { isWallSpaced, touchesWall } from './wall-spacing';
import type { BuildingDef, GameDefinitions, GameState, World } from './types';

/** بعد المربع عن مبنى الحكم بعدد المربعات (الأقطار تُحسب خطوة) / Tile distance from the government building (diagonals count as one) */
function distanceToGovernment(state: GameState, x: number, z: number): number {
  return Math.max(Math.abs(x - state.settlement.x), Math.abs(z - state.settlement.z));
}

/** بعد السوق المقترح عن مركز مجمع الحكم: مربعان حول المجمع / The market's suggested distance from the compound's centre: two tiles around it */
const marketReach = (state: GameState): number => (state.settlement.radius ?? 0) + 2;

/** عدد المربعات بصيغته العربية / A tile count in its Arabic form */
function tiles(n: number, format: (n: number) => string): string {
  if (n === 1) return 'مربع واحد';
  if (n === 2) return 'مربعين';
  return n <= 10 ? `${format(n)} مربعات` : `${format(n)} مربعًا`;
}

/** دالة تحكم على مربع: هل يصله طريق على بعد d مربعات أو أقل؟ وnull إن كانت المسافة صفرًا / A per-tile test: is a road within d tiles? null when the distance is zero */
function nearRoad(state: GameState, d: number, now: number): ((x: number, z: number) => boolean) | null {
  if (d <= 0) return null;
  const roads = connectedRoads(state, now, true);
  return (x, z) => {
    for (let dz = -d; dz <= d; dz++) for (let dx = -d; dx <= d; dx++) if (hasRoadAccess(state, x + dx, z + dz, roads)) return true;
    return false;
  };
}

/**
 * يبني دالة تحكم على مربع: هل هو ضمن المنطقة المقترحة للمبنى؟ وnull إن كان المبنى بلا اقتراح.
 * تُبنى مرة لكل وضع بناء حتى لا تُحسب شبكة الطرق لكل مربع
 * Builds a per-tile test: is the tile inside the building's suggested zone? null when the building has no suggestion.
 * Built once per placement so the road network is not recomputed for every tile
 */
export function zoneTest(defs: GameDefinitions, state: GameState, building: BuildingDef, now: number): ((x: number, z: number) => boolean) | null {
  const { adminZoneRadius, residentialZoneRadius, industrialRoadDistance } = defs.world;
  // السوق المركزي جوار ساحة مجمع الحكم / The central market sits beside the compound's square
  if (building.id === defs.world.marketBuilding) return (x, z) => distanceToGovernment(state, x, z) <= marketReach(state);
  const barred = isOutwork(building) ? barredToOutworks(state, defs) : new Set<string>();
  switch (building.zone) {
    case 'residential':
      return residentialZoneRadius > 0 ? (x, z) => distanceToGovernment(state, x, z) <= residentialZoneRadius : null;
    case 'administrative':
      return adminZoneRadius > 0 ? (x, z) => distanceToGovernment(state, x, z) <= adminZoneRadius : null;
    case 'agricultural':
      // مع الأرض الخصبة يُقترح الخصب، وإلا الأطراف خارج السكن / With fertile land the fertile tiles are suggested, else the outskirts past the homes
      if (defs.world.plainFarmPercent < 100) return (x, z) => isFertile(state, x, z) && !barred.has(tileKey(x, z));
      return residentialZoneRadius > 0 ? (x, z) => distanceToGovernment(state, x, z) > residentialZoneRadius : null;
    case 'outer': {
      const inside = enclosedTiles(state, defs);
      return (x, z) => !inside.has(tileKey(x, z));
    }
    case 'industrial':
      return nearRoad(state, industrialRoadDistance, now);
    case 'storage': {
      // قرب مهنته وعلى طريق؛ وبلا أهل مهنة بعد يكفيه الطريق / Near its trade and on a road; with nobody of the trade yet, the road is enough
      const byTrade = storeTest(state, defs, building);
      const byRoad = nearRoad(state, industrialRoadDistance, now);
      return byTrade && byRoad ? (x, z) => byTrade(x, z) && byRoad(x, z) : byTrade ?? byRoad;
    }
    default:
      return null;
  }
}

/**
 * تنبيه يشرح لماذا لا يُنصح بهذا الموقع، أو null إن كان مناسبًا أو المبنى بلا اقتراح؛ البناء يبقى مسموحًا
 * A note explaining why this spot is not advised, or null when it fits or the building has no suggestion; building stays allowed.
 * format يعرض الأرقام بنظام الواجهة / format shows numbers in the UI numbering system
 */
export function placementAdvice(
  defs: GameDefinitions, state: GameState, building: BuildingDef, tile: { x: number; z: number }, now: number, format: (n: number) => string = String,
): string | null {
  const test = zoneTest(defs, state, building, now);
  if (!test || test(tile.x, tile.z)) return null;
  const { adminZoneRadius, residentialZoneRadius, industrialRoadDistance, governmentName } = defs.world;
  const government = governmentName || 'مبنى الحكم';
  if (building.id === defs.world.marketBuilding) return `يُنصح ببناء ${building.name} جوار ساحة ${government} (على بعد ${tiles(marketReach(state), format)} أو أقل) ليصله الناس والقوافل`;
  switch (building.zone) {
    case 'residential':
      return `يُنصح ببناء المساكن قرب ${government} (على بعد ${tiles(residentialZoneRadius, format)} أو أقل) لتبقى القرية متماسكة`;
    case 'administrative':
      return `يُنصح ببناء المباني الإدارية حول ${government} (على بعد ${tiles(adminZoneRadius, format)} أو أقل)`;
    case 'agricultural':
      if (defs.world.plainFarmPercent < 100) return `الأرض هنا غير خصبة فالإنتاج ${format(defs.world.plainFarmPercent)}٪ فقط؛ ابنِ على أرض خصبة قرب الماء`;
      return `يُنصح ببناء المزارع والحظائر على أطراف القرية بعد ${tiles(residentialZoneRadius, format)} من ${government} لتبقى قربه للمساكن`;
    case 'outer':
      return `${building.name} خارج السور، قرب المزارع والمراعي التي يحميها`;
    case 'storage': {
      const names = new Map(defs.buildings.map((b) => [b.id, b.name]));
      const near = [...new Set(storeAnchors(state, defs, building).map((b) => names.get(b.buildingId)))];
      if (near.length && defs.world.storeReach > 0) return `يُنصح ببناء ${building.name} على طريق داخل السور، على بعد ${tiles(defs.world.storeReach, format)} أو أقل من: ${near.join('، ')}`;
      return `يُنصح ببناء ${building.name} على طريق أو على بعد ${tiles(industrialRoadDistance, format)} منه لتصل إليه البضائع`;
    }
    case 'industrial':
      return `يُنصح ببناء ${building.name} على طريق أو على بعد ${tiles(industrialRoadDistance, format)} منه لتصل إليه البضائع`;
    default:
      return null;
  }
}

/** مواقع المبنى على أرض الدولة / A building's sites on the nation's land */
export interface BuildSites {
  open: string[];
  barred: string[];
}

/**
 * المربعات التي يُبنى عليها هذا المبنى وما هو ممنوع عليه: أرض تناسبه، خالية، بعيدة عن السور، وفي منطقته.
 * إن امتلأت المنطقة فُتح ما يصلح خارجها حتى لا يعلق اللاعب، إلا المزارع فلا تقوم إلا على أرضها. movingUid مبنى يُنقل من مكانه
 * The tiles this building may stand on and those barred to it: land that suits it, empty, off the wall and in its zone. Once the zone is full
 * whatever fits outside it opens up so the player is never stuck, except farms, which stand only on their own land. movingUid is a building being moved
 */
export function buildSites(defs: GameDefinitions, world: World, state: GameState, def: BuildingDef, now: number, movingUid?: string): BuildSites {
  const fits = (key: string): boolean => {
    const [x, z] = key.split(',').map(Number);
    const tile = world.tiles[z * world.settings.tilesX + x];
    if (movingUid && !checkMove(defs, world, state, movingUid, tile, now).ok) return false;
    if (isSettlementTile(state, x, z) || buildingAt(state, x, z) || isWaterTile(world, x, z) || !def.allowedTerrain.includes(tile.terrainId)) return false;
    if (isWallSpaced(defs) && touchesWall(state, defs, x, z)) return false;
    return !def.requiresDeposit || !!depositAt(world, state, x, z, def.requiresDeposit);
  };
  const fitting = state.territory.filter(fits);
  const inZone = def.requiresDeposit ? null : zoneTest(defs, state, def, now);
  const zoned = inZone ? fitting.filter((k) => inZone(...(k.split(',').map(Number) as [number, number]))) : fitting;
  const open = new Set(zoned.length || def.model === 'field' || def.zone === 'outer' ? zoned : fitting);
  return { open: [...open], barred: state.territory.filter((k) => !open.has(k)) };
}

/** هل المربع من مواقع المبنى؟ وإلا فالسبب / Is the tile one of the building's sites? Otherwise the reason */
export function checkSite(
  defs: GameDefinitions, world: World, state: GameState, def: BuildingDef, tile: { x: number; z: number }, now: number, format: (n: number) => string = String, movingUid?: string,
): Check {
  if (buildSites(defs, world, state, def, now, movingUid).open.includes(tileKey(tile.x, tile.z))) return { ok: true };
  return { ok: false, reason: placementAdvice(defs, state, def, tile, now, format) ?? `${def.name} لا يُبنى هنا؛ اختر مربعًا أخضر` };
}
