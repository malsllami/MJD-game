// مسؤولية الملف: المخزون على طبقتين كمنطق نقي — الفرعية تمتلئ أولًا، والفائض إلى المخزن المركزي، ومنه تُزوَّد عند النقص.
// المتاح للاعب يبقى رقمًا واحدًا في resources، وcentral يقول كم منه في المركزي؛ فالنقل بينهما لا يزيد موردًا ولا ينقصه
// File responsibility: two-tier stock as pure logic — sub-stores fill first, the surplus goes to the central store, which refills them when short.
// What the player has stays one number in resources, and central says how much of it lies in the central store; so moving between them never adds or loses anything

import { factorsOf } from './levels';
import type { BuildingDef, GameDefinitions, GameState, PlacedBuilding } from './types';
import { capacities } from './workforce';

export const isCentralStore = (def: BuildingDef | undefined): boolean => def?.model === 'storage-central';

/** مورد على الطبقتين: الكمية والسعة في كل منهما / A resource across both tiers: amount and capacity in each */
export interface Tiers {
  sub: number;
  subCap: number;
  central: number;
  centralCap: number;
}

/** هل في المدينة مخزن مركزي، ولو تحت الإنشاء؟ / Does the city have a central store, even one under construction? */
export const hasCentralStore = (state: GameState, defs: GameDefinitions): boolean => {
  const ids = new Set(defs.buildings.filter(isCentralStore).map((b) => b.id));
  return state.buildings.some((b) => ids.has(b.buildingId));
};

/** يقسم المتاح على الطبقتين بعد نقل الفائض والتزويد؛ caps السعة الكلية وsubCaps سعة الفرعية وحدها / Splits what is available between the tiers after moving the surplus and refilling; caps is the whole capacity, subCaps the sub-stores' alone */
export function balance(total: Record<string, number>, central: Record<string, number>, caps: Record<string, number>, subCaps: Record<string, number>, refillPercent: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [id, amount] of Object.entries(total)) {
    const subCap = subCaps[id] ?? Infinity;
    // ما صُرف يخرج من الفرعية أولًا ثم من المركزي / What was spent leaves the sub-stores first, then the central one
    let held = Math.min(central[id] ?? 0, amount);
    if (Number.isFinite(subCap)) {
      const low = (subCap * refillPercent) / 100;
      if (amount - held < low) held -= Math.min(held, low - (amount - held));
      const surplus = amount - held - subCap;
      if (surplus > 0) held += Math.min(surplus, Math.max(0, (caps[id] ?? Infinity) - subCap - held));
    }
    if (held > 0) out[id] = held;
  }
  return out;
}

/** سعة المخازن الفرعية وحدها / The sub-stores' capacity alone */
export function subCapacities(defs: GameDefinitions, buildings: PlacedBuilding[], byId: Map<string, BuildingDef>, active: (b: PlacedBuilding) => boolean, now: number): Record<string, number> {
  return capacities(defs, buildings, byId, (b) => !isCentralStore(byId.get(b.buildingId)) && active(b), (b) => factorsOf(defs, b, now).production);
}

/** الطبقتان لكل مورد يخزنه المركزي للعرض، أو null بلا مخزن مركزي؛ caps السعة الكلية الآن / Both tiers of every resource the central store keeps, for display, or null without one; caps is the whole capacity now */
export function tiersOf(state: GameState, defs: GameDefinitions, caps: Record<string, number>, active: (b: PlacedBuilding) => boolean, now: number): Record<string, Tiers> | null {
  if (!hasCentralStore(state, defs)) return null;
  const subCaps = subCapacities(defs, state.buildings, new Map(defs.buildings.map((b) => [b.id, b])), active, now);
  const kept = new Set(defs.buildings.filter(isCentralStore).flatMap((b) => Object.keys(b.storage)));
  return Object.fromEntries(defs.resources.filter((r) => kept.has(r.id)).map((r) => {
    const total = state.resources[r.id] ?? 0;
    const central = Math.min(state.central?.[r.id] ?? 0, total);
    const subCap = subCaps[r.id] ?? Infinity;
    return [r.id, { sub: total - central, subCap, central, centralCap: Number.isFinite(subCap) ? (caps[r.id] ?? 0) - subCap : 0 }];
  }));
}
