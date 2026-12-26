// مسؤولية الملف: متانة السور — جدول مستوياتها وشروطها وتكلفتها
// File responsibility: the wall's strength — the table of its levels, conditions and costs

/** مستويات السور، إضافة فقط وآمنة للتشغيل أكثر من مرة / The wall levels, additive and safe to re-run */
function addWallStrength() {
  const table = tableById_('wallLevels');
  const sheet = ensureSheet_(db_(), table);
  const columns = ensureColumns_(sheet, table);
  const rows = appendMissingRows_(sheet, SEED_ROWS[table.id], ['المستوى']).length;
  formatTable_(sheet, table);
  bumpVersions_([table.id]);
  Logger.log('اكتملت إضافة متانة السور:\n' + table.name + ': أعمدة جديدة ' + columns + '، صفوف جديدة ' + rows);
}
