// مسؤولية الملف: برج المراقبة — مبناه وتكلفته، والمدى الذي يحميه خارج السور
// File responsibility: the watch tower — its building, cost, and the reach it protects outside the wall

/** برج المراقبة، إضافة فقط وآمنة للتشغيل أكثر من مرة؛ شغّل addArmy قبلها / The watch tower, additive and safe to re-run; run addArmy first */
function addWatchTower() {
  const ss = db_();
  const report = [];
  const add = function (tableId, rows, keys) {
    const table = tableById_(tableId);
    const sheet = ensureSheet_(ss, table);
    report.push(table.name + ': صفوف جديدة ' + appendMissingRows_(sheet, rows, keys).length);
  };
  add('buildings', SEED_ROWS.buildings.filter(function (r) { return r['المعرف'] === 'watch_tower'; }), ['المعرف']);
  add('buildingCosts', amounts_('الكمية', SEED_WATCH_TOWER_COSTS), ['معرف المبنى', 'معرف المورد']);
  const world = tableById_('world');
  report.push(world.name + ': إعدادات جديدة ' + ensureSettingsRows_(ensureSheet_(ss, world), world));
  bumpVersions_(['buildings', 'buildingCosts', 'world']);
  Logger.log('اكتملت إضافة برج المراقبة:\n' + report.join('\n'));
}
