# SATAC — P0 contract review candidate

Independent foundation track, not a P1 release. The owner-directed [knowledge publication and correction policy v1.2](docs/editorial/knowledge-publication-policy-v1.2-ar.md) supersedes conflicting source/review publication gates. [Revised inception v1.2](docs/SATAC_Inception_Strategy_Architecture_Roadmap_v1.2_AR.md). See [domain contracts](docs/inception/domain-contract.md), [proposed ADRs](docs/adr/ADR-001-to-009.md), [legacy inventory](docs/inception/legacy-inventory.md), and [predicate registry](ontology/predicates.json). Run the dependency-free reference checks using `python -m unittest discover -s tests -v` (Python 3.13.5 tested). The legacy app remains in its own branch. Owner review is required before closing P0 or beginning production P1.

Executable P0 reference: [publication and correction contract](docs/inception/publication-reference.md). Foundation CI runs the temporal and publication reference tests. Database candidate: [persistent knowledge core](docs/inception/database-candidate.md). [Public API candidate](docs/inception/api-candidate.md) — read-only, no production deployment.

[Entity names and Arabic search candidate](docs/inception/entity-search-candidate.md): three-place legacy sample, stage-only importer and release-scoped search.

[Web atlas candidate](docs/inception/web-atlas-candidate.md): Arabic React/MapLibre interface, read-only API, actual sample and browser integration.

[Legacy visual and feature parity register](docs/inception/atlas-parity.md): owner-approved product direction, incremental recovery; not replacement release.

[Encyclopedia candidate](docs/inception/encyclopedia-candidate.md): 50 original main articles, article-level bibliography, release-scoped thematic search and map navigation.

[Editorial network candidate](docs/inception/editorial-network-candidate.md): original 13 connections and 8 ordered journeys, release-scoped schematic map layers.

[Directory candidate](docs/inception/directory-candidate.md): original 190 historical and 323 modern records, release-scoped reference directory.

[Historical snapshots candidate](docs/inception/snapshots-candidate.md): original 27 approximate territories, four event markers, exact-year navigation and comparison.

[Geology candidate](docs/inception/geology-candidate.md): original 44 geological provinces and 12 volcano reference records, release-scoped spatial associations.

[Operational readiness candidate](docs/inception/operational-readiness-candidate.md): localhost Compose runtime, atomic migration ledger, explicit initial release proposal, isolated backup/restore drill. No public deployment.

## SATAC II — XXXI-A/B

[Inception v1.2, 2026-11-29 (exact owner-provided reference)](docs/inception/SATAC_Inception_Strategy_Architecture_Roadmap_v1.2_2026-11-29_AR.md) and [spatial foundation inventory and contract reconciliation](docs/inception/spatial-knowledge-foundation-ar.md). Run `python -m pipelines.audit_spatial_foundation` for the offline candidate inventory; add `--include-cells --output /tmp/satac-grid.json` for per-cell derived geometry. Existing owner-directed publication/correction policy remains operational pending explicit reconciliation of conflicting wording; no publication or migration in this slice.

[Knowledge definition registry and spatial reference index — XXXI-C/D](docs/inception/knowledge-definitions-v1-ar.md). Run `python -m pipelines.spatial_knowledge_index` for the offline report; no publication or actual discovery runs.

[Cell-directed discovery pilot — XXXI-E/F](docs/inception/discovery-pilot-v1-ar.md). Replay the recorded external search candidates and local index lookup with `python -m pipelines.discovery_pilot`; no network or publication side effects.

[Place exploration and candidate comparison — XXXI-G/H](docs/inception/place-exploration-v1-ar.md): release-scoped place card and internal discovery comparison; no production release.

[Parallel multiscale geographic index — XXXII-A](docs/inception/multiscale-grid-v1-ar.md). Run `python -m pipelines.multiscale_grid`; indexing envelope only, no land/sea classification or publication.

[Owner-approved hierarchical H3 direction — XXXII-B](docs/inception/h3-spatial-foundation-ar.md). Install `pipelines/requirements-h3.txt`, then run `python -m pipelines.h3_foundation --resolution 4`. Angular grid is comparison-only; legacy map unchanged.

[Inherited coastal center-mask audit — XXXII-C1](docs/inception/coastal-reference-audit-ar.md). Owner archive required for reproduction; optional H3 grouping is sample-only, not land/sea polygon classification. H3 runtime and viewport integration remain pending verification.

[Bounded H3 viewport planning — XXXII-C2a](docs/inception/h3-viewport-planning-ar.md). Run `python -m pipelines.h3_viewport --bounds 38 20 40 22 --zoom 4 --plan-only` without H3. Sample preview only; no map integration or exhaustive coverage.

[Resource-isolated H3 overlap candidates — XXXII-C2b](docs/inception/h3-coverage-candidate-ar.md). Pinned CI wheel hash and bounded worker; actual H3 runtime verification and map integration still required.

[H3 CI recovery — XXXII-C2c](docs/inception/h3-ci-recovery-ar.md): corrected invalid YAML plain scalar; verify all push-triggered foundation jobs before atlas integration.

[Optional H3 atlas reference outlines — XXXII-D1](docs/inception/h3-atlas-overlay-ar.md). Off by default, candidate outlines only, no knowledge transfer or replacement of legacy atlas.

[H3 place exploration — XXXII-D2](docs/inception/h3-place-card-ar.md). Release-specific reference anchors and layer-panel control; no local factual attribution.

[H3 sparse knowledge growth planning — XXXII-E1](docs/inception/h3-growth-planning-ar.md). Offline task generation, no search execution or publication. Explicit Docker context repair.

[Recorded H3 discovery and article enrichment preview — XXXII-E2](docs/inception/h3-discovery-bukhara-ar.md). `python -m pipelines.h3_discovery_replay` previews two sourced sections for Bukhara without canonical writes.

[Editorial successor staging and directory-grounded discovery — XXXII-E3](docs/inception/h3-editorial-growth-ar.md). Stage-only enrichment and scoped place-name hints; no production publication.

[Recorded regional discovery — Wasit and Hatra (XXXII-E4)](docs/inception/h3-regional-discovery-ar.md). Replay scoped discoveries and stage the Hatra editorial successor without production publication.

[External geographic discovery — XXXII-E5](docs/inception/h3-external-geographic-discovery-ar.md). Attributed reference-point sample, deferred-task planning and geographic scope validation.

[Cumulative H3 growth cycle — XXXII-E6](docs/inception/h3-growth-cycle-ar.md). Scoped research history, bounded next-cycle priorities and coastal observation replay.

[Recorded discovery batch and editorial candidates — XXXII-E7](docs/inception/h3-discovery-batch-ar.md). Scoped Kut architecture and coastal sediment research, cumulative history and lexical catalog comparison.

[Saudi-centered discovery scope correction — XXXII-E8](docs/inception/h3-scope-correction-ar.md). `python -m pipelines.h3_growth_cycle --limit 6 --resolution 4` is now the active reviewed-topic planner; E6/E7 historical output is for audit only.

[Domestic research and editorial successors — XXXII-E9](docs/inception/h3-domestic-discovery-ar.md). Recorded Rabigh and Tayma research, source reuse, scope-validated staging and next-cycle query history.

[Domestic knowledge integration — XXXII-E10](docs/inception/h3-domestic-integration-ar.md). Five reviewed domestic topics across two immutable batches; cumulative replay and stage-only editorial successors.

[Versioned Saudi discovery scope — XXXII-E11](docs/inception/h3-scope-versions-ar.md). Immutable scope revisions, 16 additional domestic research topics and historical batch compatibility.

[Saudi natural-history discovery — XXXII-E12](docs/inception/h3-natural-history-discovery-ar.md). First recorded scope-v2 research batch: Lunayyir, Tuwaiq and Farasan; mixed-revision replay and stage-only successors.

[Saudi archaeology and epigraphy discovery — XXXII-E13](docs/inception/h3-archaeology-discovery-ar.md). Fourth domestic batch: Saffaqah, Dadan and Najran; source reuse and distinct evidence access classes.

[Saudi natural resources and ecology — XXXII-E14](docs/inception/h3-natural-resources-discovery-ar.md). Fifth domestic research batch: Raydah, Saq and Mahd adh Dhahab; historical evidence and stage-only successors.

[Saudi settlement, state and infrastructure — XXXII-E15](docs/inception/h3-settlement-state-infrastructure-discovery-ar.md). Sixth domestic research batch: Dumat al-Jandal, Salwa Palace and the Dammam–Riyadh railway; archaeological, institutional and archival catalogue evidence.

[Saudi discovery sample completion — XXXII-E16](docs/inception/h3-domestic-sample-completion-ar.md). Seventh domestic research batch: Arar, Rijal Almaa, Al-Kharj and Thaj; cumulative coverage of the reviewed domestic scope-v2 seed sample.

[Saudi catalog-gap audit and scope v3 — XXXII-E17](docs/inception/h3-domestic-gap-audit-ar.md). Reproducible inventory of 500 articles, 52 definitions, five thematic eras and 13 editorial region entries; eighteen ranked domestic research candidates, not executed searches.

[Saudi climate and earth history — XXXII-E18](docs/inception/h3-climate-earth-history-discovery-ar.md). First scope-v3 research batch: Sarawat juniper dieback, Shamal winds and Arabian Shield isotopic history; three registered research scopes preserved.

[Saudi earth and water history — XXXII-E19](docs/inception/h3-earth-water-discovery-ar.md). Ninth domestic research batch: Wajid glacial landscapes, Habawnah hydrology and Jazan salt diapir; historical measurements and scope-v3 provenance.

[Saudi geology, education and manuscripts — XXXII-E20](docs/inception/h3-geology-education-manuscripts-discovery-ar.md). Tenth domestic research batch: Qasim Formation, Al-Falah schools and Hejaz manuscript lending; source limitations and historical institutional evidence.

[Saudi fauna and living heritage — XXXII-E21](docs/inception/h3-fauna-living-heritage-discovery-ar.md). Eleventh domestic research batch: Arabian wolf, falconry and Al Sadu; database integration test extension remains incomplete.

[Saudi settlement and population — XXXII-E22](docs/inception/h3-settlement-population-discovery-ar.md). Twelfth domestic research batch: Baljurashi, census methodology, and historical Hejaz residence; integration verification remains incomplete.

[Saudi scope-v3 domestic sample completion — XXXII-E23](docs/inception/h3-domestic-v3-completion-ar.md). Thirteenth domestic research batch: Khawlani coffee, raised coral terraces and Al Wajh maritime history; 39 recorded domestic topics pending exact-head CI, with explicit integration gap.

[Domestic completion review — XXXII-E24](docs/inception/h3-domestic-completion-review-ar.md). Frozen E17/E23 comparison, five remaining child definitions, static inventory of 30 declared integration cases and nine missing cases; retain scope v3 pending verification.

[Foundation consolidation review — XXXII-E25](docs/inception/h3-consolidation-review-ar.md). Read-only consolidation snapshot, review route to main, independent legacy branch, unresolved nine integration cases and owner decision requirements. No merge or publication authorized.

[Architecture and acceptance review — XXXII-E26](docs/inception/architecture-acceptance-review-e26-ar.md). Traceability against inception v1.2, A01–A22 evidence and limitations, measured isolated A13 benchmark, publication-policy reconciliation and consolidation CI trigger gap. Review-only; no phase closure.

### تحديث الموسوعة — recorded enrichment

بعد بناء صورة الإدارة وبدء قاعدة البيانات وإصدارها الأول، يمكن معاينة الإثراءات المسجلة دون اتصال بقاعدة البيانات:

```sh
docker compose run --rm -T --no-deps ops enrich
# Stage against the actual active release UUID (not a publication):
docker compose run --rm -T --no-deps ops enrich --release ACTIVE_RELEASE_UUID
```

الأمر الثاني يجهز المقالات الـ39 السعودية والمقالين المرتبطين خارج المملكة في معاملة واحدة. يحافظ على الأصل والإصدار العام ويرفض التعارض مع نسخة قائمة أو تغير الأصل؛ لا ينشر تلقائيًا. لا يلزم تكرار أمر منفصل لكل مقال. هذه آلية تشغيل للإثراءات المسجلة، وليست خدمة بحث شبكي ذاتية مستمرة. اختبار التشغيل في CI يستخدم قاعدة مؤقتة معزولة فقط.

### إصدار الإثراءات بعد تجهيزها

من أدوات الإدارة المعزولة، وبعد تشغيل أمر `ops enrich --release` على الإصدار النشط، ينشئ المشغّل بيان التحديث ثم يستخدم خدمة النشر المخولة ذاتها. لا يكتب محرك البحث مباشرة إلى الإصدار العام.

```sh
docker compose run --rm -T --no-deps ops propose-enrichment-release --expected-current ACTIVE_RELEASE_UUID > enrichment-proposal.json
sha256sum enrichment-proposal.json
# Authorized operator supplies the exact file digest and a new release UUID:
docker compose run --rm -T --no-deps ops publish-enrichment-release --expected-current ACTIVE_RELEASE_UUID --release NEW_RELEASE_UUID --manifest-sha256 PROPOSAL_SHA256 < enrichment-proposal.json
```

يحفظ البيان نسخ المقالات المستبدلة والإضافات ويثبت بصمة المحتوى المتوقع، مع إبقاء جميع الأعضاء غير المعدّلين وإتاحة الإصدار السابق وفق ضوابط السحب. يرفض تغير الإصدار أو البيانات، ولا يضيف شرط اكتمال المراجعة أو المصادر. لا يتضمن الأمر بحثًا جديدًا ولا نشرًا تلقائيًا؛ اختبار الدورة في بيئة مؤقتة فقط.


### دورة الاكتشاف الشبكي المستمرة (مصادر ببليوغرافية مرشحة)

تشغّل أداة البحث المستقلة من بيئة بحث لا تحمل أسرار قاعدة بيانات النشر، بعد تثبيت متطلبات H3 القائمة. تستخدم سجل SQLite خارجيًا دائمًا، لا مجلدًا مؤقتًا أو مشتركًا مع الجمهور. لا تضف السجل إلى Git.

```sh
python -m pipelines.live_discovery --journal /path/to/private/discovery.sqlite
python -m pipelines.live_discovery --journal /path/to/private/discovery.sqlite --execute --limit 3 --rows 5
```

المعاينة افتراضية؛ التنفيذ الصريح يبحث عن بيانات ببليوغرافية مرشحة عبر Crossref فقط، ضمن الموضوعات المصرح بها في النسخة النشطة من سجل النطاق. تُستبعد الاستعلامات المسجلة محليًا وخارجيًا والطلبات المحجوزة مسبقًا. تحفظ الأداة حالة الطلب وبصمة استجابة المزود والنتائج المرشحة؛ الفشل أو غياب النتائج لا يعني غياب الأدلة. تحفظ الحجوزات غير المكتملة للمراجعة ولا تعاد تلقائيًا. يمكن للمشغّل استدعاء الأمر دوريًا من مجدول النظام باستخدام السجل نفسه. لا يوجد مجدول مفعّل في المستودع أو نشر آلي أو استخراج للحقائق أو ترقية للتغطية. يتطلب أي توسيع لنطاق الموضوعات إصدارًا جديدًا وفق عقد النطاق الحالي.


### إثراء الخريطة أولًا — Map-first

```sh
python -m pipelines.map_first_growth --resolution 4 --limit 12
```

يجرد الأمر الخلايا ذات مراجع دليل التجمعات السعودية والتي لا تحتوي على معلم مقال، ويقترح مهام بحث مكانية مستقلة عن المقالات الحالية. لا يحول دليل التجمعات إلى قناع حدود المملكة، ولا يدعي غياب المعرفة في الخلايا. المرشحات ليست إذنًا للبحث الشبكي أو النشر؛ لم يُعدّل عقد النطاق النشط. الترتيب الحتمي بمعرف الخلية وتناوب التعاريف تجربة أولية وليس ترتيبًا مقاسًا للقيمة المعرفية.

تُرجع بطاقة H3 من الإصدار المحدد أيضًا نقاط دليل المواضع والتجمعات والبراكين والمعالم الجيولوجية، بأدوار مرجعية مستقلة عن المقالات والحقبة. لا تنقل المعالم إلى سنة تاريخية ولا تنقل قياسات الخلايا الموروثة إلى H3. لا تُستنتج تغطية الجزيرة العربية أو اليابسة والبحر من هذه النتائج. هذا تطوير لعرض المعرفة المتاحة والتخطيط لاكتشاف المعرفة الجديدة، وليس نشرًا إنتاجيًا.
