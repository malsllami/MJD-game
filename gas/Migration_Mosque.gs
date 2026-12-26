// مسؤولية الملف: المسجد — مبناه وتكلفته ومستوى فتحه، ومواعيد الأذان بتوقيت اللعبة
// File responsibility: the mosque — its building, cost and opening level, and the adhan's times in game hours

/** المسجد، إضافة فقط وآمنة للتشغيل أكثر من مرة؛ شغّل addArmy قبلها / The mosque, additive and safe to re-run; run addArmy first */
function addMosque() {
  const ss = db_();
  const report = [];
  const add = function (tableId, rows, keys) {
    const table = tableById_(tableId);
    const sheet = ensureSheet_(ss, table);
    report.push(table.name + ': صفوف جديدة ' + appendMissingRows_(sheet, rows, keys).length);
  };
  add('buildings', SEED_ROWS.buildings.filter(function (r) { return r['المعرف'] === 'mosque'; }), ['المعرف']);
  add('buildingCosts', amounts_('الكمية', SEED_MOSQUE_COSTS), ['معرف المبنى', 'معرف المورد']);
  const world = tableById_('world');
  report.push(world.name + ': إعدادات جديدة ' + ensureSettingsRows_(ensureSheet_(ss, world), world));
  bumpVersions_(['buildings', 'buildingCosts', 'world']);
  Logger.log('اكتملت إضافة المسجد:\n' + report.join('\n'));
}
