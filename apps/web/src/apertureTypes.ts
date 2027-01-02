export type DomainId =
  | 'strata'
  | 'anatomy'
  | 'corridor'
  | 'place'
  | 'constellation'
  | 'evidence'
  | 'biome'
  | 'delta';

export type EraId = 'deep' | 'ancient' | 'islamic' | 'states' | 'modern';

export type SignalDepth = 'core' | 'durable' | 'all' | 'stress100k';

export interface ApertureDomain {
  id: DomainId;
  label: string;
  short: string;
  color: string;
  stageLabel: string;
}

export interface ApertureEra {
  id: EraId;
  label: string;
  span: string;
  color: string;
}

export interface ApertureDetail {
  fullTitle: string;
  subtitle: string;
  category: string;
  heritage: string;
  sections: Array<{title: string; text: string}>;
}

// Tuple layout from pipelines/build_aperture_lab_index.py:
// [0:id, 1:title, 2:lon, 3:lat, 4:eraMask, 5:domainIdx, 6:tier, 7:flags, 8:summary, 9:catIdx]
export type RawRecordTuple = [
  string,
  string,
  number,
  number,
  number,
  number,
  number,
  number,
  string,
  number
];

export interface ApertureCorpusRaw {
  format: string;
  counts: {
    total: number;
    curated_core: number;
    durable_corpus: number;
    archive_stream: number;
    non_saudi_gulf: number;
    links: number;
    routes: number;
    geology: number;
  };
  domainCounts: number[];
  eraCounts: Record<EraId, number>;
  domains: ApertureDomain[];
  eras: ApertureEra[];
  categories: string[];
  records: RawRecordTuple[];
  details: Record<string, ApertureDetail>;
  links: Array<[number, number]>;
  routes: Array<Array<[number, number]>>;
  geology: Array<[string, number, number, string]>;
}

export interface ApertureRecord {
  idx: number;
  id: string;
  title: string;
  lon: number;
  lat: number;
  eraMask: number;
  domainIdx: number;
  tier: number; // 0=curated, 1=durable, 2=archive
  flags: number; // bit0=nonSaudiGulf, bit1=heritage, bit2=richStage
  summary: string;
  category: string;
  synthetic?: boolean;
}

export interface ApertureCluster {
  key: string;
  lon: number;
  lat: number;
  label: string;
  total: number;
  weightedScore: number;
  eraCounts: [number, number, number, number, number];
  domainCounts: [number, number, number, number, number, number, number, number];
  dominantDomain: number;
  recordIndices: number[];
  leadIdx: number;
  curatedCount: number;
  hasHeritage: boolean;
}

export const ERA_BITS: readonly number[] = [1, 2, 4, 8, 16];

export const HOTSPOT_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  lon: number;
  lat: number;
  zoom: number;
  hint: string;
}> = [
  {id: 'peninsula', label: 'الجزيرة كاملة', lon: 45.2, lat: 23.6, zoom: 1.0, hint: 'أفق الجزيرة'},
  {id: 'riyadh', label: 'الرياض (أشد تزاحم)', lon: 46.72, lat: 24.67, zoom: 3.1, hint: '4,503 سجلًا'},
  {id: 'madinah', label: 'المدينة المنورة', lon: 39.61, lat: 24.47, zoom: 3.2, hint: '697 سجلًا / 5 حقب'},
  {id: 'hejaz', label: 'مكة وجدة', lon: 39.5, lat: 21.45, zoom: 3.0, hint: '1,683 سجلًا'},
  {id: 'alula', label: 'الحِجر والعلا', lon: 37.92, lat: 26.72, zoom: 3.4, hint: 'طبقات زمنية وشواهد'},
  {id: 'eastern', label: 'الشرقية والخليج', lon: 50.11, lat: 26.25, zoom: 2.9, hint: '1,017 سجلًا'},
  {id: 'continents', label: 'عبر القارات', lon: 48.0, lat: 21.0, zoom: 0.34, hint: 'الأفق العالمي'}
];

export function hydrateRecords(raw: ApertureCorpusRaw): ApertureRecord[] {
  const cats = raw.categories;
  const out: ApertureRecord[] = new Array(raw.records.length);
  for (let i = 0; i < raw.records.length; i++) {
    const r = raw.records[i];
    out[i] = {
      idx: i,
      id: r[0],
      title: r[1],
      lon: r[2],
      lat: r[3],
      eraMask: r[4],
      domainIdx: r[5],
      tier: r[6],
      flags: r[7],
      summary: r[8],
      category: cats[r[9]] ?? 'معارف عامة'
    };
  }
  return out;
}

/**
 * Explicitly labeled synthetic stress multiplier (~97,632 records) strictly for
 * testing visual decluttering and 60fps scalability beyond the real 24,408 corpus.
 */
export function buildSyntheticStressRecords(base: ApertureRecord[]): ApertureRecord[] {
  const out = base.slice();
  let nextIdx = base.length;
  for (let clone = 1; clone <= 3; clone++) {
    for (let i = 0; i < base.length; i++) {
      const src = base[i];
      const hash = Math.sin(i * 12.9898 + clone * 78.233) * 43758.5453;
      const fracA = hash - Math.floor(hash);
      const hash2 = Math.sin(i * 39.346 + clone * 11.135) * 24634.6345;
      const fracB = hash2 - Math.floor(hash2);
      const jLon = (fracA - 0.5) * 0.42;
      const jLat = (fracB - 0.5) * 0.34;
      out.push({
        idx: nextIdx++,
        id: `${src.id}__syn_${clone}`,
        title: `${src.title} [اختبار كثافة #${clone}]`,
        lon: Math.max(-179, Math.min(179, Number((src.lon + jLon).toFixed(4)))),
        lat: Math.max(-58, Math.min(78, Number((src.lat + jLat).toFixed(4)))),
        eraMask: src.eraMask,
        domainIdx: src.domainIdx,
        tier: src.tier === 0 ? 1 : src.tier,
        flags: src.flags & ~4,
        summary: `سجل اصطناعي لمحاكاة ضغط 100 ألف عنصر (مشتق موضعيًا من نطاق ${src.category}).`,
        category: src.category,
        synthetic: true
      });
    }
  }
  return out;
}

export function buildAdjacency(
  recordCount: number,
  links: Array<[number, number]>
): Int32Array[] {
  const counts = new Int32Array(recordCount);
  for (let i = 0; i < links.length; i++) {
    const [a, b] = links[i];
    if (a < recordCount && b < recordCount) {
      counts[a]++;
      counts[b]++;
    }
  }
  const adj: Int32Array[] = new Array(recordCount);
  const pos = new Int32Array(recordCount);
  for (let i = 0; i < recordCount; i++) {
    adj[i] = new Int32Array(counts[i]);
  }
  for (let i = 0; i < links.length; i++) {
    const [a, b] = links[i];
    if (a < recordCount && b < recordCount) {
      adj[a][pos[a]++] = b;
      adj[b][pos[b]++] = a;
    }
  }
  return adj;
}

const KNOWN_HUB_NAMES: ReadonlyArray<{name: string; lon: number; lat: number; tol: number}> = [
  {name: 'الرياض', lon: 46.72, lat: 24.68, tol: 0.55},
  {name: 'الدرعية', lon: 46.57, lat: 24.73, tol: 0.14},
  {name: 'مكة المكرمة', lon: 39.83, lat: 21.42, tol: 0.35},
  {name: 'جدة', lon: 39.19, lat: 21.49, tol: 0.35},
  {name: 'المدينة المنورة', lon: 39.61, lat: 24.47, tol: 0.55},
  {name: 'الحِجر والعلا', lon: 37.92, lat: 26.72, tol: 0.6},
  {name: 'الدمام والظهران', lon: 50.11, lat: 26.44, tol: 0.45},
  {name: 'الأحساء', lon: 49.59, lat: 25.38, tol: 0.5},
  {name: 'القصيم وبريدة', lon: 43.97, lat: 26.33, tol: 0.65},
  {name: 'أبها وعسير', lon: 42.5, lat: 18.22, tol: 0.55},
  {name: 'جازان وفرسان', lon: 42.55, lat: 16.9, tol: 0.55},
  {name: 'نجران وبئر حِمى', lon: 44.2, lat: 17.65, tol: 0.7},
  {name: 'تبوك', lon: 36.53, lat: 28.41, tol: 0.65},
  {name: 'حائل', lon: 41.7, lat: 27.52, tol: 0.65},
  {name: 'الجوف ودومة الجندل', lon: 39.87, lat: 29.81, tol: 0.75},
  {name: 'قرية الفاو', lon: 45.17, lat: 19.77, tol: 0.45},
  {name: 'دبي والشارقة (نطاق خليجي)', lon: 55.3, lat: 25.25, tol: 0.6},
  {name: 'الدوحة (نطاق خليجي)', lon: 51.53, lat: 25.29, tol: 0.5},
  {name: 'الكويت (نطاق خليجي)', lon: 47.98, lat: 29.37, tol: 0.5},
  {name: 'مسقط وعُمان', lon: 58.41, lat: 23.59, tol: 0.7},
  {name: 'بغداد والرافدين', lon: 44.36, lat: 33.35, tol: 0.9},
  {name: 'دمشق والشام', lon: 36.3, lat: 33.51, tol: 0.9},
  {name: 'القاهرة ومصر', lon: 31.24, lat: 30.04, tol: 1.1},
  {name: 'المحيط الهندي', lon: 69.0, lat: 5.0, tol: 2.0},
  {name: 'سان فرانسيسكو', lon: -122.4, lat: 37.77, tol: 2.0},
  {name: 'جاوة وأرخبيل الملايو', lon: 110.0, lat: -7.5, tol: 3.0},
  {name: 'ملقا', lon: 102.26, lat: 2.19, tol: 2.5},
  {name: 'زنجبار وشرق أفريقيا', lon: 39.2, lat: -6.16, tol: 2.5}
];

function resolveHubLabel(lon: number, lat: number, fallbackTitle: string): string {
  for (let i = 0; i < KNOWN_HUB_NAMES.length; i++) {
    const h = KNOWN_HUB_NAMES[i];
    if (Math.abs(lon - h.lon) <= h.tol && Math.abs(lat - h.lat) <= h.tol) {
      return h.name;
    }
  }
  return fallbackTitle.split(/\s*[—–:]\s*/)[0].trim() || fallbackTitle;
}

export function aggregateApertureClusters(params: {
  records: ApertureRecord[];
  signalDepth: SignalDepth;
  eraMaskFilter: number; // 0 = all eras
  domainFilter: number | null; // null = all domains
  saudiScopeOnly: boolean;
  balancedEraEquity: boolean;
  zoom: number;
  searchQuery: string;
}): {
  clusters: ApertureCluster[];
  visibleCount: number;
  recordToCluster: Map<number, ApertureCluster>;
} {
  const {
    records,
    signalDepth,
    eraMaskFilter,
    domainFilter,
    saudiScopeOnly,
    balancedEraEquity,
    zoom,
    searchQuery
  } = params;

  const maxTier = signalDepth === 'core' ? 0 : signalDepth === 'durable' ? 1 : 2;
  const q = searchQuery.trim().toLowerCase();

  // Adaptive spatial bucket size in degrees based on camera zoom
  const cellDeg =
    zoom < 0.45 ? 4.2 : zoom < 0.85 ? 1.85 : zoom < 1.55 ? 0.95 : zoom < 2.6 ? 0.42 : 0.16;

  interface Bucket {
    sumLon: number;
    sumLat: number;
    total: number;
    weightedScore: number;
    eraCounts: [number, number, number, number, number];
    domainCounts: [number, number, number, number, number, number, number, number];
    recordIndices: number[];
    leadIdx: number;
    leadRank: number;
    curatedCount: number;
    hasHeritage: boolean;
  }

  const buckets = new Map<string, Bucket>();
  let visibleCount = 0;

  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (r.tier > maxTier) continue;
    if (saudiScopeOnly && (r.flags & 1) !== 0) continue;
    if (eraMaskFilter !== 0 && (r.eraMask & eraMaskFilter) === 0) continue;
    if (domainFilter !== null && r.domainIdx !== domainFilter) continue;
    if (q && !r.title.toLowerCase().includes(q) && !r.summary.toLowerCase().includes(q) && !r.category.toLowerCase().includes(q)) {
      continue;
    }

    visibleCount++;
    const gx = Math.floor(r.lon / cellDeg);
    const gy = Math.floor(r.lat / cellDeg);
    const key = `${gx}:${gy}`;

    let b = buckets.get(key);
    if (!b) {
      b = {
        sumLon: 0,
        sumLat: 0,
        total: 0,
        weightedScore: 0,
        eraCounts: [0, 0, 0, 0, 0],
        domainCounts: [0, 0, 0, 0, 0, 0, 0, 0],
        recordIndices: [],
        leadIdx: i,
        leadRank: -1,
        curatedCount: 0,
        hasHeritage: false
      };
      buckets.set(key, b);
    }

    b.sumLon += r.lon;
    b.sumLat += r.lat;
    b.total++;
    b.domainCounts[r.domainIdx]++;
    b.recordIndices.push(i);
    if (r.tier === 0) b.curatedCount++;
    if ((r.flags & 2) !== 0) b.hasHeritage = true;

    let eraWeight = 1;
    for (let e = 0; e < 5; e++) {
      if ((r.eraMask & ERA_BITS[e]) !== 0) {
        b.eraCounts[e]++;
        if (balancedEraEquity && e < 4) eraWeight = Math.max(eraWeight, 6);
      }
    }
    b.weightedScore += (r.tier === 0 ? 4 : r.tier === 1 ? 1.4 : 0.45) * eraWeight;

    const rank =
      (r.tier === 0 ? 1000 : r.tier === 1 ? 200 : 20) +
      ((r.flags & 4) !== 0 ? 500 : 0) +
      ((r.flags & 2) !== 0 ? 300 : 0) +
      ((r.eraMask & 15) !== 0 ? 120 : 0);
    if (rank > b.leadRank) {
      b.leadRank = rank;
      b.leadIdx = i;
    }
  }

  const clusters: ApertureCluster[] = [];
  const recordToCluster = new Map<number, ApertureCluster>();

  for (const [key, b] of buckets.entries()) {
    const lon = b.sumLon / b.total;
    const lat = b.sumLat / b.total;
    let dom = 0;
    let domMax = -1;
    for (let d = 0; d < 8; d++) {
      if (b.domainCounts[d] > domMax) {
        domMax = b.domainCounts[d];
        dom = d;
      }
    }
    const leadRec = records[b.leadIdx];
    const label = b.total >= 6 ? resolveHubLabel(lon, lat, leadRec.title) : leadRec.title.split(/\s*[—–:]\s*/)[0].trim();

    const cl: ApertureCluster = {
      key,
      lon,
      lat,
      label,
      total: b.total,
      weightedScore: b.weightedScore,
      eraCounts: b.eraCounts,
      domainCounts: b.domainCounts,
      dominantDomain: dom,
      recordIndices: b.recordIndices,
      leadIdx: b.leadIdx,
      curatedCount: b.curatedCount,
      hasHeritage: b.hasHeritage
    };
    clusters.push(cl);
    for (let k = 0; k < b.recordIndices.length; k++) {
      recordToCluster.set(b.recordIndices[k], cl);
    }
  }

  clusters.sort((a, b) =>
    balancedEraEquity ? b.weightedScore - a.weightedScore : b.total - a.total
  );

  return {clusters, visibleCount, recordToCluster};
}
