// مسؤولية الملف: مجمع الحكم بعمارة الواحة — قاعة طين تكبر مع كل مستوى، ثم قصر نجدي ببرج أوسط وبوابة مقوسة ورايات، داخل سور منخفض
// File responsibility: the government compound in oasis architecture — a mud hall growing each level, then a Najdi palace with a central tower, an arched gate and banners, inside a low wall
//
// المدخل والساحة بنفس مواضع village-kit حتى تتطابق مع الطرق والبلاط. / The entrance and plaza keep village-kit's places so roads and paving line up.

import { house, PANES, SHAPES } from './oasis-kit';
import { awning, banner, basket, boulder, crate, CREAM, door, GOLD, jar, lantern, LEAF, lowWall, palm, PLASTER, RED, REED, room, rug, scatter, shelter, squareTower, tuft, WHEAT, WOOD, type Manner, type Shape } from './oasis-shapes';
import { COMPOUND_ENTRANCE_X, GARDEN_SIDE, TILE_METRES, type Assembly, type KitPiece } from './village-kit';

/** نصف فتحة المدخل بالمتر / Half the entrance opening in metres */
const ENTRANCE_HALF = 1.8;

/** مجمع الحكم على tiles × tiles مربعات / The government compound on tiles × tiles */
export function oasisCompound(level: number, manner: Manner, tiles: number): Assembly {
  const half = (tiles * TILE_METRES) / 2;
  const edge = half - 0.6;
  const najdi = manner === 'najdi';
  const gx = COMPOUND_ENTRANCE_X;
  const back = -edge + 5.4;
  const grow = Math.min(level, 5) - 1;

  // القاعة: أعرض من أي بيت، وتكتسب جناحين وأبراجًا مع المستوى / The hall: wider than any house, gaining wings and towers with the level
  const w = najdi ? 13 : 9.4 + grow * 0.6;
  const h = najdi ? 5.6 : 4.2 + grow * 0.2;
  const main = house(manner, { w, d: 7.6, h, z: back, up: { w: w * 0.6, d: 5, h: najdi ? 3.6 : 2.8, z: -0.8 } });
  const wings: Shape[] = [];
  if (najdi || level >= 2) wings.push(...room(manner, { x: -w / 2 - 1.5, z: back + 1.2, w: 3.8, h: h * 0.74, d: 6 }));
  if (najdi || level >= 3) wings.push(...room(manner, { x: w / 2 + 1.5, z: back + 1.2, w: 3.8, h: h * 0.74, d: 6 }));
  const towers: Shape[] = [];
  if (najdi) {
    towers.push(...squareTower(manner, 0, back - 1.6, 4.6, 13.5), ...squareTower(manner, -w / 2 - 1.4, back - 2.4, 3.2, 9.4), ...squareTower(manner, w / 2 + 1.4, back - 2.4, 3.2, 9.4));
  } else {
    if (level >= 4) towers.push(...squareTower(manner, w / 2 + 1.5, back - 2, 3, 7.6));
    if (level >= 5) towers.push(...squareTower(manner, -w / 2 - 1.5, back - 2, 3, 7.6));
  }

  // المدخل: عمودان وقوس في النجدي، وعارضة خشب في الواحة / The entrance: two pillars with an arch when Najdi, a timber beam in the oasis
  const entrance: Shape[] = [-1, 1].flatMap((s) => squareTower(manner, gx + s * (ENTRANCE_HALF + 0.7), edge - 0.2, 1.5, najdi ? 4.6 : 3));
  if (najdi) {
    entrance.push({ kind: 'block', x: gx, y: 3.1, z: edge, w: ENTRANCE_HALF * 2 + 0.3, h: 0.95, d: 0.8, color: PLASTER });
    for (let i = -2; i <= 2; i++) entrance.push({ kind: 'plate', outline: 'merlon', x: gx + i * 0.68, y: 4, z: edge, w: 0.6, h: 0.6, d: 0.3, color: PLASTER });
  } else {
    entrance.push({ kind: 'block', x: gx, y: 2.45, z: edge, w: ENTRANCE_HALF * 2 + 0.6, h: 0.3, d: 0.4, color: WOOD, surface: 'wood' });
  }
  entrance.push(...banner(gx - 3.6, edge - 1.2, najdi ? 6.4 : 5), ...banner(gx + 2.5, edge - 1.2, najdi ? 6.4 : 5));

  const wall = [
    ...lowWall(manner, 0, -edge, edge * 2, true), ...lowWall(manner, -edge, 0, edge * 2, false), ...lowWall(manner, edge, 0, edge * 2, false),
    ...lowWall(manner, (-edge + gx - ENTRANCE_HALF - 0.7) / 2, edge, gx - ENTRANCE_HALF - 0.7 + edge, true),
    ...lowWall(manner, (edge + gx + ENTRANCE_HALF + 0.7) / 2, edge, edge - gx - ENTRANCE_HALF - 0.7, true),
  ];

  // الحدائق على الجانبين: نخيل وشجيرات تزداد مع المستوى / Side gardens: palms and shrubs that grow in number with the level
  const sideX = half - GARDEN_SIDE / 2 - 0.4;
  const garden: Shape[] = [];
  for (const s of [-1, 1]) {
    garden.push(palm(s * sideX, 9.6, 6.2, 14), palm(s * (sideX + 0.6), 4.4, 5.2, 13));
    if (level >= 2) garden.push(palm(s * (sideX - 0.9), 6.9, 4.4, 12));
    if (level >= 4) garden.push(palm(s * (sideX + 0.5), 0.6, 5.8, 13));
    for (let i = 0; i < 9 + level; i++) garden.push(tuft(s * (sideX + (scatter(i + s) - 0.5) * 3.4), -1 + scatter(i * 3 + s) * 12, 0.5 + scatter(i * 7) * 0.5, 0.5, 9, i % 3 ? LEAF : REED));
    garden.push(boulder(s * (sideX + 1.2), 11.6, 0.5), boulder(s * (sideX - 1.4), 2.4, 0.38));
  }

  // الساحة: مجلس مظلل وجرار وصناديق / The plaza: a shaded sitting place, jars and crates
  const plaza: Shape[] = [
    ...(najdi ? awning(-5.4, 5.6, 4.4, 3, 2.9) : shelter(-5.4, 5.6, 4.2, 3, 2.7)), { kind: 'block', x: -5.4, y: 0, z: 5.2, w: 3.2, h: 0.42, d: 0.7, color: WOOD, surface: 'wood' },
    jar(-7.6, 4), jar(-8, 4.7, 0.8), crate(-7.4, 8.6), crate(-6.5, 9.2, 0.7), ...door(manner, w * 0.3, back + 3.75),
    // مجلس مفتوح: بساط حوله وسائد وجرة ماء / An open sitting circle: a rug with cushions and a water jar
    ...rug(-0.6, 3.4, 3.4, 2.4), ...[[-2.6, 3.4], [1.4, 3.4], [-1.4, 1.8], [0.2, 1.8]].map(([x, z], i): Shape => ({ kind: 'block', x, y: 0, z, w: 0.8, h: 0.34, d: 0.6, round: 0.15, color: i % 2 ? RED : CREAM })), jar(1.5, 2.2, 0.9),
  ];
  const lanterns: Shape[] = [lantern(-5.4, 1.9, 7), lantern(gx - ENTRANCE_HALF - 0.1, 2.1, edge + 0.42), lantern(gx + ENTRANCE_HALF + 0.1, 2.1, edge + 0.42)];
  // السوق حول الساحة يكبر مع المستوى / The market around the plaza grows with the level
  if (najdi || level >= 3) {
    plaza.push(...shelter(-1.2, 10.2, 3.2, 2, 2.5), { kind: 'block', x: -1.2, y: 0, z: 10, w: 2.6, h: 0.75, d: 0.8, color: WOOD, surface: 'wood' }, ...basket(-2, 10, GOLD, 0.8, 0.75), ...basket(-1.2, 10, RED, 0.8, 0.75), ...basket(-0.4, 10, LEAF, 0.8, 0.75), jar(-3.2, 10.8), jar(-3.4, 10, 0.75));
    lanterns.push(lantern(-1.2, 1.9, 11.2));
  }
  if (najdi || level >= 4) {
    plaza.push(...awning(7.3, 2.4, 2.8, 2.2, 2.6, GOLD), { kind: 'block', x: 7.3, y: 0, z: 2.2, w: 2.2, h: 0.75, d: 0.8, color: WOOD, surface: 'wood' }, ...basket(6.7, 2.2, WHEAT, 0.8, 0.75), ...basket(7.8, 2.2, CREAM, 0.8, 0.75), ...basket(6.4, 3.9, WHEAT), ...basket(7.2, 4.1, GOLD));
    lanterns.push(lantern(7.3, 1.9, 3.4));
  }

  const layer = (kind: string, shapes: Shape[], prefix = SHAPES): KitPiece[] => (shapes.length ? [{ path: `${prefix}${manner}-compound-${level}-${tiles}:${kind}`, x: 0, z: 0, shapes }] : []);
  return {
    pieces: [
      ...layer('base', [...main.base, ...wall]), ...layer('walls', [...main.walls, ...wings]), ...layer('upper', [...main.upper, ...towers]), ...layer('panes', [...main.panes, ...lanterns], PANES),
      ...layer('entrance', entrance), ...layer('garden', garden), ...layer('plaza', plaza),
    ],
    extent: tiles * TILE_METRES,
    size: tiles,
  };
}
