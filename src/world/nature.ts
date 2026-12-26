// مسؤولية الملف: الطبيعة — أشجار وصخور وأعشاب وزهور موزعة حسب نوع الأرض، وغابة كثيفة حول القرية الأولى، تُزال من المربعات المبنية والمقطوعة
// File responsibility: nature — trees, rocks, grass and flowers scattered by terrain, and a dense forest around the first village,
// cleared from built and cleared tiles
//
// لكل نوع مجسمان بنسخ خفيفة (thin instances): مفصّل للقريب من الكاميرا وخفيف للبعيد، ولا يُرسم إلا ما يقع داخل الشاشة.
// تُعاد تعبئة النسخ في ذاكرتها نفسها حين تتغير الخلايا الظاهرة فقط.
// Each kind has two thin-instanced meshes: a detailed one near the camera and a light one far away, and only what falls on screen is drawn.
// Instances are refilled into the same buffers only when the visible cells change.

import { Frustum, Matrix, Quaternion, Vector3, type ArcRotateCamera, type Mesh, type ShadowGenerator } from '@babylonjs/core';
import type { ModelLibrary } from '../assets/model-library';
import { OASIS_NATURE, SHAPES } from '../assets/oasis-kit';
import { TILE_METRES } from '../assets/village-kit';
import { NATURE_BY_TERRAIN, OUTCROP_NATURE, type NatureKind } from '../assets/catalog';
import { scatter } from '../assets/oasis-shapes';
import { createNoise } from '../core/noise';
import { tileKey } from '../core/economy';
import type { World } from '../core/types';
import { plantMaterial, shapeMesh } from './oasis-mesh';
import { CellGrid, DETAILED, LIGHT, packCells, type Spot } from './plant-cells';
import { edgeDistance, FLAT_EDGE_FOREST, sampleHeight, tileCenter } from '../core/world-gen';

/** ضلع الخلية، وبعد الكاميرا الذي تُرسم ضمنه مفصّلة، بالمربعات / A cell's side, and the camera distance within which it is detailed, in tiles */
const CELL_TILES = 4;
const DETAIL_TILES = 12;
/** نسبة الأشجار المتفرقة في مروج العالم المستوي (خارج الغابات)؛ قليلة حتى لا يتكرر الشكل نفسه في كل مكان / Share of stray trees on flat-world meadows (outside forests); few so the same shape is not repeated everywhere */
const STRAY_TREES = 0.14;
/** مدى أثر الماء على الخضرة بالمربعات، وكثافة النخيل في البقع القريبة منه وبينها / How far water feeds greenery in tiles, and palm density in the groves near it and between them */
const WATER_REACH = 4;
const GROVE = 1.5;
const BETWEEN_GROVES = 0.08;
/** كثافة الغابة: من الفرجات إلى قلب المجموعات، ومتوسطها ثابت فلا يزيد العدد / Forest density: from openings to the heart of a clump; the average holds, so the count does not grow */
const FOREST_OPENING = 0.15;
const FOREST_CLUMP = 4;
/** أصغر نخلة وأطولها، وأغلبها بينهما / The smallest and the tallest palm; most fall between */
const PALM_SMALL = 0.55;
const PALM_RANGE = 0.85;
/** أوزان تخلط أرقام النبتة / Weights mixing a plant's numbers */
const PRIMES = [0.7331, 1.9173, 3.3719, 7.1237, 11.519];

/** الغابة المحيطة: تبدأ بعد حدود القرية الأولى inner وتمتد depth مربعًا؛ depth صفر بلا غابة / The surrounding forest: from past the first village's border inner, depth tiles wide; zero depth for none */
export interface Frontier {
  inner: number;
  depth: number;
  /** مربعات فارغة بين القرية والغابة / Empty tiles between the village and the forest */
  gap: number;
}

/** نوع واحد: مواضعه وخلاياه، ومجسماته المفصّلة والخفيفة / One kind: its spots and cells, and its detailed and light meshes */
interface Kind {
  spots: Spot[];
  cells: Map<number, Float32Array>;
  detailed: Batch;
  light: Batch;
}

/** مجسمات تتشارك مصفوفات النسخ نفسها / Meshes sharing the same instance matrices */
interface Batch {
  meshes: Mesh[];
  data: Float32Array;
}

export class Nature {
  private readonly kinds: Kind[] = [];
  private hidden = new Set<string>();
  private hiddenSignature = '';
  private built = false;
  /** هل زُرعت الأرض؟ / Has the land been planted? */
  get ready(): boolean {
    return this.built;
  }
  private readonly grid: CellGrid;

  constructor(
    private readonly library: ModelLibrary,
    private readonly world: World,
    private readonly density: number,
    private readonly frontier: Frontier = { inner: 0, depth: 0, gap: 0 },
  ) {
    const { tileSize, tilesX, tilesZ } = world.settings;
    this.grid = new CellGrid((Math.max(tilesX, tilesZ) * tileSize) / 2, CELL_TILES * tileSize, DETAIL_TILES * tileSize);
  }

  /**
   * يوزّع الطبيعة على العالم بشكل ثابت حسب البذرة: الغابات تتجمع في بقع والمروج مفتوحة
   * Scatters nature deterministically by seed: forests gather in patches, meadows stay open
   */
  async build(shadows: ShadowGenerator | null): Promise<void> {
    const { tileSize, seed } = this.world.settings;
    const forest = createNoise(seed + 101, 3);
    /** رقم ثابت لكل نبتة لا يشبه جيرانه، فلا تصطف في صفوف / A stable number per plant unlike its neighbours', so none line up in rows */
    const jitter = (...parts: number[]) => scatter(parts.reduce((sum, p, i) => sum + p * PRIMES[i], seed % 9973));
    const byKind = new Map<NatureKind, Spot[]>();

    // مكامن الخشب غابات كثيفة، وأرض العاصمة المسطحة مفتوحة للبناء / Wood deposits are dense forests; the flat capital land stays open
    const forestTiles = new Set(this.world.deposits.filter((d) => d.resourceId === 'wood').flatMap((d) => d.tiles));
    // المعادن والحجر على السهل تظهر نتوءات صخرية / Ores and stone on the plain show as rock outcrops
    const outcrops = this.world.settings.worldMode === 'flat'
      ? new Set(this.world.deposits.filter((d) => d.resourceId !== 'wood' && d.resourceId !== 'oil').flatMap((d) => d.tiles))
      : new Set<string>();
    // في العالم المستوي: حزام غابة كثيفة يرسم حدود العالم / In a flat world: a dense forest belt marks the world's borders
    const edgeForest = (x: number, z: number) => this.world.settings.worldMode === 'flat' && edgeDistance(this.world.settings, x, z) < FLAT_EDGE_FOREST;
    const flat = this.world.settings.flatZoneRadius;
    const inBasin = (x: number, z: number) => this.world.basins.some((b) => Math.max(Math.abs(x - b.x), Math.abs(z - b.z)) <= flat);
    const sparse = this.world.settings.worldMode === 'flat' ? 0.3 : 1;
    const { inner, depth, gap } = this.frontier;
    const aroundVillage = (x: number, z: number) => depth > 0 && this.world.basins.some((b) => {
      const d = Math.max(Math.abs(x - b.x), Math.abs(z - b.z));
      return d > inner + gap && d <= inner + gap + depth;
    });
    const ponds = new Set([...this.world.ponds, ...this.world.springs]);
    const waters = [...ponds].map((k) => k.split(',').map(Number));
    /** قرب المربع من الماء: 1 بجواره، 0 خارج مداه / How near a tile is to water: 1 beside it, 0 out of reach */
    const wetness = (x: number, z: number) => {
      let nearest = Infinity;
      for (const [wx, wz] of waters) nearest = Math.min(nearest, Math.hypot(wx - x, wz - z));
      return Math.max(0, 1 - Math.max(0, nearest - 1) / WATER_REACH);
    };
    const groves = createNoise(seed + 707, 2);
    for (const tile of this.world.tiles) {
      const key = tileKey(tile.x, tile.z);
      if (ponds.has(key)) continue;
      const options = outcrops.has(key) ? OUTCROP_NATURE : NATURE_BY_TERRAIN[tile.terrainId];
      if (!options) continue;
      // الغابات بقع متفرقة تتخللها مروج مفتوحة / Forests are scattered patches between open meadows
      let patch = Math.max(0.1, forest(tile.x * 0.11, tile.z * 0.11) * 2.6 - 0.75);
      const wet = wetness(tile.x, tile.z);
      const dense = forestTiles.has(key) || edgeForest(tile.x, tile.z) || aroundVillage(tile.x, tile.z);
      if (dense) patch = FOREST_OPENING + FOREST_CLUMP * Math.max(0, Math.min(1, (groves(tile.x * 0.32 + 50, tile.z * 0.32 + 50) - 0.28) / 0.44));
      // قرب الماء: بساتين نخيل متجمعة بينها فراغات، وتخف كلما ابتعدت / Near water: clustered palm groves with gaps between, thinning with distance
      else if (wet > 0) patch = wet * (groves(tile.x * 0.45, tile.z * 0.45) > 0.52 ? GROVE : BETWEEN_GROVES);
      else if (inBasin(tile.x, tile.z)) patch *= 0.25;
      // العالم المستوي كله يابسة، فالأشجار المتفرقة خارج الغابات أخف للحفاظ على الأداء / A flat world is all land, so stray trees are lighter for performance
      else patch *= this.world.settings.worldMode === 'flat' ? STRAY_TREES : 1;
      const c = tileCenter(this.world, tile.x, tile.z);
      options.forEach((kind, k) => {
        const wanted = kind.perTile * this.density * (kind.tree ? patch : sparse * (1 + wet * 3));
        let count = Math.floor(wanted);
        if (jitter(tile.x, tile.z, k) < wanted - count) count++;
        for (let i = 0; i < count; i++) {
          const r = (a: number) => jitter(tile.x, tile.z, k, i, a);
          // خارج الغابة تتجمع أشجار المربع حول نقطة واحدة / Outside the forest a tile's trees gather round one spot
          const huddle = kind.tree && !dense;
          const [gx, gz] = huddle ? [jitter(tile.x, tile.z, 40) - 0.5, jitter(tile.x, tile.z, 41) - 0.5] : [0, 0];
          const spread = tileSize * (huddle ? 0.42 : 1);
          const wx = c.x + gx * tileSize * 0.45 + (r(1) - 0.5) * spread;
          const wz = c.z + gz * tileSize * 0.45 + (r(2) - 0.5) * spread;
          const y = sampleHeight(this.world, wx, wz);
          if (y < 0.15) continue;
          const scale = kind.tree ? PALM_SMALL + ((r(3) + r(5)) / 2) * PALM_RANGE : 0.75 + r(3) * 0.5;
          const matrix = Matrix.Compose(new Vector3(scale, scale, scale), Quaternion.RotationYawPitchRoll(r(4) * Math.PI * 2, 0, 0), new Vector3(wx, y, wz));
          const list = byKind.get(kind) ?? [];
          list.push({ key, x: wx, z: wz, matrix });
          byKind.set(kind, list);
        }
      });
    }

    // كل الأنواع تُحمَّل معًا بالتوازي / All kinds load in parallel
    await Promise.all([...byKind].map(async ([kind, spots]) => {
      const footprint = tileSize * kind.size;
      const detailed = this.batch(await this.bake(kind.path, footprint), spots.length);
      const light = this.batch(kind.light ? await this.bake(kind.light, footprint) : [], spots.length);
      if (shadows) for (const m of [...detailed.meshes, ...light.meshes]) shadows.addShadowCaster(m);
      this.kinds.push({ spots, cells: new Map(), detailed, light });
    }));
    this.built = true;
    this.repack();
  }

  /** ذاكرة نسخ واحدة تسع كل مواضع النوع، تُعاد تعبئتها دون إنشاء جديد / One instance buffer that fits all the kind's spots, refilled without reallocating */
  private batch(meshes: Mesh[], capacity: number): Batch {
    const data = new Float32Array(capacity * 16);
    for (const m of meshes) {
      m.doNotSyncBoundingInfo = true;
      m.thinInstanceSetBuffer('matrix', data, 16, false);
      m.setEnabled(false);
    }
    return { meshes, data };
  }

  /** تحميل نموذج ودمج تحويله في رؤوسه حتى تكفي مصفوفة النسخة وحدها / Load a model and bake its transform so each instance needs only its matrix */
  private async bake(path: string, footprint: number): Promise<Mesh[]> {
    if (path.startsWith(SHAPES)) return [this.plant(path)];
    const { root, meshes } = await this.library.spawn(path, { footprint });
    const baked: Mesh[] = [];
    for (const m of meshes as Mesh[]) {
      if (!m.getTotalVertices()) continue;
      m.computeWorldMatrix(true);
      m.setParent(null);
      m.makeGeometryUnique();
      m.bakeCurrentTransformIntoVertices();
      m.isPickable = false;
      m.alwaysSelectAsActiveMesh = true;
      baked.push(m);
    }
    root.dispose(true);
    return baked;
  }

  /** نبات الواحة المرسوم بالكود، بمقاسه الحقيقي / An oasis plant drawn in code, at its true size */
  private plant(path: string): Mesh {
    const mesh = shapeMesh(this.library.scene, path, OASIS_NATURE[path.slice(path.lastIndexOf(':') + 1)]);
    mesh.material = plantMaterial(this.library.scene);
    mesh.makeGeometryUnique();
    mesh.scaling.setAll(this.world.settings.tileSize / TILE_METRES);
    mesh.bakeCurrentTransformIntoVertices();
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    return mesh;
  }

  /** إخفاء الطبيعة من المربعات المبنية؛ يُعاد التوزيع عند التغير فقط / Clear nature from built tiles; redistributed only on change */
  hide(keys: Set<string>): void {
    const signature = [...keys].sort().join(';');
    if (signature === this.hiddenSignature) return;
    this.hiddenSignature = signature;
    this.hidden = keys;
    this.repack();
  }

  /** إعادة توزيع المواضع على الخلايا بعد تغيّر المربعات المبنية / Redistribute the spots into cells after the built tiles change */
  private repack(): void {
    if (!this.built) return;
    for (const kind of this.kinds) kind.cells = packCells(this.grid, kind.spots, this.hidden);
    this.refill();
  }

  /** تعبئة النسخ من الخلايا الظاهرة / Fill the instances from the visible cells */
  private refill(): void {
    const { states } = this.grid;
    for (const { cells, detailed, light } of this.kinds) {
      for (const [batch, wanted] of [[detailed, DETAILED], [light, LIGHT]] as const) {
        if (!batch.meshes.length) continue;
        let length = 0;
        for (const [i, data] of cells) {
          if (states[i] !== wanted) continue;
          batch.data.set(data, length);
          length += data.length;
        }
        for (const m of batch.meshes) {
          m.setEnabled(length > 0);
          if (!length) continue;
          m.thinInstanceCount = length / 16;
          m.thinInstanceBufferUpdated('matrix');
        }
      }
    }
  }

  /** ما تراه الكاميرا الآن؛ يُستدعى كل إطار ولا يعمل شيئًا إن لم تتغير الخلايا / What the camera sees now; called every frame and idle unless the cells change */
  updateView(camera: ArcRotateCamera): void {
    if (this.built && this.grid.update(Frustum.GetPlanes(camera.getTransformationMatrix()), camera.globalPosition)) this.refill();
  }
}
