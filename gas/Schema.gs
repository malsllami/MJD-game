// مسؤولية الملف: وصف كل جداول قاعدة البيانات وأعمدتها، وربط كل عمود عربي بحقل في بيانات اللعبة
// File responsibility: describes every database table and column, mapping each Arabic column to a game field
//
// أنواع الأعمدة / Column types:
//   string نص، number رقم (يقبل الأرقام العربية والإنجليزية)، boolean مربع اختيار، list قائمة مفصولة بفاصلة
//
// لإضافة جدول أو عمود جديد مستقبلًا: أضفه هنا، ثم أنشئ دالة إضافة مستقلة في ملف Migration_*.gs
// تضيف هذه الإضافة وحدها (مثل addEconomyTables). كل الإضافات تضيف فقط ولا تحذف ولا تعدّل شيئًا.
// To add a table or column later: add it here, then create a dedicated Migration_*.gs function that adds
// only that change (e.g. addEconomyTables). Every addition is additive and never deletes or edits data.

/**
 * عمود مشترك لإيقاف صف بدل حذفه؛ غير المؤشَّر يعني أن الصف يعمل
 * Shared column to disable a row instead of deleting it; unchecked means the row is in use
 */
const DISABLED_COLUMN = { name: 'موقوف', field: 'disabled', type: 'boolean' };

/** جدول إعدادات العالم: صف لكل إعداد (المفتاح والقيمة والوصف) / World settings: one row per setting */
const WORLD_SETTINGS = [
  { key: 'بذرة العالم', field: 'seed', type: 'number', description: 'رقم يحدد شكل العالم المولَّد؛ نفس الرقم يعطي نفس العالم' },
  { key: 'عدد المربعات أفقيا', field: 'tilesX', type: 'number', description: 'عرض الخريطة بالمربعات' },
  { key: 'عدد المربعات عموديا', field: 'tilesZ', type: 'number', description: 'عمق الخريطة بالمربعات' },
  { key: 'حجم المربع', field: 'tileSize', type: 'number', description: 'طول ضلع المربع بوحدات العالم' },
  { key: 'دقة التضاريس', field: 'vertsPerTile', type: 'number', description: 'عدد نقاط الارتفاع في ضلع المربع؛ الأعلى أنعم وأثقل' },
  { key: 'مستوى البحر', field: 'seaLevel', type: 'number', description: 'من 0 إلى 1؛ ما تحته ماء' },
  { key: 'أقصى ارتفاع', field: 'heightScale', type: 'number', description: 'ارتفاع أعلى قمة بوحدات العالم' },
  { key: 'أقصى عمق', field: 'depthScale', type: 'number', description: 'عمق أعمق نقطة في البحر' },
  { key: 'كثافة التضاريس', field: 'noiseScale', type: 'number', description: 'الأعلى يعطي تضاريس أكثر تفاصيل وأصغر مساحة' },
  { key: 'كثافة الرطوبة', field: 'moistureScale', type: 'number', description: 'تحدد حجم مناطق الصحراء والسهول' },
  { key: 'انحدار الأطراف', field: 'islandFalloff', type: 'number', description: 'كلما زاد أحاط البحر باليابسة أكثر' },
  { key: 'اسم الدولة', field: 'nationName', type: 'string', description: 'يظهر في شريط الموارد' },
  { key: 'اسم العاصمة', field: 'capitalName', type: 'string', description: 'اسم المدينة الأولى' },
  { key: 'تضاريس العاصمة', field: 'capitalTerrain', type: 'list', description: 'معرفات التضاريس المسموح بناء العاصمة عليها، مفصولة بفاصلة' },
  { key: 'جودة الرسوم', field: 'defaultQuality', type: 'string', description: 'auto أو low أو medium أو high' },
  // إضافة تطور القرية (addVillageProgression) / Village progression addition
  { key: 'عدد المواقع المقترحة', field: 'startSiteCount', type: 'number', description: 'عدد مواقع الانطلاق التي يختار منها اللاعب في بداية اللعبة' },
  { key: 'نمو السكان في الدقيقة', field: 'populationGrowthPerMinute', type: 'number', description: 'عدد السكان الذين ينضمون أو يغادرون كل دقيقة حتى تمتلئ المساكن العاملة' },
  { key: 'عدد البناء المتزامن', field: 'maxConcurrentBuilds', type: 'number', description: 'أقصى عدد مبانٍ تحت الإنشاء في نفس الوقت؛ الطرق لا تُحسب منها' },
  { key: 'نسبة تكلفة النقل', field: 'moveCostPercent', type: 'number', description: 'تكلفة نقل مبنى كنسبة مئوية من تكلفة بنائه' },
  { key: 'نسبة استرداد الهدم', field: 'demolishRefundPercent', type: 'number', description: 'ما يُسترد عند الهدم كنسبة مئوية من تكلفة البناء' },
  { key: 'مدة اليوم بالدقائق', field: 'dayLengthMinutes', type: 'number', description: 'مدة يوم كامل في اللعبة بالدقائق الحقيقية؛ صفر يعني اتباع ساعة الجهاز' },
  { key: 'أقصى ساعات الغياب', field: 'offlineCapHours', type: 'number', description: 'أقصى عدد ساعات يُحسب فيها الإنتاج أثناء غياب اللاعب' },
  { key: 'مورد الضم', field: 'annexResource', type: 'string', description: 'معرف المورد الذي يُدفع لضم مربع للدولة' },
  { key: 'تكلفة ضم المربع', field: 'annexCost', type: 'number', description: 'كمية مورد الضم لكل قطعة أرض جديدة' },
  // إضافة مباني الموارد (addResourceBuildings) / Resource buildings addition
  { key: 'حجم قطعة الضم', field: 'annexBlockSize', type: 'number', description: 'طول ضلع قطعة الأرض التي تُضم دفعة واحدة بعدد المربعات' },
  // إضافة العالم والمكامن (addWorldAndDeposits) / World and deposits addition
  { key: 'نصف قطر المنطقة المسطحة', field: 'flatZoneRadius', type: 'number', description: 'نصف ضلع المنطقة المسطحة حول كل موقع عاصمة مقترح بعدد المربعات' },
  { key: 'عدد السلاسل الجبلية', field: 'massifCount', type: 'number', description: 'عدد السلاسل الجبلية في العالم؛ كل سلسلة فيها معدن واحد' },
  { key: 'نصف قطر السلسلة الجبلية', field: 'massifRadius', type: 'number', description: 'حجم السلسلة الجبلية بعدد المربعات' },
  { key: 'عدد البحيرات', field: 'lakeCount', type: 'number', description: 'عدد البحيرات الداخلية في العالم' },
  { key: 'نصف قطر البحيرة', field: 'lakeRadius', type: 'number', description: 'حجم البحيرة بعدد المربعات' },
  { key: 'نطاق الاكتشاف', field: 'discoveryRadius', type: 'number', description: 'المكامن التي تقع على هذا البعد من حدود الدولة تظهر تلقائيًا' },
  { key: 'نطاق مسح الموارد', field: 'surveyRadius', type: 'number', description: 'نصف قطر المنطقة التي يكشفها أمر مسح الموارد' },
  { key: 'مورد المسح', field: 'surveyResource', type: 'string', description: 'معرف المورد الذي يُدفع لمسح الموارد' },
  { key: 'تكلفة مسح الموارد', field: 'surveyCost', type: 'number', description: 'كمية مورد المسح لكل عملية' },
  { key: 'اسم مبنى الحكم', field: 'governmentName', type: 'string', description: 'اسم أول مبنى في القرية' },
  // إضافة العالم المستوي (addFlatWorld) / Flat world addition
  { key: 'نوع العالم', field: 'worldMode', type: 'string', description: 'flat أرض مستوية متصلة بحدود من الغابات، أو continent قارة بجبال وبحيرات وسواحل' },
  // إضافة الاقتصاد الحي (addLivingEconomy) / Living economy addition
  { key: 'مبنى السوق', field: 'marketBuilding', type: 'string', description: 'معرف المبنى الذي تتم فيه التجارة بيعًا وشراءً' },
  { key: 'مبنى التطوير', field: 'developmentBuilding', type: 'string', description: 'معرف المبنى الذي يعرض مهام الانتقال إلى المرحلة التالية' },
  // إضافة توجيه البناء (addPlacementGuidance) / Placement guidance addition
  { key: 'نصف قطر المنطقة الإدارية', field: 'adminZoneRadius', type: 'number', description: 'المباني الإدارية يُقترح وضعها على هذا البعد من مبنى الحكم أو أقرب، بعدد المربعات' },
  { key: 'نصف قطر المنطقة السكنية', field: 'residentialZoneRadius', type: 'number', description: 'المساكن يُقترح وضعها على هذا البعد من مبنى الحكم أو أقرب، والمزارع خارجه' },
  { key: 'بعد الورش عن الطريق', field: 'industrialRoadDistance', type: 'number', description: 'الورش والمخازن يُقترح وضعها على طريق أو على هذا البعد منه بعدد المربعات' },
  // إضافة مستويات القرية (addVillageLevels) / Village levels addition
  { key: 'نصف قطر مجمع الحكم', field: 'governmentRadius', type: 'number', description: 'المربعات المحجوزة لمبنى الحكم وساحته وحديقته حوله؛ 1 يعني 3 × 3 مربعات، وصفر مربع واحد' },
  { key: 'بعد موارد البداية', field: 'starterDepositDistance', type: 'number', description: 'بعد الغابة والمحجر والحديد عن مبنى الحكم داخل القرية بعدد المربعات؛ صفر يضعها خارج حدود القرية' },
  // إضافة الغابة المحيطة (applyForestFrontier) / Surrounding forest addition
  { key: 'مدة قطع الغابة بالثواني', field: 'clearingSeconds', type: 'number', description: 'مدة قطع قطعة غابة وضمها للدولة؛ صفر يعيد الضم الفوري بالذهب بدل القطع' },
  { key: 'خشب قطع الغابة', field: 'clearingWood', type: 'number', description: 'الخشب الذي يضاف للمخزون عند اكتمال قطع كل قطعة' },
  { key: 'عمق الغابة المحيطة', field: 'frontierDepth', type: 'number', description: 'عرض الغابة الكثيفة حول القرية الأولى بعدد المربعات' },
  { key: 'المسافة بين القرية والغابة', field: 'frontierGap', type: 'number', description: 'مربعات فارغة بين حدود القرية الأولى والغابة حتى تتضح معالمها' },
  // إضافة ترتيب القوائم (applyMenuLayout) / Menu layout addition
  { key: 'مبنى الهندسة', field: 'engineeringBuilding', type: 'string', description: 'معرف المبنى الذي يتيح إعادة ترتيب القرية بتكلفة نقل مخفضة' },
  { key: 'نسبة تكلفة النقل مع مبنى الهندسة', field: 'engineeringMoveCostPercent', type: 'number', description: 'تكلفة نقل المباني كنسبة من تكلفة بنائها حين يعمل مبنى الهندسة' },
  // إضافة حصص التوسع المستقلة والماء (applyExpansionPools) / Separate expansion pools and water addition
  { key: 'إنتاج الزراعة على أرض غير خصبة', field: 'plainFarmPercent', type: 'number', description: 'إنتاج المزرعة والحظيرة على أرض غير خصبة كنسبة مئوية من إنتاجهما' },
  { key: 'عدد البرك حول القرية', field: 'frontierPonds', type: 'number', description: 'برك ماء طبيعية في الغابة المحيطة بالقرية الأولى' },
  { key: 'بعد الخصوبة عن الماء', field: 'fertileWaterDistance', type: 'number', description: 'أبعد مسافة بالمربعات بين قطعة الغابة والماء حتى تُعد قريبة منه' },
  { key: 'احتمال الخصوبة بعيدا عن الماء', field: 'fertileAwayPercent', type: 'number', description: 'احتمال الأرض الخصبة في قطعة بعيدة عن الماء كنسبة مئوية من احتمالها قرب الماء' },
  // إضافة الري (addIrrigation) / Irrigation addition
  { key: 'سرعة الإنتاج مع الري', field: 'irrigationSpeedPercent', type: 'number', description: 'سرعة إنتاج المزرعة المتصلة بقناة ري من البئر كنسبة مئوية من سرعتها بلا ري' },
  // إضافة المسطحات المائية (addReservoirs) / Water bodies addition
  { key: 'ماء مربع المسطح', field: 'pondWaterPerTile', type: 'number', description: 'ما ينتجه في الدقيقة كل مربع من بركة طبيعية داخل الدولة تصلها قناة بالمدينة' },
  // إضافة المخازن الفرعية (addSubStores) / Sub-stores addition
  { key: 'مسافة المخزن عن مهنته', field: 'storeReach', type: 'number', description: 'المخزن المتخصص يُبنى على هذا البعد بالمربعات من منتجي موارده أو مساكنهم داخل السور؛ صفر يلغي الاقتراح' },
  // إضافة البوابات الرئيسية (addMainGates) / Main gates addition
  { key: 'مستوى فتح بقية البوابات', field: 'moreGatesLevel', type: 'number', description: 'مستوى الحكم الذي تُفتح عنده بوابة رئيسية لكل جهة من الجهات الأربع؛ البوابة الأولى متاحة من البداية' },
  // إضافة نقل المركز (addCityCentre) / City centre addition
  { key: 'مسافة اقتراح نقل المركز', field: 'recentreDistance', type: 'number', description: 'أقل فرق بالمربعات بين مبنى الحكم ووسط المدينة المسوّرة يظهر معه اقتراح نقل المركز' },
  // إضافة المخزن المركزي (addCentralStore) / Central store addition
  { key: 'مستوى فتح المخزن المركزي', field: 'centralStoreLevel', type: 'number', description: 'مستوى الحكم الذي يُفتح عنده بناء المخزن المركزي' },
  { key: 'حد تزويد المخازن الفرعية', field: 'centralRefillPercent', type: 'number', description: 'حين يهبط المورد في المخازن الفرعية عن هذه النسبة المئوية من سعتها يزودها المخزن المركزي' },
  // إضافة تدريب السكان (addTraining) / Training addition
  { key: 'مهنة السكان العامة', field: 'publicTrade', type: 'string', description: 'معرف مهنة سكان المساكن العامة الذين يُدرَّبون على بقية المهن؛ فارغ يلغي التدريب' },
  { key: 'مدة تدريب الساكن', field: 'trainingSeconds', type: 'number', description: 'ثواني تدريب ساكن واحد على مهنة' },
  { key: 'تكلفة تدريب الساكن', field: 'trainingGold', type: 'number', description: 'الذهب الذي يُدفع مرة واحدة لتدريب ساكن واحد' },
  { key: 'مبنى المدرسة', field: 'schoolBuilding', type: 'string', description: 'معرف المبنى الذي يسرّع التدريب حين يعمل' },
  { key: 'مدة التدريب مع المدرسة', field: 'schoolTrainingPercent', type: 'number', description: 'مدة التدريب حين تعمل المدرسة كنسبة مئوية من المدة المعتادة' },
  // إضافة الجيش (addArmy) / Army addition
  { key: 'مستويات فتح المباني', field: 'buildingUnlocks', type: 'list', description: 'مستوى الحكم الذي يفتح المبنى بدل شرط المرحلة، بصيغة معرف المبنى:المستوى مفصولة بفاصلة' },
  { key: 'مبنى الثكنة', field: 'barracksBuilding', type: 'string', description: 'معرف المبنى الذي يُجنَّد فيه المشاة والرماة والخيالة' },
  { key: 'مبنى مركز القيادة', field: 'commandBuilding', type: 'string', description: 'معرف المبنى الذي يعرض توزيع الجيش ونقاط الضعف في السور' },
  { key: 'مدى برج المراقبة', field: 'watchTowerReach', type: 'number', description: 'بعد ما يحميه برج المراقبة حوله خارج السور بالمربعات' },
  { key: 'مبنى سكن الحراس', field: 'guardsHouse', type: 'string', description: 'معرف المسكن الذي أسرّته للحراس وحدهم ويكفي لتجنيدهم' },
  { key: 'مبنى المسجد', field: 'mosqueBuilding', type: 'string', description: 'معرف المبنى الذي يُرفع منه الأذان ويجتمع عنده المصلون' },
  { key: 'مواعيد الأذان', field: 'prayerTimes', type: 'list', description: 'أوقات الصلوات بتوقيت اللعبة بنظام 24 ساعة مفصولة بفواصل، مثل 5:37' },
  { key: 'دقائق الجوع لنزول الرتبة', field: 'demotionMinutes', type: 'number', description: 'كم دقيقة بلا غذاء تُنزل رتبة جندي واحد حتى يصير الجميع حراسًا' },
  // إضافة القرى والقوافل (addVillages) / Villages and caravans addition
  { key: 'سرعة القافلة', field: 'caravanSpeed', type: 'number', description: 'كم كيلومترًا تقطع القافلة في الدقيقة على طريق ممهد' },
  { key: 'سعة القافلة', field: 'caravanCapacity', type: 'number', description: 'أقصى كمية تحملها قافلة واحدة' },
  { key: 'عدد القوافل المتزامنة', field: 'maxCaravans', type: 'number', description: 'أقصى عدد رحلات يرسلها اللاعب في وقت واحد؛ قوافل نصيب المملكة لا تُحسب' },
  { key: 'تكلفة رحلة القافلة', field: 'caravanCost', type: 'list', description: 'ما يُدفع لطاقم كل قافلة، مثل food:20' },
  { key: 'تكلفة فرقة الاستكشاف', field: 'scoutCost', type: 'list', description: 'ما يُدفع لكل رحلة استكشاف' },
  { key: 'سرعة فرقة الاستكشاف', field: 'scoutSpeedPercent', type: 'number', description: 'سرعة المستكشفين كنسبة من سرعة القافلة' },
  { key: 'مدة الطريق حسب الفاصل', field: 'barrierPercents', type: 'list', description: 'مدة الطريق كنسبة مئوية حين يفصله جبل mountain أو نهر river أو صحراء desert أو غابة forest' },
  { key: 'ساعات حداثة المعلومات', field: 'intelFreshHours', type: 'number', description: 'بعد هذه الساعات تبدأ الثقة في معلومات القرية بالنزول' },
  { key: 'سعر الشراء من القرى', field: 'villageBuyPercent', type: 'number', description: 'سعر ما تشتريه من القرية كنسبة من سعر الشراء في السوق' },
  { key: 'سعر البيع للقرى', field: 'villageSellPercent', type: 'number', description: 'ثمن ما تبيعه للقرية من احتياجها كنسبة من سعر البيع في السوق' },
  { key: 'ولاء تلبية الاحتياج', field: 'loyaltyPerNeed', type: 'number', description: 'نقاط الولاء عند بيع القرية كل ما تحتاجه؛ والجزء بنسبته' },
  { key: 'ولاء الهدية', field: 'loyaltyPerGift', type: 'number', description: 'نقاط الولاء عند إهداء القرية كل ما تحتاجه؛ والجزء بنسبته' },
  { key: 'ولاء الشراء', field: 'loyaltyPerTrade', type: 'number', description: 'نقاط الولاء عند شراء حمولة قافلة كاملة؛ والجزء بنسبته' },
  { key: 'الولاء المطلوب للانضمام', field: 'loyaltyToJoin', type: 'number', description: 'من 100؛ عنده تعرض القرية الانضمام' },
  { key: 'تراجع الولاء في الساعة', field: 'loyaltyDecayPerHour', type: 'number', description: 'ما تفقده قرية منضمة كل ساعة ما دام احتياجها مهملًا؛ لا تنسحب أبدًا' },
  { key: 'دقائق تجدد الاحتياج', field: 'needMinutes', type: 'number', description: 'بعد كم دقيقة من الاكتفاء تحتاج القرية من جديد؛ وبعدها أيضًا يُعد الاحتياج مهملًا' },
  { key: 'نصيب المملكة من القرى', field: 'tributePercent', type: 'number', description: 'نسبة ما ترسله القرية المنضمة من إنتاجها عند ولاء كامل' },
  { key: 'دقائق قافلة النصيب', field: 'tributeMinutes', type: 'number', description: 'كل كم دقيقة تنطلق قافلة نصيب المملكة' },
  { key: 'اسم مبنى حكم القرية', field: 'villageHallName', type: 'string', description: 'اسم مبنى الحكم داخل القرى البعيدة' },
  { key: 'أقصى مستوى للقرى', field: 'villageMaxLevel', type: 'number', description: 'أعلى مستوى حكم تبلغه قرية منضمة' },
  // إضافة الصيد والاعتداءات (addWildlife) / Hunting and raids addition
  { key: 'مبنى الصيد', field: 'huntingCamp', type: 'string', description: 'معرف مخيم الصيد؛ إنتاجه بقدر وفرة الحيوانات ومنه تخرج الرحلات' },
  { key: 'مستوى الحكم للصيد', field: 'huntingLevel', type: 'number', description: 'مستوى الحكم الذي يُفتح عنده مخيم الصيد' },
  { key: 'أقل القطيع', field: 'herdFloorPercent', type: 'number', description: 'نسبة من القطيع تبقى دائمًا فلا ينقرض' },
  { key: 'مهلة العصابة بالثواني', field: 'raidWarningSeconds', type: 'number', description: 'ما بين ظهور العصابة ووصولها، وفيه يختار اللاعب خطته' },
  { key: 'أقصى خسارة للاعتداء', field: 'raidMaxLossPercent', type: 'number', description: 'أكثر ما يأخذه اعتداء واحد كنسبة من مخزون كل مورد' },
  { key: 'نسبة الفدية', field: 'ransomPercent', type: 'number', description: 'ما يُدفع من الذهب للعصابة لترحل كنسبة من مخزونه' },
  { key: 'أقصى اعتداءات الغياب', field: 'awayRaidsMax', type: 'number', description: 'أكثر ما يقع من الاعتداءات الصغيرة واللعبة مغلقة' },
  { key: 'أقصى مرافقين للقافلة', field: 'maxEscort', type: 'number', description: 'أكثر ما يرافق قافلة واحدة من الجنود' },
  { key: 'تكلفة نقطة حراسة الطريق', field: 'roadPostCost', type: 'list', description: 'ما تكلفه نقطة حراسة على طريق قرية، مثل stone:300, wood:200' },
  { key: 'جنود نقطة الطريق', field: 'roadPostSoldiers', type: 'number', description: 'عدد الجنود الذين يقيمون في نقطة حراسة الطريق' },
  { key: 'مبنى المستشفى', field: 'hospitalBuilding', type: 'string', description: 'معرف المبنى الذي يعالج الجنود المصابين' },
  { key: 'أسرة المستشفى لكل مستوى', field: 'hospitalBeds', type: 'number', description: 'كم مصابًا يعالج المستشفى معًا في كل مستوى' },
  { key: 'دقائق العلاج', field: 'healMinutes', type: 'number', description: 'مدة علاج المصاب على سرير؛ وبلا سرير ثلاثة أمثالها' },
  // إضافة ديوان الحكم (addCouncil) / The council addition
  { key: 'احتياطي الديوان', field: 'councilReservePercent', type: 'number', description: 'نسبة من سعة كل مورد لا تمسها قرارات الديوان، حتى يغيّرها اللاعب من بيت المال' },
  { key: 'دقائق توقع بيت المال', field: 'councilForecastMinutes', type: 'number', description: 'المدة التي يُحسب لها الإنتاج المتوقع في بيت المال' },
  // إضافة يوم المدينة (addDayCycle): تحرك المشهد فقط ولا تغيّر الإنتاج / City day addition: moves the scene only, never production
  { key: 'ساعة فتح البوابة', field: 'gateOpenHour', type: 'number', description: 'ساعة فتح بوابة السور في يوم اللعبة من 0 إلى 24؛ 5.5 تعني الخامسة والنصف' },
  { key: 'ساعة إغلاق البوابة', field: 'gateCloseHour', type: 'number', description: 'ساعة بدء إغلاق بوابة السور؛ تنتظر العائدين نصف ساعة على الأكثر' },
  { key: 'ساعة فتح السوق', field: 'marketOpenHour', type: 'number', description: 'ساعة فتح السوق المركزي وسوق البوابة' },
  { key: 'ساعة إغلاق السوق', field: 'marketCloseHour', type: 'number', description: 'ساعة إغلاق السوق المركزي وسوق البوابة، قبل إغلاق البوابة' },
];

/**
 * الجداول. المعرف (id) للاستخدام البرمجي فقط، والاسم (name) هو اسم الورقة العربي
 * Tables. "id" is the code identifier only; "name" is the Arabic sheet name
 */
const TABLES = [
  {
    id: 'world', name: 'إعدادات العالم', kind: 'settings',
    columns: [
      { name: 'المفتاح', field: 'key', type: 'string' },
      { name: 'القيمة', field: 'value', type: 'string' },
      { name: 'الوصف', field: 'description', type: 'string' },
    ],
  },
  {
    id: 'terrain', name: 'التضاريس',
    columns: [
      { name: 'المعرف', field: 'id', type: 'string' },
      { name: 'الاسم', field: 'name', type: 'string' },
      { name: 'اللون', field: 'color', type: 'string' },
      { name: 'الأولوية', field: 'priority', type: 'number' },
      { name: 'أدنى ارتفاع', field: 'minElevation', type: 'number' },
      { name: 'أعلى ارتفاع', field: 'maxElevation', type: 'number' },
      { name: 'أدنى رطوبة', field: 'minMoisture', type: 'number' },
      { name: 'أعلى رطوبة', field: 'maxMoisture', type: 'number' },
      { name: 'مائي', field: 'isWater', type: 'boolean' },
      { name: 'يتطلب مجاورة الماء', field: 'requiresWaterNeighbor', type: 'boolean' },
      DISABLED_COLUMN,
    ],
  },
  {
    id: 'resources', name: 'الموارد',
    columns: [
      { name: 'المعرف', field: 'id', type: 'string' },
      { name: 'الاسم', field: 'name', type: 'string' },
      { name: 'الأيقونة', field: 'icon', type: 'string' },
      { name: 'اللون', field: 'color', type: 'string' },
      { name: 'الكمية الابتدائية', field: 'startAmount', type: 'number' },
      { name: 'الترتيب', field: 'order', type: 'number' },
      DISABLED_COLUMN,
      // إضافة الاقتصاد الحي (addLivingEconomy) / Living economy addition
      { name: 'السعة الأساسية', field: 'baseCapacity', type: 'number' },
    ],
  },
  {
    id: 'buildingCategories', name: 'فئات المباني',
    columns: [
      { name: 'المعرف', field: 'id', type: 'string' },
      { name: 'الاسم', field: 'name', type: 'string' },
      { name: 'الترتيب', field: 'order', type: 'number' },
      DISABLED_COLUMN,
    ],
  },
  {
    id: 'buildings', name: 'المباني',
    columns: [
      { name: 'المعرف', field: 'id', type: 'string' },
      { name: 'الاسم', field: 'name', type: 'string' },
      { name: 'الفئة', field: 'category', type: 'string' },
      { name: 'التضاريس المسموحة', field: 'allowedTerrain', type: 'list' },
      { name: 'مدة البناء بالثواني', field: 'buildSeconds', type: 'number' },
      { name: 'التقنية المطلوبة', field: 'requiresTech', type: 'string' },
      { name: 'الترتيب', field: 'order', type: 'number' },
      DISABLED_COLUMN,
      // إضافة تطور القرية / Village progression addition
      { name: 'المرحلة المطلوبة', field: 'stage', type: 'string' },
      { name: 'السكان المضافون', field: 'housing', type: 'number' },
      { name: 'النموذج', field: 'model', type: 'string' },
      { name: 'يتطلب طريق', field: 'requiresRoad', type: 'boolean' },
      // إضافة العالم والمكامن / World and deposits addition
      { name: 'يتطلب مكمن', field: 'requiresDeposit', type: 'string' },
      // إضافة الاقتصاد الحي (addLivingEconomy) / Living economy addition
      { name: 'المهنة', field: 'profession', type: 'string' },
      { name: 'عدد العمال', field: 'workers', type: 'number' },
      { name: 'السكان المطلوبون', field: 'requiredPopulation', type: 'number' },
      { name: 'المباني المطلوبة', field: 'requiredBuildings', type: 'list' },
      // إضافة توجيه البناء (addPlacementGuidance): residential أو administrative أو industrial أو agricultural أو فارغ
      // Placement guidance addition: residential, administrative, industrial, agricultural or empty
      { name: 'منطقة الاقتراح', field: 'zone', type: 'string' },
      // إضافة الجيش (addArmy): كم جنديًا يبيت في المبنى / Army addition: how many soldiers sleep in the building
      { name: 'أسرة الجنود', field: 'soldierBeds', type: 'number' },
    ],
  },
  {
    id: 'depositTypes', name: 'أنواع المكامن',
    columns: [
      { name: 'المعرف', field: 'id', type: 'string' },
      { name: 'الاسم', field: 'name', type: 'string' },
      { name: 'معرف المورد', field: 'resourceId', type: 'string' },
      { name: 'المكان', field: 'place', type: 'string' },
      { name: 'العدد في العالم', field: 'count', type: 'number' },
      { name: 'الأيقونة', field: 'icon', type: 'string' },
      { name: 'اللون', field: 'color', type: 'string' },
      DISABLED_COLUMN,
    ],
  },
  {
    id: 'stages', name: 'مراحل التطور',
    columns: [
      { name: 'المعرف', field: 'id', type: 'string' },
      { name: 'الاسم', field: 'name', type: 'string' },
      { name: 'الترتيب', field: 'order', type: 'number' },
      { name: 'السكان المطلوبون', field: 'population', type: 'number' },
      { name: 'نصف قطر الحدود', field: 'territoryRadius', type: 'number' },
      { name: 'الوصف', field: 'description', type: 'string' },
      DISABLED_COLUMN,
      // إضافة الاقتصاد الحي (addLivingEconomy) / Living economy addition
      { name: 'المباني المطلوبة', field: 'requiredBuildings', type: 'list' },
      { name: 'تكلفة الترقية', field: 'upgradeCost', type: 'list' },
    ],
  },
  // إضافة الجيش (addArmy): الأنواع بترتيب الرتبة، وأدناها الحارس / Army addition: types in rank order, the guard lowest
  {
    id: 'soldierTypes', name: 'أنواع الجنود',
    columns: [
      { name: 'المعرف', field: 'id', type: 'string' },
      { name: 'الاسم', field: 'name', type: 'string' },
      { name: 'الرتبة', field: 'rank', type: 'number' },
      { name: 'تكلفة التجنيد', field: 'cost', type: 'list' },
      { name: 'مدة التجنيد بالثواني', field: 'trainSeconds', type: 'number' },
      { name: 'الغذاء في الدقيقة', field: 'foodPerMinute', type: 'number' },
      DISABLED_COLUMN,
    ],
  },
  // إضافة الاقتصاد الحي (addLivingEconomy) / Living economy addition
  {
    id: 'professions', name: 'المهن',
    columns: [
      { name: 'المعرف', field: 'id', type: 'string' },
      { name: 'الاسم', field: 'name', type: 'string' },
      { name: 'الأيقونة', field: 'icon', type: 'string' },
      { name: 'اللون', field: 'color', type: 'string' },
      DISABLED_COLUMN,
    ],
  },
  {
    id: 'storage', name: 'سعة المخازن',
    columns: [
      { name: 'معرف المبنى', field: 'buildingId', type: 'string' },
      { name: 'معرف المورد', field: 'resourceId', type: 'string' },
      { name: 'السعة', field: 'capacity', type: 'number' },
      DISABLED_COLUMN,
    ],
  },
  {
    id: 'marketPrices', name: 'أسعار السوق',
    columns: [
      { name: 'معرف المورد', field: 'resourceId', type: 'string' },
      { name: 'سعر الشراء', field: 'buyPrice', type: 'number' },
      { name: 'سعر البيع', field: 'sellPrice', type: 'number' },
      DISABLED_COLUMN,
    ],
  },
  {
    id: 'buildingConsumption', name: 'استهلاك المباني',
    columns: [
      { name: 'معرف المبنى', field: 'buildingId', type: 'string' },
      { name: 'معرف المورد', field: 'resourceId', type: 'string' },
      { name: 'الكمية في الدقيقة', field: 'perMinute', type: 'number' },
      DISABLED_COLUMN,
    ],
  },
  {
    id: 'buildingCosts', name: 'تكاليف المباني',
    columns: [
      { name: 'معرف المبنى', field: 'buildingId', type: 'string' },
      { name: 'معرف المورد', field: 'resourceId', type: 'string' },
      { name: 'الكمية', field: 'amount', type: 'number' },
      DISABLED_COLUMN,
    ],
  },
  {
    id: 'buildingProduction', name: 'إنتاج المباني',
    columns: [
      { name: 'معرف المبنى', field: 'buildingId', type: 'string' },
      { name: 'معرف المورد', field: 'resourceId', type: 'string' },
      { name: 'الكمية في الدقيقة', field: 'perMinute', type: 'number' },
      DISABLED_COLUMN,
    ],
  },
  {
    id: 'ministries', name: 'الوزارات',
    columns: [
      { name: 'المعرف', field: 'id', type: 'string' },
      { name: 'الاسم', field: 'name', type: 'string' },
      { name: 'الوصف', field: 'description', type: 'string' },
      { name: 'الترتيب', field: 'order', type: 'number' },
      DISABLED_COLUMN,
    ],
  },
  {
    id: 'contextCommands', name: 'أوامر القوائم',
    columns: [
      { name: 'نوع العنصر', field: 'entityType', type: 'string' },
      { name: 'المعرف', field: 'id', type: 'string' },
      { name: 'الاسم', field: 'name', type: 'string' },
      { name: 'الأيقونة', field: 'icon', type: 'string' },
      { name: 'الترتيب', field: 'order', type: 'number' },
      DISABLED_COLUMN,
    ],
  },
  // إضافة القرى والقوافل (addVillages) / Villages and caravans addition
  {
    id: 'villages', name: 'القرى',
    columns: [
      { name: 'المعرف', field: 'id', type: 'string' },
      { name: 'الاسم', field: 'name', type: 'string' },
      { name: 'التخصص', field: 'specialty', type: 'string' },
      { name: 'الأيقونة', field: 'icon', type: 'string' },
      { name: 'اللون', field: 'color', type: 'string' },
      { name: 'مستوى الاكتشاف', field: 'discoverLevel', type: 'number' },
      { name: 'الاتجاه بالدرجات', field: 'angle', type: 'number' },
      { name: 'المسافة بالكيلومتر', field: 'distance', type: 'number' },
      { name: 'الفاصل', field: 'barrier', type: 'string' },
      { name: 'مستوى التطور', field: 'level', type: 'number' },
      { name: 'بذرة الأرض', field: 'seed', type: 'number' },
      { name: 'المنتج', field: 'product', type: 'string' },
      { name: 'الاحتياج', field: 'needs', type: 'list' },
      { name: 'أقصى المعروض', field: 'stock', type: 'number' },
      { name: 'جنود الحماية', field: 'guards', type: 'number' },
      { name: 'المباني', field: 'buildings', type: 'list' },
      { name: 'الوصف', field: 'description', type: 'string' },
      DISABLED_COLUMN,
    ],
  },
  // إضافة الصيد والاعتداءات (addWildlife) / Hunting and raids addition
  {
    id: 'animals', name: 'الحيوانات البرية',
    columns: [
      { name: 'المعرف', field: 'id', type: 'string' },
      { name: 'الاسم', field: 'name', type: 'string' },
      { name: 'الدور', field: 'role', type: 'string' },
      { name: 'مستوى الحكم المطلوب', field: 'governmentLevel', type: 'number' },
      { name: 'أكبر عدد', field: 'max', type: 'number' },
      { name: 'نسبة التكاثر في الساعة', field: 'regrowPercent', type: 'number' },
      { name: 'الغذاء من الرأس', field: 'food', type: 'number' },
      { name: 'الذهب من الرأس', field: 'gold', type: 'number' },
      { name: 'صيد الرحلة', field: 'perTrip', type: 'number' },
      { name: 'مدة الرحلة بالدقائق', field: 'tripMinutes', type: 'number' },
      { name: 'تكلفة الرحلة', field: 'cost', type: 'list' },
      { name: 'نسبة المخاطرة', field: 'riskPercent', type: 'number' },
      { name: 'الوصف', field: 'description', type: 'string' },
      DISABLED_COLUMN,
    ],
  },
  {
    id: 'threats', name: 'الاعتداءات',
    columns: [
      { name: 'المعرف', field: 'id', type: 'string' },
      { name: 'الاسم', field: 'name', type: 'string' },
      { name: 'الدور', field: 'role', type: 'string' },
      { name: 'مستوى الحكم المطلوب', field: 'governmentLevel', type: 'number' },
      { name: 'كل كم دقيقة', field: 'everyMinutes', type: 'number' },
      { name: 'القوة', field: 'strength', type: 'number' },
      { name: 'زيادة القوة لكل مستوى', field: 'growthPercent', type: 'number' },
      { name: 'نسبة الخسارة', field: 'lossPercent', type: 'number' },
      { name: 'نسبة الإصابات', field: 'woundPercent', type: 'number' },
      { name: 'كبير', field: 'large', type: 'boolean' },
      { name: 'الوصف', field: 'description', type: 'string' },
      DISABLED_COLUMN,
    ],
  },
  // إضافة ديوان الحكم (addCouncil)؛ المعرف يحدد منطق المستشار في اللعبة / The council addition; the id sets the advisor's logic in the game
  {
    id: 'advisors', name: 'المستشارون',
    columns: [
      { name: 'المعرف', field: 'id', type: 'string' },
      { name: 'الاسم', field: 'name', type: 'string' },
      { name: 'الاختصاص', field: 'focus', type: 'string' },
      { name: 'اللون', field: 'color', type: 'string' },
      { name: 'الترتيب', field: 'order', type: 'number' },
      DISABLED_COLUMN,
    ],
  },
  // إضافة متانة السور (addWallStrength) / Wall strength addition
  {
    id: 'wallLevels', name: 'مستويات السور',
    columns: [
      { name: 'المستوى', field: 'level', type: 'number' },
      { name: 'الاسم', field: 'name', type: 'string' },
      { name: 'المتانة', field: 'strength', type: 'number' },
      { name: 'مستوى الحكم المطلوب', field: 'governmentLevel', type: 'number' },
      { name: 'تكلفة الترقية', field: 'cost', type: 'list' },
      { name: 'مدة الترقية بالثواني', field: 'seconds', type: 'number' },
      { name: 'الوصف', field: 'description', type: 'string' },
      DISABLED_COLUMN,
    ],
  },
  // إضافة مستويات القرية (addVillageLevels) / Village levels addition
  {
    id: 'governmentLevels', name: 'مستويات الحكم',
    columns: [
      { name: 'المستوى', field: 'level', type: 'number' },
      { name: 'الاسم', field: 'name', type: 'string' },
      { name: 'المرحلة', field: 'stage', type: 'string' },
      { name: 'السكان المطلوبون', field: 'population', type: 'number' },
      { name: 'المباني المطلوبة', field: 'requiredBuildings', type: 'list' },
      { name: 'تكلفة الترقية', field: 'upgradeCost', type: 'list' },
      { name: 'أقصى مستوى للمباني', field: 'maxBuildingLevel', type: 'number' },
      { name: 'طراز السور', field: 'wallStyle', type: 'string' },
      { name: 'الوصف', field: 'description', type: 'string' },
      DISABLED_COLUMN,
      // إضافة حصة التوسع (addExpansionQuota): قطع الغابة المسموح بقطعها في حصة هذا المستوى
      // Expansion quota addition: the forest parcels that may be cleared within this level's pool
      { name: 'قطع التوسع', field: 'expansionParcels', type: 'number' },
      // إضافة حصص التوسع المستقلة (applyExpansionPools): المستويات ذات المجموعة نفسها تتشارك حصة واحدة
      // Separate expansion pools addition: levels with the same group share one pool
      { name: 'مجموعة التوسع', field: 'expansionPool', type: 'string' },
    ],
  },
  {
    id: 'buildingLevels', name: 'مستويات المباني',
    columns: [
      { name: 'المستوى', field: 'level', type: 'number' },
      { name: 'مضاعف الإنتاج', field: 'productionFactor', type: 'number' },
      { name: 'مضاعف السكان', field: 'populationFactor', type: 'number' },
      { name: 'نسبة تكلفة الترقية', field: 'costPercent', type: 'number' },
      { name: 'نسبة مدة الترقية', field: 'timePercent', type: 'number' },
      { name: 'الطراز', field: 'style', type: 'string' },
      DISABLED_COLUMN,
    ],
  },
  // إضافة الغابة المحيطة (applyForestFrontier) / Surrounding forest addition
  {
    id: 'frontierResources', name: 'موارد الغابة',
    columns: [
      { name: 'معرف نوع المكمن', field: 'depositTypeId', type: 'string' },
      { name: 'الاحتمال', field: 'chance', type: 'number' },
      { name: 'أدنى مستوى للحكم', field: 'minLevel', type: 'number' },
      { name: 'أدنى غنى', field: 'minRichness', type: 'number' },
      { name: 'أعلى غنى', field: 'maxRichness', type: 'number' },
      DISABLED_COLUMN,
      // إضافة حصص التوسع المستقلة (applyExpansionPools): يرجح ظهوره قرب الماء، وبعيدًا عنه باحتمال أقل
      // Separate expansion pools addition: likelier near water, and less likely away from it
      { name: 'قرب الماء', field: 'nearWater', type: 'boolean' },
    ],
  },
  {
    id: 'startBuildings', name: 'المباني الابتدائية',
    columns: [
      { name: 'معرف المبنى', field: 'buildingId', type: 'string' },
      { name: 'الترتيب', field: 'order', type: 'number' },
      DISABLED_COLUMN,
    ],
  },
];

/** البحث عن جدول بمعرفه أو باسم ورقته / Find a table by id or sheet name */
function tableById_(id) {
  return TABLES.find(function (t) { return t.id === id; }) || null;
}
function tableBySheetName_(name) {
  return TABLES.find(function (t) { return t.name === name; }) || null;
}
