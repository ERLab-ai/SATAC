import {isNaturalEarthLandTile} from './hexLandMask';

export function haversineKm(a: [number, number], b: [number, number]): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

export type HexLayerId = 'terrain' | 'water' | 'caravans' | 'rail1908';
export type MacroEraId =
  | 'prehistoric'
  | 'early_kingdoms'
  | 'late_antiquity'
  | 'prophetic_rashidun'
  | 'islamic_eras'
  | 'saudi_states'
  | 'modern_kingdom';
export type HexEraId = 'all' | MacroEraId;
export type HexZoomTierId = 'macro' | 'corridor' | 'detail';
export type HexStopId =
  | 'overview'
  | 'hima'
  | 'faw'
  | 'hegra'
  | 'petra'
  | 'makkah'
  | 'madinah'
  | 'diriyah'
  | 'alahsa'
  | 'riyadh'
  | 'jeddah'
  | 'tabuk'
  | 'hail'
  | 'abha'
  | 'dammam';
export type HexSiteId = Exclude<HexStopId, 'overview'>;
export type SiteBadgeTier = 'hero' | 'regional' | 'city';
export type SiteTemporalState = 'active' | 'legacy' | 'future';
export type HexBiome =
  | 'sea'
  | 'neighbor'
  | 'plain'
  | 'erg'
  | 'mountain'
  | 'harrat'
  | 'escarpment'
  | 'oasis';
export type HexArtKey = 'overview' | 'hima' | 'faw' | 'hegraNab' | 'hegra1908' | 'deep';

export interface TemporalSubPeriod {
  id: string;
  label: string;
  span: string;
  startYear: number;
  endYear: number;
}

export interface HexEraDef {
  id: HexEraId;
  label: string;
  span: string;
  /** Astronomical year bounds (negative = BCE) per ADR-003 & ADR-016 */
  startYear: number;
  endYear: number;
  color: string;
  summary: string;
  activeSites: readonly HexSiteId[];
  defaultLayer: HexLayerId;
  /** Layers that are historically coherent within this era */
  allowedLayers: readonly HexLayerId[];
  /** Sub-periods revealed on Temporal Zoom */
  subPeriods?: readonly TemporalSubPeriod[];
}

export interface HexZoomTierDef {
  id: HexZoomTierId;
  label: string;
  hint: string;
  targetRatio: number;
}

export interface HexSemanticWaypoint {
  id: string;
  name: string;
  lat: number;
  lon: number;
  startYear: number;
  endYear: number;
  eras: readonly HexEraId[];
  note: string;
  color: string;
  kind: 'oasis' | 'station' | 'sanctuary' | 'citadel';
}

export interface HexSiteStratum {
  id: string;
  label: string;
  span: string;
  eras: readonly HexEraId[];
  art: HexArtKey;
  text: string;
}

export interface HexSiteEcho {
  label: string;
  text: string;
}

export interface HexSiteRecord {
  id: HexSiteId;
  badgeTier?: SiteBadgeTier;
  articleId: string;
  name: string;
  pill: string;
  /** Era-contextual compact pill shown on the map banner */
  eraPills: Partial<Record<HexEraId, string>>;
  pillColor: string;
  lon: number;
  lat: number;
  elevationM: number;
  /** Historical founding / earliest attested activity year (negative = BCE) */
  earliestYear: number;
  /** Primary active eras for this site */
  activeEras: readonly MacroEraId[];
  unesco: string;
  unescoUrl: string;
  coords: string;
  badge: string;
  title: string;
  text: string;
  callout: string;
  art: HexArtKey;
  strata: HexSiteStratum[];
  echoes: HexSiteEcho[];
}

export interface HexTile {
  c: number;
  r: number;
  x: number;
  y: number;
  lat: number;
  lon: number;
  biome: HexBiome;
  region: string;
  biomeAr: string;
  elevationM: number;
  seed: number;
  isCoastal: boolean;
  siteId: HexSiteId | null;
}

/* ============================================================
   TEMPORAL ERAS — RIGOROUS CHRONOLOGY (BCE = negative)
   Note: Bir Hima UNESCO #1619 spans ~7,000 years (approx. 5000 BCE to present),
   NOT "7000 BCE". Each era carries explicit year bounds & coherent layers.
   ============================================================ */
export const HEX_ERAS: readonly HexEraDef[] = [
  {
    id: 'all',
    label: 'الكل',
    span: 'كل الطبقات',
    startYear: -10000,
    endYear: 2026,
    color: '#f2cf8d',
    summary: 'عرض متكامل للطبقات السبع فوق البلاطات السداسية مع التجزئة التكيفية والتكبير الدلالي.',
    activeSites: ['hima', 'faw', 'hegra', 'petra'],
    defaultLayer: 'terrain',
    allowedLayers: ['terrain', 'water', 'caravans', 'rail1908']
  },
  {
    id: 'prehistoric',
    label: 'ما قبل التاريخ',
    span: '١٠٠٠٠ – ٣٠٠٠ ق.م',
    startYear: -10000,
    endYear: -3000,
    color: '#38c6bd',
    summary: 'الصحراء الخضراء والهولوسين الرطب؛ بحيرات النفود القديمة وآبار حِمى والنقوش الصخرية المبكرة.',
    activeSites: ['hima'],
    defaultLayer: 'water',
    allowedLayers: ['terrain', 'water'],
    subPeriods: [
      {id: 'pre-wet', label: 'الهولوسين الرطب', span: '١٠٠٠٠ – ٥٠٠٠ ق.م', startYear: -10000, endYear: -5000},
      {id: 'pre-rockart', label: 'النقوش والآبار المبكرة', span: '٥٠٠٠ – ٣٠٠٠ ق.م', startYear: -5000, endYear: -3000}
    ]
  },
  {
    id: 'early_kingdoms',
    label: 'الممالك القديمة',
    span: '٣٠٠٠ ق.م – ٣٠٠ م',
    startYear: -3000,
    endYear: 300,
    color: '#d8ab62',
    summary: 'دادان ولحيان وكندة (الفاو) والأنباط (الحِجر والبتراء) على محور طريق البخور العابر للقارات.',
    activeSites: ['hima', 'faw', 'hegra', 'petra'],
    defaultLayer: 'caravans',
    allowedLayers: ['terrain', 'water', 'caravans'],
    subPeriods: [
      {id: 'ek-dadan', label: 'دلمون ودادان وتيماء', span: '٣٠٠٠ – ٥٠٠ ق.م', startYear: -3000, endYear: -500},
      {id: 'ek-incense', label: 'ذروة كندة والأنباط', span: '٥٠٠ ق.م – ٣٠٠ م', startYear: -500, endYear: 300}
    ]
  },
  {
    id: 'late_antiquity',
    label: 'ما قبل الإسلام',
    span: '٣٠٠ – ٦٢٢ م',
    startYear: 300,
    endYear: 622,
    color: '#c9885b',
    summary: 'تحوّلات طرق التجارة، حِميَر والحبشة، حملة أصحاب الفيل (~٥٧٠ م)، وأسواق العرب الكبرى.',
    activeSites: ['hima', 'faw', 'hegra'],
    defaultLayer: 'caravans',
    allowedLayers: ['terrain', 'water', 'caravans'],
    subPeriods: [
      {id: 'la-shifts', label: 'تحوّل الممالك والواحات', span: '٣٠٠ – ٥٢٥ م', startYear: 300, endYear: 525},
      {id: 'la-elephant', label: 'عام الفيل وأسواق العرب', span: '٥٢٥ – ٦٢٢ م', startYear: 525, endYear: 622}
    ]
  },
  {
    id: 'prophetic_rashidun',
    label: 'النبوي والراشدي',
    span: '٦٢٢ – ٦٦١ م',
    startYear: 622,
    endYear: 661,
    color: '#e8a849',
    summary: 'الهجرة والسيرة، توحيد الجزيرة، حروب الردة، وخطوط الفتوحات الكبرى نحو العراق والشام.',
    activeSites: ['hima', 'hegra'],
    defaultLayer: 'caravans',
    allowedLayers: ['terrain', 'water', 'caravans'],
    subPeriods: [
      {id: 'pr-sirah', label: 'العهد النبوي (١–١١ هـ)', span: '٦٢٢ – ٦٣٢ م', startYear: 622, endYear: 632},
      {id: 'pr-ridda', label: 'الردة واليمامة (١١–١٢ هـ)', span: '٦٣٢ – ٦٣٣ م', startYear: 632, endYear: 633},
      {id: 'pr-futuhat', label: 'الفتوحات ومسير السماوة', span: '٦٣٣ – ٦٦١ م', startYear: 633, endYear: 661}
    ]
  },
  {
    id: 'islamic_eras',
    label: 'الدول الإسلامية',
    span: '٦٦١ – ١٧٤٤ م',
    startYear: 661,
    endYear: 1744,
    color: '#5fa8e0',
    summary: 'ازدهار درب زبيدة ودروب الحج الشامي والمصري واليمني عبر تبوك والحِجر والمدينة ومكة وآبار حِمى.',
    activeSites: ['hima', 'hegra'],
    defaultLayer: 'caravans',
    allowedLayers: ['terrain', 'water', 'caravans'],
    subPeriods: [
      {id: 'ie-zubaydah', label: 'درب زبيدة والحج المبكر', span: '٦٦١ – ١٢٥٨ م', startYear: 661, endYear: 1258},
      {id: 'ie-travellers', label: 'الرحّالة وطرق الحج المتأخرة', span: '١٢٥٨ – ١٧٤٤ م', startYear: 1258, endYear: 1744}
    ]
  },
  {
    id: 'saudi_states',
    label: 'الدولة السعودية والتوحيد',
    span: '١٧٤٤ – ١٩٣٢ م',
    startYear: 1744,
    endYear: 1932,
    color: '#e08463',
    summary: 'الدرعية والدولة السعودية الأولى والثانية، سكة حديد الحجاز ١٩٠٨، ومسيرة التوحيد بقيادة الملك عبدالعزيز.',
    activeSites: ['hegra'],
    defaultLayer: 'rail1908',
    allowedLayers: ['terrain', 'water', 'caravans', 'rail1908'],
    subPeriods: [
      {id: 'ss-diriyah', label: 'الدرعية والأولى والثانية', span: '١٧٤٤ – ١٨٩١ م', startYear: 1744, endYear: 1891},
      {id: 'ss-unification', label: 'سكة الحجاز والتوحيد', span: '١٩٠٢ – ١٩٣٢ م', startYear: 1902, endYear: 1932}
    ]
  },
  {
    id: 'modern_kingdom',
    label: 'المملكة المعاصرة',
    span: '١٩٣٢ – الحاضر',
    startYear: 1932,
    endYear: 2026,
    color: '#46c297',
    summary: 'إعلان المملكة العربية السعودية، الطفرة التنموية والعمرانية، وحماية التراث العالمي في العلا وحِمى والفاو.',
    activeSites: ['hima', 'faw', 'hegra'],
    defaultLayer: 'terrain',
    allowedLayers: ['terrain', 'water', 'caravans', 'rail1908'],
    subPeriods: [
      {id: 'mk-foundation', label: 'بناء الدولة الحديثة', span: '١٩٣٢ – ١٩٧٥ م', startYear: 1932, endYear: 1975},
      {id: 'mk-transformation', label: 'التحول والتراث العالمي', span: '١٩٧٥ – ٢٠٢٦ م', startYear: 1975, endYear: 2026}
    ]
  }
];

/** Dynamic year-driven era membership (ADR-003 / ADR-016): changing era bounds updates everything automatically */
export function getMacroErasForSpan(startYear: number, endYear: number): MacroEraId[] {
  const hits: MacroEraId[] = [];
  for (const era of HEX_ERAS) {
    if (era.id === 'all') continue;
    if (endYear >= era.startYear && startYear <= era.endYear) {
      hits.push(era.id);
    }
  }
  return hits.length > 0 ? hits : ['prophetic_rashidun'];
}

export function isSpanInEra(startYear: number, endYear: number, eraId: HexEraId): boolean {
  if (eraId === 'all') return true;
  const era = HEX_ERAS.find((e) => e.id === eraId);
  if (!era) return true;
  return endYear >= era.startYear && startYear <= era.endYear;
}

export function getEraById(eraId: HexEraId): HexEraDef {
  return HEX_ERAS.find((e) => e.id === eraId) ?? HEX_ERAS[0];
}

export const HEX_ZOOM_TIERS: readonly HexZoomTierDef[] = [
  {
    id: 'macro',
    label: 'بانوراما الجزيرة',
    hint: 'الأقاليم الكبرى والخط الزمني العام',
    targetRatio: 1.0
  },
  {
    id: 'corridor',
    label: 'الممر والمحطات',
    hint: 'تظهر المحطات الفرعية والمسافات',
    targetRatio: 1.65
  },
  {
    id: 'detail',
    label: 'العمق المحلي',
    hint: 'تظهر النقوش والآبار والإحداثيات الدقيقة',
    targetRatio: 2.35
  }
];

export const HEX_SEMANTIC_WAYPOINTS: readonly HexSemanticWaypoint[] = [
  {
    id: 'wp-najran',
    name: 'نجران · منهل الجنوب',
    lat: 17.49,
    lon: 44.13,
    startYear: -3000,
    endYear: 1932,
    eras: getMacroErasForSpan(-3000, 1932),
    note: 'عقدة البداية الجنوبية لطريق البخور ودرب الحج اليمني',
    color: '#d8ab62',
    kind: 'oasis'
  },
  {
    id: 'wp-alula',
    name: 'العُلا · دادان ووادي القرى',
    lat: 26.61,
    lon: 37.92,
    startYear: -800,
    endYear: 2026,
    eras: getMacroErasForSpan(-800, 2026),
    note: 'واحة دادان ولحيان ثم وادي القرى ومحطة سكة الحجاز',
    color: '#38c6bd',
    kind: 'oasis'
  },
  {
    id: 'wp-tayma',
    name: 'تيماء · بئر هداج',
    lat: 27.62,
    lon: 38.54,
    startYear: -4000,
    endYear: 1932,
    eras: getMacroErasForSpan(-4000, 1932),
    note: 'واحة عريقة وبئر تاريخية ومفترق شمال نجد',
    color: '#d8ab62',
    kind: 'oasis'
  },
  {
    id: 'wp-jubbah',
    name: 'جبة · بحيرة قديمة ونقوش',
    lat: 28.01,
    lon: 40.94,
    startYear: -6000,
    endYear: -1000,
    eras: getMacroErasForSpan(-6000, -1000),
    note: 'حوض بحيرة هولوسينية ونقوش صخرية مبكرة في النفود',
    color: '#38c6bd',
    kind: 'sanctuary'
  },
  {
    id: 'wp-madinah',
    name: 'المدينة المنورة',
    lat: 24.47,
    lon: 39.61,
    startYear: 622,
    endYear: 2026,
    eras: getMacroErasForSpan(622, 2026),
    note: 'عاصمة العهد النبوي ومقصد درب الحج الشامي وسكة الحجاز ١٩٠٨',
    color: '#5fa8e0',
    kind: 'sanctuary'
  },
  {
    id: 'wp-tabuk',
    name: 'تبوك · عين السُكّر',
    lat: 28.38,
    lon: 36.57,
    startYear: 630,
    endYear: 2026,
    eras: getMacroErasForSpan(630, 2026),
    note: 'محطة كبرى على درب الحج الشامي وخط سكة حديد الحجاز',
    color: '#e08463',
    kind: 'station'
  },
  {
    id: 'wp-maan',
    name: 'معان · عقدة السكة',
    lat: 30.19,
    lon: 35.73,
    startYear: 650,
    endYear: 1920,
    eras: getMacroErasForSpan(650, 1920),
    note: 'محطة درب الحج الشامي وسكة حديد الحجاز شرق البتراء',
    color: '#e08463',
    kind: 'station'
  },
  {
    id: 'wp-shuayb',
    name: 'مغاير شعيب',
    lat: 28.48,
    lon: 35.02,
    startYear: -200,
    endYear: 200,
    eras: getMacroErasForSpan(-200, 200),
    note: 'واجهات نبطية منحوتة على تخوم مدين وخليج العقبة',
    color: '#d8ab62',
    kind: 'citadel'
  }
];

export function smoothAlpha(val: number, edge0: number, edge1: number): number {
  const t = Math.max(0, Math.min(1, (val - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function getSemanticZoomTier(zoomRatio: number): HexZoomTierDef {
  if (zoomRatio >= 2.05) return HEX_ZOOM_TIERS[2];
  if (zoomRatio >= 1.35) return HEX_ZOOM_TIERS[1];
  return HEX_ZOOM_TIERS[0];
}

export const HEX_STOP_ORDER: readonly HexStopId[] = ['overview', 'hima', 'faw', 'hegra', 'petra'];

export const HEX_SITES: Record<HexSiteId, HexSiteRecord> = {
  hima: {
    id: 'hima',
    articleId: 'hima',
    name: 'بئر حِمى',
    pill: '٧,٠٠٠ عام',
    eraPills: {
      all: '٧,٠٠٠ عام',
      prehistoric: 'نقوش وآبار',
      early_kingdoms: 'منهل القوافل',
      late_antiquity: 'ممر الجنوب',
      prophetic_rashidun: 'درب اليمن',
      islamic_eras: 'درب الحج',
      saudi_states: 'أثر قائم',
      modern_kingdom: 'تراث عالمي'
    },
    pillColor: '#c99445',
    lon: 44.20,
    lat: 17.80,
    elevationM: 1290,
    earliestYear: -5000,
    activeEras: ['prehistoric', 'early_kingdoms', 'late_antiquity', 'prophetic_rashidun', 'islamic_eras', 'modern_kingdom'],
    unesco: 'UNESCO #1619',
    unescoUrl: 'https://whc.unesco.org/en/list/1619/',
    coords: '17.80°N, 44.20°E',
    badge: 'المحطة ١ · البوابة الجنوبية',
    title: 'بئر حِمى: ذاكرة سبعة آلاف عام حول الماء',
    text: 'عند الحافة الجنوبية الغربية لممر القوافل، صنعت الآبار الصخرية نقطة توقف إجبارية للقبائل والعابرين. هذا المكان أقدم من طريق البخور نفسه، لكنه ظلّ محطته الجنوبية النابضة عبر العصور.',
    callout: 'بدّل بين طبقات الزمن الرأسي أدناه لترى تدرّج المكان من نقوش الهولوسين الرطب إلى ذروة القوافل ثم درب الحج اليمني.',
    art: 'hima',
    strata: [
      {
        id: 'hima-caravans',
        label: 'ذروة القوافل (٤ ق.م – ٤ م)',
        span: '٤ ق.م – ٤ م',
        eras: ['all', 'early_kingdoms', 'late_antiquity'],
        art: 'hima',
        text: 'خلال القرون الأولى قبل الميلاد وبعده، تحوّلت آبار حِمى إلى محطة تزوّد رئيسية للقوافل الصاعدة من جنوب الجزيرة نحو نجد والحجاز، وتكاثرت حولها نقوش المسند والثمودي والنبطي.'
      },
      {
        id: 'hima-prehistoric',
        label: 'عمق ٧,٠٠٠ عام (٥٠٠٠ – ١٠٠٠ ق.م)',
        span: '٥٠٠٠ – ١٠٠٠ ق.م',
        eras: ['prehistoric'],
        art: 'deep',
        text: 'توثّق أقدم النقوش الصخرية في حِمى بيئة أرطب في الهولوسين، برسوم صيد الوعول والنعام والمها حول الآبار قبل انطلاق طريق البخور المنظّم بقرون.'
      },
      {
        id: 'hima-islamic',
        label: 'درب الحج اليمني (٧ – ١٩ م)',
        span: '٧ – ١٩ م',
        eras: ['prophetic_rashidun', 'islamic_eras', 'saudi_states', 'modern_kingdom'],
        art: 'hima',
        text: 'استمرت آبار حِمى منهلاً حيوياً على الطرق الجنوبية نحو مكة المكرمة، وتراكمت فوق صخورها النقوش العربية المبكرة بجانب خطوط العصور الأقدم.'
      }
    ],
    echoes: [
      {
        label: 'صدى النقوش',
        text: 'تضم صخور حِمى آلاف النقوش بالمسند والثمودي والنبطي واليوناني والعربية المبكرة، كسجلّ مفتوح للغات العابرين.'
      },
      {
        label: 'صدى الآبار',
        text: 'الآبار المحفورة في الصخر الرملي جعلت البقاء ممكناً على تخوم الربع الخالي، فحدّدت اتجاه الطريق شمالاً.'
      }
    ]
  },
  faw: {
    id: 'faw',
    articleId: 'faw',
    name: 'قرية الفاو',
    pill: 'مملكة كندة',
    eraPills: {
      all: 'مملكة كندة',
      prehistoric: 'قبل النشوء',
      early_kingdoms: 'عاصمة كندة',
      late_antiquity: 'أواخر كندة',
      prophetic_rashidun: 'أثر قديم',
      islamic_eras: 'أثر قديم',
      saudi_states: 'موقع أثري',
      modern_kingdom: 'تراث عالمي'
    },
    pillColor: '#2e9e74',
    lon: 45.17,
    lat: 19.77,
    elevationM: 685,
    earliestYear: -400,
    activeEras: ['early_kingdoms', 'late_antiquity', 'modern_kingdom'],
    unesco: 'UNESCO #1712',
    unescoUrl: 'https://whc.unesco.org/en/list/1712/',
    coords: '19.77°N, 45.17°E',
    badge: 'المحطة ٢ · فجوة جرف طويق',
    title: 'قرية الفاو: حين يفتح الجرف بوابته للتجارة',
    text: 'على بُعد 242 كم شمال بئر حِمى، ينكسر جدار جرف طويق ليصنع فجوة طبيعية تلتقي فيها الأودية بقوافل البخور. هنا قامت عاصمة مملكة كندة بسوقها المحصّن وقنوات ريّها بين القرن الرابع قبل الميلاد والرابع الميلادي.',
    callout: 'لاحظ في الحقب اللاحقة كيف يتحول دور الفاو إلى أثر قائم من العصر القديم قبل إعلانه موقعاً للتراث العالمي.',
    art: 'faw',
    strata: [
      {
        id: 'faw-kindah',
        label: 'مملكة كندة (٤ ق.م – ٤ م)',
        span: '٤ ق.م – ٤ م',
        eras: ['all', 'early_kingdoms', 'late_antiquity'],
        art: 'faw',
        text: 'مدينة تجارية متكاملة بسوق مركزي محصّن ومعابد ومساكن وقنوات ري، ربطت جنوب الجزيرة بقلب نجد والخليج.'
      },
      {
        id: 'faw-geology',
        label: 'الجيولوجيا وفجوة طويق',
        span: 'العمق الجغرافي',
        eras: ['prehistoric', 'prophetic_rashidun', 'islamic_eras', 'saudi_states', 'modern_kingdom'],
        art: 'deep',
        text: 'فجوة وادي الدواسر في جرف طويق جمعت السيول والمياه الجوفية، فمهّدت لقيام الواحة، وظلّت الشاهد الأثري الصامت بعد هجر المدينة في القرن الخامس الميلادي تقريباً.'
      }
    ],
    echoes: [
      {
        label: 'صدى جرف طويق',
        text: 'لم يكن موقع الفاو قراراً عشوائياً؛ بل قراءة دقيقة لانكسار جرف طويق الذي اختصر عبور القوافل بين الجنوب ونجد.'
      },
      {
        label: 'صدى السوق والري',
        text: 'كشفت الحفريات عن سوق محصّن وآبار عميقة وقنوات ريّ منظّمة غذّت البساتين وسط محيط صحراوي قاسٍ.'
      }
    ]
  },
  hegra: {
    id: 'hegra',
    articleId: 'hegra',
    name: 'الحِجر',
    pill: 'الأنباط · ١٩٠٨',
    eraPills: {
      all: 'الأنباط · ١٩٠٨',
      prehistoric: 'خزان مائي',
      early_kingdoms: 'حاضرة الأنباط',
      late_antiquity: 'ممر الشمال',
      prophetic_rashidun: 'طريق تبوك',
      islamic_eras: 'درب الحج',
      saudi_states: 'محطة ١٩٠٨',
      modern_kingdom: 'تراث عالمي'
    },
    pillColor: '#cf6446',
    lon: 37.90,
    lat: 26.80,
    elevationM: 780,
    earliestYear: -100,
    activeEras: ['early_kingdoms', 'late_antiquity', 'prophetic_rashidun', 'islamic_eras', 'saudi_states', 'modern_kingdom'],
    unesco: 'UNESCO #1293',
    unescoUrl: 'https://whc.unesco.org/en/list/1293/',
    coords: '26.80°N, 37.90°E',
    badge: 'المحطة ٣ · عمود المكان عبر الزمن',
    title: 'الحِجر: حيث يلتقي النحت النبطي بالحديد',
    text: 'بعد 1,078 كم عبر الممر الحجازي، تتراكم العصور فوق البقعة نفسها: حاضرة نبطية منحوتة في الصخر الوردي، ثم محطة على درب الحج الشامي، ثم سكة حديد الحجاز عام 1908، فموقع تراث عالمي معاصر.',
    callout: 'تضيء في شريط الطبقات السبع العصورُ التي مرّ بها الحِجر كعمود زمني رأسي؛ ويمكنك القلب الفوري إلى خط حياة عابر للمكان.',
    art: 'hegraNab',
    strata: [
      {
        id: 'hegra-nabataean',
        label: 'العصر النبطي (١ ق.م – ١ م)',
        span: '١ ق.م – ١ م',
        eras: ['all', 'early_kingdoms', 'late_antiquity'],
        art: 'hegraNab',
        text: 'أكثر من مئة واجهة منحوتة في الحجر الرملي الوردي تحرسها شبكة تزيد على مئة بئر، جعلت الحِجر العاصمة الجنوبية للمملكة النبطية.'
      },
      {
        id: 'hegra-hajj',
        label: 'درب الحج الشامي (٧ – ١٩ م)',
        span: '٧ – ١٩ م',
        eras: ['prophetic_rashidun', 'islamic_eras'],
        art: 'hima',
        text: 'ظلّت آبار الحِجر وقلعتها محطة ارتكاز رئيسية لقوافل الحج الشامي القادمة من دمشق نحو المدينة المنورة على مدى قرون متصلة.'
      },
      {
        id: 'hegra-1908',
        label: 'سكة الحجاز (١٩٠٨ م)',
        span: '١٩٠٨ م',
        eras: ['saudi_states', 'modern_kingdom'],
        art: 'hegra1908',
        text: 'بعد تسعة عشر قرناً من الأنباط، عادت الجغرافيا نفسها لتجذب قطار سكة حديد الحجاز، فبُنيت المحطة الحجرية وورشة القاطرات بجوار الواجهات الصخرية.'
      },
      {
        id: 'hegra-deep',
        label: 'العمق الجيولوجي والماء',
        span: 'العمق الجيولوجي',
        eras: ['prehistoric'],
        art: 'deep',
        text: 'تحت الواجهات والسكة، تختزن طبقات الحجر الرملي الكامبري خزانات مياه جوفية قديمة هي السبب الحقيقي لبقاء الواحة قبل قيام الحاضرة وبعدها.'
      }
    ],
    echoes: [
      {
        label: 'صدى درب الحج',
        text: 'ظلّت آبار الحِجر محطةً أساسية على درب الحج الشامي لقرون، قبل أن تتبعها السكة الحديدية في المسار نفسه.'
      },
      {
        label: 'صدى الحرّات',
        text: 'تحيط بالمنطقة حرّات بركانية سوداء وجبال شاهقة، مما جعل وادي القرى والحِجر الممر الأيسر نحو الشمال.'
      }
    ]
  },
  petra: {
    id: 'petra',
    articleId: 'petra',
    name: 'البتراء',
    pill: 'مفترق المتوسط',
    eraPills: {
      all: 'مفترق المتوسط',
      prehistoric: 'قبل النشوء',
      early_kingdoms: 'عاصمة الأنباط',
      late_antiquity: 'مفترق قديم',
      prophetic_rashidun: 'قرب مؤتة',
      islamic_eras: 'شرقها معان',
      saudi_states: 'شرقها معان',
      modern_kingdom: 'تراث عالمي'
    },
    pillColor: '#4c99cc',
    lon: 35.45,
    lat: 30.33,
    elevationM: 810,
    earliestYear: -400,
    activeEras: ['early_kingdoms', 'modern_kingdom'],
    unesco: 'UNESCO #326',
    unescoUrl: 'https://whc.unesco.org/en/list/326/',
    coords: '30.33°N, 35.45°E',
    badge: 'المحطة ٤ · بوابة المتوسط',
    title: 'البتراء: العقدة التي تصل الجزيرة بالمتوسط',
    text: 'على بُعد 460 كم شمال الحِجر، فتحت البتراء بوابة القوافل نحو بلاد الشام وموانئ البحر المتوسط. لاحقاً في العصر الإسلامي وسكة ١٩٠٨، انتقل محور الطريق شرقاً نحو معان.',
    callout: 'وصلت إلى نهاية الممر. يمكنك مقارنة دور البتراء في الممالك القديمة مع انتقال المسار إلى معان في عصر السكة الحديدية.',
    art: 'hegraNab',
    strata: [
      {
        id: 'petra-capital',
        label: 'العاصمة النبطية (٤ ق.م – ٢ م)',
        span: '٤ ق.م – ٢ م',
        eras: ['all', 'early_kingdoms'],
        art: 'hegraNab',
        text: 'عاصمة المملكة النبطية ومركز توزيع البخور والمرّ والتوابل القادمة من جنوب الجزيرة نحو غزة ودمشق والمتوسط.'
      },
      {
        id: 'petra-hydrology',
        label: 'هندسة السيول والبقاء الأثري',
        span: 'العمق الهندسي',
        eras: ['prehistoric', 'late_antiquity', 'prophetic_rashidun', 'islamic_eras', 'saudi_states', 'modern_kingdom'],
        art: 'deep',
        text: 'أخضع الأنباط أودية الصخر بسدود وقنوات وصهاريج؛ وبعد تحوّل مسارات التجارة البحرية وانتقال درب الحج والسكة إلى معان شرقاً، بقيت البتراء شاهداً أثرياً فريداً.'
      }
    ],
    echoes: [
      {
        label: 'صدى المفترق',
        text: 'من البتراء تفرعت القوافل غرباً نحو موانئ المتوسط وشمالاً نحو دمشق، فوصلت قلب الجزيرة بالعالم القديم.'
      }
    ]
  },
  makkah: {
    id: 'makkah',
    badgeTier: 'regional',
    articleId: 'makkah',
    name: 'مكة المكرمة',
    pill: 'قلب الحجاز',
    eraPills: {
      all: 'قلب الحجاز',
      late_antiquity: 'حرم القوافل',
      prophetic_rashidun: 'البعثة والفتح',
      islamic_eras: 'قبلة العالم',
      saudi_states: 'العهد السعودي',
      modern_kingdom: 'توسعة الحرمين'
    },
    pillColor: '#e8c47a',
    lon: 39.83,
    lat: 21.42,
    elevationM: 277,
    earliestYear: -2000,
    activeEras: ['late_antiquity', 'prophetic_rashidun', 'islamic_eras', 'saudi_states', 'modern_kingdom'],
    unesco: 'أقدس حواضر الإسلام',
    unescoUrl: 'https://www.visitsaudi.com/ar/makkah',
    coords: '21.42°N, 39.83°E',
    badge: 'محور الحجاز · قلب العالم الإسلامي',
    title: 'مكة المكرمة: وادٍ غير ذي زرع صار قبلة القارات',
    text: 'في وادٍ صخري تحيط به جبال الحجاز وبئر زمزم في قلبه، نشأت مكة ملتقىً لرحلتي الشتاء والصيف، قبل أن تتحول مع البعثة النبوية إلى قبلة العالم الإسلامي ومقصد دروب الحج من الشام والعراق واليمن والبحر.',
    callout: 'تصفّح الطبقات الزمنية أدناه لتتبّع تحوّل مكة من مفترق قوافل إلى مركز روحي وعمراني عالمي.',
    art: 'faw',
    strata: [
      {
        id: 'makkah-preislam',
        label: 'بيت الله ورحلتا الشتاء والصيف (قبل ٦١٠ م)',
        span: 'قبل ٦١٠ م',
        eras: ['late_antiquity', 'early_kingdoms'],
        art: 'faw',
        text: 'توطّد دور قريش في سقاية الحجيج وتأمين الإيلاف التجاري بين اليمن والشام، وبرزت مكة حرماً آمناً تحجّ إليه قبائل الجزيرة.'
      },
      {
        id: 'makkah-islamic',
        label: 'البعثة والفتح ودروب الحج الكبرى (٦١٠ – ١٩٢٤ م)',
        span: '٦١٠ – ١٩٢٤ م',
        eras: ['all', 'prophetic_rashidun', 'islamic_eras'],
        art: 'hegraNab',
        text: 'مع الفتح المكي في السنة الثامنة للهجرة، أصبحت مكة محور شبكة دروب الحج الكبرى (الشامي، درب زبيدة، المصري، واليمني) ومقصداً سنوياً للعلماء والرحّالة.'
      },
      {
        id: 'makkah-modern',
        label: 'التوسعات السعودية والعمارة المعاصرة (١٩٢٥ – ٢٠٢٦ م)',
        span: '١٩٢٥ – ٢٠٢٦ م',
        eras: ['saudi_states', 'modern_kingdom'],
        art: 'overview',
        text: 'شهدت مكة أكبر توسعات المسجد الحرام في التاريخ، مع شبكة أنفاق وقطار الحرمين ومشاريع ضيافة تستقبل ملايين الحجاج والمعتمرين سنوياً.'
      }
    ],
    echoes: [
      {
        label: 'صدى الجغرافيا',
        text: 'تقع مكة على ممرّ طبيعي يصل ساحل جدة على البحر الأحمر بمرتفعات الطائف ونجد، ما جعلها عقدة ربط بحري وبري.'
      },
      {
        label: 'صدى الدروب',
        text: 'جميع طرق الحج التاريخية في الجزيرة العربية تنتهي شعاعياً عند مكة، فصاغت خريطة العمران والبرك والآبار لقرون.'
      }
    ]
  },
  madinah: {
    id: 'madinah',
    badgeTier: 'regional',
    articleId: 'madinah',
    name: 'المدينة المنورة',
    pill: 'دار الهجرة',
    eraPills: {
      all: 'دار الهجرة',
      prophetic_rashidun: 'العاصمة النبوية',
      islamic_eras: 'الحرم النبوي',
      saudi_states: 'سكة ١٩٠٨',
      modern_kingdom: 'توسعة النبوي'
    },
    pillColor: '#78d4a7',
    lon: 39.61,
    lat: 24.47,
    elevationM: 608,
    earliestYear: -600,
    activeEras: ['prophetic_rashidun', 'islamic_eras', 'saudi_states', 'modern_kingdom'],
    unesco: 'حاضرة النبوة والهجرة',
    unescoUrl: 'https://www.visitsaudi.com/ar/madinah',
    coords: '24.47°N, 39.61°E',
    badge: 'محور الحجاز · دار الهجرة',
    title: 'المدينة المنورة: واحة الحرّات التي أطلقت أول دولة في الإسلام',
    text: 'تحتضنها حرّة واقم شرقاً وحرّة الوبرة غرباً وجبل أُحد شمالاً؛ هذه الواحة الغنية بالعيون والنخيل استقبلت الهجرة النبوية عام ٦٢٢ م لتصبح عاصمة الدولة الإسلامية الأولى ومصبّ درب الحج الشامي وسكة الحجاز ١٩٠٨.',
    callout: 'استعرض الطبقات الزمنية لترى تواصل المكان من واحة يثرب إلى العاصمة النبوية ثم محطة سكة ١٩٠٨ والتوسعة الحديثة.',
    art: 'hima',
    strata: [
      {
        id: 'madinah-yathrib',
        label: 'واحة يثرب والآطام الزراعية (قبل ٦٢٢ م)',
        span: 'قبل ٦٢٢ م',
        eras: ['early_kingdoms', 'late_antiquity'],
        art: 'deep',
        text: 'واحة خصبة بين الحرّات البازلتية اشتهرت بعيونها وآبارها وبساتين النخيل وحصونها الحجرية على طريق القوافل نحو الشام.'
      },
      {
        id: 'madinah-prophetic',
        label: 'الهجرة النبوية والخلافة الراشدة (٦٢٢ – ٦٦١ م)',
        span: '٦٢٢ – ٦٦١ م',
        eras: ['all', 'prophetic_rashidun', 'islamic_eras'],
        art: 'hima',
        text: 'شهدت تأسيس المسجد النبوي وصحيفة المدينة وانطلاق البعوث والفتوحات شرقاً وشمالاً، وظلّت منارة للعلم والحديث عبر القرون.'
      },
      {
        id: 'madinah-modern',
        label: 'محطة سكة ١٩٠٨ والتوسعة الحديثة (١٩٠٨ – ٢٠٢٦ م)',
        span: '١٩٠٨ – ٢٠٢٦ م',
        eras: ['saudi_states', 'modern_kingdom'],
        art: 'hegra1908',
        text: 'وصلتها سكة حديد الحجاز عام ١٩٠٨ في محطة العنبرية، ثم شهدت في العهد السعودي توسعات كبرى للمسجد النبوي وربطها بقطار الحرمين.'
      }
    ],
    echoes: [
      {
        label: 'صدى الجيولوجيا',
        text: 'الحرّات البركانية المحيطة بالمدينة تعمل كخزان مائي طبيعي غزير غذّى آبارها وبساتينها آلاف السنين.'
      },
      {
        label: 'صدى المسارات',
        text: 'بقي موقعها العقدة الفاصلة بين شمال الجزيرة (العُلا وتبوك) ومكة المكرمة.'
      }
    ]
  },
  diriyah: {
    id: 'diriyah',
    badgeTier: 'regional',
    articleId: 'diriyah',
    name: 'الدرعية',
    pill: 'جوهرة نجد',
    eraPills: {
      all: 'جوهرة نجد',
      saudi_states: 'عاصمة ١٧٢٧',
      modern_kingdom: 'الطريف UNESCO'
    },
    pillColor: '#e59a6e',
    lon: 46.57,
    lat: 24.73,
    elevationM: 670,
    earliestYear: 1446,
    activeEras: ['saudi_states', 'modern_kingdom'],
    unesco: 'UNESCO #1329 · حي الطريف',
    unescoUrl: 'https://whc.unesco.org/en/list/1329/',
    coords: '24.73°N, 46.57°E',
    badge: 'محور نجد · مهد الدولة السعودية',
    title: 'الدرعية: عمارة الطين النجدية على ضفاف وادي حنيفة',
    text: 'على ضفاف وادي حنيفة الخصب وبحماية جرف طويق، أسّس مانع المريدي الدرعية عام ١٤٤٦ م، لتغدو عام ١٧٢٧ م عاصمة الدولة السعودية الأولى وحاضنة حي الطريف المدرج في التراث العالمي.',
    callout: 'استكشف طبقات الدرعية من التأسيس على الوادي إلى قصر سلوى وإحياء بوابة الدرعية المعاصرة.',
    art: 'faw',
    strata: [
      {
        id: 'diriyah-founding',
        label: 'التأسيس على وادي حنيفة (١٤٤٦ – ١٧٢٦ م)',
        span: '١٤٤٦ – ١٧٢٦ م',
        eras: ['islamic_eras'],
        art: 'faw',
        text: 'استقرّت الأحياء الأولى (غصيبة والمليبيد) فوق مصاطب الوادي، معتمدة على الآبار والزراعة والتجارة العابرة لقلب نجد.'
      },
      {
        id: 'diriyah-first-state',
        label: 'عاصمة الدولة السعودية الأولى (١٧٢٧ – ١٨١٨ م)',
        span: '١٧٢٧ – ١٨١٨ م',
        eras: ['all', 'saudi_states'],
        art: 'faw',
        text: 'في عهد الإمام محمد بن سعود تحوّلت الدرعية إلى مركز سياسي وعلمي وحضري يمتد نفوذه في أرجاء الجزيرة، وازدهر حي الطريف وقصر سلوى.'
      },
      {
        id: 'diriyah-revival',
        label: 'التراث العالمي وبوابة الدرعية (٢٠١٠ – ٢٠٢٦ م)',
        span: '٢٠١٠ – ٢٠٢٦ م',
        eras: ['modern_kingdom'],
        art: 'overview',
        text: 'أُدرج حي الطريف في قائمة اليونسكو عام ٢٠١٠، ويجري اليوم ترميمه وتطوير محيطه كوجهة ثقافية عالمية للعمارة السلمانية والنجدية.'
      }
    ],
    echoes: [
      {
        label: 'صدى الوادي',
        text: 'وادي حنيفة هو الشريان المائي والزراعي الذي أتاح قيام حاضرة مستقرة في قلب الهضبة النجدية.'
      },
      {
        label: 'صدى العمارة',
        text: 'جدران الطين السميكة والفرجات المثلثة في الطريف تجسّد تكيّفاً مناخياً ذكياً مع شمس نجد.'
      }
    ]
  },
  alahsa: {
    id: 'alahsa',
    badgeTier: 'regional',
    articleId: 'alahsa',
    name: 'الأحساء',
    pill: 'أكبر واحة نخيل',
    eraPills: {
      all: 'أكبر واحة نخيل',
      early_kingdoms: 'هَجر ودلمون',
      islamic_eras: 'مسجد جواثا',
      saudi_states: 'توحيد ١٩١٣',
      modern_kingdom: 'واحة UNESCO'
    },
    pillColor: '#58c9b8',
    lon: 49.59,
    lat: 25.38,
    elevationM: 155,
    earliestYear: -3000,
    activeEras: ['early_kingdoms', 'islamic_eras', 'saudi_states', 'modern_kingdom'],
    unesco: 'UNESCO #1563 · واحة الأحساء',
    unescoUrl: 'https://whc.unesco.org/en/list/1563/',
    coords: '25.38°N, 49.59°E',
    badge: 'محور الشرق · واحة العيون والنخيل',
    title: 'الأحساء: بحر النخيل والعيون الفوّارة على بوابة الخليج',
    text: 'تحتضن أكثر من ٢.٥ مليون نخلة وتتفجّر فيها عشرات العيون الطبيعية؛ شكّلت هَجر والأحساء منذ الألف الثالث قبل الميلاد بوابة الجزيرة الشرقية نحو الخليج والهند وبلاد الرافدين.',
    callout: 'انتقل بين طبقات الأحساء من هَجر ودلمون إلى مسجد جواثا ثم انضمامها للتوحيد عام ١٩١٣ م.',
    art: 'hima',
    strata: [
      {
        id: 'alahsa-hajar',
        label: 'هَجر ودلمون وجرهاء (٣٠٠٠ ق.م – ٦٠٠ م)',
        span: '٣٠٠٠ ق.م – ٦٠٠ م',
        eras: ['early_kingdoms', 'late_antiquity'],
        art: 'deep',
        text: 'ارتبطت الواحة بحضارة دلمون وميناء العقير وتجارة اللبان واللؤلؤ، وكانت سلة الغذاء لشرق الجزيرة.'
      },
      {
        id: 'alahsa-islamic',
        label: 'مسجد جواثا وحواضر الخليج (٦٣٠ – ١٩١٢ م)',
        span: '٦٣٠ – ١٩١٢ م',
        eras: ['all', 'prophetic_rashidun', 'islamic_eras'],
        art: 'hima',
        text: 'شهدت ثاني جمعة في الإسلام في مسجد جواثا، وبُنيت فيها قلاع قصر إبراهيم والقيصرية كعقدة تجارية بين نجد والخليج.'
      },
      {
        id: 'alahsa-modern',
        label: 'التوحيد ١٩١٣ والواحة العالمية (١٩١٣ – ٢٠٢٦ م)',
        span: '١٩١٣ – ٢٠٢٦ م',
        eras: ['saudi_states', 'modern_kingdom'],
        art: 'overview',
        text: 'بعد استرداد الملك عبدالعزيز للأحساء عام ١٩١٣، أصبحت ركيزة اقتصادية وزراعية كبرى وسُجّلت في التراث العالمي عام ٢٠١٨.'
      }
    ],
    echoes: [
      {
        label: 'صدى العيون',
        text: 'الطبقات الجوفية الكارستية في الشرقية هي التي صنعت هذه الواحة الخضراء على حافة رمال الدهناء والربع الخالي.'
      },
      {
        label: 'صدى الموانئ',
        text: 'شكّل ميناء العقير عبر القرون نافذة الأحساء ونجد المباشرة إلى مياه الخليج العربي.'
      }
    ]
  },
  riyadh: {
    id: 'riyadh',
    badgeTier: 'city',
    articleId: 'riyadh',
    name: 'الرياض',
    pill: 'عاصمة المملكة',
    eraPills: {
      all: 'عاصمة المملكة',
      saudi_states: 'استرداد ١٩٠٢',
      modern_kingdom: 'العاصمة المعاصرة'
    },
    pillColor: '#f2cf8d',
    lon: 46.67,
    lat: 24.71,
    elevationM: 612,
    earliestYear: 1740,
    activeEras: ['saudi_states', 'modern_kingdom'],
    unesco: 'عاصمة المملكة العربية السعودية',
    unescoUrl: 'https://www.visitsaudi.com/ar/riyadh',
    coords: '24.71°N, 46.67°E',
    badge: 'قلب نجد · عاصمة التوحيد',
    title: 'الرياض: من حَجر اليمامة وقصر المصمك إلى حاضرة كبرى',
    text: 'تتربّع فوق هضبة نجد عند التقاء أودية حنيفة والبطحاء، ومن قصر المصمك في قلبها انطلقت عام ١٩٠٢ م ملحمة توحيد المملكة العربية السعودية لتتحول اليوم إلى إحدى أسرع العواصم نمواً في العالم.',
    callout: 'بدّل بين الطبقات لتتبع تحوّل الرياض من بلدة مسوّرة إلى عاصمة حديثة.',
    art: 'faw',
    strata: [
      {
        id: 'riyadh-hajr',
        label: 'حَجر اليمامة والرياض المبكرة (قبل ١٨٢٤ م)',
        span: 'قبل ١٨٢٤ م',
        eras: ['islamic_eras'],
        art: 'deep',
        text: 'توارثت الرياض اسمها من الرياض والبساتين الخضراء على أنقاض حَجر اليمامة التاريخية.'
      },
      {
        id: 'riyadh-unification',
        label: 'الدولة السعودية الثانية واسترداد ١٩٠٢ (١٨٢٤ – ١٩٣٢ م)',
        span: '١٨٢٤ – ١٩٣٢ م',
        eras: ['all', 'saudi_states'],
        art: 'faw',
        text: 'اتخذها الإمام تركي بن عبدالله عاصمةً عام ١٨٢٤، ثم استردّها الملك عبدالعزيز عام ١٩٠٢ لتكون منطلق توحيد البلاد.'
      },
      {
        id: 'riyadh-modern',
        label: 'العاصمة الحديثة والتحوّل الحضري (١٩٣٢ – ٢٠٢٦ م)',
        span: '١٩٣٢ – ٢٠٢٦ م',
        eras: ['modern_kingdom'],
        art: 'overview',
        text: 'تجاوزت أسوارها الطينية في منتصف القرن العشرين لتصبح مركزاً مالياً وثقافياً وتقنياً إقليمياً مترابطاً بشبكات نقل حديثة.'
      }
    ],
    echoes: [
      {
        label: 'صدى المصمك',
        text: 'بقي قصر المصمك في قلب الديرة شاهداً معمارياً حيّاً على لحظة التحوّل الحاسمة عام ١٩٠٢ م.'
      },
      {
        label: 'صدى الموقع',
        text: 'توسّطها الجغرافي في شبه الجزيرة جعلها عقدة ربط طبيعية بين الخليج والبحر الأحمر والشمال والجنوب.'
      }
    ]
  },
  jeddah: {
    id: 'jeddah',
    badgeTier: 'city',
    articleId: 'jeddah',
    name: 'جدة التاريخية',
    pill: 'بوابة الحرمين',
    eraPills: {
      all: 'بوابة الحرمين',
      islamic_eras: 'ميناء مكة',
      saudi_states: 'البلد ١٩٢٥',
      modern_kingdom: 'تراث UNESCO'
    },
    pillColor: '#63b8e8',
    lon: 39.19,
    lat: 21.49,
    elevationM: 12,
    earliestYear: 647,
    activeEras: ['prophetic_rashidun', 'islamic_eras', 'saudi_states', 'modern_kingdom'],
    unesco: 'UNESCO #1361 · جدة التاريخية',
    unescoUrl: 'https://whc.unesco.org/en/list/1361/',
    coords: '21.49°N, 39.19°E',
    badge: 'ساحل البحر الأحمر · بوابة الحرمين',
    title: 'جدة التاريخية: عمارة المرجان والرواشين على شاطئ البحر الأحمر',
    text: 'منذ اختارها الخليفة عثمان بن عفان رضي الله عنه عام ٦٤٧ م ميناءً لمكة المكرمة، صارت جدة بوابة الحج البحري وتجارة المحيط الهندي والبحر الأحمر، ببيوتها المرجانية متعددة الطوابق ورواشينها الخشبية.',
    callout: 'استكشف طبقات جدة من الميناء الراشدي إلى حي البلد التراثي ثم الميناء الحديث.',
    art: 'hegraNab',
    strata: [
      {
        id: 'jeddah-port',
        label: 'تأسيس الميناء الراشدي (٦٤٧ – ١٥٠٠ م)',
        span: '٦٤٧ – ١٥٠٠ م',
        eras: ['prophetic_rashidun', 'islamic_eras'],
        art: 'hegraNab',
        text: 'حلّت جدة محل ميناء الشعيبة لتصبح الثغر البحري الرئيسي لمكة وتستقبل سفن الحجاج والتوابل من مصر واليمن والهند.'
      },
      {
        id: 'jeddah-albalad',
        label: 'حي البلد والرواشين المرجانية (١٥٠٠ – ١٩٢٥ م)',
        span: '١٥٠٠ – ١٩٢٥ م',
        eras: ['all', 'saudi_states'],
        art: 'hegraNab',
        text: 'تبلورت عمارة البحر الأحمر الفريدة من حجر المنقبي المرجاني والرواشين المشبّكة لتبريد الهواء في صيف الساحل الرطب.'
      },
      {
        id: 'jeddah-modern',
        label: 'إحياء البلد والميناء العالمي (١٩٢٥ – ٢٠٢٦ م)',
        span: '١٩٢٥ – ٢٠٢٦ م',
        eras: ['modern_kingdom'],
        art: 'overview',
        text: 'أُدرجت جدة التاريخية في اليونسكو عام ٢٠١٤، وتجمع اليوم بين ترميم بيوتها العريقة وميناء جدة الإسلامي كأكبر موانئ البحر الأحمر.'
      }
    ],
    echoes: [
      {
        label: 'صدى البحر',
        text: 'حجر المنقبي المستخرج من الشعاب المرجانية البحرية هو المادة التي صاغت هوية بيوت البلد.'
      },
      {
        label: 'صدى التعدد',
        text: 'التقاء الحجاج والتجار من أربع قارات منح جدة مطبخاً ولهجة وعمارة بحرية متفردة.'
      }
    ]
  },
  tabuk: {
    id: 'tabuk',
    badgeTier: 'city',
    articleId: 'tabuk',
    name: 'تبوك',
    pill: 'بوابة الشمال',
    eraPills: {
      all: 'بوابة الشمال',
      early_kingdoms: 'مدين والأنباط',
      prophetic_rashidun: 'غزوة تبوك ٩ هـ',
      saudi_states: 'محطة ١٩٠٨',
      modern_kingdom: 'الشمال الغربي'
    },
    pillColor: '#d99a62',
    lon: 36.57,
    lat: 28.38,
    elevationM: 768,
    earliestYear: -500,
    activeEras: ['early_kingdoms', 'prophetic_rashidun', 'islamic_eras', 'saudi_states', 'modern_kingdom'],
    unesco: 'بوابة الشمال التاريخية',
    unescoUrl: 'https://www.visitsaudi.com/ar/tabuk',
    coords: '28.38°N, 36.57°E',
    badge: 'الشمال الغربي · ممر الشام',
    title: 'تبوك: عين الماء التي حرسَت البوابة الشمالية للجزيرة',
    text: 'على خط التماس بين جبال مدين وصحراء حسمى وطريق الشام، شكّلت عين تبوك محطة حاسمة في غزوة تبوك سنة ٩ هـ، ثم قلعةً رئيسية على درب الحج الشامي ومحطة كبرى على سكة الحجاز ١٩٠٨.',
    callout: 'تتبّع طبقات تبوك من ممالك الشمال إلى غزوة تبوك ومحطة سكة ١٩٠٨.',
    art: 'hegra1908',
    strata: [
      {
        id: 'tabuk-ancient',
        label: 'مدين والأنباط وحسمى (٥٠٠ ق.م – ٦٠٠ م)',
        span: '٥٠٠ ق.م – ٦٠٠ م',
        eras: ['early_kingdoms', 'late_antiquity'],
        art: 'hegraNab',
        text: 'ازدهرت الواحات والمغائر المنحوتة في مدين والبدع وتيماء القريبة كحلقات وصل بين الحجاز والشام.'
      },
      {
        id: 'tabuk-islamic',
        label: 'غزوة تبوك ودرب الحج الشامي (٦٣٠ – ١٩٠٠ م)',
        span: '٦٣٠ – ١٩٠٠ م',
        eras: ['all', 'prophetic_rashidun', 'islamic_eras'],
        art: 'hima',
        text: 'ارتبطت بغزوة العسرة (٩ هـ) ومسجد التوبة، ثم أُقيمت قلعة تبوك الأثرية وبركها لحماية قوافل الحج الشامي.'
      },
      {
        id: 'tabuk-modern',
        label: 'محطة سكة ١٩٠٨ والمشاريع الكبرى (١٩٠٨ – ٢٠٢٦ م)',
        span: '١٩٠٨ – ٢٠٢٦ م',
        eras: ['saudi_states', 'modern_kingdom'],
        art: 'hegra1908',
        text: 'حافظت محطة سكة الحجاز في تبوك على طرازها الحجري، واليوم تحتضن المنطقة مشاريع البحر الأحمر ونيوم والزراعة الحديثة.'
      }
    ],
    echoes: [
      {
        label: 'صدى العين',
        text: 'عين تبوك الجوفية جعلت من المنطقة نقطة حشد واستراحة إجبارية لكل مسافر بين الشام والمدينة.'
      },
      {
        label: 'صدى الجبال',
        text: 'تشكيلات جبال حسمى الرملية تحفظ آلاف النقوش العربية المبكرة والثمودية.'
      }
    ]
  },
  hail: {
    id: 'hail',
    badgeTier: 'city',
    articleId: 'hail',
    name: 'حائل وجُبّة',
    pill: 'أجا وسلمى',
    eraPills: {
      all: 'أجا وسلمى',
      prehistoric: 'نقوش جُبّة',
      islamic_eras: 'درب زبيدة',
      saudi_states: 'توحيد ١٩٢١',
      modern_kingdom: 'تراث UNESCO'
    },
    pillColor: '#cf8b54',
    lon: 41.69,
    lat: 27.52,
    elevationM: 992,
    earliestYear: -7000,
    activeEras: ['prehistoric', 'islamic_eras', 'saudi_states', 'modern_kingdom'],
    unesco: 'UNESCO #1472 · الفنون الصخرية بحائل',
    unescoUrl: 'https://whc.unesco.org/en/list/1472/',
    coords: '27.52°N, 41.69°E',
    badge: 'شمال نجد · جبلَا أجا وسلمى',
    title: 'حائل وجُبّة: من بحيرات النفود القديمة إلى مفترق درب زبيدة',
    text: 'تقف حائل في حضن جبلي أجا وسلمى الجرانيتيين على حافة النفود الكبير؛ وتضم منطقتها أقدم شواهد البحيرات الهولوسينية ونقوش جُبّة والشويمس العالمية، إلى جانب محطات درب زبيدة التاريخية مثل فيد.',
    callout: 'استعرض عمق حائل من بحيرة جُبّة القديمة إلى فيد على درب زبيدة ثم العهد الحديث.',
    art: 'deep',
    strata: [
      {
        id: 'hail-jubbah',
        label: 'بحيرات جُبّة والشويمس ونقوش الهولوسين (٧٠٠٠ ق.م)',
        span: '٧٠٠٠ ق.م',
        eras: ['prehistoric'],
        art: 'deep',
        text: 'أظهرت واجهات جبل أم سنمان في جُبّة والشويمس مشاهد صيد وحيوانات عاشت حول بحيرات النفود القديمة قبل التصحّر.'
      },
      {
        id: 'hail-zubaydah',
        label: 'أجا وسلمى ودرب زبيدة وفيد (٧٠٠ – ١٩٠٠ م)',
        span: '٧٠٠ – ١٩٠٠ م',
        eras: ['all', 'islamic_eras'],
        art: 'faw',
        text: 'كانت بلدة فيد منتصف المسافة على درب زبيدة بين الكوفة ومكة، وتوطّدت حائل حاضرةً للكرم والشعر والتجارة الشمالية.'
      },
      {
        id: 'hail-modern',
        label: 'الانضمام للتوحيد ١٩٢١ وحائل المعاصرة (١٩٢١ – ٢٠٢٦ م)',
        span: '١٩٢١ – ٢٠٢٦ م',
        eras: ['saudi_states', 'modern_kingdom'],
        art: 'overview',
        text: 'انضمت حائل لمسيرة التوحيد عام ١٩٢١ م، وسُجّلت فنونها الصخرية في اليونسكو عام ٢٠١٥ كمرجع عالمي لما قبل التاريخ.'
      }
    ],
    echoes: [
      {
        label: 'صدى الجرانيت',
        text: 'سلسلة أجا وسلمى تحبس الأمطار في شعابها وتصدّ زحف رمال النفود الكبير جنوباً.'
      },
      {
        label: 'صدى الطرق',
        text: 'من فيد كانت القوافل تتزوّد وتخزّن مؤونتها في طريقها نحو مكة والمدينة.'
      }
    ]
  },
  abha: {
    id: 'abha',
    badgeTier: 'city',
    articleId: 'abha',
    name: 'أبها وعسير',
    pill: 'قمم السروات',
    eraPills: {
      all: 'قمم السروات',
      early_kingdoms: 'مدرّجات السراة',
      islamic_eras: 'درب السراة',
      modern_kingdom: 'سراة عسير'
    },
    pillColor: '#67b387',
    lon: 42.50,
    lat: 18.22,
    elevationM: 2270,
    earliestYear: -1000,
    activeEras: ['early_kingdoms', 'islamic_eras', 'saudi_states', 'modern_kingdom'],
    unesco: 'تراث عسير الجبلي والقطّ العسيري',
    unescoUrl: 'https://www.visitsaudi.com/ar/aseer',
    coords: '18.22°N, 42.50°E',
    badge: 'الجنوب الغربي · أعالي السروات',
    title: 'أبها وعسير: حصون الحجر والمدرّجات فوق السحاب',
    text: 'على ارتفاع يتجاوز ٢,٢٠٠ متر فوق قمم السروات، أبدع إنسان عسير هندسة المدرّجات الزراعية والقصور الحجرية متعددة الطوابق (مثل رجال ألمع) وفن القطّ العسيري المدرج في التراث الثقافي غير المادي لليونسكو.',
    callout: 'تصفّح طبقات عسير بين القرى الحجرية وطرق الجبل والحاضرة السياحية المعاصرة.',
    art: 'hima',
    strata: [
      {
        id: 'abha-terraces',
        label: 'مدرّجات السروات والقرى الحجرية (قبل ٦٠٠ م)',
        span: 'قبل ٦٠٠ م',
        eras: ['early_kingdoms', 'late_antiquity'],
        art: 'deep',
        text: 'حوّل سكان الجبال المنحدرات الشاهقة إلى مدرّجات تحفظ مياه الأمطار الموسمية وتزرع القمح والذرة والبن.'
      },
      {
        id: 'abha-corridors',
        label: 'ممرّات القوافل بين السراة وتهامة (٦٠٠ – ١٩٢٠ م)',
        span: '٦٠٠ – ١٩٢٠ م',
        eras: ['all', 'islamic_eras', 'saudi_states'],
        art: 'hima',
        text: 'ربطت العقبات الجبلية أسواق السراة بساحل البحر الأحمر، وازدهرت قرية رجال ألمع مركزاً تجارياً ومعمارياً فريداً.'
      },
      {
        id: 'abha-modern',
        label: 'حاضرة عسير والسياحة الجبلية (١٩٢٠ – ٢٠٢٦ م)',
        span: '١٩٢٠ – ٢٠٢٦ م',
        eras: ['modern_kingdom'],
        art: 'overview',
        text: 'شقّت العقبات الحديثة الطرق عبر الجرف الشاهق، لتغدو أبها وجهة ثقافية وبيئية بارزة في جنوب المملكة.'
      }
    ],
    echoes: [
      {
        label: 'صدى الارتفاع',
        text: 'أعلى قمم المملكة (جبل السودة) تجلب الضباب والأمطار الصيفية وغابات العرعر.'
      },
      {
        label: 'صدى الفن',
        text: 'أُدرج فن القطّ العسيري الجداري في قائمة اليونسكو للتراث الثقافي غير المادي عام ٢٠١٧.'
      }
    ]
  },
  dammam: {
    id: 'dammam',
    badgeTier: 'city',
    articleId: 'dammam',
    name: 'الدمام والظهران',
    pill: 'بوابة الطاقة',
    eraPills: {
      all: 'بوابة الطاقة',
      early_kingdoms: 'ساحل تاروت',
      saudi_states: 'بئر الدمام ٧',
      modern_kingdom: 'الشرقية الحديثة'
    },
    pillColor: '#4ad2c5',
    lon: 50.10,
    lat: 26.43,
    elevationM: 10,
    earliestYear: -2500,
    activeEras: ['early_kingdoms', 'saudi_states', 'modern_kingdom'],
    unesco: 'حاضرة الخليج والطاقة العالمية',
    unescoUrl: 'https://www.visitsaudi.com/ar/eastern-province',
    coords: '26.43°N, 50.10°E',
    badge: 'ساحل الخليج العربي · بوابة الطاقة',
    title: 'الدمام والظهران: من لؤلؤ تاروت إلى بئر الدمام رقم ٧',
    text: 'على ساحل الخليج العربي مقابل جزيرة تاروت الأثرية التي تعود لحضارة دلمون، شهدت الظهران عام ١٩٣٨ م اكتشاف النفط بكميات تجارية في «بئر الخير» (الدمام رقم ٧)، لتطلق تحوّلاً اقتصادياً وعمرانياً غيّر وجه المنطقة والعالم.',
    callout: 'استعرض طبقات الساحل الشرقي من دلمون واللؤلؤ إلى بئر ٧ والحاضرة الصناعية الحديثة.',
    art: 'overview',
    strata: [
      {
        id: 'dammam-tarout',
        label: 'تاروت ودلمون والغوص على اللؤلؤ (٢٥٠٠ ق.م – ١٩٣٠ م)',
        span: '٢٥٠٠ ق.م – ١٩٣٠ م',
        eras: ['early_kingdoms', 'islamic_eras'],
        art: 'deep',
        text: 'كانت جزيرة تاروت ودارين من أقدم موانئ الخليج العربي لتجارة البخور واللؤلؤ والمسك.'
      },
      {
        id: 'dammam-well7',
        label: 'بئر الدمام رقم ٧ وخط التابلاين (١٩٣٨ – ١٩٧٠ م)',
        span: '١٩٣٨ – ١٩٧٠ م',
        eras: ['all', 'saudi_states'],
        art: 'hegra1908',
        text: 'في مارس ١٩٣٨ تدفّق النفط من بئر الدمام ٧ بالظهران، وتبعه مدّ خط التابلاين وبناء موانئ التصدير والسكك الحديدية نحو الرياض.'
      },
      {
        id: 'dammam-modern',
        label: 'حاضرة الشرقية وإثراء والربط العالمي (١٩٧٠ – ٢٠٢٦ م)',
        span: '١٩٧٠ – ٢٠٢٦ م',
        eras: ['modern_kingdom'],
        art: 'overview',
        text: 'تتكامل اليوم الدمام والظهران والخبر والجبيل كمركز عالمي للطاقة والصناعة والثقافة المعاصرة (مركز إثراء).' 
      }
    ],
    echoes: [
      {
        label: 'صدى القبة الجيولوجية',
        text: 'قبّة الدمام الجيولوجية هي التي لفتت أنظار الجيولوجيين الأوائل لوجود مكامن النفط العملاقة.'
      },
      {
        label: 'صدى الساحل',
        text: 'يربط جسر الملك فهد وميناء الملك عبدالعزيز شرق الجزيرة مباشرة بممرات التجارة العالمية.'
      }
    ]
  }
};

export const HEX_HERO_SITE_LIST: readonly HexSiteRecord[] = [
  HEX_SITES.hima,
  HEX_SITES.faw,
  HEX_SITES.hegra,
  HEX_SITES.petra
];

export const HEX_REGIONAL_SITE_LIST: readonly HexSiteRecord[] = [
  HEX_SITES.makkah,
  HEX_SITES.madinah,
  HEX_SITES.diriyah,
  HEX_SITES.alahsa
];

export const HEX_CITY_SITE_LIST: readonly HexSiteRecord[] = [
  HEX_SITES.riyadh,
  HEX_SITES.jeddah,
  HEX_SITES.tabuk,
  HEX_SITES.hail,
  HEX_SITES.abha,
  HEX_SITES.dammam
];

export const HEX_SITE_LIST: readonly HexSiteRecord[] = [
  ...HEX_HERO_SITE_LIST,
  ...HEX_REGIONAL_SITE_LIST,
  ...HEX_CITY_SITE_LIST
];

/** Deterministic temporal state: active vs future (not yet founded) vs legacy (monument from earlier era) */
export function getSiteTemporalState(site: HexSiteRecord, eraId: HexEraId): SiteTemporalState {
  if (eraId === 'all') return 'active';
  if (site.activeEras.includes(eraId)) return 'active';
  const eraDef = HEX_ERAS.find((e) => e.id === eraId);
  if (eraDef && eraDef.endYear < site.earliestYear) {
    return 'future';
  }
  return 'legacy';
}

export function getSiteTemporalLabel(site: HexSiteRecord, eraDef: HexEraDef): {
  state: SiteTemporalState;
  label: string;
} {
  const state = getSiteTemporalState(site, eraDef.id);
  if (state === 'active') {
    return {state, label: `نشطة في ${eraDef.label}`};
  }
  if (state === 'future') {
    return {state, label: `لم تنشأ الحاضرة بعد · ${eraDef.label}`};
  }
  return {state, label: `أثر قائم من حقبة أقدم · ${eraDef.label}`};
}

/** Find the stratum index that best matches the selected era */
export function getBestStratumIdxForEra(site: HexSiteRecord, eraId: HexEraId): number {
  const idx = site.strata.findIndex((st) => st.eras.includes(eraId));
  return idx >= 0 ? idx : 0;
}

export const HEX_CORRIDOR_DISTANCES = {
  himaToFaw: haversineKm([HEX_SITES.hima.lon, HEX_SITES.hima.lat], [HEX_SITES.faw.lon, HEX_SITES.faw.lat]),
  fawToHegra: haversineKm([HEX_SITES.faw.lon, HEX_SITES.faw.lat], [HEX_SITES.hegra.lon, HEX_SITES.hegra.lat]),
  hegraToPetra: haversineKm([HEX_SITES.hegra.lon, HEX_SITES.hegra.lat], [HEX_SITES.petra.lon, HEX_SITES.petra.lat]),
  hegraToMadinah: haversineKm([HEX_SITES.hegra.lon, HEX_SITES.hegra.lat], [39.61, 24.47]),
  tabukToHegra: haversineKm([36.57, 28.38], [HEX_SITES.hegra.lon, HEX_SITES.hegra.lat])
};

export const HEX_OVERVIEW_STORY = {
  badge: 'لوحة شاملة · مدخل القصة',
  title: 'لماذا لم تعبر القوافل الصحراء في خط مستقيم؟',
  text: 'حين تنظر إلى بلاطات الجزيرة العربية، ترى بحر الرمل في الربع الخالي وجدار جبال السروات غرباً. بين هذين الحاجزين، صنعت الواحات وفجوة جرف طويق ممراً حضارياً تبدّل اسمه مع الحقب وبقي ماؤه ثابتاً.',
  callout: 'اختر حقبة من الشريط العلوي لترى المناطق خارج محورها تتحوّل إلى رقّ خرائطي هادئ، بينما تضيء المحطات النشطة في زمنها.',
  art: 'overview' as HexArtKey
};

export const HEX_BIOME_STYLE: Record<HexBiome, {fill: string; hi: string; shade: string; stroke: string}> = {
  sea: {fill: '#10344d', hi: '#1f5e82', shade: '#0b2436', stroke: '#081b2a'},
  neighbor: {fill: '#3f3a36', hi: '#46403c', shade: '#37332f', stroke: '#2d2926'},
  plain: {fill: '#cbb58f', hi: '#dbcaa9', shade: '#b09870', stroke: '#947e5b'},
  erg: {fill: '#dfab60', hi: '#ecc17c', shade: '#c38c42', stroke: '#a67432'},
  mountain: {fill: '#8c5a46', hi: '#a87158', shade: '#633c2e', stroke: '#4e2f23'},
  harrat: {fill: '#3c3433', hi: '#4f4442', shade: '#2b2524', stroke: '#211c1b'},
  escarpment: {fill: '#b58d58', hi: '#cca56e', shade: '#926f41', stroke: '#785a33'},
  oasis: {fill: '#347d5b', hi: '#449870', shade: '#266146', stroke: '#1e4f38'}
};

export interface EraFeaturedStop {
  id: string;
  label: string;
  lat: number;
  lon: number;
  siteId?: HexSiteId;
}

export const ERA_FEATURED_STOPS: Record<HexEraId, readonly EraFeaturedStop[]> = {
  all: [
    {id: 'makkah', label: 'مكة المكرمة', lat: 21.42, lon: 39.83, siteId: 'makkah'},
    {id: 'diriyah', label: 'الدرعية', lat: 24.73, lon: 46.57, siteId: 'diriyah'},
    {id: 'hegra', label: 'الحِجر', lat: 26.8, lon: 37.9, siteId: 'hegra'},
    {id: 'faw', label: 'قرية الفاو', lat: 19.77, lon: 45.17, siteId: 'faw'},
    {id: 'hima', label: 'بئر حِمى', lat: 17.8, lon: 44.2, siteId: 'hima'},
    {id: 'alahsa', label: 'الأحساء', lat: 25.38, lon: 49.59, siteId: 'alahsa'}
  ],
  prehistoric: [
    {id: 'hima', label: 'بئر حِمى', lat: 17.8, lon: 44.2, siteId: 'hima'},
    {id: 'hail', label: 'حائل وجُبّة', lat: 27.52, lon: 41.69, siteId: 'hail'},
    {id: 'shuwaymis', label: 'الشويمس', lat: 26.25, lon: 40.12},
    {id: 'tuwaiq', label: 'جرف طويق', lat: 23.4, lon: 46.2}
  ],
  early_kingdoms: [
    {id: 'faw', label: 'قرية الفاو', lat: 19.77, lon: 45.17, siteId: 'faw'},
    {id: 'hegra', label: 'الحِجر', lat: 26.8, lon: 37.9, siteId: 'hegra'},
    {id: 'petra', label: 'البتراء', lat: 30.33, lon: 35.45, siteId: 'petra'},
    {id: 'alahsa', label: 'الأحساء', lat: 25.38, lon: 49.59, siteId: 'alahsa'},
    {id: 'tayma', label: 'تيماء', lat: 27.63, lon: 38.54}
  ],
  late_antiquity: [
    {id: 'faw', label: 'قرية الفاو', lat: 19.77, lon: 45.17, siteId: 'faw'},
    {id: 'makkah', label: 'مكة المكرمة', lat: 21.42, lon: 39.83, siteId: 'makkah'},
    {id: 'hegra', label: 'الحِجر', lat: 26.8, lon: 37.9, siteId: 'hegra'},
    {id: 'dumat', label: 'دومة الجندل', lat: 29.81, lon: 39.87}
  ],
  prophetic_rashidun: [
    {id: 'makkah', label: 'مكة المكرمة', lat: 21.42, lon: 39.83, siteId: 'makkah'},
    {id: 'madinah', label: 'المدينة المنورة', lat: 24.47, lon: 39.61, siteId: 'madinah'},
    {id: 'tabuk', label: 'تبوك', lat: 28.38, lon: 36.57, siteId: 'tabuk'},
    {id: 'jeddah', label: 'جدة التاريخية', lat: 21.49, lon: 39.19, siteId: 'jeddah'}
  ],
  islamic_eras: [
    {id: 'makkah', label: 'مكة المكرمة', lat: 21.42, lon: 39.83, siteId: 'makkah'},
    {id: 'madinah', label: 'المدينة المنورة', lat: 24.47, lon: 39.61, siteId: 'madinah'},
    {id: 'alahsa', label: 'الأحساء', lat: 25.38, lon: 49.59, siteId: 'alahsa'},
    {id: 'hail', label: 'حائل وفيد', lat: 27.52, lon: 41.69, siteId: 'hail'}
  ],
  saudi_states: [
    {id: 'diriyah', label: 'الدرعية', lat: 24.73, lon: 46.57, siteId: 'diriyah'},
    {id: 'riyadh', label: 'الرياض', lat: 24.71, lon: 46.67, siteId: 'riyadh'},
    {id: 'alahsa', label: 'الأحساء', lat: 25.38, lon: 49.59, siteId: 'alahsa'},
    {id: 'jeddah', label: 'جدة التاريخية', lat: 21.49, lon: 39.19, siteId: 'jeddah'},
    {id: 'dammam', label: 'الدمام والظهران', lat: 26.43, lon: 50.1, siteId: 'dammam'}
  ],
  modern_kingdom: [
    {id: 'riyadh', label: 'الرياض', lat: 24.71, lon: 46.67, siteId: 'riyadh'},
    {id: 'jeddah', label: 'جدة التاريخية', lat: 21.49, lon: 39.19, siteId: 'jeddah'},
    {id: 'dammam', label: 'الدمام والظهران', lat: 26.43, lon: 50.1, siteId: 'dammam'},
    {id: 'abha', label: 'أبها وعسير', lat: 18.22, lon: 42.5, siteId: 'abha'},
    {id: 'hegra', label: 'العُلا والحِجر', lat: 26.8, lon: 37.9, siteId: 'hegra'}
  ]
};

export function getEraLayerOptions(eraId: HexEraId): readonly {id: HexLayerId; label: string}[] {
  const base: {id: HexLayerId; label: string}[] = [
    {id: 'terrain', label: 'التضاريس'},
    {id: 'water', label: eraId === 'prehistoric' ? 'البحيرات والأودية القديمة' : 'المياه والأودية'}
  ];
  if (eraId === 'all') {
    base.push({id: 'caravans', label: 'طرق القوافل والحج'});
    base.push({id: 'rail1908', label: 'سكة ١٩٠٨'});
  } else if (eraId === 'early_kingdoms' || eraId === 'late_antiquity') {
    base.push({id: 'caravans', label: 'طرق البخور والقوافل'});
  } else if (eraId === 'prophetic_rashidun' || eraId === 'islamic_eras') {
    base.push({id: 'caravans', label: 'دروب الحج والتجارة'});
  } else if (eraId === 'saudi_states') {
    base.push({id: 'caravans', label: 'مسارات القوافل والتوحيد'});
    base.push({id: 'rail1908', label: 'سكة ١٩٠٨'});
  } else if (eraId === 'modern_kingdom') {
    base.push({id: 'rail1908', label: 'الممرات والخطوط الحديثة'});
  }
  return base;
}

export const HEX_REGION_LABELS: readonly {text: string; lat: number; lon: number; color: string}[] = [
  {text: 'البحر الأحمر', lat: 20.6, lon: 38.6, color: 'rgba(156, 214, 245, 0.78)'},
  {text: 'الخليج العربي', lat: 26.6, lon: 52.0, color: 'rgba(156, 214, 245, 0.78)'},
  {text: 'بحر العرب', lat: 15.2, lon: 55.6, color: 'rgba(156, 214, 245, 0.76)'},
  {text: 'جبال السروات', lat: 19.6, lon: 41.3, color: 'rgba(248, 242, 230, 0.80)'},
  {text: 'النفود الكبير', lat: 28.3, lon: 41.4, color: 'rgba(58, 36, 12, 0.82)'},
  {text: 'جرف طويق', lat: 23.4, lon: 46.2, color: 'rgba(58, 36, 12, 0.86)'},
  {text: 'الربع الخالي', lat: 19.6, lon: 50.6, color: 'rgba(58, 36, 12, 0.82)'}
];

/** ADR-016 §2.8: Continental & World Labels rendered in screen-space when zoomed out past Arabia */
export const HEX_CONTINENTAL_LABELS: readonly {
  text: string;
  lat: number;
  lon: number;
  color: string;
  scope: 'continental' | 'world';
}[] = [
  {text: 'الأندلس', lat: 37.9, lon: -4.6, color: 'rgba(248, 232, 198, 0.94)', scope: 'continental'},
  {text: 'المغرب العربي', lat: 32.8, lon: 3.5, color: 'rgba(246, 228, 192, 0.90)', scope: 'continental'},
  {text: 'مصر والنيل', lat: 27.6, lon: 30.8, color: 'rgba(248, 232, 198, 0.94)', scope: 'continental'},
  {text: 'بلاد الشام', lat: 34.6, lon: 37.8, color: 'rgba(248, 232, 198, 0.94)', scope: 'continental'},
  {text: 'العراق', lat: 33.1, lon: 43.9, color: 'rgba(248, 232, 198, 0.94)', scope: 'continental'},
  {text: 'فارس وخراسان', lat: 33.4, lon: 55.2, color: 'rgba(246, 228, 192, 0.92)', scope: 'continental'},
  {text: 'ما وراء النهر', lat: 40.2, lon: 66.8, color: 'rgba(248, 232, 198, 0.94)', scope: 'continental'},
  {text: 'بلاد السند', lat: 26.8, lon: 68.8, color: 'rgba(248, 232, 198, 0.94)', scope: 'continental'},
  {text: 'البحر المتوسط', lat: 35.6, lon: 18.2, color: 'rgba(176, 224, 248, 0.88)', scope: 'continental'},
  {text: 'المحيط الهندي', lat: 10.6, lon: 65.5, color: 'rgba(176, 224, 248, 0.84)', scope: 'continental'},
  {text: 'أوروبا', lat: 50.5, lon: 14.0, color: 'rgba(246, 228, 192, 0.92)', scope: 'world'},
  {text: 'أفريقيا', lat: 8.5, lon: 20.0, color: 'rgba(246, 228, 192, 0.92)', scope: 'world'},
  {text: 'الجزيرة العربية', lat: 23.8, lon: 45.2, color: 'rgba(248, 212, 134, 0.96)', scope: 'world'},
  {text: 'شرق آسيا', lat: 34.0, lon: 108.0, color: 'rgba(246, 228, 192, 0.92)', scope: 'world'},
  {text: 'الأمريكيتان', lat: 19.0, lon: -88.0, color: 'rgba(246, 228, 192, 0.88)', scope: 'world'},
  {text: 'أستراليا', lat: -25.0, lon: 134.0, color: 'rgba(246, 228, 192, 0.88)', scope: 'world'}
];

/* ============================================================
   HEX GRID & GEOGRAPHIC PROJECTION (POINTY-TOP ODD-R)
   ============================================================ */
export const HEX_COLS = 96;
export const HEX_ROWS = 66;
export const HEX_R = 12;
export const HEX_W = Math.sqrt(3) * HEX_R;
export const HEX_H = 1.5 * HEX_R;
export const LON_MIN = 30.5;
export const LON_MAX = 60.5;
export const LAT_MAX = 32.2;
export const LAT_MIN = 11.4;
/** ADR-016 §2.8: Full World Canvas Bounds (WGS84 Equirectangular, 1:1 with latLonToWorld) */
export const WORLD_LON_MIN = -180.0;
export const WORLD_LON_MAX = 180.0;
export const WORLD_LAT_MIN = -60.0;
export const WORLD_LAT_MAX = 80.0;
/** Old-World focus window for the Continental quick-camera preset */
export const OLD_WORLD_LON_MIN = -12.0;
export const OLD_WORLD_LON_MAX = 82.0;
export const OLD_WORLD_LAT_MIN = 5.0;
export const OLD_WORLD_LAT_MAX = 46.0;
export const WORLD_W = HEX_COLS * HEX_W + HEX_W * 0.5;
export const WORLD_H = HEX_ROWS * HEX_H + HEX_R;

export function hexToWorld(c: number, r: number): {x: number; y: number} {
  return {
    x: c * HEX_W + (r % 2 === 1 ? HEX_W * 0.5 : 0),
    y: r * HEX_H
  };
}

export function hexToLatLon(c: number, r: number): {lat: number; lon: number} {
  const p = hexToWorld(c, r);
  return {
    lon: LON_MIN + (p.x / WORLD_W) * (LON_MAX - LON_MIN),
    lat: LAT_MAX - (p.y / WORLD_H) * (LAT_MAX - LAT_MIN)
  };
}

export function latLonToWorld(lat: number, lon: number): {x: number; y: number} {
  return {
    x: ((lon - LON_MIN) / (LON_MAX - LON_MIN)) * WORLD_W,
    y: ((LAT_MAX - lat) / (LAT_MAX - LAT_MIN)) * WORLD_H
  };
}

function tileHash(c: number, r: number): number {
  const n = Math.sin(c * 127.1 + r * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

type GeoPt = readonly [number, number]; // [lat, lon]

function pointInPoly(lat: number, lon: number, poly: readonly GeoPt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [yi, xi] = poly[i];
    const [yj, xj] = poly[j];
    const intersect = (yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

// Real-world geographic polygons for authentic coastlines (Sinai, Suez/Aqaba, Bab al-Mandab, Qatar, Hormuz, Musandam, Oman)
const MEDITERRANEAN_POLY: readonly GeoPt[] = [
  [32.5, 30.0],
  [32.5, 35.1],
  [31.35, 34.4],
  [31.05, 33.0],
  [31.3, 30.0]
];

const RED_SEA_POLY: readonly GeoPt[] = [
  [29.95, 32.5],
  [28.0, 33.35],
  [27.7, 34.05],
  [28.2, 34.55],
  [29.55, 34.95],
  [29.45, 35.18],
  [28.05, 34.72],
  [27.6, 35.55],
  [26.2, 36.4],
  [25.0, 37.2],
  [24.0, 38.0],
  [22.8, 38.9],
  [21.4, 39.15],
  [20.1, 40.25],
  [18.8, 41.25],
  [17.0, 42.45],
  [15.4, 42.85],
  [13.9, 43.25],
  [12.6, 43.4],
  [12.5, 43.18],
  [13.8, 42.2],
  [15.5, 40.2],
  [17.8, 38.6],
  [19.6, 37.3],
  [22.0, 36.7],
  [24.2, 35.5],
  [26.5, 34.05],
  [28.1, 33.0],
  [29.9, 32.3]
];

const ARABIAN_GULF_POLY: readonly GeoPt[] = [
  [30.1, 48.5],
  [29.35, 47.9],
  [28.85, 48.2],
  [27.7, 48.95],
  [26.8, 49.75],
  [26.05, 50.12],
  [25.35, 50.48],
  [24.62, 50.56],
  [25.45, 50.82],
  [26.18, 51.2],
  [25.8, 51.6],
  [24.65, 51.55],
  [24.4, 51.7],
  [24.2, 52.8],
  [24.5, 54.4],
  [25.3, 55.3],
  [26.28, 56.35],
  [26.85, 56.35],
  [27.15, 55.4],
  [26.75, 54.1],
  [27.45, 52.5],
  [28.9, 50.8],
  [30.1, 49.5]
];

const ARABIAN_SEA_POLY: readonly GeoPt[] = [
  [12.55, 43.38],
  [12.8, 45.0],
  [13.45, 46.6],
  [14.2, 48.2],
  [14.65, 49.6],
  [15.4, 51.4],
  [16.6, 53.1],
  [17.0, 54.4],
  [17.8, 55.6],
  [19.0, 57.5],
  [20.4, 58.8],
  [21.6, 59.5],
  [22.55, 59.85],
  [23.6, 58.6],
  [24.1, 57.1],
  [24.8, 56.45],
  [26.28, 56.35],
  [26.75, 56.6],
  [25.6, 57.8],
  [25.3, 61.0],
  [11.0, 61.0],
  [11.0, 42.5],
  [12.45, 43.25]
];

const SOCOTRA_POLY: readonly GeoPt[] = [
  [12.76, 53.55],
  [12.74, 54.12],
  [12.56, 54.46],
  [12.34, 54.24],
  [12.24, 53.68],
  [12.46, 53.36]
];

const HORN_AFRICA_POLY: readonly GeoPt[] = [
  [11.0, 43.0],
  [11.75, 43.5],
  [11.45, 45.8],
  [11.85, 49.8],
  [11.95, 51.3],
  [11.0, 51.3]
];

const IRAN_ZAGROS_POLY: readonly GeoPt[] = [
  [32.5, 47.6],
  [30.1, 49.0],
  [28.9, 50.8],
  [27.45, 52.5],
  [26.75, 54.1],
  [27.15, 55.4],
  [26.85, 56.35],
  [26.75, 56.6],
  [25.6, 57.8],
  [25.3, 61.0],
  [32.5, 61.0]
];

const AFRICA_WEST_POLY: readonly GeoPt[] = [
  [31.45, 30.0],
  [31.35, 32.35],
  [29.9, 32.35],
  [28.1, 33.0],
  [26.5, 34.05],
  [24.2, 35.5],
  [22.0, 36.7],
  [19.6, 37.3],
  [17.8, 38.6],
  [15.5, 40.2],
  [13.8, 42.2],
  [12.5, 43.18],
  [11.0, 43.18],
  [11.0, 30.0]
];

function redSeaEastCoastLon(lat: number): number {
  if (lat >= 28.0) return 34.8 + (29.45 - lat) * 0.48;
  if (lat >= 24.0) return 35.55 + (28.0 - lat) * 0.62;
  if (lat >= 21.4) return 38.0 + (24.0 - lat) * 0.44;
  if (lat >= 17.0) return 39.15 + (21.4 - lat) * 0.75;
  if (lat >= 12.6) return 42.45 + (17.0 - lat) * 0.22;
  return 43.4;
}

export function classifyGeo(
  lat: number,
  lon: number,
  isLandNaturalEarth?: boolean
): {biome: HexBiome; region: string; biomeAr: string; elevationM: number; siteId?: HexSiteId} {
  // Exact 1:1 Natural Earth land/sea mask alignment (derived from land.geojson)
  if (isLandNaturalEarth === false) {
    if (lat > 30.8 && lon < 36.2) {
      return {biome: 'sea', region: 'البحر المتوسط', biomeAr: 'بحر عميق', elevationM: 0};
    }
    if (lon < 43.4 && lat >= 12.5 && lon < 32.5 + (29.8 - lat) * 0.68 + 2.4) {
      return {biome: 'sea', region: 'البحر الأحمر', biomeAr: 'بحر عميق', elevationM: 0};
    }
    if (lon > 47.4 && lon < 56.4 && lat > 23.8 && lat < 30.6) {
      return {biome: 'sea', region: 'الخليج العربي', biomeAr: 'بحر ضحل', elevationM: 0};
    }
    return {
      biome: 'sea',
      region: lon > 56.2 && lat > 23.0 ? 'بحر عُمان' : lon < 51.0 ? 'خليج عدن' : 'بحر العرب',
      biomeAr: 'بحر مفتوح',
      elevationM: 0
    };
  }

  if (isLandNaturalEarth === undefined) {
    if (pointInPoly(lat, lon, MEDITERRANEAN_POLY)) {
      return {biome: 'sea', region: 'البحر المتوسط', biomeAr: 'بحر عميق', elevationM: 0};
    }
    if (pointInPoly(lat, lon, RED_SEA_POLY)) {
      return {biome: 'sea', region: 'البحر الأحمر', biomeAr: 'بحر عميق', elevationM: 0};
    }
    if (pointInPoly(lat, lon, ARABIAN_GULF_POLY)) {
      return {biome: 'sea', region: 'الخليج العربي', biomeAr: 'بحر ضحل', elevationM: 0};
    }
    if (pointInPoly(lat, lon, ARABIAN_SEA_POLY)) {
      if (pointInPoly(lat, lon, SOCOTRA_POLY)) {
        return {biome: 'mountain', region: 'سقطرى', biomeAr: 'جزيرة جبلية', elevationM: 920};
      }
      if (pointInPoly(lat, lon, HORN_AFRICA_POLY)) {
        return {biome: 'neighbor', region: 'القرن الأفريقي', biomeAr: 'أراضٍ مجاورة', elevationM: 640};
      }
      return {
        biome: 'sea',
        region: lon > 56.2 && lat > 23.0 ? 'بحر عُمان' : lon < 51.0 ? 'خليج عدن' : 'بحر العرب',
        biomeAr: 'بحر مفتوح',
        elevationM: 0
      };
    }
  }

  // Clean water-centerline separation between Arabia land and neighboring continents (zero coastline drift)
  const redSeaCenterLon = 32.5 + (29.8 - lat) * 0.62;
  if ((lat < 29.8 && lon < redSeaCenterLon) || (lat < 12.6 && lon < 51.5)) {
    return {
      biome: 'neighbor',
      region: lat < 13.5 ? 'القرن الأفريقي' : 'الضفة الغربية للبحر الأحمر',
      biomeAr: 'أراضٍ مجاورة',
      elevationM: 460
    };
  }
  if ((lat >= 26.5 && lon > 48.6 + (30.2 - lat) * 1.05) || (lat >= 25.4 && lat < 26.5 && lon > 53.5) || (lat > 26.1 && lon > 56.25)) {
    return {biome: 'neighbor', region: 'الهضبة الإيرانية وزاجروس', biomeAr: 'أراضٍ مجاورة', elevationM: 1280};
  }
  if (lat > 31.35 && lon > 38.2) {
    return {biome: 'neighbor', region: 'بلاد الرافدين والشام', biomeAr: 'أراضٍ مجاورة', elevationM: 290};
  }

  for (const s of HEX_HERO_SITE_LIST) {
    const d = Math.hypot((lon - s.lon) * 0.92, (lat - s.lat) * 1.05);
    if (d < 0.38) {
      return {
        biome: 'oasis',
        region: 'واحة ' + s.name,
        biomeAr: 'واحة ومكمن ماء',
        elevationM: s.elevationM,
        siteId: s.id
      };
    }
  }
  if (Math.hypot((lon - 49.59) * 0.92, (lat - 25.38) * 1.05) < 0.42) {
    return {biome: 'oasis', region: 'واحة الأحساء', biomeAr: 'واحة نخيل ومياه', elevationM: 160, siteId: 'alahsa'};
  }

  const coastLon = redSeaEastCoastLon(lat);
  const mtnOffset = lat < 17.5 ? 1.05 : 1.15;
  if (lat >= 13.0 && lat <= 29.2 && lon > coastLon + 0.25 && lon < coastLon + mtnOffset + 1.05) {
    return {
      biome: 'mountain',
      region: lat > 22.5 ? 'جبال الحجاز' : lat > 17.5 ? 'جبال السروات وعسير' : 'مرتفعات اليمن',
      biomeAr: 'سلسلة جبلية (الدرع العربي)',
      elevationM: lat > 22.5 ? 1620 : 2380
    };
  }
  if (lat >= 13.8 && lat <= 17.4 && lon >= 46.2 && lon <= 54.4) {
    const coastalY = 13.3 + ((lon - 46.2) / (54.4 - 46.2)) * 3.8;
    if (lat > coastalY && lat < coastalY + 1.15) {
      return {biome: 'mountain', region: 'مرتفعات حضرموت وظفار', biomeAr: 'حافة جبلية', elevationM: 1450};
    }
  }
  if (lat >= 22.2 && lat <= 26.0 && lon >= 55.8 && lon <= 59.3) {
    const hajarLon = 56.25 + ((26.0 - lat) / 3.8) * 2.75;
    if (Math.abs(lon - hajarLon) < 0.72) {
      return {biome: 'mountain', region: 'جبال الحجر', biomeAr: 'سلسلة جبلية', elevationM: 1920};
    }
  }

  const dKhaybar = Math.hypot((lon - 40.0) * 0.9, (lat - 25.55) * 1.1);
  const dRahat = Math.hypot((lon - 40.05) * 0.9, (lat - 22.7) * 1.1);
  const dKishb = Math.hypot((lon - 41.35) * 0.9, (lat - 22.8) * 1.1);
  if (dKhaybar < 1.1 || dRahat < 1.05 || dKishb < 0.65) {
    return {
      biome: 'harrat',
      region: dKhaybar < 1.1 ? 'حرة خيبر' : dKishb < 0.65 ? 'حرة كشب' : 'حرة رهط',
      biomeAr: 'حرة بركانية بازلتية',
      elevationM: 1480
    };
  }

  const dRub = Math.hypot((lon - 51.0) / 4.7, (lat - 19.8) / 2.5);
  const rubShift = lon > 52.5 ? (lon - 52.5) * 0.25 : 0;
  if (dRub < 1.0 && lat > 16.4 + rubShift && lat < 23.4) {
    return {biome: 'erg', region: 'الربع الخالي', biomeAr: 'بحر رمال وكثبان', elevationM: 340};
  }

  const dNafud = Math.hypot((lon - 40.9) / 2.85, (lat - 28.45) / 1.25);
  if (dNafud < 1.0) {
    return {biome: 'erg', region: 'النفود الكبير', biomeAr: 'بحر رمال وكثبان', elevationM: 840};
  }

  if (lat >= 21.6 && lat <= 28.1) {
    const t = (28.1 - lat) / (28.1 - 21.6);
    const dahnaLon = 43.3 + Math.sin(t * Math.PI * 0.65) * 5.05;
    if (Math.abs(lon - dahnaLon) < 0.58) {
      return {biome: 'erg', region: 'صحراء الدهناء', biomeAr: 'حزام رملي هلالي', elevationM: 540};
    }
  }

  if (lat >= 20.1 && lat <= 26.5) {
    const t = (26.5 - lat) / (26.5 - 20.1);
    const tuwaiqLon = 44.7 + Math.sin(t * Math.PI * 0.78) * 1.9;
    if (Math.abs(lon - tuwaiqLon) < 0.52) {
      return {biome: 'escarpment', region: 'جرف طويق', biomeAr: 'حافة رسوبية وجرف', elevationM: 920};
    }
  }

  return {
    biome: 'plain',
    region: lat > 24.5 ? 'هضبة نجد والشمال' : 'هضبة نجد والجنوب',
    biomeAr: 'هضبة صخرية صحراوية',
    elevationM: 760
  };
}

export function buildHexTiles(): HexTile[] {
  const tiles: HexTile[] = [];
  for (let r = 0; r < HEX_ROWS; r++) {
    for (let c = 0; c < HEX_COLS; c++) {
      const pos = hexToWorld(c, r);
      const ll = hexToLatLon(c, r);
      const geo = classifyGeo(ll.lat, ll.lon, isNaturalEarthLandTile(c, r));
      tiles.push({
        c,
        r,
        x: pos.x,
        y: pos.y,
        lat: ll.lat,
        lon: ll.lon,
        biome: geo.biome,
        region: geo.region,
        biomeAr: geo.biomeAr,
        elevationM: geo.elevationM,
        seed: tileHash(c, r),
        isCoastal: false,
        siteId: geo.siteId ?? null
      });
    }
  }

  // Flag coastal sea tiles for bathymetric shelf glow (inspired by cartographic coastal shading)
  const at = (c: number, r: number) => (c >= 0 && c < HEX_COLS && r >= 0 && r < HEX_ROWS ? tiles[r * HEX_COLS + c] : null);
  for (const t of tiles) {
    if (t.biome !== 'sea') continue;
    const offsets =
      t.r % 2 === 1
        ? [[-1, 0], [1, 0], [0, -1], [1, -1], [0, 1], [1, 1]]
        : [[-1, 0], [1, 0], [-1, -1], [0, -1], [-1, 1], [0, 1]];
    for (const [dc, dr] of offsets) {
      const nb = at(t.c + dc, t.r + dr);
      if (nb && nb.biome !== 'sea') {
        t.isCoastal = true;
        break;
      }
    }
  }

  return tiles;
}
