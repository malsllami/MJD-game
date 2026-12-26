// مسؤولية الملف: إعداد اقتراح نقل مركز المدينة بعد التوسع
// File responsibility: the setting that suggests moving the city's centre after growing

/** إعداد نقل المركز، إضافة فقط وآمنة للتشغيل أكثر من مرة / The centre setting, additive and safe to re-run */
function addCityCentre() {
  const world = tableById_('world');
  const added = ensureSettingsRows_(ensureSheet_(db_(), world), world);
  bumpVersions_(['world']);
  Logger.log('اكتملت إضافة نقل المركز:\n' + world.name + ': إعدادات جديدة ' + added);
}
