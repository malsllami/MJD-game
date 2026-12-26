// مسؤولية الملف: فهرس الأصول البصرية — يربط قيمة عمود "النموذج" في الشيت بشكل كل عصر: بيوت طين متباعدة، ثم قرية طين بطوابق علوية،
// ثم عمارة نجدية من البلدة فصاعدًا؛ ونباتات كل أرض
// File responsibility: visual asset catalogue — maps the sheet's "model" column to each era's look: small mud houses, then a mud village with
// upper storeys, then Najdi architecture from the town on; and each terrain's plants
//
// هذا تنسيق بصري تقني وليس بيانات أعمال: الشيت يحدد نمط كل مبنى، وهذا الملف يحدد شكل كل نمط.
// Technical visual mapping, not business data: the sheet sets each building's style; this file sets each style's look.

import { oasisCompound } from './oasis-compound';
import { NAJDI_LOOKS, natureShape, OASIS_LOOKS, VILLAGE_LOOKS } from './oasis-kit';
import type { Assembly } from './village-kit';

/** شكل مبنى مجمّع بالمتر / A building look assembled in metres */
export type Look = Assembly;

/**
 * مبانٍ قائمة نمطها في الشيت مشترك مع غيرها، فتأخذ شكلًا خاصًا بها (تنسيق بصري تقني فقط)
 * Existing buildings whose sheet style is shared with others get a look of their own (a technical visual mapping only)
 */
const STYLE_OVERRIDES: Record<string, string> = { market: 'market', development_center: 'development', barracks: 'barracks', school: 'school', hospital: 'hospital' };

/** نمط شكل المبنى / A building's look style */
export const styleOf = (def: { id: string; model: string }): string => STYLE_OVERRIDES[def.id] ?? def.model;

/** العصر البصري: مستوطنة، ثم قرية أكبر، ثم بلدة نجدية، ثم مدينة / Visual era: a settlement, a grown village, a Najdi town, then a city */
export type Era = 'primitive' | 'settled' | 'transitional' | 'modern';
export const eraOf = (stageOrder: number): Era => (stageOrder <= 1 ? 'primitive' : stageOrder === 2 ? 'transitional' : 'modern');

/** أشكال النمط في العصر، وإلا الشكل المدني / The style's looks in an era, else the civic look */
export function looksFor(style: string, era: Era): Look[] {
  const looks = era === 'primitive' ? OASIS_LOOKS : era === 'settled' ? VILLAGE_LOOKS : NAJDI_LOOKS;
  return looks[style] ?? looks.civic;
}

/** مبنى الحكم بمربع واحد: قصر طين في القرية، ثم نجدي / The one-tile government building: a mud palace in the village, then Najdi */
export const settlementLook = (stageOrder: number): Look => (stageOrder <= 1 ? OASIS_LOOKS : NAJDI_LOOKS).palace[0];

/**
 * شكل مجمع الحكم على tiles × tiles مربعات حسب مستوى الحكم وعصره؛ المجمع بمربع واحد (خادم أقدم) يأخذ شكل المرحلة
 * The government compound's look on tiles × tiles by its level and era; a one-tile compound (older server) takes the stage look
 */
export function compoundLook(level: number, stone: boolean, tiles: number, stageOrder: number): Look {
  return tiles > 1 ? oasisCompound(level, stone ? 'najdi' : 'oasis', tiles) : settlementLook(stageOrder);
}

/**
 * نوع نبات أو صخرة: النموذج المفصّل، ونموذج خفيف للمسافات البعيدة (غيابه يعني الظهور قرب الكاميرا فقط)،
 * والحجم كنسبة من المربع، والكثافة لكل مربع
 * A plant or rock kind: the detailed model, a light model for far distances (absent means it shows near the camera only),
 * its size as a tile fraction, and its density per tile
 */
export interface NatureKind {
  path: string;
  light?: string;
  size: number;
  perTile: number;
  /** الأشجار تتبع بقع الغابات / Trees follow the forest patches */
  tree: boolean;
}

const tree = (path: string, light: string, size: number, perTile: number): NatureKind => ({ path, light, size, perTile, tree: true });
const ground = (path: string, size: number, perTile: number, light?: string): NatureKind => ({ path, light, size, perTile, tree: false });

/** نبات واحة مرسوم بالكود بمقاسه الحقيقي بالمتر / An oasis plant drawn in code at its true size in metres */
const oasis = (name: string, perTile: number, isTree: boolean, light?: string): NatureKind => ({ path: natureShape(name), light: light && natureShape(light), size: 1, perTile, tree: isTree });

/** نماذج الطبيعة حسب نوع الأرض (أشجار Quaternius قريبًا، وKenney الخفيفة بعيدًا) / Nature by terrain (Quaternius trees near, light Kenney far) */
export const NATURE_BY_TERRAIN: Record<string, NatureKind[]> = {
  plain: [
    oasis('palm-tall', 0.5, true, 'palm-far'), oasis('palm-mid', 0.4, true, 'palm-far'), oasis('palm-pair', 0.3, true, 'palm-far'), oasis('shrub', 0.3, true),
    oasis('dry-bush', 1.1, false), oasis('grass', 0.8, false), oasis('rocks', 0.45, false),
  ],
  coast: [tree('nature/tree_palm.glb', 'nature/tree_palm.glb', 0.34, 0.5), ground('forest/Pebble_Round_1.glb', 0.06, 0.4), ground('forest/Plant_1.glb', 0.06, 0.4)],
  desert: [ground('forest/Rock_Medium_2.glb', 0.14, 0.3, 'nature/rock_smallB.glb'), ground('forest/Plant_1.glb', 0.06, 0.2)],
  plateau: [tree('forest/Pine_1.glb', 'nature/tree_pineDefaultA.glb', 0.34, 0.6), tree('forest/Pine_3.glb', 'nature/tree_pineRoundA.glb', 0.3, 0.4), ground('forest/Rock_Medium_1.glb', 0.18, 0.2, 'nature/rock_largeB.glb'), ground('forest/Bush_Common_Flowers.glb', 0.12, 0.4)],
  mountain: [tree('forest/Pine_5.glb', 'nature/tree_pineTallA.glb', 0.34, 0.6), ground('forest/Rock_Medium_3.glb', 0.26, 0.5, 'nature/rock_largeA.glb')],
  peak: [ground('forest/Rock_Medium_1.glb', 0.24, 0.3, 'nature/rock_largeB.glb')],
};

/** نتوءات صخرية تعلّم مكامن المعادن والحجر على السهل / Rock outcrops marking ore and stone deposits on the plain */
export const OUTCROP_NATURE: NatureKind[] = [oasis('outcrop', 1.1, false, 'outcrop'), oasis('rocks', 1.6, false)];

/**
 * إعادة تلوين مواد الطبيعة: أوراق Kenney وأعشابها فيروزية في الأصل، فتُستبدل بدرجات خضراء طبيعية
 * Nature recolouring: Kenney leaves and grass are teal by design, so they are swapped for natural greens
 */
export const MATERIAL_COLORS: Record<string, [number, number, number]> = {
  leafsGreen: [0.32, 0.6, 0.22],
  leafsDark: [0.2, 0.44, 0.2],
  leafsFall: [0.86, 0.52, 0.18],
  grass: [0.44, 0.68, 0.26],
  // خامة أوراق Quaternius الملونة داكنة (أعلى قيمها نحو 90، 123، 0) فتُضاعف لتصل إلى أخضر طبيعي متوسط
  // Quaternius's coloured leaf texture is dark (peaks near 90, 123, 0), so it is multiplied up to a natural mid green
  Leaves_NormalTree: [2.1, 1.95, 1.6],
  Leaves_Pine: [2.4, 2.1, 1.7],
};

/**
 * حد الشفافية للأوراق: أقل من قيمة النموذج حتى تبقى الأوراق كثيفة في المستويات الصغيرة من الخامة (من بعيد)
 * Leaf alpha cutoff: below the model's own so leaves stay dense at small texture levels (from afar)
 */
export const LEAF_ALPHA_CUTOFF = 0.08;

