// مسؤولية الملف: القرية البعيدة من الداخل — تعريفاتها (أرضها ومبانيها ونصيب المملكة) وتأسيسها، فتعمل فيها كل أنظمة المدينة نفسها
// File responsibility: a far village from the inside — its definitions (land, buildings and the kingdom's share) and founding, so every city system works in it as is

import { createInitialState, rateBreakdown } from './economy';
import { governmentLevelOf } from './levels';
import { suggestStartSites } from './start-sites';
import type { GameDefinitions, GameState, Village, VillageMeasure, World } from './types';
import { generateWorld } from './world-gen';

/** ما يبقى للقرية من إنتاجها بعد نصيب المملكة / What the village keeps of its output after the kingdom's share */
const keptShare = (defs: GameDefinitions): number => Math.max(0, 1 - defs.world.tributePercent / 100);

/** تعريفات اللعبة كما تراها القرية: أرض من بذرتها، ومباني تأسيسها، وإنتاج بعد نصيب المملكة إن انضمت / The game's definitions as the village sees them */
export function villageDefs(defs: GameDefinitions, village: Village, joined: boolean): GameDefinitions {
  const kept = joined ? keptShare(defs) : 1;
  return {
    ...defs,
    world: { ...defs.world, seed: village.seed, capitalName: village.name, governmentName: defs.world.villageHallName || defs.world.governmentName },
    // مخزون البداية ما تحمله الأرض المفتوحة لا مخزون العاصمة / The starting stock is what open ground holds, not the capital's
    resources: defs.resources.map((r) => ({ ...r, startAmount: Math.min(r.startAmount, r.baseCapacity ?? r.startAmount) })),
    buildings: kept === 1 ? defs.buildings : defs.buildings.map((b) => ({ ...b, production: Object.fromEntries(Object.entries(b.production).map(([id, n]) => [id, n * kept])) })),
    governmentLevels: defs.governmentLevels.slice(0, Math.max(village.level, defs.world.villageMaxLevel)),
    startBuildings: village.buildings,
    // لا خريطة عالم داخل القرية / No world map inside a village
    villages: [],
  };
}

/**
 * أرض القرية: العالم المولَّد، ومكامنه الابتدائية التي لا تعمل عليها القرية تصير معادن تخصصها
 * The village's land: the generated world, whose starter deposits the village does not work become its own specialty's ores
 */
export function villageWorld(defs: GameDefinitions, village: Village): World {
  const world = generateWorld(defs.world, defs.terrain, defs.deposits);
  const site = suggestStartSites(world, defs)[0];
  const wanted = new Set(village.buildings.flatMap((id) => defs.buildings.find((b) => b.id === id)?.requiresDeposit ?? []));
  const reach = defs.stages[0].territoryRadius;
  const starters = world.deposits.filter((d) => Math.max(Math.abs(d.x - site.x), Math.abs(d.z - site.z)) <= reach);
  const missing = [...wanted].filter((r) => !starters.some((d) => d.resourceId === r));
  const swaps = new Map(starters.filter((d) => !wanted.has(d.resourceId)).map((d, i) => [d.id, defs.deposits.find((t) => t.resourceId === missing[i])]));
  const deposits = world.deposits.map((d) => {
    const type = swaps.get(d.id);
    return type ? { ...d, id: `village-${type.id}`, typeId: type.id, resourceId: type.resourceId } : d;
  });
  return { ...world, deposits };
}

/** تأسيس القرية بمستوى تطورها؛ defs من villageDefs / Founds the village at its development level; defs come from villageDefs */
export function foundVillageCity(defs: GameDefinitions, world: World, village: Village, now: number): GameState {
  const state = createInitialState(defs, world, suggestStartSites(world, defs)[0], now);
  const row = defs.governmentLevels[Math.min(village.level, defs.governmentLevels.length) - 1];
  return { ...state, governmentLevel: row.level, stage: row.stage };
}

/** قياس القرية لخريطة العالم؛ الإنتاج قبل نصيب المملكة / Measures the village for the world map; output before the kingdom's share */
export function measureVillage(state: GameState, defs: GameDefinitions, joined: boolean, now: number): VillageMeasure {
  const kept = joined ? keptShare(defs) : 1;
  const { production } = rateBreakdown(state, defs, now);
  return {
    population: Math.floor(state.population),
    level: governmentLevelOf(defs, state),
    output: Object.fromEntries(Object.entries(production).map(([id, n]) => [id, kept > 0 ? n / kept : 0])),
  };
}
