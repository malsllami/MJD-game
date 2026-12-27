// مسؤولية الملف: ربط الجلسة بالعالم والواجهة — الأوضاع (بناء، رسم طرق على الشبكة، هدم طرق، نقل)، التحديد والأوامر،
// المكامن والمسح، الحلقة الزمنية، والحفظ الدوري
// File responsibility: wires the session to the world and HUD — modes (build, draw roads on the grid, bulldoze roads, move),
// selection and commands, deposits and survey, the time loop and autosave

import { Color3, Vector3, type AbstractMesh, type TransformNode } from '@babylonjs/core';
import { compoundLook, eraOf, styleOf, type Era } from '../assets/catalog';
import { COMPOUND_ENTRANCE_X, compoundPlaza, TILE_METRES } from '../assets/village-kit';
import { APP_CONFIG } from '../config/app.config';
import {
  buildingAt, buildingStatus, checkMove, checkPlacement, cornerPath, costShare, depositAt, edgeTiles, housingCapacity, isRoad,
  autoRoadPath, capacityAt, edgeCorners, isSettlementTile, isUnderConstruction, isWall, netRates, placeWallPath, wallAt, nextStage, pathEdges, placeRoadPath, roadAt, stageById, surveyCost, tileKey, annexCost, knownDeposits, isTorch, movePercent, PAVING_MODELS, checkTorch, torchNear, torchPoint, wallLine, innerWalls,
  hubCorners,
  foundingPlace, stockTiers,
} from '../core/economy';
import { fixedReason, onCentreSite, sameKind, type GroupMove } from '../core/group-move';
import { gateSpots, marketGateEdges, SIDE_NAMES, wholeGates } from '../core/main-gates';
import { checkClearing, clearingParcel, expansionQuota, isForestMode, runningClearings, waterTiles } from '../core/frontier';
import { canalNetwork, isCanal } from '../core/irrigation';
import { governmentLevel, governmentLevelOf, levelOf, levelRow } from '../core/levels';
import { checkWallUpgrade, wallLevelOf, wallLevelRows } from '../core/wall-strength';
import { isWatchTower, reachTiles } from '../core/outer-guard';
import { buildSites, checkSite } from '../core/placement-guide';
import { linkToCity, reservoirs } from '../core/reservoirs';
import { isRampart, isWallSpaced, wallReach } from '../core/wall-spacing';
import { mainStreet } from '../world/main-street';
import { scatter } from '../assets/oasis-shapes';
import type { BuildingDef, ContextCommand, EntityType, GameDefinitions, Tile, World, GameState } from '../core/types';
import { sampleHeight, tileAtPoint, worldHalfExtents } from '../core/world-gen';
import { BuildBar } from '../ui/build-bar';
import { ConfirmBar } from '../ui/confirm-bar';
import { createHud, renderCivic, renderClock, renderResources, toggleDockPanel } from '../ui/hud';
import { icon } from '../ui/icons';
import { MinistriesPanel } from '../ui/ministries-panel';
import { Minimap } from '../ui/minimap';
import { RadialMenu, type RadialContent } from '../ui/radial-menu';
import { liftCover } from '../ui/start-cover';
import { Toast } from '../ui/toast';
import { ToolDrawer } from '../ui/tool-drawer';
import { BuildingPanel } from '../ui/building-panel';
import { WorldLabels } from '../ui/world-labels';
import { formatDuration, formatNumber } from '../utils/format';
import { BuildingModels, partsFor } from '../world/building-models';
import type { DragPoint, GameScene } from '../world/game-scene';
import { GhostPreview } from '../world/ghost-preview';
import { GridLines } from '../world/grid-lines';
import { compoundAt, reserveAt } from '../core/city-centre';
import { GateMarker } from '../world/gate-marker';
import { RoadNetwork } from '../world/road-network';
import { falajEdges, Waterways } from '../world/waterways';
import { Animals, tileSpot } from '../world/animals';
import { createSettlementModel } from '../world/settlements';
import { Thumbnails } from '../world/thumbnails';
import { TileSetFill } from '../world/tile-set-fill';
import { TileSetOutline } from '../world/tile-set-outline';
import { CitySounds } from '../audio/city-sounds';
import { mosquesOf } from '../core/prayers';
import { Carts } from '../world/carts';
import { CityDay } from '../world/city-day';
import { People } from '../world/people';
import { cityGate, gateOpenings, gatePaving, gateView, linesOf, otherGates } from '../core/gate-plan';
import { LightPools, type Pool } from '../world/light-pools';
import { Smoke } from '../world/smoke';
import { WildAnimals } from '../world/wild-animals';
import { roadSide } from '../world/building-stance';
import { VillageWall } from '../world/village-wall';
import { planRing, type RingPlan } from '../world/ring-plan';
import { RingRoad } from '../world/ring-road';
import { RoadLayout } from '../world/road-layout';
import type { PathPoint } from '../world/winding-path';
import { drawWater } from '../world/ponds';
import { lineNear } from '../world/line-pick';
import type { LinePlan } from '../core/line-move';
import { groupOf, LAYOUTS, type Group, type LayoutId } from '../core/city-planner';
import { isWallRoad } from '../core/wall-road';
import { GROUPS } from '../ui/plan-preview';
import { wallWorks } from '../core/wall-works';
import { saveSceneTime } from '../services/scene-time-store';
import { clearVillages } from '../services/village-store';
import type { GameSession } from './game-session';
import { RaidAlert } from '../ui/raid-alert';
import { mountTravel, type Place } from './world-travel';
import { mountCouncil } from './council-hall';

const TICK_MS = 250;
const HUD_MS = 500;
const AUTOSAVE_MS = 5000;
const CONFIRM_MS = 4000;
/** بُعد الضغط عن الشعلة الذي يختارها، بالمربعات / How close a tap must be to pick a torch, in tiles */
const TORCH_PICK_TILES = 0.22;
/** أطول فرع تلقائي لمبنى لا يحتاج طريقًا، بالقطع / The longest automatic branch for a building that needs no road, in pieces */
const BRANCH_MAX = 6;
/** الزينة لا تحصل على فرع طريق / Decor gets no road branch */
const DECOR_MODELS = new Set(['garden', 'park', 'pond']);
/** بُعد الضغط عن قطعة السور الذي يختارها، بالمربعات / How close a tap must be to pick a wall piece, in tiles */
const WALL_PICK_TILES = 0.14;
/** عرض لمسة الإصبع بالبكسل، وأوسع مدى لاختيار القطع حتى يبقى وسط المربع له، وأضيقه بجوار المباني / A fingertip in pixels, the widest reach for picking pieces so a tile's middle stays its own, and the tightest beside buildings */
const FINGER_PX = 24;
/** سبب بقاء الطريق المتصل / Why a joined road stays */
const KEEP_ROAD = 'يصل مباني بالمدينة فلا يُهدم؛ انقله أو ارسم بديلًا أولًا';
const LINE_PICK_MAX = 0.3;
const LINE_PICK_BESIDE_HOMES = 0.12;
/** المستوى الذي تكتسب عنده بيوت الطين طوابق علوية / The level at which mud houses gain upper storeys */
const GROWN_LEVEL = 3;
/** عمق المدخل الخالي أمام البوابة الرئيسية وخلفها بالمربعات / How deep the clear approach is on each face of a main gate, in tiles */
const GATE_APPROACH = 4;
/** أبعد مسافة بالمربعات تلتقط عندها البوابة السور من الإصبع / How far from the finger a gate still snaps to the wall, in tiles */
const GATE_SNAP = 3;
/** دروب المستوطنة ضيقة متعرجة، ودروب القرية أوضح، وشوارع المدينة أعرض وأقوم / A settlement's tracks are narrow and winding, a village's clearer, a city's streets wider and straighter */
const roadLook = (level: number) => (level < GROWN_LEVEL ? { roadWidth: 0.17, roadSway: 0.13 } : level < 6 ? { roadWidth: 0.23, roadSway: 0.1 } : { roadWidth: 0.27, roadSway: 0.06 });
/** مدة ظهور أسماء المكامن بعد المسح / How long deposit names show after a survey */
const SURVEY_LABELS_MS = 10000;

/** مداخل البوابات الرئيسية: مربعات بلا نخيل، ودروب تعبرها، وزوايا البوابات / Main gate approaches: palm-free tiles, the tracks through them, and the gates' corners */
interface GateApproaches {
  clear: string[];
  track: string[];
  /** ذراعا كل درب مرتبان من البوابة إلى الخارج وإلى الداخل / Each track's two arms, ordered from the gate outward and inward */
  arms: string[][];
  corners: string[];
}

/** وضع التفاعل الحالي / Current interaction mode */
type Mode =
  | { kind: 'idle' }
  | { kind: 'place'; building: BuildingDef }
  | { kind: 'road'; building: BuildingDef }
  | { kind: 'bulldoze' }
  | { kind: 'move'; uid: string }
  /** نقل مجموعة من نوع واحد: تُختار بالضغط، ثم يُضغط مكانها / Moving a group of one kind: picked by tapping, then its place is tapped */
  | { kind: 'group'; uids: string[]; target: Tile | null }
  /** نقل قطع مرسومة على الحواف بالسحب / Moving pieces drawn on edges, by dragging */
  | { kind: 'line'; edges: string[]; name: string }
  /** بوابة رئيسية جديدة، أو نقل بوابة أضلاعها from / A new main gate, or moving the one whose edges are from */
  | { kind: 'gate'; building: BuildingDef; from: string[] }
  /** وضع شعلة بالضغط على موضعها، أو نقل شعلة قائمة / Place a torch by tapping its spot, or move an existing one */
  | { kind: 'torch'; building: BuildingDef; movingUid?: string };

/**
 * يشغّل اللعبة فوق مشهد وجلسة جاهزين
 * Runs the game on top of a ready scene and session
 */
export function startGame(root: HTMLElement, defs: GameDefinitions, world: World, game: GameScene, session: GameSession, worldChanged: boolean, place: Place | null = null): void {
  const byId = new Map(defs.buildings.map((b) => [b.id, b]));
  const terrainById = new Map(defs.terrain.map((t) => [t.id, t]));
  const depositTypeById = new Map(defs.deposits.map((d) => [d.id, d]));
  const resourceName = (id: string) => defs.resources.find((r) => r.id === id)?.name ?? id;
  const professionName = (id: string) => defs.professions.find((p) => p.id === id)?.name ?? id;
  const tileAt = (x: number, z: number) => world.tiles[z * world.settings.tilesX + x];
  const mobile = window.matchMedia(APP_CONFIG.mobileLayoutQuery);
  const governmentName = defs.world.governmentName || defs.world.capitalName;

  const hud = createHud(root, defs, { rotate: (d) => game.camera.rotate(d), zoom: (d) => game.camera.zoom(d) });
  const toast = new Toast(hud.toast);
  const ministries = new MinistriesPanel(hud.ministries, () => ({ defs, world, state: session.state, now: Date.now() }));
  const minimap = new Minimap(hud.minimap, world, (x, z) => game.camera.focus(x, z));
  const labels = new WorldLabels(hud.labels, (p) => game.project(p));
  const radial = new RadialMenu(hud.radial, (p) => game.project(p), () => mobile.matches);
  const borders = new TileSetOutline(game.scene, world, new Color3(0.9, 0.8, 0.5), 0.35);
  const allowed = new TileSetOutline(game.scene, world, new Color3(0.45, 0.95, 0.6), 0.45);
  // إطار ذهبي حول قطع الغابة الجاري / A gold outline around the forest being cleared
  const clearingOutline = new TileSetOutline(game.scene, world, new Color3(1, 0.82, 0.4), 0.5);
  // القطعة التي سيقطعها الأمر، تظهر عند الضغط على الغابة خارج الحدود / The parcel the command would clear, shown when tapping the forest past the border
  // مدى أبراج المراقبة عند وضع برج / The watch towers' reach while placing one
  const watchReach = new TileSetOutline(game.scene, world, new Color3(0.45, 0.8, 1), 0.4, 0.28);
  const parcelPreview = new TileSetOutline(game.scene, world, new Color3(1, 0.95, 0.7), 0.55);
  const forest = isForestMode(defs);
  const firstRadius = defs.stages[0]?.territoryRadius ?? 0;
  let seenClearings = new Set<string>();
  let seenFound = session.state.foundDeposits?.length ?? 0;
  // مواقع المبنى المختار: الأخضر مسموح والأحمر ممنوع / The chosen building's sites: green is allowed, red is not
  const openSites = new TileSetFill(game.scene, world, new Color3(0.2, 0.85, 0.35), 0.38, 0.1);
  const barredSites = new TileSetFill(game.scene, world, new Color3(0.9, 0.16, 0.12), 0.34, 0.1);
  // شبكة خضراء تظهر عند البناء والرسم، أو دائمًا بزر الشبكة / A green grid shown while building and drawing, or always via the grid button
  const grid = new GridLines(game.scene, world, new Color3(0.62, 1, 0.55), 0.3, 0.12);
  // طريق السور يلاصقه، فيراه كل من يرسم الطرق أو يمشي عليها في الموضع نفسه / The wall road hugs the wall, so all that draw or walk the roads see it in one place
  const roadLayout = new RoadLayout();
  const roadPreview = new GridLines(game.scene, world, new Color3(1, 0.85, 0.35), 1, 0.3, roadLayout);
  // القطع في موضعها الجديد قبل تأكيد النقل / Pieces in their new place before the move is confirmed
  const movePreview = new GridLines(game.scene, world, new Color3(0.4, 1, 0.5), 1, 0.32);
  // مواضع المباني في نموذج التخطيط، كل مجموعة بلونها / The buildings' places in a layout model, each group in its colour
  const planFills = Object.fromEntries(Object.entries(GROUPS).map(([group, { color }]) => [group, new TileSetFill(game.scene, world, Color3.FromHexString(color), 0.72, 0.16)])) as Record<Group, TileSetFill>;
  let planLabels: { name: string; x: number; z: number }[] = [];
  // موقع المركز الجديد: الأحمر للمجمع، والأصفر لما حوله / The new centre's site: red for the compound, yellow for its surroundings
  const centreFills = { core: new TileSetFill(game.scene, world, new Color3(0.95, 0.25, 0.2), 0.5, 0.2), around: new TileSetFill(game.scene, world, new Color3(1, 0.8, 0.25), 0.4, 0.18), fixed: new TileSetFill(game.scene, world, new Color3(0.55, 0.55, 0.58), 0.75, 0.22) };
  // المباني المختارة لنقل جماعي / The buildings chosen for a group move
  const groupPicked = new TileSetFill(game.scene, world, new Color3(1, 0.82, 0.2), 0.75, 0.22);
  let centreShown = '';
  /** خطة نقل مبانٍ معروضة، فلا يمسح التحديث الدوري مواقعها / A building move plan is shown, so the regular refresh does not wipe its places */
  let planning = false;
  // ما لا يصح نقله إلى موضعه يظهر بالأحمر / Pieces that cannot move to their place show in red
  const gateMarker = new GateMarker(game.scene, world);
  const barredPreview = new GridLines(game.scene, world, new Color3(1, 0.3, 0.25), 1, 0.34);
  // الطريق الترابي ترسمه خامة الأرض حين تتوفر / The dirt road is painted by the ground texture when available
  const roads = new RoadNetwork(game.scene, world, byId, game.dayNight.lights, roadLayout, game.ground ? new Set(['road', 'paved-road']) : new Set());
  const ringRoad = new RingRoad(game.scene, world, game.shadows);
  const lightPools = new LightPools(game.scene, game.dayNight.lights);
  const smoke = new Smoke(game.scene, world.settings.tileSize / TILE_METRES);
  const waterways = new Waterways(game.scene, world, defs, byId, game.shadows, roadLayout);
  const villageWall = new VillageWall(game.scene, world, byId, game.dayNight.lights, game.shadows);
  drawWater(game.scene, world, game.shadows);
  const models = new BuildingModels(
    game.scene, world, game.library, byId, game.shadows,
    (mesh, placed) => game.registerPickable(mesh, tileAt(placed.x, placed.z)),
    (mesh) => game.unregisterPickable(mesh),
  );
  // يوم المدينة: ساعة اللعبة تحرّك البوابة والسوقين والناس والقوافل، ولا تمس الاقتصاد / The city's day: the game hour moves the gate, both markets, people and caravans, and never touches the economy
  const cityDay = new CityDay(game.scene, world, defs, game.shadows, () => game.dayNight.dayFraction, {
    setGate: (open, wicket) => villageWall.setGate(open, wicket),
    setShops: (open) => models.setShops(open),
  });
  const people = new People(game.scene, world, game.maxPeople, game.shadows, cityDay, { headingOf: (uid) => models.headingOf(uid), lookouts: (x, z) => villageWall.lookouts(x, z), corners: () => villageWall.cornerTops });
  const animals = new Animals(game.scene, world, game.library, game.shadows, cityDay, (plan, where) => people.onRoute(plan, where));
  const wild = new WildAnimals(game.scene, world, game.shadows);
  const carts = new Carts(game.scene, world, game.library, game.shadows, roadLayout, cityDay);
  // أصوات المدينة الخافتة تتبع ما يظهر قرب الكاميرا / The city's quiet sounds follow what appears near the camera
  const sounds = new CitySounds(cityDay.hours, () => {
    const { target, radius } = game.camera.camera;
    const now = Date.now();
    const middle = (b: { x: number; z: number }) => ({ x: b.x + 0.5, z: b.z + 0.5 });
    const { buildings } = session.state;
    const trading = cityDay.shopsOpen ? buildings.filter((b) => b.buildingId === defs.world.marketBuilding && now >= b.completesAt).map(middle) : [];
    return {
      hour: cityDay.hour, focus: tileSpot(world, target), distance: radius / world.settings.tileSize,
      markets: [...cityDay.openStalls, ...trading], carts: carts.moving.map((p) => tileSpot(world, p)), flocks: animals.places,
      sites: buildings.filter((b) => now < b.completesAt || (b.upgradeCompletesAt ?? 0) > now).map(middle).concat(wallWorks(session.state, now).map((w) => ({ x: (w.from.x + w.to.x) / 2, z: (w.from.z + w.to.z) / 2 }))),
      gate: cityDay.gate ? { at: cityDay.gate.opening, open: cityDay.gateState.open } : null,
      mosques: mosquesOf(session.state, defs, now).map(middle), prayers: cityDay.prayers,
    };
  });
  /** زر الصوت يُظهر حاله / The sound button shows its state */
  const showSound = (on: boolean): void =>
    root.querySelectorAll('[data-action="toggle-sound"]').forEach((b) => {
      b.setAttribute('aria-pressed', String(!on));
      b.innerHTML = icon(on ? 'sound' : 'mute');
    });
  showSound(sounds.on);
  const nature = game.nature;
  const ghost = new GhostPreview(game.scene, world, game.library);
  const confirm = new ConfirmBar(hud.confirm, (p) => game.project(p));
  /** عصر الدولة البصري من مرحلتها الحالية / The nation's visual era from its current stage */
  const stageEra = () => eraOf(stageById(defs, session.state.stage).order);
  /**
   * عصر شكل المبنى من طراز مستواه (خشبي أو حجري)، والمدينة حديثة دائمًا؛ وبلا مستويات (خادم أقدم) يتبع المرحلة
   * A building's era from its level's look (wood or stone), the city always modern; without levels (older server) it follows the stage
   */
  const levelEra = (level: number): Era => {
    const stage = stageEra();
    const style = levelRow(defs, level).style;
    return stage === 'modern' || !style ? stage : style === 'stone' ? 'transitional' : level >= GROWN_LEVEL ? 'settled' : 'primitive';
  };
  /** المبنى الجديد يبدأ بالمستوى الأول / A new building starts at level 1 */
  const era = () => levelEra(1);
  const thumbnails = new Thumbnails(game.scene, game.library, world.settings.tileSize);
  const buildBar = new BuildBar(hud.buildBar, defs, (b) => pickBuilding(b), (style) => thumbnails.get(style, era()));
  // على الجوال: فتح فئة بناء يغلق لوحات الشريط السفلي، وفتح إحداها يطوي بطاقات البناء
  // On phones: opening a build category closes the dock panels, and opening one of them folds the build cards
  hud.buildBar.addEventListener('click', (e) => (e.target as HTMLElement).closest('[data-cat]') && (toggleDockPanel(root, ''), radial.close()));
  root.addEventListener('click', (e) => (e.target as HTMLElement).closest('[data-action="dock"]') && buildBar.setOpen(false));
  // لوحة داخل المبنى وأوامرها / The inside-the-building panel and its commands
  const panel = new BuildingPanel(
    hud.buildingPanel,
    () => ({ defs, world, state: session.state, now: Date.now() }),
    (def) => thumbnails.get(styleOf(def), era()),
    {
      upgrade: () => {
        const result = session.upgrade(Date.now());
        if (result.ok) refresh(true);
        return result;
      },
      upgradeBuilding: (uid) => {
        const result = session.upgradeBuilding(uid, Date.now());
        if (result.ok) {
          refresh(true);
          toast.show('بدأت ترقية المبنى؛ يبقى يعمل بمستواه الحالي حتى تكتمل');
        }
        return result;
      },
      trade: (resourceId, amount, side) => {
        const result = session.trade(resourceId, amount, side, Date.now());
        if (result.ok) refresh(true);
        return result;
      },
      train: (profession) => {
        const result = session.train(profession, Date.now());
        if (result.ok) refresh(true);
        return result;
      },
      recruit: (type) => {
        const result = session.recruit(type, Date.now());
        if (result.ok) refresh(true);
        return result;
      },
      hunt: (id) => {
        const result = session.hunt(id, Date.now());
        if (result.ok) refresh(true);
        return result;
      },
      raidRule: (rule) => {
        session.setRaidRule(rule);
        refresh(true);
      },
      strengthen: () => {
        const result = session.strengthen(Date.now());
        if (result.ok) refresh(true);
        return result;
      },
      volunteer: (change) => {
        const result = session.volunteer(change, Date.now());
        if (result.ok) refresh(true);
        return result;
      },
      show: (x, z) => {
        const at = game.tileAnchor({ x, z });
        game.camera.focus(at.x, at.z);
      },
      release: (profession) => {
        session.releaseTrained(profession, Date.now());
        refresh(true);
      },
      plan: (layout) => session.planCity(layout, Date.now()),
      previewLayout: (layout) => previewLayout(layout),
      groupSize: (uid) => {
        const kind = sameKind(session.state, uid);
        const def = byId.get(kind[0]?.buildingId ?? '');
        return def && !fixedReason(def) ? kind.length : 0;
      },
      moveGroup: (uid) => {
        setMode({ kind: 'group', uids: [uid], target: null });
        showGroup();
      },
      clearCentre: () => clearCentre(),
      moveCentre: () => previewCentreMove(),
      centre: () => ({ suggested: session.suggestedCentre(), reserved: !!session.state.centreSite, occupied: onCentreSite(session.state, defs).movable.length }),
      previewCentre: () => previewCentre(),
      releaseCentre: () => {
        session.reserveCentre();
        toast.show('أُلغي حجز موقع المركز');
        refresh(true);
      },
      move: (uid) => {
        const def = byId.get(session.state.buildings.find((b) => b.uid === uid)?.buildingId ?? '');
        if (!def) return;
        const price = costText(costShare(def.cost, movePercent(defs, session.state, Date.now())));
        setMode({ kind: 'move', uid });
        toast.show(`اختر موقعًا جديدًا لـ${def.name} من المربعات الخضراء${price ? ` · تكلفة النقل ${price}` : ''}`, 5000);
      },
      demolish: (uid) => {
        const def = byId.get(session.state.buildings.find((b) => b.uid === uid)?.buildingId ?? '');
        session.demolish(uid, Date.now());
        game.highlight(null);
        refresh(true);
        toast.show(`هُدم ${def?.name ?? ''} واسترددت ${formatNumber(defs.world.demolishRefundPercent)}٪ من تكلفته`);
      },
    },
    () => game.highlight(null),
  );
  const tools = new ToolDrawer(
    hud.toolNav, hud.drawer, () => ({ defs, world, state: session.state, now: Date.now() }),
    (x, z) => {
      const p = game.tileAnchor({ x, z });
      game.camera.focus(p.x, p.z);
    },
    (expanded) => root.classList.toggle('map-expanded', expanded),
  );

  const travel = mountTravel(root, defs, game, session, toast, place);
  const raidAlert = new RaidAlert(root.appendChild(document.createElement('div')), () => ({ defs, state: session.state, now: Date.now() }), (plan) => {
    const result = session.planRaid(plan, Date.now());
    if (result.ok) refresh(true);
    return result;
  });
  /** زيارة قرية لم تنضم: مشاهدة بلا أوامر / Visiting a village that has not joined: looking, with no orders */
  const visiting = !!place && !place.joined;

  let cityCovered = false;
  const council = mountCouncil(root, defs, world, game, session, {
    covered: (on) => {
      cityCovered = on;
      if (on) toast.hold(true);
    },
    pickBuilding: (b) => pickBuilding(b),
    clear: () => {
      setMode({ kind: 'idle' });
      closeSelection();
      buildBar.setOpen(false);
      toggleDockPanel(root, '');
    },
    picture: (def) => thumbnails.get(styleOf(def), era()),
    changed: () => refresh(true),
  }, !visiting);

  let mode: Mode = { kind: 'idle' };
  let gridAlways = false;
  // أسماء المكامن تظهر عند الحاجة فقط حتى تبقى الشاشة هادئة / Deposit names show only when needed, keeping the screen calm
  let depositsAlways = false;
  let depositsUntil = 0;
  const showDeposits = (now: number) => depositsAlways || now < depositsUntil || (mode.kind === 'place' && !!mode.building.requiresDeposit);
  grid.setVisible(false);
  let selected: Tile | null = null;

  const labelAbove = (x: number, z: number, lift: number) => {
    const p = game.tileAnchor({ x, z });
    p.y += world.settings.tileSize * lift;
    return p;
  };
  /** الغنى نسبةً مئوية: 1.25 ← ١٢٥٪ / Richness as a percentage: 1.25 → 125% */
  const richText = (r: number) => `${formatNumber(Math.round(r * 100))}٪`;
  const costText = (cost: Record<string, number>) => Object.entries(cost).map(([id, n]) => `${formatNumber(n)} ${resourceName(id)}`).join('، ');

  // ===== مبنى الحكم: أول مبنى في القرية، يكبر مع كل مرحلة / Government building: the village's first building, growing each stage =====
  let settlementTile = tileAt(session.state.settlement.x, session.state.settlement.z);
  let settlement: { root: TransformNode; meshes: AbstractMesh[] } | null = null;
  let settlementKey = '';
  const compoundTiles = 2 * (session.state.settlement.radius ?? 0) + 1;
  function syncSettlement(): void {
    const { stage } = session.state;
    const level = governmentLevelOf(defs, session.state);
    const key = `${stage}|${level}|${settlementTile.x},${settlementTile.z}`;
    if (key === settlementKey) return;
    const [oldStage, oldLevel] = settlementKey.split('|');
    const announce = !settlementKey ? '' : oldStage !== stage ? 'stage' : Number(oldLevel) !== level ? 'level' : '';
    settlementKey = key;
    const look = compoundLook(level, ['transitional', 'modern'].includes(levelEra(level)), compoundTiles, stageById(defs, stage).order);
    void createSettlementModel(game.library, game.scene, game.tileAnchor(settlementTile), world.settings.tileSize, look, game.shadows).then((next) => {
      if (settlement) {
        for (const m of settlement.meshes) game.unregisterPickable(m);
        settlement.root.dispose();
      }
      settlement = next;
      for (const m of next.meshes) {
        m.isPickable = true;
        game.registerPickable(m, settlementTile);
      }
    });
    if (announce === 'stage') toast.show(`أصبحت ${defs.world.capitalName} ${stageById(defs, stage).name}! فُتحت مبانٍ جديدة وتوسعت الحدود`, 6000);
    else if (announce === 'level') {
      const row = governmentLevel(defs, session.state);
      // حين لا يرتفع حد المباني يُذكر وصف المستوى / When the buildings' cap does not rise, the level's description is told instead
      const raised = row.maxBuildingLevel > (defs.governmentLevels[level - 2]?.maxBuildingLevel ?? 0);
      toast.show(`ارتقى ${governmentName} إلى «${row.name}»؛ ${raised ? `يمكن ترقية المباني حتى المستوى ${formatNumber(row.maxBuildingLevel)}` : row.description}`, 6000);
    }
  }

  // مربعات مجمع الحكم، وبلاطه وحدائقه على الأرض (بإحداثيات المربعات؛ المجمع مدار نصف دورة)
  // The compound's tiles, and its paving and gardens on the ground (in tile coordinates; the compound is turned half a turn)
  const compoundRadius = session.state.settlement.radius ?? 0;
  let compoundKeys = compoundAt(settlementTile, compoundRadius);
  const groundOfCompound = (): { paving?: { x0: number; z0: number; x1: number; z1: number }[] } => {
    if (compoundTiles <= 1) return {};
    const cx = settlementTile.x + 0.5;
    const cz = settlementTile.z + 0.5;
    const half = compoundTiles / 2 - 0.06;
    const flip = (b: { x0: number; z0: number; x1: number; z1: number }) => ({
      x0: cx - b.x1 / TILE_METRES, x1: cx - b.x0 / TILE_METRES, z0: cz - b.z1 / TILE_METRES, z1: cz - b.z0 / TILE_METRES,
    });
    // ممر مرصوف من مدخل السور إلى الطريق الرئيسي / A paved path from the wall's entrance out to the main road
    const gate = cx - COMPOUND_ENTRANCE_X / TILE_METRES;
    return { paving: [flip(compoundPlaza((compoundTiles * TILE_METRES) / 2)), { x0: gate - 0.14, z0: cz - half - 0.12, x1: gate + 0.14, z1: cz - half }] };
  };
  let compoundGround = groundOfCompound();

  // الساحة أمام المجمع: المربعات الثلاثة التي يصب فيها الشارع الرئيسي، ترابية في القرية ومرصوفة في البلدة
  // The square before the compound: the three tiles the main street opens into, dirt in the village and paved in the town
  let front = settlementTile.z - Math.floor(compoundTiles / 2);
  const squareOfCompound = () => (compoundTiles > 1 ? [-1, 0, 1].map((dx) => tileKey(settlementTile.x + dx, front - 1)) : []);
  let squareKeys = squareOfCompound();
  /** يتبع المشهد القصر إلى موضعه: مجسمه وأرضه وساحته / The scene follows the palace to its place: its model, ground and square */
  function followCentre(): void {
    const { x, z } = session.state.settlement;
    if (x === settlementTile.x && z === settlementTile.z) return;
    settlementTile = tileAt(x, z);
    front = z - Math.floor(compoundTiles / 2);
    compoundKeys = compoundAt(settlementTile, compoundRadius);
    compoundGround = groundOfCompound();
    squareKeys = squareOfCompound();
  }
  const forecourt = (level: number) => (compoundTiles > 1 ? { square: { x0: settlementTile.x - (level < GROWN_LEVEL ? 0.6 : 0.95), x1: settlementTile.x + (level < GROWN_LEVEL ? 1.6 : 1.95), z0: front - 0.95, z1: front + 0.1 } } : {});
  const pavedForecourt = (level: number) => (compoundTiles > 1 && ['transitional', 'modern'].includes(levelEra(level)) ? [{ x0: settlementTile.x - 0.7, x1: settlementTile.x + 1.7, z0: front - 0.8, z1: front }] : []);

  /** حدود الدولة في العالم مع هامش مربعين، لتبقى الكاميرا حولها / The nation's world bounds plus two tiles, keeping the camera around it */
  function territoryArea(territory: string[]): { minX: number; maxX: number; minZ: number; maxZ: number } {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const k of territory) {
      const [x, z] = k.split(',').map(Number);
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    }
    const a = game.tileAnchor({ x: minX - 2, z: minZ - 2 });
    const b = game.tileAnchor({ x: maxX + 2, z: maxZ + 2 });
    return { minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z) };
  }

  // ===== الأوضاع / Modes =====

  /** خط الحدود يظهر أثناء البناء والرسم ومع الشبكة، فلا يغطي الطريق الدائري في غيرها / The border line shows while building, drawing or with the grid on, so it never lies over the ring road otherwise */
  function showBorders(): void {
    if (gridAlways || mode.kind !== 'idle' || !isWallSpaced(defs)) borders.show(session.state.territory);
    else borders.clear();
  }

  /** شبكة الدولة، ومعها المربع الذي حولها عند رسم السور لأنه يُبنى على طرفه / The nation's grid, plus the tile around it while drawing a wall, which stands on its far side */
  function showGrid(): void {
    const { territory } = session.state;
    grid.showTiles((mode.kind === 'line' || (mode.kind === 'road' && isRampart(mode.building))) && isWallSpaced(defs) ? [...wallReach(territory)] : territory);
  }

  function setMode(next: Mode): void {
    mode = next;
    showGrid();
    showBorders();
    grid.setVisible(gridAlways || next.kind !== 'idle');
    buildBar.setArmed(next.kind === 'place' || next.kind === 'road' || next.kind === 'torch' || next.kind === 'gate' ? next.building.id : null);
    roadPreview.clear();
    barredPreview.clear();
    movePreview.clear();
    gateMarker.show([], true);
    for (const fill of [...Object.values(planFills), ...Object.values(centreFills), groupPicked]) fill.clear();
    planLabels = [];
    clearPreview();
    planning = next.kind === 'group';
    game.setTileDrag(next.kind === 'road' ? gridDrawing(next.building) : next.kind === 'bulldoze' ? gridDrawing(null) : next.kind === 'line' ? lineDragging(next.edges, next.name) : next.kind === 'gate' ? gateDrawing(next.from) : null);
    refreshAllowed();
  }

  /** أرض الدولة للمبنى المختار أو المنقول: الأخضر موقعه، والأحمر ممنوع عليه / The nation's land for the chosen or moving building: green is its site, red is barred */
  function refreshAllowed(): void {
    // خطة نقل المباني ترسم مواقعها بنفسها / A building move plan draws its own places
    if (planning) return;
    const now = Date.now();
    const state = session.state;
    const current = mode;
    const uid = current.kind === 'move' ? current.uid : undefined;
    const def = current.kind === 'place' ? current.building : byId.get(state.buildings.find((b) => b.uid === uid)?.buildingId ?? '');
    const sites = def ? buildSites(defs, world, state, def, now, uid) : { open: [], barred: [] };
    openSites.show(sites.open);
    barredSites.show(sites.barred);
    allowed.show(sites.open);
    showWatchReach(def);
  }

  /** مدى الأبراج القائمة ومعها البرج الذي يُعاين؛ ويختفي مع غيرها من المباني / The standing towers' reach plus the previewed one; hidden for any other building */
  function showWatchReach(def?: BuildingDef, tile?: Tile, movingUid?: string): void {
    if (!isWatchTower(def)) return watchReach.clear();
    const standing = session.state.buildings.filter((b) => isWatchTower(byId.get(b.buildingId)) && b.uid !== movingUid);
    watchReach.show([...new Set([...standing, ...(tile ? [tile] : [])].flatMap((t) => reachTiles(defs, t)))]);
  }

  /** اختيار بطاقة: طريق للرسم، أو مبنى يُعاين على المربع المحدد أو ينتظر مربعًا / Card pick: a road to draw, or a building */
  function pickBuilding(b: BuildingDef): void {
    if ((mode.kind === 'place' || mode.kind === 'road' || mode.kind === 'torch' || mode.kind === 'gate') && mode.building.id === b.id) return setMode({ kind: 'idle' });
    closeSelection();
    if (isTorch(b)) {
      setMode({ kind: 'torch', building: b });
      toast.show(`اضغط على أي موضع داخل القرية لوضع ${b.name}، ثم أكّد بعلامة ✓؛ والضغط على شعلة قائمة ينقلها أو يزيلها`, 6000);
      return;
    }
    if (isCanal(b)) {
      setMode({ kind: 'road', building: b });
      toast.show(`اسحب على خطوط الشبكة من البئر نحو المزارع لشق ${b.name}؛ المزرعة التي تمسها قناة متصلة بالماء تُنتج أسرع`, 7000);
      return;
    }
    if (b.model === 'gate') {
      setMode({ kind: 'gate', building: b, from: [] });
      toast.show(`اضغط على السور حيث تريد ${b.name}، ثم أكّد. لكل جهة بوابة رئيسية واحدة، ويُرصف طريق يصلها بالمركز`, 7000);
      return;
    }
    if (isRoad(b) || isWall(b)) {
      setMode({ kind: 'road', building: b });
      toast.show(`اسحب على خطوط الشبكة لتخطيط ${b.name} من حول ${governmentName} أو من طريق قائم، ثم أكّد بعلامة ✓`, 6000);
      return;
    }
    const target = selected;
    setMode({ kind: 'place', building: b });
    if (target && session.state.territory.includes(tileKey(target.x, target.z)) && !buildingAt(session.state, target.x, target.z)) return previewBuild(b, target);
    const hint = b.requiresDeposit ? ` على ${defs.deposits.find((d) => d.resourceId === b.requiresDeposit)?.name ?? 'مكمن'} مكتشف` : '';
    if (!buildSites(defs, world, session.state, b, Date.now()).open.length) return toast.show(`لا موقع خالٍ يناسب ${b.name}${hint}؛ اقطع قطعة غابة لتوسيع الأرض`, 6000);
    toast.show(`الأخضر مواقع ${b.name}${hint}، والأحمر ممنوع. اختر مربعًا أخضر ثم أكّد بعلامة ✓`, 5000);
  }

  /** معاينة المبنى على المربع مع شريط تأكيد / Preview the building on the tile with a confirmation bar */
  function previewBuild(b: BuildingDef, tile: Tile): void {
    const now = Date.now();
    // المبنى يحصل على طريق تلقائي من أقرب نقطة في الشبكة: لازم لما يحتاج طريقًا، وفرع قصير اختياري لغيره (لا للزينة)
    // A building gets an automatic road from the nearest network point: required where a road is needed, an optional short branch otherwise (not for decor)
    const decor = PAVING_MODELS.has(b.model) || DECOR_MODELS.has(b.model);
    const road = b.requiresRoad || !decor ? availableRoad() : undefined;
    const found = road ? autoRoadPath(defs, world, session.state, road, tile, now) : [];
    const path = !b.requiresRoad && found && found.length > BRANCH_MAX ? [] : found;
    const funds = session.stateFor(b);
    const planned = road && path?.length ? placeRoadPath(funds, defs, world, road, path, now, () => 'preview') : null;
    const autoRoad = planned && !planned.stoppedBy ? path! : [];
    const roadCost = road ? Object.fromEntries(Object.entries(road.cost).map(([id, n]) => [id, n * (planned?.placed ?? 0)])) : {};
    const placing = checkPlacement(defs, world, autoRoad.length ? planned!.state : funds, b, tile, now);
    const check = placing.ok ? checkSite(defs, world, funds, b, tile, now, formatNumber) : placing;
    roadPreview.showEdges(autoRoad, new Color3(1, 0.85, 0.35));
    ghost.show(partsFor(styleOf(b), `preview-${b.id}`, era()), tile, check.ok ? 'ok' : 'bad');
    showWatchReach(b, tile);
    const roadText = autoRoad.length ? ` · طريق تلقائي ${formatNumber(planned!.placed)} قطعة (${costText(roadCost)})` : '';
    const detail = check.ok ? `${formatDuration(b.buildSeconds)} · ${costText(b.cost)}${roadText}` : (planned?.stoppedBy ?? check.reason);
    toast.hide();
    confirm.show(labelAbove(tile.x, tile.z, 0.6), b.name, detail, check.ok, () => tryBuild(b, tile, autoRoad), clearPreview);
  }

  function clearPreview(): void {
    ghost.hide();
    confirm.hide();
    roadPreview.clear();
  }

  function tryBuild(b: BuildingDef, tile: Tile, autoRoad: string[] = []): void {
    const now = Date.now();
    const road = availableRoad();
    if (autoRoad.length && road) session.placeRoad(road, autoRoad, now);
    const result = session.place(b, tile, now);
    if (!result.ok) return toast.show(result.reason);
    roadPreview.clear();
    const note = autoRoad.length ? ' مع طريقه؛ عدّله بأداة الطرق أو الجرافة متى شئت' : '';
    toast.show(`بدأ بناء ${b.name} · ${formatDuration(b.buildSeconds)}${note}`, autoRoad.length ? 6000 : 3500);
    setMode({ kind: 'idle' });
    refresh(true);
  }

  /**
   * السحب على خطوط الشبكة من زاوية إلى زاوية: يرسم طريقًا (road) أو يحدد طرقًا للهدم (null)، ثم ينتظر التأكيد
   * Drag along grid lines corner to corner: lays a road (road) or marks roads to remove (null), then waits for confirmation
   */
  function gridDrawing(road: BuildingDef | null) {
    let corners: { x: number; z: number }[] = [];
    // السور والبوابة يُرسمان بنفس الأداة لكن بقواعدهما / Walls and gates use the same tool with their own rules
    const wall = !!road && isWall(road);
    const edges = () => {
      const all = pathEdges(corners);
      return road ? all : wholeGates(session.state, defs, all.filter((e) => roadAt(session.state, e) || wallAt(session.state, e)));
    };
    const show = () => roadPreview.showEdges(edges(), road ? new Color3(1, 0.85, 0.35) : new Color3(1, 0.35, 0.3));
    const reset = () => {
      corners = [];
      movePreview.clear();
      roadPreview.clear();
      confirm.hide();
    };
    return {
      // الطريق والهدم يتبعان الطريق حيث يظهر، والسور يتبع الشبكة / Roads and bulldozing follow the road where it appears; walls follow the grid
      ...(wall ? {} : { snap: (at: PathPoint) => roadLayout.nearest(at) }),
      start(at: DragPoint) {
        confirm.hide();
        // السحب من أحد طرفي المسار المعروض يعدّله من ذلك الطرف، وإلا يبدأ مسارًا جديدًا
        // Dragging from either end of the shown path adjusts it from that end; otherwise a new path starts
        const at1 = (p?: { x: number; z: number }) => !!p && Math.abs(p.x - at.corner.x) + Math.abs(p.z - at.corner.z) <= 1;
        if (corners.length > 1 && at1(corners[0])) corners.reverse();
        else if (!(corners.length > 1 && at1(corners[corners.length - 1]))) corners = [at.corner];
        show();
      },
      move(at: DragPoint) {
        for (const p of cornerPath(corners[corners.length - 1], at.corner).slice(1)) {
          // الرجوع على المسار يمحو آخر خطوة / Stepping back onto the path erases the last step
          const back = corners.length > 1 && corners[corners.length - 2].x === p.x && corners[corners.length - 2].z === p.z;
          if (back) corners.pop();
          else if (!corners.some((q) => q.x === p.x && q.z === p.z)) corners.push(p);
        }
        show();
      },
      // عند الإفلات تبقى المعاينة وينتظر التأكيد / On release the preview stays and waits for confirmation
      end() {
        const list = edges();
        if (!corners.length) return;
        const hint = 'اسحب من طرف المسار لتعديله، أو ارسم مسارًا جديدًا';
        if (!road) {
          // الطريق المتصل بمبنى يبقى ويظهر بالأخضر، وما سواه يُهدم / A road joined to a building stays and shows in green; the rest is demolished
          const needed = session.neededRoads(list, Date.now());
          movePreview.showEdges(needed);
          const count = list.length - needed.length;
          const text = !list.length ? 'لا طرق ولا أسوار في هذا المسار' : count ? `${formatNumber(count)} قطعة طريق أو سور` : KEEP_ROAD;
          return confirm.show(null, 'هدم', text, count > 0, () => {
            const { removed } = session.demolishRoads(list, Date.now());
            toast.show(`أُزيلت ${formatNumber(removed)} قطعة واسترددت ${formatNumber(defs.world.demolishRefundPercent)}٪ من تكلفتها`);
            reset();
            refresh(true);
          }, reset, hint, count && needed.length ? `تبقى ${formatNumber(needed.length)} قطعة لأنها تصل مباني بالمدينة` : '');
        }
        const dry = wall
          ? placeWallPath(session.state, defs, world, road, list, Date.now(), () => 'preview')
          : placeRoadPath(session.state, defs, world, road, list, Date.now(), () => 'preview');
        const total = Object.fromEntries(Object.entries(road.cost).map(([id, n]) => [id, n * dry.placed]));
        const detail = dry.placed
          ? `${formatNumber(dry.placed)} قطعة · ${costText(total)}${dry.stoppedBy ? ` · يتوقف: ${dry.stoppedBy}` : ''}`
          : (dry.stoppedBy ?? 'لا قطع جديدة في هذا المسار');
        confirm.show(null, road.name, detail, dry.placed > 0, () => {
          const result = wall ? session.placeWall(road, list, Date.now()) : session.placeRoad(road, list, Date.now());
          if (result.placed) toast.show(`بدأ بناء ${formatNumber(result.placed)} قطعة ${road.name}`);
          else if (result.stoppedBy) toast.show(result.stoppedBy);
          reset();
          refresh(true);
        }, reset, hint);
      },
    };
  }

  /**
   * بوابة رئيسية بالضغط على السور أو السحب عليه: ضلعاها بالأخضر أو الأحمر، ومحورها بالأصفر، والثمن قبل التأكيد
   * A main gate by tapping or dragging on the wall: its two edges in green or red, its axis in yellow, and the price before confirming
   */
  function gateDrawing(from: string[]) {
    // أقرب موضع يصلح على السور إلى الإصبع / The nearest suitable place on the wall to the finger
    const spots = gateSpots(session.state, defs);
    let last: { x: number; z: number } | null = null;
    const away = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
    const show = (at: DragPoint) => {
      const near = spots.map((s) => ({ s, d: away(s, at.corner) })).sort((a, b) => a.d - b.d)[0];
      const corner = near && near.d <= GATE_SNAP ? near.s : at.corner;
      // تُحسب الخطة مرة لكل موضع، لا مع كل حركة للإصبع / The plan is worked out once per place, not on every finger move
      if (last?.x === corner.x && last.z === corner.z) return;
      last = corner;
      previewGate(corner, from);
    };
    gateMarker.show(from, true);
    return { start: show, move: show, end() {} };
  }

  function previewGate(corner: { x: number; z: number }, from: string[]): void {
    const plan = session.planGate(corner, Date.now(), from);
    gateMarker.show(plan.edges, plan.ok);
    roadPreview.showEdges(plan.axis);
    const detail = [plan.axis.length ? `طريق ${formatNumber(plan.axis.length)} قطعة لوصلها` : 'موصولة بالمركز بطريق قائم', costText(plan.cost) || 'مجانًا'].join(' · ');
    confirm.show(null, `${from.length ? 'نقل البوابة إلى الجهة' : 'بوابة الجهة'} ${SIDE_NAMES[plan.side]}`, plan.ok ? detail : plan.reason, plan.ok, () => {
      const result = session.placeGate(corner, Date.now(), from);
      toast.show(result.ok ? `${from.length ? 'نُقلت البوابة إلى' : 'بوابة رئيسية في'} الجهة ${SIDE_NAMES[plan.side]}` : result.reason);
      if (result.ok) setMode({ kind: 'idle' });
      refresh(true);
    }, () => setMode({ kind: 'idle' }), 'اضغط موضعًا آخر على السور لتغييرها. لا يتغير شيء قبل التأكيد');
  }

  // ===== التحديد والأوامر / Selection and commands =====

  game.onTileClick((tile, at, sight) => {
    if (council.looking) return;
    if (visiting) {
      const seen = byId.get(buildingAt(session.state, tile.x, tile.z)?.buildingId ?? '');
      return void (seen && toast.show(seen.name));
    }
    if (mode.kind === 'torch') return previewTorch(mode.building, at, mode.movingUid);
    if (mode.kind === 'place') return previewBuild(mode.building, tile);
    if (mode.kind === 'move') return previewMove(mode.uid, tile);
    if (mode.kind === 'group') return pickForGroup(tile);
    if (mode.kind === 'road' || mode.kind === 'bulldoze' || mode.kind === 'line' || mode.kind === 'gate') return;
    // السور يُختار من أي جزء يراه اللاعب منه، لا من أسفله فقط / A wall is picked by any part the player sees, not only its foot
    const seen = villageWall.pick(sight);
    const busy = !!buildingAt(session.state, tile.x, tile.z) || isSettlementTile(session.state, tile.x, tile.z);
    const piece = session.state.walls.find((w) => w.edge === seen) ?? lineNear(session.state, at, busy ? LINE_PICK_BESIDE_HOMES : fingerReach(), (x, z) => roadLayout.shown(x, z));
    selected = tile;
    game.highlight(piece ? null : tile);
    parcelPreview.clear();
    // الضغط قرب شعلة يفتح أوامرها: نقل أو إزالة / Tapping near a torch opens its commands: move or remove
    const lit = torchNear(session.state, at, TORCH_PICK_TILES);
    if (lit) return openTorch(lit.uid);
    // الضغط على أي قطعة مرسومة (سور أو طريق أو قناة أو جدول) يفتح أوامرها / Tapping any drawn piece (wall, road, canal or stream) opens its commands
    if (piece) {
      const [[ax, az], [bx, bz]] = edgeCorners(piece.edge);
      return openLine(piece.edge, { x: (ax + bx) / 2, z: (az + bz) / 2 });
    }
    // الضغط على مبنى يدخل إليه: تقترب الكاميرا وتفتح لوحته؛ والمربع الفارغ يفتح القائمة الدائرية
    // Tapping a building enters it: the camera closes in and its panel opens; an empty tile opens the radial menu
    const placed = buildingAt(session.state, tile.x, tile.z);
    if (isSettlementTile(session.state, tile.x, tile.z) || placed) {
      radial.close();
      const at = game.tileAnchor(tile);
      game.camera.focus(at.x, at.z);
      game.camera.camera.radius = Math.min(game.camera.camera.radius, world.settings.tileSize * 9);
      panel.open(placed ? { kind: 'building', uid: placed.uid } : { kind: 'government' });
      return;
    }
    panel.close();
    // خارج الحدود مع الغابة المحيطة: إطار القطعة 3 × 3 التي ستُقطع / Past the border with the surrounding forest: the 3 × 3 parcel to be cleared
    if (forest && !session.state.territory.includes(tileKey(tile.x, tile.z))) {
      parcelPreview.show(clearingParcel(defs, world, session.state, tile).map((t) => tileKey(t.x, t.z)).filter((k) => !session.state.territory.includes(k)));
    }
    radial.open(game.tileAnchor(tile), describe(tile), (cmd) => runCommand(cmd, tile));
  });

  /** مدى اختيار القطع بالإصبع بالمربعات، يتسع مع ابتعاد الكاميرا / How near a finger picks pieces, in tiles, widening as the camera moves away */
  function fingerReach(): number {
    const { radius, fov } = game.camera.camera;
    const tilesPerPixel = (2 * radius * Math.tan(fov / 2)) / window.innerHeight / world.settings.tileSize;
    return Math.min(LINE_PICK_MAX, Math.max(WALL_PICK_TILES, tilesPerPixel * FINGER_PX));
  }

  /** موضع نقطة حرة فوق الأرض / A free point's spot above the ground */
  const pointAbove = (p: { x: number; z: number }, lift: number) => {
    const v = game.tileAnchor({ x: p.x - 0.5, z: p.z - 0.5 });
    v.y += world.settings.tileSize * lift;
    return v;
  };

  /** معاينة وضع شعلة (أو نقلها) في النقطة مع شريط التأكيد / Preview placing (or moving) a torch at the point with the confirm bar */
  function previewTorch(torch: BuildingDef, at: { x: number; z: number }, movingUid?: string): void {
    const check = checkTorch(defs, session.state, torch, at, Date.now(), movingUid);
    const detail = check.ok ? (movingUid ? 'نقل بلا تكلفة' : `${formatDuration(torch.buildSeconds)} · ${costText(torch.cost)}`) : check.reason;
    toast.hide();
    confirm.show(pointAbove(at, 0.45), movingUid ? `نقل ${torch.name}` : torch.name, detail, check.ok, () => {
      const result = session.placeTorch(torch, at, Date.now(), movingUid);
      if (!result.ok) return toast.show(result.reason);
      confirm.hide();
      toast.show(movingUid ? `نُقلت ${torch.name}` : `وُضعت ${torch.name}؛ اضغط موضعًا آخر لشعلة جديدة`);
      // بعد النقل يعود الوضع العادي، وبعد الوضع يبقى لشعلات أخرى / After a move the normal mode returns; after placing it stays for more
      if (movingUid) setMode({ kind: 'idle' });
      refresh(true);
    }, () => confirm.hide());
  }

  /**
   * أوامر أي قطعة مرسومة على الحواف (سور أو بوابة أو طريق أو قناة أو جدول): نقلها أو إزالتها، وحدها أو مع خطها المستقيم
   * The commands of any piece drawn on edges (wall, gate, road, canal or stream): move or remove it, alone or with its straight line
   */
  function openLine(edge: string, at: { x: number; z: number }): void {
    const { state } = session;
    const piece = wallAt(state, edge) ?? roadAt(state, edge);
    const def = piece && byId.get(piece.buildingId);
    if (!piece || !def) return;
    const line = wallLine(state, defs, edge);
    const rampart = isRampart(def);
    const other = rampart ? defs.buildings.find((b) => b.model === (def.model === 'gate' ? 'wall' : 'gate')) : undefined;
    const many = line.length > 1;
    // البوابة وحدة واحدة: تُنقل على السور وتُزال كاملة / A gate is one unit: it moves along the wall and is removed whole
    const gate = def.model === 'gate';
    const whole = wholeGates(state, defs, [edge]);
    // الطريق الذي يصل مبنى أو بوابة لا يُعرض هدمه، ويُنقل مع بديل / A road joining a building or gate is never offered for demolition; it moves with an alternative
    const needed = new Set(session.neededRoads(line, Date.now()));
    const stays = needed.has(edge) || session.neededRoads([edge], Date.now()).length > 0;
    const removable = line.length - needed.size;
    const commands: ContextCommand[] = [
      ...(many ? [{ id: 'line-move', name: `نقل الخط (${formatNumber(line.length)})`, icon: 'move' }] : []),
      ...(gate ? (whole.length > 1 ? [{ id: 'gate-move', name: 'نقل البوابة', icon: 'move' }] : []) : [{ id: 'piece-move', name: many ? 'نقل القطعة' : 'نقل', icon: 'move' }]),
      ...(stays ? [] : [{ id: 'piece-remove', name: gate ? 'إزالة البوابة' : many ? 'إزالة القطعة' : 'إزالة', icon: 'demolish' }]),
      ...(many && removable === line.length ? [{ id: 'line-remove', name: `إزالة الخط (${formatNumber(line.length)})`, icon: 'demolish' }] : []),
      ...(gate && whole.length === 1 ? [{ id: 'gate-widen', name: 'توسيعها إلى رئيسية', icon: 'shield' }] : []),
      ...(other ? [{ id: 'wall-swap', name: `تحويل إلى ${other.name}`, icon: other.model === 'gate' ? 'shield' : 'build' }] : []),
      ...(rampart && wallLevelRows(defs, state, Date.now()).next ? [{ id: 'wall-strength', name: 'تدعيم السور كله', icon: 'shield' }] : []),
      ...(rampart && isWallSpaced(defs) && session.planBorder(Date.now()).moved ? [{ id: 'wall-border', name: 'إلى الحدود الجديدة', icon: 'shield' }] : []),
    ];
    const refund = isWallRoad(piece) ? 'طريق السور مجاني فلا تسترد إزالته شيئًا' : `الإزالة تسترد ${formatNumber(defs.world.demolishRefundPercent)}٪`;
    radial.open(pointAbove(at, 0.1), { title: def.name, subtitle: stays ? KEEP_ROAD : `النقل مجاني · ${refund}`, commands }, (cmd) => {
      radial.close();
      if (cmd.id === 'line-move' || cmd.id === 'piece-move') return setMode({ kind: 'line', edges: cmd.id === 'line-move' ? line : [edge], name: def.name });
      if (cmd.id === 'wall-border') return moveToBorder();
      if (cmd.id === 'wall-strength') return previewStrength(at);
      if (cmd.id === 'gate-move') return setMode({ kind: 'gate', building: def, from: whole });
      if (cmd.id === 'gate-widen' || (cmd.id === 'wall-swap' && other?.model === 'gate')) {
        setMode({ kind: 'gate', building: gate ? def : other!, from: [] });
        // أي طرفي القطعة أصلح وسطًا للبوابة / Whichever end of the piece makes the better middle
        const ends = edgeCorners(edge).map(([x, z]) => ({ x, z }));
        return previewGate(ends.find((c) => session.planGate(c, Date.now()).ok) ?? ends[0], []);
      }
      if (cmd.id === 'wall-swap' && other) {
        const result = session.closeGate(edge, other, Date.now());
        toast.show(result.ok ? `تحولت البوابة إلى ${other.name}` : result.reason);
      } else {
        const { removed } = session.demolishRoads(cmd.id === 'line-remove' ? line : [edge], Date.now());
        toast.show(`أُزيلت ${formatNumber(removed)} قطعة ${def.name}`);
      }
      refresh(true);
    });
  }

  /** تدعيم السور: الاسم والتكلفة والمدة قبل التأكيد / Strengthening the wall: its name, cost and time before confirming */
  function previewStrength(at: { x: number; z: number }): void {
    const { next } = wallLevelRows(defs, session.state, Date.now());
    if (!next) return;
    const check = checkWallUpgrade(defs, session.state, Date.now());
    const detail = check.ok ? `${next.description} · ${formatDuration(next.seconds)} · ${costText(next.cost)}` : check.reason;
    confirm.show(pointAbove(at, 0.6), `السور كله إلى ${next.name}`, detail, check.ok, () => {
      const result = session.strengthen(Date.now());
      confirm.hide();
      toast.show(result.ok ? `بدأ تدعيم السور إلى ${next.name}` : result.reason);
      refresh(true);
    }, () => confirm.hide());
  }

  /** ملخص خطة نقل: ما ينتقل مجانًا وما يُبنى بثمنه وما يُزال / A move plan in brief: what moves for free, what is built at its price and what is removed */
  const planText = (plan: LinePlan): string => [
    `تنتقل ${formatNumber(plan.moved)} قطعة مجانًا`,
    plan.added ? `تُبنى ${formatNumber(plan.added)} جديدة` : '',
    plan.detour.length ? `طريق بديل ${formatNumber(plan.detour.length)} قطعة حتى لا ينقطع الوصول` : '',
    plan.removed ? `تُزال ${formatNumber(plan.removed)} زائدة` : '',
    costText(plan.cost) ? `التكلفة ${costText(plan.cost)}` : '',
  ].filter(Boolean).join(' · ');

  /** يعرض الخطة على الأرض وينتظر التأكيد؛ ما يترك أثرًا كفتحة في السور يحتاج تأكيدًا ثانيًا / Shows the plan on the ground and waits; what leaves a mark, such as a gap in the wall, needs a second confirmation */
  function confirmPlan(title: string, replan: () => LinePlan, done: () => void, note = 'اسحب لتغيير الموضع. لا يتغير شيء قبل التأكيد', agreed = false): void {
    const plan = replan();
    const barred = new Set(plan.blocked);
    roadPreview.showEdges(plan.detour);
    movePreview.showEdges(plan.edges.filter((e) => !barred.has(e)));
    barredPreview.showEdges(plan.blocked);
    const warning = plan.warnings.join('، ');
    const hint = agreed ? 'اضغط «تأكيد» مرة أخرى إن كنت تريد ذلك فعلًا' : note;
    confirm.show(null, title, plan.ok ? planText(plan) : plan.reason, plan.ok, () => {
      if (warning && !agreed) return confirmPlan(title, replan, done, note, true);
      const result = session.applyLine(replan);
      toast.show(result.ok ? `${title}: تم` : result.reason);
      if (result.ok) done();
      refresh(true);
    }, () => setMode({ kind: 'idle' }), hint, warning);
  }

  /** نقل السور القديم كله إلى حدود القرية بعد التوسع / Moves the whole old wall to the village's border after it grew */
  function moveToBorder(): void {
    closeSelection();
    setMode({ kind: 'idle' });
    confirmPlan('نقل السور إلى الحدود الجديدة', () => session.planBorder(Date.now()), () => setMode({ kind: 'idle' }), 'الخط الأخضر موضعه الجديد. لا يتغير شيء قبل التأكيد');
  }

  /** المجموعة المختارة بالأصفر، وما يمكن ضمه إليها بإطار، ومواقعها الجديدة بالأخضر / The chosen group in yellow, what can join it outlined, and its new places in green */
  function showGroup(): void {
    if (mode.kind !== 'group') return;
    const { uids, target } = mode;
    const chosen = new Set(uids);
    const kind = sameKind(session.state, uids[0]);
    const { name } = byId.get(kind[0].buildingId)!;
    const cancel = () => setMode({ kind: 'idle' });
    groupPicked.show(kind.filter((b) => chosen.has(b.uid)).map((b) => tileKey(b.x, b.z)));
    allowed.show(kind.filter((b) => !chosen.has(b.uid)).map((b) => tileKey(b.x, b.z)));
    const title = `نقل ${formatNumber(uids.length)} من ${formatNumber(kind.length)} · ${name}`;
    if (!target) {
      openSites.show([]);
      if (uids.length < kind.length) toast.show('اضغط مباني أخرى من النوع نفسه لضمها', 12000, { label: `اختر الكل (${formatNumber(kind.length)})`, run: () => { if (mode.kind === 'group') { mode.uids = kind.map((b) => b.uid); showGroup(); } } });
      return confirm.show(null, title, 'اضغط المكان الجديد على الأرض', false, () => {}, cancel, 'الأصفر ما اخترته. اضغط المبنى مرة أخرى لإخراجه من المجموعة');
    }
    const replan = () => session.planGroup(uids, target, Date.now());
    confirmMoves(title, replan, 'اضغط مكانًا آخر لتغييره. لا يتغير شيء قبل التأكيد');
  }

  function pickForGroup(tile: Tile): void {
    if (mode.kind !== 'group') return;
    const hit = buildingAt(session.state, tile.x, tile.z);
    const { uids } = mode;
    if (hit && sameKind(session.state, uids[0]).some((b) => b.uid === hit.uid)) {
      const next = uids.includes(hit.uid) ? uids.filter((u) => u !== hit.uid) : [...uids, hit.uid];
      if (next.length) mode.uids = next;
    } else mode.target = tile;
    showGroup();
  }

  /** مواقع خطة نقل بالأخضر مع العدد والتكلفة، وتنتظر التأكيد / A move plan's places in green with the count and cost, waiting for confirmation */
  function confirmMoves(title: string, replan: () => GroupMove, hint: string): void {
    const plan = replan();
    planning = true;
    openSites.show(plan.moves.map((m) => tileKey(m.to.x, m.to.z)));
    const detail = `ينتقل ${formatNumber(plan.moves.length)} مبنى · ${costText(plan.cost) || 'مجانًا'} · يتم فورًا`;
    confirm.show(null, title, plan.ok ? detail : plan.reason, plan.ok, () => {
      const result = session.applyMoves(replan);
      toast.show(result.ok ? `انتقل ${formatNumber(plan.moves.length)} مبنى` : result.reason);
      setMode({ kind: 'idle' });
      refresh(true);
    }, () => setMode({ kind: 'idle' }), hint);
  }

  /** إخلاء الموقع المحجوز: الأحمر للموقع، والأخضر للبدائل، والأصفر لما سينتقل، والرمادي لما لا يُنقل / Clearing the reserved site: red for it, green for the alternatives, yellow for what moves, grey for what cannot */
  function clearCentre(): void {
    const { centreSite, settlement } = session.state;
    if (!centreSite) return;
    closeSelection();
    setMode({ kind: 'idle' });
    const { movable, fixed } = onCentreSite(session.state, defs);
    const keys = (list: { x: number; z: number }[]) => list.map((b) => tileKey(b.x, b.z));
    const taken = new Set(keys([...movable, ...fixed]));
    centreFills.core.show(reserveAt(centreSite, settlement.radius ?? 0).filter((k) => !taken.has(k)));
    groupPicked.show(keys(movable));
    centreFills.fixed.show(keys(fixed));
    const at = game.tileAnchor(tileAt(centreSite.x, centreSite.z));
    game.camera.focus(at.x, at.z);
    confirmMoves('إخلاء موقع المركز', () => session.planClearing(Date.now()), 'الأصفر ينتقل إلى الأخضر، والرمادي يبقى مكانه. لا يتغير شيء قبل التأكيد');
  }

  /** نقل المركز على الأرض قبل تأكيده: القصر والبوابة والطرق الجديدة، وما يُزال، والمباني الإدارية / Moving the centre, shown before confirming: the palace, the gate, the new roads, what goes, and the offices */
  function previewCentreMove(): void {
    const { centreSite } = session.state;
    if (!centreSite) return;
    closeSelection();
    setMode({ kind: 'idle' });
    const plan = session.planCentreMove(Date.now());
    planning = true;
    centreFills.core.show(compoundAt(centreSite, compoundRadius));
    openSites.show(plan.moves.map((m) => tileKey(m.to.x, m.to.z)));
    gateMarker.show(plan.gate, true);
    roadPreview.showEdges(plan.roadsAdded);
    planLabels = [{ name: governmentName, ...centreSite }, ...plan.moves.map((m) => ({ name: m.name, ...m.to }))];
    const at = game.tileAnchor(tileAt(centreSite.x, centreSite.z));
    game.camera.focus(at.x, at.z);
    const detail = [
      costText(plan.cost) || 'مجانًا',
      plan.gate.length ? 'تنتقل البوابة وسوقها' : 'تبقى البوابة مكانها',
      plan.moves.length ? `ينتقل ${formatNumber(plan.moves.length)} مبنى إداري` : '',
      `${formatNumber(plan.roadsAdded.length)} قطعة طريق جديدة`,
      plan.roadsRemoved.length ? `تُزال ${formatNumber(plan.roadsRemoved.length)} قطعة قديمة` : '',
    ].filter(Boolean).join(' · ');
    const stuck = plan.stuck.length ? `يبقى مكانه: ${plan.stuck.map((s) => `${s.name} (${s.reason})`).join('، ')}` : '';
    confirm.show(null, `نقل ${governmentName} إلى المركز الجديد`, plan.ok ? detail : plan.reason, plan.ok, () => {
      const result = session.applyMoves(() => session.planCentreMove(Date.now()));
      toast.show(result.ok ? `انتقل ${governmentName} إلى وسط المدينة الجديد` : result.reason, 5000);
      setMode({ kind: 'idle' });
      refresh(true);
    }, () => setMode({ kind: 'idle' }), 'بيوت السكان والمزارع والمناجم لا تتحرك. لا يتغير شيء قبل التأكيد', stuck);
    refresh(true);
  }

  /** المركز المقترح على الأرض قبل حجزه؛ الحجز يمنع البناء فيه ولا ينقل شيئًا / The suggested centre on the ground before reserving it; reserving bars building there and moves nothing */
  function previewCentre(): void {
    const plan = session.suggestedCentre();
    if (!plan) return toast.show('لا مركز جديد مقترح الآن');
    closeSelection();
    setMode({ kind: 'idle' });
    const core = new Set(plan.compound);
    centreFills.core.show(plan.compound);
    centreFills.around.show(plan.reserve.filter((k) => !core.has(k)));
    const at = game.tileAnchor(tileAt(plan.site.x, plan.site.z));
    game.camera.focus(at.x, at.z);
    const detail = [`يبعد ${formatNumber(Math.round(plan.away))} مربعات عن مبنى الحكم`, plan.occupied.length ? `يشغله ${formatNumber(plan.occupied.length)} مبنى` : 'الموقع خالٍ'].join(' · ');
    confirm.show(null, 'حجز موقع المركز الجديد', detail, true, () => {
      session.reserveCentre(plan.site);
      setMode({ kind: 'idle' });
      const occupied = onCentreSite(session.state, defs).movable.length;
      toast.show('حُجز الموقع. تجده في مبنى الحكم', 7000, occupied ? { label: 'أخلِ الموقع', run: clearCentre } : { label: 'انقل المركز', run: previewCentreMove });
      refresh(true);
    }, () => setMode({ kind: 'idle' }), 'الأحمر لمبنى الحكم والأصفر لساحته وطرقه. الحجز يمنع البناء فيه ولا ينقل شيئًا');
  }

  /** نموذج تخطيط على الأرض: المواضع الجديدة بألوانها وأسمائها، والشوارع، وملخص ينتظر الاعتماد / A layout model on the ground: the new places in colour with names, the streets, and a summary awaiting approval */
  function previewLayout(layout: LayoutId): void {
    closeSelection();
    setMode({ kind: 'idle' });
    const plan = session.planCity(layout, Date.now());
    const { name } = LAYOUTS.find((l) => l.id === layout)!;
    const groupAt = (uid: string) => groupOf(byId.get(session.state.buildings.find((b) => b.uid === uid)!.buildingId)!, defs);
    for (const group of Object.keys(planFills) as Group[]) planFills[group].show(plan.moved.filter((m) => groupAt(m.uid) === group).map((m) => tileKey(m.to.x, m.to.z)));
    planLabels = plan.moved.map((m) => ({ name: m.name, ...m.to }));
    roadPreview.showEdges(plan.roadsAdded);
    const at = game.tileAnchor(settlementTile);
    game.camera.focus(at.x, at.z);
    const summary = [
      `ينتقل ${formatNumber(plan.moved.length)} مبنى`,
      `التكلفة: ${costText(plan.cost) || 'مجانًا'}`,
      plan.roadsAdded.length ? `${formatNumber(plan.roadsAdded.length)} قطعة شارع${plan.roadsPaid ? ` منها ${formatNumber(plan.roadsPaid)} جديدة بثمنها` : ''}` : '',
      plan.roadsRemoved ? `تُزال ${formatNumber(plan.roadsRemoved)} قطعة طريق` : '',
      plan.wallMoved ? `ينتقل السور إلى الحدود الجديدة` : '',
    ].filter(Boolean).join(' · ');
    const stuck = plan.stuck.length ? `يبقى مكانه: ${plan.stuck.map((s) => `${s.name} (${s.reason})`).join('، ')}` : '';
    confirm.show(null, `التخطيط ${name}`, plan.ok ? summary : plan.reason, plan.ok, () => {
      const result = session.applyCity(layout, Date.now());
      toast.show(result.ok ? `أُعيد ترتيب المدينة على التخطيط ${name}` : result.reason, 5000);
      setMode({ kind: 'idle' });
      refresh(true);
    }, () => setMode({ kind: 'idle' }), 'القنوات والآبار والمزارع والمناجم لا تتحرك. لا يتغير شيء قبل الاعتماد', stuck);
    refresh(true);
  }

  /** سحب القطع المختارة بمقدار مربعات مع معاينة موضعها / Dragging the chosen pieces by whole tiles with a preview of their place */
  function lineDragging(edges: string[], name: string) {
    const by = { x: 0, z: 0 };
    let from = { x: 0, z: 0 };
    movePreview.showEdges(edges);
    toast.show(`اسحب على الأرض لتحريك ${name}، ثم أكّد`, 5000);
    const preview = () => confirmPlan(`نقل ${name}`, () => session.planLine(edges, by, Date.now()), () => setMode({ kind: 'idle' }));
    return {
      start(at: DragPoint) {
        from = { x: at.corner.x - by.x, z: at.corner.z - by.z };
      },
      move(at: DragPoint) {
        by.x = at.corner.x - from.x;
        by.z = at.corner.z - from.z;
        preview();
      },
      end: preview,
    };
  }

  /** أوامر الشعلة: نقل أو إزالة / A torch's commands: move or remove */
  function openTorch(uid: string): void {
    const placed = (session.state.torches ?? []).find((t) => t.uid === uid);
    const def = placed && byId.get(placed.buildingId);
    if (!placed || !def) return;
    const refund = costText(costShare(def.cost, defs.world.demolishRefundPercent));
    const commands: ContextCommand[] = [{ id: 'torch-move', name: 'نقل', icon: 'move' }, { id: 'torch-remove', name: 'إزالة', icon: 'demolish' }];
    radial.open(pointAbove(torchPoint(placed), 0.1), { title: def.name, subtitle: refund ? `الإزالة تسترد ${refund}` : '', commands }, (cmd) => {
      radial.close();
      if (cmd.id === 'torch-move') {
        setMode({ kind: 'torch', building: def, movingUid: uid });
        return toast.show(`اضغط الموضع الجديد لـ${def.name}، ثم أكّد بعلامة ✓`, 5000);
      }
      session.removeTorch(uid, Date.now());
      toast.show(`أُزيلت ${def.name}${refund ? ` واسترددت ${refund}` : ''}`);
      refresh(true);
    });
  }

  /** معاينة نقل المبنى إلى مربع جديد مع تكلفة النقل / Preview moving a building to a new tile with its cost */
  function previewMove(uid: string, tile: Tile): void {
    const placed = session.state.buildings.find((b) => b.uid === uid);
    const def = placed && byId.get(placed.buildingId);
    if (!placed || !def) return setMode({ kind: 'idle' });
    const moving = checkMove(defs, world, session.state, uid, tile, Date.now());
    const check = moving.ok ? checkSite(defs, world, session.state, def, tile, Date.now(), formatNumber, uid) : moving;
    ghost.show(partsFor(styleOf(def), uid, levelEra(levelOf(placed, Date.now()))), tile, check.ok ? 'ok' : 'bad');
    showWatchReach(def, tile, uid);
    const detail = check.ok ? `تكلفة النقل ${costText(costShare(def.cost, movePercent(defs, session.state, Date.now()))) || 'مجانًا'}` : check.reason;
    toast.hide();
    confirm.show(labelAbove(tile.x, tile.z, 0.6), `نقل ${def.name}`, detail, check.ok, () => {
      const result = session.move(uid, tile, Date.now());
      toast.show(result.ok ? 'نُقل المبنى إلى موقعه الجديد' : result.reason);
      if (result.ok) {
        setMode({ kind: 'idle' });
        refresh(true);
      }
    }, clearPreview);
  }

  function closeSelection(): void {
    selected = null;
    parcelPreview.clear();
    radial.close();
    panel.close();
    game.highlight(null);
  }

  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (confirm.visible) {
      clearPreview();
      roadPreview.clear();
    } else if (mode.kind !== 'idle') setMode({ kind: 'idle' });
    else closeSelection();
  });

  /** نوع العنصر في المربع وعنوان القائمة / Entity on the tile and the menu heading */
  function describe(tile: Tile): RadialContent {
    const state = session.state;
    const terrain = terrainById.get(tile.terrainId);
    const coords = `المربع ${formatNumber(tile.x + 1)}، ${formatNumber(tile.z + 1)}`;
    const owned = state.territory.includes(tileKey(tile.x, tile.z));
    const deposit = depositAt(world, state, tile.x, tile.z);
    // القائمة الدائرية للمربعات الفارغة فقط؛ المباني تفتح لوحتها / The radial menu is for empty tiles only; buildings open their panel
    const entity: EntityType | null = terrain?.isWater ? null : 'empty_tile';
    const all = entity ? (defs.contextMenus.find((m) => m.entityType === entity)?.commands ?? []) : [];
    if (forest && !owned) {
      // الغابة خارج الحدود: القطع بمدته وتكلفته وما يعطيه، بلا بناء ولا طرق / The forest past the border: clearing with its time, cost and yield; no building or roads
      const check = checkClearing(defs, world, state, tile, Date.now());
      const quota = expansionQuota(defs, state, Date.now());
      const left = quota.allowed === null ? '' : ` · المتبقي ${formatNumber(Math.max(0, quota.allowed - quota.used))} من ${formatNumber(quota.allowed)}`;
      const offer = `قطعة 3 × 3 · ${formatDuration(defs.world.clearingSeconds)} · ${costText(annexCost(defs))} · تعطي ${formatNumber(defs.world.clearingWood)} خشب${left}`;
      return { title: 'غابة', subtitle: check.ok ? offer : check.reason, commands: all.filter((c) => c.id !== 'build' && c.id !== 'road' && c.id !== 'roads') };
    }
    const pond = reservoirs(state, defs, Date.now()).find((r) => r.tiles.includes(tileKey(tile.x, tile.z)));
    if (pond) {
      const size = `${formatNumber(pond.tiles.length)} مربعات`;
      const gives = `${formatNumber(pond.perMinute)} ماء في الدقيقة`;
      return { title: 'مسطح مائي', subtitle: pond.joined ? `${size} · موصول بالمدينة · يعطي ${gives}` : `${size} · غير موصول. صِله بقناة ليعطي ${gives}`, commands: pond.joined ? [] : [{ id: 'join-pond', name: 'وصل بالمدينة', icon: 'water' }] };
    }
    const title = deposit ? (depositTypeById.get(deposit.typeId)?.name ?? '') : (terrain?.name ?? '');
    const subtitle = `${coords} · ${owned ? 'داخل الدولة' : 'خارج الدولة'}`;
    // داخل الدولة لا معنى لقطع الغابة / Inside the nation clearing makes no sense
    const commands = forest ? all.filter((c) => c.id !== 'annex') : all;
    return { title, subtitle, commands };
  }

  /** يعرض أقصر قناة من المسطح إلى المدينة بثمنها، ويشقها بعد التأكيد / Shows the shortest canal from the body to the city with its price, and digs it once confirmed */
  function joinPond(tile: Tile): void {
    const now = Date.now();
    const pond = reservoirs(session.state, defs, now).find((r) => r.tiles.includes(tileKey(tile.x, tile.z)));
    const canal = defs.buildings.find(isCanal);
    const path = pond && linkToCity(session.state, defs, world, pond, now);
    if (!pond || !canal || !path) return toast.show('لا مسار خاليًا من البركة إلى المدينة؛ انقل ما يسد الطريق أو ارسم القناة بنفسك', 6000);
    const dry = placeWallPath(session.state, defs, world, canal, path, now, () => 'preview');
    const cost = Object.fromEntries(Object.entries(canal.cost).map(([id, n]) => [id, n * path.length]));
    const ok = !dry.stoppedBy;
    movePreview.showEdges(path);
    const clear = () => {
      movePreview.clear();
      confirm.hide();
    };
    confirm.show(null, 'وصل المسطح بالمدينة', ok ? `${formatNumber(path.length)} قطعة قناة · ${costText(cost)} · يعطي ${formatNumber(pond.perMinute)} ماء في الدقيقة` : dry.stoppedBy!, ok, () => {
      const result = session.placeWall(canal, path, Date.now());
      toast.show(result.placed ? 'بدأ شق القناة؛ يزيد ماء المدينة عند اكتمالها' : (result.stoppedBy ?? ''));
      clear();
      refresh(true);
    }, clear, 'القناة تروي المزارع التي تمر بها أيضًا');
  }

  /** أحدث طريق مفتوح في المرحلة الحالية / The latest road unlocked at the current stage */
  function availableRoad(): BuildingDef | undefined {
    const order = stageById(defs, session.state.stage).order;
    return defs.buildings.filter((b) => isRoad(b) && stageById(defs, b.stage).order <= order).at(-1);
  }

  /** تنفيذ أمر من القائمة الدائرية / Run a radial-menu command */
  function runCommand(cmd: ContextCommand, tile: Tile): void {
    const now = Date.now();
    const state = session.state;
    const placed = buildingAt(state, tile.x, tile.z);
    switch (cmd.id) {
      case 'join-pond':
        radial.close();
        return joinPond(tile);
      case 'build': {
        if (isSettlementTile(state, tile.x, tile.z) || placed || !state.territory.includes(tileKey(tile.x, tile.z))) {
          return toast.show('اختر مربعًا فارغًا داخل حدود الدولة للبناء عليه');
        }
        toggleDockPanel(root, '');
        buildBar.setOpen(true);
        return toast.show('اختر مبنى من شريط البناء لبنائه على هذا المربع');
      }
      case 'road':
      case 'roads': {
        const road = availableRoad();
        if (!road) return toast.show('لا يوجد طريق مفتوح في هذه المرحلة');
        closeSelection();
        setMode({ kind: 'road', building: road });
        return toast.show(`اسحب على خطوط الشبكة لرسم ${road.name}، ثم أكّد بعلامة ✓`, 5000);
      }
      case 'survey': {
        const result = session.survey(tile, now);
        if ('reason' in result) return toast.show(result.reason);
        depositsUntil = now + SURVEY_LABELS_MS;
        const names = [...new Set(result.found.map((d) => depositTypeById.get(d.typeId)?.name ?? d.typeId))].join('، ');
        refresh(true);
        return toast.show(names ? `اكتشف المسح: ${names}` : `لم يجد المسح مكامن جديدة حول هذا المربع · ${costText(surveyCost(defs))}`, 6000);
      }
      case 'annex': {
        if (forest) {
          parcelPreview.clear();
          radial.close();
          const cut = session.clear(tile, now);
          toast.show(cut.ok
            ? `بدأ قطع الغابة · ${formatDuration(defs.world.clearingSeconds)} · ${costText(annexCost(defs))}؛ تنضم القطعة مع ${formatNumber(defs.world.clearingWood)} خشب وقد تكشف موردًا`
            : cut.reason, 6000);
          if (cut.ok) refresh(true);
          return;
        }
        const result = session.annex(tile, now);
        toast.show(result.ok ? `انضمت قطعة أرض جديدة إلى الدولة مقابل ${formatNumber(defs.world.annexCost)} ${resourceName(defs.world.annexResource)}` : result.reason);
        if (result.ok) {
          refresh(true);
          radial.open(game.tileAnchor(tile), describe(tile), (c) => runCommand(c, tile));
        }
        return;
      }
      case 'info': {
        const deposit = depositAt(world, state, tile.x, tile.z);
        const fits = defs.buildings
          .filter((b) => !isRoad(b) && b.allowedTerrain.includes(tile.terrainId) && (!b.requiresDeposit || deposit?.resourceId === b.requiresDeposit))
          .map((b) => b.name).join('، ');
        const where = deposit ? depositTypeById.get(deposit.typeId)?.name : terrainById.get(tile.terrainId)?.name;
        return toast.show(`${where}: ${fits ? `يصلح لبناء ${fits}` : 'لا يصلح لأي مبنى'}`, 6000);
      }
      default:
        toast.show(`أمر «${cmd.name}» يُفعَّل مع الأنظمة القادمة`);
    }
  }

  // ===== أدوات الشبكة: إظهارها وهدم الطرق / Grid tools: show it and bulldoze roads =====

  root.addEventListener('click', (e) => {
    const action = (e.target as HTMLElement).closest<HTMLElement>('[data-action]')?.dataset.action;
    if (action === 'toggle-grid') {
      gridAlways = !gridAlways;
      showBorders();
      root.querySelector('[data-action="toggle-grid"]')?.setAttribute('aria-pressed', String(gridAlways));
      grid.setVisible(gridAlways || mode.kind !== 'idle');
      toast.show(gridAlways ? 'شبكة المربعات ظاهرة دائمًا' : 'الشبكة تظهر عند البناء ورسم الطرق فقط');
    } else if (action === 'toggle-sound') {
      const on = sounds.toggle();
      showSound(on);
      toast.show(on ? 'الأصوات تعمل' : 'الأصوات مكتومة');
    } else if (action === 'toggle-deposits') {
      depositsAlways = !depositsAlways;
      root.querySelector('[data-action="toggle-deposits"]')?.setAttribute('aria-pressed', String(depositsAlways));
      toast.show(depositsAlways ? 'أسماء المكامن ظاهرة دائمًا' : 'أسماء المكامن تظهر عند البناء عليها أو بعد المسح فقط');
      refresh(true);
    } else if (action === 'bulldoze') {
      closeSelection();
      if (mode.kind === 'bulldoze') return setMode({ kind: 'idle' });
      setMode({ kind: 'bulldoze' });
      toast.show('اسحب على الطرق التي تريد إزالتها، ثم أكّد بعلامة ✓. اضغط الزر مرة أخرى أو Esc للإنهاء', 6000);
    }
  });

  // ===== الحلقة الزمنية والتحديث / Time loop and refresh =====

  /** ما يخضرّ على الأرض: حول البرك والآبار، وفوق الأرض الخصبة المعروفة / What turns green on the ground: around ponds and wells, and on known fertile land */
  const greenSpots = (state: GameState) => {
    const spots = (keys: string[], r: number) => keys.map((k) => {
      const [x, z] = k.split(',').map(Number);
      return { x: x + 0.5, z: z + 0.5, r };
    });
    const fertile = knownDeposits(world, state).filter((d) => d.resourceId === 'food').flatMap((d) => d.tiles);
    return [...spots(world.ponds, 1.6), ...spots(world.springs, 1.4), ...spots(fertile, 0.95)];
  };

  /** ممر من باب كل مبنى إلى منتصف ضلع طريقه / A path from each building's door to the middle of its road side */
  const footpaths = (state: GameState): [PathPoint, PathPoint][] => {
    const edges = new Set(state.roads.map((r) => r.edge));
    return state.buildings.flatMap((b): [PathPoint, PathPoint][] => {
      const yaw = roadSide(b, edges);
      if (yaw === null) return [];
      const at = (d: number): PathPoint => ({ x: b.x + 0.5 + Math.sin(yaw) * d, z: b.z + 0.5 + Math.cos(yaw) * d });
      // نهاية الممر على الطريق حيث يظهر / The path ends on the road where it appears
      const [dx, dz] = [Math.round(Math.sin(yaw)), Math.round(Math.cos(yaw))];
      const side = dx ? [0, 1].map((k) => roadLayout.shown(b.x + (dx + 1) / 2, b.z + k)) : [0, 1].map((k) => roadLayout.shown(b.x + k, b.z + (dz + 1) / 2));
      return [[at(0.25), { x: (side[0].x + side[1].x) / 2, z: (side[0].z + side[1].z) / 2 }]];
    });
  };

  /** مداخل البوابات الرئيسية: مربعات خالية من النخيل على وجهيها، ودرب يعبرها / Main gate approaches: palm-free tiles on both faces and a track through */
  const gateApproaches = (state: GameState): GateApproaches => {
    const gates = gateEdges(state).sort();
    const clear: string[] = [];
    const track: string[] = [];
    const arms: string[][] = [];
    const corners: string[] = [];
    for (const { x, z, horizontal } of gateOpenings(gates).filter((o) => o.main)) {
      corners.push(tileKey(Math.round(x), Math.round(z)));
      const [before, after]: string[][] = [[], []];
      for (let depth = -GATE_APPROACH; depth < GATE_APPROACH; depth++) {
        // فسحة غير منتظمة: تتسع يمينًا أو يسارًا في بعض الصفوف / An uneven clearing: some rows widen to the left or right
        const sides = [-1, 0, ...[-2, 1].filter((s) => scatter(x * 3 + z * 7 + depth * 5 + s) < 0.55)];
        for (const side of sides) clear.push(horizontal ? tileKey(Math.round(x) + side, z + depth) : tileKey(x + depth, Math.round(z) + side));
        const edge = horizontal ? `v:${Math.round(x)},${z + depth}` : `h:${x + depth},${Math.round(z)}`;
        if (depth < 0) before.unshift(edge);
        else after.push(edge);
      }
      arms.push(before, after);
      track.push(...before, ...after);
    }
    return { clear, track, arms, corners };
  };

  const gateEdges = (state: GameState): string[] => state.walls.filter((w) => byId.get(w.buildingId)?.model === 'gate').map((w) => w.edge);

  /** أكشاك البوابة حيث لا مبنى ولا ماء ولا طريق ولا قناة ولا سور؛ تُفحص عند تغيّر أي منها فقط / Gate stalls where there is no building, water, road, canal or wall; checked only when one of them changes */
  let marketPlaced = '';
  const placeMarket = (state: GameState, gates: GateApproaches): void => {
    const edges = [...new Set([...state.roads.map((r) => r.edge), ...gates.track, ...state.walls.map((w) => w.edge)])];
    const tiles = [...state.buildings.map((b) => tileKey(b.x, b.z)), ...world.ponds, ...world.springs];
    const signature = `${edges.join(';')}|${tiles.join(';')}|${marketGateEdges(state, defs).join(';')}`;
    if (signature === marketPlaced) return;
    marketPlaced = signature;
    const lines = linesOf(edges, (x, z) => roadLayout.shown(x, z));
    cityDay.place(state, marketGateEdges(state, defs), { tiles: new Set(tiles), lines });
    wild.place(state, defs, new Set(tiles));
  };

  /** الطرق حسب مرتبتها: شارع رئيسي من البوابة إلى الساحة، وشوارع مرصوفة، وأزقة / Roads by rank: a main street from the gate to the plaza, paved streets, and alleys */
  const streetMarks = (state: GameState, gates: GateApproaches, ring: RingPlan) => {
    const around = new Set(ring.edges);
    const streets = state.roads.filter((r) => byId.get(r.buildingId)?.model === 'paved-road' && !around.has(r.edge)).map((r) => r.edge);
    // الشارع المرصوف قرب البوابة يمتد رصفه إليها فلا ينقطع ترابًا / Paving near a gate runs up to it rather than breaking into dirt
    const corners = new Set(streets.flatMap((e) => edgeCorners(e).map(([x, z]) => tileKey(x, z))));
    for (const arm of gates.arms) streets.push(...arm.slice(0, arm.findIndex((e) => edgeCorners(e).some(([x, z]) => corners.has(tileKey(x, z)))) + 1));
    const paved = new Set(streets);
    const all = [...new Set([...state.roads.map((r) => r.edge), ...gates.track])];
    const plaza = tileKey(settlementTile.x, settlementTile.z - (state.settlement.radius ?? 0));
    // الشارع الرئيسي حجري متصل من ساحة البوابة إلى ساحة الحكم، وما وراء البوابة درب ترابي / The main street is stone all the way from the gate's square to the compound's; past the gate it is a dirt track
    // بوابات الجهات الأخرى يصل محورها إلى أقرب ضلع من المجمع / The other sides' gates have their axis meet the compound's nearest side
    const front = cityGate(marketGateEdges(state, defs), state.settlement);
    const first = gates.corners.filter((k) => front && k === tileKey(front.x, front.z));
    const others = gates.corners.filter((k) => !first.includes(k));
    for (const e of new Set([...mainStreet(all, first, plaza), ...mainStreet(all, others, hubCorners(state))])) if (!paved.has(e) && !around.has(e)) streets.push(e), paved.add(e);
    const avenue = new Set(gates.track.filter((e) => !paved.has(e) && !around.has(e)));
    return {
      streets,
      avenue: [...avenue],
      roads: all.filter((e) => !paved.has(e) && !avenue.has(e) && !around.has(e)),
      ring: ring.spans.map(([a, b]) => [a.outer, b.outer, b.inner, a.inner]),
    };
  };

  /** هالات الضوء ليلًا: أبواب المباني، والمشاعل المكتملة، ومدخل مجمع الحكم / Night light pools: doors, finished torches and the government compound's entrance */
  const nightPools = (state: GameState, now: number): Pool[] => {
    const { tileSize } = world.settings;
    const { halfX, halfZ } = worldHalfExtents(world);
    const at = (tx: number, tz: number) => {
      const [x, z] = [tx * tileSize - halfX, tz * tileSize - halfZ];
      return new Vector3(x, Math.max(0, sampleHeight(world, x, z)), z);
    };
    return [
      ...models.doorsteps().map((p) => ({ at: p, radius: tileSize * 0.34 })),
      ...(state.torches ?? []).filter((t) => t.completesAt <= now).map((t) => ({ at: at(torchPoint(t).x, torchPoint(t).z), radius: tileSize * 0.6 })),
      { at: at(settlementTile.x + 0.5, settlementTile.z + 0.5 - compoundTiles * 0.22), radius: tileSize * 0.8 },
    ];
  };

  let lastHud = 0;
  const completed = new Set(session.state.buildings.filter((b) => !isUnderConstruction(b, Date.now())).map((b) => b.uid));
  function refresh(force = false): void {
    const now = Date.now();
    session.tick(now);
    travel.tell();
    raidAlert.refresh();
    council.refresh(now);
    // الأخبار المؤجلة تنتظر أيضًا فراغ اللاعب مما بدأه من الديوان / Held news also waits until the player finishes what they began from the council
    if (!cityCovered && mode.kind === 'idle') toast.hold(false);
    const state = session.state;
    followCentre();
    // الأرض تُسوّى تحت المباني، والطبيعة تُزال منها ومن جوانب الطرق / Level under buildings; clear nature there and beside roads
    const built = [...compoundKeys, ...state.buildings.map((b) => tileKey(b.x, b.z))];
    game.surface.level(built);
    const cleared = new Set(built);
    for (const r of state.roads) for (const [x, z] of edgeTiles(r.edge)) cleared.add(tileKey(x, z));
    // ما قُطع من الغابة المحيطة يصبح أرضًا مفتوحة / What was cleared of the surrounding forest becomes open land
    const founded = foundingPlace(state);
    if (forest) {
      for (const k of state.territory) {
        const [x, z] = k.split(',').map(Number);
        if (Math.max(Math.abs(x - founded.x), Math.abs(z - founded.z)) > firstRadius) cleared.add(k);
      }
    }
    // موضع القصر الأول يبقى ساحة مفتوحة، فلا ينبت فيه نخيل / The palace's first place stays open ground, with no palms growing on it
    if (state.origin) for (const k of compoundAt(state.origin, compoundRadius)) cleared.add(k);
    roadLayout.sync(state, new Set(state.walls.filter((w) => isRampart(byId.get(w.buildingId))).map((w) => w.edge)));
    const gates = gateApproaches(state);
    placeMarket(state, gates);
    const mainGate = cityGate(marketGateEdges(state, defs), state.settlement);
    const smallGates = otherGates(marketGateEdges(state, defs), state.settlement);
    const ring = planRing(state.roads.map((r) => r.edge), new Map(roadLayout.corners), new Set(state.buildings.map((b) => tileKey(b.x, b.z))), gates.corners);
    ringRoad.sync(ring);
    // مربع الطريق بين القرية والسور خالٍ من النخيل / The road tile between the village and the wall is free of palms
    const owned = new Set(state.territory);
    const verge = isWallSpaced(defs) ? [...wallReach(state.territory)].filter((k) => !owned.has(k)) : [];
    const pastures = cityDay.grazing(state.buildings.filter((b) => { const d = byId.get(b.buildingId); return d?.profession === 'herder' && d.workers > 0; }).length);
    for (const k of [...gates.clear, ...squareKeys, ...verge, ...pastures.tiles, ...cityDay.marketTiles, ...(mainGate ? gateView(mainGate, state.settlement) : []), ...smallGates.flatMap((g) => gateView(g, state.settlement, true))]) cleared.add(k);
    // صخور المكامن التي انتقلت خارج السور لا تبقى داخله، وأشجارها تبقى خضرة / Rocks of deposits moved outside the wall do not stay inside; their trees remain as greenery
    for (const d of world.deposits) if (d.resourceId !== 'wood' && state.movedDeposits?.includes(d.id)) for (const k of d.tiles) cleared.add(k);
    nature.hide(cleared);
    // تراب تحت الطرق والمباني، وتربة محروثة تحت الحقول / Dirt under roads and buildings, tilled soil under fields
    // البلاط الحجري يُرصف، والرملي ترابٌ رملي، وغيرهما تراب تحت المبنى / Stone paving is paved, sand paving is sandy dirt, others dirt under the building
    const model = (id: string) => byId.get(id)?.model;
    const stone = state.buildings.filter((b) => model(b.buildingId) === 'paving-stone');
    const canals = state.walls.filter((w) => isCanal(byId.get(w.buildingId))).map((w) => w.edge);
    const falaj = falajEdges(state, canals, byId);
    game.ground?.paint({
      dirt: [...[...world.ponds, ...world.springs].map((k) => { const [x, z] = k.split(',').map(Number); return { x, z }; }), ...(compoundTiles > 1 ? [] : [state.settlement]), ...state.buildings.filter((b) => model(b.buildingId) !== 'field' && model(b.buildingId) !== 'paving-stone').map((b) => ({ x: b.x, z: b.z }))],
      soil: state.buildings.filter((b) => model(b.buildingId) === 'field').map((b) => ({ x: b.x, z: b.z })),
      ...streetMarks(state, gates, ring),
      ...forecourt(governmentLevelOf(defs, state)),
      movedCorners: roadLayout.corners,
      footpaths: footpaths(state),
      ...roadLook(governmentLevelOf(defs, state)),
      canals: canals.filter((e) => !falaj.has(e)),
      falaj: [...falaj],
      streams: state.walls.filter((w) => model(w.buildingId) === 'stream').map((w) => w.edge),
      green: [...greenSpots(state), ...pastures.spots.map((p) => ({ ...p, r: 1.5 }))],
      paving: [...(mainGate ? gatePaving(mainGate, state.settlement) : []), ...smallGates.flatMap((g) => gatePaving(g, state.settlement, true)), ...(compoundGround.paving ?? []), ...pavedForecourt(governmentLevelOf(defs, state)), ...stone.map((b) => ({ x0: b.x + 0.04, z0: b.z + 0.04, x1: b.x + 0.96, z1: b.z + 0.96 }))],
    });
    syncSettlement();
    // حالة كل مبنى تُحسب مرة لكل تحديث: للأضواء والدخان واللافتات / Each building's status is computed once per refresh: for lights, smoke and labels
    const statuses = new Map(state.buildings.map((b) => [b.uid, buildingStatus(b, state, defs, now)]));
    const operating = (b: { uid: string }) => statuses.get(b.uid)?.kind === 'operating';
    // البيت المسكون والمنشأة العاملة وحدهما يضيئان ليلًا / Only inhabited homes and working facilities are lit at night
    models.sync(state, now, (placed) => levelEra(levelOf(placed, now)), (placed) => (byId.get(placed.buildingId)?.housing ? (placed.residents ?? 1) > 0 : operating(placed)));
    villageWall.sync(state, now, governmentLevel(defs, state).wallStyle, wallLevelOf(state, now));
    roads.sync(state, now);
    waterways.sync(state, now, canalNetwork(state, defs, now).edges);
    animals.sync(state, defs, now);
    lightPools.sync(nightPools(state, now));
    smoke.sync(models.hearths(state, operating), game.camera.camera.target);
    showBorders();
    game.camera.setArea(territoryArea(state.territory));
    showGrid();

    // لافتات: مبنى الحكم، والمكامن المكتشفة، وعدّاد ما يُبنى، وتحذير المتوقف
    // Labels: the government building, discovered deposits, construction timers, stopped warnings
    const keep = new Set<string>(['settlement']);
    planLabels.forEach(({ name, x, z }) => {
      const key = `plan-${name}-${x},${z}`;
      keep.add(key);
      labels.set(key, name, labelAbove(x, z, 0.35), 'pin-deposit');
    });
    labels.set('settlement', `${governmentName} · ${governmentLevel(defs, state).name}`, labelAbove(settlementTile.x, settlementTile.z, compoundTiles > 1 ? 2.2 : 1.5));
    for (const d of knownDeposits(world, state)) {
      // ما كشفه قطع الغابة يبقى اسمه ظاهرًا حتى تُبنى عليه منشأته / What clearing revealed keeps its name shown until a facility is built on it
      const revealed = state.foundDeposits?.includes(d) && !d.tiles.some((k) => { const [x, z] = k.split(',').map(Number); return !!buildingAt(state, x, z); });
      if (!showDeposits(now) && !revealed) continue;
      keep.add(`d-${d.id}`);
      const rich = d.richness && d.richness !== 1 ? ` · غنى ${richText(d.richness)}` : '';
      labels.set(`d-${d.id}`, `${depositTypeById.get(d.typeId)?.name ?? d.typeId}${rich}`, labelAbove(d.x, d.z, 1.4), 'pin-deposit');
    }
    // قطع الغابة الجاري: إطار وعدّاد، وإشعار عند اكتماله بما كشفه / Running clearings: an outline and a timer, and a notice of what each revealed
    const running = runningClearings(state, now);
    clearingOutline.show(running.flatMap((c) => c.tiles));
    for (const c of running) {
      keep.add(`cut-${c.uid}`);
      const [x, z] = c.tiles[Math.floor(c.tiles.length / 2)].split(',').map(Number);
      labels.set(`cut-${c.uid}`, `قطع الغابة · ${formatDuration(Math.ceil((c.completesAt - now) / 1000))}`, labelAbove(x, z, 1.2), 'pin-build');
    }
    // اقتراح المركز مرة لكل موضع جديد، بعد إغلاق السور وإزالة القديم / The centre is suggested once per new place, after the wall closes and the old one goes
    const middle = state.centreSite ? null : session.suggestedCentre();
    const middleKey = middle ? tileKey(middle.site.x, middle.site.z) : '';
    if (middle && middleKey !== centreShown && mode.kind === 'idle') toast.show('تغيّر وسط المدينة بعد التوسع', 12000, { label: 'راجع موقع المركز', run: previewCentre });
    if (!middle || mode.kind === 'idle') centreShown = middleKey;
    const ids = new Set(running.map((c) => c.uid));
    const finished = [...seenClearings].filter((id) => !ids.has(id)).length;
    seenClearings = ids;
    const found = state.foundDeposits ?? [];
    if (found.length > seenFound) {
      const fresh = found.slice(seenFound).map((d) => `${depositTypeById.get(d.typeId)?.name ?? d.typeId} (غنى ${richText(d.richness ?? 1)})`).join('، ');
      depositsUntil = now + SURVEY_LABELS_MS;
      toast.show(`اكتمل قطع الغابة وكشف: ${fresh}`, 7000);
    } else if (finished) {
      toast.show(`اكتمل قطع الغابة وانضمت القطعة مع ${formatNumber(defs.world.clearingWood)} خشب؛ أرض بلا موارد`, 5000);
    }
    if (finished && innerWalls(state, defs).length) {
      window.setTimeout(() => toast.show('صار جزء من السور القديم داخل القرية', 12000, { label: 'انقله إلى الحدود الجديدة', run: moveToBorder }), 7200);
    }
    seenFound = found.length;
    for (const b of state.buildings) {
      const def = byId.get(b.buildingId);
      const status = statuses.get(b.uid)!;
      if (status.kind === 'constructing') {
        keep.add(`c-${b.uid}`);
        labels.set(`c-${b.uid}`, `${def?.name ?? ''} · ${formatDuration(Math.ceil((b.completesAt - now) / 1000))}`, labelAbove(b.x, b.z, 1.2), 'pin-build');
      } else if (status.kind === 'stopped' || status.kind === 'disconnected' || status.kind === 'understaffed') {
        keep.add(`s-${b.uid}`);
        const warning = status.kind === 'disconnected' ? 'بلا طريق' : status.kind === 'understaffed' ? `ينقصه ${professionName(status.profession)}` : `ينقصه ${status.missing.map(resourceName).join('، ')}`;
        labels.set(`s-${b.uid}`, warning, labelAbove(b.x, b.z, 1.1), 'pin-warn');
      }
      if (status.kind !== 'constructing' && !completed.has(b.uid)) {
        completed.add(b.uid);
        toast.show(`اكتمل بناء ${def?.name ?? ''}`);
      }
    }
    for (const key of labels.keys()) if (!keep.has(key)) labels.remove(key);

    if (force || now - lastHud >= HUD_MS) {
      lastHud = now;
      refreshAllowed();
      renderResources(root, defs, state, netRates(state, defs, now), capacityAt(state, defs, now), stockTiers(state, defs, now));
      renderCivic(root, stageById(defs, state.stage).name, state.population, housingCapacity(state, defs, now), nextStage(defs, state.stage));
      renderClock(root, game.dayNight.dayFraction, cityDay.gate ? cityDay.gateState.state : null);
      buildBar.update(state, now);
      ministries.refresh();
      tools.refresh();
      panel.refresh();
      // الناس قرب ما تنظر إليه الكاميرا / People near what the camera looks at
      const look = game.camera.camera.target;
      const focus = tileAtPoint(world, look.x, look.z) ?? settlementTile;
      // الغابة المحيطة خارج الحدود يقصدها الحطابون / The surrounding forest past the border is where woodcutters go
      const owned = new Set(state.territory);
      const inner = firstRadius + defs.world.frontierGap;
      const founded = foundingPlace(state);
      const woods = (x: number, z: number) => {
        const d = Math.max(Math.abs(x - founded.x), Math.abs(z - founded.z));
        return forest && !owned.has(tileKey(x, z)) && d > inner && d <= inner + defs.world.frontierDepth;
      };
      cityDay.sync(state, now);
      wild.sync(state, defs, cityDay.gate?.opening ?? null);
      carts.sync(state.population);
      people.sync(state, defs, focus, roadLayout, woods);
      // الخريطة المصغرة من البيانات: المكامن بلون موردها، والمباني بلون فاتح / The minimap from data: deposits in their resource's colour, buildings light
      const woodTiles = new Set(world.deposits.filter((d) => d.resourceId === 'wood').flatMap((d) => d.tiles));
      const resourceColor = (id: string) => defs.resources.find((r) => r.id === id)?.color ?? '#999';
      const model = (id: string) => byId.get(id)?.model;
      minimap.setView({
        territory: state.territory,
        forest: (x, z) => woods(x, z) || woodTiles.has(tileKey(x, z)),
        water: waterTiles(defs, world, state),
        fertile: new Set((state.foundDeposits ?? []).filter((d) => d.resourceId === 'food').flatMap((d) => d.tiles)),
        roads: state.roads.map((r) => r.edge),
        canals: state.walls.filter((w) => model(w.buildingId) === 'canal').map((w) => w.edge),
        walls: state.walls.filter((w) => model(w.buildingId) === 'wall' || model(w.buildingId) === 'gate').map((w) => w.edge),
        buildings: [
          ...knownDeposits(world, state).filter((d) => d.resourceId !== 'food' && d.resourceId !== 'wood').flatMap((d) => d.tiles.map((k) => {
            const [x, z] = k.split(',').map(Number);
            return { x, z, color: resourceColor(d.resourceId) };
          })),
          ...state.buildings.filter((b) => !PAVING_MODELS.has(model(b.buildingId) ?? '')).map((b) => ({ x: b.x, z: b.z, color: '#f1e8d6' })),
        ],
        centre: settlementTile,
      });
    }
  }

  window.setInterval(() => refresh(), TICK_MS);
  const saveNow = () => {
    session.persist();
    travel.save(Date.now());
    saveSceneTime(game.dayNight.dayFraction);
  };
  window.setInterval(saveNow, AUTOSAVE_MS);
  window.addEventListener('pagehide', saveNow);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && saveNow());

  // دولة جديدة: ضغطتان للتأكيد، ثم يُمسح الحفظ وتبدأ اللعبة من اختيار الموقع / New nation: two taps, then the save is wiped
  let pendingReset = 0;
  root.addEventListener('click', (e) => {
    if (!(e.target as HTMLElement).closest('[data-action="new-nation"]')) return;
    const now = Date.now();
    if (now > pendingReset) {
      pendingReset = now + CONFIRM_MS;
      return toast.show(`اضغط «دولة جديدة» مرة أخرى خلال ${formatNumber(CONFIRM_MS / 1000)} ثوانٍ لحذف دولتك الحالية والبدء من جديد`);
    }
    session.abandon();
    clearVillages();
    location.reload();
  });

  game.scene.onAfterRenderObservable.add(() => {
    confirm.update();
    radial.update();
    labels.update();
    const cam = game.camera.camera;
    minimap.update(cam.target.x, cam.target.z, -Math.PI / 2 - cam.alpha);
  });

  const start = game.tileAnchor(settlementTile);
  // البداية تُظهر البوابة والسوق مع مجمع الحكم / The opening view shows the gate and its market with the compound
  const entrance = cityGate(gateEdges(session.state), settlementTile);
  const gateAt = entrance && game.tileAnchor(entrance);
  game.camera.focus(gateAt ? (start.x + gateAt.x) / 2 : start.x, gateAt ? (start.z + gateAt.z) / 2 : start.z);
  game.camera.camera.radius = APP_CONFIG.camera.startRadiusTiles * world.settings.tileSize;
  refresh(true);
  // الغطاء يُرفع بعد رسم القصر والمباني والنخيل بخاماتها، ثم تظهر رسالة البداية / The cover lifts once the palace, buildings and palms are drawn with their textures, and only then the start message shows
  void liftCover(() => !!settlement && game.nature.ready && !game.library.busy && game.scene.isReady()).then(announceStart);

  /** رسالة البداية / Start message */
  function announceStart(): void {
    const s = session.start;
    travel.arrive();
    if (place) return;
    if (worldChanged) {
      toast.show('تغيّر شكل العالم في قاعدة البيانات أو في اللعبة، فبدأت دولة جديدة', 6000);
    } else if (s.kind === 'new') {
      toast.show(`خطّط المنطقة أولًا: ارسم الطرق على خطوط الشبكة من حول ${governmentName}، ثم ابنِ على القطع المطلة عليها`, 8000);
    } else if (s.resume.creditedMs >= 60_000) {
      const gained = Object.entries(s.resume.gained).map(([id, n]) => `${formatNumber(Math.floor(n))} ${resourceName(id)}`).join('، ');
      const capped = s.resume.awayMs > s.resume.creditedMs ? ` (حُسبت أول ${formatNumber(defs.world.offlineCapHours)} ساعات فقط)` : '';
      if (gained) toast.show(`أثناء غيابك أنتجت الدولة: ${gained}${capped}`, 7000);
    }
  }
}
