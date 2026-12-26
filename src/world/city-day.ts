// مسؤولية الملف: يوم المدينة في المشهد — يجمع ساعة اللعبة برحلات العمال والباعة والبوابة والسوقين والقوافل. عرض فقط: لا يكتب في حالة الدولة ولا يحفظ شيئًا
// File responsibility: the city's day in the scene — joins the game hour with workers' and vendors' trips, the gate, both markets and the caravans. Display only: it never writes to the nation's state or saves anything

import { ArcRotateCamera, Vector3, type Scene, type ShadowGenerator } from '@babylonjs/core';
import { clearingTrips, commutes, cornersOf, gatheringPlace, roadLinks, roadRoute, type Commute } from '../core/commute';
import { dayHours, DayRoster, gateAt, marketOpenAt, pacePerHour, planDay, whereIs, type CaravanRoute, type DayHours, type DayPlan, type GateState } from '../core/day-cycle';
import { connectedRoads, staffingAt, tileKey } from '../core/economy';
import { allMarketTrips, cityGate, gatePoint, isClear, otherGates, outwardOf, specialtyOf, stallSites, WAITING, type Obstacles, type Opening, type Spot, type StallSite } from '../core/gate-plan';
import { CROSSING, patrolAt, patrolsOf, type Patrol } from '../core/garrison';
import { enclosedTiles } from '../core/outskirts';
import { flockTrips, pasturesFor, pastureTiles, SHEPHERD } from '../core/pasture';
import { congregation, prayerHours, worshipAt, type Worship, type Worshipper } from '../core/prayers';
import type { GameDefinitions, GameState, World } from '../core/types';
import { GateMarket } from './gate-market';
import { WICKET_ALONG } from './village-wall';
import { TILE_METRES } from '../assets/village-kit';

/** سرعة المشي وسرعة العربات بالمربعات في الثانية / Walking and cart speeds in tiles per second */
export const WALK_SPEED = 0.32;
export const CART_SPEED = 0.22;
/** ما يبقى من المارة ليلًا / The share of walkers left at night */
const NIGHT_WALKERS = 0.25;
/** بداية طريق القوافل خارج البوابة بالمربعات / Where the caravans' way begins outside the gate, in tiles */
const CARAVAN_START = 8;

/** عامل أو بائع بخطة يومه ومساره / A worker or vendor with the day's plan and route */
export type Commuter = Commute & DayPlan;

export interface CityGate {
  opening: Opening;
  /** نقطة بالمربعات: على طول السور، ونحو الخارج / A point in tiles: along the wall, and outward */
  at(along: number, out: number): Spot;
}

/** طريق القافلة بنقاط متتابعة / A caravan's way as successive points */
export interface CaravanWay extends CaravanRoute {
  points: Spot[];
}

export class CityDay {
  readonly hours: DayHours;
  readonly cartPace: number;
  private readonly walkPace: number;
  private readonly roster = new DayRoster<Commuter>();
  private readonly market: GateMarket;
  /** أكشاك أسواق البوابات كلها، وبوابة كل كشك / Every gate market's stalls, each with its gate */
  private stalls: { site: StallSite; clear: boolean; gate: Opening; small: boolean }[] = [];
  private waiting: StallSite | null = null;
  /** مراعٍ خالية أمام البوابة / Clear pastures before the gate */
  private pastures: Spot[] = [];
  private placed = '';
  private state: GateState = { state: 'open', open: 1 };
  /** بوابة المدينة، أو null بلا بوابة رئيسية / The city's gate, or null without a main gate */
  gate: CityGate | null = null;
  caravan: CaravanWay | null = null;
  /** كل البوابات الرئيسية، وبوابة المدينة أولها / Every main gate, the city's gate first */
  gates: CityGate[] = [];
  private patrols: Patrol[] = [];
  /** مواعيد الأذان بالساعات، ومن يخرج للصلاة / The adhan's times in hours, and who goes out to pray */
  readonly prayers: number[];
  private worshippers: Worshipper[] = [];
  /** مربعات المباني والماء / Building and water tiles */
  private blocked: ReadonlySet<string> = new Set();
  /** الطرق داخل السور، يمشي عليها المارة والعربات / Roads inside the wall, for walkers and carts */
  streets = new Map<string, string[]>();
  /** زوايا الطرق عند أبواب البيوت والساحة / Road corners at homes' doors and the square */
  doors = new Set<string>();

  constructor(
    scene: Scene,
    private readonly world: World,
    private readonly defs: GameDefinitions,
    shadows: ShadowGenerator | null,
    private readonly fraction: () => number,
    private readonly stage: { setGate(open: number, wicket: number): void; setShops(open: boolean): void },
  ) {
    this.hours = dayHours(defs.world);
    this.prayers = prayerHours(defs.world.prayerTimes);
    this.walkPace = pacePerHour(WALK_SPEED, defs.world.dayLengthMinutes);
    this.cartPace = pacePerHour(CART_SPEED, defs.world.dayLengthMinutes);
    this.market = new GateMarket(scene, world, shadows);
    scene.onBeforeRenderObservable.add(() => {
      const camera = scene.activeCamera;
      if (camera) this.market.setDistance(Vector3.Distance(camera.globalPosition, camera instanceof ArcRotateCamera ? camera.target : Vector3.ZeroReadOnly) / world.settings.tileSize);
      this.turn();
    });
  }

  /** ساعة اللعبة من 0 إلى 24 / The game hour, 0 to 24 */
  get hour(): number {
    return this.fraction() * 24;
  }

  get gateState(): GateState {
    return this.state;
  }

  /** من هم خارج بيوتهم الآن، عمالًا ثم باعة وزوارًا / Whoever is out of their home now: workers, then vendors and visitors */
  get crowd(): { workers: Commuter[]; traders: Commuter[] } {
    const { hour } = this;
    const up = this.roster.all.filter((p) => whereIs(p, hour).at !== 'home');
    const trading = (p: Commuter) => p.trade === 'vendor' || p.trade === 'visitor';
    return { workers: up.filter((p) => !trading(p)), traders: up.filter(trading) };
  }

  /** الدوريات الجائلة الآن وبُعد كل منها على مسارها / The patrols out now, each with how far along its way it is */
  get patrolling(): { patrol: Patrol; d: number }[] {
    const { hour } = this;
    return this.patrols.flatMap((patrol) => { const d = patrolAt(patrol, hour, this.walkPace); return d === null ? [] : [{ patrol, d }]; });
  }

  /** من خرج للصلاة الآن / Whoever is out to pray now */
  get praying(): Worshipper[] {
    return this.worshippers.filter((w) => this.worshipOf(w));
  }

  worshipOf(w: Worshipper): Worship {
    return worshipAt(w, this.hour, this.prayers, this.walkPace);
  }

  /** بُعد دورية على مسارها الآن، أو null / How far along its way a patrol is now, or null */
  progressOf(patrol: Patrol): number | null {
    return patrolAt(patrol, this.hour, this.walkPace);
  }

  /** راعي كل حظيرة وقطيعها، بمعرف الحظيرة / Each barn's shepherd leading its flock, by the barn's id */
  get shepherds(): Map<string, Commuter> {
    return new Map(this.roster.all.filter((p) => p.trade === SHEPHERD).map((p) => [p.buildingUid, p]));
  }

  /** محلات السوق المركزي مفتوحة الآن / The central market's shops are open now */
  get shopsOpen(): boolean {
    return marketOpenAt(this.hour, this.hours);
  }

  /** مواضع الأكشاك التي يتنقل بينها الزوار / The stalls visitors move between */
  get openStalls(): StallSite[] {
    const { hour, hours } = this;
    return this.stalls.filter((s, i) => s.clear && marketOpenAt(hour, hours, i)).map((s) => s.site);
  }

  /** المراعي المستعملة: يُزال نخيلها وتخضرّ أرضها / Pastures in use: cleared of palms and greened */
  grazing(barns: number): { tiles: string[]; spots: Spot[] } {
    const spots = this.pastures.slice(0, barns);
    return { spots, tiles: spots.flatMap(pastureTiles) };
  }

  /** عدد المارة من السكان حسب الوقت / The number of walkers from the residents, by time of day */
  walkers(residents: number): number {
    const { hour, hours } = this;
    return Math.max(0, Math.floor(residents * (hour >= hours.gateOpen && hour < hours.gateClose ? 1 : NIGHT_WALKERS)));
  }

  /** مربعات الأكشاك الظاهرة، خالية من النخيل / The visible stalls' tiles, kept free of palms */
  get marketTiles(): string[] {
    const spots = [...this.stalls.filter((s) => s.clear).map((s) => s.site), ...(this.waiting ? [this.waiting] : [])];
    return spots.flatMap(({ x, z }) => [-0.3, 0.3].flatMap((dx) => [-0.3, 0.3].map((dz) => tileKey(Math.floor(x + dx), Math.floor(z + dz)))));
  }

  /** ما حول البوابة عند تغيّر البناء: مواضع الأكشاك ثابتة، ويُعاد فحص ما يحجبها فقط / The gate's surroundings when anything built changes: stall places are fixed and only what blocks them is rechecked */
  place(state: GameState, gates: string[], obstacles: Obstacles): void {
    const opening = cityGate(gates, state.settlement);
    const others = otherGates(gates, state.settlement);
    const key = [...(opening ? [opening] : []), ...others].map((o) => `${o.x},${o.z},${o.horizontal}`).join(';');
    if (key !== this.placed) {
      this.placed = key;
      const { seed } = this.world.settings;
      this.stalls = [
        ...(opening ? stallSites(seed, opening, state.settlement).map((site) => ({ site, clear: false, gate: opening, small: false })) : []),
        ...others.flatMap((gate) => stallSites(seed, gate, state.settlement, specialtyOf(gate, state.settlement)).map((site) => ({ site, clear: false, gate, small: true }))),
      ];
    }
    const { settlement } = state;
    this.gates = [...(opening ? [opening] : []), ...others].map((o) => ({ opening: o, at: (along, out) => gatePoint(o, settlement, along, out) }));
    this.gate = opening && this.gates[0];
    this.blocked = obstacles.tiles;
    for (const s of this.stalls) s.clear = isClear(s.site, obstacles);
    const rest = this.gate?.at(...WAITING);
    // المربط بمحاذاة الطريق / The hitching rail runs beside the road
    const site = rest && opening ? { ...rest, yaw: (opening.horizontal ? Math.PI / 2 : 0) + (outwardOf(opening, settlement) > 0 ? 0 : Math.PI), kind: 0 } : null;
    this.waiting = site && isClear(site, obstacles) ? site : null;
    this.pastures = opening ? pasturesFor(opening, settlement, obstacles) : [];
    this.turn();
  }

  /** خطط اليوم من حالة القرية الآن / The day's plans from the village's state now */
  sync(state: GameState, now: number): void {
    const { defs, hours } = this;
    const roads = connectedRoads(state, now);
    const links = roadLinks(roads);
    const inside = enclosedTiles(state, defs);
    const within = (k: string) => {
      const [x, z] = k.split(',').map(Number);
      return !inside.size || [[0, 0], [-1, 0], [0, -1], [-1, -1]].every(([dx, dz]) => inside.has(tileKey(x + dx, z + dz)));
    };
    this.streets = new Map([...links].filter(([k]) => within(k)).map(([k, next]) => [k, next.filter(within)]));
    const housing = new Set(defs.buildings.filter((b) => b.housing).map((b) => b.id));
    this.doors = new Set([...state.buildings.filter((b) => housing.has(b.buildingId)), gatheringPlace(state)].flatMap(cornersOf));

    const employed = [...staffingAt(state, defs, now).values()].reduce((n, s) => n + s.assigned, 0);
    const gates = [...new Set(this.stalls.map((s) => s.gate))];
    const markets = gates.map((gate) => {
      const own = this.stalls.filter((s) => s.gate === gate);
      return { gate, small: own[0].small, stalls: own.filter((s) => s.clear).map((s) => s.site) };
    });
    const flocks = this.gate ? flockTrips(state, defs, now, links, this.gate.opening, this.pastures) : [];
    // الراعي هو العامل الأول في حظيرته، فلا يظهر مرتين / The shepherd is the barn's first worker, so they are not shown twice
    const leading = new Set(flocks.map((f) => `${f.buildingUid}:0`));
    const trips = [...flocks, ...commutes(state, defs, now).filter((t) => !leading.has(t.id)), ...clearingTrips(state, defs, now), ...allMarketTrips(state, links, markets, state.population - employed)];
    this.roster.sync(trips.flatMap((t) => planDay(t, hours, this.walkPace) ?? []), this.hour);
    this.caravan = this.gate ? this.wayIn(state, links, now) : null;
    this.worshippers = congregation(state, defs, this.streets, now);
    const { seed } = this.world.settings;
    this.patrols = patrolsOf(state, defs, { streets: this.streets, links, gates: this.gates.map((g) => g.opening), blocked: this.blocked, wicket: WICKET_ALONG / TILE_METRES, seed }, hours, this.walkPace, now);
  }

  /** طريق القافلة: من الخارج، فالمربط، فالبوابة، ثم إلى السوق المركزي أو الساحة / A caravan's way: from outside to the hitching rail, the gate, then the central market or the square */
  private wayIn(state: GameState, links: Map<string, string[]>, now: number): CaravanWay | null {
    const gate = this.gate!;
    const market = state.buildings.find((b) => b.buildingId === this.defs.world.marketBuilding && b.completesAt <= now);
    const inner = roadRoute(links, [tileKey(gate.opening.x, gate.opening.z)], [market ?? gatheringPlace(state)]);
    if (!inner || inner.length < 2) return null;
    const [along, out] = WAITING;
    const outer = [gate.at(0, CARAVAN_START), gate.at(0, out + 1), gate.at(along * 0.4, out), gate.at(0, out - 1)];
    const city = inner.map((k) => { const [x, z] = k.split(',').map(Number); return { x, z }; });
    const length = (points: Spot[]) => points.slice(1).reduce((n, p, i) => n + Math.hypot(p.x - points[i].x, p.z - points[i].z), 0);
    return { points: [...outer, ...city], toWait: length(outer.slice(0, 3)), toGate: length([...outer.slice(2), city[0]]), toMarket: length(city) };
  }

  /** حالة البوابة والسوقين هذا الإطار / The gate's and both markets' state this frame */
  private turn(): void {
    const { hour, hours } = this;
    this.state = gateAt(hour, hours, this.roster.lastIn);
    const late = this.roster.latecomers.size ? this.roster.all.some((p) => this.roster.latecomers.has(p.id) && whereIs(p, hour).at === 'wicket') : false;
    // الدورية تعبر ليلًا من فتحة الحراسة / At night a patrol crosses by the wicket
    const crossing = this.state.state === 'closed' && this.patrolling.some(({ patrol, d }) => patrol.crossings.some((c) => Math.abs(d - c) < CROSSING));
    this.stage.setGate(this.state.open, late || crossing ? 1 : 0);
    this.stage.setShops(marketOpenAt(hour, hours));
    this.market.show(this.stalls.map((s, i) => ({ ...s, open: marketOpenAt(hour, hours, i) })), this.waiting);
  }
}
