// مسؤولية الملف: إعداد البوابات الرئيسية — مستوى الحكم الذي يفتح بوابة لكل جهة
// File responsibility: the main gates setting — the government level that opens a gate on each side

/** إعداد البوابات الرئيسية، إضافة فقط وآمنة للتشغيل أكثر من مرة / The main gates setting, additive and safe to re-run */
function addMainGates() {
  const world = tableById_('world');
  const added = ensureSettingsRows_(ensureSheet_(db_(), world), world);
  bumpVersions_(['world']);
  Logger.log('اكتملت إضافة البوابات الرئيسية:\n' + world.name + ': إعدادات جديدة ' + added);
}
