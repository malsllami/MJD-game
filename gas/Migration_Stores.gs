// مسؤولية الملف: المخازن الفرعية المتخصصة — مخزن الخشب ومخزن الحجارة ومخزن المعادن ومخزن المياه
// File responsibility: specialised sub-stores — the wood, stone, metal and water stores

/**
 * المخازن الفرعية، إضافة فقط وآمنة للتشغيل أكثر من مرة: أربعة مبانٍ بتكاليفها وسعاتها، وإعداد مسافة المخزن؛ والمخازن القائمة والبنك لا تتغير
 * Sub-stores, additive and safe to re-run: four buildings with their costs and capacities, and the store distance setting; existing stores and the bank stay as they are
 */
function addSubStores() {
  const ss = db_();
  const report = [];
  const add = function (tableId, rows, keys) {
    const table = tableById_(tableId);
    report.push(table.name + ': صفوف جديدة ' + appendMissingRows_(ensureSheet_(ss, table), rows, keys).length);
  };
  const pair = ['معرف المبنى', 'معرف المورد'];
  add('buildings', SEED_ROWS.buildings.filter(function (r) { return SEED_SUBSTORE_IDS.indexOf(r['المعرف']) >= 0; }), ['المعرف']);
  add('buildingCosts', amounts_('الكمية', SEED_SUBSTORE_COSTS), pair);
  add('storage', SEED_ROWS.storage.filter(function (r) { return SEED_SUBSTORE_IDS.indexOf(r['معرف المبنى']) >= 0; }), pair);
  const world = tableById_('world');
  report.push(world.name + ': إعدادات جديدة ' + ensureSettingsRows_(ensureSheet_(ss, world), world));
  bumpVersions_(['buildings', 'buildingCosts', 'storage', 'world']);
  Logger.log('اكتملت إضافة المخازن الفرعية:\n' + report.join('\n'));
}
