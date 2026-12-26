// مسؤولية الملف: رسم أسوار القرية وبواباتها التي يبنيها اللاعب على حواف المربعات، بطراز يتطور مع مستوى الحكم — سور طين منخفض،
// ثم سور أعلى بدعائم وأبراج، ثم سور نجدي بشرفات بيضاء وأبراج مزخرفة؛ وعند كل بوابة رئيسية مواقد نار تضيء المنطقة ليلًا.
// البوابة على ضلعين متجاورين رئيسية ببرجين ومصراعين، وعلى ضلع واحد صغيرة بفتحة أضيق وفانوس.
// File responsibility: draws the village walls and gates the player builds on tile edges, in a look that evolves with the government level —
// a low mud wall, then a taller one with buttresses and towers, then a Najdi wall with white merlons and decorated towers; every main gate has
// fire braziers that light the area at night. A gate on two adjacent edges is a main gate with two towers and door leaves; on one edge it is a
// small gate with a narrower opening and a lantern. Wall lengths are thin instances of one section, so drawing stays light

import { Color3, Matrix, Mesh, MeshBuilder, PointLight, Quaternion, StandardMaterial, TransformNode, Vector3, type Scene, type ShadowGenerator } from '@babylonjs/core';
import { banner, DARK, GOLD, MUD, MUD_DARK, MUD_PALE, PLASTER, RED, ROCK, scatter, squareTower, STONE, triangleBand, WOOD, WOOD_DARK, type Manner, type Shape } from '../assets/oasis-shapes';
import { edgeCorners, isUnderConstruction } from '../core/economy';
import { towerCorners } from '../core/garrison';
import { turretSpots } from '../core/wall-strength';
import { gateOpenings, outwardOf, type Opening } from '../core/gate-plan';
import type { BuildingDef, GameState, WallStyle, World } from '../core/types';
import { sampleHeight, worldHalfExtents } from '../core/world-gen';
import { TILE_METRES } from '../assets/village-kit';
import type { NightLights } from './day-night';
import { PILE_OFF, pilesOf, raisedAt, wallWorks, workProgress, type WallWork } from '../core/wall-works';
import { shapeMesh } from './oasis-mesh';
import { wallInSight, type Sight, type WallBody } from './wall-pick';

/** مقاسات كل طراز بالمتر؛ tower صفر بلا أبراج / Each style's measurements in metres; a zero tower means none */
const STYLES: Record<WallStyle, { height: number; width: number; tower: number; manner: Manner }> = {
  stakes: { height: 1.5, width: 0.5, tower: 0, manner: 'oasis' },
  palisade: { height: 2.7, width: 0.75, tower: 5.2, manner: 'oasis' },
  stone: { height: 3.3, width: 0.95, tower: 7.2, manner: 'najdi' },
};
/** طول مقطع السور المتكرر بالمتر / The repeated wall section's length in metres */
const SECTION = 2.2;
/** نصف عرض فتحة البوابة الرئيسية والصغيرة بالمتر / Half the main and the small gate opening in metres */
const GATE_HALF = 3.1;
/** ضلع برج البوابة، وبروزه أمام السور بالمتر / A gate tower's side, and how far it stands out before the wall, in metres */
const GATE_TOWER = 3.4;
const GATE_FORWARD = 0.7;
const SMALL_GATE_HALF = 1.2;
/** بعد فتحة الحراسة عن مركز البوابة، ونصف عرضها وارتفاعها بالمتر / The guards' wicket: its distance from the gate's centre, half width and height in metres */
export const WICKET_ALONG = 1.5;
const WICKET_HALF = 0.42;
const WICKET_HEIGHT = 1.8;
/** لون اللهب وضوء المصباح ليلًا / The flame colour and the lamp light at night */
const FIRE = new Color3(1, 0.52, 0.16);
const LAMP = new Color3(1, 0.84, 0.5);
/** زيادة ارتفاع أبراج البوابة الرئيسية والصغيرة عن السور بالمتر / How much taller the main and small gates stand than the wall, in metres */
const GATE_RISE = 4.6;
const SMALL_GATE_RISE = 0.7;
/** عمق سطح البرج تحت حافته بالمتر / How deep a tower's roof lies below its rim, in metres */
const TOWER_PARAPET = 0.6;
/** تفاوت ارتفاع مقاطع سور الطين / How much mud wall sections vary in height */
const UNEVEN = 0.09;
/** المستوى الذي تبدأ منه القاعدة الحجرية، وأبراج الدعم، وصفائح البوابة والرايات / The level from which the stone footing, the support turrets, and the gate plates and banners appear */
const FOOTING_FROM = 2;
const TURRETS_FROM = 3;
const ARMOUR_FROM = 4;
/** ضلع برج الدعم وارتفاعه فوق السور بالمتر / A support turret's side and rise above the wall, in metres */
const TURRET_SIDE = 2.1;
const TURRET_RISE = 1.5;
/** نصف سماكة الضغط على السور بالمربعات / The tap's half thickness on a wall, in tiles */
const TAP_HALF = 0.1;
/** مدى ضوء البوابة بالمربعات / The gate light's reach in tiles */
const GATE_LIGHT_TILES = 3.4;

interface Segment {
  a: Vector3;
  b: Vector3;
}

export class VillageWall {
  private root: TransformNode | null = null;
  private signature = '';
  private readonly metre: number;
  private readonly lamps: PointLight[] = [];
  private night = 0;
  private bodies: WallBody[] = [];
  /** مصاريع البوابات الرئيسية ومفاصلها، وانفتاحها الآن / The main gates' leaves on their hinges, and how open they are */
  private readonly leaves: { hinge: TransformNode; swing: number }[] = [];
  private readonly wickets: Mesh[] = [];
  private towers: { x: number; z: number; tops: Vector3[] }[] = [];
  /** أسطح أبراج الزوايا / The corner towers' roofs */
  cornerTops: Vector3[] = [];
  /** مستوى متانة السور، ولكل مستوى إضافة ظاهرة / The wall's strength level, each adding something visible */
  private strength = 1;
  private open = 1;
  private wicket = 0;
  /** ما يرتفع الآن: مقاطع السور وصاحب كل منها، وأجزاء البوابة / What is rising now: wall sections with each one's piece, and gate parts */
  private rising: { mesh: Mesh; full: Float32Array; live: Float32Array; sections: { work: WallWork; index: number }[] } | null = null;
  private readonly risingGates: { parts: TransformNode[]; work: WallWork }[] = [];
  /** ما أُنشئ منذ بدء رسم بوابة / What was created since a gate's drawing began */
  private parts: TransformNode[] = [];

  constructor(
    private readonly scene: Scene,
    private readonly world: World,
    private readonly defs: Map<string, BuildingDef>,
    lights: NightLights,
    private readonly shadows: ShadowGenerator | null,
  ) {
    this.metre = world.settings.tileSize / TILE_METRES;
    lights.add(this.material('flame'), FIRE);
    lights.add(this.material('lantern'), LAMP);
    lights.watch((level) => {
      this.night = level;
      for (const l of this.lamps) l.intensity = 1.6 * level;
    });
    scene.onBeforeRenderObservable.add(() => this.raise(Date.now()));
  }

  /** يعيد الرسم عند تغيّر الأسوار المكتملة أو الطراز / Redraws when the finished walls or the style change */
  sync(state: GameState, now: number, style: WallStyle | null, strength = 1): void {
    const look = style ?? 'stakes';
    this.strength = strength;
    const built = state.walls.filter((w) => !isUnderConstruction(w, now));
    const model = (id: string) => this.defs.get(id)?.model;
    const walls = built.filter((w) => model(w.buildingId) === 'wall').map((w) => w.edge).sort();
    const gates = built.filter((w) => model(w.buildingId) === 'gate').map((w) => w.edge).sort();
    // ما تحت البناء يُرسم مرتفعًا بالتدريج / What is under construction is drawn rising bit by bit
    const works = wallWorks({ ...state, walls: state.walls.filter((w) => ['wall', 'gate'].includes(model(w.buildingId) ?? '')) }, now);
    const signature = `${look}|${strength}|${walls.join(';')}|${gates.join(';')}|${works.map((w) => w.id + w.edges.length).join(';')}`;
    if (signature === this.signature) return;
    this.signature = signature;
    this.root?.dispose();
    for (const l of this.lamps) l.dispose();
    this.lamps.length = 0;
    this.leaves.length = 0;
    this.wickets.length = 0;
    this.towers = [];
    this.cornerTops = [];
    this.rising = null;
    this.risingGates.length = 0;
    this.root = null;
    const height = STYLES[look].height;
    this.bodies = [...walls.map((edge) => ({ edge, height: height * this.metre })), ...gates.map((edge) => ({ edge, height: (height + SMALL_GATE_RISE) * this.metre }))];
    if (!walls.length && !gates.length && !works.length) return;
    this.root = new TransformNode('village-wall', this.scene);
    const openings = gateOpenings(gates);
    const cuts = (list: Opening[]) => list.map((o) => ({ at: this.point(o.x, o.z), half: o.main ? GATE_HALF : SMALL_GATE_HALF }));
    this.drawWall(look, this.segments([...walls, ...gates], cuts(openings)));
    const isGate = new Set(state.walls.filter((w) => model(w.buildingId) === 'gate').map((w) => w.edge));
    const planned = works.flatMap((work) => gateOpenings(work.edges.filter((e) => isGate.has(e))).map((opening) => ({ work, opening })));
    this.drawRising(look, works, cuts(planned.map((p) => p.opening)));
    this.drawPiles(works, state.settlement);
    for (const { work, opening } of planned) {
      this.parts = [];
      this.drawGate(look, opening, outwardOf(opening, state.settlement));
      this.risingGates.push({ parts: this.parts, work });
    }
    if (STYLES[look].tower) this.drawTowers(look, walls);
    if (strength >= TURRETS_FROM) this.drawTurrets(look, turretSpots(walls, gates));
    for (const o of openings) this.drawGate(look, o, outwardOf(o, state.settlement));
    this.turnLeaves();
    this.raise(now);
  }

  /** مقاطع القطع التي تُبنى الآن بنسخ يتغير ارتفاعها / The sections of pieces being built, as instances whose height changes */
  private drawRising(look: WallStyle, works: WallWork[], cuts: { at: Vector3; half: number }[]): void {
    const sections: { work: WallWork; index: number }[] = [];
    const matrices = works.flatMap((work) => work.edges.flatMap((edge, index) => {
      const placed = this.sections(look, this.segments([edge], cuts));
      sections.push(...placed.map(() => ({ work, index })));
      return placed;
    }));
    if (!matrices.length) return;
    const mesh = shapeMesh(this.scene, `wall-section-${look}${this.footed ? '-footed' : ''}`, sectionShapes(look, this.footed));
    this.instances(mesh, null, matrices);
    const full = new Float32Array(matrices.length * 16);
    matrices.forEach((mx, i) => mx.copyToArray(full, i * 16));
    const live = full.slice();
    mesh.thinInstanceSetBuffer('matrix', live, 16, false);
    this.rising = { mesh, full, live, sections };
  }

  /** أكوام لبن وخشب قرب ما يُبنى، تختفي مع اكتماله / Stacks of mud brick and timber by what is being built, gone once it is finished */
  private drawPiles(works: WallWork[], heart: { x: number; z: number }): void {
    const scale = new Vector3(this.metre, this.metre, this.metre);
    const matrices = works.flatMap((w) => pilesOf(w).map((d) => {
      const flat = w.from.z === w.to.z;
      const inward = (Math.sign(flat ? heart.z + 0.5 - w.from.z : heart.x + 0.5 - w.from.x) || 1) * PILE_OFF;
      return Matrix.Compose(scale, Quaternion.FromEulerAngles(0, d * 1.7, 0), flat ? this.point(w.from.x + d, w.from.z + inward) : this.point(w.from.x + inward, w.from.z + d));
    }));
    if (matrices.length) this.instances(shapeMesh(this.scene, 'wall-pile', PILE), null, matrices);
  }

  /** يرفع ما تحت البناء إلى ارتفاعه الآن، كل إطار ما دام بناء جارٍ / Raises what is under construction to its present height, every frame while work runs */
  private raise(now: number): void {
    if (this.rising) {
      const { mesh, full, live, sections } = this.rising;
      // الصف الثاني من المصفوفة هو الارتفاع / The matrix's second row is the height
      sections.forEach(({ work, index }, i) => {
        const up = Math.max(0.001, raisedAt(work, index, now));
        for (let k = i * 16 + 4; k < i * 16 + 7; k++) live[k] = full[k] * up;
      });
      mesh.thinInstanceBufferUpdated('matrix');
    }
    for (const { parts, work } of this.risingGates) for (const part of parts) part.scaling.y = Math.max(0.001, workProgress(work, now)) * (part.metadata?.rise ?? 1);
  }

  /** انفتاح المصاريع وفتحة الحراسة من 0 إلى 1؛ شكلي لا يقطع الطرق / How open the leaves and the wicket are, 0 to 1; visual only, it cuts no road */
  setGate(open: number, wicket: number): void {
    if (open === this.open && wicket === this.wicket) return;
    this.open = open;
    this.wicket = wicket;
    this.turnLeaves();
  }

  /** سطحا برجي البوابة عند موضع / The roofs of the two towers of the gate at a place */
  lookouts(x: number, z: number): Vector3[] {
    return this.towers.find((t) => t.x === x && t.z === z)?.tops ?? [];
  }

  private turnLeaves(): void {
    for (const { hinge, swing } of this.leaves) hinge.rotation.y = swing * eased(this.open);
    for (const w of this.wickets) w.rotation.y = this.wicket * 1.3;
  }

  /** ضلع السور المرسوم تحت شعاع النظر، من أسفله إلى أعلاه، أو null / The drawn wall edge under the view ray, foot to top, or null */
  pick(sight: Sight): string | null {
    return wallInSight(this.bodies, sight, (x, z) => this.point(x, z), TAP_HALF * this.world.settings.tileSize);
  }

  /** نقطة على الشبكة (قد تكون كسرية) فوق سطح الأرض / A grid point (possibly fractional) on the ground surface */
  private point(cx: number, cz: number): Vector3 {
    const { tileSize } = this.world.settings;
    const { halfX, halfZ } = worldHalfExtents(this.world);
    const x = cx * tileSize - halfX;
    const z = cz * tileSize - halfZ;
    return new Vector3(x, Math.max(0, sampleHeight(this.world, x, z)), z);
  }

  /** الأضلاع مقطوعة حول فتحات البوابات / The edges cut around the gate openings */
  private segments(edges: string[], gates: { at: Vector3; half: number }[]): Segment[] {
    const out: Segment[] = [];
    for (const edge of edges) {
      const [[ax, az], [bx, bz]] = edgeCorners(edge);
      const a = this.point(ax, az);
      const b = this.point(bx, bz);
      const length = Vector3.Distance(a, b);
      // مواضع الفتحات على الضلع (من 0 إلى طوله) / Opening positions along the edge (0 to its length)
      const cuts = gates
        .filter((g) => Math.abs(Vector3.Cross(b.subtract(a), g.at.subtract(a)).length()) < 1e-3 * length * length)
        .map((g) => ({ t: Vector3.Dot(g.at.subtract(a), b.subtract(a)) / length, gap: g.half * this.metre }))
        .filter((c) => c.t > -c.gap && c.t < length + c.gap)
        .sort((p, q) => p.t - q.t);
      let from = 0;
      for (const { t, gap } of cuts) {
        if (t - gap > from) out.push({ a: Vector3.Lerp(a, b, from / length), b: Vector3.Lerp(a, b, (t - gap) / length) });
        from = Math.max(from, t + gap);
      }
      if (from < length) out.push({ a: Vector3.Lerp(a, b, from / length), b });
    }
    return out;
  }

  /** جسم السور: مقطع طين واحد يتكرر على طول كل قطعة ويتمدد قليلًا ليملأها / The wall body: one mud section repeated along each piece, stretched slightly to fill it */
  private drawWall(style: WallStyle, segments: Segment[]): void {
    this.instances(shapeMesh(this.scene, `wall-section-${style}${this.footed ? '-footed' : ''}`, sectionShapes(style, this.footed)), null, this.sections(style, segments));
  }

  /** مواضع المقاطع المتكررة على القطع / The repeated sections' places along the pieces */
  private sections(style: WallStyle, segments: Segment[]): Matrix[] {
    const m = this.metre;
    const matrices: Matrix[] = [];
    for (const { a, b } of segments) {
      const length = Vector3.Distance(a, b);
      if (length < 0.05) continue;
      const turn = Quaternion.FromEulerAngles(0, Math.atan2(b.x - a.x, b.z - a.z), 0);
      const count = Math.max(1, Math.round(length / (SECTION * m)));
      for (let i = 0; i < count; i++) {
        const at = Vector3.Lerp(a, b, (i + 0.5) / count);
        // سور الطين يرتفع وينخفض قليلًا على طوله، والنجدي مستوٍ / A mud wall rises and dips a little along its length; the Najdi one is level
        const rise = STYLES[style].manner === 'oasis' ? 1 + (scatter(at.x * 1.7 + at.z * 2.3) - 0.5) * 2 * UNEVEN : 1;
        matrices.push(Matrix.Compose(new Vector3(m, m * rise, length / count / SECTION), turn, at));
      }
    }
    return matrices;
  }

  /** أبراج مربعة على زوايا السور / Square towers on the wall's corners */
  private drawTowers(style: WallStyle, edges: string[]): void {
    const { tower, manner } = STYLES[style];
    const picked = towerCorners(edges);
    this.cornerTops = picked.map(({ x, z }) => this.point(x, z).addInPlaceFromFloats(0, (tower - TOWER_PARAPET) * this.metre, 0));
    const scale = new Vector3(this.metre, this.metre, this.metre);
    const flagged = this.strength >= ARMOUR_FROM;
    this.instances(shapeMesh(this.scene, `wall-tower-${style}${flagged ? '-flagged' : ''}`, [...squareTower(manner, 0, 0, 2.9, tower), ...(flagged ? banner(-0.8, -0.8, 3.2, tower - TOWER_PARAPET) : [])]), null, picked.map(({ x, z }) => Matrix.Compose(scale, Quaternion.Identity(), this.point(x, z))));
  }

  /** سور بقاعدة حجرية من المستوى الثاني / A stone-footed wall from the second level */
  private get footed(): boolean {
    return this.strength >= FOOTING_FROM;
  }

  /** أبراج دعم على امتداد السور، أقصر من أبراج الزوايا / Support turrets along the wall, shorter than the corner towers */
  private drawTurrets(style: WallStyle, spots: { x: number; z: number }[]): void {
    const { height, manner } = STYLES[style];
    const scale = new Vector3(this.metre, this.metre, this.metre);
    const flagged = this.strength >= ARMOUR_FROM;
    const shapes = [...squareTower(manner, 0, 0, TURRET_SIDE, height + TURRET_RISE), ...(flagged ? banner(0, 0, 3.2, height + TURRET_RISE - TOWER_PARAPET) : [])];
    this.instances(shapeMesh(this.scene, `wall-turret-${style}${flagged ? '-flagged' : ''}`, shapes), null, spots.map(({ x, z }) => Matrix.Compose(scale, Quaternion.Identity(), this.point(x, z))));
  }

  /**
   * البوابة: برجان وعارضة ومصراعان يدوران نحو الخارج، وأمامها ووراءها مواقد نار وضوء ليلي؛ والصغيرة دعامتان وفانوس
   * The gate: two towers, a lintel and leaves swinging outward, with fire braziers on both faces and a night light; a small gate is two piers and a lantern
   */
  private drawGate(style: WallStyle, opening: Opening, outward: number): void {
    const m = this.metre;
    const p = this.point(opening.x, opening.z);
    const angle = opening.horizontal ? 0 : Math.PI / 2;
    const turn = Quaternion.FromEulerAngles(0, angle, 0);
    // واجهة الأبراج البارزة نحو الخارج دائمًا / The projecting towers always face outward
    const face = Quaternion.FromEulerAngles(0, angle + (outward > 0 ? Math.PI : 0), 0);
    const scale = new Vector3(m, m, m);
    const kind = opening.main ? 'main' : 'small';
    this.instances(shapeMesh(this.scene, `gate-${kind}-${style}`, gateShapes(style, opening.main)), null, [Matrix.Compose(scale, face, p)]);
    /** نقطة بالمتر من مركز البوابة / A point in metres from the gate's centre */
    const at = (along: number, up: number, out: number) => p.add((opening.horizontal ? new Vector3(along, up, out) : new Vector3(out, up, -along)).scale(m));

    if (!opening.main) {
      const lantern = Matrix.Compose(new Vector3(0.36 * m, 0.48 * m, 0.36 * m), Quaternion.Identity(), at(SMALL_GATE_HALF + 0.35, STYLES[style].height * 0.8, 0.62));
      this.instances(MeshBuilder.CreateBox('lantern', { size: 1 }, this.scene), this.material('lantern'), [lantern], false);
      return;
    }
    this.hangLeaves(style, p, turn, outward);
    this.towers.push({ x: opening.x, z: opening.z, tops: [-1, 1].map((s) => at(s * (GATE_HALF + GATE_TOWER / 2), STYLES[style].height + GATE_RISE - TOWER_PARAPET, outward * GATE_FORWARD)) });
    const flames = BRAZIERS.map(([x, z]) => Matrix.Compose(new Vector3(0.62 * m, 1.05 * m, 0.62 * m), Quaternion.Identity(), at(x, 1.75, -outward * z)));
    this.instances(MeshBuilder.CreateCylinder('flame', { height: 1, diameterTop: 0, diameterBottom: 1, tessellation: 7 }, this.scene), this.material('flame'), flames, false);
    const light = new PointLight('gate-light', at(0, 3, outward * 2.4), this.scene);
    light.diffuse = FIRE;
    light.specular = Color3.Black();
    light.range = GATE_LIGHT_TILES * this.world.settings.tileSize;
    light.intensity = 1.6 * this.night;
    this.lamps.push(light);
  }

  /** المصراعان على مفصليهما، وفي أحدهما فتحة الحراسة / The two leaves on their hinges, one holding the guards' wicket */
  private hangLeaves(style: WallStyle, at: Vector3, turn: Quaternion, outward: number): void {
    const m = this.metre;
    const gate = new TransformNode('gate-leaves', this.scene);
    gate.parent = this.root;
    gate.position.copyFrom(at);
    gate.rotationQuaternion = turn;
    gate.scaling.setAll(m);
    gate.metadata = { rise: m };
    this.parts.push(gate);
    const add = (mesh: Mesh, parent: TransformNode) => {
      mesh.parent = parent;
      mesh.isPickable = false;
      this.shadows?.addShadowCaster(mesh);
      return mesh;
    };
    const height = lintelOf(style) - 0.1;
    for (const s of [-1, 1]) {
      const hinge = new TransformNode('gate-hinge', this.scene);
      hinge.parent = gate;
      hinge.position.x = s * (GATE_HALF - 0.04);
      add(shapeMesh(this.scene, `gate-leaf-${style}-${s}${this.strength >= ARMOUR_FROM ? '-armoured' : ''}`, leafShapes(-s, height, this.strength >= ARMOUR_FROM)), hinge);
      this.leaves.push({ hinge, swing: outward * s * LEAF_SWING });
      if (s < 0) continue;
      const wicket = add(shapeMesh(this.scene, 'gate-wicket', [{ kind: 'block', x: -WICKET_HALF, y: 0.06, z: 0, w: WICKET_HALF * 2, h: WICKET_HEIGHT - 0.08, d: 0.1, color: WOOD, surface: 'wood' }]), hinge);
      wicket.position.x = WICKET_ALONG + WICKET_HALF - GATE_HALF + 0.04;
      this.wickets.push(wicket);
    }
  }

  /** شكل واحد بنسخ رقيقة كثيرة / One shape drawn as many thin instances */
  private instances(mesh: Mesh, material: StandardMaterial | null, matrices: Matrix[], castShadow = true): void {
    if (!matrices.length) {
      mesh.dispose();
      return;
    }
    mesh.parent = this.root;
    this.parts.push(mesh);
    // null يبقي مادة الواحة المشتركة / null keeps the shared oasis material
    if (material) mesh.material = material;
    else mesh.makeGeometryUnique();
    mesh.isPickable = false;
    const buffer = new Float32Array(matrices.length * 16);
    matrices.forEach((mx, i) => mx.copyToArray(buffer, i * 16));
    mesh.thinInstanceSetBuffer('matrix', buffer, 16, true);
    mesh.thinInstanceRefreshBoundingInfo();
    if (castShadow) this.shadows?.addShadowCaster(mesh);
  }

  /** مادتا اللهب والفانوس، يضيئهما الليل / The flame and lantern materials, lit by night */
  private material(kind: 'flame' | 'lantern'): StandardMaterial {
    const name = `village-wall-${kind}`;
    const existing = this.scene.getMaterialByName(name) as StandardMaterial | null;
    if (existing) return existing;
    const m = new StandardMaterial(name, this.scene);
    m.specularColor = Color3.Black();
    m.diffuseColor = kind === 'flame' ? new Color3(0.95, 0.45, 0.12) : new Color3(0.92, 0.86, 0.66);
    return m;
  }
}

/** مقطع سور على محور z: جسم بحافة مستديرة، ودعامة في الوسيط، وشرفات ومثلثات في النجدي / A wall section along z: a soft-topped body, a buttress in the middle style, merlons and triangles when Najdi */
function sectionShapes(style: WallStyle, footed: boolean): Shape[] {
  const { height: h, width: w, manner } = STYLES[style];
  const out: Shape[] = [{ kind: 'block', x: 0, y: 0, z: 0, w, h, d: SECTION + w * 0.2, batter: w * 0.1, color: MUD_DARK }];
  if (style !== 'stakes') out.push({ kind: 'block', x: 0, y: 0, z: 0, w: w + 0.5, h: h * 0.72, d: 0.55, round: 0.18, batter: 0.16, color: MUD_DARK });
  // قاعدة حجرية من صفين / A stone footing in two courses
  if (footed) {
    out.push({ kind: 'block', x: 0, y: 0, z: 0, w: w + 0.7, h: h * 0.2, d: SECTION, color: STONE, surface: 'stone' });
    out.push({ kind: 'block', x: 0, y: h * 0.2, z: 0, w: w + 0.4, h: h * 0.16, d: SECTION, color: ROCK, surface: 'stone' });
  }
  // قمة مستديرة بلون أفتح / A rounded, lighter coping
  out.push({ kind: 'turned', x: 0, y: h - 0.02, z: -SECTION / 2, tilt: Math.PI / 2, profile: [[0, w * 0.42], [SECTION, w * 0.42]], sides: 8, color: MUD });
  if (manner === 'najdi') {
    for (const z of [-0.75, 0, 0.75].map((v) => (v * SECTION) / 2.25)) {
      out.push({ kind: 'plate', outline: 'merlon', x: 0, y: h + w * 0.3, z, yaw: Math.PI / 2, w: 0.64, h: 0.66, d: 0.3, color: PLASTER });
      for (const s of [-1, 1]) out.push({ kind: 'plate', outline: 'triangle', x: s * w * 0.42, y: h - 0.75, z, yaw: Math.PI / 2, w: 0.36, h: 0.36, d: 0.08, color: PLASTER });
    }
  }
  return out;
}

/** مواضع المواقد من مركز البوابة الرئيسية بالمتر، والسالب نحو الخارج / The braziers' places, negative being outward, from the main gate's centre in metres */
const BRAZIERS: [number, number][] = [[-GATE_HALF - 1.7, 2], [GATE_HALF + 1.7, 2], [-GATE_HALF - 2.4, -3.3], [GATE_HALF + 2.4, -3.3]];

/** برج بوابة بارز؛ والطيني بحافة جصية وشرفات على زواياه / A projecting gate tower; the mud one gets a plaster rim and corner horns */
function gateTower(manner: Manner, side: number, tall: number): Shape[] {
  const [x, z] = [side * (GATE_HALF + GATE_TOWER / 2), -GATE_FORWARD];
  const out = squareTower(manner, x, z, GATE_TOWER, tall);
  if (manner === 'najdi') return out;
  const reach = GATE_TOWER * 0.37 - 0.18;
  return [...out, ...[-1, 1].flatMap((a) => [-1, 1].map((b): Shape => ({ kind: 'block', x: x + a * reach, y: tall - 0.05, z: z + b * reach, w: 0.62, h: 0.62, d: 0.62, round: 0.16, batter: 0.12, color: PLASTER })))];
}

/** كومة لبن مرصوص وجذوع بجانبها / A stack of mud bricks with logs beside it */
const PILE: Shape[] = [
  ...[0, 1, 2].flatMap((row) => Array.from({ length: 3 - row }, (_, i): Shape => ({ kind: 'block', x: (i - (2 - row) / 2) * 0.62, y: row * 0.3, z: 0, w: 0.56, h: 0.28, d: 0.85, color: row % 2 ? MUD : MUD_DARK }))),
  ...[0, 1, 2].map((i): Shape => ({ kind: 'block', x: 0, y: 0.02 + (i === 1 ? 0.2 : 0), z: 0.8 + (i - 1) * 0.2, w: 2.2, h: 0.18, d: 0.18, color: WOOD, surface: 'wood' })),
];

/** زاوية انفتاح المصراع / How far a leaf swings */
const LEAF_SWING = Math.PI * 0.53;
/** حركة ناعمة عند الطرفين / Eased at both ends */
const eased = (open: number): number => open * open * (3 - 2 * open);
/** موضع من يدفع المصراع من الداخل على طوله، وبُعده عنه، بالمتر / Where along a leaf its pusher stands on the inner side, and how far from it, in metres */
const PUSH_AT = 2.3;
const PUSH_GAP = 0.6;

/** موضع دافع المصراع عند انفتاحه open، بالمتر من مركز البوابة: على طول السور ونحو الخارج / Where the pusher of a leaf stands when it is open by open, in metres from the gate's centre: along the wall and outward */
export function pusherAt(open: number): { along: number; out: number } {
  const a = LEAF_SWING * eased(open);
  return { along: GATE_HALF - Math.cos(a) * PUSH_AT - Math.sin(a) * PUSH_GAP, out: Math.sin(a) * PUSH_AT - Math.cos(a) * PUSH_GAP };
}
/** ارتفاع عارضة البوابة الرئيسية / The main gate's lintel height */
const lintelOf = (style: WallStyle): number => Math.min(STYLES[style].height + GATE_RISE - 1.6, 4.7);

/** مصراع من مفصله نحو dir: ألواح وعوارض؛ والأيمن مقطوع حول فتحة الحراسة / A leaf from its hinge toward dir: boards and battens; the right one is cut around the wicket */
function leafShapes(dir: number, h: number, armoured: boolean): Shape[] {
  const length = GATE_HALF - 0.06;
  const board = (from: number, to: number, y: number, top: number): Shape => ({ kind: 'block', x: dir * (from + to) / 2, y, z: 0, w: to - from, h: top - y, d: 0.14, color: WOOD_DARK, surface: 'wood' });
  const batten = (y: number, from = 0): Shape => ({ kind: 'block', x: dir * (from + length) / 2, y, z: 0, w: length - from - 0.04, h: 0.16, d: 0.22, color: WOOD, surface: 'wood' });
  // صفائح حديد بمسامير ذهبية على الوجهين / Iron plates with golden studs on both faces
  const plates = (from: number, to: number, y: number): Shape[] => (armoured ? [
    { kind: 'block', x: dir * (from + to) / 2, y, z: 0, w: to - from, h: 0.42, d: 0.26, color: DARK },
    ...Array.from({ length: Math.max(2, Math.round((to - from) / 0.55)) }, (_, i, all = Math.max(2, Math.round((to - from) / 0.55))): Shape => ({ kind: 'block', x: dir * (from + ((i + 0.5) * (to - from)) / all), y: y + 0.14, z: 0, w: 0.14, h: 0.14, d: 0.34, color: GOLD })),
  ] : []);
  if (dir > 0) return [board(0, length, 0.05, h), batten(0.4), batten(h * 0.5), batten(h - 0.45), ...plates(0, length, 0.85), ...plates(0, length, h * 0.68)];
  const near = GATE_HALF - 0.04 - WICKET_ALONG - WICKET_HALF;
  const far = near + WICKET_HALF * 2;
  return [board(0, near, 0.05, h), board(far, length, 0.05, h), board(near, far, WICKET_HEIGHT, h), batten(h - 0.45), batten(WICKET_HEIGHT + 0.06), ...plates(0, near, 0.85), ...plates(0, length, h * 0.68)];
}

/** بوابة على محور x / A gate along x */
function gateShapes(style: WallStyle, main: boolean): Shape[] {
  const { height, width, manner } = STYLES[style];
  const najdi = manner === 'najdi';
  const half = main ? GATE_HALF : SMALL_GATE_HALF;
  const pier = 0.95;
  const tall = height + (main ? GATE_RISE : SMALL_GATE_RISE);
  const out: Shape[] = [-1, 1].flatMap((s) => (main ? gateTower(manner, s, tall) : [{ kind: 'block', x: s * (half + 0.35), y: 0, z: 0, w: pier, h: tall, d: width + 0.4, round: 0.2, batter: 0.06, color: MUD } as Shape]));
  if (!main) return [...out, { kind: 'block', x: 0, y: tall - 0.5, z: 0, w: half * 2 + 0.4, h: 0.28, d: 0.36, color: WOOD, surface: 'wood' }];
  const lintel = lintelOf(style);
  if (najdi) {
    out.push({ kind: 'block', x: 0, y: lintel, z: 0, w: half * 2 + 0.6, h: 1.2, d: 1.9, color: MUD }, ...triangleBand(0, lintel + 0.45, 0, half * 2, 1.94, 0.42));
    for (let i = -4; i <= 4; i++) out.push({ kind: 'plate', outline: 'merlon', x: i * 0.68, y: lintel + 1.15, z: -0.7, w: 0.62, h: 0.75, d: 0.32, color: PLASTER });
  } else {
    // ممر طيني فوق المدخل على جذوع ظاهرة / A mud walk over the entrance on exposed beams
    out.push({ kind: 'block', x: 0, y: lintel, z: 0, w: half * 2 + 1, h: 0.34, d: 2, color: WOOD, surface: 'wood' }, { kind: 'block', x: 0, y: lintel + 0.32, z: 0, w: half * 2 + 0.6, h: 0.85, d: 1.7, round: 0.25, color: MUD_PALE });
    for (let i = -3; i <= 3; i++) out.push({ kind: 'block', x: i * 0.85, y: lintel + 0.02, z: -1.1, w: 0.22, h: 0.22, d: 0.8, color: WOOD_DARK, surface: 'wood' });
  }
  // إطار جصي أبيض وراية كبيرة على وجه كل برج، فتُعرف البوابة من بعيد / A white plaster frame and a large hanging on each tower's face, so the gate reads from afar
  const front = -GATE_FORWARD - GATE_TOWER / 2;
  for (const s of [-1, 1]) {
    const x = s * (half + GATE_TOWER / 2);
    out.push(
      { kind: 'block', x: s * (half + 0.12), y: 0, z: -0.98, w: 0.3, h: lintel, d: 0.16, color: PLASTER },
      { kind: 'block', x, y: tall - 1.5, z: front - 0.02, w: 1.9, h: 0.14, d: 0.16, color: WOOD_DARK, surface: 'wood' },
      { kind: 'block', x, y: tall - 4.3, z: front - 0.04, w: 1.5, h: 2.8, d: 0.07, color: RED },
      { kind: 'block', x, y: tall - 3.9, z: front - 0.09, w: 0.16, h: 1.2, d: 0.06, color: GOLD },
      ...[-1.6, -0.8, 0, 0.8, 1.6].map((roll): Shape => ({ kind: 'plate', outline: 'triangle', x, y: tall - 2.75, z: front - 0.1, roll, w: 0.26, h: 0.72, d: 0.06, color: GOLD })),
    );
  }
  out.push({ kind: 'block', x: 0, y: lintel - 0.16, z: -0.98, w: half * 2 + 0.5, h: 0.3, d: 0.16, color: PLASTER });
  for (const [x, z] of BRAZIERS) out.push({ kind: 'turned', x, y: 0, z, sides: 9, color: STONE, surface: 'stone', profile: [[0, 0.36], [0.2, 0.26], [0.95, 0.24], [1.25, 0.5], [1.3, 0.44]] });
  return out;
}
