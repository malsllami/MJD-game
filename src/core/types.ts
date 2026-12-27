// مسؤولية الملف: أنواع بيانات تعريف اللعبة (تأتي من قاعدة البيانات) وأنواع العالم المولَّد وحالة الدولة
// File responsibility: game-definition types (sourced from the database), generated-world types and nation state

/** مستوى جودة الرسوم / Graphics quality level */
export type QualityLevel = 'low' | 'medium' | 'high';

/** أنواع العناصر التي يمكن تحديدها في العالم / Selectable entity kinds */
export type EntityType = 'city' | 'empty_tile' | 'building' | 'mine' | 'port' | 'unit' | 'nation';

/** إعدادات توليد العالم وبداية اللعبة / World generation and game start settings */
export interface WorldSettings {
  seed: number;
  tilesX: number;
  tilesZ: number;
  tileSize: number;
  vertsPerTile: number;
  seaLevel: number;
  heightScale: number;
  depthScale: number;
  noiseScale: number;
  moistureScale: number;
  islandFalloff: number;
  nationName: string;
  capitalName: string;
  /** أنواع الأرض المسموح أن تبدأ عليها القرية / Terrain the first village may start on */
  capitalTerrain: string[];
  defaultQuality: QualityLevel | 'auto';
  startSiteCount: number;
  populationGrowthPerMinute: number;
  maxConcurrentBuilds: number;
  moveCostPercent: number;
  demolishRefundPercent: number;
  /** مدة يوم اللعبة بالدقائق الحقيقية؛ صفر = ساعة الجهاز / Game day length in real minutes; 0 = device clock */
  dayLengthMinutes: number;
  offlineCapHours: number;
  annexResource: string;
  annexCost: number;
  /** طول ضلع قطعة الأرض التي تُضم دفعة واحدة / Side length of the land parcel annexed at once */
  annexBlockSize: number;
  /** توليد العالم: المنطقة المسطحة حول مواقع العاصمة، والسلاسل الجبلية، والبحيرات / World shape: flat capital zones, ranges, lakes */
  flatZoneRadius: number;
  massifCount: number;
  massifRadius: number;
  lakeCount: number;
  lakeRadius: number;
  /** الاكتشاف والمسح / Discovery and survey */
  discoveryRadius: number;
  surveyRadius: number;
  surveyResource: string;
  surveyCost: number;
  governmentName: string;
  /** شكل العالم: أرض مستوية متصلة، أو قارة بجبال وبحيرات / World shape: connected flat land, or a continent with ranges and lakes */
  worldMode: WorldMode;
  /** معرف مبنى السوق، أو فارغ / The market building's id, or empty */
  marketBuilding: string;
  /** معرف مبنى التطوير، أو فارغ / The development building's id, or empty */
  developmentBuilding: string;
  /** توجيه البناء بعدد المربعات؛ صفر يلغي اقتراح تلك المنطقة / Placement guidance in tiles; zero turns that zone's suggestion off */
  adminZoneRadius: number;
  residentialZoneRadius: number;
  industrialRoadDistance: number;
  /** المربعات المحجوزة حول مبنى الحكم لساحته وحديقته (1 = 3 × 3) / Tiles reserved around the government building (1 = 3 × 3) */
  governmentRadius: number;
  /** بعد موارد البداية عن مبنى الحكم داخل القرية؛ صفر = خارجها / Starter resources' distance inside the village; zero = outside it */
  starterDepositDistance: number;
  /** مدة قطع قطعة الغابة بالثواني؛ صفر = الضم الفوري بالذهب / Seconds to clear a forest parcel; zero = instant annexing for gold */
  clearingSeconds: number;
  /** الخشب الناتج عن كل قطعة / Wood yielded by each parcel */
  clearingWood: number;
  /** عرض الغابة الكثيفة حول القرية الأولى بالمربعات / Width of the dense forest around the first village in tiles */
  frontierDepth: number;
  /** مربعات فارغة بين القرية الأولى والغابة / Empty tiles between the first village and the forest */
  frontierGap: number;
  /** مبنى الهندسة ونسبة تكلفة النقل حين يعمل / The engineering building and the move cost percentage while it runs */
  engineeringBuilding: string;
  engineeringMoveCostPercent: number;
  /** إنتاج المزرعة والحظيرة على أرض غير خصبة بالمئة / A farm's and barn's output on non-fertile land, in percent */
  plainFarmPercent: number;
  /** البرك الطبيعية حول القرية الأولى، وأبعد مسافة للأرض الخصبة عن الماء / Natural ponds around the first village, and fertile land's farthest distance from water */
  frontierPonds: number;
  fertileWaterDistance: number;
  /** احتمال الأرض الخصبة بعيدًا عن الماء بالمئة من احتمالها قربه / Fertile land's chance away from water, as a percent of its chance near it */
  fertileAwayPercent: number;
  /** سرعة إنتاج المزرعة المروية بالمئة / An irrigated farm's output speed, in percent */
  irrigationSpeedPercent: number;
  /** ما ينتجه كل مربع من مسطح مائي موصول بالمدينة، في الدقيقة / What each tile of a water body joined to the city gives, per minute */
  pondWaterPerTile: number;
  /** أبعد مسافة بالمربعات بين المخزن المتخصص ومنتجي موارده أو مساكنهم / The farthest a specialised store goes from its producers or their homes, in tiles */
  storeReach: number;
  /** بعد ما يحميه برج المراقبة حوله بالمربعات / How far a watch tower protects around it, in tiles */
  watchTowerReach: number;
  /** القوافل والقرى / Caravans and villages */
  caravanSpeed: number;
  caravanCapacity: number;
  maxCaravans: number;
  caravanCost: Record<string, number>;
  scoutCost: Record<string, number>;
  scoutSpeedPercent: number;
  barrierPercents: Record<string, number>;
  intelFreshHours: number;
  villageBuyPercent: number;
  villageSellPercent: number;
  loyaltyPerNeed: number;
  loyaltyPerGift: number;
  loyaltyPerTrade: number;
  loyaltyToJoin: number;
  loyaltyDecayPerHour: number;
  needMinutes: number;
  tributePercent: number;
  tributeMinutes: number;
  villageHallName: string;
  villageMaxLevel: number;
  /** الصيد: مبنى المخيم ومستوى فتحه، وأقل ما يبقى من القطيع بالنسبة المئوية / Hunting: the camp's building and unlock level, and the least of a herd that remains, in percent */
  huntingCamp: string;
  huntingLevel: number;
  herdFloorPercent: number;
  /** الاعتداءات: مهلة العصابة، وحد خسارة الاعتداء من المخزون، والفدية، وأكثر ما يقع في الغياب / Raids: a band's notice, one raid's loss limit of the stock, the ransom, and the most that happen while away */
  raidWarningSeconds: number;
  raidMaxLossPercent: number;
  ransomPercent: number;
  awayRaidsMax: number;
  /** المجلس: احتياطي كل مورد من سعته بالمئة قبل أن يغيّره اللاعب، ومدى توقع الإنتاج بالدقائق / The council: each resource's reserve as a percent of capacity until the player changes it, and how far output is forecast, in minutes */
  councilReservePercent: number;
  councilForecastMinutes: number;
  /** حماية الطرق: أكثر المرافقين لقافلة، وتكلفة نقطة الحراسة وجنودها / Road protection: a caravan's most escorts, and a guard post's cost and soldiers */
  maxEscort: number;
  roadPostCost: Record<string, number>;
  roadPostSoldiers: number;
  /** المستشفى: مبناه وأسرّته لكل مستوى، ومدة علاج المصاب بالدقائق / The hospital: its building, beds per level, and a wounded soldier's healing time in minutes */
  hospitalBuilding: string;
  hospitalBeds: number;
  healMinutes: number;
  /** مستوى الحكم الذي تُفتح عنده بوابة رئيسية لكل جهة بعد الأولى / The government level that opens a main gate on each side after the first */
  moreGatesLevel: number;
  /** أقل فرق بالمربعات بين المركز ووسط المدينة يستحق اقتراح نقله / The least distance in tiles between the centre and the city's middle worth suggesting a move */
  recentreDistance: number;
  /** مستوى الحكم الذي يُفتح عنده المخزن المركزي / The government level that opens the central store */
  centralStoreLevel: number;
  /** النسبة المئوية من سعة المخازن الفرعية التي يزودها المركزي عند الهبوط عنها / The percent of the sub-stores' capacity below which the central store refills them */
  centralRefillPercent: number;
  /** مهنة سكان المساكن العامة الذين يُدرَّبون على غيرها؛ فارغة = لا تدريب / The trade of the public homes' residents, who can train in others; empty = no training */
  publicTrade: string;
  /** مدة تدريب ساكن واحد بالثواني، وتكلفته من الذهب / Seconds and gold to train one resident */
  trainingSeconds: number;
  trainingGold: number;
  /** المدرسة، ومدة التدريب معها نسبة مئوية من المدة المعتادة / The school, and training time with it as a percent of the usual */
  schoolBuilding: string;
  schoolTrainingPercent: number;
  /** مستوى الحكم الذي يفتح مباني بعينها بدل شرط المرحلة، بصيغة "معرف:مستوى" / Government levels that open given buildings in place of the stage condition, as "id:level" */
  buildingUnlocks: Record<string, number>;
  /** مبنى الثكنة، وسكن الحراس الذي أسرّته لهم وحدهم / The barracks, and the guards' house whose beds are theirs alone */
  barracksBuilding: string;
  /** مركز القيادة الذي يعرض توزيع الجيش ونقاط ضعف السور / The command centre showing the army's posting and the wall's weak points */
  commandBuilding: string;
  guardsHouse: string;
  /** المسجد، ومواعيد الأذان بتوقيت اللعبة / The mosque, and the adhan's times in game hours */
  mosqueBuilding: string;
  prayerTimes: string[];
  /** كم دقيقة بلا غذاء تُنزل رتبة جندي واحد / Minutes without food that cost one soldier a rank */
  demotionMinutes: number;
  /** ساعات البوابة والسوق في يوم اللعبة (0 إلى 24)، للمشهد فقط / Gate and market hours in the game day (0 to 24), for the scene only */
  gateOpenHour: number;
  gateCloseHour: number;
  marketOpenHour: number;
  marketCloseHour: number;
}

/** المنطقة المقترحة للمبنى / A building's suggested zone */
export type PlacementZone = 'residential' | 'administrative' | 'industrial' | 'agricultural' | 'storage' | 'outer';

export type WorldMode = 'flat' | 'continent';

/** مكان المكمن في العالم / Where a deposit forms */
export type DepositPlace = 'mountain' | 'forest' | 'desert' | 'plain';

/** نوع مكمن: معدن في سلسلة جبلية، أو غابة، أو حقل نفط / Deposit type: ore in a range, a forest, or an oil field */
export interface DepositType {
  id: string;
  name: string;
  resourceId: string;
  place: DepositPlace;
  count: number;
  icon: string;
  color: string;
}

/** مكمن موضوع في العالم بمربعاته / A deposit placed in the world, with its tiles */
export interface Deposit {
  id: string;
  typeId: string;
  resourceId: string;
  /** مركز المكمن / Deposit centre */
  x: number;
  z: number;
  /** مربعات المكمن بصيغة "x,z" / Deposit tiles as "x,z" keys */
  tiles: string[];
  /** غنى المكمن: يضرب إنتاج منشأته (1 إن غاب) / The deposit's richness: multiplies its facility's output (1 when absent) */
  richness?: number;
}

/** احتمال ظهور نوع مكمن في قطعة غابة تُقطع / The chance a deposit type appears in a cleared forest parcel */
export interface FrontierResource {
  depositTypeId: string;
  /** بالمئة / In percent */
  chance: number;
  /** أدنى مستوى لمبنى الحكم حتى يظهر / The lowest government level at which it can appear */
  minLevel: number;
  minRichness: number;
  maxRichness: number;
  /** يرجح ظهوره قرب الماء، وبعيدًا عنه باحتمال أقل / Likelier near water, less likely away from it */
  nearWater: boolean;
}

/** قطعة غابة يجري قطعها / A forest parcel being cleared */
export interface Clearing {
  uid: string;
  tiles: string[];
  startedAt: number;
  completesAt: number;
  /** ما سيكشفه القطع، يُسحب عند بدئه ويُحفظ (null أرض فارغة؛ يغيب في حفظ أقدم) / What it reveals, drawn at its start and kept (null empty land; absent in older saves) */
  result?: Deposit | null;
  /** حصة التوسع التي يُحسب منها / The expansion pool it counts against */
  pool?: string;
}

/** نوع تضاريس وشروط تصنيف المربع إليه / Terrain type and the rule that assigns tiles to it */
export interface TerrainType {
  id: string;
  name: string;
  color: string;
  priority: number;
  minElevation: number;
  maxElevation: number;
  minMoisture: number;
  maxMoisture: number;
  isWater: boolean;
  requiresWaterNeighbor: boolean;
}

/** مورد اقتصادي / Economic resource */
export interface ResourceDef {
  id: string;
  name: string;
  icon: string;
  color: string;
  startAmount: number;
  /** السعة قبل بناء أي مخزن؛ null تعني بلا حد (خادم أقدم) / Capacity before any store; null means unlimited (older server) */
  baseCapacity: number | null;
}

/** مهنة سكان / A residents' trade */
export interface Profession {
  id: string;
  name: string;
  icon: string;
  color: string;
}

/** سعر مورد في السوق بالذهب / A resource's market price in gold */
export interface MarketPrice {
  resourceId: string;
  /** ما يدفعه اللاعب لشراء وحدة / What the player pays to buy one unit */
  buyPrice: number;
  /** ما يناله اللاعب ببيع وحدة / What the player gets for selling one unit */
  sellPrice: number;
}

/** فئة مبانٍ في شريط البناء / Building category */
export interface BuildingCategory {
  id: string;
  name: string;
}

/** مرحلة تطور: قرية، بلدة، مدينة... / Development stage: village, town, city... */
export interface Stage {
  id: string;
  name: string;
  order: number;
  /** السكان اللازمون لبلوغ المرحلة / Population needed to reach the stage */
  population: number;
  territoryRadius: number;
  description: string;
  /** المباني المكتملة اللازمة لترقية الدولة إلى هذه المرحلة / Completed buildings needed to upgrade into this stage */
  requiredBuildings: string[];
  /** تكلفة الترقية إلى هذه المرحلة / Cost of upgrading into this stage */
  upgradeCost: Record<string, number>;
}

/** طراز سور القرية: أوتاد، ثم سياج أعلى بأبراج، ثم حجر / Village wall look: stakes, then a taller palisade with towers, then stone */
export type WallStyle = 'stakes' | 'palisade' | 'stone';

/** مستوى من مستويات مبنى الحكم / A government building level */
export interface GovernmentLevel {
  level: number;
  name: string;
  /** المرحلة التي تكون فيها الدولة عند هذا المستوى / The stage the nation is in at this level */
  stage: string;
  /** شروط الترقية إلى هذا المستوى / Conditions to upgrade into this level */
  population: number;
  requiredBuildings: string[];
  upgradeCost: Record<string, number>;
  /** أعلى مستوى يُسمح للمباني بالترقية إليه / The highest level buildings may be upgraded to */
  maxBuildingLevel: number;
  /** طراز سور القرية، أو null بلا سور / The village wall look, or null for no wall */
  wallStyle: WallStyle | null;
  description: string;
  /** قطع الغابة المسموح بقطعها في حصة هذا المستوى، أو null بلا حد / The forest parcels clearable within this level's pool, or null for no limit */
  expansionParcels: number | null;
  /** مجموعة الحصة: المستويات ذات المجموعة نفسها تتشارك حصة واحدة / The pool: levels of the same pool share one quota */
  expansionPool: string;
}

/** طراز شكل المبنى حسب مستواه / A building's look by its level */
export type BuildingStyle = 'wood' | 'stone';

/** مستوى من مستويات المباني / A building level */
export interface BuildingLevel {
  level: number;
  /** يُضرب فيه الإنتاج والاستهلاك والتخزين / Multiplies output, input and storage */
  productionFactor: number;
  /** يُضرب فيه سكان المسكن وعمال المبنى / Multiplies a home's residents and a building's workers */
  populationFactor: number;
  /** تكلفة الترقية إلى هذا المستوى ومدتها كنسبة من تكلفة البناء ومدته / Upgrade cost and time as % of the build cost and time */
  costPercent: number;
  timePercent: number;
  /** شكل المبنى، أو null فيتبع مرحلة الدولة (خادم أقدم) / The look, or null to follow the nation's stage (older server) */
  style: BuildingStyle | null;
}

/** تعريف مبنى / Building definition */
export interface BuildingDef {
  id: string;
  name: string;
  category: string;
  allowedTerrain: string[];
  buildSeconds: number;
  cost: Record<string, number>;
  /** الإنتاج والاستهلاك في الدقيقة لكل مورد / Output and input per minute by resource */
  production: Record<string, number>;
  consumption: Record<string, number>;
  requiresTech: string | null;
  /** المرحلة التي يُفتح فيها / Stage that unlocks it */
  stage: string;
  /** عدد السكان الذين يسكنونه / Residents it houses */
  housing: number;
  /** شكل المجسم ثلاثي الأبعاد / 3D model style */
  model: string;
  /** لا يُبنى ولا يعمل إلا بجوار طريق متصل بالقرية / Builds and runs only next to a road connected to the village */
  requiresRoad: boolean;
  /** معرف المورد الذي يجب أن يُبنى المبنى على مكمنه، أو null / Resource whose deposit the building must sit on, or null */
  requiresDeposit: string | null;
  /** للسكن: مهنة سكانه؛ ولغيره: مهنة عماله؛ أو null / Housing: its residents' trade; others: its workers' trade; or null */
  profession: string | null;
  /** العمال اللازمون ليعمل بكامل طاقته (صفر = لا يحتاج عمالًا) / Workers needed for full output (zero = needs none) */
  workers: number;
  /** السكان اللازمون ليظهر في شريط البناء / Population needed for it to appear in the build bar */
  requiredPopulation: number;
  /** مبانٍ مكتملة لازمة ليظهر / Completed buildings needed for it to appear */
  requiredBuildings: string[];
  /** سعة التخزين التي يضيفها لكل مورد / Storage capacity it adds per resource */
  storage: Record<string, number>;
  /** المنطقة المقترحة لبنائه، أو null بلا اقتراح / Where it is suggested to go, or null for no suggestion */
  zone: PlacementZone | null;
  /** كم جنديًا يبيت فيه / How many soldiers sleep in it */
  soldierBeds: number;
}

/** وزارة في لوحة الحكم / Government ministry */
export interface Ministry {
  id: string;
  name: string;
  description: string;
}

/** أمر في القائمة الدائرية / Radial-menu command */
export interface ContextCommand {
  id: string;
  name: string;
  icon: string;
}

/** أوامر نوع عنصر معيّن / Commands available for one entity type */
export interface ContextMenuDef {
  entityType: EntityType;
  commands: ContextCommand[];
}

/** نوع جندي؛ الأنواع مرتبة بالرتبة وأدناها الحارس / A soldier type; types are in rank order, the guard being the lowest */
export interface SoldierType {
  id: string;
  name: string;
  /** تُدفع مرة واحدة عند التجنيد / Paid once, on recruiting */
  cost: Record<string, number>;
  trainSeconds: number;
  foodPerMinute: number;
}

/** نوع من الحيوانات البرية: صيد يومي، أو رحلة خاصة، أو خطر / A kind of wild animal: everyday game, a special trip, or a danger */
export interface AnimalKind {
  id: string;
  name: string;
  role: 'daily' | 'trip' | 'danger';
  /** مستوى الحكم الذي تُفتح عنده رحلته / The government level that opens its trip */
  governmentLevel: number;
  max: number;
  /** نسبة تكاثره في الساعة / Its breeding per hour, in percent */
  regrowPercent: number;
  /** ما يعطيه الرأس / What one head gives */
  food: number;
  gold: number;
  perTrip: number;
  tripMinutes: number;
  cost: Record<string, number>;
  /** احتمال العودة بنصف الصيد / The chance of returning with half the catch */
  riskPercent: number;
  description: string;
}

/** رحلة صيد جارية / A running hunting trip */
export interface Hunt {
  id: string;
  kind: string;
  departs: number;
  returns: number;
  heads: number;
  goods: Record<string, number>;
  unlucky: boolean;
}

export interface Wild {
  herds: Record<string, number>;
  hunts: Hunt[];
}

/** نوع من الاعتداءات / A kind of raid */
export interface ThreatKind {
  id: string;
  name: string;
  role: 'signs' | 'wolves' | 'theft' | 'ambush' | 'band';
  governmentLevel: number;
  everyMinutes: number;
  strength: number;
  /** زيادة القوة مع كل مستوى حكم / Added strength per government level */
  growthPercent: number;
  lossPercent: number;
  woundPercent: number;
  /** الكبير لا يقع إلا واللاعب داخل اللعبة / A large one only happens while the player is in the game */
  large: boolean;
  description: string;
}

/** قاعدة اللاعب للاعتداء الصغير: يلزم الحراس مواضعهم أو يطاردون / The player's rule for small raids: guards hold their posts or pursue */
export type RaidRule = 'hold' | 'pursue';
/** خطة مواجهة العصابة: من فوق السور، أو الخروج إليهم، أو فدية / The plan against a band: from the wall, going out to them, or a ransom */
export type RaidPlan = 'wall' | 'sally' | 'ransom';

/** اعتداء وقع / A raid that happened */
export interface Incident {
  kind: string;
  at: number;
  won: boolean;
  lost: Record<string, number>;
  hurt: number;
  village?: string;
  ransom?: boolean;
}

export interface Raids {
  tick: number;
  /** موعد التالي من كل نوع / When the next of each kind comes */
  next: Record<string, number>;
  rule: RaidRule;
  band?: { kind: string; lands: number; plan?: RaidPlan };
  log: Incident[];
}

/** مستوى متانة السور كله / A strength level of the whole wall */
export interface WallLevel {
  level: number;
  name: string;
  strength: number;
  /** أدنى مستوى حكم يسمح به / The lowest government level that allows it */
  governmentLevel: number;
  cost: Record<string, number>;
  seconds: number;
  description: string;
}

/** ما يفصل القرية عن المدينة / What separates a village from the city */
export type Barrier = 'none' | 'mountain' | 'river' | 'desert' | 'forest';

/** قرية بعيدة على خريطة العالم / A far village on the world map */
export interface Village {
  id: string;
  name: string;
  specialty: string;
  icon: string;
  color: string;
  /** مستوى الحكم الذي تُستكشف عنده / The government level at which it can be scouted */
  discoverLevel: number;
  /** اتجاهها بالدرجات: 0 شرقًا، و90 شمالًا / Its direction in degrees: 0 east, 90 north */
  angle: number;
  /** بُعدها بالكيلومتر / Its distance in kilometres */
  distance: number;
  barrier: Barrier;
  /** مستوى تطورها حين تُكتشف / Its development level when found */
  level: number;
  seed: number;
  /** المورد الذي تبيعه / The resource it sells */
  product: string;
  /** ما تحتاجه كل مرة / What it needs each time */
  needs: Record<string, number>;
  /** أقصى ما تعرضه للبيع / The most it offers for sale */
  stock: number;
  /** جنود حمايتها عند الانضمام / Soldiers to protect it on joining */
  guards: number;
  buildings: string[];
  description: string;
}

/** كل تعريفات اللعبة دفعة واحدة / Full game definitions bundle */
export interface GameDefinitions {
  version: string;
  world: WorldSettings;
  terrain: TerrainType[];
  resources: ResourceDef[];
  buildingCategories: BuildingCategory[];
  buildings: BuildingDef[];
  /** مرتبة تصاعديًا / Sorted ascending */
  stages: Stage[];
  deposits: DepositType[];
  ministries: Ministry[];
  contextMenus: ContextMenuDef[];
  professions: Profession[];
  marketPrices: MarketPrice[];
  /** مرتبة تصاعديًا، والأول مستوى البداية / Ascending; the first is the starting level */
  governmentLevels: GovernmentLevel[];
  /** مرتبة تصاعديًا، والأول المستوى 1 / Ascending; the first is level 1 */
  buildingLevels: BuildingLevel[];
  /** معرفات المباني القائمة مع بداية اللعبة بالترتيب / Ids of the buildings standing at the start, in order */
  startBuildings: string[];
  /** ما قد تكشفه قطع الغابة / What clearing the forest may reveal */
  frontierResources: FrontierResource[];
  /** أنواع الجنود من أدنى رتبة إلى أعلاها؛ فارغة = لا جيش / Soldier types from the lowest rank up; empty = no army */
  soldierTypes: SoldierType[];
  /** مستويات متانة السور تصاعديًا؛ فارغة = بلا ترقية / The wall's strength levels, ascending; empty = no upgrade */
  wallLevels: WallLevel[];
  /** الحيوانات البرية والاعتداءات؛ فارغة = بلا صيد ولا تهديد / Wild animals and raids; empty = no hunting, no threats */
  animals: AnimalKind[];
  threats: ThreatKind[];
  /** المستشارون بترتيب ظهورهم؛ فارغة = بلا ديوان / The advisors in order; empty = no council */
  advisors: Advisor[];
  /** القرى البعيدة؛ فارغة = بلا خريطة عالم / The far villages; empty = no world map */
  villages: Village[];
}

/** مربع منطقي في شبكة العالم / Logical tile of the world grid */
export interface Tile {
  x: number;
  z: number;
  terrainId: string;
  elevation: number;
  moisture: number;
}

/** العالم المولَّد / Generated world */
export interface World {
  settings: WorldSettings;
  vertsX: number;
  vertsZ: number;
  heights: Float32Array;
  tiles: Tile[];
  /** مراكز المناطق المسطحة المقترحة للعاصمة / Centres of the flat zones offered as capital sites */
  basins: { x: number; z: number }[];
  deposits: Deposit[];
  /** مربعات البرك الطبيعية "x,z" (لا يُبنى عليها) / Natural pond tiles "x,z" (nothing is built on them) */
  ponds: string[];
  /** آبار القرى الأولى "x,z": مصدر ماء دائم للري، ومربعها محجوز / The first villages' wells "x,z": a lasting water source for irrigation, their tile reserved */
  springs: string[];
}

/** مبنى موضوع على مربع / A building placed on a tile */
export interface PlacedBuilding {
  uid: string;
  buildingId: string;
  x: number;
  z: number;
  /** وقت بدء الإنشاء ووقت اكتماله (ميلي ثانية) / Construction start and completion times (ms) */
  startedAt: number;
  completesAt: number;
  /** سكان المسكن الآن (للمساكن فقط) / Residents living here now (housing only) */
  residents?: number;
  /** مستوى المبنى (1 إن غاب في حفظ أقدم)، ووقت اكتمال ترقيته الجارية إليه / The building's level (1 when absent), and when its running upgrade to it completes */
  level?: number;
  upgradeCompletesAt?: number;
}

/**
 * طريق على حافة بين مربعين: "h:x,z" من الزاوية (x,z) إلى (x+1,z)، و"v:x,z" من (x,z) إلى (x,z+1)
 * A road on the edge between two tiles: "h:x,z" runs from corner (x,z) to (x+1,z); "v:x,z" from (x,z) to (x,z+1)
 */
export interface PlacedRoad {
  uid: string;
  buildingId: string;
  edge: string;
  startedAt: number;
  completesAt: number;
}

/** شعلة في نقطة حرة "x,z" بإحداثيات المربعات (قد تكون كسرية) / A torch at a free point "x,z" in tile coordinates (may be fractional) */
export interface PlacedTorch {
  uid: string;
  buildingId: string;
  corner: string;
  startedAt: number;
  completesAt: number;
}

/** ما تعرفه المملكة عن قرية وعلاقتها بها / What the kingdom knows of a village and how they stand */
export interface VillageRecord {
  /** المعلومات: 1 سماع، و2 جزئية، و3 مؤكدة / Knowledge: 1 hearsay, 2 partial, 3 confirmed */
  intel: 1 | 2 | 3;
  /** متى وصلت آخر معلومات / When the last word arrived */
  seenAt: number;
  /** ارتباطها بالمملكة من 0 إلى 100 / Its attachment to the kingdom, 0 to 100 */
  loyalty: number;
  /** المعروض للبيع من منتجها / Its product on offer */
  stock: number;
  /** ما بقي من احتياجها؛ فارغ = اكتفت / What remains of its need; empty = satisfied */
  need: Record<string, number>;
  /** متى ظهر احتياجها، أو متى يظهر التالي حين تكتفي / When its need appeared, or when the next will once satisfied */
  needAt: number;
  /** وقت انضمامها، والحامية التي تحرسها / When it joined, and the soldiers guarding it */
  joinedAt?: number;
  guards?: Record<string, number>;
  /** على طريقها نقطة حراسة / A guard post stands on its road */
  post?: boolean;
  /** نصيب المملكة المتجمع في القرية، وآخر قافلة حملته / The kingdom's share gathered there, and the last caravan that took it */
  pending?: Record<string, number>;
  tributeAt?: number;
  /** ما قيس داخل القرية عند آخر دخول / What was measured inside the village on the last entry */
  measured?: VillageMeasure;
}

/** قياس قرية يديرها اللاعب من الداخل / A measure of a village the player runs from the inside */
export interface VillageMeasure {
  population: number;
  level: number;
  /** الإنتاج الكامل في الدقيقة قبل نصيب المملكة / Full output per minute, before the kingdom's share */
  output: Record<string, number>;
}

export type TripKind = 'scout' | 'sell' | 'gift' | 'buy' | 'guards' | 'tribute';

/** رحلة على طريق قرية / A trip on a village's road */
export interface Trip {
  id: string;
  kind: TripKind;
  village: string;
  departs: number;
  /** وصولها إلى القرية، ثم عودتها إلى المدينة / Reaching the village, then coming back to the city */
  arrives: number;
  returns: number;
  cargo: Record<string, number>;
  /** ما تعود به / What it brings back */
  back?: Record<string, number>;
  reached?: boolean;
  /** الجنود المرافقون / The escorting soldiers */
  escort?: number;
}

/** علاقات المملكة خارج المدينة / The kingdom's affairs beyond the city */
export interface Realm {
  villages: Record<string, VillageRecord>;
  trips: Trip[];
  /** آخر وقت حُسبت عنده / The last time it was worked out */
  tick: number;
}

/** مستشار في ديوان الحكم / An advisor in the council */
export interface Advisor {
  id: string;
  name: string;
  /** ما يراقبه / What they watch */
  focus: string;
  color: string;
}

/** ما تنفذه التوصية عند اعتمادها / What a recommendation carries out once approved */
export type AdviceAction =
  | { kind: 'recruit'; type: string; count: number }
  | { kind: 'train'; profession: string; count: number }
  | { kind: 'upgrade'; uid: string }
  | { kind: 'strengthen' }
  | { kind: 'government' }
  /** اللاعب يختار الموقع بنفسه / The player picks the site */
  | { kind: 'build'; building: string }
  | { kind: 'connect'; uids: string[] }
  | { kind: 'deal'; deal: 'sell' | 'gift'; village: string; resource: string; amount: number }
  | { kind: 'scout'; village: string }
  | { kind: 'post'; village: string };

/** قرار معتمد يُتابَع حتى يكتمل / An approved decision, followed until it completes */
export interface Decision {
  id: string;
  /** التوصية التي جاء منها / The recommendation it came from */
  advice: string;
  advisor: string;
  title: string;
  action: AdviceAction;
  cost: Record<string, number>;
  /** المحجوز الباقي له، خارج المخزون؛ يغيب قبل الحجز / What is still held for it, outside the stock; absent before reserving */
  held?: Record<string, number>;
  approvedAt: number;
  reservedAt?: number;
  startedAt?: number;
  doneAt?: number;
  /** وقت اكتمال كل وحدة بدأت / When each started unit completes */
  ends: number[];
  /** المبنى أو القافلة / The building or caravan */
  link?: string;
  /** لماذا ينتظر / Why it is waiting */
  note?: string;
  cancelled?: boolean;
  /** هل زالت المشكلة عند الاكتمال؟ / Was the problem gone on completion? */
  solved?: boolean;
}

/** ديوان الحكم: القرارات الجارية وسجل المكتمل / The council: running decisions and the log of finished ones */
export interface Council {
  /** احتياطي اللاعب بالمئة؛ يغيب فيُؤخذ من الشيت / The player's reserve percent; absent = the sheet's */
  reserve?: number;
  active: Decision[];
  log: Decision[];
}

/** حالة الدولة أثناء اللعب / Nation state during play */
export interface GameState {
  /** موقع القرية الأولى الذي اختاره اللاعب / The first village site chosen by the player */
  settlement: { x: number; z: number; /** مجمع الحكم المحجوز حوله؛ يغيب في حفظ أقدم (مربع واحد) / Reserved compound around it; absent in older saves */ radius?: number };
  /** الكميات بكسور حتى لا يضيع إنتاج الثواني؛ تُعرض مقرّبة للأسفل / Fractional so per-second output is kept; shown floored */
  resources: Record<string, number>;
  population: number;
  /** أعلى مرحلة بلغتها الدولة (لا تتراجع) / Highest stage reached (never goes back) */
  stage: string;
  /** مستوى مبنى الحكم؛ يغيب في حفظ أقدم فيُستنتج من المرحلة / The government level; absent in older saves, so derived from the stage */
  governmentLevel?: number;
  buildings: PlacedBuilding[];
  /** الطرق على حدود المربعات / Roads on tile edges */
  roads: PlacedRoad[];
  /** الأسوار والبوابات على حدود المربعات؛ لا تدخل في اتصال الطرق / Walls and gates on tile edges; never part of road connectivity */
  walls: PlacedRoad[];
  /** السور على مسافة طريق من القرية؛ غيابه يعني حفظًا أقدم يُنقل سوره مرة واحدة / The wall stands a road's width off the village; absent means an older save whose wall is moved once */
  wallSpaced?: boolean;
  /** مربعات أرض المزارع والمناجم التي فُتحت خارج السور؛ غيابها يعني حفظًا أقدم تُفتح له مرة واحدة / Tiles of the farm and mine land opened outside the wall; absent means an older save that gets it once */
  outskirts?: string[];
  /** مكامن البداية التي انتقلت من داخل السور إلى خارجه / Starter deposits that moved from inside the wall to outside it */
  movedDeposits?: string[];
  /** مربعات الدولة بصيغة "x,z" / Nation tiles as "x,z" keys */
  territory: string[];
  /** معرفات المكامن المكتشفة / Discovered deposit ids */
  discovered: string[];
  /** قطع الغابة الجارية، والمكامن التي كشفها القطع (تغيب في حفظ أقدم) / Running forest clearings, and the deposits clearing revealed (absent in older saves) */
  clearings?: Clearing[];
  foundDeposits?: Deposit[];
  /** عدد قطع الغابة المكتملة قبل الحصص المستقلة (يُحسب من الحصة الأولى) / Completed parcels before separate pools (counted in the first pool) */
  clearedParcels?: number;
  /** قطع الغابة المكتملة لكل حصة توسع / Completed forest parcels per expansion pool */
  clearedByPool?: Record<string, number>;
  /** كم من كل مورد في resources موجود في المخزن المركزي (يغيب بلا مخزن مركزي) / How much of each resource in resources lies in the central store (absent without one) */
  central?: Record<string, number>;
  /** كم ساكنًا من المساكن العامة تدرّب على كل مهنة، ومن يتدرب الآن (يغيبان بلا تدريب) / How many public-home residents trained in each trade, and who is training now (absent without training) */
  trained?: Record<string, number>;
  training?: { profession: string; completesAt: number }[];
  /** الجنود لكل نوع، ومن يُجنَّد الآن، ودقائق الجوع المتصلة منذ آخر نزول رتبة (تغيب بلا جيش) / Soldiers per type, who is being recruited, and the minutes of hunger since the last loss of rank (absent without an army) */
  army?: Record<string, number>;
  recruits?: { type: string; completesAt: number }[];
  hungryMinutes?: number;
  /** المصابون وما بقي لعلاج كل منهم بالملي ثانية (يغيب بلا مصابين) / The wounded, each with the healing left in ms (absent without any) */
  wounded?: { type: string; left: number }[];
  /** القطعان ورحلات الصيد، والاعتداءات (تغيب قبل مستواها) / Herds and hunting trips, and raids (absent before their level) */
  wild?: Wild;
  raids?: Raids;
  /** متانة السور كله: المستوى الذي بلغه أو يُرقّى إليه؛ غيابه يعني الأول / The whole wall's strength: the level reached or under way; absent means the first */
  wallStrength?: { level: number; startedAt: number; completesAt: number };
  /** متطوعو الحراسة المدنية من العمال (يغيب بلا متطوعين) / The civil guard's volunteers among the labourers (absent without any) */
  civilGuard?: number;
  /** موضع محجوز لمركز المدينة الجديد حتى يُنقل إليه (يغيب إن لم يُحجز) / A site reserved for the city's new centre until it moves there (absent when none is) */
  centreSite?: { x: number; z: number };
  /** موضع القصر عند التأسيس، يُحفظ حين يُنقل لأول مرة؛ منه تُقاس شبكة قطع الغابة (يغيب ما دام في مكانه) / The palace's founding place, kept the first time it moves; the forest parcel grid is measured from it (absent while it has not moved) */
  origin?: { x: number; z: number };
  /** آبار القرية الدائمة من العالم، تُنسخ عند التأسيس فيعمل الري بلا العالم (تغيب في حفظ أقدم) / The village's lasting wells from the world, copied at founding so irrigation works without the world (absent in older saves) */
  springs?: string[];
  /** البرك الطبيعية التي صارت داخل أرض الدولة، تُحدَّث مع الزمن (تغيب في حفظ أقدم وتُملأ عند فتحه) / Natural ponds now on the nation's land, kept up to date with time (absent in older saves and filled on opening) */
  ponds?: string[];
  /** القرى والقوافل (تغيب قبل أول استكشاف) / Villages and caravans (absent before the first scouting) */
  realm?: Realm;
  /** ديوان الحكم (يغيب قبل أول قرار) / The council (absent before the first decision) */
  council?: Council;
  /** الشعلات في نقاط حرة (تغيب في حفظ أقدم) / Torches at free points (absent in older saves) */
  torches?: PlacedTorch[];
  /** آخر وقت حُسب عنده الإنتاج / Last time production was applied */
  lastTick: number;
}
