# تراخيص الأصول الفنية / Asset licences

كل الأصول المستخدمة في اللعبة مجانية بترخيص CC0 (ملكية عامة)، ويُسمح باستخدامها تجاريًا دون شرط نسبة.
All assets used in the game are free under CC0 (public domain) and may be used commercially without attribution.

| المجلد / Folder | المصدر / Source | الترخيص / Licence |
| --- | --- | --- |
| `models/village` | Quaternius — Medieval Village MegaKit (Standard), opengameart.org/content/medieval-village-megakit | CC0 |
| `models/forest` | Quaternius — Stylized Nature MegaKit (Standard), opengameart.org/content/stylized-nature-megakit | CC0 |
| `models/people/animations.glb` | Quaternius — Universal Animation Library 2 (Standard), opengameart.org/content/universal-animation-library-2 | CC0 |
| `models/people` (الشخصيات / characters) | Quaternius — Universal Base Characters + Modular Character Outfits - Fantasy (Standard), quaternius.itch.io | CC0 |
| `models/animals` | Quaternius — LowPoly Animated Farm Animal Pack, opengameart.org/content/lowpoly-animated-farm-animal-pack | CC0 |
| `textures/ground` | Poly Haven — dense_sand, leafy_grass, dirt, farm_furrows, cobblestone_floor_01 (polyhaven.com) | CC0 |
| `models/nature`, `models/suburban`, `models/commercial`, `models/industrial`, `models/cars` | Kenney — Nature, City Kits, Car Kit (kenney.nl) | CC0 |

مباني الواحة والطراز النجدي والنخيل والأسوار والماء مرسومة بكود اللعبة نفسه (`src/assets/oasis-*.ts`) وليست من مصدر خارجي.
The oasis and Najdi buildings, palms, walls and water are drawn by the game's own code (`src/assets/oasis-*.ts`), not from an outside source.

تُستورد الأصول بالأداة `tools/import-assets.mjs` التي تصغّر الخامات وتنسخ المستخدم منها فقط.
Assets are imported with `tools/import-assets.mjs`, which downsizes textures and copies only what is used.
