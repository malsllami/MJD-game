// اختبارات مواقع بناء السور / Wall works tests
import { expect, it } from 'vitest';
import type { GameState } from './types';
import { raisedAt, wallWorks } from './wall-works';

const piece = (edge: string, startedAt = 0) => ({ uid: edge, buildingId: 'wooden_wall', edge, startedAt, completesAt: startedAt + 8000 });
const state = { walls: ['h:3,5', 'h:4,5', 'h:5,5', 'h:8,5', 'v:3,5'].map((e) => piece(e)) } as unknown as GameState;

it('كل خط متصل موقع واحد، ويختفي عند الاكتمال / each joined line is one site, gone once finished', () => {
  const works = wallWorks(state, 100);
  expect(works.map((w) => w.edges.length).sort()).toEqual([1, 1, 3]);
  expect(works.every((w) => w.crew >= 2 && w.crew <= 4)).toBe(true);
  expect(wallWorks(state, 8000)).toEqual([]);
});

it('القطع ترتفع واحدة بعد أخرى حتى تكتمل كلها مع نهاية المدة / pieces rise one after another until all stand at the end', () => {
  const work = wallWorks(state, 100).find((w) => w.edges.length === 3)!;
  expect([0, 1, 2].map((i) => raisedAt(work, i, 0))).toEqual([0, 0, 0]);
  expect(raisedAt(work, 0, 4000)).toBeGreaterThan(raisedAt(work, 2, 4000));
  expect([0, 1, 2].map((i) => raisedAt(work, i, 8000))).toEqual([1, 1, 1]);
});
