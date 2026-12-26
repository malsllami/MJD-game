// مسؤولية الملف: الشارع الرئيسي — أقصر مسار على الطرق القائمة من البوابات الرئيسية إلى ساحة مبنى الحكم، يُرسم أعرض من الأزقة. منطق نقي
// File responsibility: the main street — the shortest run over existing roads from the main gates to the government plaza, drawn wider than the alleys. Pure logic

import { edgeCorners, tileKey } from '../core/economy';

/** حواف الشارع الرئيسي من كل بوابة gates إلى plaza؛ البوابة غير الموصولة لا شارع لها / The main street's edges from every gate to the plaza; an unconnected gate has none */
export function mainStreet(roads: readonly string[], gates: readonly string[], plaza: string | readonly string[]): string[] {
  const links = new Map<string, { to: string; edge: string }[]>();
  for (const edge of [...roads].sort()) {
    const [a, b] = edgeCorners(edge).map(([x, z]) => tileKey(x, z));
    for (const [from, to] of [[a, b], [b, a]]) links.set(from, [...(links.get(from) ?? []), { to, edge }]);
  }
  // بحث بالعرض من الساحة، فكل زاوية تعرف خطوتها نحوها / Breadth-first from the plaza, so each corner knows its step toward it
  const queue = typeof plaza === 'string' ? [plaza] : [...plaza];
  const step = new Map<string, { to: string; edge: string } | null>(queue.map((k) => [k, null]));
  for (let at = queue.shift(); at !== undefined; at = queue.shift()) {
    for (const { to, edge } of links.get(at) ?? []) {
      if (step.has(to)) continue;
      step.set(to, { to: at, edge });
      queue.push(to);
    }
  }
  const out = new Set<string>();
  for (const gate of gates) for (let s = step.get(gate); s; s = step.get(s.to)) out.add(s.edge);
  return [...out].sort();
}
