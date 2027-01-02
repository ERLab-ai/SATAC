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
  WORLD_H,
  WORLD_LAT_MAX,
  WORLD_LAT_MIN,
  WORLD_LON_MAX,
  WORLD_LON_MIN,
  WORLD_W,
  latLonToWorld
} from './hexAtlasData';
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
import ApertureVisualStage from './ApertureVisualStage';
import './apertureAtlas.css';

interface ArcSegment {
  eraIdx: number;
  startAngle: number;
  endAngle: number;
  count: number;
  color: string;
  label: string;
}

function describeArc(cx: number, cy: number, r: number, startRad: number, endRad: number): string {
  const x1 = cx + r * Math.cos(startRad);
  const y1 = cy + r * Math.sin(startRad);
  const x2 = cx + r * Math.cos(endRad);
  const y2 = cy + r * Math.sin(endRad);
  const largeArc = endRad - startRad > Math.PI ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

export default function ApertureAtlas() {
  const [corpus, setCorpus] = useState<ApertureCorpusRaw | null>(null);
  const [loadError, setLoadError] = useState('');
  const [baseRecords, setBaseRecords] = useState<ApertureRecord[]>([]);
  const [stressRecords, setStressRecords] = useState<ApertureRecord[] | null>(null);
  const [adjacency, setAdjacency] = useState<Int32Array[]>([]);

  // Global observatory filters
  const [signalDepth, setSignalDepth] = useState<SignalDepth>('all');
  const [eraFilter, setEraFilter] = useState<number>(0); // 0 = all, else ERA_BITS[idx]
  const [domainFilter, setDomainFilter] = useState<number | null>(null);
  const [saudiScopeOnly, setSaudiScopeOnly] = useState<boolean>(true);
  const [balancedEraEquity, setBalancedEraEquity] = useState<boolean>(true);
  const [showRoutes, setShowRoutes] = useState<boolean>(true);
  const [showThreads, setShowThreads] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [zoomTier, setZoomTier] = useState<number>(1.0);
  const [frameMs, setFrameMs] = useState<number>(0);

  // Selected congested cluster (Aperture Lens) — tracked by key + lon/lat so zooming refines instead of closing!
  const [selectedFocus, setSelectedFocus] = useState<{key: string; lon: number; lat: number} | null>(null);
  const [lensEraIdx, setLensEraIdx] = useState<number | null>(null);
  const [lensDomainIdx, setLensDomainIdx] = useState<number | null>(null);
  const [lensQuery, setLensQuery] = useState<string>('');
  const [lensPage, setLensPage] = useState<number>(0);
  const [hoveredCluster, setHoveredCluster] = useState<ApertureCluster | null>(null);
  const [hoveredStar, setHoveredStar] = useState<ApertureRecord | null>(null);
  const [stageRecord, setStageRecord] = useState<ApertureRecord | null>(null);

  // Canvas & camera refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const worldImgRef = useRef<HTMLImageElement | null>(null);
  const arabiaImgRef = useRef<HTMLImageElement | null>(null);
  const scheduleRenderRef = useRef<() => void>(() => {});
  const dragRef = useRef({active: false, moved: 0, sx: 0, sy: 0, cx: 0, cy: 0});
  const camRef = useRef({
    x: WORLD_W * 0.5,
    y: WORLD_H * 0.5,
    zoom: 0.72,
    tx: WORLD_W * 0.5,
    ty: WORLD_H * 0.5,
    tz: 0.72
  });
  const screenClustersRef = useRef<Array<{cl: ApertureCluster; sx: number; sy: number; r: number}>>([]);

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
          setLoadError(`تعذر تحميل فهرس المختبر الكامل (${String(err)}). شغّل python -m pipelines.build_aperture_lab_index.`);
        }
      });
    return () => c.abort();
  }, []);

  // Load dark celestial relief basemaps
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

  // Lazily synthesize 97k stress dataset ONLY when user switches to stress100k mode
  useEffect(() => {
    if (signalDepth === 'stress100k' && !stressRecords && baseRecords.length > 0) {
      setStressRecords(buildSyntheticStressRecords(baseRecords));
    }
  }, [signalDepth, stressRecords, baseRecords]);

  const activeRecords = useMemo(() => {
    if (signalDepth === 'stress100k' && stressRecords) return stressRecords;
    return baseRecords;
  }, [signalDepth, stressRecords, baseRecords]);

  // Fast real-time spatial aggregation over 24k or 97k records
  const aggregated = useMemo(
    () =>
      aggregateApertureClusters({
        records: activeRecords,
        signalDepth,
        eraMaskFilter: eraFilter,
        domainFilter,
        saudiScopeOnly,
        balancedEraEquity,
        zoom: zoomTier,
        searchQuery
      }),
    [activeRecords, signalDepth, eraFilter, domainFilter, saudiScopeOnly, balancedEraEquity, zoomTier, searchQuery]
  );

  // Keep selected cluster resolved even as zoom changes bucket granularity (seamless fractal drill-down!)
  const selectedCluster = useMemo(() => {
    if (!selectedFocus || aggregated.clusters.length === 0) return null;
    const exact = aggregated.clusters.find((c) => c.key === selectedFocus.key);
    if (exact) return exact;
    let nearest: ApertureCluster | null = null;
    let bestD = Infinity;
    for (let i = 0; i < aggregated.clusters.length; i++) {
      const c = aggregated.clusters[i];
      const d = Math.hypot(c.lon - selectedFocus.lon, c.lat - selectedFocus.lat);
      if (d < bestD) {
        bestD = d;
        nearest = c;
      }
    }
    return nearest && bestD < 2.0 ? nearest : null;
  }, [selectedFocus, aggregated.clusters]);

  // Compute cross-cluster luminous threads (capped for crisp 60fps legibility)
  const clusterThreads = useMemo(() => {
    if (!corpus || !showThreads) return [] as Array<{from: ApertureCluster; to: ApertureCluster; weight: number}>;
    const edgeMap = new Map<string, {from: ApertureCluster; to: ApertureCluster; weight: number}>();
    const r2c = aggregated.recordToCluster;
    const links = corpus.links;
    for (let i = 0; i < links.length; i++) {
      const [a, b] = links[i];
      const ca = r2c.get(a);
      const cb = r2c.get(b);
      if (!ca || !cb || ca.key === cb.key) continue;
      const k = ca.key < cb.key ? `${ca.key}|${cb.key}` : `${cb.key}|${ca.key}`;
      const existing = edgeMap.get(k);
      if (existing) existing.weight++;
      else edgeMap.set(k, {from: ca, to: cb, weight: 1});
    }
    return Array.from(edgeMap.values())
      .sort((x, y) => y.weight - x.weight)
      .slice(0, 140);
  }, [corpus, showThreads, aggregated.recordToCluster]);

  // Fly camera to lat/lon/zoom (accounting for split viewport when Aperture Lens is open)
  const flyTo = useCallback((lon: number, lat: number, targetZoom: number) => {
    const wp = latLonToWorld(lat, lon);
    const cam = camRef.current;
    cam.tx = wp.x;
    cam.ty = wp.y;
    cam.tz = targetZoom;
    scheduleRenderRef.current();
  }, []);

  const openCluster = useCallback(
    (cl: ApertureCluster) => {
      setSelectedFocus({key: cl.key, lon: cl.lon, lat: cl.lat});
      setLensEraIdx(null);
      setLensDomainIdx(null);
      setLensQuery('');
      setLensPage(0);
      setHoveredStar(null);
      const cam = camRef.current;
      const wp = latLonToWorld(cl.lat, cl.lon);
      cam.tx = wp.x;
      cam.ty = wp.y;
      cam.tz = Math.max(cam.tz, 1.35);
      scheduleRenderRef.current();
    },
    []
  );

  // Records inside the opened Aperture Lens (filtered by local era arc / domain petal / local search)
  const lensRecords = useMemo(() => {
    if (!selectedCluster) return [] as ApertureRecord[];
    const q = lensQuery.trim().toLowerCase();
    const out: ApertureRecord[] = [];
    for (let i = 0; i < selectedCluster.recordIndices.length; i++) {
      const r = activeRecords[selectedCluster.recordIndices[i]];
      if (!r) continue;
      if (lensEraIdx !== null && (r.eraMask & ERA_BITS[lensEraIdx]) === 0) continue;
      if (lensDomainIdx !== null && r.domainIdx !== lensDomainIdx) continue;
      if (q && !r.title.toLowerCase().includes(q) && !r.summary.toLowerCase().includes(q)) continue;
      out.push(r);
    }
    // Rank: curated & rich stages & historical depth first so signal rises above archive!
    out.sort((a, b) => {
      const score = (x: ApertureRecord) =>
        (x.tier === 0 ? 1000 : x.tier === 1 ? 250 : 30) +
        ((x.flags & 4) !== 0 ? 450 : 0) +
        ((x.flags & 2) !== 0 ? 220 : 0) +
        ((x.eraMask & 15) !== 0 ? 150 : 0);
      return score(b) - score(a) || a.title.localeCompare(b.title, 'ar');
    });
    return out;
  }, [selectedCluster, activeRecords, lensEraIdx, lensDomainIdx, lensQuery]);

  // Logarithmic Era Arcs for the Aperture Lens inner ring (prevents 3,690 modern from crushing 18 ancient!)
  const eraArcs = useMemo((): ArcSegment[] => {
    if (!selectedCluster || !corpus) return [];
    const weights = selectedCluster.eraCounts.map((c) => (c > 0 ? Math.log2(c + 1) + 0.65 : 0.22));
    const sum = weights.reduce((a, b) => a + b, 0);
    const gap = 0.06;
    const usable = Math.PI * 2 - gap * 5;
    let cursor = -Math.PI / 2;
    return corpus.eras.map((er, idx) => {
      const sweep = (weights[idx] / sum) * usable;
      const seg: ArcSegment = {
        eraIdx: idx,
        startAngle: cursor,
        endAngle: cursor + sweep,
        count: selectedCluster.eraCounts[idx],
        color: er.color,
        label: er.label
      };
      cursor += sweep + gap;
      return seg;
    });
  }, [selectedCluster, corpus]);

  // Domain petal counts filtered by current lensEraIdx
  const lensDomainCounts = useMemo(() => {
    const counts = [0, 0, 0, 0, 0, 0, 0, 0];
    if (!selectedCluster) return counts;
    for (let i = 0; i < selectedCluster.recordIndices.length; i++) {
      const r = activeRecords[selectedCluster.recordIndices[i]];
      if (!r) continue;
      if (lensEraIdx !== null && (r.eraMask & ERA_BITS[lensEraIdx]) === 0) continue;
      counts[r.domainIdx]++;
    }
    return counts;
  }, [selectedCluster, activeRecords, lensEraIdx]);

  const STARS_PER_PAGE = 24;
  const pageCount = Math.max(1, Math.ceil(lensRecords.length / STARS_PER_PAGE));
  const safePage = Math.min(lensPage, pageCount - 1);
  const visibleStars = useMemo(
    () => lensRecords.slice(safePage * STARS_PER_PAGE, (safePage + 1) * STARS_PER_PAGE),
    [lensRecords, safePage]
  );

  // Related records for the currently open Visual Stage
  const stageRelated = useMemo(() => {
    if (!stageRecord || stageRecord.idx >= adjacency.length) return [] as ApertureRecord[];
    const edges = adjacency[stageRecord.idx];
    if (!edges || edges.length === 0) return [];
    const out: ApertureRecord[] = [];
    for (let i = 0; i < edges.length && out.length < 12; i++) {
      const target = baseRecords[edges[i]];
      if (target) out.push(target);
    }
    return out;
  }, [stageRecord, adjacency, baseRecords]);

  // Neighbors on the same patch of ground for Place Stratigraphy stage
  const stageSpotNeighbors = useMemo(() => {
    if (!stageRecord) return [] as ApertureRecord[];
    const cl = aggregated.recordToCluster.get(stageRecord.idx) ?? selectedCluster;
    if (!cl) return [stageRecord];
    return cl.recordIndices
      .slice(0, 120)
      .map((idx) => activeRecords[idx])
      .filter((x): x is ApertureRecord => Boolean(x));
  }, [stageRecord, aggregated.recordToCluster, selectedCluster, activeRecords]);

  // Keep latest render state in refs for zero-rebind 60fps canvas loop
  const stateRef = useRef({
    clusters: aggregated.clusters,
    threads: clusterThreads,
    routes: corpus?.routes ?? [],
    domains: corpus?.domains ?? [],
    showRoutes,
    selectedCluster,
    hoveredCluster,
    hoveredStar,
    recordToCluster: aggregated.recordToCluster,
    adjacency,
    baseRecords,
    lensOpen: Boolean(selectedCluster)
  });
  stateRef.current = {
    clusters: aggregated.clusters,
    threads: clusterThreads,
    routes: corpus?.routes ?? [],
    domains: corpus?.domains ?? [],
    showRoutes,
    selectedCluster,
    hoveredCluster,
    hoveredStar,
    recordToCluster: aggregated.recordToCluster,
    adjacency,
    baseRecords,
    lensOpen: Boolean(selectedCluster)
  };

  // Publish live metrics for automated verification & transparent telemetry
  useEffect(() => {
    (window as unknown as {__SATAC_APERTURE_METRICS__?: Record<string, unknown>}).__SATAC_APERTURE_METRICS__ = {
      corpusTotal: corpus?.counts.total ?? 0,
      activeRecords: activeRecords.length,
      visibleRecords: aggregated.visibleCount,
      clusterCount: aggregated.clusters.length,
      selectedSpotLabel: selectedCluster?.label ?? null,
      selectedSpotTotal: selectedCluster?.total ?? 0,
      lensFilteredCount: lensRecords.length,
      stageOpen: Boolean(stageRecord),
      syntheticMode: signalDepth === 'stress100k',
      frameMs
    };
  }, [corpus, activeRecords.length, aggregated.visibleCount, aggregated.clusters.length, selectedCluster, lensRecords.length, stageRecord, signalDepth, frameMs]);

  // Main 60fps Canvas2D Luminous Field renderer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTs = 0;
    let lastZoomBucket = 1.0;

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
      const lerp = 1 - Math.exp(-8.2 * dt);
      cam.x += (cam.tx - cam.x) * lerp;
      cam.y += (cam.ty - cam.y) * lerp;
      cam.zoom += (cam.tz - cam.zoom) * lerp;
      if (Math.abs(cam.tx - cam.x) < 0.35) cam.x = cam.tx;
      if (Math.abs(cam.ty - cam.y) < 0.35) cam.y = cam.ty;
      if (Math.abs(cam.tz - cam.zoom) < 0.002) cam.zoom = cam.tz;

      // Quantize zoom tier for re-bucketing only when zoom crosses meaningful thresholds
      const quantized = cam.zoom < 0.45 ? 0.35 : cam.zoom < 0.85 ? 0.65 : cam.zoom < 1.55 ? 1.15 : cam.zoom < 2.6 ? 2.0 : 3.2;
      if (Math.abs(quantized - lastZoomBucket) > 0.05) {
        lastZoomBucket = quantized;
        setZoomTier(quantized);
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const vw = canvas.width / dpr;
      const vh = canvas.height / dpr;
      const st = stateRef.current;
      // When Aperture Lens is open on the left, shift map focal center to the right half!
      const centerX = st.lensOpen && vw > 900 ? vw * 0.72 : vw * 0.5;
      const centerY = vh * 0.5;

      const worldToScreen = (wx: number, wy: number) => ({
        sx: centerX + (wx - cam.x) * cam.zoom,
        sy: centerY + (wy - cam.y) * cam.zoom
      });

      ctx.save();
      ctx.scale(dpr, dpr);

      // Deep celestial midnight backdrop
      const bg = ctx.createRadialGradient(centerX, centerY, 40, centerX, centerY, Math.max(vw, vh) * 0.78);
      bg.addColorStop(0, '#0a1626');
      bg.addColorStop(0.65, '#050b14');
      bg.addColorStop(1, '#03060c');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, vw, vh);

      // Subtle celestial coordinate rings around focal center
      ctx.save();
      ctx.strokeStyle = 'rgba(130, 178, 215, 0.06)';
      ctx.lineWidth = 1;
      for (const rad of [130, 250, 390, 560]) {
        ctx.beginPath();
        ctx.arc(centerX, centerY, rad, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // Natural Earth dark-tinted relief basemap
      ctx.save();
      ctx.translate(centerX, centerY);
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(-cam.x, -cam.y);

      const ow = worldImgRef.current;
      const ar = arabiaImgRef.current;
      if (ow && ow.complete && ow.naturalWidth > 0) {
        ctx.save();
        ctx.filter = 'brightness(0.36) contrast(1.25) saturate(0.45)';
        ctx.globalAlpha = 0.85;
        ctx.drawImage(ow, globalWorldBounds.x, globalWorldBounds.y, globalWorldBounds.w, globalWorldBounds.h);
        if (ar && ar.complete && ar.naturalWidth > 0 && cam.zoom >= 0.55) {
          ctx.globalAlpha = Math.min(0.92, (cam.zoom - 0.55) * 1.4);
          ctx.drawImage(ar, 0, 0, WORLD_W, WORLD_H);
        }
        ctx.restore();
      }

      // Historic 145 caravan & Hajj routes (subtle golden capillaries)
      if (st.showRoutes && st.routes.length > 0) {
        ctx.save();
        ctx.strokeStyle = 'rgba(242, 207, 141, 0.22)';
        ctx.lineWidth = Math.max(0.7, 1.25 / cam.zoom);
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

      // Luminous curved cross-cluster threads (screen space Bézier arcs)
      const activeKey = st.hoveredCluster?.key ?? st.selectedCluster?.key ?? null;
      if (st.threads.length > 0) {
        ctx.save();
        for (let i = 0; i < st.threads.length; i++) {
          const e = st.threads[i];
          const p1 = latLonToWorld(e.from.lat, e.from.lon);
          const p2 = latLonToWorld(e.to.lat, e.to.lon);
          const s1 = worldToScreen(p1.x, p1.y);
          const s2 = worldToScreen(p2.x, p2.y);
          if (
            (s1.sx < -120 && s2.sx < -120) ||
            (s1.sx > vw + 120 && s2.sx > vw + 120) ||
            (s1.sy < -120 && s2.sy < -120) ||
            (s1.sy > vh + 120 && s2.sy > vh + 120)
          ) {
            continue;
          }
          const isFocus = activeKey !== null && (e.from.key === activeKey || e.to.key === activeKey);
          const mx = (s1.sx + s2.sx) * 0.5;
          const my = (s1.sy + s2.sy) * 0.5;
          const dx = s2.sx - s1.sx;
          const dy = s2.sy - s1.sy;
          const dist = Math.hypot(dx, dy);
          const lift = Math.min(85, dist * 0.22);
          const cx = mx - (dy / Math.max(1, dist)) * lift;
          const cy = my + (dx / Math.max(1, dist)) * lift;

          ctx.beginPath();
          ctx.moveTo(s1.sx, s1.sy);
          ctx.quadraticCurveTo(cx, cy, s2.sx, s2.sy);
          ctx.strokeStyle = isFocus
            ? 'rgba(245, 214, 146, 0.72)'
            : `rgba(116, 198, 232, ${Math.min(0.28, 0.08 + Math.log2(e.weight + 1) * 0.045).toFixed(3)})`;
          ctx.lineWidth = isFocus ? 1.8 : 0.85;
          ctx.stroke();
        }
        ctx.restore();
      }

      // If hovering a star inside the Aperture Lens, illuminate its exact cross-map links!
      if (st.hoveredStar && st.hoveredStar.idx < st.adjacency.length) {
        const edges = st.adjacency[st.hoveredStar.idx];
        const originW = latLonToWorld(st.hoveredStar.lat, st.hoveredStar.lon);
        const oS = worldToScreen(originW.x, originW.y);
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 224, 150, 0.9)';
        ctx.lineWidth = 2;
        for (let i = 0; i < edges.length && i < 14; i++) {
          const dst = st.baseRecords[edges[i]];
          if (!dst) continue;
          const dW = latLonToWorld(dst.lat, dst.lon);
          const dS = worldToScreen(dW.x, dW.y);
          ctx.beginPath();
          ctx.moveTo(oS.sx, oS.sy);
          ctx.quadraticCurveTo((oS.sx + dS.sx) * 0.5, (oS.sy + dS.sy) * 0.5 - 32, dS.sx, dS.sy);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(dS.sx, dS.sy, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = '#fff3cf';
          ctx.fill();
        }
        ctx.restore();
      }

      // Draw Luminous Density Orbs + Spectral Domain Rings
      const hitList: Array<{cl: ApertureCluster; sx: number; sy: number; r: number}> = [];
      const domains = st.domains;
      const placedLabelBoxes: Array<{x1: number; y1: number; x2: number; y2: number}> = [];

      // Draw smaller orbs first, largest suns on top
      const clusters = st.clusters;
      for (let i = clusters.length - 1; i >= 0; i--) {
        const cl = clusters[i];
        const wp = latLonToWorld(cl.lat, cl.lon);
        const {sx, sy} = worldToScreen(wp.x, wp.y);
        if (sx < -45 || sx > vw + 45 || sy < -45 || sy > vh + 45) continue;

        const r = 4.5 + Math.log2(cl.total + 1) * 2.55;
        const isSel = st.selectedCluster?.key === cl.key;
        const isHov = st.hoveredCluster?.key === cl.key;
        const domColor = domains[cl.dominantDomain]?.color ?? '#f2cf8d';

        // Atmospheric glow halo
        const haloR = r * (isSel ? 3.2 : isHov ? 2.7 : 2.2);
        const g = ctx.createRadialGradient(sx, sy, r * 0.2, sx, sy, haloR);
        g.addColorStop(0, isSel ? 'rgba(255, 232, 168, 0.72)' : `${domColor}70`);
        g.addColorStop(0.45, `${domColor}26`);
        g.addColorStop(1, 'rgba(5, 11, 20, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(sx, sy, haloR, 0, Math.PI * 2);
        ctx.fill();

        // Spectral segmented domain ring (shows exact internal composition of crowded spots!)
        if (cl.total >= 5 && domains.length === 8) {
          let ang = -Math.PI / 2;
          const ringR = r + 2.6;
          ctx.lineWidth = isSel ? 2.6 : 1.8;
          for (let d = 0; d < 8; d++) {
            const cnt = cl.domainCounts[d];
            if (cnt <= 0) continue;
            const span = (cnt / cl.total) * Math.PI * 2;
            ctx.beginPath();
            ctx.arc(sx, sy, ringR, ang, ang + Math.max(0.08, span - 0.04));
            ctx.strokeStyle = domains[d].color;
            ctx.stroke();
            ang += span;
          }
        }

        // Core star orb
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(3, r * 0.56), 0, Math.PI * 2);
        ctx.fillStyle = isSel ? '#fff9e6' : cl.total >= 150 ? '#ffe7b3' : domColor;
        ctx.fill();

        hitList.push({cl, sx, sy, r: Math.max(12, r + 5)});
      }

      // Glowing Focal Aperture Beam bridging the selected map spot to the left Constellation!
      if (st.selectedCluster && vw > 900) {
        const wp = latLonToWorld(st.selectedCluster.lat, st.selectedCluster.lon);
        const {sx, sy} = worldToScreen(wp.x, wp.y);
        const bridgeX = vw * 0.48;
        const bridgeY = vh * 0.5;
        ctx.save();
        const beam = ctx.createLinearGradient(sx, sy, bridgeX, bridgeY);
        beam.addColorStop(0, 'rgba(255, 226, 152, 0.92)');
        beam.addColorStop(0.5, 'rgba(110, 214, 245, 0.85)');
        beam.addColorStop(1, 'rgba(255, 232, 175, 0.95)');
        ctx.strokeStyle = beam;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.bezierCurveTo((sx + bridgeX) * 0.5, sy, (sx + bridgeX) * 0.5, bridgeY, bridgeX, bridgeY);
        ctx.stroke();
        // Aperture focal diamond node
        ctx.fillStyle = '#fff5d6';
        ctx.beginPath();
        ctx.arc(bridgeX, bridgeY, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Collision-free luminous Arabic labels for top clusters (zero overlaps!)
      ctx.save();
      ctx.font = '600 11.5px system-ui, Tahoma, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const maxLabels = st.lensOpen ? 12 : 22;
      let drawnLabels = 0;
      const minLabelX = st.lensOpen && vw > 900 ? vw * 0.5 : 32;

      for (let i = 0; i < clusters.length && drawnLabels < maxLabels; i++) {
        const cl = clusters[i];
        const wp = latLonToWorld(cl.lat, cl.lon);
        const {sx, sy} = worldToScreen(wp.x, wp.y);
        if (sx < minLabelX || sx > vw - 36 || sy < 86 || sy > vh - 104) continue;
        // Keep labels clear of the top-left and top-right HUD cards
        if (sy < 156 && (sx < 590 || sx > vw - 480)) continue;
        const shortName = cl.label.length > 22 ? cl.label.slice(0, 21).trim() + '…' : cl.label;
        const text = cl.total > 1 ? `${shortName} · ${cl.total.toLocaleString('en-US')}` : shortName;
        const w = ctx.measureText(text).width + 14;
        const h = 20;
        const r = 4.5 + Math.log2(cl.total + 1) * 2.55;
        const ly = sy - r - 14;
        const box = {x1: sx - w / 2, y1: ly - h / 2, x2: sx + w / 2, y2: ly + h / 2};
        if (box.x1 < minLabelX - 10 || box.x2 > vw - 12) continue;
        const collides = placedLabelBoxes.some(
          (b) => !(box.x2 + 4 < b.x1 || box.x1 - 4 > b.x2 || box.y2 + 3 < b.y1 || box.y1 - 3 > b.y2)
        );
        if (collides) continue;
        placedLabelBoxes.push(box);
        drawnLabels++;

        const isSel = st.selectedCluster?.key === cl.key;
        ctx.fillStyle = isSel ? 'rgba(242, 207, 141, 0.24)' : 'rgba(6, 14, 25, 0.84)';
        ctx.strokeStyle = isSel ? '#f2cf8d' : 'rgba(134, 180, 212, 0.32)';
        ctx.lineWidth = isSel ? 1.4 : 0.9;
        ctx.beginPath();
        ctx.roundRect(box.x1, box.y1, w, h, 9);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isSel ? '#fff6dd' : '#e8f1f8';
        ctx.fillText(text, sx, ly + 0.5);
      }
      ctx.restore();

      ctx.restore();
      screenClustersRef.current = hitList;

      const elapsed = performance.now() - t0;
      if (Math.random() < 0.2 || elapsed > 8) {
        setFrameMs(Number(elapsed.toFixed(1)));
      }

      const moving =
        Math.abs(cam.tx - cam.x) > 0.35 ||
        Math.abs(cam.ty - cam.y) > 0.35 ||
        Math.abs(cam.tz - cam.zoom) > 0.002;
      if (moving) requestFrame();
      else lastTs = 0;
    };

    window.addEventListener('resize', resize);
    resize();
    return () => {
      window.removeEventListener('resize', resize);
      if (rafId) cancelAnimationFrame(rafId);
      scheduleRenderRef.current = () => {};
    };
  }, [globalWorldBounds]);

  // Trigger redraw whenever data/filters/selection change
  useEffect(() => {
    scheduleRenderRef.current();
  }, [aggregated, clusterThreads, showRoutes, selectedCluster, hoveredCluster, hoveredStar]);

  // Canvas pointer & wheel interaction
  const findClusterAt = (clientX: number, clientY: number): ApertureCluster | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const hits = screenClustersRef.current;
    let best: ApertureCluster | null = null;
    let bestD = Infinity;
    for (let i = hits.length - 1; i >= 0; i--) {
      const h = hits[i];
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
    const hit = findClusterAt(e.clientX, e.clientY);
    if (hit?.key !== hoveredCluster?.key) {
      setHoveredCluster(hit);
    }
  };

  const onPointerUp = (e: PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    const wasClick = d.moved < 6;
    d.active = false;
    if (wasClick) {
      const hit = findClusterAt(e.clientX, e.clientY);
      if (hit) openCluster(hit);
    }
  };

  const onWheel = (e: WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.24 : 0.8;
    const cam = camRef.current;
    cam.tz = Math.max(0.22, Math.min(8.5, cam.tz * factor));
    scheduleRenderRef.current();
  };

  // Click hotspot button: fly AND auto-open the main crowded cluster there!
  const jumpToHotspot = (preset: (typeof HOTSPOT_PRESETS)[number]) => {
    flyTo(preset.lon, preset.lat, preset.zoom);
    if (preset.id === 'peninsula' || preset.id === 'continents') {
      setSelectedFocus(null);
      return;
    }
    // Find nearest cluster to preset and open its Aperture Lens immediately
    let nearest: ApertureCluster | null = null;
    let bestD = Infinity;
    for (let i = 0; i < aggregated.clusters.length; i++) {
      const cl = aggregated.clusters[i];
      const d = Math.hypot(cl.lon - preset.lon, cl.lat - preset.lat);
      if (d < bestD) {
        bestD = d;
        nearest = cl;
      }
    }
    if (nearest && bestD < 2.2) {
      openCluster(nearest);
    }
  };

  const domains = corpus?.domains ?? [];
  const eras = corpus?.eras ?? [];

  return (
    <div className="ap-root" dir="rtl" data-testid="aperture-atlas">
      {/* Full-Bleed Celestial Luminous Density Canvas */}
      <canvas
        ref={canvasRef}
        className="ap-canvas"
        style={{cursor: hoveredCluster ? 'pointer' : 'grab'}}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onWheel={onWheel}
      />

      {loadError && (
        <div className="ap-error-banner" role="alert">
          {loadError}
        </div>
      )}

      {/* Top-Right Marginalia: Brand + Real Telemetry + Crowding Hotspot Stress Jumps */}
      <header className="ap-top-right">
        <div className="ap-brand-card">
          <div className="ap-brand-row">
            <span className="ap-brand-orb" aria-hidden="true" />
            <div>
              <h1>SATAC · مرصد الأعماق والآفاق</h1>
              <p>مختبر فكّ التزاحم على السجل الكامل — النص هامش مساعد والوسيلة البصرية هي الحدث</p>
            </div>
          </div>
          <div className="ap-telemetry" data-testid="aperture-telemetry">
            <span>
              السجل المرئي: <strong dir="ltr">{aggregated.visibleCount.toLocaleString('en-US')}</strong>
            </span>
            <span>
              البؤر: <strong dir="ltr">{aggregated.clusters.length}</strong>
            </span>
            <span>
              الإطار: <strong dir="ltr">{frameMs} ms</strong>
            </span>
            {signalDepth === 'stress100k' && (
              <span className="ap-syn-tag">وضع اختبار كثافة اصطناعي (×4)</span>
            )}
          </div>
        </div>

        <nav className="ap-hotspots" aria-label="اختبار أشد بقع التزاحم">
          {HOTSPOT_PRESETS.map((h) => (
            <button
              key={h.id}
              type="button"
              className="ap-hotspot-btn"
              title={h.hint}
              onClick={() => jumpToHotspot(h)}
            >
              {h.label}
            </button>
          ))}
        </nav>
      </header>

      {/* Top-Left Minimal Controls: Signal Depth + Era Equity + Scope + Search */}
      <div className="ap-top-left">
        <div className="ap-control-row">
          <input
            type="search"
            className="ap-search"
            aria-label="بحث فوري في 24,408 سجلًا"
            placeholder="ابحث في 24,408 سجلًا (مثال: الساق، الدرعية، لونير)..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <a className="ap-nav-link" href="/">
            بلاطات الزمن
          </a>
          <a className="ap-nav-link" href="/?view=gis">
            وضع الباحث
          </a>
        </div>

        <div className="ap-signal-bar" role="group" aria-label="عمق الإشارة والكثافة">
          {(
            [
              {id: 'core', label: 'النواة المحرّرة (1,161)'},
              {id: 'durable', label: 'الراسخة (~19k)'},
              {id: 'all', label: 'السجل الكامل (24,408)'},
              {id: 'stress100k', label: 'محاكاة 97k (اصطناعي)'}
            ] as const
          ).map((s) => (
            <button
              key={s.id}
              type="button"
              className={'ap-pill' + (signalDepth === s.id ? ' active' : '') + (s.id === 'stress100k' ? ' warn' : '')}
              onClick={() => setSignalDepth(s.id)}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="ap-toggle-row">
          <button
            type="button"
            className={'ap-toggle-chip' + (balancedEraEquity ? ' active' : '')}
            onClick={() => setBalancedEraEquity((v) => !v)}
            title="يوازن الوزن البصري للجيولوجي والتاريخي حتى لا يبتلع المعاصر العمق الزمني"
          >
            ✦ توازن العمق التاريخي
          </button>
          <button
            type="button"
            className={'ap-toggle-chip' + (saudiScopeOnly ? ' active' : '')}
            onClick={() => setSaudiScopeOnly((v) => !v)}
            title="تصفية تجمعات الخليج غير السعودية من multilane (8,027 سجلًا)"
          >
            {saudiScopeOnly ? '✓ نطاق المملكة والامتداد الموثّق' : 'إظهار تجمعات الخليج (multilane)'}
          </button>
          <button
            type="button"
            className={'ap-toggle-chip' + (showThreads ? ' active' : '')}
            onClick={() => setShowThreads((v) => !v)}
          >
            الخيوط المتقاطعة
          </button>
          <button
            type="button"
            className={'ap-toggle-chip' + (showRoutes ? ' active' : '')}
            onClick={() => setShowRoutes((v) => !v)}
          >
            طرق القوافل (145)
          </button>
        </div>
      </div>

      {/* Hover Marginalia Card when hovering a cluster on the map */}
      {hoveredCluster && !selectedCluster && (
        <div className="ap-hover-marginalia">
          <div className="ap-hm-title">
            <strong>{hoveredCluster.label}</strong>
            <span dir="ltr">{hoveredCluster.total.toLocaleString('en-US')} سجلًا</span>
          </div>
          <div className="ap-hm-eras">
            {eras.map((er, idx) =>
              hoveredCluster.eraCounts[idx] > 0 ? (
                <span key={er.id} style={{color: er.color}}>
                  {er.label}: {hoveredCluster.eraCounts[idx]}
                </span>
              ) : null
            )}
          </div>
          <small>انقر على البؤرة لتفتيحها عبر «عدسة التفتّح» دون قائمة نصية</small>
        </div>
      )}

      {/* LEVEL 2: THE APERTURE LENS (Interactive Radial Constellation for Congested Spots!) */}
      {selectedCluster && (
        <section className="ap-lens-panel" aria-label={`عدسة التفتّح: ${selectedCluster.label}`} data-testid="aperture-lens">
          <div className="ap-lens-header">
            <div>
              <span className="ap-lens-eyebrow">عدسة فكّ التزاحم الثنائية (الزمن × الطبيعة المعرفية)</span>
              <h2>
                {selectedCluster.label}{' '}
                <em dir="ltr">({selectedCluster.total.toLocaleString('en-US')} سجلًا)</em>
              </h2>
            </div>
            <button
              type="button"
              className="ap-lens-close"
              aria-label="إغلاق عدسة التفتّح"
              onClick={() => setSelectedFocus(null)}
            >
              ✕
            </button>
          </div>

          {/* Interactive SVG Constellation inspired by the user's celestial left cluster */}
          <div className="ap-constellation-wrap">
            <svg className="ap-constellation-svg" viewBox="0 0 560 540" role="img" aria-label="كوكبة فك التزاحم">
              <defs>
                <radialGradient id="apCenterGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="rgba(255, 226, 152, 0.42)" />
                  <stop offset="65%" stopColor="rgba(94, 198, 235, 0.14)" />
                  <stop offset="100%" stopColor="rgba(5, 11, 20, 0)" />
                </radialGradient>
              </defs>

              {/* Concentric horizon rings */}
              <circle cx="280" cy="270" r="244" fill="none" stroke="rgba(126, 184, 222, 0.12)" strokeDasharray="2 6" />
              <circle cx="280" cy="270" r="158" fill="none" stroke="rgba(242, 207, 141, 0.14)" />
              <circle cx="280" cy="270" r="88" fill="url(#apCenterGlow)" />

              {/* Outer Orbit: Luminous Knowledge Stars (top 24 ranked records in active filter!) */}
              {visibleStars.map((star, i) => {
                const dom = domains[star.domainIdx] ?? domains[0];
                // Anchor star near its domain petal angle for organic visual clustering!
                const petalAngle = (star.domainIdx / 8) * Math.PI * 2 - Math.PI / 2;
                const spreadAngle = (i / Math.max(1, visibleStars.length)) * Math.PI * 2 - Math.PI / 2;
                const angle = lensDomainIdx !== null ? spreadAngle : spreadAngle;
                const px = 280 + Math.cos(petalAngle) * 150;
                const py = 270 + Math.sin(petalAngle) * 150;
                const starR = 216 + (i % 2 === 0 ? 18 : -8);
                const sx = 280 + Math.cos(angle) * starR;
                const sy = 270 + Math.sin(angle) * starR;
                const isHov = hoveredStar?.idx === star.idx;
                const isCurated = star.tier === 0;
                return (
                  <g
                    key={star.id}
                    className="ap-star-node"
                    onMouseEnter={() => setHoveredStar(star)}
                    onMouseLeave={() => setHoveredStar(null)}
                    onClick={() => setStageRecord(star)}
                  >
                    <path
                      d={`M ${px.toFixed(1)} ${py.toFixed(1)} Q ${((px + sx) * 0.5).toFixed(1)} ${((py + sy) * 0.5).toFixed(1)} ${sx.toFixed(1)} ${sy.toFixed(1)}`}
                      fill="none"
                      stroke={dom.color}
                      strokeOpacity={isHov ? 0.92 : 0.24}
                      strokeWidth={isHov ? 1.8 : 0.85}
                    />
                    <circle
                      cx={sx}
                      cy={sy}
                      r={isHov ? 9.5 : isCurated ? 6.5 : 4.6}
                      fill={isHov ? '#fff8e0' : dom.color}
                      stroke={isCurated ? '#fff6dc' : '#08131f'}
                      strokeWidth={isCurated ? 1.4 : 1}
                    />
                    {isHov && (
                      <text
                        x="280"
                        y="22"
                        textAnchor="middle"
                        fill="#fff8e0"
                        fontSize="12"
                        fontWeight="700"
                      >
                        {star.title.slice(0, 34)}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Middle Orbit: 8 Domain Constellation Petals */}
              {domains.map((dom, idx) => {
                const count = lensDomainCounts[idx] ?? 0;
                const angle = (idx / 8) * Math.PI * 2 - Math.PI / 2;
                const px = 280 + Math.cos(angle) * 148;
                const py = 270 + Math.sin(angle) * 148;
                const isAct = lensDomainIdx === idx;
                const rad = count === 0 ? 11 : Math.min(26, 12 + Math.log2(count + 1) * 2.1);
                return (
                  <g
                    key={dom.id}
                    className="ap-petal-node"
                    opacity={count === 0 ? 0.32 : 1}
                    onClick={() => {
                      if (count === 0) return;
                      setLensDomainIdx((prev) => (prev === idx ? null : idx));
                      setLensPage(0);
                    }}
                  >
                    <line
                      x1="280"
                      y1="270"
                      x2={px}
                      y2={py}
                      stroke={dom.color}
                      strokeOpacity={isAct ? 0.9 : 0.25}
                      strokeWidth={isAct ? 2.2 : 1}
                    />
                    <circle
                      cx={px}
                      cy={py}
                      r={rad + 4}
                      fill={dom.color}
                      fillOpacity={isAct ? 0.28 : 0.1}
                    />
                    <circle
                      cx={px}
                      cy={py}
                      r={rad}
                      fill={isAct ? dom.color : 'rgba(9, 19, 32, 0.92)'}
                      stroke={dom.color}
                      strokeWidth={isAct ? 2.4 : 1.5}
                    />
                    <text
                      x={px}
                      y={py - 2}
                      textAnchor="middle"
                      fill={isAct ? '#07111c' : '#f5efe3'}
                      fontSize="9.5"
                      fontWeight="700"
                    >
                      {count.toLocaleString('en-US')}
                    </text>
                    <text
                      x={px}
                      y={py + 9}
                      textAnchor="middle"
                      fill={isAct ? '#07111c' : dom.color}
                      fontSize="7.8"
                      fontWeight="600"
                    >
                      {dom.short.split(' ')[0]}
                    </text>
                  </g>
                );
              })}

              {/* Inner Ring: 5 Logarithmic Era Depth Arcs (so 18 ancient aren't crushed by 3,690 modern!) */}
              {eraArcs.map((arc) => {
                const isAct = lensEraIdx === arc.eraIdx;
                const mid = (arc.startAngle + arc.endAngle) * 0.5;
                const lx = 280 + Math.cos(mid) * 86;
                const ly = 270 + Math.sin(mid) * 86;
                return (
                  <g
                    key={arc.eraIdx}
                    className="ap-era-arc"
                    opacity={arc.count === 0 ? 0.25 : 1}
                    onClick={() => {
                      if (arc.count === 0) return;
                      setLensEraIdx((prev) => (prev === arc.eraIdx ? null : arc.eraIdx));
                      setLensPage(0);
                    }}
                  >
                    <path
                      d={describeArc(280, 270, 86, arc.startAngle, arc.endAngle)}
                      fill="none"
                      stroke={arc.color}
                      strokeWidth={isAct ? 14 : 9}
                      strokeLinecap="round"
                      strokeOpacity={isAct ? 0.98 : 0.65}
                    />
                    {arc.count > 0 && (
                      <text x={lx} y={ly + 3} textAnchor="middle" fill="#06101b" fontSize="8.5" fontWeight="800" pointerEvents="none">
                        {arc.count}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Center Hub Core (Click to reset local era/domain filters) */}
              <g
                className="ap-hub-core"
                onClick={() => {
                  setLensEraIdx(null);
                  setLensDomainIdx(null);
                  setLensQuery('');
                  setLensPage(0);
                }}
              >
                <circle cx="280" cy="270" r="56" fill="#07121f" stroke="#f2cf8d" strokeWidth="1.8" />
                <text x="280" y="262" textAnchor="middle" fill="#fff7e6" fontSize="12.5" fontWeight="700">
                  {selectedCluster.label.slice(0, 14)}
                </text>
                <text x="280" y="280" textAnchor="middle" fill="#f2cf8d" fontSize="11.5" fontWeight="700">
                  {lensRecords.length.toLocaleString('en-US')}
                </text>
                <text x="280" y="294" textAnchor="middle" fill="#7fa2bd" fontSize="8.5">
                  {lensEraIdx !== null || lensDomainIdx !== null ? 'انقر لإعادة الفتح' : 'انقر حقبة أو محورًا'}
                </text>
              </g>
            </svg>
          </div>

          {/* Interactive Era Legend Pills (explicit accessible trigger alongside SVG arcs) */}
          <div className="ap-lens-era-strip" role="group" aria-label="حلقات العمق الزمني داخل البقعة">
            {eras.map((er, idx) => {
              const cnt = selectedCluster.eraCounts[idx];
              return (
                <button
                  key={er.id}
                  type="button"
                  disabled={cnt === 0}
                  className={'ap-era-mini' + (lensEraIdx === idx ? ' active' : '')}
                  style={{'--er-color': er.color} as CSSProperties}
                  onClick={() => {
                    setLensEraIdx((prev) => (prev === idx ? null : idx));
                    setLensPage(0);
                  }}
                >
                  <i style={{background: er.color}} />
                  <span>{er.label}</span>
                  <strong dir="ltr">{cnt}</strong>
                </button>
              );
            })}
          </div>

          {/* Quiet Marginalia Preview + Stable Clickable Star Chips (never unmounted on hover!) */}
          <div className="ap-lens-footer">
            {hoveredStar && (
              <div className="ap-star-preview">
                <div className="ap-sp-head">
                  <span style={{color: domains[hoveredStar.domainIdx]?.color}}>
                    {domains[hoveredStar.domainIdx]?.stageLabel}
                  </span>
                  <strong>{hoveredStar.title}</strong>
                </div>
                <p>{hoveredStar.summary}</p>
              </div>
            )}
            <div className="ap-star-chips">
              {visibleStars.slice(0, 6).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  className="ap-star-chip"
                  onMouseEnter={() => setHoveredStar(st)}
                  onMouseLeave={() => setHoveredStar(null)}
                  onClick={() => setStageRecord(st)}
                >
                  <i style={{background: domains[st.domainIdx]?.color}} />
                  <span>{st.title}</span>
                </button>
              ))}
            </div>

            <div className="ap-lens-pager">
              <input
                type="search"
                className="ap-lens-search"
                placeholder={`صفِّ داخل ${selectedCluster.label}...`}
                value={lensQuery}
                onChange={(e) => {
                  setLensQuery(e.target.value);
                  setLensPage(0);
                }}
              />
              <div className="ap-pager-controls">
                <button type="button" disabled={safePage <= 0} onClick={() => setLensPage((p) => Math.max(0, p - 1))}>
                  السابق
                </button>
                <span dir="ltr">
                  {safePage + 1} / {pageCount}
                </span>
                <button type="button" disabled={safePage >= pageCount - 1} onClick={() => setLensPage((p) => Math.min(pageCount - 1, p + 1))}>
                  التالي
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Bottom Unified Logarithmic Timeline & 8 Visual Domain Lenses */}
      <footer className="ap-bottom-dock">
        <div className="ap-timeline-bar" role="tablist" aria-label="الأفق الزمني الموحد">
          <button
            type="button"
            role="tab"
            aria-selected={eraFilter === 0}
            className={'ap-time-btn' + (eraFilter === 0 ? ' active' : '')}
            onClick={() => setEraFilter(0)}
          >
            كل الأعماق الزمنية
          </button>
          {eras.map((er, idx) => (
            <button
              key={er.id}
              type="button"
              role="tab"
              aria-selected={eraFilter === ERA_BITS[idx]}
              className={'ap-time-btn' + (eraFilter === ERA_BITS[idx] ? ' active' : '')}
              style={{'--er-color': er.color} as CSSProperties}
              onClick={() => setEraFilter((prev) => (prev === ERA_BITS[idx] ? 0 : ERA_BITS[idx]))}
            >
              <i style={{background: er.color}} />
              <span>{er.label}</span>
              <small>{er.span}</small>
            </button>
          ))}
        </div>

        <div className="ap-domain-bar" role="group" aria-label="العدسات البصرية الثمانية">
          <button
            type="button"
            className={'ap-dom-pill' + (domainFilter === null ? ' active' : '')}
            onClick={() => setDomainFilter(null)}
          >
            كل العدسات
          </button>
          {domains.map((d, idx) => (
            <button
              key={d.id}
              type="button"
              className={'ap-dom-pill' + (domainFilter === idx ? ' active' : '')}
              style={{'--dom-color': d.color} as CSSProperties}
              onClick={() => setDomainFilter((prev) => (prev === idx ? null : idx))}
            >
              <i style={{background: d.color}} />
              {d.short}
            </button>
          ))}
        </div>
      </footer>

      {/* LEVEL 3: DECLARATIVE INTERACTIVE VISUAL STAGE */}
      {stageRecord && corpus && (
        <ApertureVisualStage
          record={stageRecord}
          detail={corpus.details[stageRecord.id]}
          domains={domains}
          eras={eras}
          allRecords={activeRecords}
          neighborsInSpot={stageSpotNeighbors}
          relatedRecords={stageRelated}
          onSelectRecord={(next) => {
            setStageRecord(next);
            flyTo(next.lon, next.lat, Math.max(camRef.current.tz, 2.2));
          }}
          onClose={() => setStageRecord(null)}
        />
      )}
    </div>
  );
}
