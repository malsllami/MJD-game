// مسؤولية الملف: مستشار جالس — وجه من شخصيات اللعبة، وثوب وبشت بلون منصبه وغترة وعقال مبنية بالكود
// File responsibility: a seated advisor — a face from the game's characters, with a thobe, a bisht in the office's colour, a ghutra and an agal built in code

import { Color3, Curve3, DynamicTexture, LoadAssetContainerAsync, Mesh, MeshBuilder, StandardMaterial, Texture, TransformNode, Vector3, VertexBuffer, VertexData, type Material, type PBRMaterial, type Scene } from '@babylonjs/core';

const MODEL = `${import.meta.env.BASE_URL}models/people/male_peasant.glb`;
/** أين تبدأ الرقبة من طول الشخصية، وطول الرأس مجسمًا هنا بالمتر / Where the neck starts along the character's height, and the head's height here in metres */
const NECK = 0.845;
const HEAD_HEIGHT = 0.31;
/** أسفل الرأس فوق المجلس / The head's base above the seat */
const HEAD_AT = 0.845;
/** الرأس أكبر قليلًا من الواقع ليُقرأ الوجه على الجوال، والوجه أفتح لأن خامته داكنة / The head is a little larger than life so the face reads on a phone, and lit up since its texture is dark */
const HEAD_SCALE = 1.2;
const FACE_LIGHT = 2.1;
/** ما فوق هذا من الشعر تغطيه الغترة / Hair above this is under the ghutra */
const BROW = 0.2;
const SIDES = 56;
const BEARDS = ['#2a1c14', '#8f877c', '#3a2a1e', '#1f1712', '#d9d3c8', '#5c4a3a'];

export type Faces = Mesh[];

/** الوجه والعينان واللحية كقوالب؛ فارغة إن تعذّر التحميل / The face, eyes and beard as templates; empty when loading fails */
export async function loadFaces(scene: Scene): Promise<Faces> {
  const container = await LoadAssetContainerAsync(MODEL, scene);
  container.addAllToScene();
  const parts = container.meshes.filter((m): m is Mesh => m instanceof Mesh && m.getTotalVertices() > 0);
  const top = Math.max(...parts.map((m) => (m.computeWorldMatrix(true), m.refreshBoundingInfo({ applySkeleton: true }), m.getBoundingInfo().boundingBox.maximumWorld.y)));
  const scale = HEAD_HEIGHT / (top * (1 - NECK));
  const out: Faces = [];
  for (const part of parts) {
    const kind = part.material?.name ?? '';
    if (!/skin|eye|hair/i.test(kind)) continue;
    const local = part.getPositionData(true, true);
    const uvs = part.getVerticesData(VertexBuffer.UVKind);
    const indices = part.getIndices();
    if (!local || !indices) continue;
    const matrix = part.getWorldMatrix();
    const world: Vector3[] = [];
    for (let i = 0; i < local.length; i += 3) world.push(Vector3.TransformCoordinates(new Vector3(local[i], local[i + 1], local[i + 2]), matrix));
    const hair = /hair/i.test(kind);
    const inside = (i: number) => world[i].y > top * NECK && Math.abs(world[i].x) < top * 0.11 && !(hair && (world[i].y - top * NECK) * scale > BROW);
    const map = new Map<number, number>();
    const data = new VertexData();
    const positions: number[] = [];
    const kept: number[] = [];
    const uv: number[] = [];
    const add = (i: number): number => {
      const known = map.get(i);
      if (known !== undefined) return known;
      const at = positions.length / 3;
      map.set(i, at);
      positions.push(world[i].x * scale, (world[i].y - top * NECK) * scale, world[i].z * scale);
      if (uvs) uv.push(uvs[i * 2], uvs[i * 2 + 1]);
      return at;
    };
    for (let t = 0; t < indices.length; t += 3) if (inside(indices[t]) && inside(indices[t + 1]) && inside(indices[t + 2])) kept.push(add(indices[t]), add(indices[t + 1]), add(indices[t + 2]));
    if (!kept.length) continue;
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, kept, normals);
    Object.assign(data, { positions, indices: kept, normals, uvs: uv });
    const mesh = new Mesh(`face:${kind}`, scene);
    data.applyToMesh(mesh);
    if (part.material?.getClassName() === 'PBRMaterial') (part.material as PBRMaterial).directIntensity = FACE_LIGHT;
    mesh.material = part.material;
    mesh.setEnabled(false);
    out.push(mesh);
  }
  for (const root of container.rootNodes) root.setEnabled(false);
  return out;
}

type Profile = readonly (readonly [number, number])[];

/** مقطع أنعم بنقاط بينية / A smoother profile, with points in between */
const smooth = (profile: Profile): Profile => Curve3.CreateCatmullRomSpline(profile.map(([y, r]) => new Vector3(y, r, 0)), 5).getPoints().map((p) => [p.x, Math.max(0, p.y)] as const);

/** قماش دائري بثنيات تتسع نحو الأسفل؛ opening نصف زاوية الفتحة الأمامية عند كل ارتفاع / Round cloth with folds widening downwards; opening is half the front opening's angle at each height */
function drape(scene: Scene, name: string, rows: Profile, opening: (y: number) => number, folds: number, depth: number, squash = 1): Mesh {
  const profile = smooth(rows);
  const uvs: number[] = [];
  const positions: number[] = [];
  const indices: number[] = [];
  const height = profile[profile.length - 1][0] || 1;
  profile.forEach(([y, r]) => {
    const open = opening(y);
    for (let i = 0; i <= SIDES; i++) {
      // الزاوية صفر نحو الأمام +z / Angle zero is the front, +z
      const a = open + ((Math.PI * 2 - open * 2) * i) / SIDES;
      const fold = 1 + Math.sin(a * folds + y * 3) * depth * Math.max(0, 1 - y / height);
      positions.push(Math.sin(a) * r * fold, y, Math.cos(a) * r * fold * squash);
      uvs.push(a / (Math.PI * 2), y);
    }
  });
  const row = SIDES + 1;
  for (let j = 0; j < profile.length - 1; j++) for (let i = 0; i < SIDES; i++) {
    const a = j * row + i;
    indices.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
  }
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const mesh = new Mesh(name, scene);
  const data = new VertexData();
  Object.assign(data, { positions, indices, normals, uvs });
  data.applyToMesh(mesh);
  return mesh;
}

const ROBE: Profile = [[0, 0.6], [0.07, 0.64], [0.17, 0.6], [0.28, 0.45], [0.42, 0.325], [0.58, 0.29], [0.72, 0.28], [0.81, 0.225], [0.87, 0.115]];
const THOBE: Profile = ROBE.map(([y, r]) => [y, r * 0.9] as const);
const OPEN = 0.3;
const GHUTRA: Profile = [[-0.17, 0.25], [-0.1, 0.225], [0, 0.185], [0.1, 0.163], [0.2, 0.158], [0.26, 0.146], [0.31, 0.105], [0.332, 0.05], [0.336, 0]];
/** الغترة تنغلق فوق الجبين وتنفتح عن الوجه / The ghutra closes above the brow and opens off the face */
const veil = (y: number): number => (y > 0.235 ? 0.02 : 0.02 + 0.76 * Math.min(1, (0.235 - y) / 0.05));

export class FigureMaker {
  private readonly mats = new Map<string, StandardMaterial>();

  constructor(private readonly scene: Scene, private readonly faces: Faces) {}

  /** hex لون البشت؛ وترتيب المستشار يميز شماغه ولحيته / hex is the bisht's colour; the advisor's order sets his headcloth and beard apart */
  make(name: string, hex: string, order: number): { root: TransformNode; head: TransformNode } {
    const { scene } = this;
    const root = new TransformNode(name, scene);
    const head = new TransformNode(`${name}:head`, scene);
    head.parent = root;
    head.position.set(0, HEAD_AT, 0.02);
    head.scaling.setAll(HEAD_SCALE);
    const put = (mesh: Mesh, material: Material, parent = root): Mesh => {
      mesh.material = material;
      mesh.parent = parent;
      return mesh;
    };
    const white = this.cloth('#c9c3b6');
    const gold = this.cloth('#c79a40');
    const robe = this.cloth(Color3.Lerp(Color3.FromHexString(hex), Color3.Black(), 0.3).toHexString());
    put(drape(scene, 'thobe', THOBE, () => 0, 9, 0, 0.95), white).position.z = 0.02;
    put(drape(scene, 'bisht', ROBE, () => OPEN, 11, 0.06, 0.95), robe);
    // ياقة الثوب وأزراره / The thobe's collar and buttons
    put(MeshBuilder.CreateTorus('collar', { diameter: 0.2, thickness: 0.035, tessellation: 24 }, scene), white).position.set(0, 0.86, 0.02);
    for (const [y, z] of [[0.77, 0.262], [0.69, 0.277], [0.61, 0.281]]) put(MeshBuilder.CreateSphere('button', { diameter: 0.018, segments: 4 }, scene), gold).position.set(0, y, z);
    // حافة البشت المذهبة على جانبي الفتحة / The bisht's gilt edge on both sides of the opening
    for (const side of [-1, 1]) {
      const path = smooth(ROBE).map(([y, r]) => new Vector3(side * Math.sin(OPEN) * r, y, Math.cos(OPEN) * r * 0.95 + 0.004));
      put(MeshBuilder.CreateTube('trim', { path, radius: 0.015, tessellation: 6 }, scene), gold);
      // الكم واليد على الركبة / The sleeve, and the hand on the knee
      const arm = Curve3.CreateCatmullRomSpline([[0.2, 0.76, 0], [0.33, 0.58, 0.05], [0.36, 0.4, 0.2], [0.27, 0.33, 0.4], [0.2, 0.31, 0.47]].map(([x, y, z]) => new Vector3(side * x, y, z)), 5).getPoints();
      const width = (i: number) => 0.082 + 0.05 * Math.sin((Math.PI * Math.min(1, i / (arm.length - 1)) * 0.75));
      const cuff = arm[arm.length - 1];
      put(MeshBuilder.CreateTube('sleeve', { path: arm, radiusFunction: width, tessellation: 18, cap: Mesh.CAP_ALL }, scene), robe);
      const ring = put(MeshBuilder.CreateTorus('cuff', { diameter: 0.235, thickness: 0.022, tessellation: 22 }, scene), gold);
      ring.position.copyFrom(cuff);
      ring.rotation.set(Math.PI / 2, -side * 0.75, 0);
      const hand = put(MeshBuilder.CreateSphere('hand', { diameterX: 0.1, diameterY: 0.07, diameterZ: 0.19, segments: 10 }, scene), this.cloth('#8d5d40'));
      hand.position.copyFrom(cuff).addInPlaceFromFloats(-side * 0.055, -0.015, 0.06);
      hand.rotation.y = -side * 0.8;
    }
    if (this.faces.length) for (const face of this.faces) put(face.clone(`${name}:${face.name}`), /hair/i.test(face.name) ? this.brows(face.material!, BEARDS[order % BEARDS.length]) : face.material!, head).setEnabled(true);
    else put(MeshBuilder.CreateSphere('face', { diameterX: 0.23, diameterY: 0.3, diameterZ: 0.25, segments: 14 }, scene), this.cloth('#b98560'), head).position.y = 0.14;
    const beard = put(MeshBuilder.CreateSphere('beard', { diameterX: 0.128, diameterY: 0.13, diameterZ: 0.13, segments: 12 }, scene), this.cloth(BEARDS[order % BEARDS.length]), head);
    beard.position.set(0, 0.022, 0.05);
    put(drape(scene, 'ghutra', GHUTRA, veil, 7, 0.05, 1.05), order % 2 ? white : this.checked(), head).position.z = -0.005;
    const black = this.cloth('#17120f');
    for (const y of [0.243, 0.266]) {
      const agal = put(MeshBuilder.CreateTorus('agal', { diameter: y < 0.25 ? 0.312 : 0.296, thickness: 0.024, tessellation: 32 }, scene), black, head);
      agal.position.set(0, y, -0.005);
      agal.rotation.x = -0.05;
    }
    return { root, head };
  }

  private cloth(hex: string): StandardMaterial {
    const known = this.mats.get(hex);
    if (known) return known;
    const m = new StandardMaterial(`cloth:${hex}`, this.scene);
    m.diffuseColor = Color3.FromHexString(hex);
    m.specularColor = Color3.Black();
    m.backFaceCulling = false;
    m.twoSidedLighting = true;
    this.mats.set(hex, m);
    return m;
  }

  /** الحاجبان بلون اللحية / Eyebrows in the beard's colour */
  private brows(base: Material, hex: string): Material {
    const m = base.clone(`brows:${hex}`)!;
    if (m.getClassName() === 'PBRMaterial') (m as PBRMaterial).albedoColor = Color3.FromHexString(hex);
    return m;
  }

  /** نقشة الشماغ الأحمر / The red shemagh's check */
  private checked(): StandardMaterial {
    const known = this.mats.get('checked');
    if (known) return known;
    const size = 64;
    const texture = new DynamicTexture('shemagh', size, this.scene, true);
    const ctx = texture.getContext() as CanvasRenderingContext2D;
    ctx.fillStyle = '#d8cfc2';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#a3281f';
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      ctx.fillRect(x * 16, y * 16, 11, 11);
      if ((x + y) % 2) ctx.fillRect(x * 16 + 11, y * 16 + 3, 5, 5);
    }
    texture.update();
    texture.uScale = 9;
    texture.vScale = 9;
    texture.wrapU = Texture.WRAP_ADDRESSMODE;
    texture.wrapV = Texture.WRAP_ADDRESSMODE;
    const m = this.cloth('#ffffff').clone('cloth:checked');
    m.diffuseTexture = texture;
    m.diffuseColor = new Color3(0.86, 0.86, 0.86);
    this.mats.set('checked', m);
    return m;
  }
}
