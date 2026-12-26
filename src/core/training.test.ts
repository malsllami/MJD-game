// اختبارات تدريب سكان المساكن العامة / Tests of training the public homes' residents
import { describe, expect, it } from 'vitest';
import { loadGas, definitionsFrom, seedDefinitions } from '../test/gas-harness';
import { advance, createInitialState, hasSchool, tradesNow } from './economy';
import { suggestStartSites } from './start-sites';
import { checkTraining, releaseTrained, startTraining, trainingSeconds } from './training';
import type { GameState } from './types';
import { generateWorld } from './world-gen';

const defs = seedDefinitions();
const T0 = 1_000_000;
const world = generateWorld(defs.world, defs.terrain, defs.deposits);
const start = createInitialState(defs, world, suggestStartSites(world, defs)[0], T0);
const home = { uid: 'home', buildingId: 'houses', x: start.settlement.x + 3, z: start.settlement.z, startedAt: 0, completesAt: 0, level: 1, residents: 5 };
const city = (extra: Partial<GameState> = {}): GameState => ({ ...start, buildings: [home], population: 5, resources: { ...start.resources, gold: 100 }, ...extra });
const seconds = trainingSeconds(defs, false);

describe('التدريب / training', () => {
  it('العامل يترك العمال فورًا ويصل مهنته بعد المدة / a labourer leaves at once and joins the trade after the time', () => {
    const before = city();
    const s = startTraining(before, defs, 'farmer', false, T0);
    expect(s.resources.gold).toBe(100 - defs.world.trainingGold);
    expect(tradesNow(s, defs, T0)).toMatchObject({ laborer: 4 });
    expect(tradesNow(s, defs, T0).farmer ?? 0).toBe(0);
    expect(tradesNow(s, defs, T0 + seconds * 1000)).toMatchObject({ laborer: 4, farmer: 1 });
  });

  it('الزمن ينهي التدريب ولا يغيّر عدد السكان / time completes it without changing the population', () => {
    const plain = advance(city(), defs, world, T0 + 120_000);
    const s = advance(startTraining(city(), defs, 'smith', false, T0), defs, world, T0 + 120_000);
    expect(s.trained).toEqual({ smith: 1 });
    expect(s.training).toEqual([]);
    expect(s.population).toBe(plain.population);
    expect(advance(JSON.parse(JSON.stringify(s)), defs, world, T0 + 180_000).trained).toEqual({ smith: 1 });
  });

  it('لا يتجاوز المدربون السكان الموجودين / the trained never exceed the residents present', () => {
    const pool = tradesNow(city({ trained: { farmer: 4, smith: 9 } }), defs, T0);
    expect(pool).toMatchObject({ farmer: 4, smith: 1, laborer: 0 });
  });

  it('الرفض بلا عامل أو ذهب، والإعادة مجانية / refused without a labourer or gold; returning is free', () => {
    const s = city({ trained: { farmer: 5 } });
    expect(checkTraining(defs, s, tradesNow(s, defs, T0), 'smith').ok).toBe(false);
    const poor = city({ resources: { gold: 0 } });
    expect(checkTraining(defs, poor, tradesNow(poor, defs, T0), 'smith').ok).toBe(false);
    expect(checkTraining(defs, city(), tradesNow(city(), defs, T0), 'laborer').ok).toBe(false);
    const back = releaseTrained(s, 'farmer');
    expect(tradesNow(back, defs, T0)).toMatchObject({ farmer: 4, laborer: 1 });
    expect(back.resources).toEqual(s.resources);
  });

  it('المدرسة تقصّر المدة، وحفظ بلا تدريب كما هو / a school shortens it, and a save without training is unchanged', () => {
    expect(trainingSeconds(defs, true)).toBeLessThan(seconds);
    expect(hasSchool(city(), defs, T0)).toBe(false);
    const s = advance(city(), defs, world, T0 + 1000);
    expect(s.trained).toBeUndefined();
    expect(s.training).toBeUndefined();
  });

  it('إضافة الشيت آمنة عند التكرار / the sheet addition is safe to re-run', () => {
    const { gas } = loadGas();
    gas.setupDatabase();
    const n = gas.readTable_(gas.TABLES.find((t: { id: string }) => t.id === 'world')).length;
    gas.addTraining();
    gas.addTraining();
    expect(gas.readTable_(gas.TABLES.find((t: { id: string }) => t.id === 'world')).length).toBe(n);
    expect(definitionsFrom(gas).world.publicTrade).toBe('laborer');
  });
});
