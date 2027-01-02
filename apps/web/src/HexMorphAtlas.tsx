import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type WheelEvent
} from 'react';
import {
  HEX_BIOME_STYLE,
  HEX_R,
  WORLD_H,
  WORLD_LAT_MAX,
  WORLD_LAT_MIN,
  WORLD_LON_MAX,
  WORLD_LON_MIN,
  WORLD_W,
  buildHexTiles,
  haversineKm,
  latLonToWorld
} from './hexAtlasData';
import {traceHex} from './hexCanvasHelpers';
import {
  ERA_BITS,
  HOTSPOT_PRESETS,
  aggregateApertureClusters,
  buildAdjacency,
  buildSyntheticStressRecords,
  hydrateRecords,
  type ApertureCluster,
  type ApertureCorpusRaw,
  type ApertureRecord,
  type SignalDepth
} from './apertureTypes';
import HexMorphCutaway, {buildDynamicHexStory, type DynamicHexStory} from './HexMorphCutaway';
import './hexMorph.css';

type ChromaticMode = 'geography' | 'density';

interface CrackedPetal {
  domainIdx: number;
  label: string;
  emblem: string;
  color: string;
  count: number;
  records: ApertureRecord[];
  offsetX: number;
  offsetY: number;
}

const DOMAIN_EMBLEMS = ['▲', '⌂', '↝', '◈', '★', '✎', '❖', '◷'] as const;
const ERA_STRATA_COLORS = ['#c97848', '#d9a44b', '#3f9fb5', '#3d8f68', '#8b6ea8'] as const;

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function heatColorForCount(count: number): string {
  const n = Math.min(1, Math.log2(count + 1) / 12.2);
  if (n < 0.25) return '#f2e2be';
  if (n < 0.5) return '#e5b768';
  if (n < 0.72) return '#d07a40';
  if (n < 0.88) return '#a9412e';
  return '#76211e';
}

function hexVerts(cx: number, cy: number, r: number): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 30);
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}

function draw25DStackedHex(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  r: number,
  eraCounts: readonly [number, number, number, number, number],
  total: number,
  densityMorph: number,
  isSelected: boolean,
  isHovered: boolean,
  topEmblem: string
) {
  // Logarithmic stack height (1..5 crisp slices) so 4,503 rises majestically without blocking map!
  const activeEras: number[] = [];
  for (let e = 0; e < 5; e++) {
    if (eraCounts[e] > 0) activeEras.push(e);
  }
  const logSlices = Math.max(1, Math.min(5, Math.round(Math.log2(total + 1) * 0.45)));
  const sliceCount = Math.max(logSlices, Math.min(5, activeEras.length));
  const sliceH = Math.max(3.2, Math.min(5.2, r * 0.24));
  const totalLift = sliceCount * sliceH;

  // Soft cast ground shadow (SE warm ink shadow)
  ctx.save();
  ctx.fillStyle = 'rgba(20, 16, 11, 0.32)';
  traceHex(ctx, sx + 4 + totalLift * 0.18, sy + 5 + totalLift * 0.22, r * 1.03);
  ctx.fill();

  // Draw extruded side-wall slices bottom -> top (Channel 3: Temporal Stratigraphy on side walls!)
  for (let s = 0; s < sliceCount; s++) {
    const yBase = sy - s * sliceH;
    const yTop = yBase - sliceH;
    const eraIdx = activeEras.length > 0 ? activeEras[Math.min(activeEras.length - 1, Math.floor((s / sliceCount) * activeEras.length))] : 4;
    const sideColor = densityMorph > 0.55 ? heatColorForCount(total) : ERA_STRATA_COLORS[eraIdx];

    const vBase = hexVerts(sx, yBase, r);
    const vTop = hexVerts(sx, yTop, r);

    // Front-facing beveled side walls (bottom-right, bottom, bottom-left faces: vertices 0->1->2->3)
    ctx.beginPath();
    ctx.moveTo(vTop[0][0], vTop[0][1]);
    ctx.lineTo(vTop[1][0], vTop[1][1]);
    ctx.lineTo(vTop[2][0], vTop[2][1]);
    ctx.lineTo(vTop[3][0], vTop[3][1]);
    ctx.lineTo(vBase[3][0], vBase[3][1]);
    ctx.lineTo(vBase[2][0], vBase[2][1]);
    ctx.lineTo(vBase[1][0], vBase[1][1]);
    ctx.lineTo(vBase[0][0], vBase[0][1]);
    ctx.closePath();
    ctx.fillStyle = sideColor;
    ctx.fill();
    ctx.strokeStyle = 'rgba(30, 22, 14, 0.42)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }

  // Top face lifted by totalLift (Channel 1/4: Parchment Geography top OR Density Heat top)
  const topY = sy - totalLift;
  traceHex(ctx, sx, topY, r);
  if (densityMorph > 0.05) {
    ctx.fillStyle = heatColorForCount(total);
  } else {
    ctx.fillStyle = isSelected ? '#fff6de' : isHovered ? '#fbf0d4' : '#f3e5c7';
  }
  ctx.fill();

  ctx.strokeStyle = isSelected ? '#b8761e' : isHovered ? '#d49a3a' : 'rgba(62, 46, 28, 0.65)';
  ctx.lineWidth = isSelected ? 2.4 : isHovered ? 1.8 : 1.1;
  ctx.stroke();

  // Subtle sunlit NW bevel rim on top face
  const tv = hexVerts(sx, topY, r - 1.5);
  ctx.beginPath();
  ctx.moveTo(tv[3][0], tv[3][1]);
  ctx.lineTo(tv[4][0], tv[4][1]);
  ctx.lineTo(tv[5][0], tv[5][1]);
  ctx.strokeStyle = 'rgba(255, 250, 236, 0.55)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Top face engraved emblem + count
  const darkText = densityMorph > 0.55 && total > 350 ? '#fff6e4' : '#2a2016';
  ctx.fillStyle = darkText;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (r >= 15) {
    ctx.font = '700 10px system-ui, Tahoma, Arial, sans-serif';
    ctx.fillText(topEmblem, sx, topY - 4.5);
    ctx.font = '700 9.5px system-ui, Tahoma, Arial, sans-serif';
    ctx.fillText(total >= 1000 ? `${(total / 1000).toFixed(1)}k` : String(total), sx, topY + 6.5);
  } else {
    ctx.font = '700 8.5px system-ui, Tahoma, Arial, sans-serif';
    ctx.fillText(String(total), sx, topY + 0.5);
  }
  ctx.restore();
}

export default function HexMorphAtlas() {
  const tiles = useMemo(() => buildHexTiles(), []);
  const [corpus, setCorpus] = useState<ApertureCorpusRaw | null>(null);
  const [loadError, setLoadError] = useState('');
  const [baseRecords, setBaseRecords] = useState<ApertureRecord[]>([]);
  const [stressRecords, setStressRecords] = useState<ApertureRecord[] | null>(null);
  const [adjacency, setAdjacency] = useState<Int32Array[]>([]);

  // Orthogonal Chromatic & Temporal Controls (Morph state — ZERO abrupt jumps!)
  const [colorMode, setColorMode] = useState<ChromaticMode>('geography');
  const [signalDepth, setSignalDepth] = useState<SignalDepth>('all');
  const [eraFilter, setEraFilter] = useState<number>(0); // 0 = all, else ERA_BITS[idx]
  const [saudiScopeOnly, setSaudiScopeOnly] = useState<boolean>(true);
  const [showRoutes, setShowRoutes] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [zoomTier, setZoomTier] = useState<number>(1.0);
  const [frameMs, setFrameMs] = useState<number>(0);

  // Morph Phase 2: Cracked Hex + Peelable Isometric Strata Stack
  const [crackedFocus, setCrackedFocus] = useState<{key: string; lon: number; lat: number} | null>(null);
  const [peeledEras, setPeeledEras] = useState<number>(0); // bitmask of peeled/hidden eras on the cracked hex!
  const [selectedPetalDomain, setSelectedPetalDomain] = useState<number | null>(null);
  const [hoveredCluster, setHoveredCluster] = useState<ApertureCluster | null>(null);
  const [hoveredPetalIdx, setHoveredPetalIdx] = useState<number | null>(null);

  // Morph Phase 3: In-Canvas Warm Parchment Cutaway (37% left, 63% live hex map!)
  const [cutawayRecord, setCutawayRecord] = useState<ApertureRecord | null>(null);

  // Morph Phase 4: On-Map Dynamic GeoGlobeTales Story Choreography
  const [activeStory, setActiveStory] = useState<DynamicHexStory | null>(null);
  const [storyBeatIdx, setStoryBeatIdx] = useState<number>(0);
  const [storyPlaying, setStoryPlaying] = useState<boolean>(false);
  const [kineticDisplay, setKineticDisplay] = useState<number>(0);

  // Refs for 60fps Canvas2D + smooth Morph interpolations
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const worldImgRef = useRef<HTMLImageElement | null>(null);
  const arabiaImgRef = useRef<HTMLImageElement | null>(null);
  const scheduleRenderRef = useRef<() => void>(() => {});
  const dragRef = useRef({active: false, moved: 0, sx: 0, sy: 0, cx: 0, cy: 0});
  const camRef = useRef({
    x: WORLD_W * 0.5,
    y: WORLD_H * 0.535,
    zoom: 0.67,
    tx: WORLD_W * 0.5,
    ty: WORLD_H * 0.535,
    tz: 0.67
  });
  const morphRef = useRef({
    density: 0,
    targetDensity: 0,
    crack: 0,
    targetCrack: 0,
    storyRibbon: 0
  });
  const clusterHitsRef = useRef<Array<{cl: ApertureCluster; sx: number; sy: number; r: number}>>([]);
  const petalHitsRef = useRef<Array<{petal: CrackedPetal; idx: number; sx: number; sy: number; r: number}>>([]);

  const globalWorldBounds = useMemo(() => {
    const tl = latLonToWorld(WORLD_LAT_MAX, WORLD_LON_MIN);
    const br = latLonToWorld(WORLD_LAT_MIN, WORLD_LON_MAX);
    return {x: tl.x, y: tl.y, w: br.x - tl.x, h: br.y - tl.y};
  }, []);

  // Load real 24,408-record corpus index
  useEffect(() => {
    const c = new AbortController();
    fetch('/lab/aperture-corpus.json', {signal: c.signal})
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<ApertureCorpusRaw>;
      })
      .then((data) => {
        if (c.signal.aborted) return;
        const recs = hydrateRecords(data);
        setCorpus(data);
        setBaseRecords(recs);
        setAdjacency(buildAdjacency(recs.length, data.links));
      })
      .catch((err) => {
        if (!c.signal.aborted) {
          setLoadError(`تعذر تحميل فهرس الـ 24,408 سجلًا (${String(err)}).`);
        }
      });
    return () => c.abort();
  }, []);

  // Load warm Natural Earth relief basemaps
  useEffect(() => {
    let cancelled = false;
    const w = new Image();
    w.decoding = 'async';
    w.onload = () => {
      if (!cancelled) {
        worldImgRef.current = w;
        scheduleRenderRef.current();
      }
    };
    w.src = '/maps/world-relief.webp';

    const a = new Image();
    a.decoding = 'async';
    a.onload = () => {
      if (!cancelled) {
        arabiaImgRef.current = a;
        scheduleRenderRef.current();
      }
    };
    a.src = '/maps/arabia-detail.webp';
    return () => {
      cancelled = true;
    };
  }, []);

  // Lazy synthetic 97k stress dataset
  useEffect(() => {
    if (signalDepth === 'stress100k' && !stressRecords && baseRecords.length > 0) {
      setStressRecords(buildSyntheticStressRecords(baseRecords));
    }
  }, [signalDepth, stressRecords, baseRecords]);

  const activeRecords = useMemo(
    () => (signalDepth === 'stress100k' && stressRecords ? stressRecords : baseRecords),
    [signalDepth, stressRecords, baseRecords]
  );

  // Effective era filter: user timeline filter (Story mode keeps rich contextual hexes softened!)
  const effectiveEraFilter = eraFilter;

  // Spatial aggregation across 24,408 or 97,632 records
  const aggregated = useMemo(
    () =>
      aggregateApertureClusters({
        records: activeRecords,
        signalDepth,
        eraMaskFilter: effectiveEraFilter,
        domainFilter: null,
        saudiScopeOnly,
        balancedEraEquity: true,
        zoom: zoomTier,
        searchQuery
      }),
    [activeRecords, signalDepth, effectiveEraFilter, saudiScopeOnly, zoomTier, searchQuery]
  );

  // Resolve cracked cluster across zoom tiers seamlessly
  const crackedCluster = useMemo(() => {
    if (!crackedFocus || aggregated.clusters.length === 0) return null;
    const exact = aggregated.clusters.find((c) => c.key === crackedFocus.key);
    if (exact) return exact;
    let best: ApertureCluster | null = null;
    let bestD = Infinity;
    for (let i = 0; i < aggregated.clusters.length; i++) {
      const c = aggregated.clusters[i];
      const d = Math.hypot(c.lon - crackedFocus.lon, c.lat - crackedFocus.lat);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best && bestD < 2.2 ? best : null;
  }, [crackedFocus, aggregated.clusters]);

  // Build the 7 Cracked Sub-Hexes (1 center + 6 surrounding petals!) respecting Peeled Strata!
  const crackedPetals = useMemo((): CrackedPetal[] => {
    if (!crackedCluster || !corpus) return [];
    const byDomain: ApertureRecord[][] = [[], [], [], [], [], [], [], []];
    const allowedMask = 31 & ~peeledEras;

    for (let i = 0; i < crackedCluster.recordIndices.length; i++) {
      const r = activeRecords[crackedCluster.recordIndices[i]];
      if (!r) continue;
      if (allowedMask !== 0 && (r.eraMask & allowedMask) === 0) continue;
      byDomain[r.domainIdx].push(r);
    }

    const score = (x: ApertureRecord) =>
      (x.tier === 0 ? 1000 : x.tier === 1 ? 220 : 20) +
      ((x.flags & 4) !== 0 ? 500 : 0) +
      ((x.flags & 2) !== 0 ? 250 : 0) +
      ((x.eraMask & 15) !== 0 ? 180 : 0);

    const populated = byDomain
      .map((recs, dIdx) => {
        recs.sort((a, b) => score(b) - score(a));
        const dom = corpus.domains[dIdx];
        return {
          domainIdx: dIdx,
          label: dom.short,
          emblem: DOMAIN_EMBLEMS[dIdx],
          color: dom.color,
          count: recs.length,
          records: recs
        };
      })
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 7);

    // Position 1 in center + up to 6 around a crisp hexagonal rosette (60° intervals)
    const ringRadius = 74;
    return populated.map((item, idx) => {
      if (idx === 0) {
        return {...item, offsetX: 0, offsetY: 0};
      }
      const ang = ((idx - 1) * 60 - 90) * (Math.PI / 180);
      return {
        ...item,
        offsetX: Math.cos(ang) * ringRadius,
        offsetY: Math.sin(ang) * ringRadius
      };
    });
  }, [crackedCluster, corpus, activeRecords, peeledEras]);

  const unpeeledTotal = useMemo(
    () => crackedPetals.reduce((acc, p) => acc + p.count, 0),
    [crackedPetals]
  );

  // Sync smooth morph targets
  useEffect(() => {
    morphRef.current.targetDensity = colorMode === 'density' ? 1 : 0;
    morphRef.current.targetCrack = crackedCluster && !activeStory ? 1 : 0;
    scheduleRenderRef.current();
  }, [colorMode, crackedCluster, activeStory]);

  const flyTo = useCallback((lon: number, lat: number, zoom: number) => {
    const wp = latLonToWorld(lat, lon);
    const cam = camRef.current;
    cam.tx = wp.x;
    cam.ty = wp.y;
    cam.tz = zoom;
    scheduleRenderRef.current();
  }, []);

  const crackCluster = useCallback((cl: ApertureCluster) => {
    setActiveStory(null);
    setStoryPlaying(false);
    setCrackedFocus({key: cl.key, lon: cl.lon, lat: cl.lat});
    setPeeledEras(0);
    setSelectedPetalDomain(null);
    setCutawayRecord(null);
    morphRef.current.crack = 0;
    morphRef.current.targetCrack = 1;
    const wp = latLonToWorld(cl.lat, cl.lon);
    camRef.current.tx = wp.x;
    camRef.current.ty = wp.y;
    camRef.current.tz = Math.max(camRef.current.tz, 1.55);
    scheduleRenderRef.current();
  }, []);

  // Launch On-Map Dynamic GeoGlobeTales Story Morph from ANY hex!
  const startDynamicStory = useCallback(() => {
    if (!crackedCluster || !corpus) return;
    const story = buildDynamicHexStory({
      cluster: crackedCluster,
      records: activeRecords,
      adjacency,
      baseRecords,
      domains: corpus.domains,
      eras: corpus.eras
    });
    if (story.beats.length === 0) return;
    // Morph smoothly: fold Cutaway & Cracked rosette so 100% of the illustrated hex map opens up!
    setCutawayRecord(null);
    setSelectedPetalDomain(null);
    setActiveStory(story);
    setStoryBeatIdx(0);
    setStoryPlaying(false);
    morphRef.current.storyRibbon = 0;
    const b0 = story.beats[0];
    flyTo(b0.lon, b0.lat, 1.15);
  }, [crackedCluster, corpus, activeRecords, adjacency, baseRecords, flyTo]);

  // Choreograph camera + kinetic counter on Story Beat change
  useEffect(() => {
    if (!activeStory) return;
    const beat = activeStory.beats[storyBeatIdx];
    if (!beat) return;
    const prev = storyBeatIdx > 0 ? activeStory.beats[storyBeatIdx - 1] : beat;
    const hopKm = haversineKm([prev.lon, prev.lat], [beat.lon, beat.lat]);
    if (hopKm > 80) {
      // Frame both origin and destination smoothly so the full golden trajectory glides across hexes!
      const midLon = (prev.lon + beat.lon) * 0.5;
      const midLat = (prev.lat + beat.lat) * 0.5;
      flyTo(midLon, midLat, hopKm > 600 ? 0.72 : 0.92);
    } else {
      flyTo(beat.lon, beat.lat, 1.18);
    }
    morphRef.current.storyRibbon = 0;

    // Smooth kinetic counter easing (GeoGlobeTales signature!)
    const target = beat.counterValue;
    const startTs = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const u = Math.min(1, (now - startTs) / 680);
      const eased = 1 - Math.pow(1 - u, 3);
      setKineticDisplay(Math.round(target * eased));
      if (u < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [activeStory, storyBeatIdx, flyTo]);

  // Auto-advance timer when Story is playing
  useEffect(() => {
    if (!activeStory || !storyPlaying) return;
    const id = window.setInterval(() => {
      setStoryBeatIdx((prev) => (prev + 1) % activeStory.beats.length);
    }, 4200);
    return () => window.clearInterval(id);
  }, [activeStory, storyPlaying]);

  // Cutaway peer list & connected records
  const cutawayPeers = useMemo(() => {
    if (!cutawayRecord) return [] as ApertureRecord[];
    if (selectedPetalDomain !== null) {
      const p = crackedPetals.find((x) => x.domainIdx === selectedPetalDomain);
      if (p) return p.records;
    }
    return crackedPetals[0]?.records ?? [cutawayRecord];
  }, [cutawayRecord, selectedPetalDomain, crackedPetals]);

  const cutawayRelated = useMemo(() => {
    if (!cutawayRecord || cutawayRecord.idx >= adjacency.length) return [] as ApertureRecord[];
    const edges = adjacency[cutawayRecord.idx];
    const out: ApertureRecord[] = [];
    for (let i = 0; i < edges.length && out.length < 10; i++) {
      const r = baseRecords[edges[i]];
      if (r) out.push(r);
    }
    return out;
  }, [cutawayRecord, adjacency, baseRecords]);

  const cutawaySpotNeighbors = useMemo(() => {
    if (!crackedCluster) return cutawayRecord ? [cutawayRecord] : [];
    return crackedCluster.recordIndices
      .slice(0, 120)
      .map((i) => activeRecords[i])
      .filter((x): x is ApertureRecord => Boolean(x));
  }, [crackedCluster, activeRecords, cutawayRecord]);

  // Latest render state ref for zero-rebind 60fps Canvas loop
  const renderStateRef = useRef({
    clusters: aggregated.clusters,
    routes: corpus?.routes ?? [],
    showRoutes,
    crackedCluster,
    crackedPetals,
    unpeeledTotal,
    hoveredCluster,
    hoveredPetalIdx,
    selectedPetalDomain,
    cutawayRecord,
    cutawayRelated,
    activeStory,
    storyBeatIdx,
    eraFilter: effectiveEraFilter
  });
  renderStateRef.current = {
    clusters: aggregated.clusters,
    routes: corpus?.routes ?? [],
    showRoutes,
    crackedCluster,
    crackedPetals,
    unpeeledTotal,
    hoveredCluster,
    hoveredPetalIdx,
    selectedPetalDomain,
    cutawayRecord,
    cutawayRelated,
    activeStory,
    storyBeatIdx,
    eraFilter: effectiveEraFilter
  };

  // Live automated verification telemetry
  useEffect(() => {
    (window as unknown as {__SATAC_MORPH_METRICS__?: Record<string, unknown>}).__SATAC_MORPH_METRICS__ = {
      corpusTotal: corpus?.counts.total ?? 0,
      activeRecords: activeRecords.length,
      visibleRecords: aggregated.visibleCount,
      clusterCount: aggregated.clusters.length,
      colorMode,
      crackedSpot: crackedCluster?.label ?? null,
      crackedTotal: crackedCluster?.total ?? 0,
      unpeeledTotal,
      peeledEras,
      crackedPetalCount: crackedPetals.length,
      cutawayOpen: Boolean(cutawayRecord),
      storyOpen: Boolean(activeStory),
      storyBeats: activeStory?.beats.length ?? 0,
      syntheticMode: signalDepth === 'stress100k',
      frameMs
    };
  }, [
    corpus,
    activeRecords.length,
    aggregated.visibleCount,
    aggregated.clusters.length,
    colorMode,
    crackedCluster,
    unpeeledTotal,
    peeledEras,
    crackedPetals.length,
    cutawayRecord,
    activeStory,
    signalDepth,
    frameMs
  ]);

  // Main 60fps Warm usaciv 2.5D Hex + Chromatic Yielding + Cracking + On-Map Story Renderer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTs = 0;
    let lastZoomQ = 1.0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      requestFrame();
    };

    const requestFrame = () => {
      if (!rafId) rafId = requestAnimationFrame(render);
    };
    scheduleRenderRef.current = requestFrame;

    const render = () => {
      rafId = 0;
      const t0 = performance.now();
      const dt = lastTs > 0 ? Math.min(0.2, Math.max(0.008, (t0 - lastTs) / 1000)) : 1 / 60;
      lastTs = t0;

      const cam = camRef.current;
      const lerp = 1 - Math.exp(-8.0 * dt);
      cam.x += (cam.tx - cam.x) * lerp;
      cam.y += (cam.ty - cam.y) * lerp;
      cam.zoom += (cam.tz - cam.zoom) * lerp;
      if (Math.abs(cam.tx - cam.x) < 0.35) cam.x = cam.tx;
      if (Math.abs(cam.ty - cam.y) < 0.35) cam.y = cam.ty;
      if (Math.abs(cam.tz - cam.zoom) < 0.002) cam.zoom = cam.tz;

      // Smooth Chromatic Yielding & Cracking & Story Ribbon morphs
      const m = morphRef.current;
      m.density += (m.targetDensity - m.density) * Math.min(1, dt * 7.5);
      if (Math.abs(m.targetDensity - m.density) < 0.005) m.density = m.targetDensity;
      m.crack += (m.targetCrack - m.crack) * Math.min(1, dt * 8.5);
      if (Math.abs(m.targetCrack - m.crack) < 0.005) m.crack = m.targetCrack;
      if (renderStateRef.current.activeStory && m.storyRibbon < 1) {
        m.storyRibbon = Math.min(1, m.storyRibbon + dt * 1.45);
      }

      const qz = cam.zoom < 0.45 ? 0.35 : cam.zoom < 0.85 ? 0.65 : cam.zoom < 1.55 ? 1.15 : cam.zoom < 2.6 ? 2.0 : 3.2;
      if (Math.abs(qz - lastZoomQ) > 0.05) {
        lastZoomQ = qz;
        setZoomTier(qz);
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const vw = canvas.width / dpr;
      const vh = canvas.height / dpr;
      const st = renderStateRef.current;
      // When Cutaway is open on the left (37%), smoothly center the live hex board on the open right 63%!
      const centerX = st.cutawayRecord && vw > 920 ? vw * 0.66 : vw * 0.5;
      const centerY = vh * 0.5;

      const worldToScreen = (wx: number, wy: number) => ({
        sx: centerX + (wx - cam.x) * cam.zoom,
        sy: centerY + (wy - cam.y) * cam.zoom
      });

      ctx.save();
      ctx.scale(dpr, dpr);

      // Warm museum ocean backdrop (yields softly to sepia-slate in Density Lens!)
      ctx.fillStyle = m.density > 0.5 ? '#2b2a28' : '#133142';
      ctx.fillRect(0, 0, vw, vh);

      ctx.save();
      ctx.translate(centerX, centerY);
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(-cam.x, -cam.y);

      // 1. Natural Earth Real Relief with Smooth Chromatic Yielding!
      const ow = worldImgRef.current;
      const ar = arabiaImgRef.current;
      if (ow && ow.complete && ow.naturalWidth > 0) {
        ctx.save();
        if (m.density > 0.02) {
          const gs = (m.density * 0.88).toFixed(2);
          const sep = (m.density * 0.34).toFixed(2);
          const br = lerpNum(1.0, 0.86, m.density).toFixed(2);
          ctx.filter = `grayscale(${gs}) sepia(${sep}) brightness(${br})`;
        } else if (st.eraFilter !== 0) {
          ctx.filter = 'saturate(0.72) brightness(0.9)';
        }
        ctx.drawImage(ow, globalWorldBounds.x, globalWorldBounds.y, globalWorldBounds.w, globalWorldBounds.h);
        if (ar && ar.complete && ar.naturalWidth > 0 && cam.zoom >= 0.55) {
          ctx.globalAlpha = Math.min(1, (cam.zoom - 0.55) * 1.6);
          ctx.drawImage(ar, 0, 0, WORLD_W, WORLD_H);
        }
        ctx.restore();
      }

      // 2. Tactile usaciv Arabia Illustrated Hex Grid (96x66) — yields smoothly in Density mode!
      const halfW = (vw * 0.65) / cam.zoom + HEX_R * 2;
      const halfH = (vh * 0.65) / cam.zoom + HEX_R * 2;
      const minWX = cam.x - halfW;
      const maxWX = cam.x + halfW;
      const minWY = cam.y - halfH;
      const maxWY = cam.y + halfH;
      const hexLandAlpha = lerpNum(0.46, 0.14, m.density) * (st.eraFilter !== 0 ? 0.68 : 1);
      const isDeepEra = st.eraFilter === 1;

      ctx.save();
      ctx.lineWidth = Math.max(0.45, 0.72 / cam.zoom);
      for (let i = 0; i < tiles.length; i++) {
        const t = tiles[i];
        if (t.x < minWX || t.x > maxWX || t.y < minWY || t.y > maxWY) continue;
        const ux = Math.max(0, Math.min(1, Math.min(t.x, WORLD_W - t.x) / 180));
        const uy = Math.max(0, Math.min(1, Math.min(t.y, WORLD_H - t.y) / 150));
        const edgeFade = ux * ux * (3 - 2 * ux) * (uy * uy * (3 - 2 * uy));
        if (edgeFade < 0.04) continue;

        traceHex(ctx, t.x, t.y, HEX_R + 0.25);
        if (t.biome !== 'sea' && t.biome !== 'neighbor') {
          let fill = HEX_BIOME_STYLE[t.biome].fill;
          // Green Arabia visual whisper when viewing Deep Geological/Prehistoric era!
          if (isDeepEra && (t.biome === 'plain' || t.biome === 'oasis')) {
            fill = '#5f7d58';
          }
          ctx.fillStyle = fill;
          ctx.globalAlpha = hexLandAlpha * edgeFade;
          ctx.fill();
        }
        ctx.globalAlpha = 0.18 * edgeFade;
        ctx.strokeStyle = m.density > 0.5 ? '#594f42' : '#1b2c34';
        ctx.stroke();
      }
      ctx.restore();

      // 3. Historic 145 Caravan & Hajj Routes (warm sepia ink ribbons)
      if (st.showRoutes && st.routes.length > 0) {
        ctx.save();
        ctx.strokeStyle = m.density > 0.5 ? 'rgba(92, 66, 38, 0.28)' : 'rgba(247, 217, 152, 0.36)';
        ctx.lineWidth = Math.max(0.8, 1.4 / cam.zoom);
        ctx.setLineDash([5 / cam.zoom, 3.5 / cam.zoom]);
        ctx.beginPath();
        for (let i = 0; i < st.routes.length; i++) {
          const seg = st.routes[i];
          for (let j = 0; j < seg.length; j++) {
            const p = latLonToWorld(seg[j][1], seg[j][0]);
            if (j === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          }
        }
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();

      // 4. Connected Golden Ink Threads for the open Cutaway record!
      if (st.cutawayRecord && st.cutawayRelated.length > 0) {
        const srcW = latLonToWorld(st.cutawayRecord.lat, st.cutawayRecord.lon);
        const s1 = worldToScreen(srcW.x, srcW.y);
        ctx.save();
        for (let i = 0; i < st.cutawayRelated.length; i++) {
          const dst = st.cutawayRelated[i];
          const dstW = latLonToWorld(dst.lat, dst.lon);
          const s2 = worldToScreen(dstW.x, dstW.y);
          ctx.beginPath();
          ctx.moveTo(s1.sx, s1.sy);
          ctx.quadraticCurveTo((s1.sx + s2.sx) * 0.5, (s1.sy + s2.sy) * 0.5 - 38, s2.sx, s2.sy);
          ctx.strokeStyle = 'rgba(245, 206, 122, 0.85)';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(s2.sx, s2.sy, 5, 0, Math.PI * 2);
          ctx.fillStyle = '#fff3cf';
          ctx.strokeStyle = '#9c6821';
          ctx.lineWidth = 1.5;
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      // 5. 2.5D Extruded Stacked Hexes (sorted north->south for accurate isometric depth overlap!)
      const cHits: Array<{cl: ApertureCluster; sx: number; sy: number; r: number}> = [];
      const sortedNorthSouth = [...st.clusters].sort((a, b) => b.lat - a.lat);
      const rosetteActive = Boolean(st.crackedCluster && m.crack > 0.25 && !st.activeStory && st.crackedPetals.length > 0);
      const rosetteCenter =
        rosetteActive && st.crackedCluster
          ? (() => {
              const aw = latLonToWorld(st.crackedCluster.lat, st.crackedCluster.lon);
              return worldToScreen(aw.x, aw.y);
            })()
          : null;

      for (let i = 0; i < sortedNorthSouth.length; i++) {
        const cl = sortedNorthSouth[i];
        const isCracked = st.crackedCluster?.key === cl.key && rosetteActive;
        const wp = latLonToWorld(cl.lat, cl.lon);
        const {sx, sy} = worldToScreen(wp.x, wp.y);
        if (sx < -40 || sx > vw + 40 || sy < -40 || sy > vh + 40) continue;

        const r = 10 + Math.log2(cl.total + 1) * 1.65;
        if (!isCracked) {
          ctx.save();
          if (st.activeStory) {
            ctx.globalAlpha = 0.45;
          } else if (rosetteCenter && Math.hypot(sx - rosetteCenter.sx, sy - rosetteCenter.sy) < 142) {
            ctx.globalAlpha = 0.22;
          }
          draw25DStackedHex(
            ctx,
            sx,
            sy,
            r,
            cl.eraCounts,
            cl.total,
            m.density,
            st.crackedCluster?.key === cl.key,
            st.hoveredCluster?.key === cl.key,
            DOMAIN_EMBLEMS[cl.dominantDomain]
          );
          ctx.restore();
        }
        cHits.push({cl, sx, sy, r: Math.max(14, r + 4)});
      }

      // 6. Collision-Free Warm Parchment Labels for Top Raised Hexes (drawn UNDER Cracked Rosette & Story!)
      ctx.save();
      ctx.font = '700 11px system-ui, Tahoma, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const boxes: Array<{x1: number; y1: number; x2: number; y2: number}> = [];
      const minX = st.cutawayRecord && vw > 920 ? vw * 0.4 : 24;
      const maxX = st.crackedCluster && !st.activeStory && vw > 920 ? vw - 290 : vw - 20;

      // Pre-seed keep-out zones for the top 14 raised 2.5D stacks so city labels never sit across a taller stack
      for (let i = 0; i < Math.min(14, st.clusters.length); i++) {
        const cl = st.clusters[i];
        const wp = latLonToWorld(cl.lat, cl.lon);
        const {sx, sy} = worldToScreen(wp.x, wp.y);
        const r = 10 + Math.log2(cl.total + 1) * 1.65;
        const lift = Math.max(1, Math.min(5, Math.round(Math.log2(cl.total + 1) * 0.45))) * Math.max(3.2, Math.min(5.2, r * 0.24));
        boxes.push({x1: sx - r * 0.9, y1: sy - lift - r * 0.85, x2: sx + r * 0.9, y2: sy + r * 0.55});
      }

      const storyPtsRaw = st.activeStory
        ? st.activeStory.beats.map((b) => {
            const w = latLonToWorld(b.lat, b.lon);
            return worldToScreen(w.x, w.y);
          })
        : [];

      let drawn = 0;
      const maxLabels = st.activeStory ? 8 : 16;
      for (let i = 0; i < st.clusters.length && drawn < maxLabels; i++) {
        const cl = st.clusters[i];
        if (st.crackedCluster?.key === cl.key && rosetteActive) continue;
        const wp = latLonToWorld(cl.lat, cl.lon);
        const {sx, sy} = worldToScreen(wp.x, wp.y);
        if (sx < minX || sx > maxX || sy < 102 || sy > vh - 96) continue;
        if (sy < 146 && (sx < 540 || sx > vw - 490)) continue;
        if (rosetteCenter && Math.hypot(sx - rosetteCenter.sx, sy - rosetteCenter.sy) < 168) continue;
        if (storyPtsRaw.some((sp) => Math.hypot(sx - sp.sx, sy - sp.sy) < 62)) continue;

        const shortName = cl.label.length > 18 ? cl.label.slice(0, 17).trim() + '…' : cl.label;
        const w = ctx.measureText(shortName).width + 14;
        const h = 19;
        const r = 10 + Math.log2(cl.total + 1) * 1.65;
        const sliceCount = Math.max(1, Math.min(5, Math.round(Math.log2(cl.total + 1) * 0.45)));
        const lift = sliceCount * Math.max(3.2, Math.min(5.2, r * 0.24));
        const ly = sy - lift - r - 12;
        const box = {x1: sx - w / 2, y1: ly - h / 2, x2: sx + w / 2, y2: ly + h / 2};
        if (box.x1 < minX || box.x2 > maxX || box.y1 < 90) continue;
        if (boxes.some((b) => !(box.x2 + 4 < b.x1 || box.x1 - 4 > b.x2 || box.y2 + 3 < b.y1 || box.y1 - 3 > b.y2))) {
          continue;
        }
        boxes.push(box);
        drawn++;

        ctx.fillStyle = st.activeStory ? 'rgba(28, 22, 16, 0.56)' : 'rgba(28, 22, 16, 0.86)';
        ctx.strokeStyle = st.activeStory ? 'rgba(242, 207, 141, 0.34)' : 'rgba(242, 207, 141, 0.58)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(box.x1, box.y1, w, h, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = st.activeStory ? 'rgba(253, 244, 222, 0.78)' : '#fdf4de';
        ctx.fillText(shortName, sx, ly + 0.5);
      }
      ctx.restore();

      // 7. On-Map GeoGlobeTales Animated Story Ribbon & Wax-Seal Medallions!
      if (st.activeStory && st.activeStory.beats.length > 0) {
        const beats = st.activeStory.beats;
        ctx.save();
        const vig = ctx.createRadialGradient(centerX, centerY, Math.min(vw, vh) * 0.3, centerX, centerY, Math.max(vw, vh) * 0.75);
        vig.addColorStop(0, 'rgba(0,0,0,0)');
        vig.addColorStop(1, 'rgba(11, 20, 28, 0.44)');
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, vw, vh);

        // Spread co-located vertical-strata beats gently around their hex so medallions NEVER overlap!
        const pts: Array<{sx: number; sy: number; rawX: number; rawY: number}> = [];
        for (let i = 0; i < beats.length; i++) {
          const w = latLonToWorld(beats[i].lat, beats[i].lon);
          const raw = worldToScreen(w.x, w.y);
          let sameCount = 0;
          for (let j = 0; j < i; j++) {
            if (Math.hypot(raw.sx - pts[j].rawX, raw.sy - pts[j].rawY) < 28) sameCount++;
          }
          if (sameCount === 0) {
            pts.push({sx: raw.sx, sy: raw.sy, rawX: raw.sx, rawY: raw.sy});
          } else {
            const ang = (35 + (sameCount - 1) * 105) * (Math.PI / 180);
            pts.push({
              sx: raw.sx + Math.cos(ang) * 28,
              sy: raw.sy + Math.sin(ang) * 28,
              rawX: raw.sx,
              rawY: raw.sy
            });
          }
        }

        // Curved golden story ribbons across hexes (dark ink outline + radiant gold leaf!)
        for (let i = 0; i < pts.length - 1; i++) {
          const p1 = pts[i];
          const p2 = pts[i + 1];
          const dist = Math.hypot(p2.sx - p1.sx, p2.sy - p1.sy);
          const arcLift = Math.min(72, Math.max(18, dist * 0.22));
          const cx = (p1.sx + p2.sx) * 0.5;
          const cy = (p1.sy + p2.sy) * 0.5 - arcLift;
          const reached = i < st.storyBeatIdx;

          if (reached) {
            ctx.beginPath();
            ctx.moveTo(p1.sx, p1.sy);
            ctx.quadraticCurveTo(cx, cy, p2.sx, p2.sy);
            ctx.strokeStyle = 'rgba(26, 18, 10, 0.55)';
            ctx.lineWidth = 6;
            ctx.stroke();
          }

          ctx.beginPath();
          ctx.moveTo(p1.sx, p1.sy);
          ctx.quadraticCurveTo(cx, cy, p2.sx, p2.sy);
          ctx.strokeStyle = reached ? '#f5cc6e' : 'rgba(245, 204, 110, 0.42)';
          ctx.lineWidth = reached ? 3.2 : 1.9;
          ctx.setLineDash(reached ? [] : [6, 5]);
          ctx.stroke();
        }
        ctx.setLineDash([]);

        // Draw numbered wax-seal medallions FIRST, then floating parchment badges cleanly above!
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i];
          const isCur = i === st.storyBeatIdx;
          if (isCur) {
            ctx.beginPath();
            ctx.arc(p.sx, p.sy, 27, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(245, 204, 110, 0.28)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(245, 204, 110, 0.78)';
            ctx.lineWidth = 1.4;
            ctx.stroke();
          }
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, isCur ? 14 : 10, 0, Math.PI * 2);
          ctx.fillStyle = isCur ? '#b85d3b' : '#f6e8cb';
          ctx.strokeStyle = isCur ? '#fff4d6' : '#8a6225';
          ctx.lineWidth = isCur ? 2.5 : 1.6;
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = isCur ? '#fff8e8' : '#2a2016';
          ctx.font = '700 10.5px system-ui, Tahoma, Arial, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(i + 1), p.sx, p.sy + 0.5);
        }

        const badgeBoxes: Array<{x1: number; y1: number; x2: number; y2: number}> = pts.map((pt) => ({
          x1: pt.sx - 13,
          y1: pt.sy - 13,
          x2: pt.sx + 13,
          y2: pt.sy + 13
        }));
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i];
          const beat = beats[i];
          const isCur = i === st.storyBeatIdx;
          const isFar = i === 0 || Math.hypot(p.rawX - pts[0].rawX, p.rawY - pts[0].rawY) > 45;
          if (!isCur && !isFar) continue;

          const rawTitle = i === 0 && !isCur ? `${st.activeStory.spotLabel} (البداية)` : beat.title.replace(/^امتداد إلى\s+/, '');
          const label = rawTitle.length > 22 ? rawTitle.slice(0, 21).trim() : rawTitle;
          ctx.font = '700 10.5px system-ui, Tahoma, Arial, sans-serif';
          const bw = ctx.measureText(label).width + 16;
          const bh = 21;
          const by = p.sy - (isCur ? 30 : 25);
          const box = {x1: p.sx - bw / 2, y1: by - bh / 2, x2: p.sx + bw / 2, y2: by + bh / 2};
          if (!badgeBoxes.some((b) => !(box.x2 + 4 < b.x1 || box.x1 - 4 > b.x2 || box.y2 + 3 < b.y1 || box.y1 - 3 > b.y2))) {
            badgeBoxes.push(box);
            ctx.fillStyle = isCur ? 'rgba(248, 239, 218, 0.96)' : 'rgba(28, 22, 16, 0.88)';
            ctx.strokeStyle = isCur ? '#b85d3b' : '#e2ba72';
            ctx.lineWidth = isCur ? 1.8 : 1.1;
            ctx.beginPath();
            ctx.roundRect(box.x1, box.y1, bw, bh, 9);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = isCur ? '#241b12' : '#fdf4de';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(label, p.sx, by + 0.5);
          }
        }
        ctx.restore();
      }

      // 8. On-Map Cracked Hex Rosette (drawn ON TOP of all regular hexes & labels so zero clutter overlaps it!)
      const pHits: Array<{petal: CrackedPetal; idx: number; sx: number; sy: number; r: number}> = [];
      if (rosetteActive && st.crackedCluster) {
        const anchorW = latLonToWorld(st.crackedCluster.lat, st.crackedCluster.lon);
        const anchorS = worldToScreen(anchorW.x, anchorW.y);
        const ease = 1 - Math.pow(1 - m.crack, 3);
        const petalR = 31 * (0.65 + 0.35 * ease);

        ctx.save();
        // Warm museum parchment halo ring anchoring the cracked 7-hex rosette cleanly above terrain
        ctx.beginPath();
        ctx.arc(anchorS.sx, anchorS.sy, 108 * ease, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(22, 26, 28, 0.34)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(242, 207, 141, 0.72)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([5, 4]);
        ctx.stroke();
        ctx.setLineDash([]);

        // Draw outer 6 petals first, then center petal on top
        for (let idx = st.crackedPetals.length - 1; idx >= 0; idx--) {
          const pet = st.crackedPetals[idx];
          const px = anchorS.sx + pet.offsetX * ease;
          const py = anchorS.sy + pet.offsetY * ease;
          const isSel = st.selectedPetalDomain === pet.domainIdx;
          const isHov = st.hoveredPetalIdx === idx;

          if (idx > 0) {
            ctx.beginPath();
            ctx.moveTo(anchorS.sx, anchorS.sy);
            ctx.lineTo(px, py);
            ctx.strokeStyle = 'rgba(242, 207, 141, 0.8)';
            ctx.lineWidth = 1.8;
            ctx.stroke();
          }

          // Extruded warm 2.5D bevel for each cracked sub-hex!
          ctx.fillStyle = 'rgba(18, 14, 9, 0.38)';
          traceHex(ctx, px + 3, py + 6, petalR);
          ctx.fill();

          const vb = hexVerts(px, py + 5, petalR);
          const vt = hexVerts(px, py, petalR);
          ctx.beginPath();
          ctx.moveTo(vt[0][0], vt[0][1]);
          ctx.lineTo(vt[1][0], vt[1][1]);
          ctx.lineTo(vt[2][0], vt[2][1]);
          ctx.lineTo(vt[3][0], vt[3][1]);
          ctx.lineTo(vb[3][0], vb[3][1]);
          ctx.lineTo(vb[2][0], vb[2][1]);
          ctx.lineTo(vb[1][0], vb[1][1]);
          ctx.lineTo(vb[0][0], vb[0][1]);
          ctx.closePath();
          ctx.fillStyle = pet.color;
          ctx.fill();

          traceHex(ctx, px, py, petalR);
          ctx.fillStyle = isSel ? '#fff7e0' : isHov ? '#faf0d6' : '#f4e7cb';
          ctx.fill();
          ctx.strokeStyle = isSel ? '#b85d3b' : pet.color;
          ctx.lineWidth = isSel ? 2.8 : 1.8;
          ctx.stroke();

          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#2a2016';
          ctx.font = '700 12px system-ui, Tahoma, Arial, sans-serif';
          ctx.fillText(pet.emblem, px, py - 11);
          ctx.font = '700 9.5px system-ui, Tahoma, Arial, sans-serif';
          ctx.fillText(pet.label.split(' ')[0], px, py + 1);
          ctx.fillStyle = '#7c4c1f';
          ctx.font = '700 9.5px system-ui, Tahoma, Arial, sans-serif';
          ctx.fillText(pet.count.toLocaleString('en-US'), px, py + 13);

          pHits.push({petal: pet, idx, sx: px, sy: py, r: petalR});
        }

        // Single crisp parchment crown badge above the cracked rosette
        const crown = `${st.crackedCluster.label} · ${st.unpeeledTotal.toLocaleString('en-US')} سجل مكشوف`;
        ctx.font = '700 11.5px system-ui, Tahoma, Arial, sans-serif';
        const cw = ctx.measureText(crown).width + 20;
        const ch = 24;
        const cy = anchorS.sy - 122 * ease;
        ctx.fillStyle = 'rgba(28, 22, 16, 0.92)';
        ctx.strokeStyle = '#e8c174';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(anchorS.sx - cw / 2, cy - ch / 2, cw, ch, 12);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fff5dc';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(crown, anchorS.sx, cy + 0.5);
        ctx.restore();
      }

      ctx.restore();
      clusterHitsRef.current = cHits;
      petalHitsRef.current = pHits;

      const elapsed = performance.now() - t0;
      if (Math.random() < 0.22 || elapsed > 10) {
        setFrameMs(Number(elapsed.toFixed(1)));
      }

      const animating =
        Math.abs(cam.tx - cam.x) > 0.35 ||
        Math.abs(cam.ty - cam.y) > 0.35 ||
        Math.abs(cam.tz - cam.zoom) > 0.002 ||
        Math.abs(m.targetDensity - m.density) > 0.005 ||
        Math.abs(m.targetCrack - m.crack) > 0.005 ||
        (Boolean(st.activeStory) && m.storyRibbon < 1);
      if (animating) requestFrame();
      else lastTs = 0;
    };

    window.addEventListener('resize', resize);
    resize();
    return () => {
      window.removeEventListener('resize', resize);
      if (rafId) cancelAnimationFrame(rafId);
      scheduleRenderRef.current = () => {};
    };
  }, [tiles, globalWorldBounds]);

  useEffect(() => {
    scheduleRenderRef.current();
  }, [
    aggregated,
    colorMode,
    showRoutes,
    crackedCluster,
    crackedPetals,
    hoveredCluster,
    hoveredPetalIdx,
    selectedPetalDomain,
    cutawayRecord,
    cutawayRelated,
    activeStory,
    storyBeatIdx
  ]);

  // Pointer hit-testing: check cracked sub-hex petals FIRST, then raised clusters!
  const hitTestPetal = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const list = petalHitsRef.current;
    for (let i = list.length - 1; i >= 0; i--) {
      const h = list[i];
      if (Math.hypot(x - h.sx, y - h.sy) <= h.r) return h;
    }
    return null;
  };

  const hitTestCluster = (clientX: number, clientY: number): ApertureCluster | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const list = clusterHitsRef.current;
    let best: ApertureCluster | null = null;
    let bestD = Infinity;
    for (let i = list.length - 1; i >= 0; i--) {
      const h = list[i];
      const d = Math.hypot(x - h.sx, y - h.sy);
      if (d <= h.r && d < bestD) {
        bestD = d;
        best = h.cl;
      }
    }
    return best;
  };

  const onPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = {
      active: true,
      moved: 0,
      sx: e.clientX,
      sy: e.clientY,
      cx: camRef.current.tx,
      cy: camRef.current.ty
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    if (d.active) {
      const dx = e.clientX - d.sx;
      const dy = e.clientY - d.sy;
      d.moved = Math.hypot(dx, dy);
      camRef.current.tx = d.cx - dx / camRef.current.zoom;
      camRef.current.ty = d.cy - dy / camRef.current.zoom;
      scheduleRenderRef.current();
      return;
    }
    const pet = hitTestPetal(e.clientX, e.clientY);
    if (pet) {
      if (hoveredPetalIdx !== pet.idx) setHoveredPetalIdx(pet.idx);
      if (hoveredCluster) setHoveredCluster(null);
      return;
    }
    if (hoveredPetalIdx !== null) setHoveredPetalIdx(null);
    const cl = hitTestCluster(e.clientX, e.clientY);
    if (cl?.key !== hoveredCluster?.key) setHoveredCluster(cl);
  };

  const onPointerUp = (e: PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    const isClick = d.moved < 6;
    d.active = false;
    if (!isClick) return;

    const pet = hitTestPetal(e.clientX, e.clientY);
    if (pet) {
      setSelectedPetalDomain(pet.petal.domainIdx);
      if (pet.petal.records[0]) {
        setCutawayRecord(pet.petal.records[0]);
      }
      return;
    }

    const cl = hitTestCluster(e.clientX, e.clientY);
    if (cl) {
      crackCluster(cl);
    }
  };

  const onWheel = (e: WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.24 : 0.8;
    camRef.current.tz = Math.max(0.24, Math.min(8.5, camRef.current.tz * factor));
    scheduleRenderRef.current();
  };

  const jumpToPreset = (preset: (typeof HOTSPOT_PRESETS)[number]) => {
    setActiveStory(null);
    setStoryPlaying(false);
    flyTo(preset.lon, preset.lat, preset.zoom);
    if (preset.id === 'peninsula' || preset.id === 'continents') {
      setCrackedFocus(null);
      setCutawayRecord(null);
      setSelectedPetalDomain(null);
      return;
    }
    let nearest: ApertureCluster | null = null;
    let bestD = Infinity;
    for (let i = 0; i < aggregated.clusters.length; i++) {
      const c = aggregated.clusters[i];
      const d = Math.hypot(c.lon - preset.lon, c.lat - preset.lat);
      if (d < bestD) {
        bestD = d;
        nearest = c;
      }
    }
    if (nearest && bestD < 2.2) {
      crackCluster(nearest);
    }
  };

  const togglePeelEra = (eraIdx: number) => {
    const bit = ERA_BITS[eraIdx];
    setPeeledEras((prev) => prev ^ bit);
  };

  const domains = corpus?.domains ?? [];
  const eras = corpus?.eras ?? [];
  const curBeat = activeStory?.beats[storyBeatIdx] ?? null;

  return (
    <div className="hm-root" dir="rtl" data-testid="hex-morph-atlas">
      <canvas
        ref={canvasRef}
        className="hm-canvas"
        style={{cursor: hoveredCluster || hoveredPetalIdx !== null ? 'pointer' : 'grab'}}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onWheel={onWheel}
      />

      {loadError && (
        <div className="hm-error" role="alert">
          {loadError}
        </div>
      )}

      {/* Top-Right Warm Header & Hotspot Stress Jumps */}
      <header className="hm-top-right">
        <div className="hm-brand">
          <div className="hm-brand-title">
            <span className="hm-hex-mark" aria-hidden="true">⬡</span>
            <div>
              <h1>الجزيرة العربية · بلاطات الزمن (Morph 24k)</h1>
              <p>السطح = الجغرافيا · الارتفاع 2.5D = الكثافة · الحافة = الزمن · صفر انتقال منفصل</p>
            </div>
          </div>
          <div className="hm-stats" data-testid="morph-stats">
            <span>
              السجل المرئي: <strong dir="ltr">{aggregated.visibleCount.toLocaleString('en-US')}</strong>
            </span>
            <span>
              بلاطات مرفوعة: <strong dir="ltr">{aggregated.clusters.length}</strong>
            </span>
            <span>
              الإطار: <strong dir="ltr">{frameMs} ms</strong>
            </span>
            {signalDepth === 'stress100k' && <span className="hm-syn-badge">اختبار اصطناعي ×4</span>}
          </div>
        </div>

        <nav className="hm-hotspots" aria-label="اختبار بقع التزاحم">
          {HOTSPOT_PRESETS.map((h) => (
            <button key={h.id} type="button" className="hm-spot-btn" onClick={() => jumpToPreset(h)}>
              {h.label}
            </button>
          ))}
        </nav>
      </header>

      {/* Top-Left Chromatic Yielding Switcher + Signal Depth + Search */}
      <div className="hm-top-left">
        <div className="hm-ctrl-row">
          <input
            type="search"
            className="hm-search"
            aria-label="بحث في 24,408 سجلًا"
            placeholder="ابحث في 24,408 سجلًا..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <a className="hm-link-pill" href="/?view=classic">
            النسخة السابقة
          </a>
          <a className="hm-link-pill" href="/?view=gis">
            وضع الباحث
          </a>
        </div>

        {/* Chromatic Yielding Mode Switch (Geography vs Density Parchment Morph!) */}
        <div className="hm-mode-row" role="group" aria-label="التراجع اللوني الذكي">
          <button
            type="button"
            className={'hm-mode-btn' + (colorMode === 'geography' ? ' active' : '')}
            onClick={() => setColorMode('geography')}
          >
            الأرض الحية (جغرافيا + ارتفاع 2.5D)
          </button>
          <button
            type="button"
            className={'hm-mode-btn' + (colorMode === 'density' ? ' active' : '')}
            onClick={() => setColorMode('density')}
          >
            عدسة الكثافة (تراجع تضاريسي دافئ)
          </button>
          <button
            type="button"
            className={'hm-mode-btn' + (saudiScopeOnly ? ' active' : '')}
            onClick={() => setSaudiScopeOnly((v) => !v)}
          >
            {saudiScopeOnly ? '✓ نطاق المملكة' : 'كل الخليج (multilane)'}
          </button>
          <button
            type="button"
            className={'hm-mode-btn' + (showRoutes ? ' active' : '')}
            onClick={() => setShowRoutes((v) => !v)}
          >
            طرق القوافل
          </button>
        </div>

        <div className="hm-signal-row" role="group" aria-label="عمق الإشارة">
          {(
            [
              {id: 'core', label: 'النواة (1,161)'},
              {id: 'durable', label: 'الراسخة (~19k)'},
              {id: 'all', label: 'السجل الكامل (24,408)'},
              {id: 'stress100k', label: 'محاكاة 97k (اصطناعي)'}
            ] as const
          ).map((s) => (
            <button
              key={s.id}
              type="button"
              className={'hm-sig-btn' + (signalDepth === s.id ? ' active' : '') + (s.id === 'stress100k' ? ' warn' : '')}
              onClick={() => setSignalDepth(s.id)}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* MORPH PHASE 2: Peelable Isometric Hex Strata Stack (Floats cleanly on right beside Cracked Hex!) */}
      {crackedCluster && !activeStory && (
        <section className="hm-strata-dock" aria-label={`عمود طبقات ${crackedCluster.label}`} data-testid="hex-peel-dock">
          <div className="hm-sd-head">
            <div>
              <span className="hm-sd-eyebrow">عمود تقشير الطبقات السداسي</span>
              <h2>
                {crackedCluster.label} <em dir="ltr">({unpeeledTotal.toLocaleString('en-US')} / {crackedCluster.total.toLocaleString('en-US')})</em>
              </h2>
            </div>
            <button
              type="button"
              className="hm-sd-close"
              aria-label="إغلاق تشقّق البلاطة"
              onClick={() => {
                setCrackedFocus(null);
                setCutawayRecord(null);
                setSelectedPetalDomain(null);
              }}
            >
              ✕
            </button>
          </div>

          {/* 5 Interactive Isometric 3D Hex Slabs — click to PEEL Modern off and expose Deep/Ancient! */}
          <div className="hm-slab-stack">
            {[4, 3, 2, 1, 0].map((eraIdx) => {
              const er = eras[eraIdx];
              if (!er) return null;
              const cnt = crackedCluster.eraCounts[eraIdx];
              const isPeeled = (peeledEras & ERA_BITS[eraIdx]) !== 0;
              return (
                <button
                  key={er.id}
                  type="button"
                  className={'hm-slab' + (isPeeled ? ' peeled' : '')}
                  style={{'--slab-color': ERA_STRATA_COLORS[eraIdx]} as CSSProperties}
                  onClick={() => togglePeelEra(eraIdx)}
                >
                  <span className="hm-slab-hex" aria-hidden="true">⬡</span>
                  <span className="hm-slab-name">{er.label}</span>
                  <strong dir="ltr">{cnt.toLocaleString('en-US')}</strong>
                  <small>{isPeeled ? 'مُقشّرة' : 'قشّر'}</small>
                </button>
              );
            })}
          </div>

          {/* Accessible trigger list matching the 7 Cracked Sub-Hexes on the Canvas */}
          <div className="hm-petals-list">
            <span className="hm-petals-hint">البلاطات السداسية المتشقّقة السبع ({crackedPetals.length}):</span>
            <div className="hm-petals-grid">
              {crackedPetals.map((pet) => (
                <button
                  key={pet.domainIdx}
                  type="button"
                  className={'hm-petal-btn' + (selectedPetalDomain === pet.domainIdx ? ' active' : '')}
                  style={{'--pet-color': pet.color} as CSSProperties}
                  onClick={() => {
                    setSelectedPetalDomain(pet.domainIdx);
                    if (pet.records[0]) setCutawayRecord(pet.records[0]);
                  }}
                >
                  <span>{pet.emblem} {pet.label.split(' ')[0]}</span>
                  <strong dir="ltr">{pet.count}</strong>
                </button>
              ))}
            </div>
          </div>

          <button type="button" className="hm-story-cta" onClick={startDynamicStory}>
            ▶ شاهد قصة «{crackedCluster.label}» حيّة (GeoGlobeTales)
          </button>
        </section>
      )}

      {/* MORPH PHASE 3: In-Canvas Warm Parchment Cutaway (Left 37% — 63% Live Hex Map stays open!) */}
      {cutawayRecord && corpus && crackedCluster && !activeStory && (
        <HexMorphCutaway
          record={cutawayRecord}
          detail={corpus.details[cutawayRecord.id]}
          clusterLabel={crackedCluster.label}
          clusterTotal={crackedCluster.total}
          domains={domains}
          eras={eras}
          spotNeighbors={cutawaySpotNeighbors}
          relatedRecords={cutawayRelated}
          peerList={cutawayPeers}
          onSelectRecord={(next) => {
            setCutawayRecord(next);
            flyTo(next.lon, next.lat, Math.max(camRef.current.tz, 1.85));
          }}
          onStartStory={startDynamicStory}
          onClose={() => setCutawayRecord(null)}
        />
      )}

      {/* MORPH PHASE 4: On-Map GeoGlobeTales Story Bar (100% Open Hex Map Above!) */}
      {activeStory && curBeat ? (
        <section className="hm-story-bar" aria-label={`قصة حيّة: ${activeStory.spotLabel}`} data-testid="hex-morph-story">
          <div className="hm-sb-left">
            <div className="hm-sb-kicker">
              <span className="hm-sb-era" style={{background: curBeat.eraColor}}>
                {curBeat.eraLabel}
              </span>
              <span className="hm-sb-domain">{curBeat.domainLabel}</span>
              <span className="hm-sb-step" dir="ltr">
                مشهد {storyBeatIdx + 1} / {activeStory.beats.length}
              </span>
            </div>
            <h2>{curBeat.title}</h2>
            <p>{curBeat.caption}</p>
          </div>

          <div className="hm-sb-kinetic">
            <strong dir="ltr">{kineticDisplay.toLocaleString('en-US')}</strong>
            <span>{curBeat.counterUnit}</span>
          </div>

          <div className="hm-sb-controls">
            <div className="hm-sb-dots">
              {activeStory.beats.map((b, i) => (
                <button
                  key={b.id}
                  type="button"
                  aria-label={`المشهد ${i + 1}`}
                  className={'hm-dot' + (i === storyBeatIdx ? ' active' : '')}
                  onClick={() => setStoryBeatIdx(i)}
                />
              ))}
            </div>
            <div className="hm-sb-btns">
              <button type="button" onClick={() => setStoryBeatIdx((i) => (i - 1 + activeStory.beats.length) % activeStory.beats.length)}>
                السابق
              </button>
              <button type="button" className="primary" onClick={() => setStoryPlaying((p) => !p)}>
                {storyPlaying ? '❚❚ إيقاف' : '▶ تشغيل'}
              </button>
              <button type="button" onClick={() => setStoryBeatIdx((i) => (i + 1) % activeStory.beats.length)}>
                التالي
              </button>
              <button
                type="button"
                className="accent"
                onClick={() => {
                  const rec = curBeat.record;
                  setActiveStory(null);
                  setStoryPlaying(false);
                  setCutawayRecord(rec);
                }}
              >
                مقطع هذا المشهد
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveStory(null);
                  setStoryPlaying(false);
                }}
              >
                ✕ إنهاء
              </button>
            </div>
          </div>
        </section>
      ) : (
        /* Bottom Unified Logarithmic Era Strip */
        <footer className="hm-era-dock" role="tablist" aria-label="الأفق الزمني الموحد">
          <button
            type="button"
            role="tab"
            aria-selected={eraFilter === 0}
            className={'hm-era-pill' + (eraFilter === 0 ? ' active' : '')}
            onClick={() => setEraFilter(0)}
          >
            كل الأزمنة (طبقات مكدسة)
          </button>
          {eras.map((er, idx) => (
            <button
              key={er.id}
              type="button"
              role="tab"
              aria-selected={eraFilter === ERA_BITS[idx]}
              className={'hm-era-pill' + (eraFilter === ERA_BITS[idx] ? ' active' : '')}
              style={{'--er-c': ERA_STRATA_COLORS[idx]} as CSSProperties}
              onClick={() => setEraFilter((prev) => (prev === ERA_BITS[idx] ? 0 : ERA_BITS[idx]))}
            >
              <i style={{background: ERA_STRATA_COLORS[idx]}} />
              <span>{er.label}</span>
              <small>{er.span}</small>
            </button>
          ))}
        </footer>
      )}
    </div>
  );
}
