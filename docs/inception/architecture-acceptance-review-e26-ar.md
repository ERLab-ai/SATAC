# XXXII-E26 — تدقيق المعمارية ومعايير اعتماد P0/P1

## الأساس وحدود المراجعة

30 نوفمبر 2026. رأس التوحيد قبل هذه المراجعة d7affb92b63feaa4943e82d0a8d0d2e0236b43af، PR #26 مفتوح ومسودة وغير مدمج، main عند d2f0e459012f603007c865c494f27d990d48cf74. لم تظهر دورة CI لذلك الرأس. مصدر المتطلبات: ملف المالك SATAC_Inception_Strategy_Architecture_Roadmap_v1.2_AR.md (SHA-256 a2d9e0431b1d38aabd6a40ca09764ce2a81328d4c1f1fa31ea2fe1df97ee5d74)، §§4–5، 8، 11–12، 14، 18.3. قورنت الأجزاء ذات الصلة بالمصادر الفعلية المثبتة على رأس E25، لا بوثائق المرشحات المبكرة وحدها. هذه مراجعة انتقائية قابلة للتتبع، ليست تدقيقًا سطريًا لكل الملفات الـ447 أو اختبارًا أمنيًا شاملًا. لم تُعد الاختبارات محليًا. لا تعديل لسياسة النشر أو مراحل المشروع.

آخر دورة مكتملة E24 #436 (46436080603)، reference 141908305371، database 141908305195، operational 141917888673، كلها ناجحة. 126 اختبارًا مرجعيًا (125 ناجحة وواحد متخطى)، 51 اختبار Playwright ناجحًا بالإضافة إلى تشغيل منفصل لاختبار بدء الخريطة. تقرير benchmark في سجل database يسمي الالتزام f3d6b41bf620fed1b7597823df04d5875b53f2a6 (التزام الدمج التجريبي لطلب #25)، لا رأس فرع E24 نفسه. تنسب القياسات لهذا الالتزام في تلك الدورة؛ لا تعمم إلى رأس E25 أو E26.

## مطابقة طبقات STKGA (§4.4)

| الطبقة | الشواهد الموجودة | حدود المطابقة / الإجراء |
|---|---|---|
| Spatial & Temporal Foundation | contracts/temporal.py؛ PostGIS؛ H3 4.3.1؛ GET /api/v1/h3/viewport و/point؛ /map/features | لا هندسة حدود مستنتجة من المراكز؛ تصنيف البحر والتغطية الدقيقة غير متحققين؛ مراجعة تطابق الزمن والسياق |
| KDB | ontology/knowledge_definitions.v1.json؛ pipelines/spatial_knowledge_index.py؛ 52 تعريفًا | فهرس مشتق، ليس مصفوفة معرفة كاملة؛ إصدارات التعاريف والانطباق وامتدادات API تحتاج مراجعة عقدية |
| Knowledge Repository | db/migrations/0001–0021، PostGIS ونسخ الادعاءات والإصدارات، canonical resolution | 21 ترحيلًا موجودًا ومشغّلًا في دورة E24؛ لا استنتاج اكتمال كل حقول النمو المقترحة أو كل خرائط المعايير المرجعية |
| Knowledge Growth Engine | pipelines/h3_domestic_discovery.py؛ scope_revisions.py؛ domestic_completion_review.py | 39 بحثًا مسجلًا، 13 دفعة؛ لا تغطية محلية مستنتجة؛ 9 حالات تكامل ناقصة، لا اعتماد novelty آلي ولا بحث إنتاجي مستمر |
| Editorial Management | contracts/publication.py، migrations 0012–0021، مراجعة داخلية وتصحيح وسحب وإصدارات | اختبارات معزولة؛ لا إثبات اكتمال سير عمل التحرير أو المصادقة الفعلية؛ لا شرط عام للمصدر والمراجعة |
| Media & Cultural Platform | React/TS/Vite/MapLibre؛ API القراءة؛ 500 مقال أساس؛ PlaceCard وPlaywright | RTL وتصفح واختبارات مثبتة؛ لا تحقق تجربة جمهور A22 أو قبول بصري شامل؛ لا نشر عام |

المكدس الفعلي: apps/web/package.json يثبت React 19.1.0 وMapLibre GL 6.20.0 وVite 6.4.6 وTypeScript 5.8.3 وPlaywright 1.57.0. npm lockfile موجود. PostgreSQL 16.4/PostGIS 3.4.3 وPython 3.13.5 وردت في benchmark E24. التنفيذ SQL مباشر بآلية ledger، لا ادعاء اعتماد Alembic أو uv أو Pydantic كنموذج شامل لمجرد ورودها ضمن المقترح. لا قرار تغيير مكدس أو خدمة جديدة.

## سجل معايير القبول

التصنيف: evidence = شاهد اختبار محدد ضمن بيئة مرشح لا قبول مالك؛ partial = شاهد محدود أو نطاق ناقص؛ reconcile = صياغة تحتاج توفيقًا مع السياسة الحاكمة؛ unverified = لا شاهد كافٍ في المراجعة. جميع الحالات غير معتمدة نهائيًا.

| ID | الحالة | الشاهد المقروء / العمل المتبقي |
|---|---|---|
| A01 | evidence | workflow foundation-ci وops/smoke.sh ضمن operational الناجحة؛ إعادة التشغيل على مرشح التوحيد |
| A02 | reconcile | صياغة §12.3 تتعارض مع سياسة v1.2 §3؛ db/tests/knowledge.sql يختبر المهام الداخلية واستبعاد الحقول الإدارية؛ API test_unsourced_claim_no_admin_fields؛ يقترح معيار سلامة الإصدار والإسناد الموجود لا إلزام الأدلة والمراجعة |
| A03 | evidence | contracts/temporal.py؛ test_deep_time_exact_strings وtest_time_filters؛ اختبار temporal parity في SQL؛ مراجعة جميع حالات التقويم والتحويل قبل القبول |
| A04 | evidence | SQL يرفض lon 181 ومضلعًا متقاطعًا؛ API test_cross_antimeridian؛ لا اعتماد لكل هندسة تاريخية |
| A05 | evidence | migration 0015 وdb/tests/scientific_conflicts.sql وtest_scientific_conflicts.py وPlaywright، مجدولة في CI الناجحة؛ لا تحقق لكل رواية |
| A06 | partial | relations وeditorial-network وroutes/path؛ لا إثبات أن كل رابط متعدد القفزات موثق وقابل لفتح دليله؛ فحص time/direction/max_depth |
| A07 | partial | migrations 0013 و0016–0018 واختبارات الوصول/التصدير/الأصول وsecurity-accessibility؛ لا تدقيق حقوق جميع الأصول أو أمن شامل |
| A08 | reconcile | سياسة المالك تفصل عضوية الإصدار عن اكتمال المراجعة؛ release_integrity وknowledge.sql وworkflow؛ منع النشر المباشر من staging والبيانات المرفوضة وفق السياسة، لا منع السجل لمجرد نقص المراجعة |
| A09 | partial | اختبارات stage-only وتكرارية الإصدار الأولي في operational؛ اختبار التكامل الصريح 30/39، تسع حالات غير مدرجة |
| A10 | partial | web/security-accessibility.spec.ts وplace-card.spec.ts؛ بحث عربي وتركيز لوحة المفاتيح؛ يلزم اختبار إتاحة أوسع |
| A11 | evidence | تشغيل Compose/API/واجهة في operational؛ لا LLM/GPU لازم للوظائف المختبرة؛ لا إثبات جميع السيناريوهات |
| A12 | evidence | db/tests/release_activation.sql: رفض manifest خاطئ ونسخ مسحوبة، استعادة وتدقيق وثبات الأرشيف؛ لا استعادة كارثة جديدة عبر كل البيئات |
| A13 | evidence | benchmark E24: 10,000 نسخة اصطناعية، 100 طلب بعد 10 إحماء، p95 213.439 ms <1000؛ الاستجابات المقارنة متطابقة البصمات؛ قياس معزول لا شهادة إنتاج |
| A14 | evidence | db/tests/knowledge.sql يرفض synthetic؛ benchmark مستقل مع بيانات اصطناعية؛ لا استنتاج أن كل بيانات إنتاج مستقبلية سليمة |
| A15 | partial | H3 وتقاطعات/viewport مرشحة؛ لا اكتمال هندسة أو مساحة أو جوار جغرافي لجميع الخلايا |
| A16 | partial | H3 point/cell articles وPlaceCard يفصلان معلمًا مرجعيًا؛ لا ترقية للمحلي؛ باقي أدوار الإسناد بحاجة تحقق |
| A17 | partial | KDB وتعاريف متعددة المستويات وفهرسة متناثرة؛ لا اكتمال عقد الانطباق والاستعلامات الزمنية الأفقية/الرأسية |
| A18 | partial | review_state وhistory يفصلان partial/not_explored؛ لا بحث محلي مكتمل أو مراجعة كل الحالات |
| A19 | partial | 13 دفعة وإعادة تشغيل بلا كتابة canonical، حراسة التكرار والنطاق؛ تكامل 30/39، لا سجل تكلفة موحد مثبت |
| A20 | partial | سياسة المالك وAGENTS.md، 0020 استقلال المراجعة؛ لا اختبار قبول شامل لكل حالات استقلال التحرير |
| A21 | partial | Playwright place-card يختبر حفظ الخلية والعدسة والعودة؛ H3 overlay اختياري؛ لا قبول شامل للهاتف والزمن والرابط القابل للمشاركة |
| A22 | unverified | لا تجربة جمهور معلنة في الشواهد المفحوصة؛ تصميم تجربة وإتاحة وعينة فعلية بعد المراجعة |

## مصالحة النص الحاكم (لا تغيير تنفيذي)

§8.3 وA02 في الاستراتيجية ينصان على إسناد ومراجعة، في حين سياسة المعرفة والنشر والتصحيح v1.2 (27 نوفمبر، §§1–6) وAGENTS.md يقران نشر السجل السليم بنيويًا غير المعروف خطؤه ولو بلا مصدر أو مراجعة مكتملة، مع مهام داخلية. السياسة الحاكمة باقية. لا إضافة لشرط مراجعة أو مصدر أو حساسية. يقترح للمالك توحيد صياغة A02/A08 عند مراجعة الوثيقة: سلامة البنية والعضوية والتصحيح والحقوق والإتاحة، وحفظ الإسناد المتاح وتوليد مهام النقص داخليًا، ومنع الكتابة المباشرة إلى الإصدار العام. هذا اقتراح صياغة، لا ADR معتمد.

## واجهات §11

المسارات الظاهرة فعليًا في apps/api/main.py تشمل GET releases, claims/{claim_id}, map/features, entities/{entity_id}, search, relations, articles, export/claims, conflicts, h3/viewport, h3/point, h3/cells/{cell}/articles, explore, routes/path, snapshots, directory, geology, cells, extended-topics. لا يظهر في decorators التي فُحصت GET /api/v1/sources/{id} أو POST /internal/v1/staging/claims أو POST /internal/v1/reviews. لا يدعي ذلك غياب وظائف staging الداخلية أو مراجعة SQL؛ يلزم قرار حول إتاحة API داخلية مصادق عليها أو إبقائها أوامر داخلية. لا استحداث نقاط كتابة عامة. لا إثبات تطابق كل parameters أو pagination أو max_depth بمجرد وجود المسار.

## بوابة التوحيد والتشغيل

.github/workflows/foundation-ci.yml (blob 2281fec451066167b796b424f13a896bfbea5c44) يحدد push وpull_request.branches إلى foundation/** وworkflow_dispatch. PR #26 أساسه main، لذلك لا يشمله مرشح pull_request الحالي. لا يفسر ذلك وحده غياب دورة push لرأس E25. يلزم قرار مسؤول المستودع على مسار CI لطلب التوحيد (تغطية main أو تشغيل يدوي/مرشح مصرح به والتحقق من checkout الصحيح)، ومراجعة قواعد الحماية والفحوص المطلوبة. لا تعديل workflow في هذه المرحلة، ولا تشغيل بديل لتجاوز منع سابق. يجب تمييز head عن merge commit وقياس الرأس النهائي بعد الدمج.

P0: وثيقة وعقود وADRs مقترحة موجودة؛ مراجعة المالك وتوفيق A02/A08 وسجل الحقوق والقرارات المفتوحة مطلوبة. P1: vertical slice فعلي مختبر جزئيًا، لا قبول نهائي؛ الحالات التسع من E21–E23 خارج التكامل الصريح، مراجعة أمن/حقوق/إتاحة/معمارية أوسع وCI التوحيد مطلوبة. لا إعادة محاولة الكتابة الممنوعة في الاختبار، لا إغلاق مرحلة، لا دمج، لا نشر. لا استحداث v4 أو أبحاث جديدة. احتفظ بطلب #26 مسودة التوحيد بدل إنشاء سلسلة جديدة.
