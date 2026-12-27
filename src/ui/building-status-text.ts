// مسؤولية الملف: حالة المبنى بكلمات، للوحة المبنى وعين المستشار معًا
// File responsibility: a building's state in words, for both the building panel and the advisor's eye

import { buildingStatus } from '../core/economy';
import type { GameDefinitions, GameState, PlacedBuilding } from '../core/types';
import { formatDuration } from '../utils/format';

export function statusText(placed: PlacedBuilding, state: GameState, defs: GameDefinitions, now: number): string {
  const status = buildingStatus(placed, state, defs, now);
  const profession = (id: string) => defs.professions.find((p) => p.id === id)?.name ?? id;
  const resource = (id: string) => defs.resources.find((r) => r.id === id)?.name ?? id;
  switch (status.kind) {
    case 'constructing': return `تحت الإنشاء · ${formatDuration(Math.ceil((placed.completesAt - now) / 1000))}`;
    case 'disconnected': return 'متوقف · لا يصله طريق متصل بمبنى الحكم';
    case 'stopped': return `متوقف · ينقصه ${status.missing.map(resource).join('، ')}`;
    case 'understaffed': return `متوقف · ينقصه عمال (${profession(status.profession)})`;
    default: return 'يعمل';
  }
}
