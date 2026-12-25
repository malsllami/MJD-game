// مسؤولية الملف: اختبار مخطط الطريق المحيطي — متصل حول القرية كلها، أوسع عند البوابة وأضيق عند البيوت، ولا يتجاوز السور
// File responsibility: tests the ring road's plan — unbroken around the village, wider at the gate and narrower by homes, never past the wall

import { expect, it } from 'vitest';
import { seedDefinitions } from '../test/gas-harness';
import { createInitialState, edgeCorners, tileKey } from '../core/economy';
import { suggestStartSites } from '../core/start-sites';
import { isRampart } from '../core/wall-spacing';
import { generateWorld } from '../core/world-gen';
import { planRing } from './ring-plan';
import { RoadLayout } from './road-layout';

const defs = seedDefinitions();
const world = generateWorld(defs.world, defs.terrain, defs.deposits);
const site = suggestStartSites(world, defs)[0];
const state = createInitialState(defs, world, site, 1_000_000);
const layout = new RoadLayout();
layout.sync(state, new Set(state.walls.filter((w) => isRampart(defs.buildings.find((b) => b.id === w.buildingId))).map((w) => w.edge)));
const gate = tileKey(site.x, site.z - defs.stages[0].territoryRadius - 1);
const plan = planRing(state.roads.map((r) => r.edge), new Map(layout.corners), new Set(state.buildings.map((b) => tileKey(b.x, b.z))), [gate]);

it('يحيط بالقرية متصلًا: لكل زاوية ضلعان', () => {
  expect(plan.edges).toHaveLength(4 * (2 * defs.stages[0].territoryRadius + 1));
  const count = new Map<string, number>();
  for (const e of plan.edges) for (const [x, z] of edgeCorners(e)) count.set(tileKey(x, z), (count.get(tileKey(x, z)) ?? 0) + 1);
  expect([...count.values()].every((n) => n === 2)).toBe(true);
});
it('أوسع عند البوابة، ويتفاوت عند البيوت، ويتسع لعربتين، ولا يبلغ خط السور', () => {
  const corners = plan.spans.flat();
  const atGate = corners.find((c) => c.gate === 0)!;
  expect(atGate.branch).toBe(true);
  expect(Math.max(...corners.map((c) => c.width))).toBe(atGate.width);
  expect(new Set(corners.map((c) => c.width)).size).toBeGreaterThan(2);
  for (const c of corners) {
    expect(c.width * 9.5).toBeGreaterThan(3.8);
    const [x, z] = c.key.split(',').map(Number);
    expect(Math.max(Math.abs(c.outer.x - x), Math.abs(c.outer.z - z))).toBeLessThan(1);
  }
});
