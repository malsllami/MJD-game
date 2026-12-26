// مسؤولية الملف: رسم الحدود الخارجية لمجموعة مربعات فوق التضاريس (حدود الدولة، أو الأماكن المسموحة للبناء)
// File responsibility: draws the outer border of a set of tiles over the terrain (nation borders, or allowed build spots)

import { Color3, Mesh, MeshBuilder, Scene, StandardMaterial, Vector3, VertexData } from '@babylonjs/core';
import { tileKey } from '../core/economy';
import type { World } from '../core/types';
import { sampleHeight, worldHalfExtents } from '../core/world-gen';

const SEGMENTS = 4;

export class TileSetOutline {
  private mesh: Mesh | null = null;
  private paint: StandardMaterial | null = null;
  private signature = '';

  constructor(
    private readonly scene: Scene,
    private readonly world: World,
    private readonly color: Color3,
    private readonly lift: number,
    /** عرض الخط بوحدات العالم؛ صفر خط رفيع / The line's width in world units; zero is a thin line */
    private readonly width = 0,
  ) {}

  /** تحديث المجموعة؛ لا يعيد البناء إن لم تتغير / Update the set; rebuilds only when it changed */
  show(keys: string[]): void {
    const signature = keys.length + ':' + keys.join(';');
    if (signature === this.signature) return;
    this.signature = signature;
    this.mesh?.dispose();
    this.mesh = null;
    if (!keys.length) return;
    const lines = this.borderLines(new Set(keys));
    if (this.width) this.mesh = this.band(lines);
    else {
      const thin = MeshBuilder.CreateLineSystem('tile-set-outline', { lines }, this.scene);
      thin.color = this.color;
      this.mesh = thin;
    }
    this.mesh.isPickable = false;
  }

  clear(): void {
    this.show([]);
  }

  /** شريط مسطح على كل حافة، يمتد نصف عرضه عند الطرفين فتلتقي الزوايا / A flat band along every edge, half its width longer at both ends so corners meet */
  private band(lines: Vector3[][]): Mesh {
    const positions: number[] = [];
    const indices: number[] = [];
    const half = this.width / 2;
    for (const pts of lines) {
      const along = pts[pts.length - 1].subtract(pts[0]).normalize();
      const first = positions.length / 3;
      pts.forEach((p, i) => {
        const reach = i === 0 ? -half : i === pts.length - 1 ? half : 0;
        for (const side of [-half, half]) positions.push(p.x + along.x * reach - along.z * side, p.y, p.z + along.z * reach + along.x * side);
        if (i) indices.push(first + i * 2 - 2, first + i * 2 - 1, first + i * 2, first + i * 2, first + i * 2 - 1, first + i * 2 + 1);
      });
    }
    const data = new VertexData();
    data.positions = positions;
    data.indices = indices;
    const mesh = new Mesh('tile-set-band', this.scene);
    data.applyToMesh(mesh);
    if (!this.paint) {
      this.paint = new StandardMaterial('tile-set-band', this.scene);
      this.paint.disableLighting = true;
      this.paint.emissiveColor = this.color;
      this.paint.backFaceCulling = false;
    }
    mesh.material = this.paint;
    return mesh;
  }

  /** حافة كل مربع لا يجاوره مربع من نفس المجموعة / Every tile edge not shared with another tile of the set */
  private borderLines(set: Set<string>): Vector3[][] {
    const { tileSize } = this.world.settings;
    const { halfX, halfZ } = worldHalfExtents(this.world);
    const lines: Vector3[][] = [];
    const edge = (ax: number, az: number, bx: number, bz: number) => {
      const pts: Vector3[] = [];
      for (let s = 0; s <= SEGMENTS; s++) {
        const t = s / SEGMENTS;
        const wx = (ax + (bx - ax) * t) * tileSize - halfX;
        const wz = (az + (bz - az) * t) * tileSize - halfZ;
        pts.push(new Vector3(wx, Math.max(0, sampleHeight(this.world, wx, wz)) + this.lift, wz));
      }
      lines.push(pts);
    };
    for (const key of set) {
      const [x, z] = key.split(',').map(Number);
      if (!set.has(tileKey(x, z - 1))) edge(x, z, x + 1, z);
      if (!set.has(tileKey(x + 1, z))) edge(x + 1, z, x + 1, z + 1);
      if (!set.has(tileKey(x, z + 1))) edge(x + 1, z + 1, x, z + 1);
      if (!set.has(tileKey(x - 1, z))) edge(x, z + 1, x, z);
    }
    return lines;
  }
}
