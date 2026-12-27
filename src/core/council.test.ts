// مسؤولية الملف: اختبار ديوان الحكم — التوصيات وترتيبها ومواضعها، ودورة القرار من الحجز إلى السجل، والاحتياطي، وبيت المال، والشيت
// File responsibility: tests of the council — recommendations, their order and places, a decision's life from reserving to the log, the reserve, the treasury and the sheet

import { describe, expect, it } from 'vitest';
import { definitionsFrom, loadGas, seedDefinitions } from '../test/gas-harness';
import { adviceFor, byWeight, type Advice } from './advice';
import { advanceDecisions, approve, cancel, checkApprove, councilOf, fundedFor, heldNow, phaseOf, progressOf, reserveAmounts, setReserve, siteChosen } from './decisions';
import { createInitialState, placeBuilding } from './economy';
import { newRecord } from './realm';
import { suggestStartSites } from './start-sites';
import { accounts, balance, planCost } from './treasury';
import type { GameState, PlacedBuilding } from './types';
import { generateWorld } from './world-gen';

const defs = seedDefinitions();
const world = generateWorld(defs.world, defs.terrain, defs.deposits);
const T0 = 1_000_000_000;
const base = createInitialState(defs, world, suggestStartSites(world, defs)[0], T0);
const rich: GameState = { ...base, resources: Object.fromEntries(defs.resources.map((r) => [r.id, 400])) };
let n = 0;
const uid = () => `u${n++}`;
const step = (s: GameState, now: number) => advanceDecisions(s, defs, world, now, uid);
const make = (over: Partial<Advice>): Advice => ({ id: 'x', advisor: 'economy', city: null, severity: 'important', impact: 50, title: 'ت', cause: '', neglect: '', remedy: '', spots: [], cost: {}, seconds: 0, ...over });
const training = make({ id: 'staff:farmer', action: { kind: 'train', profession: 'farmer', count: 2 }, cost: { gold: 20 } });
/** بيت عام فيه سكان متفرغون / A public home with idle residents */
const home = { uid: 'home', buildingId: 'houses', x: base.settlement.x + 5, z: base.settlement.z, startedAt: 0, completesAt: 0, residents: 4 } as PlacedBuilding;
const peopled: GameState = { ...rich, buildings: [...rich.buildings, home], population: rich.population + 4 };
const total = (s: GameState, id: string) => (s.resources[id] ?? 0) + (heldNow(s)[id] ?? 0);

describe('التوصيات / recommendations', () => {
  it('كل توصية كاملة: سبب وأثر وحل ومعرف لا يتكرر، والأخطر أولًا ثم الأكبر أثرًا / each is complete with a unique id, the most severe first', () => {
    const list = adviceFor(peopled, defs, T0, world);
    expect(list.length).toBeGreaterThan(0);
    expect(new Set(list.map((a) => a.id)).size).toBe(list.length);
    for (const a of list) for (const text of [a.title, a.cause, a.neglect, a.remedy]) expect(text).toMatch(/\S/);
    expect([...list].sort(byWeight)).toEqual(list);
    expect([make({ severity: 'chance', impact: 99 }), make({ severity: 'urgent', impact: 1 }), make({ severity: 'urgent', impact: 9 })].sort(byWeight).map((a) => a.impact)).toEqual([9, 1, 99]);
  });

  it('مبنى بلا طريق يظهر بموضعه، واعتماده يصله فعلًا وتزول المشكلة / a cut-off building shows its place, and approving links it and solves the problem', () => {
    const def = defs.buildings.find((b) => b.requiresRoad && !b.requiresDeposit && !b.consumption.food)!;
    const spot = rich.territory.map((k) => k.split(',').map(Number)).find(([x, z]) => {
      const s = { ...rich, buildings: [...rich.buildings, { ...home, uid: 'far', buildingId: def.id, x, z }] };
      return !rich.buildings.some((b) => b.x === x && b.z === z) && adviceFor(s, defs, T0, world).some((a) => a.id === 'roads' && a.action);
    });
    expect(spot).toBeDefined();
    const [x, z] = spot!;
    const cut = { ...rich, buildings: [...rich.buildings, { ...home, uid: 'far', buildingId: def.id, x, z }] };
    const advice = adviceFor(cut, defs, T0, world).find((a) => a.id === 'roads')!;
    expect(advice.severity).toBe('urgent');
    expect(advice.spots).toContainEqual({ x, z });
    const started = step(setReserve(approve(cut, advice, T0, 'd'), 0), T0).state;
    expect(phaseOf(councilOf(started).active[0])).toBe('running');
    const { state, done } = step(started, T0 + 3_600_000);
    expect(done).toHaveLength(1);
    expect(done[0].solved).toBe(true);
    expect(adviceFor(state, defs, T0 + 3_600_000, world).some((a) => a.id === 'roads')).toBe(false);
  });

  it('توصيات القرية تحمل اسمها ولا تختلط بالمدينة / a village\'s advice carries its id', () => {
    for (const a of adviceFor(peopled, defs, T0, undefined, 'palms')) expect([a.city, a.id.startsWith('palms/')]).toEqual(['palms', true]);
  });

  it('طريق قرية بلا حراسة وقرية تحتاج موردًا يظهران للتجاري / an unguarded road and a village in need reach the trade advisor', () => {
    const village = defs.villages[0];
    const record = { ...newRecord(village, T0), intel: 3 as const, joinedAt: T0, loyalty: 90 };
    const full = Object.fromEntries(defs.resources.map((r) => [r.id, 5000]));
    const s: GameState = { ...peopled, resources: full, governmentLevel: 13, army: { guard: 6 }, realm: { villages: { [village.id]: record }, trips: [], tick: T0 } };
    const mine = adviceFor(s, defs, T0, world).filter((a) => a.advisor === 'trade');
    expect(mine.map((a) => a.id)).toEqual(expect.arrayContaining([`road:${village.id}`, `need:${village.id}`]));
    const sale = mine.find((a) => a.id.startsWith('need:'))!;
    const sent = step(approve(s, sale, T0, 'd'), T0).state;
    expect(sent.realm!.trips).toHaveLength(1);
    expect(phaseOf(councilOf(sent).active[0])).toBe('running');
    expect(step({ ...sent, realm: { ...sent.realm!, trips: [] } }, T0 + 60_000).done).toHaveLength(1);
  });
});

describe('القرارات / decisions', () => {
  it('يُحجز ثم يبدأ ثم يتقدم ثم يكتمل ويبقى في السجل / reserved, started, progressing, completed and logged', () => {
    const approved = approve(peopled, training, T0, 'd');
    expect(phaseOf(councilOf(approved).active[0])).toBe('waiting');
    expect(checkApprove(approved, training).ok).toBe(false);
    const running = step(approved, T0).state;
    const d = councilOf(running).active[0];
    expect([phaseOf(d), d.ends.length, running.training?.length]).toEqual(['running', 2, 2]);
    expect(running.resources.gold).toBe(peopled.resources.gold - 20);
    expect(heldNow(running).gold).toBe(0);
    const half = T0 + (d.ends[0] - T0) / 2;
    expect(progressOf(d, running, half)).toBeCloseTo(0.5);
    const { state, done } = step(running, d.ends[1] + 5000);
    expect(done[0].doneAt).toBe(d.ends[1]);
    expect([councilOf(state).active.length, councilOf(state).log.length, phaseOf(councilOf(state).log[0])]).toEqual([0, 1, 'done']);
  });

  it('لا يمس الاحتياطي: ينتظر مع السبب، ثم يبدأ حين يكفي / it never touches the reserve: it waits, saying why, then starts', () => {
    const floor = reserveAmounts(peopled, defs, T0).gold;
    expect(floor).toBeGreaterThan(0);
    const poor = { ...peopled, resources: { ...peopled.resources, gold: floor + 10 } };
    const waiting = step(approve(poor, training, T0, 'd'), T0).state;
    expect(phaseOf(councilOf(waiting).active[0])).toBe('waiting');
    expect(councilOf(waiting).active[0].note).toContain('الاحتياطي');
    expect(waiting.resources).toEqual(poor.resources);
    expect(phaseOf(councilOf(step({ ...waiting, resources: { ...waiting.resources, gold: floor + 20 } }, T0 + 1).state).active[0])).toBe('running');
  });

  it('ما لا يمكن بدؤه يبقى محجوزًا بسببه، والإلغاء يعيد كل ما حُجز / what cannot start stays held with its reason; cancelling returns it all', () => {
    const recruits = make({ id: 'archers', action: { kind: 'recruit', type: 'archer', count: 1 }, cost: { gold: 50, wood: 30, iron: 5 } });
    const held = step(approve(peopled, recruits, T0, 'd'), T0).state;
    const d = councilOf(held).active[0];
    expect([phaseOf(d), !!d.note]).toEqual(['reserved', true]);
    for (const id of ['gold', 'wood', 'iron']) expect(total(held, id)).toBeCloseTo(peopled.resources[id]);
    expect(held.resources.gold).toBe(peopled.resources.gold - 50);
    const back = cancel(held, 'd', T0);
    expect(back.resources).toEqual(peopled.resources);
    expect(phaseOf(councilOf(back).log[0])).toBe('cancelled');
  });

  it('المبنى ينتظر موقع اللاعب ويُدفع من المحجوز لا من المخزون / a building waits for the site and is paid from the hold', () => {
    const def = defs.buildings.find((b) => b.id === 'houses')!;
    const held = step(approve(rich, make({ id: 'homes', action: { kind: 'build', building: def.id }, cost: def.cost }), T0, 'd'), T0).state;
    expect(councilOf(held).active[0].note).toBe('اختر موقع البناء');
    const [x, z] = held.territory[0].split(',').map(Number);
    const tile = world.tiles.find((t) => t.x === x && t.z === z)!;
    const placed = siteChosen(held, placeBuilding(fundedFor(held, def.id), def, tile, T0, 'new'), def.id, 'new', T0);
    expect(placed.resources).toEqual(held.resources);
    for (const id of Object.keys(def.cost)) expect(heldNow(placed)[id]).toBe(0);
    expect(phaseOf(councilOf(placed).active[0])).toBe('running');
    expect(step(placed, T0 + def.buildSeconds * 1000 + 1).done[0].link).toBe('new');
  });

  it('بلا قرارات لا تتغير الحالة / with no decisions the state is untouched', () => expect(step(rich, T0).state).toBe(rich));
});

describe('بيت المال / the treasury', () => {
  it('المتاح بلا الاحتياطي، والباقي بعد الخطة، والمحجوز وحده / available excludes the reserve; what the plan leaves; held apart', () => {
    const gold = (s: GameState, plan: Advice[] = []) => accounts(s, defs, T0, plan, world).find((a) => a.id === 'gold')!;
    const a = gold(peopled, [training]);
    expect(a.available).toBe(a.stock - a.reserve);
    expect([a.plan, a.left]).toEqual([20, a.available - 20]);
    const held = step(approve(peopled, make({ action: { kind: 'recruit', type: 'archer', count: 1 }, cost: { gold: 50 } }), T0, 'd'), T0).state;
    expect([gold(held).held, gold(held).stock]).toEqual([50, a.stock - 50]);
    expect(gold(setReserve(peopled, 0)).reserve).toBe(0);
  });

  it('الموازنة تأخذ الأهم ولا تتجاوز المتاح، وتترك ما لا يُنفذ / balancing takes the weightiest within what is available, leaving what cannot be carried out', () => {
    const free = accounts(peopled, defs, T0, []).find((a) => a.id === 'gold')!.available;
    const list = [make({ id: 'a', action: { kind: 'strengthen' }, cost: { gold: free - 5 } }), make({ id: 'b', action: { kind: 'strengthen' }, cost: { gold: 10 } }), make({ id: 'c', cost: {} }), make({ id: 'd', action: { kind: 'strengthen' }, cost: { gold: 5 } })];
    const plan = balance(peopled, defs, T0, list);
    expect(plan.map((a) => a.id)).toEqual(['a', 'd']);
    expect(planCost(plan).gold).toBeLessThanOrEqual(free);
  });
});

describe('الشيت / the sheet', () => {
  it('شيت أقدم بلا ديوان يعمل، والإضافة لا تتكرر ولا تغيّر ما قبلها / an older sheet runs without a council; the addition never repeats nor changes what was there', () => {
    const { gas, ss } = loadGas();
    gas.setupDatabase();
    ss.sheets.delete('المستشارون');
    const older = definitionsFrom(loadGas(ss).gas);
    expect(older.advisors).toEqual([]);
    expect(adviceFor(peopled, older, T0, world)).toEqual([]);
    const next = loadGas(ss).gas;
    next.addCouncil();
    next.addCouncil();
    const now = definitionsFrom(next);
    expect(now.advisors.map((a) => a.id)).toEqual(['military', 'economy', 'trade', 'engineering', 'knowledge', 'finance']);
    expect({ ...now, advisors: [], version: '' }).toEqual({ ...older, version: '' });
  });
});
