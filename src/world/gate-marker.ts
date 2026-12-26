// مسؤولية الملف: علامة موضع البوابة قبل تأكيدها — مجسم شفاف يعلو السور، أخضر للمسموح وأحمر للممنوع
// File responsibility: the gate's place before confirming — a see-through block rising over the wall, green when allowed and red when refused

import { Color3, MeshBuilder, StandardMaterial, type Mesh, type Scene } from '@babylonjs/core';
import { edgeCorners } from '../core/economy';
import type { World } from '../core/types';
import { sampleHeight, worldHalfExtents } from '../core/world-gen';

/** ارتفاع العلامة وعرضها بالأمتار: أعلى من أعلى سور وأعرض منه / The marker's height and width in metres: above and wider than any wall */
const HEIGHT = 4.6;
const WIDTH = 1.7;
const COLORS = { ok: new Color3(0.35, 0.95, 0.5), bad: new Color3(1, 0.3, 0.25) };

export class GateMarker {
  private readonly box: Mesh;
  private readonly material: StandardMaterial;

  constructor(scene: Scene, private readonly world: World) {
    this.material = new StandardMaterial('gate-marker', scene);
    this.material.disableLighting = true;
    this.material.alpha = 0.5;
    this.box = MeshBuilder.CreateBox('gate-marker', { size: 1 }, scene);
    this.box.material = this.material;
    this.box.isPickable = false;
    this.box.setEnabled(false);
  }

  /** يغطي أضلاع البوابة، أو يختفي بلا أضلاع / Covers the gate's edges, or hides when there are none */
  show(edges: readonly string[], ok: boolean): void {
    this.box.setEnabled(edges.length > 0);
    if (!edges.length) return;
    const { tileSize } = this.world.settings;
    const { halfX, halfZ } = worldHalfExtents(this.world);
    const corners = edges.flatMap((e) => edgeCorners(e));
    const [xs, zs] = [corners.map(([x]) => x * tileSize - halfX), corners.map(([, z]) => z * tileSize - halfZ)];
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    const [x, z] = [(x0 + x1) / 2, (z0 + z1) / 2];
    this.box.scaling.set(x1 - x0 || WIDTH, HEIGHT, z1 - z0 || WIDTH);
    this.box.position.set(x, Math.max(0, sampleHeight(this.world, x, z)) + HEIGHT / 2, z);
    this.material.emissiveColor = ok ? COLORS.ok : COLORS.bad;
  }
}
