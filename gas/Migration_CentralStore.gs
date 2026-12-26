// مسؤولية الملف: المخزن المركزي — مبناه وتكلفته وسعته، وإعدادا مستوى فتحه وحد التزويد
// File responsibility: the central store — its building, cost and capacity, and the settings for its opening level and refill mark

/** المخزن المركزي، إضافة فقط وآمنة للتشغيل أكثر من مرة / The central store, additive and safe to re-run */
function addCentralStore() {
  const ss = db_();
  const report = [];
  const add = function (tableId, rows, keys) {
    const table = tableById_(tableId);
    report.push(table.name + ': صفوف جديدة ' + appendMissingRows_(ensureSheet_(ss, table), rows, keys).length);
  };
  const pair = ['معرف المبنى', 'معرف المورد'];
  add('buildings', SEED_ROWS.buildings.filter(function (r) { return r['المعرف'] === SEED_CENTRAL_ID; }), ['المعرف']);
  add('buildingCosts', amounts_('الكمية', SEED_CENTRAL_COSTS), pair);
  add('storage', SEED_ROWS.storage.filter(function (r) { return r['معرف المبنى'] === SEED_CENTRAL_ID; }), pair);
  const world = tableById_('world');
  report.push(world.name + ': إعدادات جديدة ' + ensureSettingsRows_(ensureSheet_(ss, world), world));
  bumpVersions_(['buildings', 'buildingCosts', 'storage', 'world']);
  Logger.log('اكتملت إضافة المخزن المركزي:\n' + report.join('\n'));
}
