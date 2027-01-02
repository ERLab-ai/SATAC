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
  aggregateApertureClusters,
  buildAdjacency,
  hydrateRecords,
  type ApertureCluster,
  type ApertureCorpusRaw,
  type ApertureRecord,
  type SignalDepth
} from './apertureTypes';
import {
  CURATED_HUBS,
  CURATED_LANDMARKS,
  CURATED_STORIES,
  HUBS_BY_ID,
  LANDMARKS_BY_ID,
  STORIES_BY_ID,
  type CuratedHub,
  type CuratedLandmark,
  type CuratedStory
} from './storyCatalog';
import {LandmarkMuseumPlate, StorySceneVignette} from './StoryVisualPlates';
import HexMorphCutaway from './HexMorphCutaway';
import './hexMorph.css';

type AtlasLens = 'experience' | 'archive';

const ERA_STRATA_COLORS = ['#c97848', '#d9a44b', '#3f9fb5', '#3d8f68', '#8b6ea8'] as const;

const HUB_MOTIF_GLYPH: Record<CuratedHub['motif'], string> = {
  sanctuary: '◈',
  oasis: '❖',
  canyon: '▲',
  citadel: '⌂',
  incense: '✦',
  oil: '⬡',
  rockart: '✎',
  port: '↝'
};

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

/** Draw an elevated warm illustrated Hub Medallion (NO raw database count badges!) */
function drawHubMedallion(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  hub: CuratedHub,
  isSelected: boolean,
  isHovered: boolean,
  dimmed: boolean
) {
  const hasStories = hub.storyIds.length > 0;
  const r = isSelected ? 23 : isHovered ? 21 : hasStories ? 19 : 16;
  const lift = isSelected ? 9 : 6;

  ctx.save();
  ctx.globalAlpha = dimmed ? 0.2 : 1;

  // Soft warm ambient glow for selected or story-bearing hubs
  if (isSelected || (hasStories && !dimmed)) {
    ctx.beginPath();
    ctx.arc(sx, sy - lift, r + (isSelected ? 16 : 9), 0, Math.PI * 2);
    ctx.fillStyle = isSelected ? 'rgba(244, 200, 106, 0.28)' : 'rgba(244, 200, 106, 0.14)';
    ctx.fill();
  }

  // Ground drop shadow
  ctx.fillStyle = 'rgba(18, 14, 10, 0.34)';
  traceHex(ctx, sx + 3, sy + 5, r * 1.04);
  ctx.fill();

  // Tactile 2.5D bevel skirt
  const vb = hexVerts(sx, sy, r);
  const vt = hexVerts(sx, sy - lift, r);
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
  ctx.fillStyle = isSelected ? '#b85d3b' : hasStories ? '#b48135' : '#7b6852';
  ctx.fill();

  // Warm illustrated parchment top face
  const topY = sy - lift;
  traceHex(ctx, sx, topY, r);
  ctx.fillStyle = isSelected ? '#fff6de' : isHovered ? '#faf0d4' : '#f4e6c7';
  ctx.fill();
  ctx.strokeStyle = isSelected ? '#b85d3b' : hasStories ? '#8f601d' : '#5e4e3d';
  ctx.lineWidth = isSelected ? 2.4 : 1.5;
  ctx.stroke();

  // Engraved motif symbol (NO database count!)
  ctx.fillStyle = isSelected ? '#9e4728' : '#2c2116';
  ctx.font = '700 13px system-ui, Tahoma, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(HUB_MOTIF_GLYPH[hub.motif], sx, topY + 0.5);

  // Delicate golden story-seal dot at top-right corner of the hex if it holds curated stories
  if (hasStories && !dimmed) {
    ctx.beginPath();
    ctx.arc(sx + r * 0.72, topY - r * 0.56, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#c85a32';
    ctx.strokeStyle = '#fff5dc';
    ctx.lineWidth = 1.4;
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

/** Optional Analyst/Archive Density Stack (ONLY rendered when user intentionally activates Archive Lens!) */
function drawArchiveDensityStack(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  r: number,
  total: number,
  isHovered: boolean
) {
  const sliceCount = Math.max(1, Math.min(5, Math.round(Math.log2(total + 1) * 0.45)));
  const sliceH = Math.max(3, Math.min(5, r * 0.24));
  const lift = sliceCount * sliceH;
  const col = heatColorForCount(total);

  ctx.save();
  ctx.fillStyle = 'rgba(20, 16, 11, 0.28)';
  traceHex(ctx, sx + 3, sy + 4, r);
  ctx.fill();

  for (let s = 0; s < sliceCount; s++) {
    const yb = sy - s * sliceH;
    const yt = yb - sliceH;
    const vb = hexVerts(sx, yb, r);
    const vt = hexVerts(sx, yt, r);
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
    ctx.fillStyle = col;
    ctx.fill();
    ctx.strokeStyle = 'rgba(30, 22, 14, 0.36)';
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }

  const topY = sy - lift;
  traceHex(ctx, sx, topY, r);
  ctx.fillStyle = col;
  ctx.fill();
  ctx.strokeStyle = isHovered ? '#fff4d4' : 'rgba(54, 40, 24, 0.62)';
  ctx.lineWidth = isHovered ? 2 : 1;
  ctx.stroke();

  ctx.fillStyle = total > 350 ? '#fff6e4' : '#2a2016';
  ctx.font = '700 9px system-ui, Tahoma, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(total >= 1000 ? `${(total / 1000).toFixed(1)}k` : String(total), sx, topY + 0.5);
  ctx.restore();
}

export default function HexMorphAtlas() {
  const tiles = useMemo(() => buildHexTiles(), []);

  // Quiet background archive corpus (NEVER clutters the front map; powers search, Tile Archive & optional Archive Lens!)
  const [corpus, setCorpus] = useState<ApertureCorpusRaw | null>(null);
  const [baseRecords, setBaseRecords] = useState<ApertureRecord[]>([]);
  const [adjacency, setAdjacency] = useState<Int32Array[]>([]);

  // Core Experience Mode: 'experience' (clean museum atlas) vs 'archive' (opt-in sepia density/archive lens)
  const [lens, setLens] = useState<AtlasLens>('experience');
  const [searchQuery, setSearchQuery] = useState('');
  const [zoomTier, setZoomTier] = useState(1.0);
  const [archiveDepth, setArchiveDepth] = useState<SignalDepth>('all');

  // Experience State 1: Selected Hub Folio (e.g. Makkah)
  const [selectedHubId, setSelectedHubId] = useState<string | null>(null);
  const [hoveredHubId, setHoveredHubId] = useState<string | null>(null);
  const [hoveredClusterKey, setHoveredClusterKey] = useState<string | null>(null);
  const [archiveExpanded, setArchiveExpanded] = useState(false);
  const [peeledEras, setPeeledEras] = useState(0);

  // Experience State 2: Self-Contained Curated Story Morph (GeoGlobeTales on the Illustrated Hexes!)
  const [activeStoryId, setActiveStoryId] = useState<string | null>(null);
  const [sceneIdx, setSceneIdx] = useState(0);
  const [storyPlaying, setStoryPlaying] = useState(false);
  const [kineticDisplay, setKineticDisplay] = useState(0);

  // Experience State 3: Standalone Bespoke Landmark Plate (e.g. Zamzam, Kiswa — NO fake story!)
  const [activeLandmarkId, setActiveLandmarkId] = useState<string | null>(null);

  // Optional Archive Record Cutaway (when user explores the collapsed archive drawer or Archive Lens)
  const [archiveCutawayRec, setArchiveCutawayRec] = useState<ApertureRecord | null>(null);

  // Smooth 60fps Canvas & Morph Refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const worldImgRef = useRef<HTMLImageElement | null>(null);
  const arabiaImgRef = useRef<HTMLImageElement | null>(null);
  const scheduleRenderRef = useRef<() => void>(() => {});
  const dragRef = useRef({active: false, moved: 0, sx: 0, sy: 0, cx: 0, cy: 0});
  const camRef = useRef({
    x: WORLD_W * 0.48,
    y: WORLD_H * 0.52,
    zoom: 0.72,
    tx: WORLD_W * 0.48,
    ty: WORLD_H * 0.52,
    tz: 0.72
  });
  const morphRef = useRef({
    archive: 0,
    targetArchive: 0,
    storyProgress: 0
  });
  const hubHitsRef = useRef<Array<{hub: CuratedHub; sx: number; sy: number; r: number}>>([]);
  const clusterHitsRef = useRef<Array<{cl: ApertureCluster; sx: number; sy: number; r: number}>>([]);

  const globalWorldBounds = useMemo(() => {
    const tl = latLonToWorld(WORLD_LAT_MAX, WORLD_LON_MIN);
    const br = latLonToWorld(WORLD_LAT_MIN, WORLD_LON_MAX);
    return {x: tl.x, y: tl.y, w: br.x - tl.x, h: br.y - tl.y};
  }, []);

  // Load real 24,408 archive quietly in background
  useEffect(() => {
    const c = new AbortController();
    fetch('/lab/aperture-corpus.json', {signal: c.signal})
      .then((r) => (r.ok ? (r.json() as Promise<ApertureCorpusRaw>) : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((data) => {
        if (c.signal.aborted) return;
        const recs = hydrateRecords(data);
        setCorpus(data);
        setBaseRecords(recs);
        setAdjacency(buildAdjacency(recs.length, data.links));
      })
      .catch(() => {
        // Curated stories & landmarks remain 100% functional even without the archive JSON
      });
    return () => c.abort();
  }, []);

  // Load Natural Earth relief textures
  useEffect(() => {
    const loadImg = (src: string, ref: {current: HTMLImageElement | null}) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        ref.current = img;
        scheduleRenderRef.current();
      };
      img.src = src;
    };
    loadImg('/maps/world-relief.webp', worldImgRef);
    loadImg('/maps/arabia-relief.webp', arabiaImgRef);
  }, []);

  // Sync smooth Chromatic Yielding when toggling Archive Lens
  useEffect(() => {
    morphRef.current.targetArchive = lens === 'archive' ? 1 : 0;
    scheduleRenderRef.current();
  }, [lens]);

  const flyTo = useCallback((lon: number, lat: number, zoom: number) => {
    const wp = latLonToWorld(lat, lon);
    camRef.current.tx = wp.x;
    camRef.current.ty = wp.y;
    camRef.current.tz = zoom;
    scheduleRenderRef.current();
  }, []);

  const activeStory: CuratedStory | null = activeStoryId ? STORIES_BY_ID[activeStoryId] ?? null : null;
  const activeLandmark: CuratedLandmark | null = activeLandmarkId ? LANDMARKS_BY_ID[activeLandmarkId] ?? null : null;
  const selectedHub: CuratedHub | null = selectedHubId ? HUBS_BY_ID[selectedHubId] ?? null : null;

  // Open a Hub Folio cleanly
  const openHub = useCallback(
    (hub: CuratedHub) => {
      setActiveStoryId(null);
      setStoryPlaying(false);
      setActiveLandmarkId(null);
      setArchiveCutawayRec(null);
      setSelectedHubId(hub.id);
      setArchiveExpanded(false);
      setPeeledEras(0);
      flyTo(hub.lon, hub.lat, 1.38);
    },
    [flyTo]
  );

  // Enter a Self-Contained Story Morph (100% Open Illustrated Map — ZERO unrelated topics!)
  const enterStory = useCallback(
    (story: CuratedStory) => {
      setLens('experience');
      setActiveLandmarkId(null);
      setArchiveCutawayRec(null);
      setSelectedHubId(story.hubId);
      setActiveStoryId(story.id);
      setSceneIdx(0);
      setStoryPlaying(false);
      morphRef.current.storyProgress = 0;
      const s0 = story.scenes[0];
      if (s0) flyTo(s0.lon, s0.lat, s0.zoom);
    },
    [flyTo]
  );

  // Open an Intimate Standalone Landmark Cutaway Plate (stays right over its hex — NO fake story!)
  const openLandmark = useCallback(
    (lm: CuratedLandmark) => {
      setLens('experience');
      setActiveStoryId(null);
      setStoryPlaying(false);
      setArchiveCutawayRec(null);
      setSelectedHubId(lm.hubId);
      setActiveLandmarkId(lm.id);
      flyTo(lm.lon, lm.lat, 1.62);
    },
    [flyTo]
  );

  // Camera framing + kinetic counter easing on Story Scene change
  useEffect(() => {
    if (!activeStory) return;
    const sc = activeStory.scenes[sceneIdx];
    if (!sc) return;

    if (activeStory.style === 'seasonal_dual') {
      // Frame the iconic twin-wing seasonal corridor (Yemen <-> Makkah <-> Busra Al-Sham) cleanly!
      const hubSc = activeStory.scenes[0];
      if (sceneIdx === 0) {
        flyTo(hubSc.lon, hubSc.lat, 0.72);
      } else if (sceneIdx === 2 || sceneIdx === 3) {
        // Show BOTH Southern Winter wing (Yemen) & Northern Summer wing (Busra) radiating from Makkah!
        flyTo(40.2, 23.2, 0.56);
      } else {
        flyTo((hubSc.lon + sc.lon) * 0.5, (hubSc.lat + sc.lat) * 0.5, 0.74);
      }
    } else if (sceneIdx > 0) {
      const prev = activeStory.scenes[sceneIdx - 1];
      const dist = haversineKm([prev.lon, prev.lat], [sc.lon, sc.lat]);
      if (dist > 140) {
        flyTo((prev.lon + sc.lon) * 0.5, (prev.lat + sc.lat) * 0.5, dist > 550 ? 0.76 : 0.94);
      } else if (activeStory.id === 'year_of_elephant' && sceneIdx >= 3) {
        // Keep the Sarawat campaign arc visible approaching Al-Mughammas & Makkah!
        flyTo(41.4, 19.2, 0.86);
      } else {
        flyTo(sc.lon, sc.lat, sc.zoom);
      }
    } else {
      flyTo(sc.lon, sc.lat, sc.zoom);
    }

    morphRef.current.storyProgress = 0;

    const target = sc.counterValue;
    const startTs = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const u = Math.min(1, (now - startTs) / 620);
      const eased = 1 - Math.pow(1 - u, 3);
      setKineticDisplay(Math.round(target * eased));
      if (u < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [activeStory, sceneIdx, flyTo]);

  // Optional auto-play inside Story Theatre
  useEffect(() => {
    if (!activeStory || !storyPlaying) return;
    const id = window.setInterval(() => {
      setSceneIdx((prev) => (prev + 1) % activeStory.scenes.length);
    }, 4800);
    return () => window.clearInterval(id);
  }, [activeStory, storyPlaying]);

  // Compute quiet Hub Archive records ONLY for the selected hub (stays neatly folded unless opened!)
  const hubArchive = useMemo(() => {
    if (!selectedHub || baseRecords.length === 0) {
      return {total: 0, eraCounts: [0, 0, 0, 0, 0] as [number, number, number, number, number], filtered: [] as ApertureRecord[]};
    }
    const eraCounts: [number, number, number, number, number] = [0, 0, 0, 0, 0];
    const allowedMask = 31 & ~peeledEras;
    const matched: ApertureRecord[] = [];
    let total = 0;
    const q = searchQuery.trim().toLowerCase();

    for (let i = 0; i < baseRecords.length; i++) {
      const r = baseRecords[i];
      if (Math.hypot(r.lon - selectedHub.lon, r.lat - selectedHub.lat) > selectedHub.archiveRadiusDeg) continue;
      total++;
      for (let e = 0; e < 5; e++) {
        if ((r.eraMask & ERA_BITS[e]) !== 0) eraCounts[e]++;
      }
      if (allowedMask !== 0 && (r.eraMask & allowedMask) === 0) continue;
      if (q && !r.title.toLowerCase().includes(q) && !r.summary.toLowerCase().includes(q)) continue;
      matched.push(r);
    }

    matched.sort((a, b) => a.tier - b.tier || (b.flags & 6) - (a.flags & 6));
    return {total, eraCounts, filtered: matched};
  }, [selectedHub, baseRecords, peeledEras, searchQuery]);

  // Optional Archive Density Clusters — ONLY computed when Archive Lens is active!
  const archiveAgg = useMemo(() => {
    if (lens !== 'archive' || baseRecords.length === 0) {
      return {clusters: [] as ApertureCluster[], visibleCount: 0};
    }
    return aggregateApertureClusters({
      records: baseRecords,
      signalDepth: archiveDepth,
      eraMaskFilter: 0,
      domainFilter: null,
      saudiScopeOnly: true,
      balancedEraEquity: true,
      zoom: zoomTier,
      searchQuery
    });
  }, [lens, baseRecords, archiveDepth, zoomTier, searchQuery]);

  // Unified search dropdown across Curated Stories, Landmarks, and Hubs (zero database feel!)
  const quickSearchHits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || lens === 'archive') return {stories: [] as CuratedStory[], landmarks: [] as CuratedLandmark[], hubs: [] as CuratedHub[]};
    return {
      stories: CURATED_STORIES.filter((s) => s.title.toLowerCase().includes(q) || s.subtitle.toLowerCase().includes(q)),
      landmarks: CURATED_LANDMARKS.filter((l) => l.title.toLowerCase().includes(q) || l.subtitle.toLowerCase().includes(q)),
      hubs: CURATED_HUBS.filter((h) => h.name.toLowerCase().includes(q) || h.region.toLowerCase().includes(q))
    };
  }, [searchQuery, lens]);

  // Archive Cutaway related items
  const cutawayRelated = useMemo(() => {
    if (!archiveCutawayRec || archiveCutawayRec.idx >= adjacency.length) return [] as ApertureRecord[];
    const edges = adjacency[archiveCutawayRec.idx];
    const out: ApertureRecord[] = [];
    for (let i = 0; i < edges.length && out.length < 8; i++) {
      const r = baseRecords[edges[i]];
      if (r) out.push(r);
    }
    return out;
  }, [archiveCutawayRec, adjacency, baseRecords]);

  // Render state ref
  const renderStateRef = useRef({
    lens,
    selectedHubId,
    hoveredHubId,
    hoveredClusterKey,
    activeStory,
    sceneIdx,
    activeLandmark,
    archiveCutawayRec,
    archiveClusters: archiveAgg.clusters
  });
  renderStateRef.current = {
    lens,
    selectedHubId,
    hoveredHubId,
    hoveredClusterKey,
    activeStory,
    sceneIdx,
    activeLandmark,
    archiveCutawayRec,
    archiveClusters: archiveAgg.clusters
  };

  // Telemetry for Playwright automated verification (never shown to readers!)
  useEffect(() => {
    (window as unknown as {__SATAC_EXPERIENCE_METRICS__?: Record<string, unknown>}).__SATAC_EXPERIENCE_METRICS__ = {
      lens,
      corpusLoaded: baseRecords.length,
      hubCount: CURATED_HUBS.length,
      storyCount: CURATED_STORIES.length,
      landmarkCount: CURATED_LANDMARKS.length,
      selectedHubId,
      hubArchiveTotal: hubArchive.total,
      activeStoryId,
      activeStoryScenes: activeStory?.scenes.length ?? 0,
      sceneIdx,
      activeLandmarkId,
      archiveClusters: archiveAgg.clusters.length
    };
  }, [
    lens,
    baseRecords.length,
    selectedHubId,
    hubArchive.total,
    activeStoryId,
    activeStory,
    sceneIdx,
    activeLandmarkId,
    archiveAgg.clusters.length
  ]);

  // Main 60fps Illustrated usaciv + On-Map Story Theatre + Opt-In Archive Renderer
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
      const damp = 1 - Math.exp(-7.5 * dt);
      cam.x += (cam.tx - cam.x) * damp;
      cam.y += (cam.ty - cam.y) * damp;
      cam.zoom += (cam.tz - cam.zoom) * damp;
      if (Math.abs(cam.tx - cam.x) < 0.35) cam.x = cam.tx;
      if (Math.abs(cam.ty - cam.y) < 0.35) cam.y = cam.ty;
      if (Math.abs(cam.tz - cam.zoom) < 0.002) cam.zoom = cam.tz;

      const m = morphRef.current;
      m.archive += (m.targetArchive - m.archive) * Math.min(1, dt * 7.5);
      if (Math.abs(m.targetArchive - m.archive) < 0.005) m.archive = m.targetArchive;
      if (renderStateRef.current.activeStory && m.storyProgress < 1) {
        m.storyProgress = Math.min(1, m.storyProgress + dt * 1.4);
      }

      const qz = cam.zoom < 0.45 ? 0.35 : cam.zoom < 0.85 ? 0.65 : cam.zoom < 1.55 ? 1.15 : 2.0;
      if (Math.abs(qz - lastZoomQ) > 0.05) {
        lastZoomQ = qz;
        setZoomTier(qz);
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const vw = canvas.width / dpr;
      const vh = canvas.height / dpr;
      const st = renderStateRef.current;

      // Center map cleanly in open visual space depending on whether left plate or right folio is open
      let centerX = vw * 0.5;
      if (vw > 960 && !st.activeStory) {
        if (st.activeLandmark || st.archiveCutawayRec) centerX = vw * 0.64;
        else if (st.selectedHubId) centerX = vw * 0.39;
      }
      const centerY = st.activeStory ? vh * 0.44 : vh * 0.5;

      const worldToScreen = (wx: number, wy: number) => ({
        sx: centerX + (wx - cam.x) * cam.zoom,
        sy: centerY + (wy - cam.y) * cam.zoom
      });

      ctx.save();
      ctx.scale(dpr, dpr);

      // Warm ocean backdrop
      ctx.fillStyle = m.archive > 0.5 ? '#2b2a28' : '#133142';
      ctx.fillRect(0, 0, vw, vh);

      ctx.save();
      ctx.translate(centerX, centerY);
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(-cam.x, -cam.y);

      // 1. Natural Earth Physical Relief (yields gracefully to sepia monochrome in Archive Lens!)
      const ow = worldImgRef.current;
      const ar = arabiaImgRef.current;
      if (ow && ow.complete && ow.naturalWidth > 0) {
        ctx.save();
        if (m.archive > 0.02) {
          ctx.filter = `grayscale(${(m.archive * 0.88).toFixed(2)}) sepia(${(m.archive * 0.34).toFixed(2)}) brightness(${lerpNum(1, 0.86, m.archive).toFixed(2)})`;
        } else if (st.activeStory) {
          ctx.filter = 'saturate(0.86) brightness(0.92)';
        }
        ctx.drawImage(ow, globalWorldBounds.x, globalWorldBounds.y, globalWorldBounds.w, globalWorldBounds.h);
        if (ar && ar.complete && ar.naturalWidth > 0 && cam.zoom >= 0.52) {
          ctx.globalAlpha = Math.min(1, (cam.zoom - 0.52) * 1.6);
          ctx.drawImage(ar, 0, 0, WORLD_W, WORLD_H);
        }
        ctx.restore();
      }

      // 2. Warm Illustrated usaciv Hex Tiles (96x66)
      const halfW = (vw * 0.7) / cam.zoom + HEX_R * 2;
      const halfH = (vh * 0.7) / cam.zoom + HEX_R * 2;
      const minWX = cam.x - halfW;
      const maxWX = cam.x + halfW;
      const minWY = cam.y - halfH;
      const maxWY = cam.y + halfH;
      const hexAlpha = lerpNum(0.48, 0.14, m.archive) * (st.activeStory ? 0.78 : 1);

      ctx.save();
      ctx.lineWidth = Math.max(0.45, 0.7 / cam.zoom);
      for (let i = 0; i < tiles.length; i++) {
        const t = tiles[i];
        if (t.x < minWX || t.x > maxWX || t.y < minWY || t.y > maxWY) continue;
        const ux = Math.max(0, Math.min(1, Math.min(t.x, WORLD_W - t.x) / 180));
        const uy = Math.max(0, Math.min(1, Math.min(t.y, WORLD_H - t.y) / 150));
        const edgeFade = ux * ux * (3 - 2 * ux) * (uy * uy * (3 - 2 * uy));
        if (edgeFade < 0.04) continue;

        traceHex(ctx, t.x, t.y, HEX_R + 0.25);
        if (t.biome !== 'sea' && t.biome !== 'neighbor') {
          ctx.fillStyle = HEX_BIOME_STYLE[t.biome].fill;
          ctx.globalAlpha = hexAlpha * edgeFade;
          ctx.fill();
        }
        ctx.globalAlpha = 0.18 * edgeFade;
        ctx.strokeStyle = m.archive > 0.5 ? '#594f42' : '#1b2c34';
        ctx.stroke();
      }
      ctx.restore();
      ctx.restore();

      const hHits: Array<{hub: CuratedHub; sx: number; sy: number; r: number}> = [];
      const cHits: Array<{cl: ApertureCluster; sx: number; sy: number; r: number}> = [];

      // 3A. DEFAULT EXPERIENCE LAYER — Clean Illustrated Cultural Hubs (ZERO database numbers!)
      if (m.archive < 0.65) {
        const inStory = Boolean(st.activeStory);
        const labelBoxes: Array<{x1: number; y1: number; x2: number; y2: number}> = [];

        for (let i = 0; i < CURATED_HUBS.length; i++) {
          const hub = CURATED_HUBS[i];
          const wp = latLonToWorld(hub.lat, hub.lon);
          const {sx, sy} = worldToScreen(wp.x, wp.y);
          if (sx < -40 || sx > vw + 40 || sy < -40 || sy > vh + 40) continue;

          const isSel = st.selectedHubId === hub.id && !inStory;
          const isHov = st.hoveredHubId === hub.id && !inStory;
          drawHubMedallion(ctx, sx, sy, hub, isSel, isHov, inStory);
          hHits.push({hub, sx, sy, r: 26});

          // Clean Arabic name badge ONLY when not inside a Story (in Story, ONLY the story's own places speak!)
          if (!inStory) {
            ctx.save();
            ctx.font = isSel ? '700 12.5px system-ui, Tahoma, Arial, sans-serif' : '700 11.5px system-ui, Tahoma, Arial, sans-serif';
            const tw = ctx.measureText(hub.name).width + 18;
            const th = 22;
            const ly = sy - (isSel ? 42 : 36);
            const box = {x1: sx - tw / 2, y1: ly - th / 2, x2: sx + tw / 2, y2: ly + th / 2};
            if (!labelBoxes.some((b) => !(box.x2 + 4 < b.x1 || box.x1 - 4 > b.x2 || box.y2 + 3 < b.y1 || box.y1 - 3 > b.y2))) {
              labelBoxes.push(box);
              ctx.fillStyle = isSel ? 'rgba(248, 239, 218, 0.96)' : 'rgba(24, 20, 15, 0.86)';
              ctx.strokeStyle = isSel ? '#b85d3b' : 'rgba(235, 198, 128, 0.62)';
              ctx.lineWidth = isSel ? 1.8 : 1.1;
              ctx.beginPath();
              ctx.roundRect(box.x1, box.y1, tw, th, 10);
              ctx.fill();
              ctx.stroke();
              ctx.fillStyle = isSel ? '#241b12' : '#fdf4df';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(hub.name, sx, ly + 0.5);
            }
            ctx.restore();
          }
        }
      }

      // 3B. OPT-IN ARCHIVE & DENSITY LENS — Full 24,408 Corpus 2.5D Sepia Cartography
      if (m.archive > 0.35) {
        const sorted = [...st.archiveClusters].sort((a, b) => b.lat - a.lat);
        ctx.save();
        ctx.globalAlpha = Math.min(1, (m.archive - 0.35) / 0.65);
        for (let i = 0; i < sorted.length; i++) {
          const cl = sorted[i];
          const wp = latLonToWorld(cl.lat, cl.lon);
          const {sx, sy} = worldToScreen(wp.x, wp.y);
          if (sx < -40 || sx > vw + 40 || sy < -40 || sy > vh + 40) continue;
          const r = 10 + Math.log2(cl.total + 1) * 1.6;
          drawArchiveDensityStack(ctx, sx, sy, r, cl.total, st.hoveredClusterKey === cl.key);
          cHits.push({cl, sx, sy, r: Math.max(14, r + 4)});
        }
        ctx.restore();
      }

      // 4. ON-MAP SELF-CONTAINED STORY THEATRE (ONLY THIS STORY'S REAL SCENES & TRAJECTORY!)
      if (st.activeStory && st.activeStory.scenes.length > 0) {
        const story = st.activeStory;
        const scenes = story.scenes;
        ctx.save();

        // Warm cinematic edge vignette centering attention on the story's world
        const vig = ctx.createRadialGradient(centerX, centerY, Math.min(vw, vh) * 0.25, centerX, centerY, Math.max(vw, vh) * 0.72);
        vig.addColorStop(0, 'rgba(0,0,0,0)');
        vig.addColorStop(1, 'rgba(11, 20, 28, 0.5)');
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, vw, vh);

        const pts = scenes.map((sc) => {
          const w = latLonToWorld(sc.lat, sc.lon);
          return worldToScreen(w.x, w.y);
        });

        // Draw ONLY the real arcs belonging to THIS story (sequential OR dual-seasonal branches!)
        for (let i = 1; i < pts.length; i++) {
          const sc = scenes[i];
          const fromIdx = sc.branchFromIdx !== undefined ? sc.branchFromIdx : i - 1;
          const p1 = pts[fromIdx];
          const p2 = pts[i];
          const dist = Math.hypot(p2.sx - p1.sx, p2.sy - p1.sy);
          const lift = Math.min(90, Math.max(24, dist * 0.24));
          // Curve gently perpendicular/upward for graceful hand-drawn cartographic arc
          const mx = (p1.sx + p2.sx) * 0.5 + (p2.sy > p1.sy ? -26 : 26);
          const my = (p1.sy + p2.sy) * 0.5 - lift * 0.45;

          const activeLeg = i <= st.sceneIdx;
          const isCurrentLeg = i === st.sceneIdx;
          const strokeCol = sc.arcColor ?? story.accentColor;

          // Dark ink drop shadow underneath active arcs
          if (activeLeg) {
            ctx.beginPath();
            ctx.moveTo(p1.sx, p1.sy);
            ctx.quadraticCurveTo(mx, my, p2.sx, p2.sy);
            ctx.strokeStyle = 'rgba(22, 16, 10, 0.58)';
            ctx.lineWidth = isCurrentLeg ? 7.5 : 5.5;
            ctx.lineCap = 'round';
            ctx.stroke();
          }

          ctx.beginPath();
          ctx.moveTo(p1.sx, p1.sy);
          ctx.quadraticCurveTo(mx, my, p2.sx, p2.sy);
          ctx.strokeStyle = activeLeg ? strokeCol : 'rgba(244, 214, 152, 0.36)';
          ctx.lineWidth = isCurrentLeg ? 4 : activeLeg ? 3 : 2;
          ctx.setLineDash(activeLeg ? [] : [7, 5]);
          ctx.stroke();
          ctx.setLineDash([]);

          // Animated luminous travelling bead along the active leg!
          if (isCurrentLeg && dist > 18) {
            const u = m.storyProgress;
            const bx = (1 - u) * (1 - u) * p1.sx + 2 * (1 - u) * u * mx + u * u * p2.sx;
            const by = (1 - u) * (1 - u) * p1.sy + 2 * (1 - u) * u * my + u * u * p2.sy;
            ctx.beginPath();
            ctx.arc(bx, by, 7, 0, Math.PI * 2);
            ctx.fillStyle = '#fff5d8';
            ctx.strokeStyle = strokeCol;
            ctx.lineWidth = 2.5;
            ctx.fill();
            ctx.stroke();
          }
        }

        // Draw numbered wax-seal medallions for each scene
        const badgeBoxes: Array<{x1: number; y1: number; x2: number; y2: number}> = pts.map((p) => ({
          x1: p.sx - 15,
          y1: p.sy - 15,
          x2: p.sx + 15,
          y2: p.sy + 15
        }));

        for (let i = 0; i < pts.length; i++) {
          const p = pts[i];
          const sc = scenes[i];
          const isCur = i === st.sceneIdx;
          const reached = i <= st.sceneIdx;
          const col = sc.arcColor ?? story.accentColor;

          if (isCur) {
            ctx.beginPath();
            ctx.arc(p.sx, p.sy, 29, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(245, 204, 110, 0.28)';
            ctx.fill();
            ctx.strokeStyle = col;
            ctx.lineWidth = 1.6;
            ctx.stroke();
          }

          ctx.beginPath();
          ctx.arc(p.sx, p.sy, isCur ? 15 : 11, 0, Math.PI * 2);
          ctx.fillStyle = isCur ? col : reached ? '#f7ead0' : 'rgba(247, 234, 208, 0.72)';
          ctx.strokeStyle = isCur ? '#fff7e0' : '#6e4e20';
          ctx.lineWidth = isCur ? 2.6 : 1.6;
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = isCur ? '#fff9ec' : '#2a2016';
          ctx.font = '700 11px system-ui, Tahoma, Arial, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(i + 1), p.sx, p.sy + 0.5);
        }

        // Draw crisp place labels ONLY for scenes of THIS story (active scene first!)
        const order = [st.sceneIdx, ...scenes.map((_, i) => i).filter((i) => i !== st.sceneIdx)];
        for (const i of order) {
          const p = pts[i];
          const sc = scenes[i];
          const isCur = i === st.sceneIdx;
          ctx.font = isCur ? '700 12px system-ui, Tahoma, Arial, sans-serif' : '700 10.5px system-ui, Tahoma, Arial, sans-serif';
          const text = sc.placeLabel;
          const bw = ctx.measureText(text).width + 18;
          const bh = isCur ? 24 : 20;
          // Try above first, then below if blocked
          const candidatesY = [p.sy - (isCur ? 33 : 26), p.sy + (isCur ? 34 : 27)];
          for (const by of candidatesY) {
            const box = {x1: p.sx - bw / 2, y1: by - bh / 2, x2: p.sx + bw / 2, y2: by + bh / 2};
            if (badgeBoxes.some((b) => !(box.x2 + 4 < b.x1 || box.x1 - 4 > b.x2 || box.y2 + 3 < b.y1 || box.y1 - 3 > b.y2))) {
              continue;
            }
            badgeBoxes.push(box);
            ctx.fillStyle = isCur ? 'rgba(249, 241, 222, 0.97)' : 'rgba(25, 20, 15, 0.88)';
            ctx.strokeStyle = isCur ? (sc.arcColor ?? story.accentColor) : 'rgba(235, 198, 128, 0.58)';
            ctx.lineWidth = isCur ? 2 : 1.1;
            ctx.beginPath();
            ctx.roundRect(box.x1, box.y1, bw, bh, 10);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = isCur ? '#221910' : '#fdf4df';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(text, p.sx, by + 0.5);
            break;
          }
        }
        ctx.restore();
      }

      ctx.restore();
      hubHitsRef.current = hHits;
      clusterHitsRef.current = cHits;

      const animating =
        Math.abs(cam.tx - cam.x) > 0.35 ||
        Math.abs(cam.ty - cam.y) > 0.35 ||
        Math.abs(cam.tz - cam.zoom) > 0.002 ||
        Math.abs(m.targetArchive - m.archive) > 0.005 ||
        (Boolean(st.activeStory) && m.storyProgress < 1);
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
  }, [lens, selectedHubId, hoveredHubId, hoveredClusterKey, activeStoryId, sceneIdx, activeLandmarkId, archiveCutawayRec, archiveAgg]);

  // Pointer hit-testing
  const hitTestHub = (clientX: number, clientY: number): CuratedHub | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    for (let i = hubHitsRef.current.length - 1; i >= 0; i--) {
      const h = hubHitsRef.current[i];
      if (Math.hypot(x - h.sx, y - h.sy) <= h.r) return h.hub;
    }
    return null;
  };

  const hitTestCluster = (clientX: number, clientY: number): ApertureCluster | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    for (let i = clusterHitsRef.current.length - 1; i >= 0; i--) {
      const h = clusterHitsRef.current[i];
      if (Math.hypot(x - h.sx, y - h.sy) <= h.r) return h.cl;
    }
    return null;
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
    if (lens === 'archive') {
      const cl = hitTestCluster(e.clientX, e.clientY);
      if ((cl?.key ?? null) !== hoveredClusterKey) setHoveredClusterKey(cl?.key ?? null);
      return;
    }
    if (!activeStory) {
      const hub = hitTestHub(e.clientX, e.clientY);
      if ((hub?.id ?? null) !== hoveredHubId) setHoveredHubId(hub?.id ?? null);
    }
  };

  const onPointerUp = (e: PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    const isClick = d.moved < 6;
    d.active = false;
    if (!isClick) return;

    if (lens === 'archive') {
      const cl = hitTestCluster(e.clientX, e.clientY);
      if (cl && cl.recordIndices.length > 0) {
        const rec = baseRecords[cl.recordIndices[0]];
        if (rec) setArchiveCutawayRec(rec);
      }
      return;
    }
    if (!activeStory) {
      const hub = hitTestHub(e.clientX, e.clientY);
      if (hub) openHub(hub);
    }
  };

  const onWheel = (e: WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    camRef.current.tz = Math.max(0.32, Math.min(3.5, camRef.current.tz * factor));
    scheduleRenderRef.current();
  };

  const curScene = activeStory?.scenes[sceneIdx] ?? null;
  const hubStories = selectedHub ? selectedHub.storyIds.map((id) => STORIES_BY_ID[id]).filter(Boolean) : [];
  const hubLandmarks = selectedHub ? selectedHub.landmarkIds.map((id) => LANDMARKS_BY_ID[id]).filter(Boolean) : [];

  return (
    <div className="hm-root" dir="rtl" data-testid="hex-morph-atlas">
      <canvas
        ref={canvasRef}
        className="hm-canvas"
        style={{cursor: hoveredHubId || hoveredClusterKey ? 'pointer' : 'grab'}}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onWheel={onWheel}
      />

      {/* Calm Museum Crest (Top-Right — ZERO database metrics or frame counters!) */}
      <header className="hm-top-right">
        <div className="hm-brand hm-brand-calm">
          <div className="hm-brand-title">
            <span className="hm-hex-mark" aria-hidden="true">⬡</span>
            <div>
              <h1>الجزيرة العربية · أطلس القصص والمعالم</h1>
              <p>
                {activeStory
                  ? `قصة مستقلة: ${activeStory.title}`
                  : lens === 'archive'
                    ? 'عدسة الكثافة والأرشيف الكامل (عرض اختياري)'
                    : 'اختر موضعًا أو قصة لتتحوّل الخريطة إلى عالمها وحده'}
              </p>
            </div>
          </div>
        </div>
      </header>

      {/* Calm Minimal Top-Left Toolbar (3 quiet tools only!) */}
      <div className="hm-top-left">
        <div className="hm-ctrl-row">
          <input
            type="search"
            className="hm-search"
            aria-label="ابحث عن قصة أو معلم أو موضع"
            placeholder="ابحث عن قصة أو معلم أو موضع..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <button
            type="button"
            className={'hm-mode-btn' + (lens === 'archive' ? ' active' : '')}
            onClick={() => {
              const next = lens === 'archive' ? 'experience' : 'archive';
              setLens(next);
              if (next === 'archive') {
                setActiveStoryId(null);
                setActiveLandmarkId(null);
                setSelectedHubId(null);
                flyTo(45.0, 23.5, 0.68);
              }
            }}
          >
            {lens === 'archive' ? '← العودة للأطلس المصوّر' : 'عدسة الكثافة والأرشيف'}
          </button>
          <a className="hm-link-pill" href="/?view=gis">
            وضع الباحث
          </a>
        </div>

        {/* Optional Archive Depth Bar ONLY visible when user explicitly turned on Archive Lens */}
        {lens === 'archive' && (
          <div className="hm-signal-row" role="group" aria-label="عمق الأرشيف">
            {(
              [
                {id: 'core', label: 'النواة المحرّرة'},
                {id: 'durable', label: 'المواد الراسخة'},
                {id: 'all', label: 'كامل الأرشيف (24,408)'}
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={'hm-sig-btn' + (archiveDepth === opt.id ? ' active' : '')}
                onClick={() => setArchiveDepth(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}

        {/* Instant Search Results Popover */}
        {(quickSearchHits.stories.length > 0 || quickSearchHits.landmarks.length > 0 || quickSearchHits.hubs.length > 0) && (
          <div className="hm-search-drop">
            {quickSearchHits.stories.map((s) => (
              <button key={s.id} type="button" onClick={() => { setSearchQuery(''); enterStory(s); }}>
                <span>▶ {s.title}</span>
                <small>قصة مرويّة</small>
              </button>
            ))}
            {quickSearchHits.landmarks.map((l) => (
              <button key={l.id} type="button" onClick={() => { setSearchQuery(''); openLandmark(l); }}>
                <span>◈ {l.title}</span>
                <small>{l.kindLabel}</small>
              </button>
            ))}
            {quickSearchHits.hubs.map((h) => (
              <button key={h.id} type="button" onClick={() => { setSearchQuery(''); openHub(h); }}>
                <span>⬡ {h.name}</span>
                <small>بلاطة</small>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* EXPERIENCE FOLIO: Opens on Right when a Hub (e.g. Makkah) is selected — strictly separating Stories, Landmarks & quiet Archive! */}
      {selectedHub && !activeStory && lens === 'experience' && (
        <aside className="hm-folio" aria-label={`بلاطة ${selectedHub.name}`} data-testid="hub-experience-folio">
          <div className="hm-folio-head">
            <div>
              <span className="hm-sd-eyebrow">{selectedHub.region}</span>
              <h2>{selectedHub.name}</h2>
              <p className="hm-folio-tag">{selectedHub.tagline}</p>
            </div>
            <button
              type="button"
              className="hm-sd-close"
              aria-label="إغلاق بطاقة البلاطة"
              onClick={() => {
                setSelectedHubId(null);
                setActiveLandmarkId(null);
                setArchiveCutawayRec(null);
                flyTo(45.0, 23.5, 0.72);
              }}
            >
              ✕
            </button>
          </div>

          <p className="hm-editorial-rule">
            كل قصة أو معلم هنا تجربة مستقلة بذاتها — لا تُربَط قسرًا بغيرها لمجرّد اشتراك البلاطة.
          </p>

          {/* 1. Independent Narrative Stories */}
          {hubStories.length > 0 && (
            <section className="hm-folio-sec">
              <h3>قصص وأحداث مرويّة هنا (انقر لتتحوّل الخريطة إلى عالمها)</h3>
              <div className="hm-story-cards">
                {hubStories.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    className="hm-story-card"
                    style={{'--st-accent': st.accentColor} as CSSProperties}
                    onClick={() => enterStory(st)}
                  >
                    <div className="hm-sc-top">
                      <span className="hm-sc-era" style={{background: st.eraColor}}>{st.eraLabel}</span>
                      <span className="hm-sc-count">{st.scenes.length} مشاهد</span>
                    </div>
                    <strong>▶ {st.title}</strong>
                    <p>{st.subtitle}</p>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* 2. Standalone Landmarks & Visual Cutaways (NO forced journey!) */}
          {hubLandmarks.length > 0 && (
            <section className="hm-folio-sec">
              <h3>معالم وحِرَف بصرية مستقلة (مقطع في مكانه)</h3>
              <div className="hm-landmark-cards">
                {hubLandmarks.map((lm) => (
                  <button
                    key={lm.id}
                    type="button"
                    className={'hm-lm-card' + (activeLandmarkId === lm.id ? ' active' : '')}
                    onClick={() => openLandmark(lm)}
                  >
                    <div className="hm-lm-head">
                      <strong>◈ {lm.title}</strong>
                      <span>{lm.kindLabel}</span>
                    </div>
                    <p>{lm.subtitle}</p>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* 3. Quiet Collapsible Full-Corpus Archive Drawer (keeps 24,408 depth accessible without polluting the front!) */}
          {hubArchive.total > 0 && (
            <section className="hm-folio-archive">
              <button
                type="button"
                className="hm-archive-toggle"
                onClick={() => setArchiveExpanded((v) => !v)}
              >
                <span>
                  {archiveExpanded ? '▲ إخفاء' : '⌄ استكشف'} أرشيف هذه البلاطة الكامل
                </span>
                <em dir="ltr">{hubArchive.total.toLocaleString('en-US')} مادة</em>
              </button>

              {archiveExpanded && (
                <div className="hm-archive-body">
                  <div className="hm-peel-mini">
                    <span>قشّر الطبقات الزمنية للأرشيف:</span>
                    <div className="hm-peel-pills">
                      {(corpus?.eras ?? []).map((er, idx) => {
                        const peeled = (peeledEras & ERA_BITS[idx]) !== 0;
                        return (
                          <button
                            key={er.id}
                            type="button"
                            className={'hm-peel-chip' + (peeled ? ' peeled' : '')}
                            style={{'--slab-color': ERA_STRATA_COLORS[idx]} as CSSProperties}
                            onClick={() => setPeeledEras((p) => p ^ ERA_BITS[idx])}
                          >
                            {er.label} ({hubArchive.eraCounts[idx]})
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="hm-archive-list">
                    {hubArchive.filtered.slice(0, 14).map((rec) => (
                      <button
                        key={rec.id}
                        type="button"
                        className="hm-arch-item"
                        onClick={() => {
                          setActiveLandmarkId(null);
                          setArchiveCutawayRec(rec);
                        }}
                      >
                        {rec.title}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}
        </aside>
      )}

      {/* STANDALONE LANDMARK MUSEUM PLATE (Left 38% — stays anchored to tile, ZERO fake journey!) */}
      {activeLandmark && !activeStory && (
        <LandmarkMuseumPlate
          landmark={activeLandmark}
          onClose={() => setActiveLandmarkId(null)}
        />
      )}

      {/* OPTIONAL ARCHIVE RECORD CUTAWAY (only when user opens a record from the quiet Archive!) */}
      {archiveCutawayRec && !activeLandmark && !activeStory && corpus && (
        <HexMorphCutaway
          record={archiveCutawayRec}
          detail={corpus.details[archiveCutawayRec.id]}
          clusterLabel={selectedHub?.name ?? 'الأرشيف'}
          clusterTotal={hubArchive.total || baseRecords.length}
          domains={corpus.domains}
          eras={corpus.eras}
          spotNeighbors={hubArchive.filtered.slice(0, 60)}
          relatedRecords={cutawayRelated}
          peerList={hubArchive.filtered.slice(0, 12)}
          onSelectRecord={(next) => {
            setArchiveCutawayRec(next);
            flyTo(next.lon, next.lat, Math.max(camRef.current.tz, 1.4));
          }}
          onClose={() => setArchiveCutawayRec(null)}
        />
      )}

      {/* STORY THEATRE BAR (Morphs to 100% Open Map + Bespoke Scene Vignette + Uncertainty + Kinetic Counter!) */}
      {activeStory && curScene ? (
        <section className="hm-story-theatre" aria-label={`قصة مرويّة: ${activeStory.title}`} data-testid="story-theatre-bar">
          <div className="hm-st-vignette">
            <StorySceneVignette vignette={curScene.vignette} />
          </div>

          <div className="hm-st-body">
            <div className="hm-sb-kicker">
              <span className="hm-sb-era" style={{background: curScene.arcColor ?? activeStory.eraColor}}>
                {activeStory.title}
              </span>
              <span className="hm-sb-domain">{curScene.dateLabel}</span>
              <span className="hm-sb-step" dir="ltr">
                مشهد {sceneIdx + 1} / {activeStory.scenes.length}
              </span>
            </div>
            <h2>{curScene.title}</h2>
            <p>{curScene.narration}</p>
            <div className="hm-st-note">{activeStory.uncertaintyNote}</div>
          </div>

          <div className="hm-sb-kinetic">
            <strong dir="ltr">{kineticDisplay.toLocaleString('en-US')}</strong>
            <span>{curScene.counterUnit}</span>
          </div>

          <div className="hm-sb-controls">
            <div className="hm-sb-dots">
              {activeStory.scenes.map((sc, i) => (
                <button
                  key={sc.id}
                  type="button"
                  aria-label={`المشهد ${i + 1}: ${sc.title}`}
                  className={'hm-dot' + (i === sceneIdx ? ' active' : '')}
                  onClick={() => setSceneIdx(i)}
                />
              ))}
            </div>
            <div className="hm-sb-btns">
              <button type="button" onClick={() => setSceneIdx((i) => (i - 1 + activeStory.scenes.length) % activeStory.scenes.length)}>
                السابق
              </button>
              <button type="button" className="primary" onClick={() => setStoryPlaying((p) => !p)}>
                {storyPlaying ? '❚❚ إيقاف' : '▶ متابعة'}
              </button>
              <button type="button" onClick={() => setSceneIdx((i) => (i + 1) % activeStory.scenes.length)}>
                التالي
              </button>
              <button
                type="button"
                className="accent"
                onClick={() => {
                  const hub = HUBS_BY_ID[activeStory.hubId];
                  setActiveStoryId(null);
                  setStoryPlaying(false);
                  if (hub) openHub(hub);
                }}
              >
                بلاطة {HUBS_BY_ID[activeStory.hubId]?.name ?? 'الموضع'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveStoryId(null);
                  setStoryPlaying(false);
                  setSelectedHubId(null);
                  flyTo(45.0, 23.5, 0.72);
                }}
              >
                ✕ إنهاء
              </button>
            </div>
          </div>
        </section>
      ) : (
        /* Bottom Curated Stories Ribbon — Clean Invitation into Stories Worth Watching! */
        lens === 'experience' && (
          <footer className="hm-stories-ribbon" aria-label="قصص مرويّة مختارة">
            <span className="hm-ribbon-label">✦ قصص مرويّة:</span>
            {CURATED_STORIES.slice(0, 6).map((st) => (
              <button
                key={st.id}
                type="button"
                className="hm-ribbon-pill"
                onClick={() => enterStory(st)}
              >
                <i style={{background: st.accentColor}} />
                <span>{st.title.split('(')[0].trim()}</span>
              </button>
            ))}
          </footer>
        )
      )}
    </div>
  );
}
