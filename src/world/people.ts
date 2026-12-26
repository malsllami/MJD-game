// مسؤولية الملف: شخصيات المدينة — العمال الفعليون في ذهابهم وعملهم وعودتهم، وحراس البوابة، وباعة السوق وزواره، والمارة؛ كلهم داخل حد
// واحد بهذه الأولوية، وموضع العامل دالة في ساعة اللعبة. عرض فقط بلا أثر على الاقتصاد
// File responsibility: the city's characters — the real workers going out, working and returning, the gate's guards, the market's vendors
// and visitors, and walkers; all within one limit in that priority, a worker's place being a function of the game hour. Display only, no economic effect

import {
  AnimationGroup, Color3, Frustum, LoadAssetContainerAsync, Texture, TransformNode, Vector3,
  type AbstractMesh, type AssetContainer, type Material, type Node, type PBRMaterial, type Quaternion, type Scene, type ShadowGenerator, type TargetedAnimation,
} from '@babylonjs/core';
import { styleOf } from '../assets/catalog';
import { castWithin, whereIs, type Whereabouts } from '../core/day-cycle';
import { watchTowers } from '../core/outer-guard';
import { WATCH_TOWER_TOP } from '../assets/oasis-kit';
import { postingOf, stretchAt, type Patrol, type Waypoint } from '../core/garrison';
import { basket } from '../assets/oasis-shapes';
import { bow, spear, staff } from '../assets/soldier-gear';
import { shiftOf } from '../core/civil-guard';
import { civilGuardNow } from '../core/economy';
import { BUYER_AT, type Spot } from '../core/gate-plan';
import { rowPlace, type Worshipper } from '../core/prayers';
import type { GameDefinitions, GameState, World } from '../core/types';
import { sampleHeight, tileCenter, worldHalfExtents } from '../core/world-gen';
import { WALK_SPEED, type CityDay, type CityGate, type Commuter } from './city-day';
import { shapeMesh } from './oasis-mesh';
import type { RoadLayout } from './road-layout';
import { pusherAt, WICKET_ALONG } from './village-wall';
import { PILE_OFF, pilesOf, wallWorks, workProgress, type WallWork } from '../core/wall-works';
import { TILE_METRES } from '../assets/village-kit';

const PEOPLE = `${import.meta.env.BASE_URL}models/people/`;
/** مكتبة الحركات: هيكل بلا مجسم، تُربط حركاته بكل شخصية بأسماء العظام / The motion library: a meshless skeleton whose motions bind to each character by bone name */
const ANIMATIONS = `${PEOPLE}animations.glb`;
/** الصندوق الذي يحمله الحمّال / The crate a carrier holds */
const CRATE = `${import.meta.env.BASE_URL}models/village/Prop_Crate.glb`;
/** طول الشخص بالنسبة لضلع المربع (أكبر قليلًا من الواقع ليُرى من الكاميرا الاستراتيجية) / Person height vs tile side (a bit larger than life to read from the strategy camera) */
const HEIGHT_PER_TILE = 0.2;
/** لكل مارّ على الطرق كم ساكنًا ليس في عمله ولا في السوق / Residents neither at work nor at the market, per passer-by on the roads */
const RESIDENTS_PER_WALKER = 2;
/** بعد ظهور الناس عن مركز الكاميرا بالمربعات / How far from the camera centre people show, in tiles */
const VIEW_TILES = 26;
/** أبعد مسافة عن الكاميرا يُرسم فيها الناس بالمربعات / The farthest camera distance at which people are drawn, in tiles */
const SHOWN_TILES = 18;
/** عظام الأصابع، ومواد بلا ظل، وأصغر تغيّر يُعد حركة / Finger bones, shadowless materials, and the smallest change that counts as motion */
const FINGERS = /^(index|middle|ring|pinky|thumb)_/;
const SHADOWLESS = /hair|eye|brow/i;
const STILL = 4e-3;
/** أبعد مسافة تُرسم فيها العيون ثم الشعر بالمربعات؛ وراءها أصغر من أن تُرى وتكلّف خُمس زمن الرسم / How far eyes, then hair, are drawn, in tiles; past that they are too small to see yet cost a fifth of drawing time */
const EYES_TILES = 3;
const HAIR_TILES = 6;
/** أسرع لحاق بالموضع المحسوب، وأبعد مسافة تُقطع مشيًا؛ وما زاد يُنقل مباشرة، بالمربعات / The fastest catch-up with the computed place, and the farthest gap walked; anything more jumps, in tiles */
const CATCH_UP = 3;
const JUMP = 1.5;
/** أفضلية من يظهر الآن عند ازدحام الحد، بالمربعات / How much those already shown are favoured when the limit is crowded, in tiles */
const STAY = 5;
/** السير على يمين الطريق كنسبة من المربع / Keeping to the right of the road, as a tile fraction */
const SIDE = 0.07;

/** مظهر شخصية: ملف ملابسها، ومادة الملابس، وخامات ألوانها البديلة / A character look: its outfit file, outfit material and alternate colour textures */
type Look = 'male_peasant' | 'female_peasant' | 'male_ranger' | 'female_ranger';
const LOOKS: Record<Look, { outfit: string; colors: string[] }> = {
  male_peasant: { outfit: 'M_Peasant', colors: ['T_Peasant_2_BaseColor'] },
  female_peasant: { outfit: 'M_Peasant', colors: ['T_Peasant_2_BaseColor'] },
  male_ranger: { outfit: 'M_Ranger', colors: ['T_Ranger_3_BaseColor'] },
  female_ranger: { outfit: 'M_Ranger', colors: ['T_Ranger_3_BaseColor'] },
};

/**
 * ألوان ملابس الواحة: قطن فاتح وصوف رملي وأحمر ترابي؛ تتجاوز 1 كثيرًا لأن خامات الملابس داكنة جدًا. النماذج المجانية بلا ثوب ولا غترة
 * Oasis cloth tints: pale cotton, sandy wool and earthy red; far above 1 since the outfit textures are very dark. The free models have no thobe or ghutra
 */
const CLOTH_TINTS: [number, number, number][] = [[12, 11.5, 10], [7.5, 5.8, 4], [6, 2.4, 1.7]];

/** ألوان شعر طبيعية تُضرب في خامة الشعر الرمادية / Natural hair colours multiplied into the grey hair texture */
const HAIR_COLORS = ['#2a1d14', '#3d2a1c', '#5a3b22', '#1a1512', '#6b3a20'];

/** مهنة ظاهرة: حركاتها ومظاهر من يعمل بها / A visible trade: its animations and the looks of those who work it */
type Role = 'builder' | 'farmer' | 'woodcutter' | 'smith' | 'miner' | 'trader' | 'herder' | 'shepherd' | 'laborer' | 'visitor' | 'guard' | 'walker';
const WALK = 'Walk_Carry_Loop';
const STAND = 'Idle_FoldArms_Loop';
const UNLOAD = 'Chest_Open';
const ROLES: Record<Role, { anims: string[]; looks: Look[] }> = {
  // البنّاء يدق القطعة ثم ينحني يثبتها / The builder hammers a piece, then kneels to set it
  builder: { anims: ['TreeChopping_Loop', 'Farm_PlantSeed'], looks: ['male_peasant'] },
  farmer: { anims: ['Farm_Harvest', 'Farm_PlantSeed', 'Farm_Watering'], looks: ['male_peasant', 'female_peasant'] },
  woodcutter: { anims: ['TreeChopping_Loop'], looks: ['male_peasant'] },
  // الحداد يطرق ثم يفتح صندوق أدواته / The smith hammers, then opens the tool chest
  smith: { anims: ['TreeChopping_Loop', 'Chest_Open'], looks: ['male_peasant'] },
  // المنقب يضرب الصخر ثم ينحني يجمع الحجارة / The miner strikes the rock, then kneels to gather stones
  miner: { anims: ['TreeChopping_Loop', 'Farm_PlantSeed'], looks: ['male_peasant'] },
  // التاجر يعرض بضاعته ويساوم ويتذوق / The trader shows goods, haggles and tastes
  trader: { anims: [STAND, 'Yes', 'Consume'], looks: ['male_ranger', 'female_ranger'] },
  herder: { anims: ['Farm_Watering', 'Yes'], looks: ['male_ranger', 'female_peasant'] },
  shepherd: { anims: [STAND, 'Yes'], looks: ['male_ranger'] },
  laborer: { anims: ['Chest_Open', STAND], looks: ['male_peasant', 'female_peasant'] },
  visitor: { anims: [STAND, 'Yes'], looks: ['male_peasant', 'female_peasant', 'female_ranger'] },
  guard: { anims: [STAND], looks: ['male_ranger'] },
  walker: { anims: [WALK], looks: ['male_peasant', 'female_peasant', 'male_ranger', 'female_ranger'] },
};
const TRADE_ROLES: Record<string, Role> = { farmer: 'farmer', carpenter: 'woodcutter', smith: 'smith', miner: 'miner', trader: 'trader', herder: 'herder', shepherd: 'shepherd', vendor: 'trader', visitor: 'visitor' };

/** أنماط يعمل أهلها داخل المربع لأنها مفتوحة؛ والبقية حول الجدران / Styles worked inside the tile since they are open; the rest around the walls */
const OPEN_WORK = new Set(['field', 'quarry']);

/** موضع حارس أو رامٍ: عند بوابة أو على برجها، أو على برج زاوية / A guard's or archer's post: at a gate or on its tower, or on a corner tower */
type Post = { gate: CityGate; side: number; tower: boolean } | { corner: number } | { outpost: Spot };
/** سلاح يُعرف به الجندي؛ وبلا سلاح بوّاب من الأهالي قبل تجنيد الحراس / The arm a soldier is known by; without one, a townsman keeping the gate before guards are recruited */
type Arm = 'spear' | 'bow' | 'staff';

/** شخصية مطلوبة / A wanted character */
interface Job {
  id: string;
  role: Role;
  /** للعامل والبائع: خطة يومه / Worker or vendor: the day's plan */
  plan?: Commuter;
  area?: 'inside' | 'around' | 'lane' | 'exact';
  post?: Post;
  arm?: Arm;
  /** للمشاة: دوريتهم وجانبهم منها / Infantry: their patrol and their side of it */
  beat?: { patrol: Patrol; side: number };
  worship?: Worshipper;
  /** للبنّاء: موقع السور وترتيبه في الفريق / Builder: the wall's site and their place in the crew */
  work?: { site: WallWork; slot: number };
}

interface Actor {
  look: Look;
  root: TransformNode;
  /** تفاصيل الوجه التي تظهر عن قرب فقط / Face details shown only up close */
  eyes: AbstractMesh[];
  hair: AbstractMesh[];
  /** الحركات التي استُعملت، تُنشأ عند أول حاجة / The motions used so far, created on first need */
  groups: Map<string, AnimationGroup>;
  bones: Map<string, TransformNode>;
  /** وضع العظام الأصلي، يُستعاد بين حركة وأخرى / The bones' rest pose, restored between motions */
  rest: { bone: TransformNode; position: Vector3; rotation: Quaternion | null }[];
  playing: string;
  /** داخل الشاشة الآن، والوقت المتراكم وهو خارجها / On screen now, and the time accumulated while off it */
  shown: boolean;
  lag: number;
  job: Job | null;
  /** وصل إلى موضعه المحسوب مرة، فيلحقه مشيًا بعدها / Reached the computed place once, and follows it on foot after that */
  settled: boolean;
  /** في مكان عمله الآن / At the workplace now */
  working: boolean;
  /** مارّ يعود إلى بيته / A walker heading home */
  leaving: boolean;
  /** للعامل: نقطة عمله الحالية ومدة بقائه؛ للمار: الزاويتان وتقدمه بينهما / Worker: current spot and dwell; walker: two corners and progress */
  spot: Vector3;
  next: Vector3 | null;
  timer: number;
  from: string;
  to: string;
  t: number;
  crate: TransformNode | null;
  gear: AbstractMesh | null;
  /** في السوق: يحضر بضاعة أو يحمل ما اشتراه / At the market: fetching goods, or carrying what they bought */
  errand: 'none' | 'fetch' | 'bring';
}

/** بُعد البحث عن غابة حول معسكر الحطابين بالمربعات / How far around a lumber camp to look for forest, in tiles */
const FOREST_REACH = 5;

/** أقرب مربع غابة حول المبنى، أو null / The nearest forest tile around the building, or null */
function nearestForest(b: { x: number; z: number }, forest: (x: number, z: number) => boolean): { x: number; z: number } | null {
  for (let r = 1; r <= FOREST_REACH; r++) {
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) === r && forest(b.x + dx, b.z + dz)) return { x: b.x + dx, z: b.z + dz };
      }
    }
  }
  return null;
}

export class People {
  private motions: AssetContainer | null = null;
  /** مسارات كل حركة لكل مظهر بعد حذف ما لا يتحرك / Each motion's tracks per look, without what never moves */
  private readonly tracks = new Map<string, TargetedAnimation[]>();
  private crate: AssetContainer | null = null;
  private readonly looks = new Map<Look, AssetContainer>();
  /** مواد الملابس لكل مظهر: الأصلية ثم البديلة / Outfit materials per look: the original, then the alternates */
  private readonly outfits = new Map<Look, Material[]>();
  private readonly hair = new Map<string, Material>();
  private readonly actors: Actor[] = [];
  private styles = new Map<string, string>();
  private forest: (x: number, z: number) => boolean = () => false;
  private hour = 0;
  /** مركز القرية: البناؤون يعملون من جهته / The village's centre: builders work from its side */
  private heart: Spot = { x: 0, z: 0 };
  /** أين تظهر زوايا الطرق / Where road corners appear */
  private layout: RoadLayout | null = null;

  constructor(
    private readonly scene: Scene,
    private readonly world: World,
    private readonly max: number,
    private readonly shadows: ShadowGenerator | null,
    private readonly day: CityDay,
    private readonly site: { headingOf(uid: string): number; lookouts(x: number, z: number): Vector3[]; corners(): Vector3[] },
  ) {
    const looks = Object.keys(LOOKS) as Look[];
    void Promise.all([LoadAssetContainerAsync(ANIMATIONS, scene), LoadAssetContainerAsync(CRATE, scene), ...looks.map((l) => LoadAssetContainerAsync(`${PEOPLE}${l}.glb`, scene))])
      .then(([motions, crate, ...containers]) => {
        containers.forEach((c, i) => {
          const look = looks[i];
          this.looks.set(look, c);
          const base = c.materials.find((m) => m.name === LOOKS[look].outfit) as PBRMaterial | undefined;
          if (!base) return;
          // خامات glTF لا تُقلب رأسيًا / glTF textures are not flipped vertically
          this.outfits.set(look, LOOKS[look].colors.flatMap((t) => {
            const texture = new Texture(`${PEOPLE}textures/${t}.jpg`, scene, false, false);
            return CLOTH_TINTS.map((tint, k) => {
              const m = base.clone(`${base.name}-${t}-${k}`);
              m.albedoTexture = texture;
              m.albedoColor = new Color3(...tint);
              return m;
            });
          }));
        });
        this.crate = crate;
        this.motions = motions;
      })
      .catch((err) => console.warn('تعذّر تحميل الشخصيات', err));
    scene.onBeforeRenderObservable.add(() => this.step(scene.getEngine().getDeltaTime() / 1000));
  }

  /**
   * يختار الشخصيات: العمال الخارجون من بيوتهم قرب الكاميرا، ثم الحراس، ثم الباعة، ثم المارة، داخل الحد
   * Chooses the characters: workers out of their homes near the camera, then guards, vendors and walkers, within the limit
   */
  sync(state: GameState, defs: GameDefinitions, focus: Spot, layout: RoadLayout, forest: (x: number, z: number) => boolean = () => false): void {
    this.layout = layout;
    this.forest = forest;
    const { day } = this;
    if (!this.motions) return;
    const { hour } = day;
    this.styles = new Map(defs.buildings.map((b) => [b.id, styleOf(b)]));
    const cast = new Set(this.actors.filter((a) => a.job).map((a) => a.job!.id));
    const nearest = (plans: Commuter[]): Job[] =>
      plans
        .map((plan) => { const p = spotOf(plan, whereIs(plan, hour)); return { plan, far: Math.hypot(p.x - focus.x, p.z - focus.z) }; })
        .filter((c) => c.far <= VIEW_TILES)
        .sort((a, b) => a.far - b.far - (Number(cast.has(a.plan.id)) - Number(cast.has(b.plan.id))) * STAY)
        .map(({ plan }) => ({ id: plan.id, role: TRADE_ROLES[plan.trade] ?? 'laborer', plan, area: this.areaOf(plan) }));

    const builders: Job[] = wallWorks(state, Date.now())
      .filter((w) => Math.hypot((w.from.x + w.to.x) / 2 - focus.x, (w.from.z + w.to.z) / 2 - focus.z) <= VIEW_TILES)
      .flatMap((site) => Array.from({ length: site.crew }, (_, slot) => ({ id: `build:${site.id}:${slot}`, role: 'builder' as const, work: { site, slot } })));
    this.heart = state.settlement;
    const { workers, traders } = day.crowd;
    const guards = this.garrison(state, defs, focus);
    const corners = [...day.streets.keys()].filter((k) => {
      const [x, z] = k.split(',').map(Number);
      return day.streets.get(k)!.length && Math.hypot(x - focus.x, z - focus.z) <= VIEW_TILES;
    });
    const worshippers: Job[] = day.praying.filter((w) => Math.hypot(w.mosque.x - focus.x, w.mosque.z - focus.z) <= VIEW_TILES).map((w) => ({ id: w.id, role: 'visitor', worship: w }));
    const walkers: Job[] = Array.from({ length: corners.length ? Math.min(this.max, day.walkers((state.population - workers.length - traders.length - worshippers.length) / RESIDENTS_PER_WALKER)) : 0 }, (_, i) => ({ id: `walk:${i}`, role: 'walker' }));
    const wanted = castWithin([builders, nearest(workers), guards, worshippers, nearest(traders), walkers], this.max);

    // من انتهى دوره يتحرر، والمارّ يمشي أولًا إلى باب بيت؛ ثم توزّع الأدوار الجديدة / Those no longer wanted are freed, a walker first walking to a home's door; then new parts are given
    const ids = new Set(wanted.map((j) => j.id));
    for (const a of this.actors) {
      if (!a.job) continue;
      if (ids.has(a.job.id)) {
        a.leaving = false;
        // خطة اليوم قد تتجدد للعامل نفسه / The day's plan may be renewed for the same worker
        a.job = wanted.find((j) => j.id === a.job!.id)!;
      } else if (a.job.role === 'walker') a.leaving = true;
      else this.release(a);
    }
    const taken = new Set(this.actors.filter((a) => a.job).map((a) => a.job!.id));
    for (const job of wanted) {
      if (taken.has(job.id)) continue;
      const looks = ROLES[job.role].looks;
      const look = looks[Math.floor(Math.random() * looks.length)];
      const full = this.actors.length >= this.max && this.actors.every((a) => a.job);
      if (full) {
        const leaver = this.actors.find((a) => a.leaving);
        if (leaver) this.release(leaver);
      }
      const actor = this.actors.find((a) => !a.job && a.look === look) ?? this.spawn(look);
      if (!actor) break;
      this.assign(actor, job, corners);
    }
  }

  /** الجنود الفعليون قرب الكاميرا: الحراس فالرماة فالدوريات / The real soldiers near the camera: guards, archers, then patrols */
  private garrison(state: GameState, defs: GameDefinitions, focus: Spot): Job[] {
    const { day } = this;
    const near = (p: Spot) => Math.hypot(p.x - focus.x, p.z - focus.z) <= VIEW_TILES;
    const corners = this.site.corners();
    const outposts = watchTowers(state, defs, Date.now());
    const posting = postingOf(state, defs, day.gates.length, corners.length, civilGuardNow(state, defs, Date.now()).onDuty, outposts.length);
    const places = (tower: boolean) => day.gates.flatMap((gate, g) => [-1, 1].map((side) => ({ id: `guard:${tower ? 'tower' : 'gate'}:${g}:${side}`, role: 'guard' as const, post: { gate, side, tower } })));
    // قبل تجنيد أول حارس يفتح البوابة رجلان من الأهالي / Before the first guard is recruited two townsmen open the gate
    // المتطوعون يتبدلون مع كل نوبة / Volunteers change with every shift
    const shift = shiftOf(day.hour);
    const manned = posting.guards + posting.civil;
    const keepers: Job[] = manned
      ? places(false).slice(0, manned).map((j, i) => (i < posting.guards ? { ...j, arm: 'spear' } : { ...j, id: `${j.id}:civil${shift}`, arm: 'staff' }))
      : places(false).slice(0, 2);
    const archers: Job[] = [...places(true), ...corners.map((_, corner) => ({ id: `guard:corner:${corner}`, role: 'guard' as const, post: { corner } })), ...outposts.map((t) => ({ id: `guard:outpost:${t.uid}`, role: 'guard' as const, post: { outpost: { x: t.x, z: t.z } } }))].slice(0, posting.archers).map((j) => ({ ...j, arm: 'bow' }));
    const patrols: Job[] = day.patrolling.filter(({ patrol, d }) => near(stretchAt(patrol, d).from)).flatMap(({ patrol }) => [-1, 1].map((side) => ({ id: `${patrol.id}:${side}`, role: 'guard' as const, arm: 'spear' as const, beat: { patrol, side } })));
    const { halfX, halfZ } = worldHalfExtents(this.world);
    const { tileSize } = this.world.settings;
    const posted = [...keepers, ...archers].filter(({ post }) => {
      if (!post) return false;
      if ('gate' in post) return near(post.gate.opening);
      if ('outpost' in post) return near(post.outpost);
      return near({ x: (corners[post.corner].x + halfX) / tileSize, z: (corners[post.corner].z + halfZ) / tileSize });
    });
    return [...posted, ...patrols];
  }

  /** أين يعمل صاحب الخطة حول مبناه / Where around the building a worker works */
  private areaOf(plan: Commuter): Job['area'] {
    if (plan.trade === 'vendor' || plan.trade === 'visitor') return 'exact';
    if (plan.market) return 'lane';
    return !plan.buildingUid || OPEN_WORK.has(this.styles.get(plan.buildingId) ?? '') ? 'inside' : 'around';
  }

  /**
   * شخصية جديدة بالمظهر المطلوب؛ عند بلوغ الحد يُستبدل بها شخص متفرغ بمظهر آخر
   * A new character with the wanted look; at the limit it replaces a free person of another look
   */
  private spawn(look: Look): Actor | null {
    const container = this.looks.get(look);
    if (!container || !this.motions) return null;
    if (this.actors.length >= this.max) {
      const idle = this.actors.findIndex((a) => !a.job);
      if (idle < 0) return null;
      const [old] = this.actors.splice(idle, 1);
      for (const g of old.groups.values()) g.dispose();
      old.root.dispose();
    }
    const entries = container.instantiateModelsToScene((n) => n, false, { doNotInstantiate: true });
    // عقدة أم للموضع والاتجاه، فيبقى تصحيح اتجاه glTF في عقدته كما هو / A parent for position and heading, so glTF's own orientation fix stays intact
    const root = new TransformNode('person', this.scene);
    const model = entries.rootNodes[0] as TransformNode;
    model.parent = root;
    root.scaling.setAll((this.world.settings.tileSize * HEIGHT_PER_TILE) / 1.83);
    const meshes = model.getChildMeshes(false);
    for (const m of meshes) {
      m.isPickable = false;
      // الشعر والعينان لا يغيّران الظل / Hair and eyes make no difference to the shadow
      if (!SHADOWLESS.test(m.material?.name ?? '')) this.shadows?.addShadowCaster(m);
    }
    // ربط حركات المكتبة بعظام هذه الشخصية بالاسم (الهيكل واحد في كل الحزم) / Bind the library motions to this character's bones by name (one skeleton across the kits)
    const bones = new Map(model.getDescendants(false).map((n) => [n.name, n as TransformNode]));
    const moving = new Set(this.motions.animationGroups.flatMap((g) => g.targetedAnimations.map((t) => (t.target as Node).name)));
    const rest = [...bones.values()].filter((b) => moving.has(b.name)).map((bone) => ({ bone, position: bone.position.clone(), rotation: bone.rotationQuaternion?.clone() ?? null }));
    // لون ملابس عشوائي من ألوان المظهر / A random outfit colour from the look's colours
    const colors = this.outfits.get(look) ?? [];
    const outfit = colors[Math.floor(Math.random() * colors.length)];
    for (const m of meshes) if (outfit && m.material?.name === LOOKS[look].outfit) m.material = outfit;
    // خامة الشعر رمادية تُلوَّن، ولون واحد للشعر والحاجبين / The hair texture is grey and tinted, one colour for hair and brows
    const hair = Math.floor(Math.random() * HAIR_COLORS.length);
    for (const m of meshes) if (m.material?.name.startsWith('M_Hair')) m.material = this.hairMaterial(m.material as PBRMaterial, hair);
    const actor: Actor = {
      look, root, eyes: meshes.filter((m) => /eye|brow/i.test(m.material?.name ?? '')), hair: meshes.filter((m) => /hair/i.test(m.material?.name ?? '')), groups: new Map(), bones, rest, playing: '', shown: true, lag: 0, job: null, spot: Vector3.Zero(), next: null, timer: 0, from: '', to: '', t: 0, crate: null, gear: null, settled: false, working: false, leaving: false, errand: 'none',
    };
    root.setEnabled(false);
    this.actors.push(actor);
    return actor;
  }

  /** مادة شعر بلون معيّن، تُنشأ مرة لكل مادة ولون / A hair material in one colour, created once per material and colour */
  private hairMaterial(base: PBRMaterial, color: number): Material {
    const key = `${base.uniqueId}:${color}`;
    let m = this.hair.get(key);
    if (!m) {
      const tinted = base.clone(`${base.name}-${color}`);
      tinted.albedoColor = Color3.FromHexString(HAIR_COLORS[color]);
      this.hair.set(key, tinted);
      m = tinted;
    }
    return m;
  }

  /** صندوق بين يدي الشخص بوحدات المتر (الشخص متجه نحو +z) / A crate in the person's hands in metres (the person faces +z) */
  private holdCrate(actor: Actor): void {
    if (actor.crate || !this.crate) return;
    const role = actor.job?.role;
    if (role === 'trader' || role === 'visitor') {
      // أهل السوق يحملون سلالًا ملآنة / Market people carry full baskets
      const goods = shapeMesh(this.scene, 'shapes:carried-basket', basket(0, 0, CARRIED_GOODS, 0.75));
      goods.parent = actor.root;
      goods.position.set(0, 0.86, 0.36);
      goods.isPickable = false;
      this.shadows?.addShadowCaster(goods);
      actor.crate = goods;
      return;
    }
    const crate = this.crate.instantiateModelsToScene((n) => n, false).rootNodes[0] as TransformNode;
    crate.parent = actor.root;
    // ضرب المقياس لا استبداله، حتى يبقى تصحيح اتجاه glTF / Multiply the scale rather than replace it, keeping glTF's handedness fix
    crate.scaling.scaleInPlace(0.38);
    crate.position.set(0, 0.92, 0.34);
    for (const m of crate.getChildMeshes(false)) {
      m.isPickable = false;
      this.shadows?.addShadowCaster(m);
    }
    actor.crate = crate;
  }

  /** رمح في اليد أو قوس على الظهر / A spear in hand or a bow on the back */
  private equip(actor: Actor, arm: Arm): void {
    const gear = shapeMesh(this.scene, `shapes:${arm}`, GEAR[arm]());
    gear.parent = actor.root;
    gear.isPickable = false;
    this.shadows?.addShadowCaster(gear);
    actor.gear = gear;
  }

  private release(actor: Actor): void {
    actor.job = null;
    actor.leaving = false;
    actor.root.setEnabled(false);
    actor.crate?.dispose();
    actor.crate = null;
    actor.gear?.dispose();
    actor.gear = null;
    this.play(actor, '');
  }

  private assign(actor: Actor, job: Job, corners: string[]): void {
    actor.job = job;
    actor.settled = false;
    actor.working = false;
    actor.next = null;
    actor.errand = 'none';
    if (job.arm) this.equip(actor, job.arm);
    if (job.role === 'walker') {
      actor.from = corners[Math.floor(Math.random() * corners.length)];
      actor.to = this.pickCorner(actor.from, null);
      actor.t = Math.random();
      this.play(actor, WALK);
    }
    actor.root.setEnabled(actor.shown);
  }

  private workAnim(job: Job): string {
    const anims = ROLES[job.role].anims;
    return anims[Math.floor(Math.random() * anims.length)];
  }

  private play(actor: Actor, name: string): void {
    if (actor.playing === name) return;
    actor.groups.get(actor.playing)?.stop();
    actor.playing = name;
    if (!name) return;
    const source = this.motions?.animationGroups.find((g) => g.name === name);
    if (!source) return;
    for (const { bone, position, rotation } of actor.rest) {
      bone.position.copyFrom(position);
      if (rotation) bone.rotationQuaternion?.copyFrom(rotation);
    }
    let group = actor.groups.get(name);
    if (!group) {
      group = new AnimationGroup(name, this.scene);
      for (const t of this.tracksOf(source, actor)) group.addTargetedAnimation(t.animation, actor.bones.get((t.target as Node).name)!);
      actor.groups.set(name, group);
    }
    group.start(true, 0.9 + Math.random() * 0.2, source.from, source.to);
    if (!actor.shown) group.pause();
  }

  /**
   * المسارات المتحركة فقط: ثوابت الموضع والحجم، وما يساوي الوضع الأصلي، وأصابع لا تُرى تشكل أكثر من أربعة أخماس الحساب بلا أثر
   * Only the tracks that move: constant positions and scales, values equal to the rest pose, and fingers too small to see are over
   * four fifths of the work with no effect
   */
  private tracksOf(source: AnimationGroup, actor: Actor): TargetedAnimation[] {
    const key = `${actor.look}:${source.name}`;
    let kept = this.tracks.get(key);
    if (!kept) {
      const rest = new Map(actor.rest.map((r) => [r.bone.name, r.rotation]));
      kept = source.targetedAnimations.filter(({ animation, target }) => {
        const { name } = target as Node;
        if (!actor.bones.has(name) || FINGERS.test(name)) return false;
        const values = animation.getKeys().map((k) => (k.value as Vector3 | Quaternion).asArray());
        const still = (to: number[]) => values.every((v) => v.every((n, i) => Math.abs(n - to[i]) < STILL));
        if (!still(values[0])) return true;
        const own = rest.get(name);
        return animation.targetProperty === 'rotationQuaternion' && !(own && still(own.asArray()));
      });
      this.tracks.set(key, kept);
    }
    return kept;
  }

  /** من خرج من الشاشة أو ابتعد كثيرًا يختفي وتتوقف حركته / Whoever leaves the screen or is too far is hidden and stops animating */
  private setShown(actor: Actor, shown: boolean): void {
    if (actor.shown === shown) return;
    actor.shown = shown;
    actor.root.setEnabled(shown);
    const group = actor.groups.get(actor.playing);
    if (shown) group?.play(true);
    else group?.pause();
  }

  /** نقطة عمل: داخل المربع للأماكن المفتوحة، أو في ممر السوق، أو على حلقة خارج الجدران، أو عند الكشك / A work spot: inside open places, in the market's lane, on a ring outside the walls, or at the stall */
  private spotIn({ plan, role, area }: Job): Vector3 {
    const { work, buildingUid, slot } = plan!;
    const s = this.world.settings.tileSize;
    const c = tileCenter(this.world, work.x, work.z);
    if (area === 'exact') return new Vector3(c.x, 0, c.z);
    if (area === 'lane') {
      const yaw = this.site.headingOf(buildingUid);
      const [x, z] = [(Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 6].map((v) => (v * s) / TILE_METRES);
      return new Vector3(c.x + x * Math.cos(yaw) + z * Math.sin(yaw), 0, c.z - x * Math.sin(yaw) + z * Math.cos(yaw));
    }
    if (area === 'around') {
      // الحطاب يقطع في أقرب غابة خارج الحدود إن وُجدت قريبة / A woodcutter chops in the nearest forest past the border when one is close
      const woods = role === 'woodcutter' && slot % 2 === 0 ? nearestForest(work, this.forest) : null;
      if (woods) {
        const w = tileCenter(this.world, woods.x, woods.z);
        return new Vector3(w.x + (Math.random() - 0.5) * s * 0.6, 0, w.z + (Math.random() - 0.5) * s * 0.6);
      }
      const angle = Math.random() * Math.PI * 2;
      const r = s * (0.36 + Math.random() * 0.08);
      return new Vector3(c.x + Math.cos(angle) * r, 0, c.z + Math.sin(angle) * r);
    }
    return new Vector3(c.x + (Math.random() - 0.5) * s * 0.6, 0, c.z + (Math.random() - 0.5) * s * 0.6);
  }

  /** من يعمل حول المبنى يواجهه / Those working around a building face it */
  private facing(job: Job, at: Vector3): Vector3 | undefined {
    if (job.area !== 'around') return undefined;
    const { work } = job.plan!;
    const c = tileCenter(this.world, work.x, work.z);
    return new Vector3(c.x - at.x, 0, c.z - at.z);
  }

  private place(actor: Actor, p: Vector3, facing?: Vector3): void {
    actor.root.position.set(p.x, Math.max(0, sampleHeight(this.world, p.x, p.z)), p.z);
    if (facing && facing.lengthSquared() > 1e-6) actor.root.rotation.y = Math.atan2(facing.x, facing.z);
  }

  private pickCorner(from: string, previous: string | null): string {
    const options = this.day.streets.get(from) ?? [];
    const forward = options.filter((k) => k !== previous);
    const list = forward.length ? forward : options;
    return list.length ? list[Math.floor(Math.random() * list.length)] : from;
  }

  private corner(key: string): Vector3 {
    const [cx, cz] = key.split(',').map(Number);
    return this.ground(this.layout?.shown(cx, cz) ?? { x: cx, z: cz });
  }

  /** نقطة بالمربعات في المشهد / A point in tiles, in the scene */
  private ground({ x, z }: Spot): Vector3 {
    const { halfX, halfZ } = worldHalfExtents(this.world);
    const s = this.world.settings.tileSize;
    return new Vector3(x * s - halfX, 0, z * s - halfZ);
  }

  /** الموضع على جانب الطريق بين زاويتين / The roadside position between two corners */
  private roadside(a: Vector3, b: Vector3, t: number): { at: Vector3; dir: Vector3 } {
    const dir = b.subtract(a);
    const side = dir.lengthSquared() > 0 ? new Vector3(dir.z, 0, -dir.x).normalize().scale(this.world.settings.tileSize * SIDE) : Vector3.Zero();
    return { at: Vector3.Lerp(a, b, t).add(side), dir };
  }

  /** حركة كل الناس في الإطار / Every person's movement this frame */
  private step(frame: number): void {
    const s = this.world.settings.tileSize;
    const camera = this.scene.activeCamera;
    const { day } = this;
    if (!camera) return;
    const { hour } = day;
    // قفزة في الوقت (عودة إلى اللعبة أو يوم جديد): كل شخصية تظهر في موضعها الصحيح مباشرة / A jump in time (coming back to the game, or a new day): everyone appears straight at the right place
    if (Math.abs(hour - this.hour) > 0.25) for (const a of this.actors) a.settled = false;
    this.hour = hour;
    const planes = Frustum.GetPlanes(camera.getTransformationMatrix());
    for (const actor of this.actors) {
      const job = actor.job;
      if (!job) continue;
      const at = actor.root.position;
      const distance = Vector3.Distance(at, camera.globalPosition) / s;
      const where = job.plan ? whereIs(job.plan, hour) : null;
      this.setShown(actor, where?.at !== 'home' && distance < SHOWN_TILES && planes.every((p) => p.dotCoordinate(at) > -s * 0.3));
      for (const m of actor.eyes) m.isVisible = distance < EYES_TILES;
      for (const m of actor.hair) m.isVisible = distance < HAIR_TILES;
      // خارج الشاشة تكفي أربع خطوات في الثانية / Off screen, four steps a second are enough
      actor.lag += frame;
      if (actor.settled && !actor.shown && actor.lag < 0.25) continue;
      const dt = actor.lag;
      actor.lag = 0;
      if (job.role === 'walker') this.stroll(actor, dt);
      else if (job.post) this.guard(actor, job.post, dt);
      else if (job.beat) this.patrol(actor, job.beat, dt);
      else if (job.worship) this.pray(actor, job.worship, dt);
      else if (job.work) this.construct(actor, job, job.work, dt);
      else if (job.plan && where) this.commute(actor, job, job.plan, where, dt);
    }
  }

  /** المارّ على الطرق الداخلية؛ والمنصرف يختفي عند باب بيت أو خارج الشاشة / A walker on the inner roads; one leaving vanishes at a home's door or off screen */
  private stroll(actor: Actor, dt: number): void {
    const { streets, doors } = this.day;
    if (!streets.has(actor.from) || (actor.leaving && !actor.shown)) return this.release(actor);
    actor.t += dt * WALK_SPEED;
    while (actor.t >= 1) {
      actor.t -= 1;
      const previous = actor.from;
      actor.from = actor.to;
      if (actor.leaving && doors.has(actor.from)) return this.release(actor);
      actor.to = this.pickCorner(actor.from, previous);
    }
    const { at, dir } = this.roadside(this.corner(actor.from), this.corner(actor.to), actor.t);
    this.follow(actor, at, dt, dir);
  }

  /** الحارس عند البوابة: خارجها وهي مفتوحة، وعند المصراعين وهما يتحركان، وداخلها وهي مغلقة / A gate guard: outside while it is open, at the leaves while they move, inside while it is shut */
  private guard(actor: Actor, post: Post, dt: number): void {
    const { day } = this;
    if ('corner' in post) {
      const top = this.site.corners()[post.corner];
      return this.watch(actor, top, top?.subtract(this.ground(this.heart)));
    }
    if ('outpost' in post) {
      const metre = this.world.settings.tileSize / TILE_METRES;
      const top = this.ground({ x: post.outpost.x + 0.5, z: post.outpost.z + 0.5 });
      // سطح البرج فوق أرضه هو، فالأرض ليست كلها على ارتفاع واحد / The roof is above the tower's own ground, as the land is not all at one height
      top.y = Math.max(0, sampleHeight(this.world, top.x, top.z)) + WATCH_TOWER_TOP * metre;
      return this.watch(actor, top, top.subtract(this.ground(this.heart)));
    }
    const { gate, side, tower } = post;
    const outward = this.outward(gate);
    if (tower) return this.watch(actor, this.site.lookouts(gate.opening.x, gate.opening.z)[side < 0 ? 0 : 1], outward);
    const { state, open } = day.gateState;
    const push = pusherAt(open);
    const [along, out] = state === 'open' && open >= 1 ? [0.5, 0.46] : state === 'closed' ? [0.4, -0.3] : [push.along / TILE_METRES, push.out / TILE_METRES];
    const walking = this.follow(actor, this.ground(gate.at(side * along, out)), dt);
    // كل حارس يدفع مصراعه خطوة خطوة ما دام يتحرك / Each guard pushes their leaf step by step while it moves
    if (open > 0 && open < 1) {
      actor.root.rotation.y = Math.atan2(outward.x, outward.z);
      this.play(actor, WALK);
    } else if (walking) this.play(actor, WALK);
    else {
      actor.root.rotation.y = Math.atan2(outward.x, outward.z);
      this.play(actor, STAND);
    }
  }

  /** رامٍ على سطح برج يراقب الخارج / An archer on a tower's roof watching outward */
  private watch(actor: Actor, top: Vector3 | undefined, facing: Vector3): void {
    if (!top) return this.release(actor);
    actor.root.position.copyFrom(top);
    actor.root.rotation.y = Math.atan2(facing.x, facing.z);
    actor.settled = true;
    this.play(actor, STAND);
  }

  /** جنديان جنبًا إلى جنب على مسار دوريتهما / Two soldiers side by side along their patrol's way */
  private patrol(actor: Actor, { patrol, side }: NonNullable<Job['beat']>, dt: number): void {
    const d = this.day.progressOf(patrol);
    if (d === null) return this.release(actor);
    const { from, to, t } = stretchAt(patrol, d);
    const shown = (p: Waypoint) => (p.road ? this.corner(`${p.x},${p.z}`) : this.ground(p));
    const { at, dir } = this.roadside(shown(from), shown(to), t);
    const across = new Vector3(dir.z, 0, -dir.x).normalize().scale(side * ABREAST * this.world.settings.tileSize);
    this.follow(actor, at.add(across), dt, dir);
    this.play(actor, WALK);
  }

  /** المصلي على طريقه إلى المسجد، ثم واقفًا في صفه نحو المصلى، ثم عائدًا / A worshipper on the way to the mosque, then standing in a row facing the hall, then returning */
  private pray(actor: Actor, w: Worshipper, dt: number): void {
    const now = this.day.worshipOf(w);
    if (!now) return this.release(actor);
    if (now.at === 'mosque') {
      const yaw = this.site.headingOf(w.mosque.uid);
      const place = rowPlace(w.slot);
      const m = this.world.settings.tileSize / TILE_METRES;
      const c = tileCenter(this.world, w.mosque.x, w.mosque.z);
      const at = new Vector3(c.x + (place.x * Math.cos(yaw) + place.z * Math.sin(yaw)) * m, 0, c.z + (place.z * Math.cos(yaw) - place.x * Math.sin(yaw)) * m);
      if (this.follow(actor, at, dt, undefined, 1.2)) return this.play(actor, WALK);
      actor.root.rotation.y = yaw + Math.PI;
      return this.play(actor, STAND);
    }
    const i = Math.min(w.way.length - 2, Math.floor(now.d));
    if (i < 0) return;
    const [a, b] = [this.corner(w.way[i]), this.corner(w.way[i + 1])];
    const { at, dir } = now.back ? this.roadside(b, a, 1 - (now.d - i)) : this.roadside(a, b, now.d - i);
    this.follow(actor, at, dt, dir);
    this.play(actor, WALK);
  }

  private outward(gate: CityGate): Vector3 {
    return this.ground(gate.at(0, 1)).subtract(this.ground(gate.at(0, 0)));
  }

  /** العامل أو البائع حيث تضعه ساعته: على الطريق، أو في عمله، أو في فتحة الحراسة / A worker or vendor where the hour puts them: on the road, at work, or in the wicket */
  private commute(actor: Actor, job: Job, plan: Commuter, where: Whereabouts, dt: number): void {
    if (where.at === 'home') return;
    if (where.at === 'work') {
      if (job.area === 'exact') return this.trade(actor, job, dt);
      this.carry(actor, false);
      return this.labour(actor, job, dt);
    }
    actor.working = false;
    actor.next = null;
    const resting = (where.at === 'back' || where.at === 'haul') && where.resting;
    // البائع يحمل بضاعته ذهابًا وعودة، والعامل يعود بما جمعه / A vendor carries the goods both ways, a worker returns with what was gathered
    // والزائر يعود بما اشتراه، والراعي يداه خاليتان / A visitor returns with their shopping, and a shepherd's hands are free
    this.carry(actor, plan.trade !== 'shepherd' && (where.at === 'out' ? plan.trade === 'vendor' : where.at === 'wicket' || where.loaded));
    const { at, dir } = this.onRoute(plan, where);
    this.follow(actor, at, dt, dir);
    this.play(actor, resting ? UNLOAD : WALK);
  }

  /** يعمل في نقطة ثم ينتقل مشيًا إلى نقطة أخرى في المبنى نفسه / Works at a spot, then walks to another at the same building */
  private labour(actor: Actor, job: Job, dt: number): void {
    if (!actor.working) {
      actor.working = true;
      actor.next = this.spotIn(job);
    }
    if (actor.next) {
      if (this.follow(actor, actor.next, dt, undefined, 0.5)) return this.play(actor, WALK);
      actor.spot = actor.next;
      actor.next = null;
      actor.timer = 4 + Math.random() * 6;
      this.place(actor, actor.spot, this.facing(job, actor.spot));
      return this.play(actor, this.workAnim(job));
    }
    actor.timer -= dt;
    if (actor.timer <= 0) actor.next = this.spotIn(job);
  }

  /** البنّاء: يدق عند القطعة التي ترتفع، ثم يحضر مادة من طرف الخط ويعود بها / A builder: hammers at the rising piece, then fetches material from the line's end and brings it back */
  private construct(actor: Actor, job: Job, { site, slot }: NonNullable<Job['work']>, dt: number): void {
    const { from, to } = site;
    const length = Math.abs(to.x - from.x) + Math.abs(to.z - from.z);
    const flat = from.z === to.z;
    const inward = Math.sign(flat ? this.heart.z + 0.5 - from.z : this.heart.x + 0.5 - from.x) || 1;
    /** نقطة على بعد d من أول الخط، وعلى off من جهة القرية / A point d along the line and off toward the village */
    const spot = (d: number, off: number) => this.ground(flat ? { x: from.x + d, z: from.z + inward * off } : { x: from.x + inward * off, z: from.z + d });
    const active = () => Math.min(length - 0.1, Math.max(0.1, workProgress(site, Date.now()) * length + (slot - (site.crew - 1) / 2) * BUILDER_GAP));
    /** أقرب كومة إلى القطعة التي ترتفع / The pile nearest the rising piece */
    const pile = () => {
      const near = pilesOf(site).reduce((a, b) => (Math.abs(b - active()) < Math.abs(a - active()) ? b : a));
      return spot(near + (slot - 1) * 0.12, PILE_OFF - 0.1);
    };
    if (!actor.working) {
      actor.working = true;
      actor.errand = slot % 2 ? 'fetch' : 'none';
      actor.next = actor.errand === 'fetch' ? pile() : spot(active(), BUILDER_OFF);
    }
    this.carry(actor, actor.errand === 'bring');
    if (actor.next) {
      if (this.follow(actor, actor.next, dt, undefined, BUILDER_PACE)) return this.play(actor, WALK);
      actor.spot = actor.next;
      actor.next = null;
      const fetching = actor.errand === 'fetch';
      actor.timer = fetching ? 0.6 : 1.6 + Math.random();
      if (!fetching) {
        actor.errand = 'none';
        this.place(actor, actor.spot, flat ? new Vector3(0, 0, -inward) : new Vector3(-inward, 0, 0));
      }
      return this.play(actor, fetching ? UNLOAD : this.workAnim(job));
    }
    actor.timer -= dt;
    if (actor.timer > 0) return;
    if (actor.errand === 'fetch') {
      actor.errand = 'bring';
      actor.next = spot(active(), BUILDER_OFF);
    } else {
      actor.errand = 'fetch';
      actor.next = pile();
    }
  }

  /**
   * أهل السوق: البائع يساوم وراء طاولته، ثم يحضر سلة من خلف كشكه ويضعها؛ والزائر يساوم أمام كشك ثم يحمل ما اشتراه إلى كشك آخر
   * Market people: a vendor haggles behind the table, then fetches a basket from behind the stall and sets it down; a visitor haggles at a stall, then carries the shopping to another
   */
  private trade(actor: Actor, job: Job, dt: number): void {
    if (!actor.working) {
      actor.working = true;
      actor.errand = 'none';
      actor.next = this.spotIn(job);
    }
    this.carry(actor, actor.errand === 'bring');
    if (actor.next) {
      if (this.follow(actor, actor.next, dt, undefined, 0.6)) return this.play(actor, WALK);
      actor.spot = actor.next;
      actor.next = null;
      const fetching = actor.errand === 'fetch';
      const setting = actor.errand === 'bring' && job.role === 'trader';
      actor.timer = fetching || setting ? 1.6 : 5 + Math.random() * 7;
      if (!fetching) this.place(actor, actor.spot, this.stallFacing(job, actor.spot));
      if (setting) actor.errand = 'none';
      return this.play(actor, fetching || setting ? UNLOAD : this.workAnim(job));
    }
    actor.timer -= dt;
    if (actor.timer > 0) return;
    if (job.role === 'visitor') {
      // يتنقل بين أكشاك سوقه وحده / Moves only between their own market's stalls
      const { tileSize } = this.world.settings;
      const stalls = this.day.openStalls.filter((s) => Vector3.Distance(this.ground(s), actor.root.position) < MARKET_REACH * tileSize);
      const stall = stalls[Math.floor(Math.random() * stalls.length)];
      actor.errand = 'bring';
      if (stall) actor.next = this.ground({ x: stall.x + Math.sin(stall.yaw) * BUYER_AT + (Math.random() - 0.5) * CROWDING, z: stall.z + Math.cos(stall.yaw) * BUYER_AT + (Math.random() - 0.5) * CROWDING });
      else actor.timer = 3;
      return;
    }
    if (actor.errand === 'fetch') {
      actor.errand = 'bring';
      actor.next = this.spotIn(job);
    } else if (Math.random() < FETCHING) {
      actor.errand = 'fetch';
      const back = this.stallFacing(job, actor.spot) ?? Vector3.Zero();
      actor.next = actor.spot.subtract(back.normalizeToNew().scale(this.world.settings.tileSize * STOCK_BEHIND));
    } else {
      actor.timer = 3 + Math.random() * 5;
      this.play(actor, this.workAnim(job));
    }
  }

  /** البائع يواجه ممر السوق، والزائر يواجه الكشك / A vendor faces the market lane, a visitor the stall */
  private stallFacing(job: Job, at: Vector3): Vector3 | undefined {
    // واجهة أقرب كشك نحو ممر سوقه، عند أي بوابة / The nearest stall's front faces its market's lane, at whichever gate
    let near: { yaw: number } | undefined;
    let best = Infinity;
    for (const s of this.day.openStalls) {
      const far = Vector3.DistanceSquared(this.ground(s), at);
      if (far < best) [best, near] = [far, s];
    }
    if (!near) return undefined;
    const toLane = new Vector3(Math.sin(near.yaw), 0, Math.cos(near.yaw));
    return job.role === 'visitor' ? toLane.scale(-1) : toLane;
  }

  /** يلحق بموضع محسوب مشيًا، أو يُنقل إليه إن لم يستقر بعد أو كان بعيدًا؛ يعيد true ما دام يمشي / Follows a computed place on foot, or jumps there when new or far off; returns true while walking */
  private follow(actor: Actor, target: Vector3, dt: number, dir?: Vector3, pace = CATCH_UP): boolean {
    const s = this.world.settings.tileSize;
    const to = target.subtract(actor.root.position);
    to.y = 0;
    const far = to.length();
    const stride = dt * WALK_SPEED * s * pace;
    // نقطة العمل تُقصد مشيًا مهما بعدت، ما دام ظاهرًا / A work spot is walked to however far, while visible
    if (!actor.settled || far <= stride || (dir && far > JUMP * s)) {
      this.place(actor, target, dir ?? to);
      actor.settled = true;
      return false;
    }
    this.place(actor, actor.root.position.add(to.scale(stride / far)), dir ?? to);
    return true;
  }

  private carry(actor: Actor, loaded: boolean): void {
    if (loaded) this.holdCrate(actor);
    actor.crate?.setEnabled(loaded);
  }

  /** الموضع والاتجاه على مسار صاحب الخطة؛ ويسير عليه القطيع مع راعيه / The place and direction on a commuter's route; a flock follows it with its shepherd */
  onRoute(plan: Commuter, where: Exclude<Whereabouts, { at: 'home' | 'work' }>): { at: Vector3; dir: Vector3 } {
    const { gate } = this.day;
    if (where.at === 'wicket') {
      const entry = plan.back[Math.max(0, Math.round(plan.backToGate - plan.approach))];
      const at = gate && entry === `${gate.opening.x},${gate.opening.z}` ? gate.at(WICKET_ALONG / TILE_METRES, 0.3 - 0.6 * where.t) : null;
      if (gate && at) return { at: this.ground(at), dir: this.outward(gate).scale(-1) };
      const c = this.corner(entry);
      return { at: c, dir: this.corner(plan.homeward[0] ?? entry).subtract(c) };
    }
    const middle = (t: Spot) => this.ground({ x: t.x + 0.5, z: t.z + 0.5 });
    if (where.at === 'out') return this.along(middle(plan.home), DOOR, plan.out, middle(plan.work), plan.approach, where.d);
    const store = plan.backToGate + plan.toStore;
    if (where.d <= store) {
      const spot = this.along(middle(plan.work), plan.approach, plan.back, middle(plan.store), DOOR, where.d);
      // العائد فارغ اليدين إلى عمله يواجه الجهة الأخرى / One going back to work empty-handed faces the other way
      return where.at === 'haul' && !where.loaded ? { at: spot.at, dir: spot.dir.scale(-1) } : spot;
    }
    return this.along(null, 0, plan.homeward, middle(plan.home), DOOR, where.d - store);
  }

  /** نقطة بعد d من مسار: من باب إلى الزوايا إلى باب / A point after d along a route: from a door, through the corners, to a door */
  private along(from: Vector3 | null, first: number, corners: string[], to: Vector3, last: number, d: number): { at: Vector3; dir: Vector3 } {
    if (!corners.length) return { at: to, dir: Vector3.Zero() };
    if (from && d < first) return this.roadside(from, this.corner(corners[0]), d / first);
    const past = d - first;
    const i = Math.floor(past);
    if (i < corners.length - 1) return this.roadside(this.corner(corners[i]), this.corner(corners[i + 1]), past - i);
    const end = this.corner(corners[corners.length - 1]);
    return this.roadside(end, to, Math.min(1, (past - corners.length + 1) / last));
  }
}

/** البنّاؤون بالمربعات: ما بينهم، وبعدهم عن السور، وسرعتهم / Builders in tiles: the space between them, their distance from the wall, and their pace */
const BUILDER_GAP = 0.45;
const BUILDER_OFF = 0.16;
const BUILDER_PACE = 2.2;

/** ما يحمله الجندي، وعصا المتطوع وفانوسه / What a soldier carries, and a volunteer's staff and lantern */
const GEAR = { spear, bow, staff };

/** نصف ما بين جنديي الدورية بالمربعات / Half the space between a patrol's two soldiers, in tiles */
const ABREAST = 0.05;

/** ميل البائع إلى إحضار بضاعة بعد كل مساومة، وبُعد مخزونه خلفه، وتفرق الزوار أمام الكشك بالمربعات / How often a vendor fetches goods after haggling, how far behind the stock lies, and how visitors spread before a stall, in tiles */
const FETCHING = 0.45;
const STOCK_BEHIND = 0.3;
const CROWDING = 0.16;
/** أبعد كشك يمشي إليه الزائر بالمربعات، فلا يغادر سوق بوابته / The farthest stall a visitor walks to, in tiles, so they stay in their gate's market */
const MARKET_REACH = 6;
/** لون التمر في السلة المحمولة / The dates' colour in a carried basket */
const CARRIED_GOODS: [number, number, number] = [0.62, 0.34, 0.14];

/** المسافة من باب إلى زاوية طريقه بالمربعات / From a door to its road corner, in tiles */
const DOOR = 0.5;

/** موضع تقريبي لصاحب خطة بالمربعات، لاختيار الأقرب إلى الكاميرا / A commuter's rough place in tiles, to choose those nearest the camera */
function spotOf(plan: Commuter, where: Whereabouts): Spot {
  if (where.at === 'work') return plan.work;
  if (where.at === 'home') return plan.home;
  if (where.at === 'wicket') return plan.store;
  const store = plan.backToGate + plan.toStore;
  const [list, d] = where.at === 'out' ? [plan.out, where.d - DOOR] : where.d <= store ? [plan.back, where.d - plan.approach] : [plan.homeward, where.d - store];
  const key = list[Math.max(0, Math.min(list.length - 1, Math.round(d)))];
  if (!key) return plan.work;
  const [x, z] = key.split(',').map(Number);
  return { x, z };
}
