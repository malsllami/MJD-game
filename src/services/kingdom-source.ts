// مسؤولية الملف: قراءة مدن المملكة لمجلسها — العاصمة من الجلسة، والقرى المنضمة من حفظ كل منها
// File responsibility: reads the kingdom's cities for its council — the capital from the session, joined villages from their own saves

import type { CityPart } from '../core/kingdom';
import { isJoined, realmOf } from '../core/realm';
import type { GameDefinitions, GameState, World } from '../core/types';
import { villageDefs } from '../core/village-city';
import { SaveService, worldSignature } from './save-service';
import { villageSaveKey } from './village-store';

/** القرى التي دخلها اللاعب مرة على الأقل؛ وما لم يُدخل لا حفظ له بعد / Villages entered at least once; one never entered has no save yet */
export function joinedVillages(defs: GameDefinitions, state: GameState): CityPart[] {
  return defs.villages.filter((v) => isJoined(realmOf(state).villages[v.id])).flatMap((v): CityPart[] => {
    const local = villageDefs(defs, v, true);
    const saved = new SaveService(worldSignature(local.world), villageSaveKey(v.id)).load();
    return saved.kind === 'loaded' ? [{ id: v.id, name: v.name, state: saved.state, defs: local }] : [];
  });
}

export const capitalOf = (defs: GameDefinitions, state: GameState, world: World): CityPart => ({ id: null, name: defs.world.capitalName, state, defs, world });
