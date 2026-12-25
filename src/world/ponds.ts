// مسؤولية الملف: ماء العالم الدائم — البرك الطبيعية بصخور وقصب على شواطئها، وآبار القرية؛ يُرسم مرة واحدة
// File responsibility: the world's lasting water — natural ponds with boulders and reeds on their shores, and the village wells; drawn once

import type { Scene, ShadowGenerator } from '@babylonjs/core';
import { wellShapes } from '../assets/oasis-kit';
import { boulder, REED, scatter, tuft, type Shape } from '../assets/oasis-shapes';
import { TILE_METRES } from '../assets/village-kit';
import type { World } from '../core/types';
import { sampleHeight, tileCenter, worldHalfExtents } from '../core/world-gen';
import { shapeMesh } from './oasis-mesh';
import { pondField, pondMesh, SHORE_LEVEL } from './water-surface';

/** ارتفاع سطح البركة فوق الأرض بوحدات المشهد / The pond surface's height above the ground in scene units */
const LIFT = 0.04;
/** مواضع تُجرَّب على شاطئ كل مربع / Spots tried on each tile's shore */
const SHORE_TRIES = 90;

/** يرسم البرك والآبار / Draws the ponds and wells */
export function drawWater(scene: Scene, world: World, shadows: ShadowGenerator | null): void {
  const metre = world.settings.tileSize / TILE_METRES;
  const { halfX, halfZ } = worldHalfExtents(world);
  const { tileSize, seed } = world.settings;
  const ground = (x: number, z: number) => Math.max(0, sampleHeight(world, x, z));

  if (world.ponds.length) {
    const centres = world.ponds.map((k) => {
      const [x, z] = k.split(',').map(Number);
      return { x: x + 0.5, z: z + 0.5 };
    });
    pondMesh(scene, centres, seed, (x, z) => {
      const [wx, wz] = [x * tileSize - halfX, z * tileSize - halfZ];
      return [wx, ground(wx, wz) + LIFT, wz];
    });
    // صخور وقصب حيث يمر خط الشاطئ / Boulders and reeds where the shoreline runs
    const field = pondField(centres, seed);
    const shore: Shape[] = [];
    centres.forEach((c, t) => {
      for (let i = 0; i < SHORE_TRIES; i++) {
        const x = c.x + (scatter(t * 211 + i) - 0.5) * 2;
        const z = c.z + (scatter(t * 97 + i * 3 + 0.5) - 0.5) * 2;
        const depth = field(x, z) - SHORE_LEVEL;
        if (Math.abs(depth) > 0.07) continue;
        const [wx, wz] = [x * tileSize - halfX, z * tileSize - halfZ];
        const pick = scatter(i * 7 + t);
        const spot = [wx / metre, wz / metre] as const;
        const shape = pick < 0.5 ? boulder(...spot, 0.25 + scatter(i + t * 5) * 0.65, i) : tuft(...spot, 0.8 + pick, 0.4, 9, REED);
        shore.push({ ...shape, y: shape.y + ground(wx, wz) / metre });
      }
    });
    if (shore.length) {
      const mesh = shapeMesh(scene, 'pond-shore', shore);
      mesh.scaling.setAll(metre);
      mesh.isPickable = false;
      shadows?.addShadowCaster(mesh);
    }
  }

  for (const k of world.springs) {
    const [x, z] = k.split(',').map(Number);
    const c = tileCenter(world, x, z);
    const y = ground(c.x, c.z);
    const well = shapeMesh(scene, 'village-well', wellShapes('oasis'));
    const surface = wellWater(scene);
    for (const mesh of [well, surface]) {
      mesh.scaling.setAll(metre);
      mesh.position.set(c.x, y, c.z);
      mesh.isPickable = false;
    }
    shadows?.addShadowCaster(well);
  }
}

/** ماء داخل حافة البئر / The water inside the well's rim */
export const wellWater = (scene: Scene) => pondMesh(scene, [{ x: 0, z: 0 }], 0, (x, z) => [x * 1.9, 0.55, z * 1.9]);
