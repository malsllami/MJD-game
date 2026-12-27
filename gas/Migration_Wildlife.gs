// مسؤولية الملف: الصيد والاعتداءات — الحيوانات البرية، ومخيم الصيد ومهنة الصياد، واللصوص، وحماية الطرق، وعلاج المصابين
// File responsibility: hunting and raids — wild animals, the hunting camp and the hunter's trade, raiders, road protection and healing the wounded

/** الصيد والاعتداءات، إضافة فقط وآمنة للتشغيل أكثر من مرة؛ شغّل addVillages قبلها / Hunting and raids, additive and safe to re-run; run addVillages first */
function addWildlife() {
  const ss = db_();
  const report = [];
  const camp = function (key) { return function (r) { return r[key] === 'hunting_camp'; }; };
  const add = function (tableId, rows, keys) {
    const table = tableById_(tableId);
    const sheet = ensureSheet_(ss, table);
    ensureColumns_(sheet, table);
    report.push(table.name + ': صفوف جديدة ' + appendMissingRows_(sheet, rows, keys).length);
    return { sheet: sheet, table: table };
  };
  ['animals', 'threats'].forEach(function (id) {
    const added = add(id, SEED_ROWS[id], ['المعرف']);
    formatTable_(added.sheet, added.table);
  });
  add('professions', SEED_ROWS.professions.filter(function (r) { return r['المعرف'] === 'hunter'; }), ['المعرف']);
  add('buildings', SEED_ROWS.buildings.filter(camp('المعرف')), ['المعرف']);
  add('buildingCosts', SEED_ROWS.buildingCosts.filter(camp('معرف المبنى')), ['معرف المبنى', 'معرف المورد']);
  add('buildingProduction', SEED_ROWS.buildingProduction.filter(camp('معرف المبنى')), ['معرف المبنى', 'معرف المورد']);
  const world = tableById_('world');
  report.push(world.name + ': إعدادات جديدة ' + ensureSettingsRows_(ensureSheet_(ss, world), world));
  bumpVersions_(['animals', 'threats', 'professions', 'buildings', 'buildingCosts', 'buildingProduction', 'world']);
  Logger.log('اكتملت إضافة الصيد والاعتداءات:\n' + report.join('\n'));
}
