// مسؤولية الملف: المسطحات المائية — ما ينتجه مربع البركة الموصولة بالمدينة من الماء
// File responsibility: water bodies — the water a pond tile gives once joined to the city

/**
 * المسطحات المائية، إضافة فقط وآمنة للتشغيل أكثر من مرة: إعداد واحد جديد، ولا يُعدَّل أي إعداد أو جدول قائم
 * Water bodies, additive and safe to re-run: one new setting; no existing setting or table is changed
 */
function addReservoirs() {
  const ss = db_();
  const world = tableById_('world');
  const added = ensureSettingsRows_(ensureSheet_(ss, world), world);
  bumpVersions_(['world']);
  Logger.log('اكتملت إضافة المسطحات المائية — إعدادات جديدة: ' + added);
}
