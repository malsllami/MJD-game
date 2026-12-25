// مسؤولية الملف: المقاييس المشتركة للمباني المجمّعة بالمتر — نوع القطعة والمبنى، وضلع المربع، ومواضع مجمع الحكم التي تعتمد عليها الطرق والأرض
// File responsibility: shared measures for buildings assembled in metres — the piece and assembly types, the tile side, and the government compound's
// places that roads and the ground depend on

import type { Shape } from './oasis-shapes';

/** قطعة في مبنى مجمّع: الموضع بالمتر من مركز المبنى / A piece of an assembled building: position in metres from the centre */
export interface KitPiece {
  path: string;
  x: number;
  z: number;
  y?: number;
  yaw?: number;
  /** إن وُجد: يُضبط النموذج على هذا البعد الأفقي بالمتر بدل مقاسه الأصلي / If set: fit to this horizontal extent in metres instead of native size */
  fit?: number;
  /** أشكال تُرسم بالكود وتُدمج في مجسم واحد بدل نموذج محمَّل / Shapes drawn in code and merged into one mesh instead of a loaded model */
  shapes?: Shape[];
}

/** مبنى مجمّع: قطعه، وأكبر بعد أفقي له بالمتر، وحجمه كنسبة من ضلع المربع / An assembly: its pieces, extent in metres, and size as a tile fraction */
export interface Assembly {
  pieces: KitPiece[];
  extent: number;
  size: number;
}

/** سطح ماء يُرسم بالكود: fit قطره بالمتر / A water surface drawn in code: fit is its diameter in metres */
export const WATER_SURFACE = 'procedural:water';

/**
 * ضلع المربع بالمتر لكل المباني: مقياس واحد يجعل المبنى الأكبر يبدو أكبر فعلًا
 * A tile side in metres for every building: one scale so a bigger building really looks bigger
 */
export const TILE_METRES = 9.5;

/** موضع مدخل المجمع على ضلعه الأمامي: عند الزاوية التي يبدأ منها الطريق الرئيسي / The compound entrance on its front side: at the corner where the main road starts */
export const COMPOUND_ENTRANCE_X = TILE_METRES / 2;

/** عرض الحديقة على كل جانب من المجمع / The garden's width on each side of the compound */
export const GARDEN_SIDE = 5.4;

/** ساحة المجمع المرصوفة بالمتر من مركزه / The compound's paved plaza in metres from its centre */
export function compoundPlaza(half: number): { x0: number; z0: number; x1: number; z1: number } {
  return { x0: -half + GARDEN_SIDE, z0: -half + 3.2, x1: half - GARDEN_SIDE, z1: half - 0.6 };
}
