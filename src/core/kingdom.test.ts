// مسؤولية الملف: اختبارات نظرة المملكة — جمع مدنها، وترتيب توصياتها، وفصل ما ينتظر عما اعتُمد
// File responsibility: tests of the kingdom's view — summing its cities, ordering their recommendations, and separating what waits from what was approved

import { describe, expect, it } from 'vitest';
import { seedDefinitions } from '../test/gas-harness';
import { byWeight } from './advice';
import { approve } from './decisions';
import { createInitialState } from './economy';
import { awaiting, kingdomAdvice, reportOf, summaryOf, type CityPart } from './kingdom';
import { suggestStartSites } from './start-sites';
import { foundVillageCity, villageDefs, villageWorld } from './village-city';
import { generateWorld } from './world-gen';

const NOW = 1_000_000;
const defs = seedDefinitions();
const world = generateWorld(defs.world, defs.terrain, defs.deposits);
const capital: CityPart = { id: null, name: 'العاصمة', state: createInitialState(defs, world, suggestStartSites(world, defs)[0], NOW), defs, world };
const v = defs.villages[0];
const local = villageDefs(defs, v, true);
const village: CityPart = { id: v.id, name: v.name, state: foundVillageCity(local, villageWorld(local, v), v, NOW), defs: local };

describe('المملكة كلها', () => {
  it('تجمع أرقام مدنها', () => {
    const of = (parts: CityPart[]) => summaryOf(parts, NOW)[0].value;
    expect(of([capital, village])).toBe(of([capital]) + of([village]));
  });

  it('ترتب توصيات كل المدن معًا وتميز كل مدينة بمعرّفها', () => {
    const all = kingdomAdvice([capital, village], NOW);
    expect([...all].sort(byWeight).map((a) => a.id)).toEqual(all.map((a) => a.id));
    expect(all.filter((a) => a.city === v.id).every((a) => a.id.startsWith(`${v.id}/`))).toBe(true);
    expect(new Set(all.map((a) => a.id)).size).toBe(all.length);
  });

  it('لكل مستشار تقرير بأرقام صحيحة', () => {
    for (const a of defs.advisors) for (const f of reportOf(a.id, [capital, village], NOW)) expect(Number.isFinite(f.value), `${a.id}: ${f.label}`).toBe(true);
  });

  it('ما اعتُمد يخرج من قائمة الانتظار', () => {
    const all = kingdomAdvice([capital], NOW);
    const first = all.find((a) => a.action)!;
    const after = awaiting(approve(capital.state, first, NOW, 'd1'), all);
    expect(after).toHaveLength(all.length - 1);
    expect(after).not.toContain(first);
  });
});
