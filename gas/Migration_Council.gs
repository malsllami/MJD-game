// مسؤولية الملف: ديوان الحكم — جدول المستشارين وإعدادات الاحتياطي والتوقع
// File responsibility: the council — the advisors' table and the reserve and forecast settings

/** ديوان الحكم، إضافة فقط وآمنة للتشغيل أكثر من مرة / The council, additive and safe to re-run */
function addCouncil() {
  const ss = db_();
  const table = tableById_('advisors');
  const sheet = ensureSheet_(ss, table);
  ensureColumns_(sheet, table);
  const added = appendMissingRows_(sheet, SEED_ROWS.advisors, ['المعرف']).length;
  formatTable_(sheet, table);
  const world = tableById_('world');
  const settings = ensureSettingsRows_(ensureSheet_(ss, world), world);
  bumpVersions_(['advisors', 'world']);
  Logger.log('اكتملت إضافة ديوان الحكم:\n' + table.name + ': صفوف جديدة ' + added + '\n' + world.name + ': إعدادات جديدة ' + settings);
}
