// مسؤولية الملف: مستويات الحكم 8 إلى 13 — شروطها وتكلفتها وحصة توسعها
// File responsibility: government levels 8 to 13 — their conditions, costs and expansion quota

/** مستويات الحكم الجديدة، إضافة فقط وآمنة للتشغيل أكثر من مرة؛ الصفوف القائمة لا تُمس / The new government levels, additive and safe to re-run; existing rows are untouched */
function addWorldLevels() {
  const table = tableById_('governmentLevels');
  const sheet = ensureSheet_(db_(), table);
  const rows = appendMissingRows_(sheet, SEED_ROWS[table.id], ['المستوى']).length;
  formatTable_(sheet, table);
  bumpVersions_([table.id]);
  Logger.log('اكتملت إضافة مستويات الحكم الجديدة:\n' + table.name + ': صفوف جديدة ' + rows);
}
