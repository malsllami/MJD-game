// اختبارات تقرير مركز القيادة: الفتحات، ونقص البوابات والأبراج، ومواضعها / Command report tests: gaps, short gates and towers, and their places
import { describe, expect, it } from 'vitest';
import { seedDefinitions } from '../test/gas-harness';
import { weakPoints } from './defence-report';
import { createInitialState } from './economy';
import { postingOf, postsIn } from './garrison';
import { suggestStartSites } from './start-sites';
import type { GameState } from './types';
import { generateWorld } from './world-gen';

const defs = seedDefinitions();
const world = generateWorld(defs.world, defs.terrain, defs.deposits);
const start = createInitialState(defs, world, suggestStartSites(world, defs)[0], 1_000_000);
const { x: cx, z: cz } = start.settlement;
const id = (model: string) => defs.buildings.find((b) => b.model === model)!.id;

// سور مربع 10 × 10 حول المركز، وبوابة من ضلعين في جنوبه / A 10 × 10 square wall around the centre, a two-edge gate in its south
const box: string[] = [];
for (let i = -5; i < 5; i++) box.push(`h:${cx + i},${cz - 5}`, `h:${cx + i},${cz + 5}`, `v:${cx - 5},${cz + i}`, `v:${cx + 5},${cz + i}`);
const gateEdges = [`h:${cx - 1},${cz - 5}`, `h:${cx},${cz - 5}`];
const city = (extra: Partial<GameState> = {}, without: string[] = []): GameState => ({
  ...start, buildings: [], governmentLevel: 5, stage: 'town',
  walls: box.filter((e) => !without.includes(e)).map((edge, i) => ({ uid: `w${i}`, buildingId: gateEdges.includes(edge) ? id('gate') : id('wall'), edge, startedAt: 0, completesAt: 0 })),
  ...extra,
});
const report = (s: GameState, onDuty = 0) => {
  const posts = postsIn(s, defs, 1);
  return weakPoints(s, defs, postingOf(s, defs, posts.gates, posts.corners, onDuty), 1);
};

describe('نقاط الضعف / weak points', () => {
  it('سور مغلق بلا جيش: البوابة ثم الأبراج / a closed wall with no army: the gate, then the towers', () => {
    const list = report(city());
    expect(list[0]).toEqual({ at: { x: cx, z: cz - 5 }, place: 'البوابة الجنوبية', lack: 'ينقصها حارسان وراميان' });
    expect(list).toHaveLength(1 + postsIn(city(), defs, 1).corners);
    expect(list.slice(1).every((w) => w.lack === 'بلا رامٍ')).toBe(true);
  });
  it('المتطوعون يُحسبون، والرماة يملؤون البوابة قبل الزوايا / volunteers count, archers fill the gate before the corners', () => {
    const list = report(city({ army: { guard: 1, archer: 3 } }), 1);
    expect(list.some((w) => w.place.startsWith('البوابة'))).toBe(false);
    expect(list).toHaveLength(postsIn(city(), defs, 1).corners - 1);
  });
  it('حراسة كاملة: لا نقاط ضعف / fully manned: none', () => {
    expect(report(city({ army: { guard: 2, archer: 2 + postsIn(city(), defs, 1).corners } }))).toEqual([]);
  });
  it('فتحة في السور تأتي أولًا عند طرفيها / a gap comes first, at its two ends', () => {
    const list = report(city({}, [`v:${cx + 5},${cz}`]));
    expect(list.slice(0, 2).map((w) => w.at)).toEqual(expect.arrayContaining([{ x: cx + 5, z: cz }, { x: cx + 5, z: cz + 1 }]));
    expect(list[0].lack).toBe('طرفه مفتوح');
  });
  it('بلا سور / no wall', () => {
    expect(report(city({ walls: [] }))[0]).toMatchObject({ place: 'المدينة', at: { x: cx, z: cz } });
  });
});
