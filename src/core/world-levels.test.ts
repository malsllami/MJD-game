// مسؤولية الملف: اختبار مستويات الحكم 8 إلى 13 — كل مستوى يُبلغ فعلًا: مبانيه مفتوحة قبله، وتكلفته تسعها المخازن
// File responsibility: tests of government levels 8 to 13 — each is truly reachable: its buildings open before it, and the stores can hold its cost

import { describe, expect, it } from 'vitest';
import { seedDefinitions } from '../test/gas-harness';
import { capacityAt, createInitialState, unlockGaps } from './economy';
import { governmentLevelOf } from './levels';
import { checkUpgrade, upgradeGovernment } from './progression';
import { suggestStartSites } from './start-sites';
import type { GameState, PlacedBuilding } from './types';
import { generateWorld } from './world-gen';

const defs = seedDefinitions();
const world = generateWorld(defs.world, defs.terrain, defs.deposits);
const T0 = 1_000_000;
const start = createInitialState(defs, world, suggestStartSites(world, defs)[0], T0);
const placed = (id: string): PlacedBuilding => ({ uid: `b-${id}`, buildingId: id, x: -1, z: -1, startedAt: 0, completesAt: 0 });
const rich = Object.fromEntries(defs.resources.map((r) => [r.id, 100_000]));
const added = defs.governmentLevels.filter((l) => l.level > 7);
/** كل ما طلبته المستويات السابقة قائم / Everything earlier levels asked for stands */
const before = (level: number): GameState => ({
  ...start, governmentLevel: level - 1, stage: 'city', population: 5000, resources: rich,
  buildings: [...start.buildings, ...[...new Set(defs.governmentLevels.filter((l) => l.level < level).flatMap((l) => l.requiredBuildings))].map(placed)],
});

describe('المستويات 8 إلى 13 / levels 8 to 13', () => {
  it('ستة مستويات متتابعة، وشروط كل واحد أعلى مما قبله / six levels in order, each asking more than the last', () => {
    expect(added.map((l) => l.level)).toEqual([8, 9, 10, 11, 12, 13]);
    for (const l of added) {
      const last = defs.governmentLevels[l.level - 2];
      expect(l.population).toBeGreaterThan(last.population);
      for (const [id, n] of Object.entries(last.upgradeCost)) expect(l.upgradeCost[id] ?? 0, `${l.name} ${id}`).toBeGreaterThan(n);
      expect(l.maxBuildingLevel).toBeLessThanOrEqual(defs.buildingLevels.length);
    }
  });

  it('المباني المطلوبة يمكن بناؤها قبل المستوى الذي يطلبها / required buildings can be built before the level asking for them', () => {
    for (const l of added) {
      for (const id of l.requiredBuildings) {
        const def = defs.buildings.find((b) => b.id === id);
        expect(def, id).toBeDefined();
        expect(unlockGaps(def!, before(l.level), defs, T0), `${l.name}: ${id}`).toEqual([]);
      }
    }
  });

  it('مخزن واحد من كل نوع عند أقصى مستواه يسع التكلفة / one store of each kind at its top level holds the cost', () => {
    // تحل محل بيتين موصولين بالطريق، فالمخزن بلا طريق لا يُحسب / They replace two joined homes, since a store without a road does not count
    const homes = start.buildings.filter((b) => defs.buildings.find((d) => d.id === b.buildingId)!.housing > 0);
    const stores = ['bank', 'materials_storage'].map((id, i) => ({ ...homes[i], buildingId: id, level: defs.buildingLevels.length }));
    const cap = capacityAt({ ...start, buildings: stores, population: 5000 }, { ...defs, buildings: defs.buildings.map((b) => ({ ...b, workers: 0 })) }, T0);
    for (const l of added) for (const [id, n] of Object.entries(l.upgradeCost)) expect(cap[id], `${l.name} ${id}`).toBeGreaterThanOrEqual(n);
  });

  it('الترقية من 7 حتى 13 تعمل وتقف عندها / upgrading from 7 to 13 works and stops there', () => {
    let s = before(8);
    for (const l of added) {
      const ready = { ...s, resources: rich, buildings: [...s.buildings, ...l.requiredBuildings.map(placed)] };
      expect(checkUpgrade(defs, ready, T0), l.name).toEqual({ ok: true });
      s = upgradeGovernment(ready, defs, world);
      expect(governmentLevelOf(defs, s)).toBe(l.level);
      expect(s.stage).toBe('city');
    }
    expect(checkUpgrade(defs, s, T0).ok).toBe(false);
  });

  it('حفظ في المستوى 7 يبقى كما هو / a save at level 7 stays as it is', () => {
    expect(governmentLevelOf(defs, { ...start, governmentLevel: 7, stage: 'city' })).toBe(7);
    expect(governmentLevelOf(defs, { ...start, governmentLevel: undefined, stage: 'city' })).toBe(7);
  });
});
