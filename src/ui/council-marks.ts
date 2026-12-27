// مسؤولية الملف: علامات الديوان — ختم كل مستشار، ووسم الخطورة، وثمن القرار، ونص ما ينفذه، والإفريز النجدي
// File responsibility: the council's marks — each advisor's seal, the severity tag, a decision's price, what it carries out in words, and the Najdi frieze

import type { Severity } from '../core/advice';
import type { AdviceAction, Advisor, GameDefinitions } from '../core/types';
import { formatCompact, formatNumber } from '../utils/format';
import { esc } from '../utils/html';
import { icon } from './icons';

/** رسم كل منصب؛ والمستشار الجديد في الشيت يأخذ رسمًا عامًا / Each office's glyph; an advisor newly added in the sheet gets a general one */
const GLYPHS: Record<string, string> = {
  military: '<path d="M12 3l7 2.6v5.2c0 4.700-2.900 8-7 10.200-4.100-2.200-7-5.500-7-10.200V5.600z"/><path d="M9 16c4.500-1 6.500-4 6.300-8.500M8.300 13.800l2.700 3.200M9 16l-1.300 1.300"/>',
  economy: '<path d="M12 21V9M12 13c-4 0-5.500-2.500-5.500-5.500C10 7.500 12 9.500 12 13zM12 11c0-3.500 2-5.500 5.500-5.500 0 3-1.500 5.500-5.500 5.500zM12 18c-3 0-4.500-1.500-5-4M12 18c3 0 4.500-1.500 5-4"/>',
  trade: '<path d="M12 5v15M8 20h8M4.500 7.500L12 6l7.500 1.500M4.500 7.500L2.500 13h4zM19.500 7.500l-2 5.500h4z"/>',
  engineering: '<path d="M12 4.500L5.500 20M12 4.500L18.500 20M8 14.500c2.500 1.500 5.500 1.500 8 0"/><circle cx="12" cy="4.500" r="1.700"/>',
  knowledge: '<path d="M12 7c-2-1.700-5-2-8-1.500V18c3-.5 6-.2 8 1.500 2-1.700 5-2 8-1.500V5.500C17 5 14 5.300 12 7zM12 7v12.500"/>',
  finance: '<ellipse cx="12" cy="7" rx="6.500" ry="2.800"/><path d="M5.500 7v5c0 1.600 2.900 2.800 6.500 2.800s6.500-1.200 6.500-2.800V7M5.500 12v5c0 1.600 2.900 2.800 6.500 2.800s6.500-1.200 6.500-2.800v-5"/>',
};
const PLAIN = '<circle cx="12" cy="12" r="5"/>';

const safeColor = (hex: string): string => (/^#[0-9a-f]{6}$/i.test(hex) ? hex : '#5d7078');

/** ختم نحاسي بثمانية رؤوس وقلب بلون المستشار / An eight-point brass seal with a heart in the advisor's colour */
export const seal = (a: Pick<Advisor, 'id' | 'color'>, size = 44): string =>
  `<svg class="seal" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true"><path d="M32 3l8.500 8.500h12v12L61 32l-8.500 8.500v12h-12L32 61l-8.500-8.500h-12v-12L3 32l8.500-8.500v-12h12z" fill="url(#cn-brass)"/><circle cx="32" cy="32" r="19.500" fill="${safeColor(a.color)}" stroke="#4b3411" stroke-width="1.500"/><circle cx="32" cy="32" r="19.500" fill="url(#cn-dome)"/><g transform="translate(18.500 18.500) scale(1.125)" fill="none" stroke="#fdf3d8" stroke-width="1.500" stroke-linejoin="round" stroke-linecap="round">${GLYPHS[a.id] ?? PLAIN}</g></svg>`;

/** تدرجات الأختام، تُدرج مرة واحدة / The seals' gradients, included once */
export const SEAL_DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <linearGradient id="cn-brass" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#f6e2ae"/><stop offset=".5" stop-color="#c79f55"/><stop offset="1" stop-color="#85622a"/></linearGradient>
  <radialGradient id="cn-dome" cy=".3"><stop stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></radialGradient></defs></svg>`;

const SEVERITY: Record<Severity, string> = { urgent: 'عاجل', important: 'مهم', chance: 'فرصة' };
export const tag = (s: Severity): string => `<span class="cn-tag ${s}">${SEVERITY[s]}</span>`;

/** ثمن القرار، وما ينقص منه بالأحمر / The decision's price, with what is short in red */
export function price(defs: GameDefinitions, cost: Record<string, number>, available?: Record<string, number>): string {
  const rows = defs.resources.filter((r) => (cost[r.id] ?? 0) > 0);
  if (!rows.length) return '<span class="cn-cost free">بلا موارد</span>';
  return `<span class="cn-costs">${rows.map((r) => `<span class="cn-cost${available && (available[r.id] ?? 0) < cost[r.id] ? ' short' : ''}" title="${esc(r.name)}"><i style="color:${esc(r.color)}">${icon(r.icon)}</i>${formatCompact(cost[r.id])}<small>${esc(r.name)}</small></span>`).join('')}</span>`;
}

/** ما ينفذه القرار، بكلمات / What the decision carries out, in words */
export function actionText(defs: GameDefinitions, a: AdviceAction, nameOf: (uid: string) => string): string {
  const village = (id: string) => defs.villages.find((v) => v.id === id)?.name ?? '';
  switch (a.kind) {
    case 'recruit': return `تجنيد ${formatNumber(a.count)} من ${defs.soldierTypes.find((t) => t.id === a.type)?.name ?? ''}`;
    case 'train': return `تدريب ${formatNumber(a.count)} على مهنة ${defs.professions.find((p) => p.id === a.profession)?.name ?? ''}`;
    case 'upgrade': return `ترقية ${nameOf(a.uid)}`;
    case 'strengthen': return 'تدعيم السور';
    case 'government': return `ترقية ${defs.world.governmentName || defs.world.capitalName}`;
    case 'build': return `بناء ${defs.buildings.find((b) => b.id === a.building)?.name ?? ''}`;
    case 'connect': return 'رصف طرق تصل المباني بالشبكة';
    case 'deal': return `قافلة ${a.deal === 'sell' ? 'بيع' : 'هدية'} إلى ${village(a.village)}`;
    case 'scout': return `مستكشفون إلى ${village(a.village)}`;
    case 'post': return `نقطة حراسة على طريق ${village(a.village)}`;
  }
}
