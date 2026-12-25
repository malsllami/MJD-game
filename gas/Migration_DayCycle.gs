// مسؤولية الملف: يوم المدينة — ساعات فتح البوابة والسوق وإغلاقهما في إعدادات العالم
// File responsibility: the city's day — the gate's and market's opening and closing hours in the world settings

/**
 * يوم المدينة، إضافة فقط وآمنة للتشغيل أكثر من مرة: أربعة إعدادات جديدة، ولا يُعدَّل أي إعداد أو جدول قائم
 * The city's day, additive and safe to re-run: four new settings; no existing setting or table is changed
 */
function addDayCycle() {
  const ss = db_();
  const world = tableById_('world');
  const added = ensureSettingsRows_(ensureSheet_(ss, world), world);
  bumpVersions_(['world']);
  Logger.log('اكتملت إضافة يوم المدينة — إعدادات جديدة: ' + added);
}
