// مسؤولية الملف: الجداول وقنوات الري المكتملة — مجارٍ طبيعية بضفاف من حجارة وقصب، وأفلاج مبنية بحواف حجرية قرب الحقول، وجسور ألواح حيث يعبرها طريق
// File responsibility: finished streams and irrigation canals — natural courses with banks of stones and reeds, built channels with stone sides by the fields, and plank bridges where a road crosses

import type { Mesh, Scene, ShadowGenerator } from '@babylonjs/core';
import { boulder, LEAF, REED, scatter, STONE, tuft, WOOD, WOOD_DARK, type Shape } from '../assets/oasis-shapes';
import { TILE_METRES } from '../assets/village-kit';
import { edgeBetween, edgeCorners, edgeTiles, isUnderConstruction, tileKey } from '../core/economy';
import { sourceCorners } from '../core/irrigation';
import type { BuildingDef, GameDefinitions, GameState, World } from '../core/types';
import { sampleHeight, worldHalfExtents } from '../core/world-gen';
import { shapeMesh } from './oasis-mesh';
import type { RoadLayout } from './road-layout';
import { streamMesh, type Stream } from './water-surface';
import { sharedCorners, windingPaths, type PathPoint } from './winding-path';

/** نصف عرض الماء بالمربعات، وميل المجرى / Half the water's width in tiles, and how much the course sways */
export const WATERWAY = { stream: { half: 0.115, sway: 0.2 }, canal: { half: 0.052, sway: 0.1 }, falaj: { half: 0.05, sway: 0 } } as const;
type Kind = keyof typeof WATERWAY;
const KINDS = Object.keys(WATERWAY) as Kind[];

/** حواف القنوات التي تمس حقلًا، فتُبنى أفلاجًا بحواف حجرية / Canal edges touching a field, built as stone-sided channels */
export function falajEdges(state: GameState, canals: readonly string[], byId: Map<string, BuildingDef>): Set<string> {
  const fields = new Set(state.buildings.filter((b) => byId.get(b.buildingId)?.model === 'field').map((b) => tileKey(b.x, b.z)));
  return new Set(canals.filter((e) => edgeTiles(e).some(([x, z]) => fields.has(tileKey(x, z)))));
}
/** المسافة حول الجسر بلا حجارة / The clear distance around a bridge */
const BRIDGE_CLEAR = 0.2;
const LIFT = 0.045;

export class Waterways {
  private meshes: Mesh[] = [];
  private signature = '';
  private version = 0;

  constructor(
    private readonly scene: Scene,
    private readonly world: World,
    private readonly defs: GameDefinitions,
    private readonly byId: Map<string, BuildingDef>,
    private readonly shadows: ShadowGenerator | null,
    private readonly layout: RoadLayout,
  ) {}

  /** يعيد الرسم عند تغيّر المجاري أو الطرق؛ wet حواف القنوات المتصلة بالماء (الجافة ترسمها الأرض مجرى فقط) / Redraws when waterways or roads change; wet holds canal edges joined to water (dry ones are only a bed painted by the ground) */
  sync(state: GameState, now: number, wet: Set<string>): void {
    const edges: Record<Kind, string[]> = { stream: [], canal: [], falaj: [] };
    for (const w of state.walls) {
      const model = this.byId.get(w.buildingId)?.model;
      if (isUnderConstruction(w, now)) continue;
      if (model === 'stream') edges.stream.push(w.edge);
      else if (model === 'canal' && wet.has(w.edge)) edges.canal.push(w.edge);
    }
    const built = falajEdges(state, edges.canal, this.byId);
    edges.falaj = [...built];
    edges.canal = edges.canal.filter((e) => !built.has(e));
    const roads = state.roads.map((r) => r.edge).sort();
    const signature = [...KINDS.map((k) => edges[k].sort().join(';')), roads.join(';'), JSON.stringify(this.layout.corners)].join('|');
    if (signature === this.signature) return;
    this.signature = signature;
    for (const m of this.meshes) m.dispose();
    this.meshes = [];
    if (KINDS.every((k) => !edges[k].length)) return;

    const { seed } = this.world.settings;
    const pins = sharedCorners(...KINDS.map((k) => edges[k]));
    const streams: (Stream & { kind: Kind })[] = KINDS.flatMap((kind) =>
      windingPaths(edges[kind], seed, WATERWAY[kind].sway, pins).map((path) => ({ kind, path, half: WATERWAY[kind].half, built: kind === 'falaj' })));
    streams.push(...this.feeders(state, now, [...edges.canal, ...edges.falaj]));
    this.meshes.push(streamMesh(this.scene, streams, seed, (x, z) => this.place(x, z)));

    const bridges = this.bridges(roads, edges);
    const banks = [...streams.flatMap((s, i) => this.banks(s, i, bridges)), ...bridges.flatMap((b) => this.bridge(b))];
    // اسم جديد لكل رسم لأن الهندسة تُشارك بالاسم / A new name per draw, since geometry is shared by name
    const mesh = shapeMesh(this.scene, `waterway-banks-${this.version++}`, banks);
    mesh.scaling.setAll(this.world.settings.tileSize / TILE_METRES);
    mesh.isPickable = false;
    this.shadows?.addShadowCaster(mesh);
    this.meshes.push(mesh);
  }

  private place(x: number, z: number): [number, number, number] {
    const { halfX, halfZ } = worldHalfExtents(this.world);
    const s = this.world.settings.tileSize;
    const [wx, wz] = [x * s - halfX, z * s - halfZ];
    return [wx, Math.max(0, sampleHeight(this.world, wx, wz)) + LIFT, wz];
  }

  /** نفس الموضع بالمتر لأشكال الضفاف / The same spot in metres, for bank shapes */
  private spot(p: PathPoint): [number, number, number] {
    const m = this.world.settings.tileSize / TILE_METRES;
    return this.place(p.x, p.z).map((v) => v / m) as [number, number, number];
  }

  /** وصلة قصيرة من كل بئر إلى القناة التي تبدأ عند ركن مربعه / A short link from each well to the canal starting at its tile's corner */
  private feeders(state: GameState, now: number, canals: string[]): (Stream & { kind: Kind })[] {
    const sources = sourceCorners({ ...state, buildings: [] }, this.defs, now);
    const touched = new Set(canals.flatMap((e) => edgeCorners(e).map(([x, z]) => tileKey(x, z))).filter((k) => sources.has(k)));
    return (state.springs ?? []).flatMap((k) => {
      const [x, z] = k.split(',').map(Number);
      return [[0, 0], [1, 0], [0, 1], [1, 1]].filter(([dx, dz]) => touched.has(tileKey(x + dx, z + dz))).slice(0, 1).map(([dx, dz]) => {
        const path = Array.from({ length: 7 }, (_, i) => {
          const t = 0.34 + (i / 6) * 0.66;
          const bend = Math.sin(((t - 0.34) / 0.66) * Math.PI) * 0.06;
          return { x: x + 0.5 + (dx - 0.5) * t + bend, z: z + 0.5 + (dz - 0.5) * t };
        });
        return { kind: 'canal' as const, path, half: WATERWAY.canal.half };
      });
    });
  }

  /** حجارة وقصب وأعشاب متفرقة على ضفتي مجرى / Stones, reeds and grass scattered along both banks */
  private banks(s: Stream & { kind: Kind }, index: number, bridges: Bridge[]): Shape[] {
    if (s.kind === 'falaj') return this.kerbs(s, bridges);
    const out: Shape[] = [];
    const big = s.kind === 'stream' ? 1 : 0.6;
    const per = s.kind === 'stream' ? 3 : 2;
    for (let i = 1; i < s.path.length; i++) {
      const [a, p] = [s.path[i - 1], s.path[i]];
      const length = Math.hypot(p.x - a.x, p.z - a.z) || 1;
      if (bridges.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < BRIDGE_CLEAR)) continue;
      for (const side of [-1, 1]) {
        for (let k = 0; k < per; k++) {
          const r = scatter(index * 71 + i * 13 + k * 5 + side);
          if (r > 0.72) continue;
          const off = side * s.half * (1.08 + scatter(i * 3 + k + side) * 0.75);
          const t = k / per;
          const at = { x: a.x + (p.x - a.x) * t - ((p.z - a.z) / length) * off, z: a.z + (p.z - a.z) * t + ((p.x - a.x) / length) * off };
          const [x, y, z] = this.spot(at);
          const shape = r < 0.3 ? boulder(x, z, (0.14 + scatter(i + k * 9) * 0.36) * big, i + k)
            : r < 0.44 ? tuft(x, z, 1.15 * big, 0.3, 7, REED) : tuft(x, z, 0.5 * big, 0.38, 7, r < 0.6 ? LEAF : REED);
          out.push({ ...shape, y: shape.y + y - 0.08 });
        }
      }
    }
    return out;
  }

  /** حافتا الفلج: حجارة منحوتة متلاصقة بتفاوت بسيط / A built channel's sides: dressed stones end to end, slightly uneven */
  private kerbs(s: Stream, bridges: Bridge[]): Shape[] {
    const out: Shape[] = [];
    for (let i = 1; i < s.path.length; i++) {
      const [a, b] = [s.path[i - 1], s.path[i]];
      const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const [ux, uz] = [(b.x - a.x) / length, (b.z - a.z) / length];
      const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
      if (bridges.some((q) => Math.hypot(q.x - mid.x, q.z - mid.z) < BRIDGE_CLEAR)) continue;
      for (const side of [-1, 1]) {
        const [x, y, z] = this.spot({ x: mid.x - uz * side * s.half * 1.25, z: mid.z + ux * side * s.half * 1.25 });
        const shade = 0.9 + scatter(i * 7 + side) * 0.2;
        out.push({ kind: 'block', x, y: y - 0.12, z, yaw: Math.atan2(-uz, ux), w: length * TILE_METRES * 0.97, h: 0.36 + scatter(i * 3 + side) * 0.07, d: 0.3, round: 0.06, color: [STONE[0] * shade, STONE[1] * shade, STONE[2] * shade], surface: 'stone' });
      }
    }
    return out;
  }

  /** زوايا يلتقي عندها طريق بماء، والجسر على اتجاه الطريق / Corners where a road meets water; the bridge follows the road */
  private bridges(roads: string[], edges: Record<Kind, string[]>): Bridge[] {
    const half = new Map<string, number>();
    for (const kind of [...KINDS].reverse()) for (const e of edges[kind]) for (const [x, z] of edgeCorners(e)) half.set(tileKey(x, z), WATERWAY[kind].half);
    const water = new Set(KINDS.flatMap((kind) => edges[kind]));
    const out = new Map<string, Bridge>();
    for (const road of roads) {
      for (const [x, z] of edgeCorners(road)) {
        const key = tileKey(x, z);
        const at = this.layout.shown(x, z);
        // طريق السور ابتعد عن هذه الزاوية: لا جسر إلا إن واصل الماء نحوه / The wall road has left this corner: a bridge only if the water carries on toward it
        const onward = [Math.sign(at.x - x), Math.sign(at.z - z)];
        const reached = !(onward[0] || onward[1]) || water.has(edgeBetween({ x, z }, onward[0] ? { x: x + onward[0], z } : { x, z: z + onward[1] }));
        if (half.has(key) && reached && !out.has(key)) out.set(key, { ...at, alongX: road[0] === 'h', half: half.get(key)! });
      }
    }
    return [...out.values()];
  }

  private bridge(b: Bridge): Shape[] {
    const [x, y, z] = this.spot(b);
    const length = (b.half * 2 + 0.12) * TILE_METRES;
    const planks = Math.max(5, Math.round(length / 0.34));
    const yaw = b.alongX ? 0 : Math.PI / 2;
    const at = (along: number, across: number) => (b.alongX ? { x: x + along, z: z + across } : { x: x + across, z: z + along });
    return [
      ...[-0.75, 0.75].map((o): Shape => ({ kind: 'block', ...at(0, o), y, yaw, w: length, h: 0.16, d: 0.16, color: WOOD_DARK, surface: 'wood' })),
      ...Array.from({ length: planks }, (_, i): Shape => ({
        kind: 'block', ...at(((i + 0.5) / planks - 0.5) * length, 0), y: y + 0.15 + Math.sin(((i + 0.5) / planks) * Math.PI) * 0.1, yaw, w: (length / planks) * 0.88, h: 0.09, d: 2 + scatter(i) * 0.2, color: WOOD, surface: 'wood',
      })),
    ];
  }
}

interface Bridge {
  x: number;
  z: number;
  alongX: boolean;
  half: number;
}
