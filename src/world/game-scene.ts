// مسؤولية الملف: تجميع المشهد ثلاثي الأبعاد كاملًا وتوفير واجهة واحدة للتعامل معه
// File responsibility: assembles the full 3D scene and exposes one API to work with it

import { Engine, Matrix, PointerEventTypes, Scene, Vector3, type AbstractMesh, type ShadowGenerator } from '@babylonjs/core';
import { APP_CONFIG, type QualityPreset } from '../config/app.config';
import { SceneClock } from '../core/scene-clock';
import type { GameDefinitions, Tile, World } from '../core/types';
import { sampleHeight, tileAtPoint, tileCenter, worldHalfExtents } from '../core/world-gen';
import { ModelLibrary } from '../assets/model-library';
import { loadSceneTime } from '../services/scene-time-store';
import { DayNight } from './day-night';
import { Nature } from './nature';
import { GroundPainter } from './ground-material';
import { TerrainSurface } from './terrain-surface';
import { adaptResolution } from './adaptive-resolution';
import { createEnvironment } from './environment';
import { StrategyCamera } from './strategy-camera';
import { createTerrainMesh } from './terrain-mesh';
import { TileHighlight } from './tile-highlight';
import { createWater } from './water';
import type { Sight } from './wall-pick';
import { showPerfMeter } from '../ui/perf-meter';

/** نقطة على الشاشة بإحداثيات CSS / Screen point in CSS pixels */
export interface ScreenPoint {
  x: number;
  y: number;
  visible: boolean;
}

/** ضغطة على العالم: المربع، وموضعها بإحداثيات المربعات، وشعاع نظرها / A tap on the world: its tile, its spot in tile coordinates and its view ray */
export type TileClick = (tile: Tile, at: { x: number; z: number }, sight: Sight) => void;

/** موضع السحب: المربع تحت المؤشر وأقرب زاوية شبكة إليه / Drag position: the tile under the pointer and the nearest grid corner */
export interface DragPoint {
  tile: Tile;
  corner: { x: number; z: number };
}

/** مستقبل أحداث السحب / Receiver of drag events */
export interface TileDragHandler {
  /** الزاوية المقصودة من موضع المؤشر بالمربعات؛ الأقرب على الشبكة إن غابت / The corner meant by the pointer's spot in tiles; the nearest on the grid when absent */
  snap?(at: { x: number; z: number }): { x: number; z: number };
  start(at: DragPoint): void;
  move(at: DragPoint): void;
  end(): void;
}

/** بُعد الكاميرا في صورة الموضع بالمربعات / The camera's distance in a place's picture, in tiles */
const PICTURE_TILES = 7.5;
/** المبنى يعلو موضعه على الأرض، فتُرفع الصورة بهذه النسبة من ارتفاع الشاشة / A building rises above its spot on the ground, so the picture is raised by this share of the screen's height */
const PICTURE_LIFT = 0.05;

export interface GameScene {
  /** إيقاف الرسم خلف شاشة كاملة أخرى مثل خريطة العالم / Stop drawing behind another full screen, such as the world map */
  setPaused(paused: boolean): void;
  /** صورة لموضع من المدينة كما هي الآن، دون أن تتحرك كاميرا اللاعب / A picture of a place in the city as it is now, without moving the player's camera */
  picture(at: { x: number; z: number }, width: number, height: number): string;
  readonly engine: Engine;
  readonly scene: Scene;
  readonly camera: StrategyCamera;
  readonly shadows: ShadowGenerator | null;
  readonly dayNight: DayNight;
  /** تسوية الأرض تحت المنشآت / Ground levelling under structures */
  readonly surface: TerrainSurface;
  /** محمّل النماذج ثلاثية الأبعاد / 3D model loader */
  readonly library: ModelLibrary;
  /** الأشجار والصخور / Trees and rocks */
  readonly nature: Nature;
  /** أقصى شخصيات ظاهرة حسب الجودة / Most characters shown, by quality */
  readonly maxPeople: number;
  /** رسم التراب والتربة على الأرض (العالم المستوي فقط) / Painting dirt and soil on the ground (flat world only) */
  readonly ground: GroundPainter | null;
  /** ربط مجسم بمربعه حتى يحدد النقر عليه ذلك المربع / Bind a mesh to its tile so clicking it selects that tile */
  registerPickable(mesh: AbstractMesh, tile: Tile): void;
  unregisterPickable(mesh: AbstractMesh): void;
  /**
   * يُستدعى عند النقر على مربع (وليس عند السحب)، مع نقطة النقر على الأرض بإحداثيات المربعات (كسرية)
   * Fires on a tile click (not a drag), with the clicked ground point in tile coordinates (fractional)
   */
  onTileClick(handler: TileClick): void;
  /**
   * وضع السحب: السحب يرسم مسارًا على المربعات بدل تدوير الكاميرا؛ null يعيد الكاميرا
   * Drag mode: dragging traces tiles instead of rotating the camera; null restores the camera
   */
  setTileDrag(handler: TileDragHandler | null): void;
  highlight(tile: Tile | null): void;
  /** موقع مركز المربع على سطح الأرض / Tile centre on the ground surface */
  tileAnchor(tile: { x: number; z: number }): Vector3;
  project(point: Vector3): ScreenPoint;
}

/**
 * ينشئ المحرك والمشهد: البيئة، التضاريس، البحر، الكاميرا، والتحديد
 * Creates engine and scene: environment, terrain, sea, camera and selection
 */
export function createGameScene(canvas: HTMLCanvasElement, world: World, defs: GameDefinitions, preset: QualityPreset): GameScene {
  const engine = new Engine(canvas, true, { stencil: true, preserveDrawingBuffer: false }, false);
  engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, preset.maxDevicePixelRatio));
  const governor = adaptResolution(engine);
  if (new URLSearchParams(location.search).has('perf')) showPerfMeter(engine, () => governor.reduction);
  const scene = new Scene(engine);

  const { halfX, halfZ } = worldHalfExtents(world);
  const span = Math.max(halfX, halfZ) * 2;
  const env = createEnvironment(scene, span, preset);
  // العالم المستوي بخامات واقعية، والقاري بألوان أنواع الأرض / The flat world uses realistic textures; the continent its terrain colours
  const textured = world.settings.worldMode === 'flat';
  const terrain = createTerrainMesh(scene, world, defs.terrain, textured);
  const ground = textured ? new GroundPainter(scene, terrain, world, preset.groundResolution) : null;
  // البحر في العالم المستوي خلف الغابة لا يُرى، فلا حاجة لانعكاس يعيد رسم الأرض مرتين كل إطار
  // On the flat world the sea is hidden past the forest, so it needs no reflections redrawing the ground twice a frame
  const water = createWater(scene, span, preset.waterReflections && !textured, [terrain, env.skybox]);
  const dayNight = new DayNight(scene, env, new SceneClock(defs.world.dayLengthMinutes, loadSceneTime()), span, water);
  const surface = new TerrainSurface(terrain, world);
  const library = new ModelLibrary(scene);
  // الطبيعة جزء من العالم نفسه، فتظهر من شاشة اختيار الموقع / Nature belongs to the world, so it shows from the start-site screen
  // الغابة المحيطة تُرسم حين يكون التوسع بقطعها / The surrounding forest is drawn when growth is by clearing it
  const nature = new Nature(library, world, preset.natureDensity, {
    inner: defs.stages[0]?.territoryRadius ?? 0, depth: defs.world.clearingSeconds > 0 ? defs.world.frontierDepth : 0, gap: defs.world.frontierGap,
  });
  void nature.build(env.shadows);
  const heightAt = (x: number, z: number): number => sampleHeight(world, x, z);
  const tileAnchor = (t: { x: number; z: number }): Vector3 => {
    const c = tileCenter(world, t.x, t.z);
    return new Vector3(c.x, Math.max(0, heightAt(c.x, c.z)), c.z);
  };

  // كل مجسم قابل للنقر يحمل مربعه، فالنقر على مبنى يحدد مربعه لا الأرض خلفه
  // Each pickable model carries its tile, so clicking a building selects its tile, not the ground behind
  const tileOfMesh = new Map<AbstractMesh, Tile>();
  const camera = new StrategyCamera(scene, canvas, { halfX, halfZ }, { x: 0, z: 0 }, world.settings.tileSize);
  // الطبيعة تُرسم حسب ما تراه الكاميرا / Nature is drawn by what the camera sees
  // الظلال تُحدَّث كل إطارين والكاميرا ثابتة، وكل إطار وهي تتحرك، ولا تُحدَّث بعد غياب الشمس
  // Shadows refresh every other frame while the camera is still, every frame while it moves, and not at all once the sun is down
  const shadowMap = env.shadows?.getShadowMap();
  const seen = new Vector3();
  scene.onBeforeRenderObservable.add(() => {
    const { target, radius } = camera.camera;
    if (shadowMap) {
      const moving = !seen.equalsWithEpsilon(camera.camera.globalPosition, 1e-3);
      seen.copyFrom(camera.camera.globalPosition);
      const rate = env.sun.intensity <= 0 ? 0 : moving ? 1 : 2;
      if (shadowMap.refreshRate !== rate) shadowMap.refreshRate = rate;
    }
    nature.updateView(camera.camera);
    dayNight.setFocus(target.x, target.z, radius);
  });
  const highlighter = new TileHighlight(scene, world);

  /** المربع تحت المؤشر؛ النقر على مبنى يحدد مربعه / Tile under the pointer; clicking a building selects its tile */
  const pickTile = (): { tile: Tile; at: { x: number; z: number }; sight: Sight } | null => {
    const pick = scene.pick(scene.pointerX, scene.pointerY, (m) => m === terrain || tileOfMesh.has(m));
    if (!pick?.hit || !pick.pickedMesh) return null;
    const tile = tileOfMesh.get(pick.pickedMesh) || (pick.pickedPoint ? tileAtPoint(world, pick.pickedPoint.x, pick.pickedPoint.z) : null);
    if (!tile) return null;
    const { tileSize } = world.settings;
    const p = pick.pickedPoint;
    const at = p ? { x: (p.x + halfX) / tileSize, z: (p.z + halfZ) / tileSize } : { x: tile.x + 0.5, z: tile.z + 0.5 };
    const { origin, direction } = scene.createPickingRay(scene.pointerX, scene.pointerY, Matrix.Identity(), camera.camera);
    return { tile, at, sight: { origin, direction, distance: pick.distance } };
  };

  /** المربع وأقرب زاوية شبكة تحت المؤشر / Tile and nearest grid corner under the pointer */
  const pickDrag = (): DragPoint | null => {
    const pick = scene.pick(scene.pointerX, scene.pointerY, (m) => m === terrain);
    if (!pick?.hit || !pick.pickedPoint) return null;
    const tile = tileAtPoint(world, pick.pickedPoint.x, pick.pickedPoint.z);
    if (!tile) return null;
    const { tileSize, tilesX, tilesZ } = world.settings;
    const at = { x: (pick.pickedPoint.x + halfX) / tileSize, z: (pick.pickedPoint.z + halfZ) / tileSize };
    const near = drag?.snap?.(at) ?? { x: Math.round(at.x), z: Math.round(at.z) };
    const corner = { x: Math.min(tilesX, Math.max(0, near.x)), z: Math.min(tilesZ, Math.max(0, near.z)) };
    return { tile, corner };
  };

  // تمييز النقر عن السحب: النقر فقط يحدد المربع، والسحب يرسم في وضع السحب
  // Tell clicks from drags: a click selects; in drag mode a drag traces the grid
  const clickHandlers: TileClick[] = [];
  let drag: TileDragHandler | null = null;
  let dragging = false;
  let lastDragKey = '';
  let down: { x: number; y: number } | null = null;
  scene.onPointerObservable.add((info) => {
    const e = info.event as PointerEvent;
    if (info.type === PointerEventTypes.POINTERDOWN && e.button === 0) {
      down = { x: e.clientX, y: e.clientY };
      const at = drag && pickDrag();
      if (drag && at) {
        dragging = true;
        lastDragKey = `${at.corner.x},${at.corner.z}`;
        drag.start(at);
      }
    } else if (info.type === PointerEventTypes.POINTERMOVE && dragging && drag) {
      const at = pickDrag();
      if (at && `${at.corner.x},${at.corner.z}` !== lastDragKey) {
        lastDragKey = `${at.corner.x},${at.corner.z}`;
        drag.move(at);
      }
    } else if (info.type === PointerEventTypes.POINTERUP && down) {
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      down = null;
      if (dragging) {
        dragging = false;
        drag?.end();
        return;
      }
      if (moved > APP_CONFIG.selection.clickTolerancePx) return;
      const hit = pickTile();
      if (hit) for (const h of clickHandlers) h(hit.tile, hit.at, hit.sight);
    }
  });

  let paused = false;
  engine.runRenderLoop(() => paused || scene.render());
  window.addEventListener('resize', () => engine.resize());

  return {
    setPaused: (on) => void (paused = on),
    picture(at, width, height) {
      const out = document.createElement('canvas');
      out.width = width;
      out.height = height;
      const p = tileAnchor(at);
      camera.visit(p.x, p.z, PICTURE_TILES * world.settings.tileSize, () => {
        scene.render();
        // اقتصاص وسط المشهد بنسبة الصورة المطلوبة / The scene's middle, cropped to the picture's proportions
        const k = Math.min(canvas.width / width, canvas.height / height);
        out.getContext('2d')!.drawImage(canvas, (canvas.width - width * k) / 2, Math.max(0, (canvas.height - height * k) / 2 - canvas.height * PICTURE_LIFT), width * k, height * k, 0, 0, width, height);
      });
      return out.toDataURL('image/jpeg', 0.82);
    },
    engine,
    scene,
    camera,
    shadows: env.shadows,
    dayNight,
    surface,
    library,
    nature,
    ground,
    maxPeople: preset.maxPeople,
    registerPickable: (mesh, tile) => tileOfMesh.set(mesh, tile),
    unregisterPickable: (mesh) => tileOfMesh.delete(mesh),
    onTileClick: (handler) => clickHandlers.push(handler),
    setTileDrag(handler) {
      // في وضع السحب يتوقف تدوير الكاميرا بالمؤشر فقط؛ العجلة والمفاتيح تبقى / Only pointer rotation pauses; wheel and keys stay
      const pointers = camera.camera.inputs.attached['pointers'];
      if (handler && !drag) pointers?.detachControl();
      if (!handler && drag) pointers?.attachControl(true);
      if (!handler && dragging) drag?.end();
      dragging = false;
      drag = handler;
    },
    highlight: (tile) => (tile ? highlighter.show(tile.x, tile.z) : highlighter.hide()),
    tileAnchor,
    project(point) {
      const w = engine.getRenderWidth();
      const h = engine.getRenderHeight();
      const p = Vector3.Project(point, Matrix.IdentityReadOnly, scene.getTransformMatrix(), camera.camera.viewport.toGlobal(w, h));
      return {
        x: (p.x * canvas.clientWidth) / w,
        y: (p.y * canvas.clientHeight) / h,
        visible: p.z > 0 && p.z < 1,
      };
    },
  };
}
