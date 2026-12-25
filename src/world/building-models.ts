// مسؤولية الملف: مجسمات المباني حسب عمود "النموذج" وعصر كل مبنى (من مستواه) — موقع إنشاء تظهر فيه القطع بخاماتها من الأساس حتى
// السقف داخل سقالة خشبية، ثم المبنى المكتمل، وسقالة حوله أثناء ترقيته، ويُعاد تشكيله عند تغير عصره
// File responsibility: building models by the "model" column and each building's era (from its level) — a construction site where the
// real pieces appear from the foundations up to the roof inside a timber scaffold, then the finished building, a scaffold around it
// while it is upgraded, reshaped when its era changes
//
// الطرق تُرسم في road-network وليس هنا. / Roads are drawn by road-network, not here.

import { Color3, Mesh, MeshBuilder, Scene, StandardMaterial, TransformNode, Vector3, type AbstractMesh, type ShadowGenerator } from '@babylonjs/core';
import { looksFor, styleOf, type Era, type Look } from '../assets/catalog';
import { TILE_METRES, WATER_SURFACE } from '../assets/village-kit';
import type { ModelLibrary } from '../assets/model-library';
import { isRoad, isUnderConstruction, PAVING_MODELS } from '../core/economy';
import { isUpgrading } from '../core/levels';
import type { BuildingDef, GameState, PlacedBuilding, World } from '../core/types';
import { sampleHeight, tileCenter } from '../core/world-gen';
import { hash, roadSide, stanceOf, type Stance } from './building-stance';
import { GOODS, PANES, SHUTTERS } from '../assets/oasis-kit';
import { paneMaterial, shapeMesh } from './oasis-mesh';
import { POND_RADIUS, pondMesh } from './water-surface';

/** حصة أول الإنشاء التي لا يظهر فيها إلا الأساس والسقالة / The opening share of construction showing only the site and scaffold */
const SITE_SHARE = 0.1;
/** فوهة الدخان لكل نمط بالمتر، وبيت من كل ثلاثة يطبخ أهله / Each style's smoke outlet in metres; one house in three is cooking */
const HEARTHS: Record<string, { at: [number, number, number]; share: number }> = {
  smithy: { at: [2.5, 2.8, -1.4], share: 1 },
  'house-smith': { at: [2.8, 2.8, 0.2], share: 1 },
  house: { at: [-0.6, 3.3, -2.4], share: 3 },
};

/** الأنماط التي عند بابها فانوس / The styles with a lantern by the door */
const LANTERNS = /^(house|civic|development|bank|smithy|industry|tower|palace|market)/;

interface Model {
  root: TransformNode;
  meshes: AbstractMesh[];
  /** تقدم الإنشاء الذي تظهر عنده كل قطعة: الأدنى أولًا والسقف أخيرًا / The construction progress at which each piece appears: lowest first, roof last */
  reveal: Map<AbstractMesh, number>;
  /** السقالة أثناء الإنشاء / The scaffold during construction */
  scaffold: Mesh | null;
  done: boolean;
  era: Era;
  style: string;
  stance: Stance;
  /** مكتمل وثابت: مصفوفاته مجمّدة فلا تُحسب كل إطار / Finished and still: its matrices are frozen, not recomputed every frame */
  frozen: boolean;
  /** نوافذه وفوانيسه مضاءة ليلًا / Its windows and lanterns are lit at night */
  lit: boolean;
}

/**
 * يُنشئ شكل المبنى تحت عقدة أم: قطعه بالمتر تُصغَّر كلها ليناسب المربع
 * Spawns a look under a parent: its metre-based pieces scaled as a whole to fit the tile
 */
export async function spawnParts(library: ModelLibrary, scene: Scene, parent: TransformNode, look: Look, tileSize: number): Promise<AbstractMesh[]> {
  const kit = new TransformNode('kit', scene);
  kit.parent = parent;
  kit.scaling.setAll((look.size * tileSize) / look.extent);
  const all: AbstractMesh[] = [];
  await Promise.all(look.pieces.map(async (p) => {
    if (p.path === WATER_SURFACE) {
      // بركة طبيعية بقطر fit متر / A natural pool fit metres across
      const unit = (p.fit ?? 4) / 2 / POND_RADIUS;
      const pool = pondMesh(scene, [{ x: 0, z: 0 }], 0, (x, z) => [x * unit, p.y ?? 0.1, z * unit]);
      pool.parent = kit;
      pool.position.set(p.x, 0, p.z);
      all.push(pool);
      return;
    }
    if (p.shapes) {
      const mesh = shapeMesh(scene, p.path, p.shapes);
      mesh.parent = kit;
      mesh.position.set(p.x, p.y ?? 0, p.z);
      mesh.rotation.y = p.yaw ?? 0;
      mesh.receiveShadows = true;
      // المصاريع تظهر ليلًا فقط / Shutters show only at night
      if (p.path.endsWith(SHUTTERS)) mesh.setEnabled(false);
      all.push(mesh);
      return;
    }
    try {
      const { root, meshes } = await library.spawn(p.path, { footprint: p.fit, yaw: p.yaw });
      root.parent = kit;
      root.position.set(p.x, p.y ?? 0, p.z);
      all.push(...meshes);
    } catch (err) {
      console.warn('تعذّر تحميل القطعة', p.path, err);
    }
  }));
  return all;
}

/** مادة لون واحد مشتركة بالاسم / A shared single-colour material by name */
function plainMaterial(scene: Scene, name: string, color: Color3): StandardMaterial {
  const existing = scene.getMaterialByName(name) as StandardMaterial | null;
  if (existing) return existing;
  const m = new StandardMaterial(name, scene);
  m.diffuseColor = color;
  m.specularColor = new Color3(0.05, 0.05, 0.05);
  return m;
}

/** شكل ثابت لكل مبنى من بدائل نمطه في العصر / A stable look per building from its style's variants in the era */
export function partsFor(style: string, uid: string, era: Era): Look {
  const variants = looksFor(style, era);
  return variants[hash(uid) % variants.length];
}

export class BuildingModels {
  private readonly models = new Map<string, Model>();
  private shopsOpen = true;

  constructor(
    private readonly scene: Scene,
    private readonly world: World,
    private readonly library: ModelLibrary,
    private readonly defs: Map<string, BuildingDef>,
    private readonly shadows: ShadowGenerator | null,
    private readonly onCreate: (mesh: AbstractMesh, placed: PlacedBuilding) => void,
    private readonly onRemove: (mesh: AbstractMesh) => void,
  ) {}

  /**
   * مطابقة المجسمات مع الحالة وتحديث تقدم الإنشاء والترقية؛ eraOf عصر كل مبنى من مستواه، وisActive هل فيه سكان أو عمل
   * Match models to state and update construction and upgrade progress; eraOf gives each building's era from its level, isActive whether anyone lives or works in it
   */
  sync(state: GameState, now: number, eraOf: (placed: PlacedBuilding) => Era, isActive: (placed: PlacedBuilding) => boolean): void {
    const alive = new Set<string>();
    for (const placed of state.buildings) {
      const def = this.defs.get(placed.buildingId);
      // البلاط تلوّنه الأرض فلا مجسم له / Paving is painted by the ground, so it has no model
      if (!def || isRoad(def) || PAVING_MODELS.has(def.model)) continue;
      alive.add(placed.uid);
      let model = this.models.get(placed.uid);
      const era = eraOf(placed);
      // تغيّر العصر يعيد تشكيل المبنى بشكل عصره الجديد / An era change reshapes the building into its new era's look
      if (model && model.era !== era) {
        this.remove(placed.uid, model);
        model = undefined;
      }
      if (!model) model = this.create(placed, def, state, era);
      // النقل يحرك المجسم إلى مربعه الجديد / A move shifts the model to its new tile
      this.place(model, placed);
      if (!model.meshes.length) continue;
      // الترقية: المبنى ظاهر كاملًا وحوله سقالة حتى تكتمل / An upgrade: the whole building shown inside a scaffold until it completes
      if (model.done) {
        this.light(model, isActive(placed));
        const upgrading = isUpgrading(placed, now);
        if (upgrading && !model.scaffold) model.scaffold = this.buildScaffold(model.root, ...this.bounds(model));
        else if (!upgrading && model.scaffold) {
          model.scaffold.dispose();
          model.scaffold = null;
        }
        continue;
      }
      if (!isUnderConstruction(placed, now)) this.finish(model);
      else this.progress(model, (now - placed.startedAt) / Math.max(1, placed.completesAt - placed.startedAt));
    }
    for (const [uid, model] of this.models) if (!alive.has(uid)) this.remove(uid, model);
  }

  /** موضع المبنى في مربعه بوقفته، ويُجمَّد ما دام ثابتًا / The building's place in its tile with its stance, frozen while it stays put */
  private place(model: Model, placed: PlacedBuilding): void {
    const { root, stance } = model;
    const s = this.world.settings.tileSize;
    const c = tileCenter(this.world, placed.x, placed.z);
    const at = new Vector3(c.x + stance.dx * s, Math.max(0, sampleHeight(this.world, c.x, c.z)), c.z + stance.dz * s);
    if (!at.equalsWithEpsilon(root.position)) {
      root.position.copyFrom(at);
      model.scaffold?.position.copyFrom(at);
      this.freeze(model, false);
    } else if (model.done && !model.frozen) this.freeze(model, true);
  }

  /** المبنى النشط وحده تضيء نوافذه / Only an active building's windows glow */
  private light(model: Model, lit: boolean): void {
    if (model.lit === lit) return;
    model.lit = lit;
    for (const m of model.meshes) if (m.name.startsWith(PANES)) m.material = paneMaterial(this.scene, lit);
  }

  /** محلات الأسواق: البضائع نهارًا والمصاريع ليلًا / The markets' shops: goods by day and shutters by night */
  setShops(open: boolean): void {
    if (open === this.shopsOpen) return;
    this.shopsOpen = open;
    for (const model of this.models.values()) if (model.done) this.trade(model);
  }

  private trade(model: Model): void {
    for (const m of model.meshes) {
      if (m.name.endsWith(GOODS)) m.setEnabled(this.shopsOpen);
      else if (m.name.endsWith(SHUTTERS)) m.setEnabled(!this.shopsOpen);
    }
  }

  /** اتجاه المبنى المرسوم / The drawn building's heading */
  headingOf(uid: string): number {
    return this.models.get(uid)?.root.rotation.y ?? 0;
  }

  private freeze(model: Model, frozen: boolean): void {
    model.frozen = frozen;
    if (frozen) for (const node of [model.root, ...model.root.getDescendants(false)]) (node as TransformNode).computeWorldMatrix?.(true);
    for (const m of model.meshes) {
      if (frozen) m.freezeWorldMatrix();
      else m.unfreezeWorldMatrix();
    }
  }

  /** أمام أبواب المباني النشطة، حيث يسقط ضوء فوانيسها / Before the active buildings' doors, where their lanterns' light falls */
  doorsteps(): Vector3[] {
    const s = this.world.settings.tileSize;
    return [...this.models.values()].filter((m) => m.done && m.lit && LANTERNS.test(m.style)).map(({ root }) => root.position.add(new Vector3(Math.sin(root.rotation.y), 0, Math.cos(root.rotation.y)).scale(s * 0.24)));
  }

  /** فوهات الدخان في المباني المكتملة التي يقبلها lit / Smoke outlets of the finished buildings that lit accepts */
  hearths(state: GameState, lit: (placed: PlacedBuilding) => boolean): Vector3[] {
    const metre = this.world.settings.tileSize / TILE_METRES;
    return state.buildings.flatMap((placed) => {
      const model = this.models.get(placed.uid);
      const hearth = model?.done && HEARTHS[model.style];
      if (!model || !hearth || hash(placed.uid) % hearth.share || !lit(placed)) return [];
      return [Vector3.TransformCoordinates(Vector3.FromArray(hearth.at).scale(metre), model.root.computeWorldMatrix(true))];
    });
  }

  private remove(uid: string, model: Model): void {
    for (const m of model.meshes) this.onRemove(m);
    model.scaffold?.dispose();
    model.root.dispose();
    this.models.delete(uid);
  }

  private create(placed: PlacedBuilding, def: BuildingDef, state: GameState, era: Era): Model {
    const root = new TransformNode(`b-${placed.uid}`, this.scene);
    const style = styleOf(def);
    const stance = stanceOf(style, placed.uid, era);
    root.rotation.y = this.facing(placed, state) + stance.yaw;
    const model: Model = { root, meshes: [], reveal: new Map(), scaffold: null, done: false, era, style, stance, frozen: false, lit: true };
    this.models.set(placed.uid, model);
    void spawnParts(this.library, this.scene, root, partsFor(style, placed.uid, era), this.world.settings.tileSize).then((meshes) => {
      if (root.isDisposed()) return;
      model.meshes = meshes;
      for (const m of meshes) {
        m.isPickable = true;
        this.shadows?.addShadowCaster(m);
        this.onCreate(m, placed);
      }
      this.planConstruction(model);
      // حتى التحديث التالي: المبنى تحت الإنشاء يبدأ موقعًا فارغًا / Until the next sync, a building under construction starts as a bare site
      if (isUnderConstruction(placed, Date.now())) this.progress(model, 0);
    });
    return model;
  }

  /**
   * ترتيب ظهور القطع حسب ارتفاع قاعدتها (الأرضيات والجدران ثم الطابق الثاني ثم السقف)، وسقالة تحيط بالمبنى
   * Orders the pieces by the height of their base (floors and walls, then upstairs, then the roof), with a scaffold around the building
   */
  private planConstruction(model: Model): void {
    model.root.computeWorldMatrix(true);
    const base = model.root.position.y;
    const boxes = model.meshes.map((m) => {
      m.computeWorldMatrix(true);
      return m.getBoundingInfo().boundingBox;
    });
    const order = model.meshes.map((m, i) => ({ m, y: boxes[i].minimumWorld.y - base, i })).sort((a, b) => a.y - b.y || a.i - b.i);
    order.forEach(({ m }, rank) => model.reveal.set(m, SITE_SHARE + (1 - SITE_SHARE) * 0.95 * (rank / Math.max(1, order.length - 1))));
    model.scaffold = this.buildScaffold(model.root, ...this.bounds(model));
  }

  /** حدود المبنى كله في العالم / The whole building's world bounds */
  private bounds(model: Model): [Vector3, Vector3] {
    const min = new Vector3(Infinity, Infinity, Infinity);
    const max = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const m of model.meshes) {
      m.computeWorldMatrix(true);
      const b = m.getBoundingInfo().boundingBox;
      min.minimizeInPlace(b.minimumWorld);
      max.maximizeInPlace(b.maximumWorld);
    }
    return [min, max];
  }

  /** أعمدة خشبية حول المبنى وألواح أفقية على مستويين، بقياس المبنى نفسه / Timber poles around the building and planks at two levels, sized to the building */
  private buildScaffold(root: TransformNode, min: Vector3, max: Vector3): Mesh | null {
    const s = this.world.settings.tileSize;
    const height = max.y - root.position.y;
    if (!isFinite(height) || height < s * 0.08) return null;
    // حدود المبنى في العالم محاذية للمحاور، فتُرسم السقالة بلا دوران الجذر / World bounds are axis-aligned, so the scaffold ignores the root's rotation
    const pad = s * 0.03;
    const x0 = min.x - pad - root.position.x;
    const x1 = max.x + pad - root.position.x;
    const z0 = min.z - pad - root.position.z;
    const z1 = max.z + pad - root.position.z;
    const thick = s * 0.012;
    const parts: Mesh[] = [];
    for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1], [(x0 + x1) / 2, z1], [(x0 + x1) / 2, z0]]) {
      const pole = MeshBuilder.CreateBox('scaffold-pole', { width: thick, depth: thick, height: height * 0.92 }, this.scene);
      pole.position.set(x, height * 0.46, z);
      parts.push(pole);
    }
    for (const level of [0.3, 0.62]) {
      for (const [x, z, w, d] of [[(x0 + x1) / 2, z0, x1 - x0, thick], [(x0 + x1) / 2, z1, x1 - x0, thick], [x0, (z0 + z1) / 2, thick, z1 - z0], [x1, (z0 + z1) / 2, thick, z1 - z0]]) {
        const plank = MeshBuilder.CreateBox('scaffold-plank', { width: w, depth: d, height: thick * 0.8 }, this.scene);
        plank.position.set(x, height * level, z);
        parts.push(plank);
      }
    }
    const scaffold = Mesh.MergeMeshes(parts, true, true)!;
    scaffold.material = plainMaterial(this.scene, 'scaffold-wood', new Color3(0.5, 0.36, 0.22));
    scaffold.isPickable = false;
    scaffold.position.copyFrom(root.position);
    this.shadows?.addShadowCaster(scaffold);
    return scaffold;
  }

  /** إظهار القطع التي بلغها الإنشاء / Show the pieces construction has reached */
  private progress(model: Model, t: number): void {
    for (const m of model.meshes) if (!m.name.endsWith(SHUTTERS)) m.setEnabled(t >= (model.reveal.get(m) ?? 0));
  }

  /** المبنى المكتمل: كل القطع ظاهرة وتُزال السقالة / The finished building: every piece shown and the scaffold removed */
  private finish(model: Model): void {
    model.done = true;
    for (const m of model.meshes) m.setEnabled(true);
    this.trade(model);
    model.scaffold?.dispose();
    model.scaffold = null;
  }

  /** يتجه المبنى نحو أول ضلع من مربعه عليه طريق / The building faces the first side of its tile that holds a road */
  private facing(placed: PlacedBuilding, state: GameState): number {
    return roadSide(placed, new Set(state.roads.map((r) => r.edge))) ?? (hash(placed.uid) % 4) * (Math.PI / 2);
  }
}
