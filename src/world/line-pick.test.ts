// اختبار اختيار القطع المرسومة بالضغط / Tests for picking drawn pieces by tapping
import { expect, it } from 'vitest';
import type { GameState, PlacedRoad } from '../core/types';
import { lineNear } from './line-pick';

const piece = (edge: string): PlacedRoad => ({ uid: edge, buildingId: 'x', edge, startedAt: 0, completesAt: 0 });
const state = { walls: [piece('h:4,4')], roads: [piece('v:4,4'), piece('h:8,8')] } as unknown as GameState;
const plain = (x: number, z: number) => ({ x, z });

it('القناة قبل الطريق، ووسط المربع لا يختار شيئًا، والطريق يُختار حيث يظهر / a canal before a road, a tile middle picks nothing, and a road is picked where it appears', () => {
  expect(lineNear(state, { x: 4.2, z: 4.15 }, 0.4, plain)?.edge).toBe('h:4,4');
  expect(lineNear(state, { x: 4.1, z: 4.8 }, 0.4, plain)?.edge).toBe('v:4,4');
  expect(lineNear(state, { x: 4.5, z: 4.5 }, 0.4, plain)).toBeUndefined();
  const moved = (x: number, z: number) => ({ x, z: z - 0.74 });
  expect(lineNear(state, { x: 8.5, z: 8 }, 0.4, moved)).toBeUndefined();
  expect(lineNear(state, { x: 8.5, z: 7.3 }, 0.4, moved)?.edge).toBe('h:8,8');
});
