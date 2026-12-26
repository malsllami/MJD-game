// مسؤولية الملف: الجيش — أنواع الجنود، وسكن الحراس والجنود، وأسرّة الثكنة، ومستويات فتح مبانيه
// File responsibility: the army — soldier types, the guards' and soldiers' houses, the barracks' beds, and the levels that open its buildings

/** الجيش، إضافة فقط وآمنة للتشغيل أكثر من مرة / The army, additive and safe to re-run */
function addArmy() {
  const ss = db_();
  const report = [];
  const step = function (tableId, work) {
    const table = tableById_(tableId);
    const sheet = ensureSheet_(ss, table);
    const columns = ensureColumns_(sheet, table);
    const note = work(sheet, table);
    formatTable_(sheet, table);
    report.push(table.name + ': أعمدة جديدة ' + columns + '، ' + note);
  };
  const added = function (sheet, rows, keys) { return 'صفوف جديدة ' + appendMissingRows_(sheet, rows, keys).length; };

  step('soldierTypes', function (sheet, table) { return added(sheet, SEED_ROWS[table.id], ['المعرف']); });
  step('buildings', function (sheet, table) {
    const rows = SEED_ROWS[table.id].filter(function (r) { return SEED_ARMY_IDS.indexOf(r['المعرف']) >= 0; });
    const note = added(sheet, rows, ['المعرف']);
    return note + '، خلايا مُلئت ' + fillEmptyCells_(sheet, SEED_ROWS[table.id], 'المعرف', ['أسرة الجنود']);
  });
  step('buildingCosts', function (sheet) { return added(sheet, amounts_('الكمية', SEED_ARMY_COSTS), ['معرف المبنى', 'معرف المورد']); });
  step('world', function (sheet, table) { return 'إعدادات جديدة ' + ensureSettingsRows_(sheet, table); });

  bumpVersions_(['soldierTypes', 'buildings', 'buildingCosts', 'world']);
  Logger.log('اكتملت إضافة الجيش:\n' + report.join('\n'));
}
