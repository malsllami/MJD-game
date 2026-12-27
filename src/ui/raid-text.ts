// مسؤولية الملف: وصف ما وقع من اعتداءات ورحلات صيد بكلمات للاعب
// File responsibility: telling raids and hunting trips to the player in words

import type { GameDefinitions, Hunt, Incident } from '../core/types';
import { formatNumber } from '../utils/format';

export const goodsText = (defs: GameDefinitions, goods: Record<string, number>): string =>
  Object.entries(goods).filter(([, n]) => n >= 1).map(([id, n]) => `${formatNumber(Math.floor(n))} ${defs.resources.find((r) => r.id === id)?.name ?? id}`).join('، ');

const hurtText = (n: number): string => (n ? (n === 1 ? '، وأُصيب جندي' : n === 2 ? '، وأُصيب جنديان' : `، وأُصيب ${formatNumber(n)} من الجنود`) : '');

/** ما وقع في اعتداء / What happened in a raid */
export function incidentText(defs: GameDefinitions, i: Incident): string {
  const kind = defs.threats.find((t) => t.id === i.kind);
  if (!kind) return '';
  const lost = goodsText(defs, i.lost);
  const village = defs.villages.find((v) => v.id === i.village)?.name ?? '';
  if (kind.role === 'signs') return `${kind.name}: ${kind.description}`;
  if (i.ransom) return `رحلت العصابة بعد فدية ${lost}`;
  if (kind.role === 'ambush') return i.won ? `صدّ المرافقون كمينًا على طريق ${village}` : `كمين على طريق ${village} أخذ ${lost} من القافلة`;
  if (kind.role === 'wolves') return `ذئاب هاجمت الحظائر المكشوفة، وخسرت ${lost}`;
  return `${kind.name}: ${i.won ? 'صدّها الحراس بلا خسارة' : lost ? `أخذوا ${lost}` : 'لم يجدوا ما يأخذونه'}${hurtText(i.hurt)}`;
}

export function huntText(defs: GameDefinitions, hunt: Hunt): string {
  const kind = defs.animals.find((a) => a.id === hunt.kind);
  const goods = goodsText(defs, hunt.goods);
  return `عاد الصيادون من رحلة ${kind?.name ?? ''}${goods ? ` ومعهم ${goods}` : ' بلا صيد'}${hunt.unlucky ? '؛ تعثرت الرحلة فعادوا بنصف الصيد' : ''}`;
}
