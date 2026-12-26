// مسؤولية الملف: إعدادات تدريب سكان المساكن العامة على المهن، وأثر المدرسة عليه
// File responsibility: the settings for training public homes' residents in trades, and the school's effect on it

/** إعدادات التدريب، إضافة فقط وآمنة للتشغيل أكثر من مرة / The training settings, additive and safe to re-run */
function addTraining() {
  const world = tableById_('world');
  const added = ensureSettingsRows_(ensureSheet_(db_(), world), world);
  bumpVersions_(['world']);
  Logger.log('اكتملت إضافة تدريب السكان:\n' + world.name + ': إعدادات جديدة ' + added);
}
