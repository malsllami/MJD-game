// مسؤولية الملف: المصابون كمنطق نقي — الجندي المصاب يترك موضعه، ويُعالج في المستشفى بقدر أسرّته أو ببطء خارجه، ثم يعود إلى وحدته
// File responsibility: the wounded as pure logic — a wounded soldier leaves their post, heals in the hospital as its beds allow or slowly outside it, then rejoins their unit

import type { GameDefinitions, GameState } from './types';

const MINUTE_MS = 60_000;
/** من لا سرير له يطول علاجه بهذا القدر / Those with no bed take this many times longer */
const NO_BED = 3;
type Counts = Record<string, number>;
type Injured = Pick<GameState, 'army' | 'wounded'>;

/** يصيب جنودًا من الجيش: نصيب كل نوع بقدر عدده، ولا يموت أحد / Wounds soldiers of the army: each type's share follows its number, and nobody dies */
export function wound<T extends Injured>(state: T, defs: GameDefinitions, count: number): { state: T; hurt: number } {
  const army: Counts = { ...state.army };
  const wounded = [...(state.wounded ?? [])];
  let hurt = 0;
  for (; hurt < count; hurt++) {
    const type = [...defs.soldierTypes].sort((a, b) => (army[b.id] ?? 0) - (army[a.id] ?? 0))[0];
    if (!type || (army[type.id] ?? 0) < 1) break;
    army[type.id] -= 1;
    wounded.push({ type: type.id, left: defs.world.healMinutes * MINUTE_MS });
  }
  return hurt ? { state: { ...state, army, wounded }, hurt } : { state, hurt };
}

/** يمر وقت على المصابين: الأوائل في الأسرّة، ومن شُفي يعود / Time passes over the wounded: the first ones have the beds, and the healed return */
export function heal<T extends Injured>(state: T, beds: number, ms: number): T {
  if (!state.wounded?.length) return state;
  const army: Counts = { ...state.army };
  const wounded = state.wounded.map((w, i) => ({ ...w, left: w.left - (i < beds ? ms : ms / NO_BED) })).filter((w) => {
    if (w.left > 0) return true;
    army[w.type] = (army[w.type] ?? 0) + 1;
    return false;
  });
  return { ...state, army, wounded };
}

/** ما بقي لشفاء مصاب بالملي ثانية حسب موضعه / What is left for a wounded soldier to heal, in ms, by their place */
export const healingLeft = (left: number, order: number, beds: number): number => (order < beds ? left : left * NO_BED);
