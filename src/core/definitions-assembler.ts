// مسؤولية الملف: تجميع جداول قاعدة البيانات الخام في تعريفات لعبة كاملة ومرتبة
// File responsibility: assembles raw database tables into complete, ordered game definitions

import type {
  AnimalKind, Barrier, BuildingLevel, BuildingStyle, DepositType, EntityType, GameDefinitions, GovernmentLevel, PlacementZone, Profession, Stage, ThreatKind, WallStyle, WorldSettings,
} from './types';

/** صف خام بترتيب اختياري / Raw row with optional ordering */
interface Ordered {
  order?: number | null;
}

/** صف (مبنى، مورد، كمية في الدقيقة) / (building, resource, per-minute) row */
type PerMinuteRow = { buildingId: string; resourceId: string; perMinute: number | null };

/** الجداول كما يرسلها الخادم / Tables as sent by the server */
export interface RawTables {
  world: Partial<WorldSettings>;
  terrain: GameDefinitions['terrain'];
  resources: (GameDefinitions['resources'][number] & Ordered)[];
  buildingCategories: (GameDefinitions['buildingCategories'][number] & Ordered)[];
  buildings: ({
    id: string; name: string; category: string; allowedTerrain: string[]; buildSeconds: number;
    requiresTech: string; stage: string; housing: number | null; model: string; requiresRoad: boolean; requiresDeposit?: string;
    profession?: string; workers?: number | null; requiredPopulation?: number | null; requiredBuildings?: string[]; zone?: string; soldierBeds?: number | null;
  } & Ordered)[];
  buildingCosts: { buildingId: string; resourceId: string; amount: number | null }[];
  buildingProduction: PerMinuteRow[];
  buildingConsumption: PerMinuteRow[];
  stages: (Omit<Stage, 'order' | 'requiredBuildings' | 'upgradeCost'> & { order: number | null; requiredBuildings?: string[]; upgradeCost?: string[] })[];
  ministries: (GameDefinitions['ministries'][number] & Ordered)[];
  contextCommands: { entityType: EntityType; id: string; name: string; icon: string; order: number | null }[];
  /** اختياري: لا يرسله خادم أقدم من إضافة العالم والمكامن / Optional: absent from servers older than the world addition */
  depositTypes?: (DepositType & { count: number | null })[];
  /** اختيارية: لا يرسلها خادم أقدم من إضافة الاقتصاد الحي / Optional: absent from servers older than the living economy addition */
  professions?: Profession[];
  storage?: { buildingId: string; resourceId: string; capacity: number | null }[];
  marketPrices?: { resourceId: string; buyPrice: number | null; sellPrice: number | null }[];
  /** اختيارية: لا يرسلها خادم أقدم من إضافة الجيش / Optional: absent from servers older than the army addition */
  soldierTypes?: { id: string; name: string; rank: number | null; cost?: string[]; trainSeconds: number | null; foodPerMinute: number | null }[];
  /** اختيارية: لا يرسلها خادم أقدم من إضافة متانة السور / Optional: absent from servers older than the wall strength addition */
  villages?: {
    id: string; name: string; specialty: string; icon: string; color: string; discoverLevel: number | null; angle: number | null; distance: number | null; barrier?: string;
    level: number | null; seed: number | null; product: string; needs?: string[]; stock: number | null; guards: number | null; buildings?: string[]; description: string;
  }[];
  /** اختيارية: لا يرسلها خادم أقدم من إضافة الصيد والاعتداءات / Optional: absent from servers older than the hunting and raids addition */
  animals?: {
    id: string; name: string; role: string; governmentLevel: number | null; max: number | null; regrowPercent: number | null; food: number | null; gold: number | null;
    perTrip: number | null; tripMinutes: number | null; cost?: string[]; riskPercent: number | null; description: string;
  }[];
  threats?: {
    id: string; name: string; role: string; governmentLevel: number | null; everyMinutes: number | null; strength: number | null; growthPercent: number | null;
    lossPercent: number | null; woundPercent: number | null; large?: boolean; description: string;
  }[];
  /** اختيارية: لا يرسلها خادم أقدم من إضافة المستشارين / Optional: absent from servers older than the advisors addition */
  advisors?: ({ id: string; name: string; focus: string; color: string } & Ordered)[];
  wallLevels?: { level: number | null; name: string; strength: number | null; governmentLevel: number | null; cost?: string[]; seconds: number | null; description: string }[];
  /** اختيارية: لا يرسلها خادم أقدم من إضافة مستويات القرية / Optional: absent from servers older than the village levels addition */
  governmentLevels?: {
    level: number | null; name: string; stage: string; population: number | null; requiredBuildings?: string[]; upgradeCost?: string[];
    maxBuildingLevel: number | null; wallStyle: string; description: string; expansionParcels?: number | null; expansionPool?: string;
  }[];
  buildingLevels?: { level: number | null; productionFactor: number | null; populationFactor: number | null; costPercent: number | null; timePercent: number | null; style: string }[];
  startBuildings?: ({ buildingId: string } & Ordered)[];
  frontierResources?: { depositTypeId: string; chance: number | null; minLevel: number | null; minRichness: number | null; maxRichness: number | null; nearWater?: boolean }[];
}

/** "gold:500" ← { gold: 500 }؛ الأرقام العربية مقبولة / "gold:500" → { gold: 500 }; Arabic digits accepted */
export function parseAmounts(items: string[] | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of items ?? []) {
    const [id, value] = String(item).split(/[:：]/).map((s) => s.trim());
    const n = Number(String(value ?? '').replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)));
    if (id && Number.isFinite(n) && n > 0) out[id] = (out[id] ?? 0) + n;
  }
  return out;
}

/** الجداول التي لا تعمل اللعبة بدونها / Tables the game cannot run without */
export const RAW_TABLE_IDS: (keyof RawTables)[] = [
  'world', 'terrain', 'resources', 'buildingCategories', 'buildings', 'buildingCosts',
  'buildingProduction', 'buildingConsumption', 'stages', 'ministries', 'contextCommands',
];

const REQUIRED_WORLD: (keyof WorldSettings)[] = [
  'seed', 'tilesX', 'tilesZ', 'tileSize', 'vertsPerTile', 'seaLevel', 'heightScale', 'depthScale',
  'noiseScale', 'moistureScale', 'islandFalloff', 'nationName', 'capitalName', 'capitalTerrain', 'defaultQuality',
  'startSiteCount', 'populationGrowthPerMinute', 'maxConcurrentBuilds', 'moveCostPercent', 'demolishRefundPercent',
  'dayLengthMinutes', 'offlineCapHours', 'annexResource', 'annexCost',
];

/**
 * إعدادات أُضيفت لاحقًا: إن لم تصل من خادم أقدم تُستخدم قيمة السلوك السابق حتى لا تتوقف اللعبة
 * Settings added later: if an older server omits them, the previous behaviour applies so the game keeps running
 */
const BACKWARD_COMPATIBLE: Partial<WorldSettings> = {
  annexBlockSize: 1,
  // بلا مناطق مسطحة ولا سلاسل ولا بحيرات مضافة، وكل المكامن ظاهرة، والمسح مجاني
  // No added flat zones, ranges or lakes; every deposit visible; surveying is free
  flatZoneRadius: 0,
  massifCount: 0,
  massifRadius: 0,
  lakeCount: 0,
  lakeRadius: 0,
  discoveryRadius: 9999,
  surveyRadius: 0,
  surveyResource: '',
  surveyCost: 0,
  governmentName: '',
  worldMode: 'continent',
  marketBuilding: '',
  developmentBuilding: '',
  // بلا توجيه بناء / No placement guidance
  adminZoneRadius: 0,
  residentialZoneRadius: 0,
  industrialRoadDistance: 0,
  // مبنى الحكم مربع واحد، وموارد البداية خارج القرية كما كانت / A one-tile government building; starter resources outside the village as before
  governmentRadius: 0,
  starterDepositDistance: 0,
  // بلا غابة محيطة: الضم الفوري بالذهب كما كان / No surrounding forest: instant annexing for gold as before
  clearingSeconds: 0,
  clearingWood: 0,
  frontierDepth: 0,
  frontierGap: 0,
  // بلا مبنى هندسة / No engineering building
  engineeringBuilding: '',
  engineeringMoveCostPercent: 0,
  // الزراعة بكامل إنتاجها في كل أرض، وبلا برك ولا شرط ماء / Farming at full output on any land, with no ponds and no water rule
  plainFarmPercent: 100,
  frontierPonds: 0,
  fertileWaterDistance: 0,
  fertileAwayPercent: 100,
  // بلا ري / No irrigation
  irrigationSpeedPercent: 100,
  // تعمل المسطحات بهذه القيمة حتى تصل من الشيت / Water bodies run on this value until the sheet provides it
  pondWaterPerTile: 2,
  // المخازن المتخصصة / Specialised stores
  storeReach: 3,
  watchTowerReach: 4,
  // القوافل تعمل حين تصل القرى من الشيت / Caravans work once the villages arrive from the sheet
  caravanSpeed: 10,
  caravanCapacity: 300,
  maxCaravans: 3,
  caravanCost: {},
  scoutCost: {},
  scoutSpeedPercent: 100,
  barrierPercents: {},
  intelFreshHours: 12,
  villageBuyPercent: 100,
  villageSellPercent: 100,
  loyaltyPerNeed: 8,
  loyaltyPerGift: 14,
  loyaltyPerTrade: 3,
  loyaltyToJoin: 80,
  loyaltyDecayPerHour: 2,
  needMinutes: 20,
  tributePercent: 33,
  tributeMinutes: 10,
  villageHallName: '',
  villageMaxLevel: 7,
  // الصيد والاعتداءات تعمل حين تصل جداولها من الشيت / Hunting and raids work once their tables arrive from the sheet
  huntingCamp: '',
  huntingLevel: 8,
  herdFloorPercent: 10,
  raidWarningSeconds: 180,
  raidMaxLossPercent: 5,
  ransomPercent: 3,
  awayRaidsMax: 3,
  // الديوان يعمل حين يصل مستشاروه من الشيت / The council works once its advisors arrive from the sheet
  councilReservePercent: 20,
  councilForecastMinutes: 60,
  maxEscort: 6,
  roadPostCost: {},
  roadPostSoldiers: 2,
  hospitalBuilding: '',
  hospitalBeds: 4,
  healMinutes: 10,
  // البوابات الرئيسية: تعمل بهذه القيمة حتى تصل من الشيت / Main gates run on this value until the sheet provides it
  moreGatesLevel: 5,
  // اقتراح نقل المركز / Suggesting the centre's move
  recentreDistance: 2,
  // المخزن المركزي / The central store
  centralStoreLevel: 7,
  centralRefillPercent: 30,
  // التدريب يعمل حين تصل مهنته من الشيت / Training works once its trade arrives from the sheet
  publicTrade: '',
  trainingSeconds: 60,
  trainingGold: 10,
  schoolBuilding: '',
  schoolTrainingPercent: 50,
  // الجيش يعمل حين تصل أنواع جنوده من الشيت / The army works once its soldier types arrive from the sheet
  buildingUnlocks: {},
  barracksBuilding: '',
  commandBuilding: '',
  guardsHouse: '',
  mosqueBuilding: '',
  prayerTimes: [],
  demotionMinutes: 10,
  // يوم المدينة شكلي، فيعمل بهذه الساعات حتى تصل من الشيت / The city's day is only visual, so it runs on these hours until the sheet provides them
  gateOpenHour: 5.5,
  gateCloseHour: 18.5,
  marketOpenHour: 6.5,
  marketCloseHour: 17.5,
};

const WALL_STYLES: WallStyle[] = ['stakes', 'palisade', 'stone'];
const BUILDING_STYLES: BuildingStyle[] = ['wood', 'stone'];
const known = <T extends string>(list: T[], raw: string | undefined): T | null => {
  const v = String(raw ?? '').trim().toLowerCase() as T;
  return list.includes(v) ? v : null;
};

/**
 * مستويات الحكم من جدولها، وإلا مستوى لكل مرحلة بشروطها (خادم أقدم) فتبقى الترقية كما كانت
 * Government levels from their table, otherwise one level per stage with its conditions (older server), so upgrading works as before
 */
function governmentLevels(raw: RawTables['governmentLevels'], stages: Stage[]): GovernmentLevel[] {
  const rows = (raw ?? []).filter((r) => r.level && r.stage && stages.some((s) => s.id === r.stage)).sort((a, b) => a.level! - b.level!);
  if (!rows.length) {
    return stages.map((s, i) => ({
      level: i + 1, name: s.name, stage: s.id, population: s.population, requiredBuildings: s.requiredBuildings, upgradeCost: s.upgradeCost,
      maxBuildingLevel: 1, wallStyle: null, description: s.description, expansionParcels: null, expansionPool: s.id,
    }));
  }
  return rows.map((r, i) => ({
    level: i + 1, name: r.name, stage: r.stage, population: r.population ?? 0, requiredBuildings: (r.requiredBuildings ?? []).filter(Boolean),
    upgradeCost: parseAmounts(r.upgradeCost), maxBuildingLevel: Math.max(1, r.maxBuildingLevel ?? 1), wallStyle: known(WALL_STYLES, r.wallStyle), description: r.description,
    expansionParcels: typeof r.expansionParcels === 'number' ? r.expansionParcels : null,
    // بلا مجموعة: كل مستوى حصة مستقلة / No pool: each level is its own
    expansionPool: String(r.expansionPool ?? '').trim() || `level${i + 1}`,
  }));
}

/** مستويات المباني من جدولها، وإلا مستوى واحد بلا مضاعفات (خادم أقدم) / Building levels from their table, otherwise one plain level (older server) */
function buildingLevels(raw: RawTables['buildingLevels']): BuildingLevel[] {
  const rows = (raw ?? []).filter((r) => r.level).sort((a, b) => a.level! - b.level!);
  if (!rows.length) return [{ level: 1, productionFactor: 1, populationFactor: 1, costPercent: 0, timePercent: 0, style: null }];
  return rows.map((r, i) => ({
    level: i + 1, productionFactor: r.productionFactor ?? 1, populationFactor: r.populationFactor ?? 1,
    costPercent: r.costPercent ?? 0, timePercent: r.timePercent ?? 0, style: known(BUILDING_STYLES, r.style),
  }));
}

const BARRIERS: Barrier[] = ['none', 'mountain', 'river', 'desert', 'forest'];

/** القرى البعيدة؛ قرية منتجها أو مبانيها غير معروفة تُترك مبانيها المعروفة وحدها / The far villages; unknown buildings are dropped from a village */
function villages(raw: RawTables): GameDefinitions['villages'] {
  const ids = new Set(raw.buildings.map((b) => b.id));
  return (raw.villages ?? []).filter((v) => v.id && raw.resources.some((r) => r.id === v.product)).map((v) => ({
    id: v.id, name: v.name, specialty: v.specialty, icon: v.icon, color: v.color, discoverLevel: v.discoverLevel ?? 1, angle: v.angle ?? 0,
    distance: Math.max(1, v.distance ?? 1), barrier: known(BARRIERS, v.barrier) ?? 'none', level: Math.max(1, v.level ?? 1), seed: v.seed ?? 1,
    product: v.product, needs: parseAmounts(v.needs), stock: v.stock ?? 0, guards: v.guards ?? 0, buildings: (v.buildings ?? []).filter((id) => ids.has(id)),
    description: v.description,
  }));
}

const ANIMAL_ROLES: AnimalKind['role'][] = ['daily', 'trip', 'danger'];
const THREAT_ROLES: ThreatKind['role'][] = ['signs', 'wolves', 'theft', 'ambush', 'band'];

/** الحيوانات البرية؛ ما دوره غير معروف يُترك / Wild animals; one with an unknown role is dropped */
const animals = (raw: RawTables): AnimalKind[] => (raw.animals ?? []).flatMap((a) => {
  const role = known(ANIMAL_ROLES, a.role);
  return a.id && role && (a.max ?? 0) > 0 ? [{
    id: a.id, name: a.name, role, governmentLevel: a.governmentLevel ?? 1, max: a.max!, regrowPercent: a.regrowPercent ?? 0, food: a.food ?? 0, gold: a.gold ?? 0,
    perTrip: a.perTrip ?? 0, tripMinutes: a.tripMinutes ?? 0, cost: parseAmounts(a.cost), riskPercent: a.riskPercent ?? 0, description: a.description,
  }] : [];
});

const threats = (raw: RawTables): ThreatKind[] => (raw.threats ?? []).flatMap((t) => {
  const role = known(THREAT_ROLES, t.role);
  return t.id && role && (t.everyMinutes ?? 0) > 0 ? [{
    id: t.id, name: t.name, role, governmentLevel: t.governmentLevel ?? 1, everyMinutes: t.everyMinutes!, strength: t.strength ?? 0, growthPercent: t.growthPercent ?? 0,
    lossPercent: t.lossPercent ?? 0, woundPercent: t.woundPercent ?? 0, large: t.large === true, description: t.description,
  }] : [];
});

const ZONES: PlacementZone[] = ['residential', 'administrative', 'industrial', 'agricultural', 'storage', 'outer'];

/** منطقة معروفة أو null (القيمة الفارغة أو غير المعروفة بلا اقتراح) / A known zone or null (empty or unknown means no suggestion) */
function zoneOf(raw: string | undefined): PlacementZone | null {
  const zone = String(raw ?? '').trim().toLowerCase() as PlacementZone;
  return ZONES.includes(zone) ? zone : null;
}

/**
 * إعدادات العالم مع قيم التوافق للخوادم القديمة؛ نوع عالم غير معروف يُعامل كقارة
 * World settings with backward-compatible defaults; an unknown world mode is treated as a continent
 */
function worldSettings(raw: Partial<WorldSettings>): WorldSettings {
  const world = { ...BACKWARD_COMPATIBLE, ...raw } as WorldSettings;
  const mode = String(world.worldMode ?? '').trim().toLowerCase();
  /** قائمة "معرف:كمية" من الشيت، أو قاموس القيمة الاحتياطية / An "id:amount" list from the sheet, or the fallback's record */
  const amounts = (v: unknown): Record<string, number> => (Array.isArray(v) ? parseAmounts(v) : ((v as Record<string, number>) ?? {}));
  return {
    ...world, worldMode: mode === 'flat' ? 'flat' : 'continent',
    buildingUnlocks: { ...amounts(world.buildingUnlocks), ...(world.huntingCamp && { [world.huntingCamp]: world.huntingLevel }) },
    roadPostCost: amounts(world.roadPostCost),
    caravanCost: amounts(world.caravanCost), scoutCost: amounts(world.scoutCost), barrierPercents: amounts(world.barrierPercents),
  };
}

/** جمع صفوف (مبنى، مورد، كمية) في قاموس لكل مبنى / Sum (building, resource, amount) rows per building */
function perBuilding<T extends { buildingId: string; resourceId: string }>(rows: T[], amount: (r: T) => number | null) {
  const out = new Map<string, Record<string, number>>();
  for (const r of rows) {
    const entry = out.get(r.buildingId) ?? {};
    entry[r.resourceId] = (entry[r.resourceId] ?? 0) + (amount(r) ?? 0);
    out.set(r.buildingId, entry);
  }
  return out;
}

const byOrder = (a: Ordered, b: Ordered): number => (a.order ?? 0) - (b.order ?? 0);

/**
 * يبني التعريفات ويتحقق من اكتمال إعدادات العالم ووجود مرحلة واحدة على الأقل
 * Builds definitions and validates complete world settings and at least one stage
 */
export function assembleDefinitions(raw: RawTables, version: string): GameDefinitions {
  const missing = REQUIRED_WORLD.filter((k) => raw.world[k] === undefined || raw.world[k] === null);
  if (missing.length) throw new Error(`إعدادات العالم ناقصة: ${missing.join('، ')}. شغّل آخر دالة إضافة في Apps Script`);
  if (!raw.stages.length) throw new Error('جدول مراحل التطور فارغ. شغّل آخر دالة إضافة في Apps Script');

  const costs = perBuilding(raw.buildingCosts, (r) => r.amount);
  const production = perBuilding(raw.buildingProduction, (r) => r.perMinute);
  const consumption = perBuilding(raw.buildingConsumption, (r) => r.perMinute);
  const stages: Stage[] = [...raw.stages].sort(byOrder).map((s, i) => ({
    id: s.id, name: s.name, order: s.order ?? i + 1, population: s.population ?? 0, territoryRadius: s.territoryRadius ?? 0, description: s.description,
    requiredBuildings: (s.requiredBuildings ?? []).filter(Boolean), upgradeCost: parseAmounts(s.upgradeCost),
  }));
  // سعة كل مخزن لكل مورد / Each store's capacity per resource
  const storage = new Map<string, Record<string, number>>();
  for (const r of raw.storage ?? []) {
    if (!r.buildingId || !r.resourceId || !r.capacity) continue;
    storage.set(r.buildingId, { ...(storage.get(r.buildingId) ?? {}), [r.resourceId]: (storage.get(r.buildingId)?.[r.resourceId] ?? 0) + r.capacity });
  }

  const menus = new Map<EntityType, RawTables['contextCommands']>();
  for (const c of raw.contextCommands) menus.set(c.entityType, [...(menus.get(c.entityType) ?? []), c]);

  return {
    version,
    world: worldSettings(raw.world),
    terrain: raw.terrain.map(({ id, name, color, priority, minElevation, maxElevation, minMoisture, maxMoisture, isWater, requiresWaterNeighbor }) => ({
      id, name, color, priority, minElevation, maxElevation, minMoisture, maxMoisture, isWater, requiresWaterNeighbor,
    })),
    resources: [...raw.resources].sort(byOrder).map(({ id, name, icon, color, startAmount, baseCapacity }) => ({
      id, name, icon, color, startAmount, baseCapacity: typeof baseCapacity === 'number' && baseCapacity > 0 ? baseCapacity : null,
    })),
    buildingCategories: [...raw.buildingCategories].sort(byOrder).map(({ id, name }) => ({ id, name })),
    buildings: [...raw.buildings].sort(byOrder).map((b) => ({
      id: b.id,
      name: b.name,
      category: b.category,
      allowedTerrain: b.allowedTerrain,
      buildSeconds: b.buildSeconds,
      cost: costs.get(b.id) ?? {},
      production: production.get(b.id) ?? {},
      consumption: consumption.get(b.id) ?? {},
      requiresTech: b.requiresTech || null,
      // مبنى بلا مرحلة يُفتح من البداية / A building with no stage is open from the start
      stage: b.stage || stages[0].id,
      housing: b.housing ?? 0,
      model: b.model,
      requiresRoad: b.requiresRoad === true,
      requiresDeposit: b.requiresDeposit || null,
      profession: b.profession || null,
      workers: b.workers ?? 0,
      requiredPopulation: b.requiredPopulation ?? 0,
      requiredBuildings: (b.requiredBuildings ?? []).filter(Boolean),
      storage: storage.get(b.id) ?? {},
      zone: zoneOf(b.zone),
      soldierBeds: b.soldierBeds ?? 0,
    })),
    stages,
    deposits: (raw.depositTypes ?? []).map(({ id, name, resourceId, place, count, icon, color }) => ({ id, name, resourceId, place, count: count ?? 0, icon, color })),
    ministries: [...raw.ministries].sort(byOrder).map(({ id, name, description }) => ({ id, name, description })),
    contextMenus: [...menus].map(([entityType, list]) => ({
      entityType,
      commands: [...list].sort(byOrder).map(({ id, name, icon }) => ({ id, name, icon })),
    })),
    professions: (raw.professions ?? []).map(({ id, name, icon, color }: Profession) => ({ id, name, icon, color })),
    marketPrices: (raw.marketPrices ?? []).filter((p) => p.resourceId).map((p) => ({ resourceId: p.resourceId, buyPrice: p.buyPrice ?? 0, sellPrice: p.sellPrice ?? 0 })),
    soldierTypes: [...(raw.soldierTypes ?? [])].filter((t) => t.id).sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
      .map((t) => ({ id: t.id, name: t.name, cost: parseAmounts(t.cost), trainSeconds: t.trainSeconds ?? 0, foodPerMinute: t.foodPerMinute ?? 0 })),
    wallLevels: [...(raw.wallLevels ?? [])].filter((l) => l.level).sort((a, b) => a.level! - b.level!)
      .map((l) => ({ level: l.level!, name: l.name, strength: l.strength ?? 0, governmentLevel: l.governmentLevel ?? 1, cost: parseAmounts(l.cost), seconds: l.seconds ?? 0, description: l.description })),
    villages: villages(raw),
    advisors: [...(raw.advisors ?? [])].filter((a) => a.id).sort(byOrder).map(({ id, name, focus, color }) => ({ id, name, focus, color })),
    animals: animals(raw),
    threats: threats(raw),
    governmentLevels: governmentLevels(raw.governmentLevels, stages),
    buildingLevels: buildingLevels(raw.buildingLevels),
    startBuildings: [...(raw.startBuildings ?? [])].sort(byOrder).map((r) => r.buildingId).filter((id) => raw.buildings.some((b) => b.id === id)),
    frontierResources: (raw.frontierResources ?? [])
      .filter((r) => (raw.depositTypes ?? []).some((d) => d.id === r.depositTypeId) && (r.chance ?? 0) > 0)
      .map((r) => {
        const min = r.minRichness ?? 1;
        return {
          depositTypeId: r.depositTypeId, chance: r.chance!, minLevel: Math.max(1, r.minLevel ?? 1), minRichness: min, maxRichness: Math.max(min, r.maxRichness ?? min),
          nearWater: r.nearWater === true,
        };
      }),
  };
}
