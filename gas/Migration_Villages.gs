// مسؤولية الملف: القرى والقوافل — جدول القرى البعيدة وإعدادات القوافل والاستكشاف والولاء
// File responsibility: villages and caravans — the far villages' table and the settings of caravans, scouting and loyalty

/** القرى والقوافل، إضافة فقط وآمنة للتشغيل أكثر من مرة؛ الصفوف القائمة لا تُمس / Villages and caravans, additive and safe to re-run; existing rows are untouched */
function addVillages() {
  const ss = db_();
  const table = tableById_('villages');
  const sheet = ensureSheet_(ss, table);
  const columns = ensureColumns_(sheet, table);
  const rows = appendMissingRows_(sheet, SEED_ROWS[table.id], ['المعرف']).length;
  formatTable_(sheet, table);
  const world = tableById_('world');
  const settings = ensureSettingsRows_(ensureSheet_(ss, world), world);
  bumpVersions_([table.id, 'world']);
  Logger.log('اكتملت إضافة القرى والقوافل:\n' + table.name + ': أعمدة جديدة ' + columns + '، صفوف جديدة ' + rows + '\n' + world.name + ': إعدادات جديدة ' + settings);
}
