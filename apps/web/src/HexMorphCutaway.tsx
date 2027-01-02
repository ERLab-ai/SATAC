import {useMemo, useState, type CSSProperties, type ReactNode} from 'react';
import {haversineKm} from './hexAtlasData';
import {
  ERA_BITS,
  type ApertureCluster,
  type ApertureDetail,
  type ApertureDomain,
  type ApertureEra,
  type ApertureRecord,
  type DomainId
} from './apertureTypes';

export interface DynamicStoryBeat {
  id: string;
  eraIdx: number;
  eraLabel: string;
  eraColor: string;
  domainId: DomainId;
  domainLabel: string;
  record: ApertureRecord;
  title: string;
  caption: string;
  counterValue: number;
  counterUnit: string;
  lon: number;
  lat: number;
}

export interface DynamicHexStory {
  spotLabel: string;
  totalInSpot: number;
  beats: DynamicStoryBeat[];
}

const ERA_BENCHMARK_YEAR: readonly {val: number; unit: string}[] = [
  {val: 180, unit: 'مليون سنة (عمق جيولوجي)'},
  {val: 2400, unit: 'عام قبل الحاضر'},
  {val: 950, unit: 'م (العصر الإسلامي)'},
  {val: 1744, unit: 'م (الدول السعودية)'},
  {val: 1974, unit: 'م (التحول المعاصر)'}
];

function cleanShort(text: string, max: number): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= max) return cleaned.replace(/[:،\-—]+$/, '').trim();
  const cut = cleaned.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  const base = lastSpace > Math.floor(max * 0.45) ? cut.slice(0, lastSpace) : cut;
  return base.replace(/[:،\-—]+$/, '').trim();
}

/**
 * Deterministic Dynamic GeoGlobeTales Story Director (zero LLM at read time):
 * Synthesizes a 5-to-6 beat journey combining BOTH vertical temporal strata at
 * the focal hex AND sweeping spatial hops across real linked regions in the
 * 24,408-record corpus so the golden trajectory breathes across the Peninsula.
 */
export function buildDynamicHexStory(params: {
  cluster: ApertureCluster;
  records: readonly ApertureRecord[];
  adjacency: readonly Int32Array[];
  baseRecords: readonly ApertureRecord[];
  domains: readonly ApertureDomain[];
  eras: readonly ApertureEra[];
}): DynamicHexStory {
  const {cluster, records, adjacency, baseRecords, domains, eras} = params;
  const usedIds = new Set<string>();
  const beats: DynamicStoryBeat[] = [];

  const scoreRec = (r: ApertureRecord) =>
    (r.tier === 0 ? 1000 : r.tier === 1 ? 220 : 20) +
    ((r.flags & 4) !== 0 ? 500 : 0) +
    ((r.flags & 2) !== 0 ? 280 : 0);

  // Part A: Up to 3 vertical stratigraphic beats inside this focal hex (Deep -> Ancient/Islamic -> States)
  const preferredVerticalEras = [0, 1, 3, 2, 4];
  for (let p = 0; p < preferredVerticalEras.length && beats.length < 3; p++) {
    const eraIdx = preferredVerticalEras[p];
    let best: ApertureRecord | null = null;
    let bestScore = -1;
    for (let i = 0; i < cluster.recordIndices.length; i++) {
      const r = records[cluster.recordIndices[i]];
      if (!r || usedIds.has(r.id)) continue;
      if ((r.eraMask & ERA_BITS[eraIdx]) === 0) continue;
      const sc = scoreRec(r);
      if (sc > bestScore) {
        bestScore = sc;
        best = r;
      }
    }
    if (best) {
      usedIds.add(best.id);
      const dom = domains[best.domainIdx] ?? domains[0];
      const era = eras[eraIdx] ?? eras[0];
      const bm = ERA_BENCHMARK_YEAR[eraIdx];
      beats.push({
        id: `${cluster.key}-era-${eraIdx}-${best.id}`,
        eraIdx,
        eraLabel: era.label,
        eraColor: era.color,
        domainId: dom.id,
        domainLabel: dom.short,
        record: best,
        title: best.title,
        caption: best.summary || `محطة من ${era.label} ضمن نطاق ${cluster.label}.`,
        counterValue: bm.val,
        counterUnit: bm.unit,
        lon: best.lon,
        lat: best.lat
      });
    }
  }
  // Keep vertical beats ordered chronologically from oldest -> newest
  beats.sort((a, b) => a.eraIdx - b.eraIdx);

  // Part B: Up to 3 spatially distinct connected beats across the Peninsula (real adjacency links > 90 km!)
  const spatialVisited: Array<{lon: number; lat: number}> = [{lon: cluster.lon, lat: cluster.lat}];
  const farCandidates: Array<{rec: ApertureRecord; km: number; score: number}> = [];
  const seenCand = new Set<string>();

  const collectFrom = (src: ApertureRecord) => {
    if (src.idx >= adjacency.length) return;
    const edges = adjacency[src.idx];
    for (let j = 0; j < edges.length; j++) {
      const cand = baseRecords[edges[j]];
      if (!cand || usedIds.has(cand.id) || seenCand.has(cand.id)) continue;
      if (cand.lon < 33 || cand.lon > 59 || cand.lat < 13 || cand.lat > 33) continue;
      const km = haversineKm([cluster.lon, cluster.lat], [cand.lon, cand.lat]);
      if (km >= 95 && km <= 1450) {
        seenCand.add(cand.id);
        farCandidates.push({rec: cand, km, score: scoreRec(cand) + Math.min(400, km * 0.3)});
      }
    }
  };

  for (let b = 0; b < beats.length; b++) collectFrom(beats[b].record);
  for (let i = 0; i < cluster.recordIndices.length && farCandidates.length < 36; i++) {
    const r = records[cluster.recordIndices[i]];
    if (r) collectFrom(r);
  }
  farCandidates.sort((a, b) => b.score - a.score);

  for (let i = 0; i < farCandidates.length && beats.length < 6; i++) {
    const {rec: cand, km} = farCandidates[i];
    if (spatialVisited.some((pt) => haversineKm([pt.lon, pt.lat], [cand.lon, cand.lat]) < 140)) {
      continue;
    }
    usedIds.add(cand.id);
    spatialVisited.push({lon: cand.lon, lat: cand.lat});
    const dom = domains[cand.domainIdx] ?? domains[0];
    let eIdx = 3;
    for (let k = 0; k < 5; k++) {
      if ((cand.eraMask & ERA_BITS[k]) !== 0) {
        eIdx = k;
        break;
      }
    }
    const era = eras[eIdx] ?? eras[0];
    beats.push({
      id: `${cluster.key}-link-${cand.id}`,
      eraIdx: eIdx,
      eraLabel: `امتداد متصل · ${era.label}`,
      eraColor: '#b88435',
      domainId: dom.id,
      domainLabel: dom.short,
      record: cand,
      title: `امتداد إلى ${cand.title}`,
      caption: cand.summary || `صلة معرفية موثّقة تمتد ~${km.toLocaleString('en-US')} كم من ${cluster.label}.`,
      counterValue: km,
      counterUnit: 'كم امتداد مكاني متصل',
      lon: cand.lon,
      lat: cand.lat
    });
  }

  return {
    spotLabel: cluster.label,
    totalInSpot: cluster.total,
    beats
  };
}

export interface HexMorphCutawayProps {
  record: ApertureRecord;
  detail?: ApertureDetail;
  clusterLabel: string;
  clusterTotal: number;
  domains: readonly ApertureDomain[];
  eras: readonly ApertureEra[];
  spotNeighbors: readonly ApertureRecord[];
  relatedRecords: readonly ApertureRecord[];
  peerList: readonly ApertureRecord[];
  onSelectRecord: (rec: ApertureRecord) => void;
  onStartStory?: () => void;
  onClose: () => void;
}

const ARCHETYPE_AR: Record<DomainId, string> = {
  strata: 'مقطع عمق وطبقات',
  anatomy: 'تشريح وظيفي وآلية',
  corridor: 'تدفق وممرات قارية',
  place: 'تداخل أزمنة البلاطة',
  constellation: 'شبكة علاقات وأعلام',
  evidence: 'مقارنة الشواهد واليقين',
  biome: 'مقطع الموئل والارتفاع',
  delta: 'منحنى التحول والقياس'
};

export default function HexMorphCutaway({
  record,
  detail,
  clusterLabel,
  clusterTotal,
  domains,
  eras,
  spotNeighbors,
  relatedRecords,
  peerList,
  onSelectRecord,
  onStartStory,
  onClose
}: HexMorphCutawayProps) {
  const nativeDomain = domains[record.domainIdx] ?? domains[0];
  const [lensMode, setLensMode] = useState<DomainId>(nativeDomain.id);
  const [activePart, setActivePart] = useState(0);
  const [proseOpen, setProseOpen] = useState(false);

  const [prevId, setPrevId] = useState(record.id);
  if (prevId !== record.id) {
    setPrevId(record.id);
    setLensMode(nativeDomain.id);
    setActivePart(0);
    setProseOpen(false);
  }

  const activeEras = useMemo(
    () => eras.filter((_, idx) => (record.eraMask & ERA_BITS[idx]) !== 0),
    [eras, record.eraMask]
  );

  const connected = useMemo(
    () =>
      relatedRecords
        .slice(0, 8)
        .map((r) => ({
          rec: r,
          km: haversineKm([record.lon, record.lat], [r.lon, r.lat]),
          dom: domains[r.domainIdx] ?? domains[0]
        }))
        .sort((a, b) => a.km - b.km),
    [relatedRecords, record.lon, record.lat, domains]
  );

  const spotByEra = useMemo(() => {
    const g: ApertureRecord[][] = [[], [], [], [], []];
    for (let i = 0; i < spotNeighbors.length; i++) {
      const n = spotNeighbors[i];
      for (let e = 0; e < 5; e++) {
        if ((n.eraMask & ERA_BITS[e]) !== 0 && g[e].length < 6) g[e].push(n);
      }
    }
    return g;
  }, [spotNeighbors]);

  // Warm parchment-ink SVG visual tailored to each of the 8 archetypes
  const renderWarmVisual = (): {svg: ReactNode; noteTitle: string; noteTag: string; noteBody: string} => {
    const ink = '#2b2218';
    const mutedInk = '#6a5a47';
    const gold = '#b37d2b';
    const teal = '#25677c';
    const terra = '#b85d3b';
    const green = '#3e7b58';

    if (lensMode === 'strata') {
      const isVolc = /حرة|بركان|لونير|زلزال/.test(record.title + ' ' + record.summary);
      const isWater = /الساق|خزان|ماء|مياه/.test(record.title + ' ' + record.summary);
      const layers = isVolc
        ? [
            {n: 'السطح البازلتي والتشوه', d: '0–1.5 كم', age: 'هولوسين', c: '#a67b56', t: 'استجابة السطح السريعة للتداخل الصهاري.'},
            {n: 'نطاق الهزات والصدوع', d: '1.5–6 كم', age: 'نشاط قشري', c: '#7d624d', t: 'أسراب زلزالية دقيقة فوق قمة القاطع الصهاري.'},
            {n: 'القاطع الصهاري المتداخل', d: '6–14 كم', age: 'تداخل صهاري', c: '#b84c39', t: 'صهارة صاعدة تشق القشرة دون ثوران سطحي.'},
            {n: 'صخور الدرع العربي', d: '>14 كم', age: 'ما قبل الكامبري', c: '#4c433e', t: 'قاعدة بلورية عمرها أكثر من نصف مليار عام.'}
          ]
        : isWater
          ? [
              {n: 'انكشاف الرمال والتغذية', d: '0–120 م', age: 'رباعي', c: '#d8b783', t: 'نطاق الانكشاف السطحي غرب وشمال الدرع.'},
              {n: 'الغطاء الطيني الحابس', d: '120–450 م', age: 'أردوفيشي أوسط', c: '#9e8466', t: 'طبقة قليلة النفاذية تحفظ ضغط الخزان.'},
              {n: 'خزان الساق الرملي المشبع', d: '450–1,200 م', age: '470 مليون سنة', c: '#4b8fa8', t: 'حجر رملي مسامي يحفظ مياهًا أحفورية عميقة.'},
              {n: 'صخور القاعدة البلورية', d: '>1,200 م', age: 'ما قبل الكامبري', c: '#544741', t: 'الحد الفاصل بين الغطاء الرسوبي والدرع.'}
            ]
          : [
              {n: 'السطح والتضاريس الحالية', d: 'السطح', age: 'رباعي', c: '#d9bc8c', t: record.summary || 'السطح الحالي للموقع.'},
              {n: 'الطبقات الرسوبية والأحافير', d: 'عمق متوسط', age: 'الجوراسي / القديم', c: '#a68d6b', t: 'تسجّل تقلّبات البحار القديمة والمناخ الأحفوري.'},
              {n: 'نطاق المياه والمعادن', d: 'عمق جوفي', age: 'دهور ممتدة', c: '#4f889c', t: 'مكامن الموارد الجيولوجية المرتبطة بالإقليم.'},
              {n: 'صخور القاعدة التكتونية', d: 'الأعمق', age: 'ما قبل الكامبري', c: '#524743', t: 'البنية العميقة للصفيحة العربية.'}
            ];
      const s = layers[activePart] ?? layers[0];
      return {
        noteTitle: s.n,
        noteTag: `${s.age} · ${s.d}`,
        noteBody: s.t,
        svg: (
          <svg className="hm-svg" viewBox="0 0 460 225" role="img" aria-label="مقطع عمق طبقي">
            <text x="444" y="20" textAnchor="end" fill={ink} fontSize="12" fontWeight="700">
              مقطع العمق تحت البلاطة (انقر أي طبقة)
            </text>
            {layers.map((ly, i) => {
              const y = 32 + i * 45;
              const act = activePart === i;
              return (
                <g key={ly.n} className="hm-hit" onClick={() => setActivePart(i)}>
                  <path
                    d={`M 16 ${y + 4} Q 150 ${y - 5} 280 ${y + 5} T 444 ${y + 2} L 444 ${y + 45} L 16 ${y + 45} Z`}
                    fill={ly.c}
                    fillOpacity={act ? 0.96 : 0.72}
                    stroke={act ? ink : 'rgba(43,34,24,0.28)'}
                    strokeWidth={act ? 2.2 : 1}
                  />
                  <text x="432" y={y + 23} textAnchor="end" fill={i >= 2 ? '#fff8ec' : ink} fontSize="11.5" fontWeight="700">
                    {ly.n}
                  </text>
                  <text x="432" y={y + 37} textAnchor="end" fill={i >= 2 ? '#e6dccb' : '#4a3c2d'} fontSize="9.5">
                    {ly.age}
                  </text>
                  <text x="26" y={y + 28} textAnchor="start" fill={i >= 2 ? '#f7dfa8' : '#3a2e22'} fontSize="10" fontWeight="700">
                    {ly.d}
                  </text>
                </g>
              );
            })}
          </svg>
        )
      };
    }

    if (lensMode === 'anatomy') {
      const parts = [
        {t: 'الغلاف والمادة', tag: 'تكيّف بيئي', b: 'توظيف الطين والحجر والخشب والموارد المحلية لتقليل الحرارة وحفظ الطاقة.'},
        {t: 'الضوء والهواء والماء', tag: 'آلية وظيفية', b: 'تنظيم التهوية الطبيعية والفناء الداخلي أو قنوات الري والتحلية.'},
        {t: 'الوظيفة الحياتية', tag: 'نواة التصميم', b: record.summary || 'الربط العضوي بين الشكل المعماري/الحرفي والحياة اليومية.'}
      ];
      const s = parts[activePart] ?? parts[0];
      return {
        noteTitle: s.t,
        noteTag: s.tag,
        noteBody: s.b,
        svg: (
          <svg className="hm-svg" viewBox="0 0 460 225" role="img" aria-label="تشريح وظيفي">
            <text x="444" y="20" textAnchor="end" fill={ink} fontSize="12" fontWeight="700">
              تشريح وظيفي بحبر الأطلس (انقر أي عنصر)
            </text>
            <rect
              x="76" y="38" width="308" height="164" rx="10"
              fill="#e9dcc2" stroke={activePart === 0 ? terra : ink} strokeWidth={activePart === 0 ? 3 : 1.5}
              className="hm-hit" onClick={() => setActivePart(0)}
            />
            <rect
              x="156" y="76" width="148" height="88" rx="6"
              fill="#f8f2e4" stroke={activePart === 1 ? teal : ink} strokeWidth={activePart === 1 ? 2.8 : 1.5}
              className="hm-hit" onClick={() => setActivePart(1)}
            />
            <path d="M 96 120 H 150 M 310 120 H 364 M 230 46 V 72 M 230 168 V 194" stroke={teal} strokeWidth="2" strokeDasharray="4 3" />
            <circle
              cx="230" cy="120" r="24"
              fill={activePart === 2 ? 'rgba(184,93,59,0.28)' : 'rgba(179,125,43,0.18)'}
              stroke={terra} strokeWidth="2"
              className="hm-hit" onClick={() => setActivePart(2)}
            />
            <text x="230" y="124" textAnchor="middle" fill={ink} fontSize="11" fontWeight="700">النواة</text>
            <text x="230" y="62" textAnchor="middle" fill={mutedInk} fontSize="10">{parts[0].tag}</text>
            <text x="230" y="156" textAnchor="middle" fill={teal} fontSize="10" fontWeight="600">{parts[1].tag}</text>
          </svg>
        )
      };
    }

    if (lensMode === 'corridor') {
      const stops = [
        {rec: record, km: 0},
        ...connected.slice(0, 4).map((c) => ({rec: c.rec, km: c.km}))
      ];
      const s = stops[activePart] ?? stops[0];
      return {
        noteTitle: s.rec.title,
        noteTag: s.km === 0 ? 'المحطة المحورية' : `مسافة ~${s.km.toLocaleString('en-US')} كم`,
        noteBody: s.rec.summary || `محطة متصلة جغرافيًا بمحور ${record.title}.`,
        svg: (
          <svg className="hm-svg" viewBox="0 0 460 225" role="img" aria-label="مسار وتدفق">
            <text x="444" y="20" textAnchor="end" fill={ink} fontSize="12" fontWeight="700">
              مسار التدفق والمحطات المتصلة
            </text>
            <path d="M 412 118 C 340 62, 270 174, 200 118 C 140 72, 90 156, 48 118" fill="none" stroke="rgba(179,125,43,0.34)" strokeWidth="8" strokeLinecap="round" />
            <path d="M 412 118 C 340 62, 270 174, 200 118 C 140 72, 90 156, 48 118" fill="none" stroke={teal} strokeWidth="2" strokeDasharray="5 4" />
            {stops.map((st, i) => {
              const t = stops.length === 1 ? 0.5 : i / (stops.length - 1);
              const cx = 408 - t * 356;
              const cy = 118 + Math.sin(t * Math.PI * 2.4) * 34;
              const act = activePart === i;
              return (
                <g key={st.rec.id} className="hm-hit" onClick={() => setActivePart(i)} onDoubleClick={() => st.rec.idx !== record.idx && onSelectRecord(st.rec)}>
                  <circle cx={cx} cy={cy} r={act ? 15 : 9} fill={i === 0 ? gold : teal} fillOpacity="0.22" />
                  <circle cx={cx} cy={cy} r={i === 0 ? 8 : 6} fill={i === 0 ? gold : teal} stroke={ink} strokeWidth="1.6" />
                  <text x={cx} y={cy - 15} textAnchor="middle" fill={ink} fontSize="10" fontWeight="700">
                    {st.rec.title.slice(0, 14)}
                  </text>
                  <text x={cx} y={cy + 23} textAnchor="middle" fill={mutedInk} fontSize="9.5">
                    {st.km === 0 ? 'الأصل' : `${st.km} كم`}
                  </text>
                </g>
              );
            })}
          </svg>
        )
      };
    }

    if (lensMode === 'evidence') {
      const items = [
        {t: 'الشاهد المادي', tag: 'التوثيق', b: detail?.sections[0]?.text || record.summary || 'شاهد موثق دون افتراض استمرارية غير مثبتة.'},
        {t: 'نطاق التأريخ', tag: activeEras.map((e) => e.label).join(' · '), b: detail?.sections[1]?.text || 'فصل صارم بين التأريخ النقشي، والتأريخ المادي، والتصنيف الموضوعي.'},
        {t: 'حدود اليقين', tag: 'سياسة v1.2', b: 'يحفظ SATAC عدم اليقين العلمي صراحةً ولا يخلط التجاور المكاني بالسببية.'}
      ];
      const s = items[activePart] ?? items[0];
      return {
        noteTitle: s.t,
        noteTag: s.tag,
        noteBody: s.b,
        svg: (
          <svg className="hm-svg" viewBox="0 0 460 225" role="img" aria-label="طاولة الشواهد">
            <text x="444" y="20" textAnchor="end" fill={ink} fontSize="12" fontWeight="700">
              طاولة مقارنة الشواهد واليقين العلمي
            </text>
            {items.map((it, i) => {
              const x = 310 - i * 146;
              const act = activePart === i;
              return (
                <g key={it.t} className="hm-hit" onClick={() => setActivePart(i)}>
                  <rect x={x} y="38" width="134" height="166" rx="10" fill={act ? '#f2e4c7' : '#f9f4e8'} stroke={act ? terra : '#bfa982'} strokeWidth={act ? 2.2 : 1.2} />
                  <circle cx={x + 67} cy="72" r="15" fill={act ? terra : gold} fillOpacity="0.2" stroke={act ? terra : gold} strokeWidth="1.5" />
                  <text x={x + 67} y="76" textAnchor="middle" fill={ink} fontSize="11.5" fontWeight="700">{i + 1}</text>
                  <text x={x + 67} y="110" textAnchor="middle" fill={ink} fontSize="11.5" fontWeight="700">{it.t}</text>
                  <text x={x + 67} y="132" textAnchor="middle" fill={teal} fontSize="9.5">{it.tag.slice(0, 18)}</text>
                  <text x={x + 67} y="172" textAnchor="middle" fill={mutedInk} fontSize="9">انقر للتفصيل</text>
                </g>
              );
            })}
          </svg>
        )
      };
    }

    if (lensMode === 'biome') {
      const zones = [
        {n: 'البحر والشعاب', e: '0 م', c: teal, b: 'شعاب البحر الأحمر والخليج وطرق الملاحة والمصائد.'},
        {n: 'تهامة والساحل', e: '200 م', c: '#c49d62', b: 'أودية مصبية وواحات ساحلية دافئة.'},
        {n: 'جبال السراة', e: '2,600 م', c: green, b: 'غابات العرعر والضباب والمدرجات ومحمية ريدة.'},
        {n: 'هضبة نجد', e: '800 م', c: '#9e744e', b: 'حرات وأودية وواحات استيطان تاريخية.'},
        {n: 'النفود والربع الخالي', e: '450 م', c: '#d18e42', b: 'كثبان وبحيرات قديمة تحفظ ذاكرة الجزيرة الخضراء.'}
      ];
      const s = zones[activePart] ?? zones[2];
      return {
        noteTitle: s.n,
        noteTag: `الارتفاع: ${s.e}`,
        noteBody: s.b,
        svg: (
          <svg className="hm-svg" viewBox="0 0 460 225" role="img" aria-label="المقطع البيئي">
            <text x="444" y="20" textAnchor="end" fill={ink} fontSize="12" fontWeight="700">
              المقطع البيئي والارتفاعي للجزيرة العربية
            </text>
            <path d="M 16 186 L 96 186 L 164 166 L 230 66 L 296 118 L 378 142 L 444 156 L 444 206 L 16 206 Z" fill="rgba(62,123,88,0.22)" stroke={green} strokeWidth="2" />
            {zones.map((z, i) => {
              const cx = 56 + i * 86;
              const cy = [182, 165, 76, 124, 150][i];
              const act = activePart === i;
              return (
                <g key={z.n} className="hm-hit" onClick={() => setActivePart(i)}>
                  <circle cx={cx} cy={cy} r={act ? 11 : 7} fill={z.c} stroke={ink} strokeWidth="1.6" />
                  <text x={cx} y={cy - 14} textAnchor="middle" fill={ink} fontSize="9.5" fontWeight="700">{z.n.split(' ')[0]}</text>
                  <text x={cx} y="218" textAnchor="middle" fill={mutedInk} fontSize="8.5">{z.e}</text>
                </g>
              );
            })}
          </svg>
        )
      };
    }

    if (lensMode === 'constellation') {
      const peers = connected.slice(0, 6);
      const s = activePart === 0 ? null : peers[activePart - 1];
      return {
        noteTitle: s ? s.rec.title : record.title,
        noteTag: s ? `${s.dom.short} · ${s.km} كم` : `${peers.length} صلات مباشرة`,
        noteBody: s ? s.rec.summary : record.summary,
        svg: (
          <svg className="hm-svg" viewBox="0 0 460 225" role="img" aria-label="شبكة العلاقات">
            <text x="444" y="20" textAnchor="end" fill={ink} fontSize="12" fontWeight="700">
              شبكة الصلات التحريرية (انقر مرتين للانتقال)
            </text>
            <circle cx="230" cy="122" r="76" fill="none" stroke="rgba(179,125,43,0.3)" strokeDasharray="3 4" />
            {peers.map((p, i) => {
              const a = (i / Math.max(1, peers.length)) * Math.PI * 2 - Math.PI / 2;
              const nx = 230 + Math.cos(a) * 144;
              const ny = 122 + Math.sin(a) * 74;
              const act = activePart === i + 1;
              return (
                <g key={p.rec.id} className="hm-hit" onClick={() => setActivePart(i + 1)} onDoubleClick={() => onSelectRecord(p.rec)}>
                  <line x1="230" y1="122" x2={nx} y2={ny} stroke={act ? terra : gold} strokeWidth={act ? 2.2 : 1.1} strokeOpacity="0.65" />
                  <circle cx={nx} cy={ny} r={act ? 10 : 7} fill={p.dom.color} stroke={ink} strokeWidth="1.5" />
                  <text x={nx} y={ny + (ny > 122 ? 19 : -12)} textAnchor="middle" fill={ink} fontSize="9.5" fontWeight="600">
                    {cleanShort(p.rec.title, 18)}
                  </text>
                </g>
              );
            })}
            <g className="hm-hit" onClick={() => setActivePart(0)}>
              <rect x="166" y="106" width="128" height="32" rx="16" fill="#f2e2c2" stroke={gold} strokeWidth="2" />
              <text x="230" y="126" textAnchor="middle" fill={ink} fontSize="10.2" fontWeight="700">
                {cleanShort(record.title, 18)}
              </text>
            </g>
          </svg>
        )
      };
    }

    if (lensMode === 'delta') {
      const pts = [
        {l: 'التأسيس', v: 26, b: 'البدايات الموثّقة للظاهرة أو المؤسسة.'},
        {l: 'النمو', v: 58, b: record.summary || 'توسع الأثر وتطور البنية المعرفية والمكانية.'},
        {l: 'التحول', v: 86, b: `تتقاطع مع ${clusterTotal.toLocaleString('en-US')} سجلًا في ${clusterLabel}.`},
        {l: 'الأفق', v: 98, b: 'استدامة الأثر في المشهد المعاصر.'}
      ];
      const s = pts[activePart] ?? pts[1];
      return {
        noteTitle: s.l,
        noteTag: 'مؤشر تحوّل',
        noteBody: s.b,
        svg: (
          <svg className="hm-svg" viewBox="0 0 460 225" role="img" aria-label="منحنى التحول">
            <text x="444" y="20" textAnchor="end" fill={ink} fontSize="12" fontWeight="700">
              مسار التحول والقياس الزمني
            </text>
            <path d="M 36 186 H 430" stroke="#bfa982" strokeWidth="1.5" />
            <path d="M 86 164 C 150 148, 200 118, 240 106 C 296 90, 344 68, 384 58" fill="none" stroke={terra} strokeWidth="2.8" />
            {pts.map((m, i) => {
              const x = 86 + i * 98;
              const y = 186 - m.v * 1.28;
              const act = activePart === i;
              return (
                <g key={m.l} className="hm-hit" onClick={() => setActivePart(i)}>
                  <rect x={x - 18} y={y} width="36" height={186 - y} rx="5" fill={terra} fillOpacity={act ? 0.42 : 0.18} />
                  <circle cx={x} cy={y} r={act ? 8 : 5.5} fill={terra} stroke={ink} strokeWidth="1.5" />
                  <text x={x} y="206" textAnchor="middle" fill={ink} fontSize="10.5" fontWeight="600">{m.l}</text>
                </g>
              );
            })}
          </svg>
        )
      };
    }

    // Default: Place Stratigraphy (tangle of all 5 eras over this exact tile!)
    const selEra = eras[activePart] ?? eras[0];
    const items = spotByEra[activePart] ?? [];
    return {
      noteTitle: `${selEra.label} في ${clusterLabel}`,
      noteTag: selEra.span,
      noteBody: items.length
        ? `نماذج في هذه الطبقة: ${items.slice(0, 3).map((x) => x.title).join(' · ')}`
        : 'لا توجد سجلات ممثلة في هذه الطبقة المباشرة.',
      svg: (
        <svg className="hm-svg" viewBox="0 0 460 225" role="img" aria-label="تداخل أزمنة البلاطة">
          <text x="444" y="20" textAnchor="end" fill={ink} fontSize="12" fontWeight="700">
            طبقات الزمن فوق بلاطة {clusterLabel}
          </text>
          {eras.map((er, i) => {
            const y = 34 + i * 36;
            const list = spotByEra[i] ?? [];
            const act = activePart === i;
            const barW = list.length ? Math.min(220, 36 + Math.log2(list.length + 1) * 52) : 14;
            return (
              <g key={er.id} className="hm-hit" onClick={() => setActivePart(i)}>
                <rect x="16" y={y} width="428" height="30" rx="6" fill={act ? '#efe0c0' : '#f8f2e4'} stroke={act ? terra : '#cfb994'} strokeWidth={act ? 2 : 1} />
                <text x="434" y={y + 19} textAnchor="end" fill={ink} fontSize="10.5" fontWeight="700">{er.label}</text>
                <rect x={320 - barW} y={y + 8} width={barW} height="14" rx="7" fill={er.color} fillOpacity={list.length ? 0.85 : 0.25} />
                <text x="26" y={y + 19} textAnchor="start" fill={mutedInk} fontSize="9.5">
                  {list[0] ? list[0].title.slice(0, 17) : '—'}
                </text>
              </g>
            );
          })}
        </svg>
      )
    };
  };

  const {svg, noteTitle, noteTag, noteBody} = renderWarmVisual();

  return (
    <aside className="hm-cutaway" aria-label={`مقطع البلاطة: ${record.title}`} data-testid="hex-morph-cutaway">
      <div className="hm-cut-head">
        <div>
          <span className="hm-cut-badge">{ARCHETYPE_AR[lensMode]}</span>
          {record.synthetic && <span className="hm-cut-syn">سجل اختبار اصطناعي</span>}
          <h2>{detail?.fullTitle || record.title}</h2>
          <p className="hm-cut-lead">{record.summary}</p>
        </div>
        <button type="button" className="hm-cut-close" onClick={onClose} aria-label="طي المقطع">
          ✕
        </button>
      </div>

      {/* Show story launch ONLY if an authentic curated story exists for this record */}
      {onStartStory && (
        <div className="hm-cut-actions">
          <button type="button" className="hm-story-launch-btn" onClick={onStartStory}>
            ▶ شاهد القصة المرويّة المرتبطة
          </button>
        </div>
      )}

      {/* Cross-Lens Switcher (same record, any visual archetype!) */}
      <div className="hm-lens-strip" role="group" aria-label="تبديل العدسة البصرية">
        {domains.map((d) => (
          <button
            key={d.id}
            type="button"
            className={'hm-lens-btn' + (lensMode === d.id ? ' active' : '')}
            style={{'--l-color': d.color} as CSSProperties}
            onClick={() => {
              setLensMode(d.id);
              setActivePart(0);
            }}
          >
            {d.short}
          </button>
        ))}
      </div>

      {/* Warm Parchment-Ink Interactive Diagram */}
      <div className="hm-visual-frame">
        {svg}
        <div className="hm-visual-caption">
          <div className="hm-vc-top">
            <strong>{noteTitle}</strong>
            <span>{noteTag}</span>
          </div>
          <p>{noteBody}</p>
        </div>
      </div>

      {/* Peers inside this cracked sub-hex (instant Cross-Morph!) */}
      {peerList.length > 1 && (
        <div className="hm-section">
          <h3>في هذه البلاطة الفرعية ({peerList.length})</h3>
          <div className="hm-chip-list">
            {peerList.slice(0, 8).map((p) => (
              <button
                key={p.id}
                type="button"
                className={'hm-peer-chip' + (p.idx === record.idx ? ' active' : '')}
                onClick={() => onSelectRecord(p)}
              >
                {p.title}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Cross-Map Connected Threads (Click = Camera glides + Cutaway Cross-Morphs!) */}
      {connected.length > 0 && (
        <div className="hm-section">
          <h3>خيوط متصلة عبر الخريطة ({connected.length})</h3>
          <div className="hm-threads">
            {connected.slice(0, 5).map(({rec, km, dom}) => (
              <button key={rec.id} type="button" className="hm-thread-item" onClick={() => onSelectRecord(rec)}>
                <i style={{background: dom.color}} />
                <span>{rec.title}</span>
                <small>{km} كم</small>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Optional Collapsed Text Drawer (Text is an assistant, NOT the hero!) */}
      <div className="hm-section">
        <button type="button" className="hm-prose-btn" aria-expanded={proseOpen} onClick={() => setProseOpen((v) => !v)}>
          {proseOpen ? 'إخفاء النص التفصيلي ▴' : 'تعمّق بالنص المساعد والمعلومات ▾'}
        </button>
        {proseOpen && (
          <div className="hm-prose-box">
            {detail?.heritage && <p className="hm-heritage-pill">{detail.heritage}</p>}
            {detail?.sections?.length ? (
              detail.sections.map((s, idx) => (
                <div key={idx} className="hm-prose-sec">
                  <h4>{s.title}</h4>
                  <p>{s.text}</p>
                </div>
              ))
            ) : (
              <p>{record.summary}</p>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
