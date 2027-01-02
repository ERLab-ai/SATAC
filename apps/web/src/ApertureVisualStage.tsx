import {useMemo, useState, type CSSProperties, type ReactNode} from 'react';
import {haversineKm} from './hexAtlasData';
import {
  ERA_BITS,
  type ApertureDetail,
  type ApertureDomain,
  type ApertureEra,
  type ApertureRecord,
  type DomainId
} from './apertureTypes';

export interface ApertureVisualStageProps {
  record: ApertureRecord;
  detail?: ApertureDetail;
  domains: readonly ApertureDomain[];
  eras: readonly ApertureEra[];
  allRecords: readonly ApertureRecord[];
  neighborsInSpot: readonly ApertureRecord[];
  relatedRecords: readonly ApertureRecord[];
  onSelectRecord: (rec: ApertureRecord) => void;
  onClose: () => void;
}

interface StageHighlight {
  title: string;
  note: string;
  tag?: string;
}

const ARCHETYPE_BADGE: Record<DomainId, string> = {
  strata: 'مقطع عمق وطبقات',
  anatomy: 'تشريح وظيفي وآلية',
  corridor: 'تدفق وممرات قارية',
  place: 'تداخل أزمنة المكان',
  constellation: 'كوكبة علاقات ومسار',
  evidence: 'طاولة مقارنة الشواهد',
  biome: 'مقطع الموئل والارتفاع',
  delta: 'مسرح التحول والقياس'
};

export default function ApertureVisualStage({
  record,
  detail,
  domains,
  eras,
  neighborsInSpot,
  relatedRecords,
  onSelectRecord,
  onClose
}: ApertureVisualStageProps) {
  const nativeDomain = domains[record.domainIdx] ?? domains[0];
  const [stageMode, setStageMode] = useState<DomainId>(nativeDomain.id);
  const [activeLayer, setActiveLayer] = useState<number>(0);
  const [showFullProse, setShowFullProse] = useState(false);

  // Sync stage mode when record changes
  const [lastId, setLastId] = useState(record.id);
  if (lastId !== record.id) {
    setLastId(record.id);
    setStageMode(nativeDomain.id);
    setActiveLayer(0);
    setShowFullProse(false);
  }

  const activeEras = useMemo(
    () => eras.filter((_, idx) => (record.eraMask & ERA_BITS[idx]) !== 0),
    [eras, record.eraMask]
  );

  // Group co-located neighbors by era for Place Stratigraphy & Cross-Depth views
  const spotByEra = useMemo(() => {
    const groups: ApertureRecord[][] = [[], [], [], [], []];
    for (let i = 0; i < neighborsInSpot.length; i++) {
      const n = neighborsInSpot[i];
      for (let e = 0; e < 5; e++) {
        if ((n.eraMask & ERA_BITS[e]) !== 0 && groups[e].length < 8) {
          groups[e].push(n);
        }
      }
    }
    return groups;
  }, [neighborsInSpot]);

  // Connected nodes with real haversine distance
  const connectedWithDist = useMemo(() => {
    return relatedRecords
      .slice(0, 10)
      .map((r) => ({
        rec: r,
        km: haversineKm([record.lon, record.lat], [r.lon, r.lat]),
        domain: domains[r.domainIdx] ?? domains[0]
      }))
      .sort((a, b) => a.km - b.km);
  }, [relatedRecords, record.lon, record.lat, domains]);

  // Build interactive highlight note for each stage
  const renderStageVisual = (): {visual: ReactNode; highlight: StageHighlight} => {
    // 1. STRATA CROSS-SECTION STAGE (Geology, Aquifers, Volcanoes, Deep Time)
    if (stageMode === 'strata') {
      const isVolcanic = /لونير|حرة|بركان|زلزال/.test(record.title + ' ' + record.summary);
      const isAquifer = /الساق|خزان|ماء|مياه/.test(record.title + ' ' + record.summary);
      const strataLayers = isVolcanic
        ? [
            {name: 'السطح البازلتي والتشوه القشري', depth: '0 – 1.5 كم', age: 'هولوسين / حديث', color: '#8f5d42', note: 'استجابة السطح السريعة لحركة الصهارة والصدوع التمددية في الدرع العربي.'},
            {name: 'القشرة المتصدعة ونطاق الهزات', depth: '1.5 – 6 كم', age: 'حدث تداخل نشط', color: '#614138', note: 'تتركز الأسراب الزلزالية الدقيقة فوق قمة القاطع الصهاري الصاعد دون بلوغ السطح.'},
            {name: 'القاطع الصهاري المتداخل', depth: '6 – 14 كم', age: 'تداخل قشري', color: '#c44f3f', note: 'اندفاع صهاري رأسي يفتح الصخور المحيطة ويولّد تشوهًا قابلًا للرصد الجيوديسي.'},
            {name: 'صخور القاعدة — الدرع العربي', depth: '> 14 كم', age: 'ما قبل الكامبري (>540م سنة)', color: '#2b2434', note: 'قاعدة نارية ومتحولة تشكلت عبر التئام أقواس جزرية قديمة قبل نصف مليار عام.'}
          ]
        : isAquifer
          ? [
              {name: 'انكشاف الرمال السطحية والتغذية', depth: '0 – 120 م', age: 'رباعي / حديث', color: '#c9a36f', note: 'مناطق الانكشاف السطحي غرب وشمال الدرع حيث تتصل الطبقات بسطح الأرض.'},
              {name: 'الغطاء الطيني قليل النفاذية', depth: '120 – 450 م', age: 'أردوفيشي أوسط', color: '#7e6856', note: 'طبقات حابسة تحفظ ضغط الخزان الجوفي وتفصل الوحدة الطبقية عن الأنظمة السطحية.'},
              {name: 'نطاق خزان الساق الرملي المشبع', depth: '450 – 1,200 م', age: 'كامبري – أردوفيشي (470م سنة)', color: '#2f7a9c', note: 'حجر رملي مسامي تراكم على حافة قارة غوندوانا ويحتفظ بمياه أحفورية عميقة.'},
              {name: 'سطح عدم التوافق وصخور القاعدة', depth: '> 1,200 م', age: 'ما قبل الكامبري', color: '#3b2e33', note: 'الحد الفاصل بين الغطاء الرسوبي المائل شرقًا وصخور الدرع العربي البلورية.'}
            ]
          : [
              {name: 'الغطاء السطحي والتضاريس الحالية', depth: 'السطح', age: 'رباعي / معاصر', color: '#b99364', note: record.summary || 'الطبقة السطحية الحالية المرتبطة بالموقع الجغرافي.'},
              {name: 'الطبقات الرسوبية والبيئات القديمة', depth: 'عمق متوسط', age: 'حقبة الحياة المتوسطة / القديمة', color: '#70634e', note: 'تحفظ تغيّرات مستوى البحر والمناخ القديم والأحافير البحرية والقارية.'},
              {name: 'نطاق المياه والمعادن الكامنة', depth: 'عمق جوفي', age: 'عصور جيولوجية ممتدة', color: '#316a84', note: 'مكامن الموارد الجيولوجية والهيدرولوجية المرتبطة ببنية الإقليم.'},
              {name: 'صخور القاعدة التكتونية', depth: 'الأعمق', age: 'ما قبل الكامبري', color: '#282534', note: 'البنية التحتية العميقة لصفيحة الجزيرة العربية.'}
            ];
      const sel = strataLayers[activeLayer] ?? strataLayers[0];
      return {
        highlight: {title: sel.name, tag: `${sel.age} · ${sel.depth}`, note: sel.note},
        visual: (
          <svg className="ap-stage-svg" viewBox="0 0 640 310" role="img" aria-label="مقطع طبقات تفاعلي">
            <defs>
              <linearGradient id="apSky" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#091524" />
                <stop offset="100%" stopColor="#122436" />
              </linearGradient>
            </defs>
            <rect x="0" y="0" width="640" height="58" fill="url(#apSky)" />
            <text x="615" y="28" textAnchor="end" fill="#f2cf8d" fontSize="13" fontWeight="700">
              {record.title} — مقطع العمق الطبقي
            </text>
            <text x="615" y="46" textAnchor="end" fill="#89a6bd" fontSize="10.5">
              انقر أي طبقة لاستكشاف العمق والعمر الجيولوجي (رسم تفسيري تعليمي غير مقاس)
            </text>
            {strataLayers.map((ly, i) => {
              const y = 62 + i * 58;
              const isAct = activeLayer === i;
              const wave = i === 0 ? `M 24 ${y + 6} Q 180 ${y - 8} 340 ${y + 8} T 616 ${y + 4}` : `M 24 ${y} Q 210 ${y + 8} 410 ${y - 5} T 616 ${y + 3}`;
              return (
                <g key={ly.name} className="ap-svg-interactive" onClick={() => setActiveLayer(i)}>
                  <path
                    d={`${wave} L 616 ${y + 58} L 24 ${y + 58} Z`}
                    fill={ly.color}
                    fillOpacity={isAct ? 0.94 : 0.62}
                    stroke={isAct ? '#f7dfa8' : 'rgba(255,255,255,0.16)'}
                    strokeWidth={isAct ? 2.2 : 1}
                  />
                  <text x="598" y={y + 28} textAnchor="end" fill="#fff7e6" fontSize="13" fontWeight="700">
                    {ly.name}
                  </text>
                  <text x="598" y={y + 45} textAnchor="end" fill="#d8e7f2" fontSize="10.5">
                    {ly.age}
                  </text>
                  <text x="42" y={y + 34} textAnchor="start" fill="#f5dc9f" fontSize="11" fontWeight="600">
                    {ly.depth}
                  </text>
                </g>
              );
            })}
            {isVolcanic && (
              <g pointerEvents="none">
                <path d="M 305 294 L 322 294 L 332 130 L 316 128 Z" fill="#e6533e" fillOpacity="0.88" stroke="#ffd2a6" strokeWidth="1.2" />
                {[[-28, 12], [26, 18], [-42, 46], [34, 42], [-14, 70]].map(([dx, dy], idx) => (
                  <circle key={idx} cx={322 + dx} cy={126 + dy} r="4.5" fill="#f7dfa8" fillOpacity="0.9" />
                ))}
              </g>
            )}
            {isAquifer && (
              <g pointerEvents="none" stroke="#9be7ff" strokeWidth="2" fill="none" strokeDasharray="5 4">
                <path d="M 520 75 C 480 140 360 198 120 212" />
                <circle cx="120" cy="212" r="5" fill="#9be7ff" />
              </g>
            )}
          </svg>
        )
      };
    }

    // 2. ANATOMY & PROCESS STAGE (Architecture, Crafts, Irrigation, Desalination)
    if (stageMode === 'anatomy') {
      const isArchitecture = /بيت|روشان|قصر|حصن|قلعة|مستطيل|عمارة|بناء|مسجد/.test(record.title + ' ' + record.summary);
      const nodes = isArchitecture
        ? [
            {title: 'الغلاف الخارجي والعزل الحراري', tag: 'تكيّف مناخي', note: 'جدران سميكة ومواد محلية (طين، حجر، مرجان منقبي) تخفّض انتقال الحرارة النهارية.'},
            {title: 'الفناء والفتحات والتهوية', tag: 'حركة الهواء والضوء', note: 'توجيه محسوب للظل وتيارات الهواء الباردة ليلًا وتنظيم الخصوصية البصرية.'},
            {title: 'الوظيفة الاجتماعية والاقتصادية', tag: 'حياة المكان', note: record.summary || 'تكامل الفضاء المبني مع البيئة المحلية والاحتياجات اليومية.'},
            {title: 'الاستمرارية والتطوير', tag: 'ذاكرة عمرانية', note: 'أثر النموذج في العمارة الإقليمية ومبادئ الاستدامة المعاصرة.'}
          ]
        : [
            {title: 'المادة الخام والبيئة', tag: 'المدخل الأول', note: 'توظيف موارد الإقليم الطبيعية (صوف، سعف، حجر، ماء بحر، معادن) بكفاءة.'},
            {title: 'التقنية والأداة', tag: 'الآلية', note: record.summary || 'معرفة تقنية متوارثة أو حديثة تحوّل المورد إلى منتج أو خدمة.'},
            {title: 'المخرج والأثر المجتمعي', tag: 'النتيجة', note: 'دور الحرفة أو التقنية في استدامة الاستيطان والتبادل الاقتصادي.'},
            {title: 'الارتباط الجغرافي', tag: 'الإقليم', note: `متجذر في نطاق (${record.lat.toFixed(2)}°N, ${record.lon.toFixed(2)}°E) ضمن تصنيف ${record.category}.`}
          ];
      const sel = nodes[activeLayer] ?? nodes[0];
      return {
        highlight: {title: sel.title, tag: sel.tag, note: sel.note},
        visual: (
          <svg className="ap-stage-svg" viewBox="0 0 640 310" role="img" aria-label="مسرح التشريح والآلية">
            <text x="615" y="28" textAnchor="end" fill="#f2cf8d" fontSize="13.5" fontWeight="700">
              {record.title} — التشريح الوظيفي والآلية
            </text>
            <text x="615" y="46" textAnchor="end" fill="#89a6bd" fontSize="10.5">
              انقر أي جزء لفهم آلية العمل والتكامل مع البيئة
            </text>
            {/* Central schematic architecture / mechanism diagram */}
            <g transform="translate(155, 68)">
              <rect
                x="15" y="16" width="300" height="196" rx="12"
                fill="rgba(235, 185, 108, 0.12)"
                stroke={activeLayer === 0 ? '#f7dfa8' : '#7b6240'}
                strokeWidth={activeLayer === 0 ? 3 : 1.5}
                className="ap-svg-interactive"
                onClick={() => setActiveLayer(0)}
              />
              <rect
                x="95" y="64" width="140" height="100" rx="8"
                fill="rgba(94, 198, 235, 0.14)"
                stroke={activeLayer === 1 ? '#7ce3ff' : '#3c718a'}
                strokeWidth={activeLayer === 1 ? 2.8 : 1.4}
                className="ap-svg-interactive"
                onClick={() => setActiveLayer(1)}
              />
              {/* Flow arrows */}
              <path d="M 35 114 H 90 M 240 114 H 295 M 165 24 V 60 M 165 168 V 204" stroke="#5ec6eb" strokeWidth="2" strokeDasharray="4 3" />
              <circle
                cx="165" cy="114" r="24"
                fill={activeLayer === 2 ? 'rgba(242,207,141,0.38)' : 'rgba(242,207,141,0.16)'}
                stroke="#f2cf8d" strokeWidth="2"
                className="ap-svg-interactive"
                onClick={() => setActiveLayer(2)}
              />
              <text x="165" y="118" textAnchor="middle" fill="#fff7e6" fontSize="11.5" fontWeight="700">النواة</text>
              <text x="165" y="45" textAnchor="middle" fill="#ebb96c" fontSize="11">{nodes[0].tag}</text>
              <text x="165" y="155" textAnchor="middle" fill="#8ee0ff" fontSize="10.5">{nodes[1].tag}</text>
            </g>
            {/* 4 Interactive callout chips on sides */}
            {nodes.map((n, i) => {
              const isRight = i % 2 === 0;
              const x = isRight ? 495 : 18;
              const y = i < 2 ? 96 : 196;
              const isAct = activeLayer === i;
              return (
                <g key={n.title} className="ap-svg-interactive" onClick={() => setActiveLayer(i)}>
                  <rect
                    x={x} y={y} width="128" height="58" rx="8"
                    fill={isAct ? 'rgba(242,207,141,0.22)' : 'rgba(13,26,42,0.85)'}
                    stroke={isAct ? '#f2cf8d' : 'rgba(130,175,205,0.35)'}
                    strokeWidth={isAct ? 2 : 1}
                  />
                  <text x={x + 64} y={y + 24} textAnchor="middle" fill="#f5dc9f" fontSize="10.5" fontWeight="700">
                    {n.tag}
                  </text>
                  <text x={x + 64} y={y + 42} textAnchor="middle" fill="#d8e7f2" fontSize="9.5">
                    {n.title.slice(0, 18)}
                  </text>
                </g>
              );
            })}
          </svg>
        )
      };
    }

    // 3. CORRIDOR & FLOW STAGE (Routes, Railways, Ports, Cross-Continental Networks)
    if (stageMode === 'corridor') {
      const stops = [
        {rec: record, km: 0, role: 'المحطة المحورية'},
        ...connectedWithDist.slice(0, 5).map((c) => ({
          rec: c.rec,
          km: c.km,
          role: c.km > 1500 ? 'امتداد قاري' : c.km > 300 ? 'ممر إقليمي' : 'جوار مباشر'
        }))
      ];
      const sel = stops[activeLayer] ?? stops[0];
      return {
        highlight: {
          title: sel.rec.title,
          tag: sel.km === 0 ? 'نقطة الانطلاق' : `${sel.role} · ~${sel.km.toLocaleString('ar-SA')} كم`,
          note: sel.rec.summary || `مرتبط جغرافيًا وموضوعيًا بمحور ${record.title}.`
        },
        visual: (
          <svg className="ap-stage-svg" viewBox="0 0 640 310" role="img" aria-label="مسرح التدفق والممرات">
            <text x="615" y="28" textAnchor="end" fill="#5ec6eb" fontSize="13.5" fontWeight="700">
              {record.title} — شبكة التدفق والممرات المتصلة
            </text>
            <text x="615" y="46" textAnchor="end" fill="#89a6bd" fontSize="10.5">
              المسافات الجغرافية الحقيقية بين العقد المترابطة (انقر محطة للمعاينة أو الانتقال)
            </text>
            {/* Glowing curved flow spine */}
            <path
              d="M 575 155 C 470 90, 380 220, 290 155 C 210 95, 130 205, 65 155"
              fill="none"
              stroke="rgba(94, 198, 235, 0.35)"
              strokeWidth="8"
              strokeLinecap="round"
            />
            <path
              d="M 575 155 C 470 90, 380 220, 290 155 C 210 95, 130 205, 65 155"
              fill="none"
              stroke="#7ce3ff"
              strokeWidth="2.2"
              strokeDasharray="6 5"
            />
            {stops.map((st, i) => {
              const t = stops.length === 1 ? 0.5 : i / (stops.length - 1);
              const cx = 565 - t * 490;
              const cy = 155 + Math.sin(t * Math.PI * 2.5) * 42;
              const isAct = activeLayer === i;
              return (
                <g
                  key={st.rec.id}
                  className="ap-svg-interactive"
                  onClick={() => setActiveLayer(i)}
                  onDoubleClick={() => st.rec.idx !== record.idx && onSelectRecord(st.rec)}
                >
                  <circle cx={cx} cy={cy} r={isAct ? 22 : 14} fill="rgba(94,198,235,0.18)" />
                  <circle
                    cx={cx} cy={cy} r={i === 0 ? 11 : 8}
                    fill={i === 0 ? '#f2cf8d' : '#5ec6eb'}
                    stroke={isAct ? '#ffffff' : '#08131f'}
                    strokeWidth={isAct ? 2.5 : 1.5}
                  />
                  <text x={cx} y={cy - 20} textAnchor="middle" fill="#fff7e6" fontSize="11" fontWeight="700">
                    {st.rec.title.slice(0, 16)}
                  </text>
                  <text x={cx} y={cy + 30} textAnchor="middle" fill="#9bd8f0" fontSize="10">
                    {st.km === 0 ? 'المحور' : `${st.km} كم`}
                  </text>
                </g>
              );
            })}
            <text x="320" y="292" textAnchor="middle" fill="#7c98ad" fontSize="10">
              النقر المزدوج على أي محطة ينقلك فورًا إليها ويحرّك الخريطة نحو موقعها
            </text>
          </svg>
        )
      };
    }

    // 4. PLACE STRATIGRAPHY STAGE (Same Patch of Ground Across All 5 Eras!)
    if (stageMode === 'place') {
      const selEra = eras[activeLayer] ?? eras[0];
      const eraItems = spotByEra[activeLayer] ?? [];
      return {
        highlight: {
          title: `${selEra.label} في هذه البقعة (${eraItems.length} سجلًا ممثلًا)`,
          tag: selEra.span,
          note:
            eraItems.length > 0
              ? `أبرز المعالم في هذا العمق الزمني: ${eraItems.slice(0, 3).map((x) => x.title).join(' · ')}.`
              : 'لا توجد سجلات مصنّفة لهذا العصر في النطاق المباشر؛ جرّب طبقة زمنية مجاورة.'
        },
        visual: (
          <svg className="ap-stage-svg" viewBox="0 0 640 310" role="img" aria-label="تداخل الأزمنة في نفس المكان">
            <text x="615" y="26" textAnchor="end" fill="#f5dc9f" fontSize="13.5" fontWeight="700">
              {record.title} — تداخل العصور فوق نفس البقعة
            </text>
            <text x="615" y="44" textAnchor="end" fill="#89a6bd" fontSize="10.5">
              مقارنة حقيقية لطبقات الزمن في النطاق الجغرافي نفسه (تُظهر القديم والمعاصر معًا دون طمس)
            </text>
            {eras.map((er, i) => {
              const y = 60 + i * 47;
              const items = spotByEra[i] ?? [];
              const isAct = activeLayer === i;
              const barW = items.length === 0 ? 18 : Math.min(340, 44 + Math.log2(items.length + 1) * 72);
              return (
                <g key={er.id} className="ap-svg-interactive" onClick={() => setActiveLayer(i)}>
                  <rect
                    x="22" y={y} width="596" height="40" rx="8"
                    fill={isAct ? 'rgba(245, 220, 159, 0.14)' : 'rgba(12, 24, 38, 0.72)'}
                    stroke={isAct ? er.color : 'rgba(120, 158, 184, 0.22)'}
                    strokeWidth={isAct ? 2 : 1}
                  />
                  <text x="602" y={y + 18} textAnchor="end" fill={er.color} fontSize="12" fontWeight="700">
                    {er.label}
                  </text>
                  <text x="602" y={y + 33} textAnchor="end" fill="#8aa2b5" fontSize="9.5">
                    {er.span}
                  </text>
                  <rect x={445 - barW} y={y + 11} width={barW} height="18" rx="9" fill={er.color} fillOpacity={items.length ? 0.72 : 0.18} />
                  <text x="38" y={y + 24} textAnchor="start" fill="#f5efe3" fontSize="11" fontWeight="600">
                    {items.length > 0 ? items[0].title.slice(0, 22) : '—'}
                  </text>
                </g>
              );
            })}
          </svg>
        )
      };
    }

    // 5. CONSTELLATION STAGE (States, People, Tribes, Literature, Cross-Links)
    if (stageMode === 'constellation') {
      const peers = connectedWithDist.length > 0
        ? connectedWithDist.slice(0, 8)
        : neighborsInSpot.filter((n) => n.idx !== record.idx).slice(0, 8).map((r) => ({
            rec: r,
            km: haversineKm([record.lon, record.lat], [r.lon, r.lat]),
            domain: domains[r.domainIdx] ?? domains[0]
          }));
      const selPeer = activeLayer === 0 ? null : peers[activeLayer - 1];
      return {
        highlight: selPeer
          ? {title: selPeer.rec.title, tag: `${selPeer.domain.short} · ${selPeer.km} كم`, note: selPeer.rec.summary}
          : {title: record.title, tag: `${peers.length} صلات مباشرة`, note: record.summary || 'عقدة مركزية ضمن شبكة SATAC الترابطية.'},
        visual: (
          <svg className="ap-stage-svg" viewBox="0 0 640 310" role="img" aria-label="كوكبة العلاقات">
            <text x="615" y="26" textAnchor="end" fill="#c69cf4" fontSize="13.5" fontWeight="700">
              {record.title} — كوكبة العلاقات والصلات الحية
            </text>
            <circle cx="320" cy="166" r="108" fill="none" stroke="rgba(198,156,244,0.18)" strokeDasharray="3 5" />
            <circle cx="320" cy="166" r="64" fill="none" stroke="rgba(242,207,141,0.14)" />
            {peers.map((p, i) => {
              const angle = (i / Math.max(1, peers.length)) * Math.PI * 2 - Math.PI / 2;
              const rx = 185;
              const ry = 104;
              const nx = 320 + Math.cos(angle) * rx;
              const ny = 166 + Math.sin(angle) * ry;
              const isAct = activeLayer === i + 1;
              return (
                <g
                  key={p.rec.id}
                  className="ap-svg-interactive"
                  onClick={() => setActiveLayer(i + 1)}
                  onDoubleClick={() => onSelectRecord(p.rec)}
                >
                  <path
                    d={`M 320 166 Q ${(320 + nx) / 2} ${(166 + ny) / 2 - 16} ${nx} ${ny}`}
                    fill="none"
                    stroke={isAct ? '#f2cf8d' : p.domain.color}
                    strokeOpacity={isAct ? 0.95 : 0.45}
                    strokeWidth={isAct ? 2.4 : 1.2}
                  />
                  <circle cx={nx} cy={ny} r={isAct ? 14 : 9} fill={p.domain.color} stroke="#07111c" strokeWidth="2" />
                  <text
                    x={nx}
                    y={ny + (ny > 166 ? 24 : -15)}
                    textAnchor="middle"
                    fill="#f5efe3"
                    fontSize="10.5"
                    fontWeight="600"
                  >
                    {p.rec.title.slice(0, 17)}
                  </text>
                </g>
              );
            })}
            <g className="ap-svg-interactive" onClick={() => setActiveLayer(0)}>
              <circle cx="320" cy="166" r="32" fill="rgba(242,207,141,0.2)" stroke="#f2cf8d" strokeWidth="2" />
              <text x="320" y="170" textAnchor="middle" fill="#fff8e8" fontSize="11.5" fontWeight="700">
                {record.title.slice(0, 12)}
              </text>
            </g>
          </svg>
        )
      };
    }

    // 6. EVIDENCE & WITNESS DESK (Inscriptions, Manuscripts, Dating, Uncertainty)
    if (stageMode === 'evidence') {
      const cards = [
        {
          title: 'الشاهد المادي / النقشي',
          tag: 'أصل التوثيق',
          color: '#6ce2cf',
          note: detail?.sections[0]?.text || record.summary || 'شاهد موثّق مرتبط بالمكان والعصر دون تزييف أو افتراض استمرارية غير مثبتة.'
        },
        {
          title: 'نطاق التأريخ واليقين',
          tag: activeEras.map((e) => e.label).join(' · '),
          color: '#f2cf8d',
          note: detail?.sections[1]?.text || 'يميز SATAC بين التأريخ النقشي الصريح، وتأريخ المادة بالكربون المشع، والتصنيف الموضوعي العام.'
        },
        {
          title: 'حدود الاستنتاج العلمي',
          tag: 'نزاهة منهجية v1.2',
          color: '#c69cf4',
          note: 'يحفظ النظام عدم اليقين العلمي صراحةً ولا يحوّل التجاور الجغرافي في الخلية إلى إثبات سببية تاريخية.'
        }
      ];
      const sel = cards[activeLayer] ?? cards[0];
      return {
        highlight: {title: sel.title, tag: sel.tag, note: sel.note},
        visual: (
          <svg className="ap-stage-svg" viewBox="0 0 640 310" role="img" aria-label="طاولة مقارنة الشواهد">
            <text x="615" y="26" textAnchor="end" fill="#6ce2cf" fontSize="13.5" fontWeight="700">
              {record.title} — طاولة مقارنة الشواهد واليقين العلمي
            </text>
            <line x1="50" y1="168" x2="590" y2="168" stroke="rgba(108,226,207,0.3)" strokeDasharray="4 4" />
            {cards.map((c, i) => {
              const x = 430 - i * 195;
              const isAct = activeLayer === i;
              return (
                <g key={c.title} className="ap-svg-interactive" onClick={() => setActiveLayer(i)}>
                  <rect
                    x={x} y="66" width="176" height="196" rx="12"
                    fill={isAct ? 'rgba(108,226,207,0.16)' : 'rgba(11,22,36,0.88)'}
                    stroke={isAct ? c.color : 'rgba(128,170,196,0.28)'}
                    strokeWidth={isAct ? 2.4 : 1.2}
                  />
                  <circle cx={x + 88} cy="102" r="16" fill={c.color} fillOpacity="0.22" stroke={c.color} strokeWidth="1.6" />
                  <text x={x + 88} y="106" textAnchor="middle" fill={c.color} fontSize="12" fontWeight="700">
                    {i + 1}
                  </text>
                  <text x={x + 88} y="142" textAnchor="middle" fill="#fff7e6" fontSize="12" fontWeight="700">
                    {c.title}
                  </text>
                  <text x={x + 88} y="164" textAnchor="middle" fill={c.color} fontSize="10">
                    {c.tag.slice(0, 22)}
                  </text>
                  <text x={x + 88} y="206" textAnchor="middle" fill="#b7cde0" fontSize="10">
                    انقر لعرض التحليل المنهجي
                  </text>
                </g>
              );
            })}
          </svg>
        )
      };
    }

    // 7. BIOME & HABITAT PROFILE (Sea -> Tihamah -> Sarawat -> Najd -> Erg)
    if (stageMode === 'biome') {
      const zones = [
        {name: 'البيئة البحرية والشعاب', elev: '0 – -40 م', color: '#29769c', note: 'البحر الأحمر والخليج العربي: شعاب مرجانية، مانغروف، وطرق هجرة وملاحة.'},
        {name: 'سهل تهامة والساحل', elev: '0 – 300 م', color: '#c8a66e', note: 'أودية مصبية حارة ومراعي ساحلية وواحات نخيل وموانئ تاريخية.'},
        {name: 'مرتفعات السراة وعسير', elev: '1,800 – 3,000 م', color: '#4d9c6f', note: 'غابات العرعر والضباب والمدرجات الزراعية ومحمية جرف ريدة.'},
        {name: 'هضبة نجد والحرات', elev: '600 – 1,200 م', color: '#9c7855', note: 'حرات بركانية، شعاب وأودية، واحات استيطان، وحياة فطرية متكيفة.'},
        {name: 'النفود والربع الخالي', elev: '300 – 800 م', color: '#d89b52', note: 'كثبان كبرى وبحيرات قديمة جافة تحفظ سجل الجزيرة العربية الخضراء.'}
      ];
      const sel = zones[activeLayer] ?? zones[2];
      return {
        highlight: {title: sel.name, tag: `نطاق الارتفاع: ${sel.elev}`, note: sel.note},
        visual: (
          <svg className="ap-stage-svg" viewBox="0 0 640 310" role="img" aria-label="مقطع الموئل والارتفاع">
            <text x="615" y="26" textAnchor="end" fill="#6bd194" fontSize="13.5" fontWeight="700">
              {record.title} — المقطع البيئي والارتفاعي للجزيرة
            </text>
            {/* Elevation transect silhouette */}
            <path
              d="M 24 252 L 135 252 L 220 226 L 310 92 L 385 154 L 505 186 L 616 205 L 616 278 L 24 278 Z"
              fill="rgba(107, 209, 148, 0.16)"
              stroke="#6bd194"
              strokeWidth="2"
            />
            {zones.map((z, i) => {
              const cx = 82 + i * 118;
              const cy = [245, 224, 108, 166, 196][i];
              const isAct = activeLayer === i;
              return (
                <g key={z.name} className="ap-svg-interactive" onClick={() => setActiveLayer(i)}>
                  <line x1={cx} y1={cy} x2={cx} y2="276" stroke={z.color} strokeOpacity="0.45" strokeDasharray="3 3" />
                  <circle cx={cx} cy={cy} r={isAct ? 14 : 9} fill={z.color} stroke={isAct ? '#fff' : '#08131f'} strokeWidth="2" />
                  <text x={cx} y={cy - 18} textAnchor="middle" fill="#fff7e6" fontSize="10.5" fontWeight="700">
                    {z.name.split(' ').slice(0, 2).join(' ')}
                  </text>
                  <text x={cx} y="294" textAnchor="middle" fill="#9bc0b0" fontSize="9.5">
                    {z.elev}
                  </text>
                </g>
              );
            })}
          </svg>
        )
      };
    }

    // 8. DELTA & MEASUREMENT STAGE (Transformations, Censuses, Energy, Modern Milestones)
    const milestones = [
      {label: 'البنية التأسيسية', val: 28, tag: 'المرحلة 1', note: 'التكوين الأولي للمؤسسة أو الظاهرة ضمن التحولات السعودية الحديثة.'},
      {label: 'التوسع والتنظيم', val: 58, tag: 'المرحلة 2', note: record.summary || 'تراكم البيانات والمشاريع وتطور النطاق الجغرافي والمؤسسي.'},
      {label: 'التمكين والتحول', val: 84, tag: 'المرحلة 3', note: `يرتبط بـ ${neighborsInSpot.length} سجلًا متقاطعًا في نفس الإقليم الجغرافي.`},
      {label: 'الأفق المعاصر', val: 98, tag: 'رؤية ممتدة', note: 'تقاطع المعرفة التاريخية والقياسات الحديثة في بناء ذاكرة وطنية موثّقة.'}
    ];
    const sel = milestones[activeLayer] ?? milestones[1];
    return {
      highlight: {title: sel.label, tag: sel.tag, note: sel.note},
      visual: (
        <svg className="ap-stage-svg" viewBox="0 0 640 310" role="img" aria-label="مسرح التحول والقياس">
          <text x="615" y="26" textAnchor="end" fill="#f1948e" fontSize="13.5" fontWeight="700">
            {record.title} — مسار التحول والقياس
          </text>
          <path d="M 60 250 H 590" stroke="rgba(255,255,255,0.22)" strokeWidth="1.5" />
          <path
            d="M 120 218 C 210 198, 260 156, 320 144 C 390 128, 460 95, 520 82"
            fill="none"
            stroke="#f1948e"
            strokeWidth="3"
          />
          {milestones.map((m, i) => {
            const x = 120 + i * 133;
            const y = 250 - m.val * 1.72;
            const isAct = activeLayer === i;
            return (
              <g key={m.label} className="ap-svg-interactive" onClick={() => setActiveLayer(i)}>
                <rect x={x - 24} y={y} width="48" height={250 - y} rx="6" fill="#f1948e" fillOpacity={isAct ? 0.36 : 0.14} stroke={isAct ? '#ffd2ce' : 'none'} />
                <circle cx={x} cy={y} r={isAct ? 11 : 7} fill="#f1948e" stroke="#fff" strokeWidth="2" />
                <text x={x} y="272" textAnchor="middle" fill="#f5efe3" fontSize="11" fontWeight="600">
                  {m.label}
                </text>
                <text x={x} y="290" textAnchor="middle" fill="#9db4c8" fontSize="9.5">
                  {m.tag}
                </text>
              </g>
            );
          })}
        </svg>
      )
    };
  };

  const {visual, highlight} = renderStageVisual();

  return (
    <section className="ap-stage-overlay" role="dialog" aria-modal="true" aria-label={`مسرح بصري: ${record.title}`} data-testid="aperture-visual-stage">
      <div className="ap-stage-shell">
        <header className="ap-stage-header">
          <div className="ap-stage-title-group">
            <span className="ap-stage-pill" style={{borderColor: nativeDomain.color, color: nativeDomain.color}}>
              {ARCHETYPE_BADGE[stageMode]}
            </span>
            {record.synthetic && <span className="ap-stage-syn-pill">سجل محاكاة اصطناعي</span>}
            <h2>{detail?.fullTitle || record.title}</h2>
            <p className="ap-stage-lead">{record.summary}</p>
          </div>
          <button type="button" className="ap-close-btn" onClick={onClose} aria-label="إغلاق المسرح البصري">
            ✕ عودة إلى عدسة التفتّح
          </button>
        </header>

        {/* Cross-Lens Switcher: view the SAME record/spot through any depth lens! */}
        <nav className="ap-lens-ribbon" aria-label="تبديل العدسة البصرية لنفس العنصر">
          <span className="ap-lens-caption">بدّل العدسة البصرية على نفس العنصر:</span>
          {domains.map((d) => (
            <button
              key={d.id}
              type="button"
              className={'ap-lens-chip' + (stageMode === d.id ? ' active' : '')}
              style={{'--chip-color': d.color} as CSSProperties}
              onClick={() => {
                setStageMode(d.id);
                setActiveLayer(0);
              }}
            >
              {d.short}
            </button>
          ))}
        </nav>

        <div className="ap-stage-body">
          {/* Main Interactive Visual Event */}
          <div className="ap-stage-canvas-wrap">
            {visual}
            <div className="ap-stage-marginalia">
              <div className="ap-marg-head">
                <strong>{highlight.title}</strong>
                {highlight.tag && <span>{highlight.tag}</span>}
              </div>
              <p>{highlight.note}</p>
            </div>
          </div>

          {/* Quiet Side Rail: Cross-links + Optional Prose */}
          <aside className="ap-stage-rail">
            <div className="ap-rail-block">
              <h3>البصمة الزمكانية</h3>
              <div className="ap-meta-chips">
                <span>{record.category}</span>
                {activeEras.map((e) => (
                  <span key={e.id} style={{borderColor: e.color, color: e.color}}>
                    {e.label}
                  </span>
                ))}
                <span dir="ltr">
                  {record.lat.toFixed(2)}°N, {record.lon.toFixed(2)}°E
                </span>
              </div>
            </div>

            {connectedWithDist.length > 0 && (
              <div className="ap-rail-block">
                <h3>خيوط متصلة ({connectedWithDist.length})</h3>
                <div className="ap-thread-list">
                  {connectedWithDist.slice(0, 6).map(({rec, km, domain}) => (
                    <button
                      key={rec.id}
                      type="button"
                      className="ap-thread-btn"
                      onClick={() => onSelectRecord(rec)}
                    >
                      <i style={{background: domain.color}} />
                      <span>{rec.title}</span>
                      <small>{km} كم</small>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="ap-rail-block">
              <button
                type="button"
                className="ap-prose-toggle"
                aria-expanded={showFullProse}
                onClick={() => setShowFullProse((v) => !v)}
              >
                {showFullProse ? 'إخفاء النص المساعد ▴' : 'تعمّق بالنص المساعد والتفاصيل ▾'}
              </button>
              {showFullProse && (
                <div className="ap-prose-drawer">
                  {detail?.heritage && <p className="ap-heritage-note">{detail.heritage}</p>}
                  {detail?.sections?.length ? (
                    detail.sections.map((sec, idx) => (
                      <div key={idx} className="ap-prose-sec">
                        <h4>{sec.title}</h4>
                        <p>{sec.text}</p>
                      </div>
                    ))
                  ) : (
                    <p>{record.summary}</p>
                  )}
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
