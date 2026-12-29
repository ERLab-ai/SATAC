import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  get,
  type ArticleDetail,
  type ArticleSummary,
  type DirectoryEntry,
  type GeologyData,
  type RouteNetwork
} from './api';
import {
  KNOWLEDGE_KIND_STYLE,
  aggregateHexKnowledge,
  buildLocalFallbackData,
  buildTileLookup,
  normalizeKnowledgeRecords,
  placeNonOverlappingLabels,
  type HexCluster,
  type HexDensityMetrics,
  type KnowledgeKind,
  type KnowledgeSourceMode,
  type LabelCandidate,
  type ScreenBox
} from './hexKnowledgeEngine';
import {
  ERA_FEATURED_STOPS,
  HEX_BIOME_STYLE,
  HEX_CORRIDOR_DISTANCES,
  HEX_ERAS,
  HEX_OVERVIEW_STORY,
  HEX_R,
  HEX_CONTINENTAL_LABELS,
  HEX_HERO_SITE_LIST,
  HEX_REGION_LABELS,
  HEX_SEMANTIC_WAYPOINTS,
  HEX_SITES,
  HEX_SITE_LIST,
  HEX_ZOOM_TIERS,
  OLD_WORLD_LAT_MAX,
  OLD_WORLD_LAT_MIN,
  OLD_WORLD_LON_MAX,
  OLD_WORLD_LON_MIN,
  WORLD_LAT_MAX,
  WORLD_LAT_MIN,
  WORLD_LON_MAX,
  WORLD_LON_MIN,
  WORLD_H,
  WORLD_W,
  buildHexTiles,
  getBestStratumIdxForEra,
  getEraLayerOptions,
  getSemanticZoomTier,
  getSiteTemporalLabel,
  getSiteTemporalState,
  latLonToWorld,
  smoothAlpha,
  type EraFeaturedStop,
  type HexArtKey,
  type HexEraId,
  type HexLayerId,
  type HexSiteId,
  type HexStopId,
  type HexTile,
  type HexZoomTierId,
  type MacroEraId
} from './hexAtlasData';
import {HEX_STORIES, type StoryBeat, type StoryScript} from './hexStoryScripts';
import {
  HEX_WORLDLINES,
  getWorldlineDistanceKm,
  getWorldlineEraIds,
  type WorldlineRecord
} from './hexWorldlines';
import {SAUDI_ANCHOR_SITES, eraDimAlpha, roundRectPath, traceHex} from './hexCanvasHelpers';
import HexStoryBanner from './HexStoryBanner';
import HexExplorerDrawer, {type ExplorerEntry} from './HexExplorerDrawer';
import HexSourcesModal from './HexSourcesModal';
import './hexAtlas.css';

interface ArticleResponse {
  release_id: string;
  article: ArticleDetail;
}

export interface IllustratedHexAtlasProps {
  release: string;
  routes: RouteNetwork | null;
  geology: GeologyData | null;
  articles: ArticleSummary[];
  directory?: DirectoryEntry[];
  onOpenArticle?: (id: string) => void;
  onClose: () => void;
}

export default function IllustratedHexAtlas({
  release,
  routes,
  geology,
  articles,
  directory = [],
  onOpenArticle,
  onClose
}: IllustratedHexAtlasProps) {
  const tiles = useMemo(() => buildHexTiles(), []);
  const tileMap = useMemo(() => buildTileLookup(tiles), [tiles]);
  const localFallback = useMemo(() => buildLocalFallbackData(), []);

  const [activeLayer, setActiveLayer] = useState<HexLayerId>('terrain');
  const [activeEra, setActiveEra] = useState<HexEraId>('all');
  const [activeStop, setActiveStop] = useState<HexStopId>('overview');
  const [activeFeaturedId, setActiveFeaturedId] = useState<string>('overview');
  const [activeStratumIdx, setActiveStratumIdx] = useState(0);
  const [activeEchoIdx, setActiveEchoIdx] = useState<number | null>(null);
  const [cardCollapsed, setCardCollapsed] = useState(true);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [hoveredTile, setHoveredTile] = useState<HexTile | null>(null);
  const [hoverPos, setHoverPos] = useState<{x: number; y: number} | null>(null);
  const [hoverCursor, setHoverCursor] = useState<'grab' | 'pointer'>('grab');
  const hoveredInteractiveRef = useRef<{type: 'site' | 'regional' | 'cluster' | 'worldline'; id: string} | null>(null);
  const [zoomUi, setZoomUi] = useState<{ratio: number; tierId: HexZoomTierId}>({
    ratio: 1.0,
    tierId: 'macro'
  });
  // ADR-016 §2.8: Full World Canvas + Two-Tier LOD Real Basemap + Offscreen Color Sampler
  const [showRealBasemap, setShowRealBasemap] = useState(true);
  const showRealBasemapRef = useRef(true);
  showRealBasemapRef.current = showRealBasemap;
  const oldWorldImgRef = useRef<HTMLImageElement | null>(null);
  const arabiaImgRef = useRef<HTMLImageElement | null>(null);
  const worldSamplerRef = useRef<{data: Uint8ClampedArray; w: number; h: number} | null>(null);
  useEffect(() => {
    let cancelled = false;
    const ow = new Image();
    ow.decoding = 'async';
    ow.onload = () => {
      if (cancelled) return;
      oldWorldImgRef.current = ow;
      try {
        const sw = 512;
        const sh = 200;
        const off = document.createElement('canvas');
        off.width = sw;
        off.height = sh;
        const octx = off.getContext('2d');
        if (octx) {
          octx.drawImage(ow, 0, 0, sw, sh);
          worldSamplerRef.current = {data: octx.getImageData(0, 0, sw, sh).data, w: sw, h: sh};
        }
      } catch {
        // Ignore sampler errors if canvas taint ever occurs
      }
      scheduleRenderRef.current();
    };
    ow.src = '/maps/world-relief.webp';
    const ar = new Image();
    ar.decoding = 'async';
    ar.onload = () => {
      if (!cancelled) {
        arabiaImgRef.current = ar;
        scheduleRenderRef.current();
      }
    };
    ar.src = '/maps/arabia-detail.webp';
    return () => {
      cancelled = true;
    };
  }, []);

  // Immersive Story Director State (GeoGlobeTales-inspired composable primitives)
  const [activeStoryId, setActiveStoryId] = useState<StoryScript['id'] | null>(null);
  const [activeBeatIdx, setActiveBeatIdx] = useState(0);
  const [storyNoteOpen, setStoryNoteOpen] = useState(false);
  const [counterDisplay, setCounterDisplay] = useState(0);
  const studioVertical = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('studio') === '9x16';
  }, []);

  // ADR-016 §2.7: O(1) Unified Atlas Explorer (Command Drawer) & Viewport-Bound Context Dock
  const [explorerOpen, setExplorerOpen] = useState(false);
  const [explorerQuery, setExplorerQuery] = useState('');
  const [explorerKind, setExplorerKind] = useState<'all' | 'worldline' | 'story' | 'site' | 'knowledge'>('all');
  const [explorerInViewport, setExplorerInViewport] = useState(false);
  const [explorerEraOnly, setExplorerEraOnly] = useState(false);
  const [explorerLimit, setExplorerLimit] = useState(24);
  const explorerInputRef = useRef<HTMLInputElement | null>(null);
  const [wlNodesOpen, setWlNodesOpen] = useState(false);
  const [viewportWorld, setViewportWorld] = useState<{minX: number; maxX: number; minY: number; maxY: number} | null>(null);
  const lastViewportSyncRef = useRef<{minX: number; maxX: number; minY: number; maxY: number; ts: number}>({
    minX: 0,
    maxX: 0,
    minY: 0,
    maxY: 0,
    ts: 0
  });

  // ADR-016 Phase 1: Worldlines, Temporal Zoom & Adaptive Subdivision State
  const [activeWorldlineId, setActiveWorldlineId] = useState<WorldlineRecord['id'] | null>(null);
  const [activeWorldlineNodeIdx, setActiveWorldlineNodeIdx] = useState(0);
  const [temporalZoomOpen, setTemporalZoomOpen] = useState(false);
  const [activeSubPeriodId, setActiveSubPeriodId] = useState<string | null>(null);
  const returnWorldlineRef = useRef<{id: WorldlineRecord['id']; nodeIdx: number} | null>(null);
  const activeWorldlineRef = useRef<WorldlineRecord | null>(null);
  const activeWorldlineNodeIdxRef = useRef<number>(0);
  const crackedClusterKeyRef = useRef<string | null>(null);

  // Unified Knowledge Binding (Live SATAC API + Local Fallback)
  const [fetchedArticles, setFetchedArticles] = useState<ArticleSummary[] | null>(null);
  const [fetchedDirectory, setFetchedDirectory] = useState<DirectoryEntry[] | null>(null);
  const [fetchedGeology, setFetchedGeology] = useState<GeologyData | null>(null);
  const [sourceFlags, setSourceFlags] = useState<Record<KnowledgeKind, 'live' | 'local'>>({
    article: articles.length > 0 ? 'live' : 'local',
    historical: directory.length > 0 ? 'live' : 'local',
    geology: geology?.records?.length ? 'live' : 'local'
  });
  const [enabledKinds, setEnabledKinds] = useState<Record<KnowledgeKind, boolean>>({
    article: true,
    historical: true,
    geology: true
  });
  const [selectedCluster, setSelectedCluster] = useState<HexCluster | null>(null);
  const [densityUi, setDensityUi] = useState<HexDensityMetrics>({
    totalRecords: 0,
    filteredRecords: 0,
    clusterCount: 0,
    placedLabels: 0,
    suppressedLabels: 0,
    labelOverlaps: 0,
    sourceMode: 'local',
    breakdown: {article: 0, historical: 0, geology: 0},
    avgFrameMs: 0,
    p95FrameMs: 0
  });

  const articleCacheRef = useRef<Map<string, ArticleDetail>>(new Map());
  const [liveArticle, setLiveArticle] = useState<ArticleDetail | null>(null);
  const [liveLoading, setLiveLoading] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const miniCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const miniBaseRef = useRef<HTMLCanvasElement | null>(null);
  const sourcesBtnRef = useRef<HTMLButtonElement | null>(null);
  const hasInitializedCamRef = useRef(false);

  const activeLayerRef = useRef<HexLayerId>(activeLayer);
  const activeEraRef = useRef<HexEraId>(activeEra);
  const activeStopRef = useRef<HexStopId>(activeStop);
  const hoveredTileRef = useRef<HexTile | null>(null);
  const routesRef = useRef<RouteNetwork | null>(routes);
  const fitZoomRef = useRef<number>(1.0);
  const lastZoomUiRef = useRef<{ratio: number; tierId: HexZoomTierId}>({ratio: 1.0, tierId: 'macro'});
  const clustersRef = useRef<HexCluster[]>([]);
  const selectedClusterRef = useRef<HexCluster | null>(null);
  const cardCollapsedRef = useRef<boolean>(true);
  const frameTimesRef = useRef<number[]>([]);
  const lastMetricsPushRef = useRef<number>(0);
  const totalRecordsRef = useRef<number>(0);
  const filteredRecordsRef = useRef<number>(0);
  const breakdownRef = useRef<{article: number; historical: number; geology: number}>({
    article: 0,
    historical: 0,
    geology: 0
  });
  const sourceModeRef = useRef<KnowledgeSourceMode>('local');
  const activeBeatRef = useRef<StoryBeat | null>(null);
  const beatEnteredAtRef = useRef<number>(0);
  const scheduleRenderRef = useRef<() => void>(() => {});
  activeLayerRef.current = activeLayer;
  activeEraRef.current = activeEra;
  activeStopRef.current = activeStop;
  routesRef.current = routes;
  selectedClusterRef.current = selectedCluster;
  cardCollapsedRef.current = cardCollapsed;

  const camRef = useRef({
    x: WORLD_W * 0.5,
    y: WORLD_H * 0.5,
    zoom: 1.0,
    tx: WORLD_W * 0.5,
    ty: WORLD_H * 0.5,
    tz: 1.0
  });
  const viewportRef = useRef({
    vw: window.innerWidth,
    vh: window.innerHeight,
    dpr: Math.min(window.devicePixelRatio || 1, 2)
  });
  const dragRef = useRef({dragging: false, moved: 0, startX: 0, startY: 0, cx: 0, cy: 0});
  const [isDragging, setIsDragging] = useState(false);

  const globalWorldBounds = useMemo(() => {
    const tl = latLonToWorld(WORLD_LAT_MAX, WORLD_LON_MIN);
    const br = latLonToWorld(WORLD_LAT_MIN, WORLD_LON_MAX);
    return {x: tl.x, y: tl.y, w: br.x - tl.x, h: br.y - tl.y, maxX: br.x, maxY: br.y};
  }, []);

  const oldWorldBounds = useMemo(() => {
    const tl = latLonToWorld(OLD_WORLD_LAT_MAX, OLD_WORLD_LON_MIN);
    const br = latLonToWorld(OLD_WORLD_LAT_MIN, OLD_WORLD_LON_MAX);
    return {x: tl.x, y: tl.y, w: br.x - tl.x, h: br.y - tl.y, maxX: br.x, maxY: br.y};
  }, []);

  const clampCameraTargets = useCallback(() => {
    const cam = camRef.current;
    const minX = globalWorldBounds.x + globalWorldBounds.w * 0.04;
    const maxX = globalWorldBounds.maxX - globalWorldBounds.w * 0.04;
    const minY = globalWorldBounds.y + globalWorldBounds.h * 0.04;
    const maxY = globalWorldBounds.maxY - globalWorldBounds.h * 0.04;
    cam.tx = Math.max(minX, Math.min(maxX, cam.tx));
    cam.ty = Math.max(minY, Math.min(maxY, cam.ty));
    scheduleRenderRef.current();
  }, [globalWorldBounds]);

  const computeFitZoom = useCallback(() => {
    const {vw, vh} = viewportRef.current;
    const padX = vw > 900 ? 48 : 24;
    const padY = 108;
    return Math.max(0.55, Math.min((vw - padX) / WORLD_W, (vh - padY) / WORLD_H));
  }, []);

  const computeContinentalFitZoom = useCallback(() => {
    const {vw, vh} = viewportRef.current;
    const padX = vw > 900 ? 48 : 24;
    const padY = 120;
    return Math.max(0.18, Math.min((vw - padX) / oldWorldBounds.w, (vh - padY) / oldWorldBounds.h));
  }, [oldWorldBounds]);

  const computeGlobalFitZoom = useCallback(() => {
    const {vw, vh} = viewportRef.current;
    const padX = vw > 900 ? 32 : 16;
    const padY = 112;
    return Math.max(0.06, Math.min((vw - padX) / globalWorldBounds.w, (vh - padY) / globalWorldBounds.h));
  }, [globalWorldBounds]);

  const resetCamera = useCallback(
    (instant: boolean) => {
      const z = computeFitZoom();
      const topSafeOffsetY = 10 / z;
      const cam = camRef.current;
      cam.tx = WORLD_W * 0.50;
      cam.ty = WORLD_H * 0.50 - topSafeOffsetY;
      cam.tz = z;
      if (instant) {
        cam.x = cam.tx;
        cam.y = cam.ty;
        cam.zoom = cam.tz;
      }
      scheduleRenderRef.current();
    },
    [computeFitZoom]
  );

  const flyToContinentalView = useCallback(() => {
    const z = computeContinentalFitZoom();
    const cam = camRef.current;
    cam.tx = oldWorldBounds.x + oldWorldBounds.w * 0.50;
    cam.ty = oldWorldBounds.y + oldWorldBounds.h * 0.50;
    cam.tz = z;
    setActiveStop('overview');
    setActiveFeaturedId('continental');
    setSelectedCluster(null);
    setCardCollapsed(true);
    scheduleRenderRef.current();
  }, [computeContinentalFitZoom, oldWorldBounds]);

  const flyToGlobalView = useCallback(() => {
    const z = computeGlobalFitZoom();
    const cam = camRef.current;
    cam.tx = globalWorldBounds.x + globalWorldBounds.w * 0.50;
    cam.ty = globalWorldBounds.y + globalWorldBounds.h * 0.44;
    cam.tz = z;
    setActiveStop('overview');
    setActiveFeaturedId('global');
    setSelectedCluster(null);
    setCardCollapsed(true);
    scheduleRenderRef.current();
  }, [computeGlobalFitZoom, globalWorldBounds]);

  const flyToStop = useCallback(
    (stopId: HexStopId) => {
      if (stopId === 'overview') {
        resetCamera(false);
        return;
      }
      const s = HEX_SITES[stopId];
      const p = latLonToWorld(s.lat, s.lon);
      const {vw} = viewportRef.current;
      const targetZoom = Math.min(2.45, Math.max(1.55, computeFitZoom() * 1.95));
      const offsetX = vw > 900 ? 115 / targetZoom : 0;
      const topSafeOffsetY = 18 / targetZoom;
      const cam = camRef.current;
      cam.tx = p.x + offsetX;
      cam.ty = p.y - topSafeOffsetY;
      cam.tz = targetZoom;
      clampCameraTargets();
    },
    [clampCameraTargets, computeFitZoom, resetCamera]
  );

  const selectStop = useCallback(
    (stopId: HexStopId) => {
      setSelectedCluster(null);
      setActiveStop(stopId);
      setActiveFeaturedId(stopId);
      if (stopId !== 'overview') {
        setActiveStratumIdx(getBestStratumIdxForEra(HEX_SITES[stopId], activeEraRef.current));
        setCardCollapsed(false);
      } else {
        setActiveStratumIdx(0);
      }
      setActiveEchoIdx(null);
      flyToStop(stopId);
    },
    [flyToStop]
  );

  const selectFeaturedStop = useCallback(
    (stop: EraFeaturedStop) => {
      if (stop.siteId) {
        selectStop(stop.siteId);
        return;
      }
      setActiveStop('overview');
      setActiveFeaturedId(stop.id);
      const p = latLonToWorld(stop.lat, stop.lon);
      const targetZoom = Math.min(2.6, Math.max(1.65, computeFitZoom() * 2.0));
      camRef.current.tx = p.x;
      camRef.current.ty = p.y;
      camRef.current.tz = targetZoom;
      clampCameraTargets();
      // If a knowledge cluster exists near this regional landmark, open its card
      let nearest: HexCluster | null = null;
      let bestDeg = 0.72;
      for (const cl of clustersRef.current) {
        const d = Math.hypot(cl.tile.lat - stop.lat, cl.tile.lon - stop.lon);
        if (d < bestDeg) {
          bestDeg = d;
          nearest = cl;
        }
      }
      if (nearest) {
        setSelectedCluster(nearest);
        setCardCollapsed(false);
      } else {
        setSelectedCluster(null);
      }
    },
    [clampCameraTargets, computeFitZoom, selectStop]
  );

  const selectEra = useCallback((eraId: HexEraId) => {
    setActiveWorldlineId(null);
    setWlNodesOpen(false);
    setActiveSubPeriodId(null);
    setTemporalZoomOpen((prev) =>
      eraId !== 'all' && activeEraRef.current === eraId ? !prev : false
    );
    setActiveEra(eraId);
    const eraDef = HEX_ERAS.find((e) => e.id === eraId);
    if (eraDef) {
      setActiveLayer(eraDef.defaultLayer);
    }
    const stop = activeStopRef.current;
    if (stop !== 'overview') {
      setActiveStratumIdx(getBestStratumIdxForEra(HEX_SITES[stop], eraId));
    }
  }, []);

  const selectLayer = useCallback((layerId: HexLayerId) => {
    setActiveLayer(layerId);
    const eraDef = HEX_ERAS.find((e) => e.id === activeEraRef.current);
    // Prevent temporal contradiction (e.g. 1908 railway drawn on Prehistoric era)
    if (eraDef && !eraDef.allowedLayers.includes(layerId)) {
      if (layerId === 'rail1908') {
        setActiveEra('saudi_states');
        const stop = activeStopRef.current;
        if (stop !== 'overview') {
          setActiveStratumIdx(getBestStratumIdxForEra(HEX_SITES[stop], 'saudi_states'));
        }
      } else if (layerId === 'caravans') {
        setActiveEra('early_kingdoms');
        const stop = activeStopRef.current;
        if (stop !== 'overview') {
          setActiveStratumIdx(getBestStratumIdxForEra(HEX_SITES[stop], 'early_kingdoms'));
        }
      }
    }
  }, []);

  const zoomToTier = useCallback((targetRatio: number) => {
    const base = Math.max(0.45, fitZoomRef.current);
    camRef.current.tz = Math.max(0.55, Math.min(3.2, base * targetRatio));
    scheduleRenderRef.current();
  }, []);

  const activeStory = useMemo(
    () => HEX_STORIES.find((s) => s.id === activeStoryId) ?? null,
    [activeStoryId]
  );
  const activeBeat = useMemo(
    () => (activeStory ? activeStory.beats[activeBeatIdx] ?? activeStory.beats[0] : null),
    [activeStory, activeBeatIdx]
  );
  activeBeatRef.current = activeBeat;

  const activeWorldline = useMemo(
    () => HEX_WORLDLINES.find((w) => w.id === activeWorldlineId) ?? null,
    [activeWorldlineId]
  );
  const activeWorldlineEras = useMemo<MacroEraId[]>(
    () => (activeWorldline ? getWorldlineEraIds(activeWorldline) : []),
    [activeWorldline]
  );
  const activeWorldlineNode = useMemo(
    () => (activeWorldline ? activeWorldline.nodes[activeWorldlineNodeIdx] ?? activeWorldline.nodes[0] : null),
    [activeWorldline, activeWorldlineNodeIdx]
  );
  activeWorldlineRef.current = activeWorldline;
  activeWorldlineNodeIdxRef.current = activeWorldlineNodeIdx;

  const focusWorldlineNode = useCallback(
    (wl: WorldlineRecord, idx: number) => {
      const clamped = Math.max(0, Math.min(wl.nodes.length - 1, idx));
      const node = wl.nodes[clamped];
      setActiveWorldlineNodeIdx(clamped);
      const p = latLonToWorld(node.lat, node.lon);
      const {vw} = viewportRef.current;
      const isContinental = wl.scope === 'continental';
      const tz = isContinental
        ? Math.max(computeContinentalFitZoom() * 1.12, Math.min(0.56, computeFitZoom() * 0.46))
        : Math.min(2.1, Math.max(1.18, computeFitZoom() * 1.48));
      const offsetX = vw > 900 ? 110 / tz : 0;
      camRef.current.tx = p.x + offsetX;
      camRef.current.ty = p.y - 14 / tz;
      camRef.current.tz = tz;
      clampCameraTargets();
    },
    [clampCameraTargets, computeContinentalFitZoom, computeFitZoom]
  );

  const startWorldline = useCallback(
    (wlId: WorldlineRecord['id'], nodeIdx = 0) => {
      const wl = HEX_WORLDLINES.find((w) => w.id === wlId);
      if (!wl) return;
      setExplorerOpen(false);
      setWlNodesOpen(false);
      setActiveStoryId(null);
      setSelectedCluster(null);
      setActiveStop('overview');
      setTemporalZoomOpen(true);
      setActiveWorldlineId(wlId);
      const spanned = getWorldlineEraIds(wl);
      if (spanned.length > 0) setActiveEra(spanned[0]);
      setCardCollapsed(false);
      focusWorldlineNode(wl, nodeIdx);
    },
    [focusWorldlineNode]
  );

  const exitWorldline = useCallback(() => {
    setActiveWorldlineId(null);
    setActiveWorldlineNodeIdx(0);
    setWlNodesOpen(false);
    setTemporalZoomOpen(false);
    resetCamera(false);
  }, [resetCamera]);

  const startStory = useCallback(
    (storyId: StoryScript['id'], fromWorldline?: {id: WorldlineRecord['id']; nodeIdx: number}) => {
      returnWorldlineRef.current = fromWorldline ?? null;
      setExplorerOpen(false);
      setWlNodesOpen(false);
      setActiveWorldlineId(null);
      setSelectedCluster(null);
      setActiveStoryId(storyId);
      setActiveBeatIdx(0);
      setStoryNoteOpen(false);
    },
    []
  );

  const exitStory = useCallback(() => {
    setActiveStoryId(null);
    setActiveBeatIdx(0);
    setStoryNoteOpen(false);
    const ret = returnWorldlineRef.current;
    returnWorldlineRef.current = null;
    if (ret) {
      startWorldline(ret.id, ret.nodeIdx);
      return;
    }
    resetCamera(false);
  }, [resetCamera, startWorldline]);

  // ADR-016 §2.10: URL bootstrap (?story=<id>&beat=<idx>&studio=9x16) + deterministic capture bridge
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const reqStory = params.get('story');
    if (reqStory) {
      const matched = HEX_STORIES.find((s) => s.id === reqStory);
      if (matched) {
        startStory(matched.id);
        const reqBeat = Number.parseInt(params.get('beat') ?? '0', 10);
        if (Number.isFinite(reqBeat) && reqBeat >= 0 && reqBeat < matched.beats.length) {
          setActiveBeatIdx(reqBeat);
        }
      }
    }
  }, [startStory]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const bridge = {
      listStories: () =>
        HEX_STORIES.map((s) => ({
          id: s.id,
          archetype: s.archetype,
          archetypeLabel: s.archetypeLabel,
          title: s.title,
          hookTitle: s.hookTitle ?? s.title,
          subtitle: s.subtitle,
          eraBadge: s.eraBadge,
          durationHint: s.durationHint,
          verticalVideoSpec: s.verticalVideoSpec ?? null,
          beatCount: s.beats.length,
          beats: s.beats.map((b) => ({
            id: b.id,
            stepTitle: b.stepTitle,
            yearBadge: b.yearBadge,
            effect: b.effect,
            effectLabel: b.effectLabel,
            paradoxHook: b.paradoxHook,
            caption: b.caption,
            historicalNote: b.historicalNote
          }))
        })),
      openStory: (storyId: StoryScript['id'], beatIdx = 0) => {
        const matched = HEX_STORIES.find((s) => s.id === storyId);
        if (!matched) return false;
        startStory(matched.id);
        setActiveBeatIdx(Math.max(0, Math.min(matched.beats.length - 1, beatIdx)));
        return true;
      },
      setBeat: (beatIdx: number) => {
        if (!activeStory) return false;
        setActiveBeatIdx(Math.max(0, Math.min(activeStory.beats.length - 1, beatIdx)));
        return true;
      },
      getState: () => ({
        activeStoryId,
        activeBeatIdx,
        beatCount: activeStory?.beats.length ?? 0,
        studioVertical,
        worldImgLoaded: Boolean(oldWorldImgRef.current),
        arabiaImgLoaded: Boolean(arabiaImgRef.current)
      })
    };
    (window as unknown as {__SATAC_STORY__?: typeof bridge}).__SATAC_STORY__ = bridge;
    return () => {
      delete (window as unknown as {__SATAC_STORY__?: typeof bridge}).__SATAC_STORY__;
    };
  }, [activeStory, activeStoryId, activeBeatIdx, startStory, studioVertical]);

  // Apply camera choreography, era/layer sync, and kinetic counter animation on beat change
  useEffect(() => {
    if (!activeBeat) return;
    beatEnteredAtRef.current = performance.now();
    setStoryNoteOpen(false);
    setActiveEra(activeBeat.eraId);
    setActiveLayer(activeBeat.layerId);

    const p = latLonToWorld(activeBeat.camera.lat, activeBeat.camera.lon);
    const base = Math.max(0.5, fitZoomRef.current);
    let tz = Math.max(0.12, Math.min(3.1, base * activeBeat.camera.zoomRatio));
    let targetX = p.x;
    let targetY = p.y + 52 / tz;

    // ADR-016 §2.10: Portrait / 9:16 Bounding-Box Auto-Fit so continental beats never clip horizontally
    const {vw, vh} = viewportRef.current;
    if ((studioVertical || vw < vh) && vw > 0 && vh > 0) {
      const geoPts = [
        ...activeBeat.spotlightPoints,
        ...(activeBeat.routePoints ?? []),
        ...(activeBeat.rippleWave ? [activeBeat.rippleWave.origin, ...activeBeat.rippleWave.targets] : [])
      ];
      if (geoPts.length >= 2) {
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        for (const gp of geoPts) {
          const wp = latLonToWorld(gp.lat, gp.lon);
          if (wp.x < minX) minX = wp.x;
          if (wp.x > maxX) maxX = wp.x;
          if (wp.y < minY) minY = wp.y;
          if (wp.y > maxY) maxY = wp.y;
        }
        const spanX = Math.max(240, maxX - minX);
        const spanY = Math.max(240, maxY - minY);
        const safeW = Math.max(200, vw - 110);
        const safeH = Math.max(220, vh - 470);
        const bboxZoom = Math.max(0.055, Math.min(2.6, Math.min(safeW / spanX, safeH / spanY)));
        if (bboxZoom < tz) {
          tz = bboxZoom;
          targetX = (minX + maxX) * 0.5;
          targetY = (minY + maxY) * 0.5 + 16 / tz;
        }
      }
    }

    const cam = camRef.current;
    cam.tx = targetX;
    cam.ty = targetY;
    cam.tz = tz;
    clampCameraTargets();

    const targetVal = activeBeat.kineticCounter.value;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setCounterDisplay(targetVal);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const dur = 820;
    const step = (now: number) => {
      const u = Math.min(1, (now - t0) / dur);
      const eased = 1 - Math.pow(1 - u, 3);
      setCounterDisplay(Math.round(targetVal * eased));
      if (u < 1) raf = requestAnimationFrame(step);
    };
    setCounterDisplay(0);
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [activeBeat, clampCameraTargets, studioVertical]);

  // Global keyboard shortcuts: Ctrl/Cmd+K Unified Explorer, Escape, Story/Worldline stepping
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setExplorerOpen((v) => !v);
        setWlNodesOpen(false);
        return;
      }
      if (e.key === 'Escape') {
        if (explorerOpen) {
          setExplorerOpen(false);
        } else if (wlNodesOpen) {
          setWlNodesOpen(false);
        } else if (activeStory) {
          exitStory();
        }
        return;
      }
      if (explorerOpen) return;
      if (activeStory && e.key === 'ArrowLeft') {
        e.preventDefault();
        setActiveBeatIdx((i) => Math.min(activeStory.beats.length - 1, i + 1));
      } else if (activeStory && e.key === 'ArrowRight') {
        e.preventDefault();
        setActiveBeatIdx((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeStory, explorerOpen, wlNodesOpen, exitStory]);

  useEffect(() => {
    if (!explorerOpen) return;
    const id = window.setTimeout(() => explorerInputRef.current?.focus(), 40);
    return () => window.clearTimeout(id);
  }, [explorerOpen]);

  // Hydrate unified Articles, Historical Places & Geology (Live API first -> Local Fallback)
  useEffect(() => {
    const controller = new AbortController();
    const needArticles = articles.length === 0;
    const needDirectory = directory.length === 0;
    const needGeology = !geology?.records?.length;

    if (!release) {
      setFetchedArticles(null);
      setFetchedDirectory(null);
      setFetchedGeology(null);
      setSourceFlags({
        article: articles.length > 0 ? 'live' : 'local',
        historical: directory.length > 0 ? 'live' : 'local',
        geology: geology?.records?.length ? 'live' : 'local'
      });
      return () => controller.abort();
    }

    const artTask = needArticles
      ? get<{articles: ArticleSummary[]}>('/api/v1/articles', {release, era: 'all'}, controller.signal)
          .then((r) => (r?.articles?.length ? r.articles : null))
          .catch(() => null)
      : Promise.resolve(articles);

    const dirTask = needDirectory
      ? get<{entries: DirectoryEntry[]}>('/api/v1/directory', {release}, controller.signal)
          .then((r) => (r?.entries?.length ? r.entries : null))
          .catch(() => null)
      : Promise.resolve(directory);

    const geoTask = needGeology
      ? get<GeologyData>('/api/v1/geology', {release}, controller.signal)
          .then((r) => (r?.records?.length ? r : null))
          .catch(() => null)
      : Promise.resolve(geology);

    Promise.all([artTask, dirTask, geoTask]).then(([liveArt, liveDir, liveGeo]) => {
      if (controller.signal.aborted) return;
      if (needArticles) setFetchedArticles(liveArt);
      if (needDirectory) setFetchedDirectory(liveDir);
      if (needGeology) setFetchedGeology(liveGeo);
      setSourceFlags({
        article: liveArt && liveArt.length > 0 ? 'live' : 'local',
        historical: liveDir && liveDir.length > 0 ? 'live' : 'local',
        geology: liveGeo && liveGeo.records.length > 0 ? 'live' : 'local'
      });
    });

    return () => controller.abort();
  }, [release, articles, directory, geology]);

  const effectiveArticles = useMemo(
    () => (articles.length > 0 ? articles : fetchedArticles && fetchedArticles.length > 0 ? fetchedArticles : localFallback.articles),
    [articles, fetchedArticles, localFallback.articles]
  );
  const effectiveDirectory = useMemo(
    () => (directory.length > 0 ? directory : fetchedDirectory && fetchedDirectory.length > 0 ? fetchedDirectory : localFallback.directory),
    [directory, fetchedDirectory, localFallback.directory]
  );
  const effectiveGeology = useMemo(
    () => (geology?.records?.length ? geology : fetchedGeology?.records?.length ? fetchedGeology : localFallback.geology),
    [geology, fetchedGeology, localFallback.geology]
  );

  const sourceMode: KnowledgeSourceMode = useMemo(() => {
    const vals = [sourceFlags.article, sourceFlags.historical, sourceFlags.geology];
    if (vals.every((v) => v === 'live')) return 'live';
    if (vals.every((v) => v === 'local')) return 'local';
    return 'hybrid';
  }, [sourceFlags]);
  sourceModeRef.current = sourceMode;

  const knowledgeItems = useMemo(
    () =>
      normalizeKnowledgeRecords({
        articles: effectiveArticles,
        directory: effectiveDirectory,
        geology: effectiveGeology,
        tileMap
      }),
    [effectiveArticles, effectiveDirectory, effectiveGeology, tileMap]
  );

  const kindTotals = useMemo(() => {
    let article = 0;
    let historical = 0;
    let geologyCount = 0;
    for (let i = 0; i < knowledgeItems.length; i++) {
      const k = knowledgeItems[i].kind;
      if (k === 'article') article++;
      else if (k === 'historical') historical++;
      else geologyCount++;
    }
    return {article, historical, geology: geologyCount};
  }, [knowledgeItems]);

  // Scoped knowledge counts matching the active era & current camera viewport
  const scopedKindTotals = useMemo(() => {
    let article = 0;
    let historical = 0;
    let geologyCount = 0;
    for (let i = 0; i < knowledgeItems.length; i++) {
      const it = knowledgeItems[i];
      if (
        activeEra !== 'all' &&
        it.eras.length > 0 &&
        !it.eras.includes('all') &&
        !it.eras.includes(activeEra)
      ) {
        continue;
      }
      if (viewportWorld) {
        if (
          it.worldX < viewportWorld.minX ||
          it.worldX > viewportWorld.maxX ||
          it.worldY < viewportWorld.minY ||
          it.worldY > viewportWorld.maxY
        ) {
          continue;
        }
      }
      if (it.kind === 'article') article++;
      else if (it.kind === 'historical') historical++;
      else geologyCount++;
    }
    return {article, historical, geology: geologyCount};
  }, [knowledgeItems, activeEra, viewportWorld]);

  const zoomBucket = zoomUi.ratio < 1.32 ? 'macro' : 'fine';
  const aggregated = useMemo(
    () =>
      aggregateHexKnowledge({
        items: knowledgeItems,
        tileMap,
        activeEra,
        enabledKinds,
        zoomRatio: zoomBucket === 'macro' ? 1.0 : 1.65
      }),
    [knowledgeItems, tileMap, activeEra, enabledKinds, zoomBucket]
  );

  clustersRef.current = aggregated.clusters;
  totalRecordsRef.current = knowledgeItems.length;
  filteredRecordsRef.current = aggregated.filteredCount;
  breakdownRef.current = kindTotals;

  useEffect(() => {
    scheduleRenderRef.current();
  }, [aggregated]);

  const tileClusterMap = useMemo(() => {
    const map = new Map<string, HexCluster>();
    for (let i = 0; i < aggregated.clusters.length; i++) {
      const cl = aggregated.clusters[i];
      map.set(`${cl.tile.c},${cl.tile.r}`, cl);
    }
    return map;
  }, [aggregated.clusters]);

  // ADR-016 §2.7: Unified Atlas Explorer Index (O(1) windowed search across Worldlines, Stories, Sites & Knowledge)
  const explorerEntries = useMemo<ExplorerEntry[]>(() => {
    const out: ExplorerEntry[] = [];
    for (const wl of HEX_WORLDLINES) {
      const spanned = getWorldlineEraIds(wl);
      out.push({
        uid: `wl:${wl.id}`,
        kind: 'worldline',
        title: wl.name,
        subtitle: wl.subtitle,
        badge: wl.scope === 'continental' ? 'مسار قاري' : 'خط حياة',
        meta: `${wl.spanLabel} · ${wl.nodes.length} محطات`,
        accent: wl.accentColor,
        eraIds: spanned,
        points: wl.nodes.map((n) => latLonToWorld(n.lat, n.lon)),
        worldlineId: wl.id
      });
    }
    for (const st of HEX_STORIES) {
      const eras = Array.from(new Set(st.beats.map((b) => b.eraId)));
      out.push({
        uid: `st:${st.id}`,
        kind: 'story',
        title: st.title,
        subtitle: st.subtitle,
        badge: st.styleTag,
        meta: `${st.eraBadge} · ${st.beats.length} مشاهد`,
        accent: st.accentColor,
        eraIds: eras,
        points: st.beats.map((b) => latLonToWorld(b.camera.lat, b.camera.lon)),
        storyId: st.id
      });
    }
    for (const site of HEX_SITE_LIST) {
      out.push({
        uid: `site:${site.id}`,
        kind: 'site',
        title: site.name,
        subtitle: site.title,
        badge: 'معلم رئيسي',
        meta: site.badge,
        accent: site.pillColor,
        eraIds: [...site.activeEras],
        points: [latLonToWorld(site.lat, site.lon)],
        siteId: site.id
      });
    }
    for (const item of knowledgeItems) {
      const st = KNOWLEDGE_KIND_STYLE[item.kind];
      out.push({
        uid: `kn:${item.id}`,
        kind: 'knowledge',
        title: item.title,
        subtitle: item.subtitle || item.category || st.label,
        badge: st.label,
        meta: item.sourceMeta || item.category || st.label,
        accent: st.color,
        eraIds: item.eras,
        points: [{x: item.worldX, y: item.worldY}],
        lat: item.lat,
        lon: item.lon
      });
    }
    return out;
  }, [knowledgeItems]);

  const filteredExplorerEntries = useMemo(() => {
    const q = explorerQuery.trim().toLowerCase();
    return explorerEntries.filter((entry) => {
      if (explorerKind !== 'all' && entry.kind !== explorerKind) return false;
      if (explorerEraOnly && activeEra !== 'all') {
        if (entry.eraIds.length > 0 && !entry.eraIds.includes(activeEra)) return false;
      }
      if (explorerInViewport && viewportWorld) {
        const inside = entry.points.some(
          (p) =>
            p.x >= viewportWorld.minX &&
            p.x <= viewportWorld.maxX &&
            p.y >= viewportWorld.minY &&
            p.y <= viewportWorld.maxY
        );
        if (!inside) return false;
      }
      if (q) {
        const hay = `${entry.title} ${entry.subtitle} ${entry.badge} ${entry.meta}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [explorerEntries, explorerKind, explorerEraOnly, activeEra, explorerInViewport, viewportWorld, explorerQuery]);

  const openExplorerInViewport = useCallback(() => {
    setExplorerInViewport(true);
    setExplorerKind('all');
    setExplorerQuery('');
    setExplorerLimit(24);
    setExplorerOpen(true);
  }, []);

  const selectExplorerEntry = useCallback(
    (entry: ExplorerEntry) => {
      setExplorerOpen(false);
      if (entry.kind === 'worldline' && entry.worldlineId) {
        startWorldline(entry.worldlineId, 0);
        return;
      }
      if (entry.kind === 'story' && entry.storyId) {
        startStory(entry.storyId);
        return;
      }
      if (entry.kind === 'site' && entry.siteId) {
        selectStop(entry.siteId);
        return;
      }
      if (entry.lat !== undefined && entry.lon !== undefined) {
        selectFeaturedStop({
          id: entry.uid,
          label: entry.title,
          lat: entry.lat,
          lon: entry.lon
        });
      }
    },
    [startWorldline, startStory, selectStop, selectFeaturedStop]
  );

  // ADR-016 §2.7: Scale-Invariant Viewport Top-K Dock Stops (capped at 4 items + 'المزيد...')
  type DockStopItem = {
    id: string;
    label: string;
    siteId?: HexSiteId;
    lat: number;
    lon: number;
    cluster?: HexCluster;
  };

  const viewportDockStops = useMemo<DockStopItem[]>(() => {
    const fallback = (ERA_FEATURED_STOPS[activeEra] ?? ERA_FEATURED_STOPS.all).slice(0, 4);
    if (!viewportWorld) return fallback;
    const cx = (viewportWorld.minX + viewportWorld.maxX) * 0.5;
    const cy = (viewportWorld.minY + viewportWorld.maxY) * 0.5;
    const inView = (x: number, y: number) =>
      x >= viewportWorld.minX &&
      x <= viewportWorld.maxX &&
      y >= viewportWorld.minY &&
      y <= viewportWorld.maxY;

    const picks: DockStopItem[] = [];
    const seen = new Set<string>();

    // 1. Era-featured stops visible inside viewport
    const eraStops = ERA_FEATURED_STOPS[activeEra] ?? ERA_FEATURED_STOPS.all;
    const visibleEraStops = eraStops
      .map((s) => ({s, p: latLonToWorld(s.lat, s.lon)}))
      .filter(({p}) => inView(p.x, p.y))
      .sort((a, b) => Math.hypot(a.p.x - cx, a.p.y - cy) - Math.hypot(b.p.x - cx, b.p.y - cy));
    for (const {s} of visibleEraStops) {
      if (picks.length >= 4) break;
      const key = s.siteId ?? s.id;
      if (seen.has(key)) continue;
      seen.add(key);
      picks.push({id: s.id, label: s.label, siteId: s.siteId, lat: s.lat, lon: s.lon});
    }

    // 2. Top knowledge clusters inside viewport (fills remaining slots when zoomed into any region)
    if (picks.length < 4) {
      const visibleClusters = aggregated.clusters
        .filter((cl) => inView(cl.x, cl.y))
        .sort((a, b) => b.counts.total - a.counts.total);
      for (const cl of visibleClusters) {
        if (picks.length >= 4) break;
        const rawTitle = cl.leadItem.title.split(/\s*[—|:–]\s*/)[0].trim();
        const shortLabel = rawTitle.length > 16 ? `${rawTitle.slice(0, 15)}…` : rawTitle;
        if (seen.has(shortLabel)) continue;
        seen.add(shortLabel);
        picks.push({
          id: `cl:${cl.key}`,
          label: shortLabel,
          lat: cl.lat,
          lon: cl.lon,
          cluster: cl
        });
      }
    }

    return picks.length > 0 ? picks : fallback;
  }, [activeEra, viewportWorld, aggregated.clusters]);

  // Live SATAC API article hydration for active station
  useEffect(() => {
    if (activeStop === 'overview' || !release) {
      setLiveArticle(null);
      setLiveLoading(false);
      return;
    }
    const site = HEX_SITES[activeStop];
    const cacheKey = `${release}:${site.articleId}`;
    const cached = articleCacheRef.current.get(cacheKey);
    if (cached) {
      setLiveArticle(cached);
      setLiveLoading(false);
      return;
    }
    const controller = new AbortController();
    setLiveLoading(true);
    setLiveArticle(null);
    get<ArticleResponse>(`/api/v1/articles/${encodeURIComponent(site.articleId)}`, {release}, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted && res?.article) {
          articleCacheRef.current.set(cacheKey, res.article);
          setLiveArticle(res.article);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setLiveArticle(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLiveLoading(false);
      });
    return () => controller.abort();
  }, [activeStop, release]);

  // Escape key closes Sources modal first, then returns focus
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (sourcesOpen) {
        e.preventDefault();
        e.stopPropagation();
        setSourcesOpen(false);
        sourcesBtnRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [sourcesOpen]);

  // Main Canvas & Mini-map Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const miniCanvas = miniCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const drawMinimapBase = () => {
      if (!miniCanvas) return;
      if (!miniBaseRef.current) {
        miniBaseRef.current = document.createElement('canvas');
      }
      const base = miniBaseRef.current;
      base.width = miniCanvas.width;
      base.height = miniCanvas.height;
      const mctx = base.getContext('2d');
      if (!mctx) return;
      const mw = base.width;
      const mh = base.height;
      mctx.fillStyle = '#080e16';
      mctx.fillRect(0, 0, mw, mh);

      const sx = mw / WORLD_W;
      const sy = mh / WORLD_H;
      const mr = Math.max(2, HEX_R * Math.min(sx, sy) * 1.15);

      for (let i = 0; i < tiles.length; i++) {
        const t = tiles[i];
        mctx.fillStyle = t.isCoastal ? '#1b4f72' : HEX_BIOME_STYLE[t.biome].fill;
        mctx.fillRect(t.x * sx - mr, t.y * sy - mr, mr * 2, mr * 2);
      }

      const dpr = viewportRef.current.dpr;
      for (const s of HEX_SITE_LIST) {
        const p = latLonToWorld(s.lat, s.lon);
        mctx.fillStyle = '#f2cf8d';
        mctx.beginPath();
        mctx.arc(p.x * sx, p.y * sy, 3.2 * dpr, 0, Math.PI * 2);
        mctx.fill();
      }
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      viewportRef.current = {vw, vh, dpr};
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
      canvas.style.width = `${vw}px`;
      canvas.style.height = `${vh}px`;

      if (miniCanvas) {
        miniCanvas.width = Math.round(168 * dpr);
        miniCanvas.height = Math.round(112 * dpr);
      }
      fitZoomRef.current = computeFitZoom();
      if (!hasInitializedCamRef.current) {
        hasInitializedCamRef.current = true;
        resetCamera(true);
      }
      drawMinimapBase();
      scheduleRenderRef.current();
    };

    const drawHexBevel = (t: HexTile) => {
      // Directional sunlit NW rim + SE shadow edge (tactile board-atlas relief)
      const r = HEX_R - 1.1;
      const pts: [number, number][] = [];
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 180) * (60 * i - 30);
        pts.push([t.x + r * Math.cos(a), t.y + r * Math.sin(a)]);
      }
      ctx.beginPath();
      ctx.moveTo(pts[3][0], pts[3][1]);
      ctx.lineTo(pts[4][0], pts[4][1]);
      ctx.lineTo(pts[5][0], pts[5][1]);
      ctx.strokeStyle = t.biome === 'sea' ? 'rgba(130, 198, 236, 0.14)' : 'rgba(255, 245, 224, 0.20)';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      ctx.lineTo(pts[1][0], pts[1][1]);
      ctx.lineTo(pts[2][0], pts[2][1]);
      ctx.strokeStyle = 'rgba(12, 10, 8, 0.24)';
      ctx.lineWidth = 1.1;
      ctx.stroke();
    };

    const drawNWHillshade = (t: HexTile, alpha: number) => {
      if (t.biome !== 'mountain' && t.biome !== 'escarpment' && t.biome !== 'harrat') return;
      const r = HEX_R + 0.2;
      ctx.save();
      ctx.globalAlpha = alpha;
      traceHex(ctx, t.x, t.y, r);
      const grad = ctx.createLinearGradient(t.x - r, t.y - r, t.x + r, t.y + r);
      if (t.biome === 'mountain') {
        grad.addColorStop(0, 'rgba(255, 236, 200, 0.34)');
        grad.addColorStop(0.48, 'rgba(0, 0, 0, 0)');
        grad.addColorStop(1, 'rgba(16, 9, 7, 0.46)');
      } else if (t.biome === 'escarpment') {
        grad.addColorStop(0, 'rgba(255, 240, 204, 0.32)');
        grad.addColorStop(0.46, 'rgba(0, 0, 0, 0)');
        grad.addColorStop(1, 'rgba(24, 14, 7, 0.38)');
      } else {
        grad.addColorStop(0, 'rgba(220, 200, 192, 0.18)');
        grad.addColorStop(0.48, 'rgba(0, 0, 0, 0)');
        grad.addColorStop(1, 'rgba(8, 6, 8, 0.50)');
      }
      ctx.fillStyle = grad;
      ctx.fill();

      // Sculpted NW sunlit crest + SE drop-shadow rim
      const pts: [number, number][] = [];
      const rr = HEX_R - 0.6;
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 180) * (60 * i - 30);
        pts.push([t.x + rr * Math.cos(a), t.y + rr * Math.sin(a)]);
      }
      ctx.beginPath();
      ctx.moveTo(pts[3][0], pts[3][1]);
      ctx.lineTo(pts[4][0], pts[4][1]);
      ctx.lineTo(pts[5][0], pts[5][1]);
      ctx.strokeStyle = t.biome === 'harrat' ? 'rgba(220, 200, 190, 0.24)' : 'rgba(255, 240, 208, 0.38)';
      ctx.lineWidth = 1.3;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      ctx.lineTo(pts[1][0], pts[1][1]);
      ctx.lineTo(pts[2][0], pts[2][1]);
      ctx.strokeStyle = 'rgba(10, 6, 5, 0.46)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    };

    const drawBiomeGlyph = (t: HexTile) => {
      const x = t.x;
      const y = t.y;
      const r = HEX_R;
      const s = t.seed;
      if (t.biome === 'erg') {
        // Sweeping sculpted barchan dunes with sunlit crest & leeward shadow
        ctx.strokeStyle = 'rgba(255, 232, 178, 0.36)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x - r * 0.44, y - r * 0.14);
        ctx.quadraticCurveTo(x - r * 0.04, y - r * 0.36, x + r * 0.44, y - r * 0.12);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(122, 76, 20, 0.50)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(x - r * 0.40, y - r * 0.10);
        ctx.quadraticCurveTo(x, y - r * 0.28, x + r * 0.40, y - r * 0.08);
        ctx.moveTo(x - r * 0.32, y + r * 0.20);
        ctx.quadraticCurveTo(x + r * 0.04, y + r * 0.02, x + r * 0.36, y + r * 0.22);
        ctx.stroke();
      } else if (t.biome === 'mountain') {
        // Faceted two-peak Hijaz/Sarawat ridge with sunlit west face & shaded east slope
        const peakX = x - r * (0.06 + (s - 0.5) * 0.12);
        const peakY = y - r * 0.34;
        ctx.fillStyle = 'rgba(188, 165, 138, 0.44)';
        ctx.beginPath();
        ctx.moveTo(x - r * 0.46, y + r * 0.28);
        ctx.lineTo(peakX, peakY);
        ctx.lineTo(peakX + r * 0.08, y + r * 0.28);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = 'rgba(46, 35, 27, 0.62)';
        ctx.beginPath();
        ctx.moveTo(peakX, peakY);
        ctx.lineTo(peakX + r * 0.08, y + r * 0.28);
        ctx.lineTo(x + r * 0.34, y + r * 0.28);
        ctx.closePath();
        ctx.fill();

        // Secondary shoulder peak
        ctx.fillStyle = 'rgba(56, 44, 34, 0.45)';
        ctx.beginPath();
        ctx.moveTo(x + r * 0.06, y + r * 0.28);
        ctx.lineTo(x + r * 0.28, y - r * 0.10);
        ctx.lineTo(x + r * 0.48, y + r * 0.28);
        ctx.closePath();
        ctx.fill();
      } else if (t.biome === 'harrat') {
        // Basalt volcanic cone with crater rim
        ctx.fillStyle = 'rgba(18, 15, 14, 0.66)';
        ctx.beginPath();
        ctx.moveTo(x - r * 0.40, y + r * 0.24);
        ctx.lineTo(x - r * 0.08, y - r * 0.20);
        ctx.lineTo(x + r * 0.08, y - r * 0.20);
        ctx.lineTo(x + r * 0.40, y + r * 0.24);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(168, 122, 92, 0.38)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(x, y - r * 0.20, r * 0.10, r * 0.04, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (t.biome === 'escarpment') {
        // Stepped Tuwaiq limestone cliff hachures
        ctx.strokeStyle = 'rgba(84, 58, 26, 0.65)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x - r * 0.16, y - r * 0.34);
        ctx.lineTo(x + r * 0.16, y);
        ctx.lineTo(x - r * 0.16, y + r * 0.34);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 236, 198, 0.34)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x - r * 0.22, y - r * 0.30);
        ctx.lineTo(x + r * 0.08, y);
        ctx.lineTo(x - r * 0.22, y + r * 0.30);
        ctx.stroke();
      } else if (t.biome === 'oasis') {
        // Palm fronds + shimmering spring glint
        ctx.fillStyle = 'rgba(56, 198, 189, 0.46)';
        ctx.beginPath();
        ctx.ellipse(x, y + r * 0.14, r * 0.24, r * 0.10, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(182, 248, 218, 0.62)';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(x - r * 0.16, y - r * 0.04, r * 0.16, Math.PI, 0);
        ctx.arc(x + r * 0.16, y - r * 0.04, r * 0.16, Math.PI, 0);
        ctx.stroke();
      } else if (t.biome === 'sea' && (t.c + t.r) % 3 === 0) {
        ctx.strokeStyle = t.isCoastal ? 'rgba(130, 214, 245, 0.34)' : 'rgba(110, 178, 218, 0.22)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(x - r * 0.26, y);
        ctx.quadraticCurveTo(x, y - r * 0.12, x + r * 0.26, y);
        ctx.stroke();
      } else if (t.biome === 'plain' && s > 0.72) {
        // Subtle plateau rock stipple for organic cartographic feel
        ctx.fillStyle = 'rgba(92, 72, 46, 0.24)';
        ctx.beginPath();
        ctx.arc(x + (s - 0.85) * 18, y + (s - 0.78) * 14, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const drawSiteArchitecture = (siteId: HexSiteId, x: number, y: number, eraId: HexEraId, layerId: HexLayerId) => {
      ctx.save();
      ctx.translate(x, y);
      if (siteId === 'hegra' && (eraId === 'saudi_states' || eraId === 'modern_kingdom' || layerId === 'rail1908')) {
        // 1908 Hijaz stone station arches
        ctx.fillStyle = '#3b2b24';
        ctx.strokeStyle = '#e08463';
        ctx.lineWidth = 1.2;
        roundRectPath(ctx, -11, -8, 22, 13, 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f2cf8d';
        ctx.fillRect(-7, -3, 4, 6);
        ctx.fillRect(3, -3, 4, 6);
      } else if (siteId === 'hegra' || siteId === 'petra') {
        // Nabataean stepped rock-cut tomb facade
        ctx.fillStyle = siteId === 'petra' ? '#6d453a' : '#7b4d34';
        ctx.strokeStyle = '#f2cf8d';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(-9, 6);
        ctx.lineTo(-9, -6);
        ctx.lineTo(-5, -6);
        ctx.lineTo(-5, -9);
        ctx.lineTo(5, -9);
        ctx.lineTo(5, -6);
        ctx.lineTo(9, -6);
        ctx.lineTo(9, 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#120d0b';
        ctx.fillRect(-2.5, -1, 5, 7);
      } else if (siteId === 'faw') {
        // Fortified Kindah market citadel
        ctx.fillStyle = '#5c4b32';
        ctx.strokeStyle = '#e8c47c';
        ctx.lineWidth = 1.1;
        ctx.fillRect(-10, -5, 20, 11);
        ctx.strokeRect(-10, -5, 20, 11);
        ctx.fillRect(-10, -9, 5, 4);
        ctx.fillRect(5, -9, 5, 4);
        ctx.fillStyle = '#2e9e74';
        ctx.fillRect(-2.5, 0, 5, 6);
      } else {
        // Bir Hima stone well + petroglyph monolith
        ctx.fillStyle = '#193842';
        ctx.strokeStyle = '#d8ab62';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(0, 2, 9, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#38c6bd';
        ctx.beginPath();
        ctx.ellipse(0, 2, 5.5, 2.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    const drawDistanceChip = (x: number, y: number, text: string) => {
      ctx.save();
      ctx.font = '600 10.5px "IBM Plex Sans Arabic", sans-serif';
      const w = ctx.measureText(text).width + 14;
      const h = 20;
      ctx.fillStyle = 'rgba(10, 15, 22, 0.90)';
      ctx.strokeStyle = 'rgba(216, 171, 98, 0.58)';
      ctx.lineWidth = 1;
      roundRectPath(ctx, x - w / 2, y - h / 2, w, h, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f2cf8d';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x, y + 0.5);
      ctx.restore();
    };

    const drawOverlays = (eraId: HexEraId, zoomRatio: number) => {
      const layer = activeLayerRef.current;
      const pHima = latLonToWorld(HEX_SITES.hima.lat, HEX_SITES.hima.lon);
      const pFaw = latLonToWorld(HEX_SITES.faw.lat, HEX_SITES.faw.lon);
      const pHegra = latLonToWorld(HEX_SITES.hegra.lat, HEX_SITES.hegra.lon);
      const pPetra = latLonToWorld(HEX_SITES.petra.lat, HEX_SITES.petra.lon);
      const pTabuk = latLonToWorld(28.38, 36.57);
      const pMadinah = latLonToWorld(24.47, 39.61);
      const pMakkah = latLonToWorld(21.42, 39.83);
      const pMaan = latLonToWorld(30.19, 35.73);
      const pJubbah = latLonToWorld(28.01, 40.94);

      if (layer === 'water' || layer === 'caravans') {
        ctx.save();
        ctx.globalAlpha = layer === 'water' ? 0.94 : 0.36;
        ctx.strokeStyle = '#38c6bd';
        ctx.lineCap = 'round';
        ctx.shadowColor = 'rgba(56, 198, 189, 0.72)';
        ctx.shadowBlur = 12;

        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(pHima.x - 45, pHima.y + 38);
        ctx.quadraticCurveTo(pHima.x, pHima.y, pFaw.x, pFaw.y);
        ctx.quadraticCurveTo(pFaw.x + 85, pFaw.y - 30, pFaw.x + 150, pFaw.y - 52);
        ctx.stroke();

        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(pHegra.x - 42, pHegra.y + 58);
        ctx.quadraticCurveTo(pHegra.x, pHegra.y, pPetra.x, pPetra.y);
        ctx.stroke();

        // Prehistoric Paleolakes & Ancient Wadi al-Rummah–al-Batin River System
        if (eraId === 'prehistoric' && layer === 'water') {
          const pRummah1 = latLonToWorld(25.8, 41.2);
          const pRummah2 = latLonToWorld(26.4, 43.9);
          const pRummah3 = latLonToWorld(28.4, 46.0);
          const pRummah4 = latLonToWorld(30.0, 47.7);
          ctx.lineWidth = 3.4;
          ctx.beginPath();
          ctx.moveTo(pRummah1.x, pRummah1.y);
          ctx.quadraticCurveTo(pRummah2.x, pRummah2.y, pRummah3.x, pRummah3.y);
          ctx.lineTo(pRummah4.x, pRummah4.y);
          ctx.stroke();

          const paleolakes = [
            {p: pJubbah, rx: 32, ry: 20, label: 'بحيرة جُبّة القديمة'},
            {p: latLonToWorld(27.63, 38.55), rx: 24, ry: 16, label: 'بحيرة تيماء'},
            {p: latLonToWorld(18.9, 46.8), rx: 36, ry: 20, label: 'بحيرة مندّفن'},
            {p: pFaw, rx: 28, ry: 18, label: ''}
          ];
          paleolakes.forEach((lk) => {
            ctx.fillStyle = 'rgba(56, 198, 189, 0.34)';
            ctx.strokeStyle = 'rgba(130, 232, 224, 0.72)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.ellipse(lk.p.x, lk.p.y, lk.rx, lk.ry, -0.25, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            if (lk.label) drawDistanceChip(lk.p.x, lk.p.y - lk.ry - 10, lk.label);
          });
          drawDistanceChip((pRummah2.x + pRummah3.x) * 0.5, (pRummah2.y + pRummah3.y) * 0.5 - 12, 'وادي الرمة القديم');
        } else {
          const basins = [pHima, pFaw, pHegra, pPetra];
          basins.forEach((p) => {
            ctx.fillStyle = 'rgba(56, 198, 189, 0.22)';
            ctx.beginPath();
            ctx.arc(p.x, p.y, 34, 0, Math.PI * 2);
            ctx.fill();
          });
        }
        ctx.restore();
      }

      if (layer === 'caravans') {
        const liveRoutes = routesRef.current;
        if (liveRoutes?.segments?.length) {
          ctx.save();
          ctx.strokeStyle = 'rgba(216, 171, 98, 0.38)';
          ctx.lineWidth = 1.5;
          for (const seg of liveRoutes.segments) {
            if (seg.coordinates.length < 2) continue;
            ctx.beginPath();
            seg.coordinates.forEach(([lon, lat], idx) => {
              const pt = latLonToWorld(lat, lon);
              if (idx === 0) ctx.moveTo(pt.x, pt.y);
              else ctx.lineTo(pt.x, pt.y);
            });
            ctx.stroke();
          }
          ctx.restore();
        }

        if (eraId === 'prophetic_rashidun' || eraId === 'islamic_eras') {
          // Era-accurate Islamic Hajj Corridors: Syrian Hajj road + Darb Zubaydah (Kufa -> Fayd -> Rabadhah -> Makkah) + Yemeni road
          const pKufa = latLonToWorld(30.6, 44.3);
          const pRafha = latLonToWorld(29.38, 43.55);
          const pFayd = latLonToWorld(27.12, 42.52);
          const pRabadhah = latLonToWorld(24.63, 41.3);
          ctx.save();
          ctx.strokeStyle = '#6fb8ef';
          ctx.lineWidth = 3.1;
          ctx.setLineDash([8, 6]);
          ctx.shadowColor = 'rgba(95, 168, 224, 0.72)';
          ctx.shadowBlur = 12;

          // Syrian Hajj Corridor
          ctx.beginPath();
          ctx.moveTo(pMaan.x, pMaan.y - 36);
          ctx.lineTo(pMaan.x, pMaan.y);
          ctx.lineTo(pTabuk.x, pTabuk.y);
          ctx.lineTo(pHegra.x, pHegra.y);
          ctx.lineTo(pMadinah.x, pMadinah.y);
          ctx.lineTo(pMakkah.x, pMakkah.y);
          ctx.stroke();

          // Darb Zubaydah (Kufa -> Makkah)
          ctx.strokeStyle = '#7ad9c3';
          ctx.beginPath();
          ctx.moveTo(pKufa.x, pKufa.y);
          ctx.lineTo(pRafha.x, pRafha.y);
          ctx.lineTo(pFayd.x, pFayd.y);
          ctx.lineTo(pRabadhah.x, pRabadhah.y);
          ctx.lineTo(pMakkah.x, pMakkah.y);
          ctx.stroke();

          // Yemeni Hajj Corridor
          ctx.strokeStyle = '#6fb8ef';
          ctx.beginPath();
          ctx.moveTo(pHima.x, pHima.y);
          ctx.quadraticCurveTo(pHima.x - 95, pHima.y - 105, pMakkah.x, pMakkah.y);
          ctx.stroke();
          ctx.setLineDash([]);

          drawDistanceChip((pFayd.x + pRabadhah.x) * 0.5 + 34, (pFayd.y + pRabadhah.y) * 0.5, 'درب زبيدة');
          if (zoomRatio >= 1.25) {
            drawDistanceChip(
              (pTabuk.x + pHegra.x) * 0.5 - 38,
              (pTabuk.y + pHegra.y) * 0.5,
              `درب الحج الشامي · ${HEX_CORRIDOR_DISTANCES.tabukToHegra} km`
            );
          }
          ctx.restore();
        } else {
          // Classical Incense Corridor (Hima -> Faw -> Hegra -> Petra)
          ctx.save();
          ctx.strokeStyle = '#f2cf8d';
          ctx.lineWidth = 3.2;
          ctx.setLineDash([9, 8]);
          ctx.shadowColor = 'rgba(216, 171, 98, 0.75)';
          ctx.shadowBlur = 12;

          ctx.beginPath();
          ctx.moveTo(pHima.x, pHima.y);
          ctx.quadraticCurveTo((pHima.x + pFaw.x) * 0.5 + 18, (pHima.y + pFaw.y) * 0.5, pFaw.x, pFaw.y);
          ctx.quadraticCurveTo((pFaw.x + pHegra.x) * 0.5 - 32, (pFaw.y + pHegra.y) * 0.5 + 24, pHegra.x, pHegra.y);
          ctx.quadraticCurveTo((pHegra.x + pPetra.x) * 0.5 - 12, (pHegra.y + pPetra.y) * 0.5, pPetra.x, pPetra.y);
          ctx.stroke();
          ctx.setLineDash([]);

          if (zoomRatio >= 1.32) {
            drawDistanceChip(
              (pHima.x + pFaw.x) * 0.5 + 36,
              (pHima.y + pFaw.y) * 0.5,
              `${HEX_CORRIDOR_DISTANCES.himaToFaw} km`
            );
            drawDistanceChip(
              (pFaw.x + pHegra.x) * 0.5 - 18,
              (pFaw.y + pHegra.y) * 0.5 + 14,
              `${HEX_CORRIDOR_DISTANCES.fawToHegra.toLocaleString('en-US')} km`
            );
            drawDistanceChip(
              (pHegra.x + pPetra.x) * 0.5 + 34,
              (pHegra.y + pPetra.y) * 0.5 - 4,
              `${HEX_CORRIDOR_DISTANCES.hegraToPetra} km`
            );
          }
          ctx.restore();
        }
      }

      if (layer === 'rail1908') {
        if (eraId === 'modern_kingdom') {
          // Modern Kingdom Energy & National Corridors: Tapline + Jeddah-Riyadh-Dammam Axis
          const pDhahran = latLonToWorld(26.29, 50.14);
          const pQaisumah = latLonToWorld(28.31, 46.13);
          const pRafha = latLonToWorld(29.63, 43.49);
          const pArar = latLonToWorld(30.98, 41.02);
          const pTuraif = latLonToWorld(31.68, 38.66);
          const pRiyadh = latLonToWorld(24.71, 46.67);
          const pJeddah = latLonToWorld(21.49, 39.19);
          ctx.save();
          // Tapline corridor
          ctx.strokeStyle = 'rgba(10, 14, 20, 0.82)';
          ctx.lineWidth = 6.0;
          ctx.beginPath();
          ctx.moveTo(pDhahran.x, pDhahran.y);
          ctx.lineTo(pQaisumah.x, pQaisumah.y);
          ctx.lineTo(pRafha.x, pRafha.y);
          ctx.lineTo(pArar.x, pArar.y);
          ctx.lineTo(pTuraif.x, pTuraif.y);
          ctx.stroke();
          ctx.strokeStyle = '#4ad2c5';
          ctx.lineWidth = 2.8;
          ctx.shadowColor = 'rgba(74, 210, 197, 0.72)';
          ctx.shadowBlur = 10;
          ctx.stroke();

          // East-West Modern Axis (Dammam -> Riyadh -> Jeddah)
          ctx.beginPath();
          ctx.moveTo(pDhahran.x, pDhahran.y);
          ctx.lineTo(pRiyadh.x, pRiyadh.y);
          ctx.lineTo(pJeddah.x, pJeddah.y);
          ctx.strokeStyle = '#f2cf8d';
          ctx.lineWidth = 2.6;
          ctx.setLineDash([7, 5]);
          ctx.shadowColor = 'rgba(242, 207, 141, 0.65)';
          ctx.stroke();
          ctx.setLineDash([]);

          [
            {p: pDhahran, label: 'الظهران', dx: 42, dy: -6},
            {p: pArar, label: 'عرعر', dx: 36, dy: -12},
            {p: pRiyadh, label: 'الرياض', dx: 42, dy: 12},
            {p: pJeddah, label: 'جدة', dx: -36, dy: 4}
          ].forEach((st) => {
            ctx.fillStyle = '#4ad2c5';
            ctx.beginPath();
            ctx.arc(st.p.x, st.p.y, 4.8, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#f5efe3';
            ctx.lineWidth = 1.4;
            ctx.stroke();
            drawDistanceChip(st.p.x + st.dx, st.p.y + st.dy, st.label);
          });
          drawDistanceChip((pQaisumah.x + pRafha.x) * 0.5 + 10, (pQaisumah.y + pRafha.y) * 0.5 - 16, 'خط التابلاين');
          ctx.restore();
        } else {
          const pNorth = latLonToWorld(31.7, 36.0);
          ctx.save();
          // Dark railway bed + metallic cross-ties (inspired by illustrated railway lines)
          ctx.strokeStyle = 'rgba(10, 14, 20, 0.88)';
          ctx.lineWidth = 6.5;
          ctx.beginPath();
          ctx.moveTo(pNorth.x, pNorth.y);
          ctx.lineTo(pMaan.x, pMaan.y);
          ctx.lineTo(pTabuk.x, pTabuk.y);
          ctx.lineTo(pHegra.x, pHegra.y);
          ctx.lineTo(pMadinah.x, pMadinah.y);
          ctx.stroke();

          ctx.strokeStyle = '#e08463';
          ctx.lineWidth = 3.0;
          ctx.setLineDash([4, 5]);
          ctx.shadowColor = 'rgba(212, 106, 76, 0.72)';
          ctx.shadowBlur = 10;
          ctx.stroke();
          ctx.setLineDash([]);

          [
            {p: pMaan, label: 'معان · ١٩٠٨', dx: 56, dy: -6},
            {p: pTabuk, label: 'تبوك · ١٩٠٨', dx: -56, dy: 4},
            {p: pMadinah, label: 'المدينة المنورة · ١٩٠٨', dx: 76, dy: 4}
          ].forEach((st) => {
            ctx.fillStyle = '#d46a4c';
            ctx.beginPath();
            ctx.arc(st.p.x, st.p.y, 5.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#f5efe3';
            ctx.lineWidth = 1.5;
            ctx.stroke();
            drawDistanceChip(st.p.x + st.dx, st.p.y + st.dy, st.label);
          });
          ctx.restore();
        }
      }
    };

    const drawSemanticWaypoints = (eraId: HexEraId, alpha: number) => {
      if (alpha <= 0.04) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      for (const wp of HEX_SEMANTIC_WAYPOINTS) {
        const matchEra = eraId === 'all' || wp.eras.includes(eraId);
        if (!matchEra) continue;
        // Avoid duplicating rail station chips when rail1908 layer is active
        if (activeLayerRef.current === 'rail1908' && (wp.id === 'wp-tabuk' || wp.id === 'wp-madinah' || wp.id === 'wp-maan')) {
          continue;
        }
        const p = latLonToWorld(wp.lat, wp.lon);
        ctx.fillStyle = wp.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(8, 14, 22, 0.9)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.font = '600 10px "IBM Plex Sans Arabic", sans-serif';
        const tw = ctx.measureText(wp.name).width + 12;
        const th = 17;
        // Per-waypoint label placement to prevent overlaps (e.g. Tayma vs Hegra, Ma'an vs Petra)
        let cx = p.x;
        let cy = p.y + 16.5;
        if (wp.id === 'wp-tayma') {
          cx = p.x + tw * 0.38;
          cy = p.y - 16.5;
        } else if (wp.id === 'wp-maan') {
          cx = p.x + tw * 0.5 + 9;
          cy = p.y + 2;
        }
        if (wp.id === 'wp-tayma' || wp.id === 'wp-maan') {
          ctx.strokeStyle = 'rgba(245, 239, 227, 0.34)';
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(wp.id === 'wp-tayma' ? cx - tw * 0.22 : cx - tw * 0.5, cy);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(10, 15, 22, 0.88)';
        ctx.strokeStyle = 'rgba(245, 239, 227, 0.22)';
        ctx.lineWidth = 0.8;
        roundRectPath(ctx, cx - tw / 2, cy - th / 2, tw, th, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(245, 239, 227, 0.94)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(wp.name, cx, cy + 0.5);
      }
      ctx.restore();
    };

    const drawMicroStrata = (eraId: HexEraId, alpha: number) => {
      if (alpha <= 0.04) return;
      ctx.save();
      ctx.globalAlpha = alpha * 0.85;
      for (let i = 0; i < tiles.length; i++) {
        const t = tiles[i];
        if (!t.siteId && t.biome !== 'oasis') continue;
        ctx.strokeStyle = eraId === 'saudi_states' || eraId === 'modern_kingdom' ? 'rgba(224, 132, 99, 0.52)' : 'rgba(56, 198, 189, 0.48)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(t.x, t.y, HEX_R * 0.56, 0, Math.PI * 2);
        ctx.stroke();
        if (eraId === 'all' || eraId === 'prehistoric' || eraId === 'early_kingdoms') {
          ctx.strokeStyle = 'rgba(242, 207, 141, 0.48)';
          ctx.lineWidth = 1;
          for (let k = 0; k < 3; k++) {
            const ang = (k * Math.PI * 2) / 3 + 0.4;
            ctx.beginPath();
            ctx.moveTo(t.x + Math.cos(ang) * (HEX_R * 0.66), t.y + Math.sin(ang) * (HEX_R * 0.66));
            ctx.lineTo(t.x + Math.cos(ang) * (HEX_R * 0.78), t.y + Math.sin(ang) * (HEX_R * 0.78));
            ctx.stroke();
          }
        }
        ctx.fillStyle = 'rgba(245, 239, 227, 0.48)';
        ctx.font = '500 6.5px "IBM Plex Sans Arabic", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${t.lat.toFixed(1)}°N`, t.x, t.y + HEX_R * 0.56);
      }
      ctx.restore();
    };

    const drawSiteLandmarksWorld = (eraId: HexEraId, layerId: HexLayerId) => {
      const selected = activeStopRef.current;
      const list = [HEX_SITES.petra, HEX_SITES.hegra, HEX_SITES.faw, HEX_SITES.hima];
      list.forEach((s) => {
        const p = latLonToWorld(s.lat, s.lon);
        const isSelected = selected === s.id;
        const temporalState = getSiteTemporalState(s, eraId);
        const isActive = temporalState === 'active';

        ctx.save();
        ctx.globalAlpha = isActive || isSelected ? 1 : temporalState === 'future' ? 0.76 : 0.80;
        if (temporalState !== 'future' || isSelected) {
          drawSiteArchitecture(s.id, p.x, p.y, eraId, layerId);
        } else {
          ctx.fillStyle = 'rgba(14, 20, 30, 0.72)';
          ctx.strokeStyle = 'rgba(226, 218, 206, 0.78)';
          ctx.lineWidth = 1.4;
          ctx.setLineDash([2.5, 2.5]);
          ctx.beginPath();
          ctx.arc(p.x, p.y, 7.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.setLineDash([]);
        }
        if (isSelected) {
          ctx.strokeStyle = 'rgba(242, 207, 141, 0.90)';
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 16, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      });
    };

    const drawSiteBadgesScreenSpace = (
      vw: number,
      vh: number,
      cam: {x: number; y: number; zoom: number},
      eraId: HexEraId,
      zoomRatio: number
    ) => {
      const selected = activeStopRef.current;
      const eraDef = HEX_ERAS.find((e) => e.id === eraId);
      const expandAlpha = smoothAlpha(zoomRatio, 1.72, 2.05);
      const list = [HEX_SITES.petra, HEX_SITES.hegra, HEX_SITES.faw, HEX_SITES.hima];
      const collapseToDots = zoomRatio < 0.72;
      list.forEach((s) => {
        const wp = latLonToWorld(s.lat, s.lon);
        const sx = (wp.x - cam.x) * cam.zoom + vw * 0.5;
        const sy = (wp.y - cam.y) * cam.zoom + vh * 0.5;
        if (sx < -120 || sx > vw + 120 || sy < -80 || sy > vh + 80) return;

        const isSelected = selected === s.id;
        const temporalState = getSiteTemporalState(s, eraId);
        const isActive = temporalState === 'active';

        // ADR-016 §2.8: Collapse Arabia badges to quiet luminous dots in Continental/Global view
        if (collapseToDots && !isSelected) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(sx, sy, 3.6, 0, Math.PI * 2);
          ctx.fillStyle = s.pillColor;
          ctx.fill();
          ctx.strokeStyle = 'rgba(8, 14, 22, 0.90)';
          ctx.lineWidth = 1.1;
          ctx.stroke();
          ctx.restore();
          return;
        }

        ctx.save();
        ctx.globalAlpha = isActive || isSelected ? 1 : temporalState === 'future' ? 0.80 : 0.88;

        const pillLabel = s.eraPills[eraId] || s.pill;
        const metaText = `${s.strata.length} طبقات · ${s.unesco} · ~${s.elevationM} m`;
        ctx.font = '700 12.2px "IBM Plex Sans Arabic", sans-serif';
        const nameW = ctx.measureText(s.name).width;
        ctx.font = '700 10px "IBM Plex Sans Arabic", sans-serif';
        const pillW = ctx.measureText(pillLabel).width + 15;
        const row1W = nameW + pillW + 26;
        ctx.font = '500 9.4px "IBM Plex Sans Arabic", sans-serif';
        const metaW = expandAlpha > 0.05 ? ctx.measureText(metaText).width + 22 : 0;
        const totalW = Math.max(row1W, row1W + (Math.max(row1W, metaW) - row1W) * expandAlpha);
        const row1H = 26;
        const h = row1H + expandAlpha * 18;
        const bx = sx;
        const by = sy - 28 - expandAlpha * 9;

        // Subtle vertical anchor tick connecting badge to site hex
        ctx.strokeStyle = isSelected ? 'rgba(242, 207, 141, 0.85)' : 'rgba(245, 239, 227, 0.36)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(sx, sy - 7);
        ctx.lineTo(bx, by + h / 2);
        ctx.stroke();

        ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 3;
        ctx.fillStyle = isSelected
          ? 'rgba(22, 28, 38, 0.97)'
          : temporalState === 'future'
            ? 'rgba(16, 22, 32, 0.94)'
            : 'rgba(11, 16, 24, 0.94)';
        const isHoveredSite =
          hoveredInteractiveRef.current?.type === 'site' && hoveredInteractiveRef.current.id === s.id;
        ctx.strokeStyle = isSelected || isHoveredSite
          ? '#f2cf8d'
          : isActive && eraId !== 'all' && eraDef
            ? eraDef.color
            : temporalState === 'future'
              ? 'rgba(214, 204, 190, 0.50)'
              : 'rgba(216, 171, 98, 0.52)';
        ctx.lineWidth = isSelected ? 1.8 : isHoveredSite ? 1.65 : 1.15;
        roundRectPath(ctx, bx - totalW / 2, by - h / 2, totalW, h, 12);
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.stroke();

        const topRowY = by - h / 2 + row1H / 2;
        ctx.fillStyle =
          temporalState === 'active'
            ? s.pillColor
            : temporalState === 'future'
              ? 'rgba(214, 204, 190, 0.22)'
              : 'rgba(216, 171, 98, 0.28)';
        roundRectPath(ctx, bx - totalW / 2 + 3.5, by - h / 2 + 3.5, pillW, row1H - 7, 9);
        ctx.fill();

        ctx.fillStyle =
          temporalState === 'active'
            ? '#0a0e14'
            : temporalState === 'future'
              ? '#f2ebe0'
              : '#f5e2ba';
        ctx.font = '700 10px "IBM Plex Sans Arabic", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pillLabel, bx - totalW / 2 + 3.5 + pillW / 2, topRowY + 0.5);

        ctx.fillStyle = temporalState === 'future' ? '#ede6da' : '#f5efe3';
        ctx.font = '700 12.2px "IBM Plex Sans Arabic", sans-serif';
        ctx.fillText(s.name, bx + totalW / 2 - nameW / 2 - 11, topRowY + 0.5);

        if (expandAlpha > 0.08) {
          ctx.save();
          ctx.globalAlpha *= expandAlpha;
          ctx.strokeStyle = 'rgba(245, 239, 227, 0.14)';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(bx - totalW / 2 + 9, by - h / 2 + row1H + 0.5);
          ctx.lineTo(bx + totalW / 2 - 9, by - h / 2 + row1H + 0.5);
          ctx.stroke();
          ctx.fillStyle = 'rgba(232, 221, 200, 0.90)';
          ctx.font = '500 9.4px "IBM Plex Sans Arabic", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(metaText, bx, by + h / 2 - 9);
          ctx.restore();
        }
        ctx.restore();
      });

      // Regional hubs (visible >= 0.72x) + Major Saudi cities (visible >= 1.28x or when selected)
      for (const hub of SAUDI_ANCHOR_SITES) {
        const isSelectedHub = selected === hub.id;
        if (collapseToDots && !isSelectedHub) continue;
        const eraMatch = eraId === 'all' || hub.activeEras.includes(eraId);
        if (hub.badgeTier === 'city' && zoomRatio < 1.28 && !isSelectedHub) continue;
        if (!eraMatch && !isSelectedHub) continue;
        const wp = latLonToWorld(hub.lat, hub.lon);
        const sx = (wp.x - cam.x) * cam.zoom + vw * 0.5;
        const sy = (wp.y - cam.y) * cam.zoom + vh * 0.5;
        if (sx < -90 || sx > vw + 90 || sy < -50 || sy > vh + 50) continue;
        ctx.save();
        ctx.font = '600 10.6px "IBM Plex Sans Arabic", sans-serif';
        const tw = ctx.measureText(hub.name).width;
        const pw = tw + 26;
        const ph = 21;
        const by = sy - 19;
        // Anchor pin + subtle connecting tick to exact hex coordinate
        ctx.strokeStyle = isSelectedHub ? 'rgba(242, 207, 141, 0.85)' : 'rgba(245, 239, 227, 0.34)';
        ctx.lineWidth = isSelectedHub ? 1.3 : 1;
        ctx.beginPath();
        ctx.moveTo(sx, sy - 3.5);
        ctx.lineTo(sx, by + ph * 0.5);
        ctx.stroke();
        ctx.fillStyle = hub.pillColor;
        ctx.beginPath();
        ctx.arc(sx, sy, isSelectedHub ? 3.4 : 2.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(8, 14, 22, 0.92)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
        const isHoveredHub =
          hoveredInteractiveRef.current?.type === 'regional' && hoveredInteractiveRef.current.id === hub.id;
        // Pill body
        ctx.fillStyle = isSelectedHub || isHoveredHub ? 'rgba(20, 27, 39, 0.97)' : 'rgba(10, 15, 23, 0.90)';
        ctx.strokeStyle = isSelectedHub || isHoveredHub ? '#f2cf8d' : 'rgba(216, 171, 98, 0.44)';
        ctx.lineWidth = isSelectedHub ? 1.75 : isHoveredHub ? 1.55 : 1;
        roundRectPath(ctx, sx - pw * 0.5, by - ph * 0.5, pw, ph, 10.5);
        ctx.fill();
        ctx.stroke();
        // Right-aligned colored dot (RTL) + balanced centered label
        ctx.fillStyle = hub.pillColor;
        ctx.beginPath();
        ctx.arc(sx + pw * 0.5 - 9.5, by, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f4eee2';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(hub.name, sx - 5.5, by + 0.5);
        ctx.restore();
      }
    };

    const drawHexClusters = (zoom: number, zoomRatio: number) => {
      const list = clustersRef.current;
      const selKey = selectedClusterRef.current?.key ?? null;
      const crackedKey = crackedClusterKeyRef.current;
      if (!list.length) return;
      // ADR-016 §2.5: Exact inscribed Aperture-7 geometry inside parent HEX_R
      const subR = HEX_R * 0.285;
      const childScreenDiam = subR * 2 * zoom;
      ctx.save();
      for (let i = 0; i < list.length; i++) {
        const cl = list[i];
        if (cl.tile.siteId && cl.counts.total === 1) continue;
        const style = KNOWLEDGE_KIND_STYLE[cl.dominantKind];
        const isSel = cl.key === selKey;
        const isDense = cl.counts.total >= 3;
        const canSplit = isDense && (childScreenDiam >= 24 || (cl.key === crackedKey && childScreenDiam >= 16));

        if (canSplit) {
          const ringDist = subR * 1.732;
          const offsets: [number, number][] = [[0, 0]];
          for (let k = 0; k < 6; k++) {
            const ang = (Math.PI / 180) * (60 * k);
            offsets.push([Math.cos(ang) * ringDist, Math.sin(ang) * ringDist]);
          }
          const slots = Math.min(7, cl.items.length);
          for (let sIdx = 0; sIdx < 7; sIdx++) {
            const [ox, oy] = offsets[sIdx];
            const sx = cl.x + ox;
            const sy = cl.y + oy;
            const item = cl.items[sIdx];
            const iStyle = item ? KNOWLEDGE_KIND_STYLE[item.kind] : style;
            traceHex(ctx, sx, sy, subR - 0.35);
            ctx.fillStyle = item
              ? isSel
                ? 'rgba(26, 33, 46, 0.94)'
                : 'rgba(11, 16, 25, 0.86)'
              : 'rgba(11, 16, 25, 0.36)';
            ctx.fill();
            ctx.strokeStyle = item ? iStyle.border : 'rgba(245, 239, 227, 0.16)';
            ctx.lineWidth = isSel && item ? 1.1 : 0.75;
            ctx.stroke();
            if (item) {
              ctx.fillStyle = iStyle.color;
              ctx.beginPath();
              ctx.arc(sx, sy, 1.55, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          if (cl.counts.total > slots) {
            ctx.save();
            ctx.direction = 'ltr';
            ctx.fillStyle = '#f5efe3';
            ctx.font = '700 5.4px "IBM Plex Sans Arabic", sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(`+${cl.counts.total - slots}`, cl.x, cl.y + subR * 0.65);
            ctx.restore();
          }
        } else if (cl.isMulti && zoomRatio < 1.24 && !isSel) {
          const isHoveredCl =
            hoveredInteractiveRef.current?.type === 'cluster' && hoveredInteractiveRef.current.id === cl.key;
          // Macro panorama (1.0x): calm luminous density dots without numeric speckle
          const glowR = Math.min(7.5, 3.8 + Math.log2(cl.counts.total) * 1.05) + (isHoveredCl ? 2.4 : 0);
          ctx.fillStyle = isHoveredCl ? 'rgba(242, 207, 141, 0.34)' : `${style.color}2e`;
          ctx.beginPath();
          ctx.arc(cl.x, cl.y, glowR, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = style.color;
          ctx.beginPath();
          ctx.arc(cl.x, cl.y, Math.min(3.5, 2.2 + Math.log2(cl.counts.total) * 0.42) + (isHoveredCl ? 0.7 : 0), 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = isHoveredCl ? '#f2cf8d' : 'rgba(8, 14, 22, 0.85)';
          ctx.lineWidth = isHoveredCl ? 1.4 : 0.8;
          ctx.stroke();
        } else if (cl.isMulti) {
          // Guardrail: Min Hit-Target (< 24px) -> Crack-on-Zoom internal facet hint + compact count
          const rad = Math.min(HEX_R * 0.82, 5.8 + Math.log2(cl.counts.total) * 1.15);
          if (isDense) {
            ctx.strokeStyle = 'rgba(242, 207, 141, 0.30)';
            ctx.lineWidth = 0.55;
            for (let k = 0; k < 3; k++) {
              const ang = (Math.PI / 180) * (60 * k - 30);
              ctx.beginPath();
              ctx.moveTo(cl.x - Math.cos(ang) * (HEX_R * 0.72), cl.y - Math.sin(ang) * (HEX_R * 0.72));
              ctx.lineTo(cl.x + Math.cos(ang) * (HEX_R * 0.72), cl.y + Math.sin(ang) * (HEX_R * 0.72));
              ctx.stroke();
            }
          }
          traceHex(ctx, cl.x, cl.y, rad);
          ctx.fillStyle = isSel ? 'rgba(24, 30, 42, 0.96)' : 'rgba(11, 16, 24, 0.88)';
          ctx.fill();
          ctx.strokeStyle = isSel ? '#f2cf8d' : style.border;
          ctx.lineWidth = isSel ? 1.6 : 1.1;
          ctx.stroke();

          ctx.save();
          ctx.direction = 'ltr';
          ctx.fillStyle = style.color;
          ctx.font = '700 6.8px "IBM Plex Sans Arabic", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(cl.counts.total > 99 ? '99+' : String(cl.counts.total), cl.x, cl.y + 0.4);
          ctx.restore();
        } else {
          ctx.fillStyle = style.color;
          ctx.beginPath();
          ctx.arc(cl.x, cl.y, isSel ? 3.8 : 2.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = isSel ? '#ffffff' : 'rgba(8, 14, 22, 0.92)';
          ctx.lineWidth = isSel ? 1.4 : 0.9;
          ctx.stroke();
        }
      }
      ctx.restore();
    };

    const drawClusterLabelsScreenSpace = (
      vw: number,
      vh: number,
      cam: {x: number; y: number; zoom: number},
      zoomTierId: HexZoomTierId
    ) => {
      const list = clustersRef.current;
      if (!list.length) {
        return {placed: [], suppressedCount: 0, overlapCount: 0};
      }
      const toScr = (wx: number, wy: number) => ({
        x: (wx - cam.x) * cam.zoom + vw * 0.5,
        y: (wy - cam.y) * cam.zoom + vh * 0.5
      });

      // Reserve screen-space hero & visible Saudi city anchor badge bounding boxes as immovable obstacles
      const obstacles: ScreenBox[] = [];
      for (const s of HEX_HERO_SITE_LIST) {
        const wp = latLonToWorld(s.lat, s.lon);
        const spPin = toScr(wp.x, wp.y);
        obstacles.push({
          x1: spPin.x - 98,
          y1: spPin.y - 52,
          x2: spPin.x + 98,
          y2: spPin.y - 6
        });
        obstacles.push({
          x1: spPin.x - 22,
          y1: spPin.y - 22,
          x2: spPin.x + 22,
          y2: spPin.y + 22
        });
      }
      const curEraForObs = activeEraRef.current;
      const obsZoomRatio = cam.zoom / Math.max(0.45, fitZoomRef.current);
      const selStopForObs = activeStopRef.current;
      for (const hub of SAUDI_ANCHOR_SITES) {
        const isSel = selStopForObs === hub.id;
        if (hub.badgeTier === 'city' && obsZoomRatio < 1.28 && !isSel) continue;
        if (curEraForObs !== 'all' && !hub.activeEras.includes(curEraForObs) && !isSel) continue;
        const wp = latLonToWorld(hub.lat, hub.lon);
        const spPin = toScr(wp.x, wp.y);
        const isExpandedBanner = obsZoomRatio >= 1.65;
        obstacles.push({
          x1: spPin.x - (isExpandedBanner ? 104 : 68),
          y1: spPin.y - (isExpandedBanner ? 48 : 36),
          x2: spPin.x + (isExpandedBanner ? 104 : 68),
          y2: spPin.y + (isExpandedBanner ? 26 : 10)
        });
      }

      const isMacro = zoomTierId === 'macro';
      ctx.save();
      ctx.font = isMacro
        ? '500 9.4px "IBM Plex Sans Arabic", sans-serif'
        : '600 10.5px "IBM Plex Sans Arabic", sans-serif';
      const rawCandidates: LabelCandidate[] = [];
      const maxChars = isMacro ? 14 : 20;
      for (let i = 0; i < list.length; i++) {
        const cl = list[i];
        if (cl.tile.siteId && cl.counts.total === 1) continue;
        const sp = toScr(cl.x, cl.y);
        const shortLead = cl.leadItem.title.split(/\s*[—:–]\s*/)[0].trim() || cl.leadItem.title;
        const rawTitle =
          shortLead.length > maxChars ? `${shortLead.slice(0, maxChars - 1)}…` : shortLead;
        const text = cl.isMulti ? `${rawTitle} (+${cl.counts.total - 1})` : rawTitle;
        const w = Math.ceil(ctx.measureText(text).width) + (isMacro ? 12 : 14);
        rawCandidates.push({
          id: cl.key,
          text,
          sx: sp.x,
          sy: sp.y,
          width: w,
          height: isMacro ? 17 : 19,
          priority: cl.leadItem.priority + Math.min(22, cl.counts.total * 2),
          kind: cl.dominantKind,
          cluster: cl
        });
      }
      const candidates = isMacro
        ? rawCandidates.sort((a, b) => b.priority - a.priority).slice(0, 6)
        : rawCandidates;

      const rightSafeInset = vw > 960 && !cardCollapsedRef.current ? 344 : 0;
      const result = placeNonOverlappingLabels({
        candidates,
        obstacles,
        vw,
        vh,
        zoomTierId,
        rightSafeInset
      });

      const selKey = selectedClusterRef.current?.key ?? null;
      for (let i = 0; i < result.placed.length; i++) {
        const lbl = result.placed[i];
        const style = KNOWLEDGE_KIND_STYLE[lbl.kind];
        const isSel = lbl.cluster.key === selKey;
        ctx.strokeStyle = isSel ? 'rgba(242, 207, 141, 0.72)' : 'rgba(245, 239, 227, 0.22)';
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        ctx.moveTo(lbl.sx, lbl.sy);
        ctx.lineTo(lbl.cx, lbl.cy);
        ctx.stroke();

        ctx.fillStyle = isSel
          ? 'rgba(22, 29, 40, 0.96)'
          : isMacro
            ? 'rgba(10, 15, 22, 0.78)'
            : 'rgba(10, 15, 22, 0.88)';
        ctx.strokeStyle = isSel ? '#f2cf8d' : style.border;
        ctx.lineWidth = isSel ? 1.4 : 0.8;
        roundRectPath(ctx, lbl.cx - lbl.width / 2, lbl.cy - lbl.height / 2, lbl.width, lbl.height, 8.5);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isSel ? '#f2cf8d' : isMacro ? 'rgba(245, 239, 227, 0.84)' : 'rgba(245, 239, 227, 0.94)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(lbl.text, lbl.cx, lbl.cy + 0.5);
      }
      ctx.restore();
      return result;
    };

    let rafId = 0;
    let lastFrameTs = 0;
    const requestFrame = () => {
      if (!rafId) {
        rafId = requestAnimationFrame(render);
      }
    };
    scheduleRenderRef.current = requestFrame;
    const render = () => {
      const frameStart = performance.now();
      const dt = lastFrameTs > 0 ? Math.min(0.25, Math.max(0.008, (frameStart - lastFrameTs) / 1000)) : 1 / 60;
      lastFrameTs = frameStart;
      const cam = camRef.current;
      const {vw, vh, dpr} = viewportRef.current;
      const reducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
      const lerp = reducedMotion ? 1 : 1 - Math.exp(-7.8 * dt);
      cam.x += (cam.tx - cam.x) * lerp;
      cam.y += (cam.ty - cam.y) * lerp;
      cam.zoom += (cam.tz - cam.zoom) * lerp;
      if (Math.abs(cam.tx - cam.x) <= 0.35) cam.x = cam.tx;
      if (Math.abs(cam.ty - cam.y) <= 0.35) cam.y = cam.ty;
      if (Math.abs(cam.tz - cam.zoom) <= 0.002) cam.zoom = cam.tz;

      const eraId = activeEraRef.current;
      const layerId = activeLayerRef.current;
      const zoomRatio = cam.zoom / Math.max(0.45, fitZoomRef.current);
      const corridorAlpha = smoothAlpha(zoomRatio, 1.22, 1.52);
      const detailAlpha = smoothAlpha(zoomRatio, 1.85, 2.22);
      const curTier = getSemanticZoomTier(zoomRatio);
      if (
        curTier.id !== lastZoomUiRef.current.tierId ||
        Math.abs(zoomRatio - lastZoomUiRef.current.ratio) > 0.08
      ) {
        lastZoomUiRef.current = {ratio: zoomRatio, tierId: curTier.id};
        setZoomUi({ratio: zoomRatio, tierId: curTier.id});
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.fillStyle = '#080e16';
      ctx.fillRect(0, 0, vw, vh);

      ctx.save();
      ctx.translate(vw * 0.5, vh * 0.5);
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(-cam.x, -cam.y);

      // ADR-016 §2.5.ب: Viewport culling + Continuous LOD hex borders & biome glyphs
      const halfW = (vw * 0.5) / cam.zoom + HEX_R * 2.5;
      const halfH = (vh * 0.5) / cam.zoom + HEX_R * 2.5;
      const minWX = cam.x - halfW;
      const maxWX = cam.x + halfW;
      const minWY = cam.y - halfH;
      const maxWY = cam.y + halfH;
      const nowVp = performance.now();
      const prevVp = lastViewportSyncRef.current;
      if (
        prevVp.ts === 0 ||
        (nowVp - prevVp.ts > 220 &&
          (Math.abs(minWX - prevVp.minX) > 28 ||
            Math.abs(maxWX - prevVp.maxX) > 28 ||
            Math.abs(minWY - prevVp.minY) > 28 ||
            Math.abs(maxWY - prevVp.maxY) > 28))
      ) {
        lastViewportSyncRef.current = {minX: minWX, maxX: maxWX, minY: minWY, maxY: maxWY, ts: nowVp};
        setViewportWorld({minX: minWX, maxX: maxWX, minY: minWY, maxY: maxWY});
      }
      const borderAlpha = 0.05 + smoothAlpha(zoomRatio, 1.12, 2.35) * 0.50;
      const glyphAlpha = 0.30 + smoothAlpha(zoomRatio, 1.08, 2.15) * 0.70;
      const bevelAlpha = smoothAlpha(zoomRatio, 1.28, 2.15);
      const activeWl = activeWorldlineRef.current;
      const storyBeat = activeBeatRef.current;

      // ADR-016 §2.8: Full World Basemap + 3-Tier Viewport LOD Hex Grid + Natural Earth Pixel Sampling
      const owImg = oldWorldImgRef.current;
      const arImg = arabiaImgRef.current;
      const hasRealBasemap = Boolean(showRealBasemapRef.current && (owImg || arImg));
      if (hasRealBasemap) {
        ctx.save();
        if (owImg && owImg.complete && owImg.naturalWidth > 0) {
          ctx.drawImage(owImg, globalWorldBounds.x, globalWorldBounds.y, globalWorldBounds.w, globalWorldBounds.h);
        }
        if (arImg && arImg.complete && arImg.naturalWidth > 0 && zoomRatio >= 0.72) {
          const arAlpha = smoothAlpha(zoomRatio, 0.72, 1.05);
          ctx.globalAlpha = arAlpha;
          ctx.drawImage(arImg, 0, 0, WORLD_W, WORLD_H);
        }
        ctx.restore();
      }

      // 3-Tier Viewport LOD World Hex Mosaic sampled directly from Natural Earth
      const sampler = worldSamplerRef.current;
      if (sampler && (hasRealBasemap || zoomRatio < 0.72)) {
        const hexR = zoomRatio < 0.36 ? 126 : 48;
        const hexW = Math.sqrt(3) * hexR;
        const hexH = 1.5 * hexR;
        const skipInnerArabia = zoomRatio >= 0.72;
        const cStart = Math.max(Math.floor((Math.max(minWX, globalWorldBounds.x) - hexW) / hexW), Math.floor(globalWorldBounds.x / hexW));
        const cEnd = Math.min(Math.ceil((Math.min(maxWX, globalWorldBounds.maxX) + hexW) / hexW), Math.ceil(globalWorldBounds.maxX / hexW));
        const rStart = Math.max(Math.floor((Math.max(minWY, globalWorldBounds.y) - hexH) / hexH), Math.floor(globalWorldBounds.y / hexH));
        const rEnd = Math.min(Math.ceil((Math.min(maxWY, globalWorldBounds.maxY) + hexH) / hexH), Math.ceil(globalWorldBounds.maxY / hexH));
        const sData = sampler.data;
        const sW = sampler.w;
        const sH = sampler.h;
        const strokeAlpha = zoomRatio < 0.36 ? 0.22 : 0.16;
        const fillAlpha = hasRealBasemap ? (zoomRatio < 0.36 ? 0.44 : 0.34) : 0.88;
        ctx.save();
        ctx.lineWidth = Math.max(0.55, 0.85 / cam.zoom);
        ctx.strokeStyle = `rgba(10, 16, 24, ${strokeAlpha})`;
        for (let rr = rStart; rr <= rEnd; rr++) {
          const py = rr * hexH;
          if (py < globalWorldBounds.y || py > globalWorldBounds.maxY) continue;
          const syIdx = Math.max(0, Math.min(sH - 1, Math.floor(((py - globalWorldBounds.y) / globalWorldBounds.h) * sH)));
          const xOff = (rr & 1) !== 0 ? hexW * 0.5 : 0;
          for (let cc = cStart; cc <= cEnd; cc++) {
            const px = cc * hexW + xOff;
            if (px < globalWorldBounds.x || px > globalWorldBounds.maxX) continue;
            if (skipInnerArabia && px > 120 && px < WORLD_W - 120 && py > 100 && py < WORLD_H - 100) {
              continue;
            }
            const sxIdx = Math.max(0, Math.min(sW - 1, Math.floor(((px - globalWorldBounds.x) / globalWorldBounds.w) * sW)));
            const idx4 = (syIdx * sW + sxIdx) * 4;
            const cr = sData[idx4];
            const cg = sData[idx4 + 1];
            const cb = sData[idx4 + 2];
            traceHex(ctx, px, py, hexR + 0.6);
            ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${fillAlpha})`;
            ctx.fill();
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // High-detail Arabia Core Hex Grid (96x66) active when zoomed into Arabia (>= 0.72x) or when basemap is off
      const showArabiaDetailGrid = !hasRealBasemap || zoomRatio >= 0.72;
      const arabiaPresence = hasRealBasemap ? smoothAlpha(zoomRatio, 0.72, 0.98) : 1.0;
      // Semantic Zoom Cross-fade: crisp illustrated hexes at 1.0x, revealing real terrain smoothly on zoom-in
      const zoomFade = smoothAlpha(zoomRatio, 1.25, 2.55);
      const baseLandAlpha = hasRealBasemap ? (0.74 - zoomFade * 0.28) * arabiaPresence : 1.0;
      const baseSeaAlpha = hasRealBasemap ? (0.24 - zoomFade * 0.14) * arabiaPresence : 1.0;

      for (let i = 0; showArabiaDetailGrid && i < tiles.length; i++) {
        const t = tiles[i];
        if (t.x < minWX || t.x > maxWX || t.y < minWY || t.y > maxWY) continue;
        const st = HEX_BIOME_STYLE[t.biome];
        // Wide smoothstep perimeter feather so Arabia's fine hexes dissolve seamlessly into the world canvas
        let edgeFade = 1.0;
        if (hasRealBasemap) {
          const ux = Math.max(0.0, Math.min(1.0, Math.min(t.x, WORLD_W - t.x) / 210));
          const uy = Math.max(0.0, Math.min(1.0, Math.min(t.y, WORLD_H - t.y) / 170));
          const sx = ux * ux * (3 - 2 * ux);
          const sy = uy * uy * (3 - 2 * uy);
          edgeFade = sx * sy;
          if (edgeFade < 0.025) continue;
        }
        // Slight subpixel overlap (+0.35) removes dark macro grid gaps for a seamless painted relief map
        traceHex(ctx, t.x, t.y, HEX_R + 0.35);

        if (hasRealBasemap && t.biome === 'neighbor') {
          // Sample real Natural Earth color for neighboring lands (Egypt, Sudan, Levant, Iraq, Iran) — zero bare gaps
          if (sampler) {
            const sxIdx = Math.max(0, Math.min(sampler.w - 1, Math.floor(((t.x - globalWorldBounds.x) / globalWorldBounds.w) * sampler.w)));
            const syIdx = Math.max(0, Math.min(sampler.h - 1, Math.floor(((t.y - globalWorldBounds.y) / globalWorldBounds.h) * sampler.h)));
            const idx4 = (syIdx * sampler.w + sxIdx) * 4;
            ctx.fillStyle = `rgba(${sampler.data[idx4]}, ${sampler.data[idx4 + 1]}, ${sampler.data[idx4 + 2]}, ${(0.28 * edgeFade).toFixed(3)})`;
            ctx.fill();
          }
        } else {
          // Coastal bathymetry glow + subtle organic tile variation
          if (t.biome === 'sea' && t.isCoastal) {
            ctx.fillStyle = st.hi;
          } else if (t.seed > 0.68) {
            ctx.fillStyle = st.hi;
          } else if (t.seed < 0.28) {
            ctx.fillStyle = st.shade;
          } else {
            ctx.fillStyle = st.fill;
          }
          if (hasRealBasemap) {
            ctx.save();
            ctx.globalAlpha = (t.biome === 'sea' ? baseSeaAlpha : baseLandAlpha) * edgeFade;
            ctx.fill();
            ctx.restore();
          } else {
            ctx.fill();
          }
        }

        // Story-mode Spotlight Dimming OR Worldline Stage Dimming OR Era-aware Parchment wash
        if (storyBeat) {
          let nearStory = false;
          for (let si = 0; si < storyBeat.spotlightPoints.length; si++) {
            const sp = storyBeat.spotlightPoints[si];
            if (Math.hypot(t.lon - sp.lon, t.lat - sp.lat) < 2.25) {
              nearStory = true;
              break;
            }
          }
          if (!nearStory && storyBeat.bloom) {
            if (
              Math.hypot(t.lon - storyBeat.bloom.lon, t.lat - storyBeat.bloom.lat) <
              storyBeat.bloom.radiusDeg
            ) {
              nearStory = true;
            }
          }
          if (!nearStory && storyBeat.routePoints && storyBeat.routePoints.length >= 2) {
            for (let ri = 0; ri < storyBeat.routePoints.length; ri++) {
              const rp = storyBeat.routePoints[ri];
              if (Math.hypot(t.lon - rp.lon, t.lat - rp.lat) < 1.85) {
                nearStory = true;
                break;
              }
            }
          }
          if (!nearStory) {
            ctx.fillStyle = 'rgba(6, 10, 18, 0.50)';
            ctx.fill();
          }
        } else if (!activeWl) {
          const dimAlpha = eraDimAlpha(t, eraId) * edgeFade;
          if (dimAlpha > 0.01) {
            ctx.fillStyle = `rgba(24, 21, 18, ${dimAlpha.toFixed(3)})`;
            ctx.fill();
          } else if (
            eraId === 'prehistoric' &&
            (t.biome === 'plain' || t.biome === 'oasis' || t.biome === 'escarpment')
          ) {
            ctx.fillStyle =
              t.biome === 'oasis' ? 'rgba(56, 198, 189, 0.24)' : 'rgba(56, 198, 189, 0.12)';
            ctx.fill();
          } else if ((eraId === 'early_kingdoms' || eraId === 'late_antiquity') && t.biome === 'oasis') {
            ctx.fillStyle = 'rgba(216, 171, 98, 0.18)';
            ctx.fill();
          } else if ((eraId === 'prophetic_rashidun' || eraId === 'islamic_eras') && t.biome === 'sea') {
            ctx.fillStyle = 'rgba(95, 168, 224, 0.10)';
            ctx.fill();
          }
        }

        if (borderAlpha * edgeFade > 0.05) {
          ctx.save();
          ctx.globalAlpha = borderAlpha * edgeFade;
          traceHex(ctx, t.x, t.y, HEX_R);
          ctx.strokeStyle = st.stroke;
          ctx.lineWidth = zoomRatio > 1.8 ? 0.85 : 0.6;
          ctx.stroke();
          ctx.restore();
        }

        if (bevelAlpha * edgeFade > 0.05) {
          ctx.save();
          ctx.globalAlpha = bevelAlpha * edgeFade;
          drawHexBevel(t);
          ctx.restore();
        }

        const hillshadeAlpha = (0.38 + smoothAlpha(zoomRatio, 1.05, 2.15) * 0.62) * edgeFade;
        if (hillshadeAlpha > 0.04) {
          drawNWHillshade(t, hillshadeAlpha);
        }

        if (glyphAlpha * edgeFade > 0.05) {
          ctx.save();
          ctx.globalAlpha = glyphAlpha * edgeFade;
          drawBiomeGlyph(t);
          ctx.restore();
        }
      }

      // Unified full-canvas radial spotlight dim in Worldline mode (zero rectangular Arabia grid seam)
      if (!storyBeat && activeWl && activeWl.nodes.length > 0) {
        const wlCurIdx = Math.max(0, Math.min(activeWl.nodes.length - 1, activeWorldlineNodeIdxRef.current));
        const wlFocusPt = latLonToWorld(activeWl.nodes[wlCurIdx].lat, activeWl.nodes[wlCurIdx].lon);
        const spotR0 = activeWl.scope === 'continental' ? 240 : 140;
        const spotR1 = activeWl.scope === 'continental' ? 760 : 440;
        const wlGrad = ctx.createRadialGradient(wlFocusPt.x, wlFocusPt.y, spotR0, wlFocusPt.x, wlFocusPt.y, spotR1);
        wlGrad.addColorStop(0, 'rgba(8, 12, 20, 0.0)');
        wlGrad.addColorStop(0.55, 'rgba(8, 12, 20, 0.16)');
        wlGrad.addColorStop(1, 'rgba(8, 12, 20, 0.34)');
        ctx.save();
        ctx.fillStyle = wlGrad;
        ctx.fillRect(minWX - 80, minWY - 80, maxWX - minWX + 160, maxWY - minWY + 160);
        ctx.restore();
      }

      // Soft 4-edge world-space perimeter vignette (only when real Old-World basemap is off)
      if (!hasRealBasemap) {
        ctx.save();
        const edgePad = 115;
        const topEdgePad = 68;
        const gTop = ctx.createLinearGradient(0, -12, 0, topEdgePad);
        gTop.addColorStop(0, '#080e16');
        gTop.addColorStop(1, 'rgba(8, 14, 22, 0)');
        ctx.fillStyle = gTop;
        ctx.fillRect(-30, -30, WORLD_W + 60, topEdgePad + 30);
        const gBot = ctx.createLinearGradient(0, WORLD_H + 12, 0, WORLD_H - edgePad);
        gBot.addColorStop(0, '#080e16');
        gBot.addColorStop(1, 'rgba(8, 14, 22, 0)');
        ctx.fillStyle = gBot;
        ctx.fillRect(-30, WORLD_H - edgePad, WORLD_W + 60, edgePad + 30);
        const gLeft = ctx.createLinearGradient(-12, 0, edgePad, 0);
        gLeft.addColorStop(0, '#080e16');
        gLeft.addColorStop(1, 'rgba(8, 14, 22, 0)');
        ctx.fillStyle = gLeft;
        ctx.fillRect(-30, -30, edgePad + 30, WORLD_H + 60);
        const gRight = ctx.createLinearGradient(WORLD_W + 12, 0, WORLD_W - edgePad, 0);
        gRight.addColorStop(0, '#080e16');
        gRight.addColorStop(1, 'rgba(8, 14, 22, 0)');
        ctx.fillStyle = gRight;
        ctx.fillRect(WORLD_W - edgePad, -30, edgePad + 30, WORLD_H + 60);
        ctx.restore();
      }

      // Continental & World labels are rendered crisp in screen-space after ctx.restore()

      drawMicroStrata(eraId, detailAlpha);

      const ht = hoveredTileRef.current;
      if (ht) {
        traceHex(ctx, ht.x, ht.y, HEX_R - 0.5);
        ctx.strokeStyle = 'rgba(242, 207, 141, 0.90)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      // ADR-016 §2.5.ب: Bold Cartographic Amiri Region Labels fading out cleanly by zoomRatio >= 1.92
      const regionAlpha = activeBeatRef.current ? 0.30 : Math.max(0, 1 - smoothAlpha(zoomRatio, 1.28, 1.92));
      if (regionAlpha > 0.02) {
        ctx.save();
        ctx.globalAlpha = regionAlpha;
        ctx.font = '700 24px "Amiri", "IBM Plex Sans Arabic", serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        HEX_REGION_LABELS.forEach((lbl) => {
          const p = latLonToWorld(lbl.lat, lbl.lon);
          const isDarkInk = lbl.color.includes('58, 36, 12');
          ctx.strokeStyle = isDarkInk ? 'rgba(244, 224, 178, 0.56)' : 'rgba(8, 14, 22, 0.72)';
          ctx.lineWidth = isDarkInk ? 3.2 : 4.2;
          ctx.strokeText(lbl.text, p.x, p.y);
          ctx.fillStyle = lbl.color;
          ctx.fillText(lbl.text, p.x, p.y);
        });
        ctx.restore();
      }

      drawOverlays(eraId, zoomRatio);
      if (!activeBeatRef.current) {
        drawHexClusters(cam.zoom, zoomRatio);
        drawSemanticWaypoints(eraId, corridorAlpha);
        drawSiteLandmarksWorld(eraId, layerId);

        // ADR-016 Phase 1 + Phase 3: Worldline Trajectory Layer (Active + Continental Ambient Preview)
        const wl = activeWorldlineRef.current;
        if (!wl && zoomRatio < 0.72) {
          // Crisp ambient continental arcs radiating across the Old World (dark casing for contrast, no floating pills for O(1) cleanliness)
          const ambScale = Math.max(1.2, Math.min(14, 1.15 / Math.max(0.08, cam.zoom)));
          ctx.save();
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          for (const cwl of HEX_WORLDLINES) {
            if (cwl.scope !== 'continental') continue;
            const cpts = cwl.nodes.map((n) => latLonToWorld(n.lat, n.lon));
            if (cpts.length < 2) continue;
            ctx.beginPath();
            ctx.moveTo(cpts[0].x, cpts[0].y);
            for (let i = 1; i < cpts.length; i++) {
              ctx.lineTo(cpts[i].x, cpts[i].y);
            }
            ctx.setLineDash([7 * ambScale, 5 * ambScale]);
            ctx.strokeStyle = 'rgba(7, 11, 18, 0.72)';
            ctx.lineWidth = 4.2 * ambScale;
            ctx.stroke();
            ctx.strokeStyle = `${cwl.accentColor}d8`;
            ctx.lineWidth = 2.1 * ambScale;
            ctx.stroke();
            ctx.setLineDash([]);
            // Crisp terminal dot marking the farthest reach
            const last = cpts[cpts.length - 1];
            ctx.beginPath();
            ctx.arc(last.x, last.y, 3.8 * ambScale, 0, Math.PI * 2);
            ctx.fillStyle = cwl.accentColor;
            ctx.fill();
            ctx.strokeStyle = '#070b12';
            ctx.lineWidth = 1.4 * ambScale;
            ctx.stroke();
          }
          ctx.restore();
        }
        if (wl) {
          const curIdx = Math.max(0, Math.min(wl.nodes.length - 1, activeWorldlineNodeIdxRef.current));
          const pts = wl.nodes.map((n) => latLonToWorld(n.lat, n.lon));
          const wlScale =
            wl.scope === 'continental'
              ? Math.max(1, Math.min(5.2, 0.96 / Math.max(0.14, cam.zoom)))
              : 1;
          ctx.save();
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          // Future ghost path (dashed with dark contrast casing)
          if (curIdx < pts.length - 1) {
            ctx.beginPath();
            ctx.moveTo(pts[curIdx].x, pts[curIdx].y);
            for (let i = curIdx + 1; i < pts.length; i++) {
              ctx.lineTo(pts[i].x, pts[i].y);
            }
            ctx.setLineDash([7 * wlScale, 6 * wlScale]);
            ctx.strokeStyle = 'rgba(7, 11, 18, 0.72)';
            ctx.lineWidth = 4.4 * wlScale;
            ctx.stroke();
            ctx.strokeStyle = `${wl.accentColor}cc`;
            ctx.lineWidth = 2.3 * wlScale;
            ctx.stroke();
            ctx.setLineDash([]);
          }
          // Traveled solid glowing path up to active node
          if (curIdx > 0) {
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i <= curIdx; i++) {
              ctx.lineTo(pts[i].x, pts[i].y);
            }
            ctx.strokeStyle = `${wl.accentColor}44`;
            ctx.lineWidth = 9.0 * wlScale;
            ctx.stroke();
            ctx.strokeStyle = 'rgba(7, 11, 18, 0.76)';
            ctx.lineWidth = 5.4 * wlScale;
            ctx.stroke();
            ctx.strokeStyle = wl.accentColor;
            ctx.lineWidth = 3.1 * wlScale;
            ctx.stroke();
          }
          // Draw nodes: Past (solid), Active (pulsing halo), Future (Ghost Nodes)
          const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.005);
          const fontPx = Math.round(10 * wlScale);
          ctx.font = `600 ${fontPx}px "IBM Plex Sans Arabic", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          for (let i = 0; i < wl.nodes.length; i++) {
            const node = wl.nodes[i];
            const pt = pts[i];
            const isPast = i < curIdx;
            const isCurr = i === curIdx;
            const isGhost = i > curIdx;
            if (isCurr) {
              ctx.beginPath();
              ctx.arc(pt.x, pt.y, (13 + pulse * 5) * wlScale, 0, Math.PI * 2);
              ctx.fillStyle = `${wl.accentColor}30`;
              ctx.fill();
              ctx.beginPath();
              ctx.arc(pt.x, pt.y, 6.5 * wlScale, 0, Math.PI * 2);
              ctx.fillStyle = '#fff5dc';
              ctx.fill();
              ctx.strokeStyle = wl.accentColor;
              ctx.lineWidth = 2.4 * wlScale;
              ctx.stroke();
            } else if (isPast) {
              ctx.beginPath();
              ctx.arc(pt.x, pt.y, 5 * wlScale, 0, Math.PI * 2);
              ctx.fillStyle = wl.accentColor;
              ctx.fill();
              ctx.strokeStyle = '#0a0f18';
              ctx.lineWidth = 1.5 * wlScale;
              ctx.stroke();
            } else {
              ctx.beginPath();
              ctx.arc(pt.x, pt.y, 4.5 * wlScale, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(11, 16, 25, 0.72)';
              ctx.fill();
              ctx.strokeStyle = `${wl.accentColor}75`;
              ctx.lineWidth = 1.2 * wlScale;
              ctx.setLineDash([2.5 * wlScale, 2.5 * wlScale]);
              ctx.stroke();
              ctx.setLineDash([]);
            }
            // Node label pill (compact, scaled cleanly for continental views)
            const badgeTxt = node.storyId ? `▶ ${node.title}` : node.title;
            const tw = ctx.measureText(badgeTxt).width;
            const pw = tw + 14 * wlScale;
            const ph = 19 * wlScale;
            const lblOffsetY = 23 * wlScale;
            ctx.globalAlpha = isGhost ? 0.62 : 0.96;
            roundRectPath(ctx, pt.x - pw * 0.5, pt.y - lblOffsetY - ph * 0.5, pw, ph, 9.5 * wlScale);
            ctx.fillStyle = isCurr ? 'rgba(18, 24, 34, 0.96)' : 'rgba(10, 15, 24, 0.86)';
            ctx.fill();
            ctx.strokeStyle = isCurr ? wl.accentColor : isGhost ? 'rgba(245, 239, 227, 0.24)' : `${wl.accentColor}88`;
            ctx.lineWidth = (isCurr ? 1.4 : 0.9) * wlScale;
            ctx.stroke();
            ctx.fillStyle = isCurr ? '#fff7e6' : '#e6dfd3';
            ctx.fillText(badgeTxt, pt.x, pt.y - lblOffsetY);
            ctx.globalAlpha = 1;
          }
          ctx.restore();
        }
      } else {
        // Render Composable Story Visual Primitives directly on the hex canvas (v2: 6-Archetype Grammar + Continental Scale)
        const sb = activeBeatRef.current;
        const elapsedSec = Math.max(0, (performance.now() - beatEnteredAtRef.current) / 1000);
        const prog = 1 - Math.pow(1 - Math.min(1, elapsedSec / 1.35), 3);
        const pulsePhase = (elapsedSec % 2.4) / 2.4;
        const storyScale = Math.max(1, Math.min(4.8, 0.92 / Math.max(0.16, cam.zoom)));

        // 1. Area Bloom Primitive
        if (sb.bloom) {
          const bc = latLonToWorld(sb.bloom.lat, sb.bloom.lon);
          const rWorld = (sb.bloom.radiusDeg / 20.8) * WORLD_H * (0.45 + 0.55 * prog);
          const grad = ctx.createRadialGradient(bc.x, bc.y, 4, bc.x, bc.y, Math.max(18, rWorld));
          grad.addColorStop(0, `${sb.bloom.color}44`);
          grad.addColorStop(0.65, `${sb.bloom.color}22`);
          grad.addColorStop(1, `${sb.bloom.color}00`);
          ctx.save();
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(bc.x, bc.y, Math.max(18, rWorld), 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = sb.bloom.color;
          ctx.globalAlpha = 0.65 * prog;
          ctx.lineWidth = 1.6;
          ctx.setLineDash([5, 5]);
          ctx.stroke();
          ctx.setLineDash([]);
          if (sb.bloom.haltPoint) {
            const hp = latLonToWorld(sb.bloom.haltPoint.lat, sb.bloom.haltPoint.lon);
            ctx.strokeStyle = '#ef6b5b';
            ctx.lineWidth = 2.4;
            ctx.globalAlpha = prog;
            ctx.beginPath();
            ctx.arc(hp.x, hp.y, 13, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(hp.x - 5, hp.y - 5);
            ctx.lineTo(hp.x + 5, hp.y + 5);
            ctx.moveTo(hp.x + 5, hp.y - 5);
            ctx.lineTo(hp.x - 5, hp.y + 5);
            ctx.stroke();
          }
          ctx.restore();
        }

        // 2. Territory Pulse Primitive
        if (sb.effect === 'territory-pulse' && sb.spotlightPoints.length > 0) {
          const orig = latLonToWorld(sb.spotlightPoints[0].lat, sb.spotlightPoints[0].lon);
          ctx.save();
          for (let ring = 0; ring < 3; ring++) {
            const phase = (pulsePhase + ring * 0.33) % 1;
            const rr = 14 + phase * 115;
            ctx.beginPath();
            ctx.arc(orig.x, orig.y, rr, 0, Math.PI * 2);
            ctx.strokeStyle = sb.accentColor;
            ctx.globalAlpha = (1 - phase) * 0.55;
            ctx.lineWidth = 2.2 - phase * 1.2;
            ctx.stroke();
          }
          ctx.restore();
        }

        // 3. Era-Morph Halo Primitive
        if (sb.effect === 'era-morph' && sb.spotlightPoints.length > 0) {
          const center = latLonToWorld(sb.spotlightPoints[0].lat, sb.spotlightPoints[0].lon);
          ctx.save();
          const rOuter = 24 + prog * 78;
          ctx.beginPath();
          ctx.arc(center.x, center.y, rOuter, 0, Math.PI * 2);
          ctx.strokeStyle = sb.accentColor;
          ctx.globalAlpha = 0.72 * (1 - prog * 0.35);
          ctx.lineWidth = 2.4;
          ctx.setLineDash([8, 6]);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }

        // 4. Dual-Spotlight Measure Arc Primitive
        if (sb.measureArc) {
          const p1 = latLonToWorld(sb.measureArc.from.lat, sb.measureArc.from.lon);
          const p2 = latLonToWorld(sb.measureArc.to.lat, sb.measureArc.to.lon);
          const mx = (p1.x + p2.x) * 0.5;
          const my = (p1.y + p2.y) * 0.5 - Math.hypot(p2.x - p1.x, p2.y - p1.y) * 0.24;
          const steps = 40;
          const drawSteps = Math.max(2, Math.floor(steps * prog));
          ctx.save();
          ctx.beginPath();
          for (let k = 0; k <= drawSteps; k++) {
            const u = k / steps;
            const bx = (1 - u) * (1 - u) * p1.x + 2 * (1 - u) * u * mx + u * u * p2.x;
            const by = (1 - u) * (1 - u) * p1.y + 2 * (1 - u) * u * my + u * u * p2.y;
            if (k === 0) ctx.moveTo(bx, by);
            else ctx.lineTo(bx, by);
          }
          ctx.strokeStyle = `${sb.accentColor}44`;
          ctx.lineWidth = 7;
          ctx.lineCap = 'round';
          ctx.stroke();
          ctx.strokeStyle = sb.accentColor;
          ctx.lineWidth = 2.4;
          ctx.setLineDash([7, 6]);
          ctx.stroke();
          ctx.setLineDash([]);
          if (prog > 0.45) {
            const apexX = 0.25 * p1.x + 0.5 * mx + 0.25 * p2.x;
            const apexY = 0.25 * p1.y + 0.5 * my + 0.25 * p2.y;
            ctx.font = '600 10.5px "IBM Plex Sans Arabic", sans-serif';
            const tw = ctx.measureText(sb.measureArc.label).width;
            const pw = tw + 18;
            const ph = 22;
            ctx.globalAlpha = Math.min(1, (prog - 0.45) / 0.4);
            roundRectPath(ctx, apexX - pw * 0.5, apexY - ph * 0.5 - 6, pw, ph, 11);
            ctx.fillStyle = 'rgba(9, 14, 22, 0.92)';
            ctx.fill();
            ctx.strokeStyle = sb.accentColor;
            ctx.lineWidth = 1.2;
            ctx.stroke();
            ctx.fillStyle = '#f5efe3';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(sb.measureArc.label, apexX, apexY - 6);
          }
          ctx.restore();
        }

        // 5. Trim-Path Progressive Route Reveal Primitive
        if (sb.routePoints && sb.routePoints.length >= 2) {
          const pts = sb.routePoints.map((rp) => latLonToWorld(rp.lat, rp.lon));
          const segLens: number[] = [];
          let totalLen = 0;
          for (let i = 0; i < pts.length - 1; i++) {
            const len = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
            segLens.push(len);
            totalLen += len;
          }
          const targetLen = totalLen * prog;
          let acc = 0;
          let headX = pts[0].x;
          let headY = pts[0].y;
          let headAngle = 0;
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let i = 0; i < segLens.length; i++) {
            const len = segLens[i];
            if (acc + len <= targetLen) {
              ctx.lineTo(pts[i + 1].x, pts[i + 1].y);
              headX = pts[i + 1].x;
              headY = pts[i + 1].y;
              headAngle = Math.atan2(pts[i + 1].y - pts[i].y, pts[i + 1].x - pts[i].x);
              acc += len;
            } else {
              const rem = Math.max(0, targetLen - acc) / Math.max(1e-4, len);
              headX = pts[i].x + (pts[i + 1].x - pts[i].x) * rem;
              headY = pts[i].y + (pts[i + 1].y - pts[i].y) * rem;
              headAngle = Math.atan2(pts[i + 1].y - pts[i].y, pts[i + 1].x - pts[i].x);
              ctx.lineTo(headX, headY);
              break;
            }
          }
          ctx.strokeStyle = `${sb.accentColor}48`;
          ctx.lineWidth = 8.5 * storyScale;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.stroke();
          ctx.strokeStyle = 'rgba(7, 11, 18, 0.72)';
          ctx.lineWidth = 5.0 * storyScale;
          ctx.stroke();
          ctx.strokeStyle = sb.accentColor;
          ctx.lineWidth = 2.8 * storyScale;
          ctx.stroke();
          ctx.translate(headX, headY);
          ctx.rotate(headAngle);
          ctx.fillStyle = '#fff5dc';
          ctx.beginPath();
          ctx.moveTo(7 * storyScale, 0);
          ctx.lineTo(-5 * storyScale, -4.5 * storyScale);
          ctx.lineTo(-3 * storyScale, 0);
          ctx.lineTo(-5 * storyScale, 4.5 * storyScale);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // 5b. Multi-Spotlight Continental Sync Primitive (Archetype 4: التزامن القاري)
        if (sb.effect === 'multi-spotlight' && sb.spotlightPoints.length >= 2) {
          const orig = latLonToWorld(sb.spotlightPoints[0].lat, sb.spotlightPoints[0].lon);
          ctx.save();
          ctx.lineCap = 'round';
          for (let ti = 1; ti < sb.spotlightPoints.length; ti++) {
            const tp = latLonToWorld(sb.spotlightPoints[ti].lat, sb.spotlightPoints[ti].lon);
            const mx = (orig.x + tp.x) * 0.5;
            const my = (orig.y + tp.y) * 0.5 - Math.hypot(tp.x - orig.x, tp.y - orig.y) * 0.16;
            const steps = 36;
            const drawSteps = Math.max(2, Math.floor(steps * prog));
            ctx.beginPath();
            for (let k = 0; k <= drawSteps; k++) {
              const u = k / steps;
              const bx = (1 - u) * (1 - u) * orig.x + 2 * (1 - u) * u * mx + u * u * tp.x;
              const by = (1 - u) * (1 - u) * orig.y + 2 * (1 - u) * u * my + u * u * tp.y;
              if (k === 0) ctx.moveTo(bx, by);
              else ctx.lineTo(bx, by);
            }
            ctx.setLineDash([7 * storyScale, 5 * storyScale]);
            ctx.strokeStyle = 'rgba(7, 11, 18, 0.74)';
            ctx.lineWidth = 4.6 * storyScale;
            ctx.stroke();
            ctx.strokeStyle = sb.accentColor;
            ctx.lineWidth = 2.4 * storyScale;
            ctx.stroke();
            ctx.setLineDash([]);
          }
          for (let si = 0; si < sb.spotlightPoints.length; si++) {
            const sp = latLonToWorld(sb.spotlightPoints[si].lat, sb.spotlightPoints[si].lon);
            for (let ring = 0; ring < 2; ring++) {
              const phase = (pulsePhase + ring * 0.5) % 1;
              ctx.beginPath();
              ctx.arc(sp.x, sp.y, (10 + phase * 38) * storyScale, 0, Math.PI * 2);
              ctx.strokeStyle = sb.accentColor;
              ctx.globalAlpha = (1 - phase) * 0.65;
              ctx.lineWidth = (2.2 - phase) * storyScale;
              ctx.stroke();
            }
          }
          ctx.globalAlpha = 1;
          ctx.restore();
        }

        // 5c. Anatomy Overlay Primitive (Archetype 5: تشريح الظاهرة / الآلة الحية)
        if (sb.anatomyOverlay) {
          const ao = sb.anatomyOverlay;
          const ac = latLonToWorld(ao.lat, ao.lon);
          const rBase = Math.max(26 * storyScale, (ao.radiusDeg / 20.8) * WORLD_H) * (0.55 + 0.45 * prog);
          ctx.save();
          for (let li = 0; li < 3; li++) {
            const rr = rBase * (0.42 + li * 0.32);
            ctx.beginPath();
            ctx.arc(ac.x, ac.y, rr, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(7, 11, 18, 0.72)';
            ctx.lineWidth = 3.4 * storyScale;
            ctx.stroke();
            ctx.strokeStyle = ao.color;
            ctx.globalAlpha = (0.85 - li * 0.2) * prog;
            ctx.lineWidth = 1.6 * storyScale;
            if (li === 1) ctx.setLineDash([6 * storyScale, 4 * storyScale]);
            else ctx.setLineDash([]);
            ctx.stroke();
          }
          ctx.setLineDash([]);
          ctx.globalAlpha = 1;
          // Stacked dissection callout pills
          if (prog > 0.25 && ao.layers.length > 0) {
            const cardAlpha = Math.min(1, (prog - 0.25) / 0.45);
            const fontPx = Math.round(10 * storyScale);
            ctx.font = `600 ${fontPx}px "IBM Plex Sans Arabic", sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.globalAlpha = cardAlpha;
            const baseX = ac.x + rBase + 16 * storyScale;
            const rowH = 26 * storyScale;
            const startY = ac.y - ((ao.layers.length - 1) * rowH) * 0.5;
            for (let li = 0; li < ao.layers.length; li++) {
              const item = ao.layers[li];
              const txt = `${item.label} · ${item.value}`;
              const tw = ctx.measureText(txt).width;
              const pw = tw + 18 * storyScale;
              const ph = 21 * storyScale;
              const cy = startY + li * rowH;
              const cx = baseX + pw * 0.5;
              // Leader line
              ctx.beginPath();
              ctx.moveTo(ac.x + rBase * 0.75, ac.y);
              ctx.lineTo(baseX, cy);
              ctx.strokeStyle = `${ao.color}aa`;
              ctx.lineWidth = 1.2 * storyScale;
              ctx.stroke();
              roundRectPath(ctx, baseX, cy - ph * 0.5, pw, ph, 10 * storyScale);
              ctx.fillStyle = 'rgba(9, 14, 22, 0.94)';
              ctx.fill();
              ctx.strokeStyle = ao.color;
              ctx.lineWidth = 1.2 * storyScale;
              ctx.stroke();
              ctx.fillStyle = '#f5efe3';
              ctx.fillText(txt, cx, cy);
            }
            ctx.globalAlpha = 1;
          }
          ctx.restore();
        }

        // 5d. Cultural Ripple Wave Primitive (Archetype 6: الصدى الثقافي والانتشار)
        if (sb.rippleWave) {
          const rw = sb.rippleWave;
          const oc = latLonToWorld(rw.origin.lat, rw.origin.lon);
          ctx.save();
          for (let ring = 0; ring < 3; ring++) {
            const phase = (pulsePhase + ring * 0.33) % 1;
            const rr = (14 + phase * 115) * storyScale;
            ctx.beginPath();
            ctx.arc(oc.x, oc.y, rr, 0, Math.PI * 2);
            ctx.strokeStyle = rw.color;
            ctx.globalAlpha = (1 - phase) * 0.62;
            ctx.lineWidth = (2.4 - phase * 1.1) * storyScale;
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
          ctx.lineCap = 'round';
          for (const tgt of rw.targets) {
            const tc = latLonToWorld(tgt.lat, tgt.lon);
            const mx = (oc.x + tc.x) * 0.5;
            const my = (oc.y + tc.y) * 0.5 - Math.hypot(tc.x - oc.x, tc.y - oc.y) * 0.2;
            const steps = 32;
            const drawSteps = Math.max(2, Math.floor(steps * prog));
            ctx.beginPath();
            for (let k = 0; k <= drawSteps; k++) {
              const u = k / steps;
              const bx = (1 - u) * (1 - u) * oc.x + 2 * (1 - u) * u * mx + u * u * tc.x;
              const by = (1 - u) * (1 - u) * oc.y + 2 * (1 - u) * u * my + u * u * tc.y;
              if (k === 0) ctx.moveTo(bx, by);
              else ctx.lineTo(bx, by);
            }
            ctx.strokeStyle = 'rgba(7, 11, 18, 0.70)';
            ctx.lineWidth = 4.2 * storyScale;
            ctx.stroke();
            ctx.strokeStyle = rw.color;
            ctx.lineWidth = 2.1 * storyScale;
            ctx.stroke();
          }
          ctx.restore();
        }

        // 6. Spotlight Point Badges (Floating Map Labels, Continental-Aware Scale)
        ctx.save();
        const spFontPx = Math.round(10.5 * storyScale);
        ctx.font = `600 ${spFontPx}px "IBM Plex Sans Arabic", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let si = 0; si < sb.spotlightPoints.length; si++) {
          const sp = sb.spotlightPoints[si];
          const wp = latLonToWorld(sp.lat, sp.lon);
          const pinColor = sp.role === 'halt' ? '#ef6b5b' : sb.accentColor;
          ctx.beginPath();
          ctx.arc(wp.x, wp.y, 11 * storyScale, 0, Math.PI * 2);
          ctx.fillStyle = `${pinColor}36`;
          ctx.fill();
          ctx.beginPath();
          ctx.arc(wp.x, wp.y, 5 * storyScale, 0, Math.PI * 2);
          ctx.fillStyle = pinColor;
          ctx.fill();
          ctx.strokeStyle = '#090e16';
          ctx.lineWidth = 1.6 * storyScale;
          ctx.stroke();
          const tw = ctx.measureText(sp.label).width;
          const pw = tw + 16 * storyScale;
          const ph = 20 * storyScale;
          const offY = 26 * storyScale;
          roundRectPath(ctx, wp.x - pw * 0.5, wp.y - offY - ph * 0.5, pw, ph, 10 * storyScale);
          ctx.fillStyle = 'rgba(9, 14, 22, 0.92)';
          ctx.fill();
          ctx.strokeStyle = pinColor;
          ctx.lineWidth = 1.1 * storyScale;
          ctx.stroke();
          ctx.fillStyle = '#f5efe3';
          ctx.fillText(sp.label, wp.x, wp.y - offY);
        }
        ctx.restore();
      }
      ctx.restore();

      // ADR-016 §2.8: Crisp Screen-Space Continental & World Arabic Labels
      if (!activeBeatRef.current && zoomRatio < 0.88) {
        const cAlpha = Math.max(0, 1 - smoothAlpha(zoomRatio, 0.62, 0.88));
        const isWorldScope = zoomRatio < 0.34;
        ctx.save();
        ctx.globalAlpha = cAlpha;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        HEX_CONTINENTAL_LABELS.forEach((lbl) => {
          if (isWorldScope ? lbl.scope !== 'world' : lbl.scope !== 'continental') return;
          const wp = latLonToWorld(lbl.lat, lbl.lon);
          const sx = (wp.x - cam.x) * cam.zoom + vw * 0.5;
          const sy = (wp.y - cam.y) * cam.zoom + vh * 0.5;
          if (sx < -80 || sx > vw + 80 || sy < -40 || sy > vh + 40) return;
          ctx.font = isWorldScope
            ? '700 16px "Amiri", "IBM Plex Sans Arabic", serif'
            : '700 15px "Amiri", "IBM Plex Sans Arabic", serif';
          ctx.lineWidth = 4;
          ctx.lineJoin = 'round';
          ctx.strokeStyle = 'rgba(8, 14, 22, 0.88)';
          ctx.strokeText(lbl.text, sx, sy);
          ctx.fillStyle = lbl.color;
          ctx.fillText(lbl.text, sx, sy);
        });
        ctx.restore();
      }

      // Screen-space collision-free knowledge labels + commanding Hero UNESCO Site Badges
      // Suppressed during Story & Worldline modes (ADR-016 §2.8: only path-linked labels own the stage)
      const suppressBgLabels = Boolean(activeBeatRef.current) || Boolean(activeWorldlineRef.current);
      const labelResult = suppressBgLabels || zoomRatio < 0.72
        ? {placed: [], suppressedCount: 0, overlapCount: 0}
        : drawClusterLabelsScreenSpace(vw, vh, cam, curTier.id);
      if (!suppressBgLabels) {
        drawSiteBadgesScreenSpace(vw, vh, cam, eraId, zoomRatio);
      }
      ctx.restore();

      // Track frame performance & publish density metrics
      const frameMs = performance.now() - frameStart;
      const buf = frameTimesRef.current;
      buf.push(frameMs);
      if (buf.length > 40) buf.shift();
      const nowTs = performance.now();
      if (nowTs - lastMetricsPushRef.current > 180) {
        lastMetricsPushRef.current = nowTs;
        const sortedFrames = [...buf].sort((a, b) => a - b);
        const avgFrameMs = Number((buf.reduce((acc, v) => acc + v, 0) / Math.max(1, buf.length)).toFixed(2));
        const p95FrameMs = Number((sortedFrames[Math.floor(sortedFrames.length * 0.95)] ?? avgFrameMs).toFixed(2));
        const snapshot: HexDensityMetrics = {
          totalRecords: totalRecordsRef.current,
          filteredRecords: filteredRecordsRef.current,
          clusterCount: clustersRef.current.length,
          placedLabels: labelResult.placed.length,
          suppressedLabels: labelResult.suppressedCount,
          labelOverlaps: labelResult.overlapCount,
          sourceMode: sourceModeRef.current,
          breakdown: breakdownRef.current,
          avgFrameMs,
          p95FrameMs
        };
        (window as unknown as {__SATAC_HEX_METRICS__?: HexDensityMetrics}).__SATAC_HEX_METRICS__ = snapshot;
        setDensityUi((prev) =>
          prev.totalRecords === snapshot.totalRecords &&
          prev.filteredRecords === snapshot.filteredRecords &&
          prev.clusterCount === snapshot.clusterCount &&
          prev.placedLabels === snapshot.placedLabels &&
          prev.labelOverlaps === snapshot.labelOverlaps &&
          prev.sourceMode === snapshot.sourceMode
            ? prev
            : snapshot
        );
      }

      if (miniCanvas && miniBaseRef.current) {
        const mctx = miniCanvas.getContext('2d');
        if (mctx) {
          const mw = miniCanvas.width;
          const mh = miniCanvas.height;
          mctx.clearRect(0, 0, mw, mh);
          const owMini = oldWorldImgRef.current;
          const useGlobalMini = Boolean(
            showRealBasemapRef.current &&
              zoomRatio < 0.72 &&
              owMini &&
              owMini.complete &&
              owMini.naturalWidth > 0
          );
          const topLeftX = (0 - vw * 0.5) / cam.zoom + cam.x;
          const topLeftY = (0 - vh * 0.5) / cam.zoom + cam.y;
          const botRightX = (vw - vw * 0.5) / cam.zoom + cam.x;
          const botRightY = (vh - vh * 0.5) / cam.zoom + cam.y;

          if (useGlobalMini && owMini) {
            mctx.fillStyle = '#080e16';
            mctx.fillRect(0, 0, mw, mh);
            mctx.drawImage(owMini, 0, 0, mw, mh);
            const sx = mw / globalWorldBounds.w;
            const sy = mh / globalWorldBounds.h;
            const rx = Math.max(0, (topLeftX - globalWorldBounds.x) * sx);
            const ry = Math.max(0, (topLeftY - globalWorldBounds.y) * sy);
            const rw = Math.min(mw - rx, Math.max(6, (botRightX - topLeftX) * sx));
            const rh = Math.min(mh - ry, Math.max(6, (botRightY - topLeftY) * sy));
            mctx.strokeStyle = 'rgba(242, 207, 141, 0.90)';
            mctx.lineWidth = 1.4 * dpr;
            mctx.strokeRect(rx, ry, rw, rh);
          } else {
            mctx.drawImage(miniBaseRef.current, 0, 0);
            const sx = mw / WORLD_W;
            const sy = mh / WORLD_H;
            mctx.strokeStyle = 'rgba(242, 207, 141, 0.88)';
            mctx.lineWidth = 1.4 * dpr;
            mctx.strokeRect(
              topLeftX * sx,
              topLeftY * sy,
              (botRightX - topLeftX) * sx,
              (botRightY - topLeftY) * sy
            );
          }
        }
      }

      rafId = 0;
      const cameraMoving =
        Math.abs(cam.tx - cam.x) > 0.35 ||
        Math.abs(cam.ty - cam.y) > 0.35 ||
        Math.abs(cam.tz - cam.zoom) > 0.002;
      if (cameraMoving || Boolean(activeBeatRef.current) || Boolean(activeWorldlineRef.current)) {
        requestFrame();
      } else {
        lastFrameTs = 0;
      }
    };

    window.addEventListener('resize', resize);
    resize();
    requestFrame();
    return () => {
      window.removeEventListener('resize', resize);
      if (rafId) cancelAnimationFrame(rafId);
      scheduleRenderRef.current = () => {};
    };
  }, [tiles, computeFitZoom, resetCamera]);

  // Dirty-flag redraw whenever canvas-affecting React state updates
  useEffect(() => {
    scheduleRenderRef.current();
  }, [
    activeEra,
    activeLayer,
    activeStop,
    activeWorldlineId,
    activeWorldlineNodeIdx,
    activeStoryId,
    activeBeatIdx,
    showRealBasemap,
    selectedCluster,
    cardCollapsed,
    knowledgeItems,
    routes,
    hoveredTile
  ]);

  // Pointer & Wheel Handlers (Zoom-to-Cursor + Screen-Space Banner Hit-Test)
  const screenToWorld = (sx: number, sy: number) => {
    const cam = camRef.current;
    const {vw, vh} = viewportRef.current;
    return {
      x: (sx - vw * 0.5) / cam.zoom + cam.x,
      y: (sy - vh * 0.5) / cam.zoom + cam.y
    };
  };

  const worldToScreen = (wx: number, wy: number) => {
    const cam = camRef.current;
    const {vw, vh} = viewportRef.current;
    return {
      x: (wx - cam.x) * cam.zoom + vw * 0.5,
      y: (wy - cam.y) * cam.zoom + vh * 0.5
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = {
      dragging: true,
      moved: 0,
      startX: e.clientX,
      startY: e.clientY,
      cx: camRef.current.tx,
      cy: camRef.current.ty
    };
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    if (d.dragging) {
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      d.moved = Math.hypot(dx, dy);
      camRef.current.tx = d.cx - dx / camRef.current.zoom;
      camRef.current.ty = d.cy - dy / camRef.current.zoom;
      clampCameraTargets();
      return;
    }
    const hoverZoomRatio = camRef.current.zoom / Math.max(0.45, fitZoomRef.current);
    const hoverCollapseToDots = hoverZoomRatio < 0.72;
    const realOnHover = showRealBasemapRef.current && Boolean(oldWorldImgRef.current || arabiaImgRef.current);

    let best: HexTile | null = null;
    if (!realOnHover || !hoverCollapseToDots) {
      const w = screenToWorld(e.clientX, e.clientY);
      let bestDist = HEX_R * HEX_R * 1.1;
      for (let i = 0; i < tiles.length; i++) {
        const t = tiles[i];
        if (realOnHover && t.biome === 'neighbor') continue;
        const dx = w.x - t.x;
        const dy = w.y - t.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestDist) {
          bestDist = d2;
          best = t;
        }
      }
    }
    hoveredTileRef.current = best;
    setHoveredTile(best);
    setHoverPos(best ? {x: e.clientX, y: e.clientY} : null);

    // Interactive hover hit-test synchronized strictly with rendered visibility & collapseToDots
    let hit: {type: 'site' | 'regional' | 'cluster' | 'worldline'; id: string} | null = null;
    const wl = activeWorldlineRef.current;
    if (wl) {
      const wlHitScale =
        wl.scope === 'continental'
          ? Math.max(1, Math.min(5.2, 0.96 / Math.max(0.14, camRef.current.zoom)))
          : 1;
      for (let i = 0; i < wl.nodes.length; i++) {
        const wp = latLonToWorld(wl.nodes[i].lat, wl.nodes[i].lon);
        const sp = worldToScreen(wp.x, wp.y);
        const lblSp = worldToScreen(wp.x, wp.y - 23 * wlHitScale);
        if (
          Math.hypot(e.clientX - sp.x, e.clientY - sp.y) < 22 ||
          (Math.abs(e.clientX - lblSp.x) < 68 && Math.abs(e.clientY - lblSp.y) < 14)
        ) {
          hit = {type: 'worldline', id: wl.nodes[i].id};
          break;
        }
      }
    }
    if (!hit) {
      const selStopHover = activeStopRef.current;
      for (const s of HEX_HERO_SITE_LIST) {
        const isSel = selStopHover === s.id;
        const wp = latLonToWorld(s.lat, s.lon);
        const sp = worldToScreen(wp.x, wp.y);
        if (hoverCollapseToDots && !isSel) {
          if (Math.hypot(e.clientX - sp.x, e.clientY - sp.y) < 11) {
            hit = {type: 'site', id: s.id};
            break;
          }
          continue;
        }
        if (
          Math.hypot(e.clientX - sp.x, e.clientY - sp.y) < 26 ||
          (Math.abs(e.clientX - sp.x) < 92 && Math.abs(e.clientY - (sp.y - 30)) < 26)
        ) {
          hit = {type: 'site', id: s.id};
          break;
        }
      }
    }
    if (!hit) {
      const curEraHover = activeEraRef.current;
      const selStopHover = activeStopRef.current;
      for (const hub of SAUDI_ANCHOR_SITES) {
        const isSel = selStopHover === hub.id;
        if (hoverCollapseToDots && !isSel) continue;
        if (hub.badgeTier === 'city' && hoverZoomRatio < 1.28 && !isSel) continue;
        if (curEraHover !== 'all' && !hub.activeEras.includes(curEraHover) && !isSel) continue;
        const wp = latLonToWorld(hub.lat, hub.lon);
        const sp = worldToScreen(wp.x, wp.y);
        if (
          Math.hypot(e.clientX - sp.x, e.clientY - sp.y) < 18 ||
          (Math.abs(e.clientX - sp.x) < 58 && Math.abs(e.clientY - (sp.y - 19)) < 16)
        ) {
          hit = {type: 'regional', id: hub.id};
          break;
        }
      }
    }
    if (!hit && !hoverCollapseToDots) {
      for (const cl of clustersRef.current) {
        const sp = worldToScreen(cl.x, cl.y);
        if (Math.hypot(e.clientX - sp.x, e.clientY - sp.y) < 16) {
          hit = {type: 'cluster', id: cl.key};
          break;
        }
      }
    }
    const prevHit = hoveredInteractiveRef.current;
    hoveredInteractiveRef.current = hit;
    if (prevHit?.id !== hit?.id || prevHit?.type !== hit?.type) {
      scheduleRenderRef.current();
    }
    const nextCursor: 'grab' | 'pointer' = hit ? 'pointer' : 'grab';
    setHoverCursor((prev) => (prev === nextCursor ? prev : nextCursor));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const moved = dragRef.current.moved;
    dragRef.current.dragging = false;
    setIsDragging(false);
    if (moved < 6) {
      // 1. Check active Worldline node hit (Bi-Directional Sync)
      const wl = activeWorldlineRef.current;
      if (wl) {
        const wlHitScale =
          wl.scope === 'continental'
            ? Math.max(1, Math.min(5.2, 0.96 / Math.max(0.14, camRef.current.zoom)))
            : 1;
        for (let i = 0; i < wl.nodes.length; i++) {
          const node = wl.nodes[i];
          const wp = latLonToWorld(node.lat, node.lon);
          const sp = worldToScreen(wp.x, wp.y);
          const lblSp = worldToScreen(wp.x, wp.y - 23 * wlHitScale);
          if (
            Math.hypot(e.clientX - sp.x, e.clientY - sp.y) < 22 ||
            (Math.abs(e.clientX - lblSp.x) < 68 && Math.abs(e.clientY - lblSp.y) < 14)
          ) {
            focusWorldlineNode(wl, i);
            return;
          }
        }
      }
      // 2. Check Hero UNESCO site hit (Place Strata — synced with collapseToDots)
      const hitZoomRatio = camRef.current.zoom / Math.max(0.45, fitZoomRef.current);
      const hitCollapseToDots = hitZoomRatio < 0.72;
      const selStopHit = activeStopRef.current;
      for (const s of HEX_HERO_SITE_LIST) {
        const isSel = selStopHit === s.id;
        const wp = latLonToWorld(s.lat, s.lon);
        const sp = worldToScreen(wp.x, wp.y);
        if (hitCollapseToDots && !isSel) {
          if (Math.hypot(e.clientX - sp.x, e.clientY - sp.y) < 11) {
            setActiveWorldlineId(null);
            selectStop(s.id);
            return;
          }
          continue;
        }
        const hitPin = Math.hypot(e.clientX - sp.x, e.clientY - sp.y) < 26;
        const hitBanner =
          Math.abs(e.clientX - sp.x) < 92 && Math.abs(e.clientY - (sp.y - 30)) < 26;
        if (hitPin || hitBanner) {
          setActiveWorldlineId(null);
          selectStop(s.id);
          return;
        }
      }
      // 2b. Check Saudi regional & city Place Strata badge hit (opens full Place Strata card)
      const curEraHit = activeEraRef.current;
      for (const hub of SAUDI_ANCHOR_SITES) {
        const isSel = selStopHit === hub.id;
        if (hitCollapseToDots && !isSel) continue;
        if (hub.badgeTier === 'city' && hitZoomRatio < 1.28 && !isSel) continue;
        if (curEraHit !== 'all' && !hub.activeEras.includes(curEraHit) && !isSel) continue;
        const wp = latLonToWorld(hub.lat, hub.lon);
        const sp = worldToScreen(wp.x, wp.y);
        const hitPin = Math.hypot(e.clientX - sp.x, e.clientY - sp.y) < 18;
        const hitBadge = Math.abs(e.clientX - sp.x) < 58 && Math.abs(e.clientY - (sp.y - 19)) < 16;
        if (hitPin || hitBadge) {
          setActiveWorldlineId(null);
          selectStop(hub.id);
          return;
        }
      }
      // 3. Check hex knowledge cluster hit (hidden in Continental/Global zoom)
      if (hitCollapseToDots) return;
      let bestCluster: HexCluster | null = null;
      let bestDist = 24;
      for (const cl of clustersRef.current) {
        const sp = worldToScreen(cl.x, cl.y);
        const d = Math.hypot(e.clientX - sp.x, e.clientY - sp.y);
        if (d < bestDist) {
          bestDist = d;
          bestCluster = cl;
        }
      }
      if (bestCluster) {
        setSelectedCluster(bestCluster);
        setCardCollapsed(false);
        if (bestCluster.counts.total >= 3) {
          crackedClusterKeyRef.current = bestCluster.key;
          const neededZoom = 24 / (HEX_R * 0.285 * 2);
          if (camRef.current.tz < neededZoom) {
            camRef.current.tx = bestCluster.x;
            camRef.current.ty = bestCluster.y;
            camRef.current.tz = Math.min(4.5, neededZoom + 0.15);
            clampCameraTargets();
          }
        }
      }
    }
  };

  const handlePointerLeave = () => {
    hoveredTileRef.current = null;
    hoveredInteractiveRef.current = null;
    setHoveredTile(null);
    setHoverPos(null);
    setHoverCursor('grab');
    scheduleRenderRef.current();
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const cam = camRef.current;
    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    const minZoom = Math.min(0.55, computeGlobalFitZoom() * 0.95);
    const maxZoom = Math.max(4.5, fitZoomRef.current * 4.8);
    const nextZoom = Math.max(minZoom, Math.min(maxZoom, cam.tz * factor));
    const before = screenToWorld(e.clientX, e.clientY);
    cam.tz = nextZoom;
    const {vw, vh} = viewportRef.current;
    cam.tx = before.x - (e.clientX - vw * 0.5) / nextZoom;
    cam.ty = before.y - (e.clientY - vh * 0.5) / nextZoom;
    clampCameraTargets();
  };

  const handleMinimapClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const rx = (e.clientX - rect.left) / rect.width;
    const ry = (e.clientY - rect.top) / rect.height;
    const clickZoomRatio = camRef.current.zoom / Math.max(0.45, fitZoomRef.current);
    const owMini = oldWorldImgRef.current;
    const useGlobalMini = Boolean(
      showRealBasemapRef.current &&
        clickZoomRatio < 0.72 &&
        owMini &&
        owMini.complete &&
        owMini.naturalWidth > 0
    );
    if (useGlobalMini) {
      camRef.current.tx = globalWorldBounds.x + rx * globalWorldBounds.w;
      camRef.current.ty = globalWorldBounds.y + ry * globalWorldBounds.h;
    } else {
      camRef.current.tx = rx * WORLD_W;
      camRef.current.ty = ry * WORLD_H;
    }
    clampCameraTargets();
  };

  // Current story card derived state
  const currentSite = activeStop === 'overview' ? null : HEX_SITES[activeStop];
  const currentStratum = currentSite ? currentSite.strata[activeStratumIdx] ?? currentSite.strata[0] : null;
  const currentArt: HexArtKey = currentStratum ? currentStratum.art : HEX_OVERVIEW_STORY.art;
  const currentText = currentStratum ? currentStratum.text : HEX_OVERVIEW_STORY.text;
  const currentEraDef = HEX_ERAS.find((e) => e.id === activeEra) ?? HEX_ERAS[0];
  const temporalStatus = currentSite ? getSiteTemporalLabel(currentSite, currentEraDef) : null;
  const activeTierDef = HEX_ZOOM_TIERS.find((t) => t.id === zoomUi.tierId) ?? HEX_ZOOM_TIERS[0];

  const nearbyVolcano = useMemo(() => {
    if (!hoveredTile || !effectiveGeology?.records?.length) return null;
    for (const rec of effectiveGeology.records) {
      if (rec.type === 'volcano') {
        const d = Math.hypot(rec.record.lon - hoveredTile.lon, rec.record.lat - hoveredTile.lat);
        if (d < 0.95) return rec.record.name;
      }
    }
    return null;
  }, [hoveredTile, effectiveGeology]);

  const hoveredCluster = useMemo(() => {
    if (!hoveredTile) return null;
    return tileClusterMap.get(`${hoveredTile.c},${hoveredTile.r}`) ?? null;
  }, [hoveredTile, tileClusterMap]);

  const toggleKind = useCallback((kind: KnowledgeKind) => {
    setEnabledKinds((prev) => ({...prev, [kind]: !prev[kind]}));
  }, []);

  return (
    <div
      className={'hex-atlas-root' + (studioVertical ? ' hx-studio-9x16' : '')}
      data-testid="illustrated-hex-atlas"
      data-total-records={densityUi.totalRecords}
      data-filtered-records={densityUi.filteredRecords}
      data-cluster-count={densityUi.clusterCount}
      data-placed-labels={densityUi.placedLabels}
      data-label-overlaps={densityUi.labelOverlaps}
      data-source-mode={densityUi.sourceMode}
    >
      <canvas
        ref={canvasRef}
        className={'hx-canvas' + (isDragging ? ' dragging' : '')}
        style={{cursor: isDragging ? 'grabbing' : hoverCursor}}
        aria-label="أطلس الجزيرة العربية السداسي التفاعلي"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        onWheel={handleWheel}
      />

      {/* ADR-016 §2.5.ب: Cursor-following Hover Tooltip on 100% Full-Canvas Map */}
      {!isDragging && hoveredTile && hoverPos && (
        <div
          className="hx-hover-tooltip"
          data-testid="hex-hover-tooltip"
          style={{
            left: Math.min(typeof window !== 'undefined' ? window.innerWidth - 236 : hoverPos.x + 16, hoverPos.x + 16),
            top: Math.max(76, Math.min(typeof window !== 'undefined' ? window.innerHeight - 108 : hoverPos.y + 16, hoverPos.y + 16))
          }}
        >
          <div className="hx-tt-row">
            <strong className="hx-tt-biome">{hoveredTile.biomeAr}</strong>
            {hoveredTile.elevationM > 0 && (
              <span className="hx-tt-elev">
                <bdi dir="ltr">~{hoveredTile.elevationM} m</bdi>
              </span>
            )}
          </div>
          <div className="hx-tt-sub">
            {hoveredTile.region}
            {nearbyVolcano ? ` · ${nearbyVolcano}` : ''}
          </div>
          {hoveredCluster ? (
            <div className="hx-tt-hint">
              {hoveredCluster.leadItem.title}
              {hoveredCluster.counts.total > 1 ? ` (+${hoveredCluster.counts.total - 1})` : ''} · انقر للفتح
            </div>
          ) : hoveredTile.siteId ? (
            <div className="hx-tt-hint">{HEX_SITES[hoveredTile.siteId].name} · انقر لطبقات المكان</div>
          ) : null}
        </div>
      )}

      {/* TOP FLOATING HEADER BAR: BRAND + PRIMARY ERA RIBBON + ACTIONS */}
      <header className="hx-top-bar">
        <div className="hx-glass-pill hx-brand-pill">
          <div className="hx-brand-hex" aria-hidden="true">
            <svg width="26" height="26" viewBox="0 0 28 28" fill="none">
              <polygon
                points="14,2 24.5,8 24.5,20 14,26 3.5,20 3.5,8"
                stroke="#d8ab62"
                strokeWidth="1.8"
                fill="rgba(216,171,98,0.12)"
              />
              <circle cx="14" cy="14" r="3" fill="#f2cf8d" />
            </svg>
          </div>
          <div className="hx-brand-text">
            <span className="hx-brand-title">الجزيرة العربية · بلاطات الزمن</span>
            <span className="hx-brand-sub">أطلس سداسي مصوّر · مرتبط ببيانات SATAC</span>
          </div>
        </div>

        <nav
          className="hx-glass-pill hx-era-ribbon"
          role="tablist"
          aria-label="الطبقات الزمنية السبع"
          data-testid="hex-era-ribbon"
        >
          {HEX_ERAS.map((era) => {
            const isSpanned = activeWorldline && era.id !== 'all' && activeWorldlineEras.includes(era.id);
            const isStrataHit =
              !activeWorldline && currentSite && era.id !== 'all' && currentSite.activeEras.includes(era.id);
            const isSelected = !activeWorldline && activeEra === era.id;
            return (
              <button
                key={era.id}
                type="button"
                role="tab"
                aria-selected={isSelected || Boolean(isSpanned)}
                className={
                  'hx-era-btn' +
                  (isSelected ? ' active' : '') +
                  (isSpanned ? ' era-span' : '') +
                  (isStrataHit ? ' strata-hit' : '')
                }
                style={{'--era-color': era.color} as React.CSSProperties}
                title={isSelected && era.subPeriods?.length ? `${era.summary} · انقر مجدداً للتعمّق الزمني` : era.summary}
                onClick={() => selectEra(era.id)}
              >
                <span className="hx-era-dot" aria-hidden="true" />
                <span>{era.label}</span>
                {isSelected && era.subPeriods && era.subPeriods.length > 0 && (
                  <span className="hx-era-caret" aria-hidden="true">
                    {temporalZoomOpen ? '▴' : '▾'}
                  </span>
                )}
                <span className="hx-era-span">{era.span}</span>
              </button>
            );
          })}
        </nav>

        <div className="hx-top-actions">
          {activeWorldline && (
            <button
              type="button"
              className="hx-glass-pill hx-sources-btn hx-worldline-trigger active"
              data-testid="hex-active-worldline-pill"
              title="إغلاق خط الحياة النشط"
              onClick={exitWorldline}
            >
              <span className="hx-worldline-dot" aria-hidden="true" />
              <span>{activeWorldline.name}</span>
              <span className="hx-pill-close" aria-hidden="true">✕</span>
            </button>
          )}
          <button
            type="button"
            className={'hx-glass-pill hx-sources-btn hx-explorer-trigger' + (explorerOpen ? ' active' : '')}
            data-testid="hex-explorer-btn"
            aria-expanded={explorerOpen}
            onClick={() => {
              setWlNodesOpen(false);
              setExplorerOpen((v) => !v);
            }}
          >
            <svg className="hx-explorer-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <span>استكشف</span>
            <kbd className="hx-kbd">
              <bdi dir="ltr">
                {typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent)
                  ? '⌘K'
                  : 'Ctrl+K'}
              </bdi>
            </kbd>
          </button>
          <button
            ref={sourcesBtnRef}
            type="button"
            className="hx-glass-pill hx-sources-btn"
            onClick={() => setSourcesOpen(true)}
          >
            <span className="hx-sources-dot" aria-hidden="true" />
            <span>المصادر</span>
          </button>
          <button
            type="button"
            className="hx-glass-pill hx-sources-btn"
            title="الانتقال إلى واجهة الباحث والخريطة التقليدية (GIS)"
            onClick={onClose}
          >
            <span>وضع الباحث</span>
          </button>
        </div>
      </header>

      {/* ADR-016 TEMPORAL ZOOM RIBBON (ONLY IN WORLDLINE MODE OR SUB-PERIOD ZOOM) */}
      {!activeStory && (activeWorldline || (temporalZoomOpen && currentEraDef.subPeriods?.length)) && (
        <div className="hx-temporal-zoom-ribbon" data-testid="hex-temporal-zoom">
          {activeWorldline ? (
            <>
              <div className="hx-tz-meta">
                <span className="hx-tz-title">{activeWorldline.name}</span>
                <span className="hx-tz-span">{activeWorldline.spanLabel}</span>
                <span className="hx-tz-dist">
                  <bdi dir="ltr">{getWorldlineDistanceKm(activeWorldline, activeWorldlineNodeIdx)} km</bdi>
                </span>
              </div>
              <div className="hx-tz-nodes" role="tablist" aria-label="محطات خط الحياة">
                {activeWorldline.nodes.map((node, idx) => {
                  const isPast = idx < activeWorldlineNodeIdx;
                  const isCurr = idx === activeWorldlineNodeIdx;
                  const isBoundary = activeWorldline.eraBoundaryYear === node.year;
                  return (
                    <button
                      key={node.id}
                      type="button"
                      role="tab"
                      aria-selected={isCurr}
                      className={
                        'hx-tz-node' +
                        (isCurr ? ' active' : isPast ? ' past' : ' ghost') +
                        (isBoundary ? ' boundary' : '')
                      }
                      style={{'--wl-accent': activeWorldline.accentColor} as React.CSSProperties}
                      onClick={() => focusWorldlineNode(activeWorldline, idx)}
                    >
                      <span className="hx-tz-node-year">{node.dateLabel}</span>
                      <span className="hx-tz-node-name">
                        {node.storyId ? '▶ ' : ''}
                        {node.title}
                      </span>
                    </button>
                  );
                })}
              </div>
              <button type="button" className="hx-tz-close" onClick={exitWorldline}>
                إغلاق ×
              </button>
            </>
          ) : (
            <>
              <div className="hx-tz-meta">
                <span className="hx-tz-title">تكبير زمني · {currentEraDef.label}</span>
                <span className="hx-tz-span">{currentEraDef.span}</span>
              </div>
              <div className="hx-tz-nodes" role="tablist" aria-label="التكبير الزمني الفرعي">
                {currentEraDef.subPeriods?.map((sp) => (
                  <button
                    key={sp.id}
                    type="button"
                    role="tab"
                    aria-selected={activeSubPeriodId === sp.id}
                    className={'hx-tz-node' + (activeSubPeriodId === sp.id ? ' active' : '')}
                    style={{'--wl-accent': currentEraDef.color} as React.CSSProperties}
                    onClick={() => setActiveSubPeriodId((prev) => (prev === sp.id ? null : sp.id))}
                  >
                    <span className="hx-tz-node-year">{sp.span}</span>
                    <span className="hx-tz-node-name">{sp.label}</span>
                  </button>
                ))}
              </div>
              <button type="button" className="hx-tz-close" onClick={() => setTemporalZoomOpen(false)}>
                إخفاء ×
              </button>
            </>
          )}
        </div>
      )}

      {/* FLOATING KINETIC COUNTER + STORY DIRECTOR DOCK (ONLY IN STORY MODE) */}
      {activeStory && activeBeat && (
        <>
          {studioVertical && (
            <header
              className="hx-studio-hook-bar"
              style={{'--story-accent': activeBeat.accentColor} as React.CSSProperties}
              data-testid="hex-studio-hook"
            >
              <div className="hx-studio-brand-row">
                <span className="hx-studio-archetype">{activeStory.archetypeLabel}</span>
                <span className="hx-studio-brand">SATAC · بلاطات الزمن</span>
              </div>
              <h1 className="hx-studio-hook-title">{activeStory.hookTitle ?? activeStory.title}</h1>
            </header>
          )}
          <div
            className="hx-kinetic-card"
            style={{'--story-accent': activeBeat.accentColor} as React.CSSProperties}
            data-testid="hex-kinetic-counter"
          >
            <span className="hx-kinetic-badge">{activeBeat.effectLabel}</span>
            <div className="hx-kinetic-value">
              <bdi dir="ltr">
                {activeBeat.kineticCounter.prefix ?? ''}
                {counterDisplay.toLocaleString('en-US')}
              </bdi>
              <span className="hx-kinetic-suffix">{activeBeat.kineticCounter.suffix}</span>
            </div>
            <span className="hx-kinetic-label">{activeBeat.kineticCounter.label}</span>
          </div>

          <section
            className="hx-story-director"
            style={{'--story-accent': activeBeat.accentColor} as React.CSSProperties}
            aria-live="polite"
            data-testid="hex-story-director"
          >
            {studioVertical && (
              <div className="hx-studio-progress" aria-hidden="true">
                {activeStory.beats.map((b, idx) => (
                  <span
                    key={b.id}
                    className={
                      'hx-studio-prog-seg' +
                      (idx < activeBeatIdx ? ' done' : idx === activeBeatIdx ? ' current' : '')
                    }
                  />
                ))}
              </div>
            )}
            <div className="hx-director-top">
              <div className="hx-director-crumbs">
                <span className="hx-director-story-name">{activeStory.title}</span>
                <span className="hx-director-sep" aria-hidden="true">·</span>
                <span className="hx-director-year">{activeBeat.yearBadge}</span>
              </div>
              <button
                type="button"
                className="hx-director-exit"
                onClick={exitStory}
              >
                خروج للاستكشاف الحر ×
              </button>
            </div>

            <h2 className="hx-director-hook">{activeBeat.paradoxHook}</h2>
            <p className="hx-director-caption">{activeBeat.caption}</p>

            {storyNoteOpen && (
              <div className="hx-director-note" data-testid="hex-director-note">
                {activeBeat.historicalNote}
              </div>
            )}

            <div className="hx-director-controls">
              <button
                type="button"
                className="hx-nav-step-btn"
                disabled={activeBeatIdx <= 0}
                onClick={() => setActiveBeatIdx((i) => Math.max(0, i - 1))}
              >
                → السابق
              </button>

              <div className="hx-director-dots" role="tablist" aria-label="مشاهد الحكاية">
                {activeStory.beats.map((b, idx) => (
                  <button
                    key={b.id}
                    type="button"
                    role="tab"
                    aria-selected={activeBeatIdx === idx}
                    className={'hx-director-dot' + (activeBeatIdx === idx ? ' active' : '')}
                    title={b.stepTitle}
                    onClick={() => setActiveBeatIdx(idx)}
                  />
                ))}
                <span className="hx-director-count">
                  <bdi dir="ltr">
                    {activeBeatIdx + 1} / {activeStory.beats.length}
                  </bdi>
                </span>
              </div>

              <div className="hx-director-right-btns">
                <button
                  type="button"
                  className={'hx-director-note-btn' + (storyNoteOpen ? ' active' : '')}
                  onClick={() => setStoryNoteOpen((v) => !v)}
                >
                  معلومة موثّقة
                </button>
                {activeBeatIdx < activeStory.beats.length - 1 ? (
                  <button
                    type="button"
                    className="hx-nav-step-btn hx-nav-next-btn"
                    onClick={() =>
                      setActiveBeatIdx((i) => Math.min(activeStory.beats.length - 1, i + 1))
                    }
                  >
                    التالي ←
                  </button>
                ) : (
                  <button
                    type="button"
                    className="hx-nav-step-btn hx-nav-next-btn"
                    onClick={() => {
                      const other = HEX_STORIES.find((s) => s.id !== activeStory.id);
                      if (other) startStory(other.id);
                    }}
                  >
                    جرّب الحكاية الأخرى ←
                  </button>
                )}
              </div>
            </div>
          </section>
        </>
      )}

      {/* FLOATING RIGHT STORY CARD (COLLAPSIBLE — HIDDEN IN STORY MODE) */}
      {!activeStory && (
      <aside
        className={'hx-story-card' + (cardCollapsed ? ' collapsed' : '')}
        aria-live="polite"
        data-testid="hex-story-card"
        onPointerEnter={() => {
          hoveredTileRef.current = null;
          setHoveredTile(null);
          setHoverPos(null);
        }}
      >
        {cardCollapsed ? (
          <button
            type="button"
            className="hx-story-collapsed-bar"
            onClick={() => setCardCollapsed(false)}
          >
            <span>+</span>
            <span>{currentSite ? currentSite.name : 'بطاقة المشهد'}</span>
          </button>
        ) : (
          <>
            <div className="hx-story-banner">
              <HexStoryBanner artKey={currentArt} />
              <div className="hx-story-banner-fade" />
              <button
                type="button"
                className="hx-card-toggle-btn"
                aria-label="طي بطاقة القصة"
                onClick={() => setCardCollapsed(true)}
              >
                −
              </button>
              <span className="hx-story-badge">
                {currentSite ? currentSite.badge : HEX_OVERVIEW_STORY.badge}
              </span>
            </div>

            <div className="hx-story-body">
              {activeWorldline && activeWorldlineNode ? (
                <div className="hx-wl-card" data-testid="hex-worldline-card">
                  <div className="hx-wl-card-head">
                    <span className="hx-story-era-chip active-era">{activeWorldlineNode.dateLabel}</span>
                    <span className="hx-wl-step-idx">
                      <bdi dir="ltr">
                        {activeWorldlineNodeIdx + 1} / {activeWorldline.nodes.length}
                      </bdi>
                    </span>
                  </div>
                  <h1 className="hx-story-title">{activeWorldlineNode.title}</h1>
                  <p className="hx-story-text">{activeWorldlineNode.summary}</p>
                  {activeWorldlineNode.isIllustrativeRoute && (
                    <div className="hx-story-callout">
                      تنويه إيضاحي: المسار الصحراوي استنتاجي تقريبي يوضح الحركة التاريخية عبر البلاطات.
                    </div>
                  )}
                  <div className="hx-wl-actions">
                    {activeWorldlineNode.storyId && (
                      <button
                        type="button"
                        className="hx-wl-dive-btn"
                        data-testid="hex-wl-dive-btn"
                        onClick={() =>
                          startStory(activeWorldlineNode.storyId!, {
                            id: activeWorldline.id,
                            nodeIdx: activeWorldlineNodeIdx
                          })
                        }
                      >
                        ▶ غوص للحكاية التفاعلية الكاملة
                      </button>
                    )}
                    {activeWorldlineNode.placeId && (
                      <button
                        type="button"
                        className="hx-wl-pivot-btn"
                        data-testid="hex-wl-pivot-place-btn"
                        onClick={() => {
                          const targetSite = activeWorldlineNode.placeId!;
                          setActiveWorldlineId(null);
                          setTemporalZoomOpen(false);
                          selectStop(targetSite);
                        }}
                      >
                        ⇅ اعرض طبقات {HEX_SITES[activeWorldlineNode.placeId].name} عبر الزمن
                      </button>
                    )}
                  </div>
                  <div className="hx-wl-nav-row">
                    <button
                      type="button"
                      className="hx-nav-step-btn"
                      disabled={activeWorldlineNodeIdx <= 0}
                      onClick={() => focusWorldlineNode(activeWorldline, activeWorldlineNodeIdx - 1)}
                    >
                      → المحطة السابقة
                    </button>
                    <button
                      type="button"
                      className="hx-nav-step-btn hx-nav-next-btn"
                      disabled={activeWorldlineNodeIdx >= activeWorldline.nodes.length - 1}
                      onClick={() => focusWorldlineNode(activeWorldline, activeWorldlineNodeIdx + 1)}
                    >
                      المحطة التالية ←
                    </button>
                  </div>
                </div>
              ) : selectedCluster ? (
                <>
                  <button
                    type="button"
                    className="hx-cluster-back-btn"
                    onClick={() => setSelectedCluster(null)}
                  >
                    → العودة إلى القصة
                  </button>
                  <h1 className="hx-story-title">
                    تجمع سداسي · {selectedCluster.tile.region} ({selectedCluster.counts.total})
                  </h1>
                  <div className="hx-cluster-list" data-testid="hex-cluster-inspector">
                    {selectedCluster.items.slice(0, 16).map((item) => {
                      const kStyle = KNOWLEDGE_KIND_STYLE[item.kind];
                      return (
                        <div key={`${item.kind}-${item.id}`} className="hx-cluster-item">
                          <div className="hx-cluster-item-head">
                            <span className="hx-cluster-item-title">{item.title}</span>
                            <span
                              className="hx-cluster-kind-tag"
                              style={{color: kStyle.color, background: kStyle.bg}}
                            >
                              {kStyle.label}
                            </span>
                          </div>
                          {item.summary && <p className="hx-cluster-item-desc">{item.summary}</p>}
                          {item.articleId && onOpenArticle && (
                            <button
                              type="button"
                              className="hx-live-open-btn"
                              onClick={() => onOpenArticle(item.articleId!)}
                            >
                              اقرأ المقال في الموسوعة ←
                            </button>
                          )}
                        </div>
                      );
                    })}
                    {selectedCluster.items.length > 16 && (
                      <p className="hx-cluster-item-desc">
                        و {selectedCluster.items.length - 16} سجلات إضافية ضمن هذه البلاطة.
                      </p>
                    )}
                  </div>
                </>
              ) : (
                <>
              {currentSite && activeEra !== 'all' && temporalStatus && (
                <span
                  className={
                    'hx-story-era-chip ' +
                    (temporalStatus.state === 'active'
                      ? 'active-era'
                      : temporalStatus.state === 'future'
                        ? 'future-era'
                        : 'legacy-era')
                  }
                  data-testid="hex-story-era-status"
                >
                  {temporalStatus.label}
                </span>
              )}
              <h1 className="hx-story-title">
                {currentSite ? currentSite.title : HEX_OVERVIEW_STORY.title}
              </h1>
              <p className="hx-story-text">{currentText}</p>

              {/* Vertical Time Strata Tabs */}
              {currentSite && (
                <div className="hx-strata-tabs" role="tablist" aria-label="طبقات الزمن الرأسي">
                  {currentSite.strata.map((st, idx) => (
                    <button
                      key={st.id}
                      type="button"
                      role="tab"
                      aria-selected={activeStratumIdx === idx}
                      className={'hx-strata-tab' + (activeStratumIdx === idx ? ' active' : '')}
                      onClick={() => setActiveStratumIdx(idx)}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              )}

              {/* Live SATAC Encyclopedia Hydration */}
              {currentSite && (liveArticle || liveLoading) && (
                <div className="hx-live-box" data-testid="hex-live-satac">
                  <div className="hx-live-head">
                    <span>سجل SATAC الحي</span>
                    {liveArticle?.heritage_status && <span>{liveArticle.heritage_status}</span>}
                  </div>
                  {liveLoading ? (
                    <p className="hx-live-summary">جارٍ استدعاء البطاقة الموسوعية من الإصدار الحالي…</p>
                  ) : (
                    liveArticle && (
                      <>
                        <p className="hx-live-summary">{liveArticle.summary}</p>
                        {onOpenArticle && (
                          <button
                            type="button"
                            className="hx-live-open-btn"
                            onClick={() => onOpenArticle(liveArticle.id)}
                          >
                            اقرأ المقال الكامل في الموسوعة ←
                          </button>
                        )}
                      </>
                    )
                  )}
                </div>
              )}

              <div className="hx-story-callout">
                {currentSite ? currentSite.callout : HEX_OVERVIEW_STORY.callout}
              </div>

              {/* ADR-016 Pivot Navigation: Place Strata -> Worldline */}
              {currentSite && (
                <div className="hx-wl-actions">
                  <button
                    type="button"
                    className="hx-wl-pivot-btn"
                    data-testid="hex-place-pivot-wl-btn"
                    onClick={() =>
                      startWorldline(
                        currentSite.id === 'hegra' ? 'unification-trail' : 'khalid-ibn-al-walid',
                        currentSite.id === 'hegra' ? 3 : currentSite.id === 'petra' ? 1 : 0
                      )
                    }
                  >
                    ⇄ تتبّع خط حياة عابر للمكان ({currentSite.id === 'hegra' ? 'مسار التوحيد' : 'خالد بن الوليد'})
                  </button>
                </div>
              )}

              {/* Corridor Echoes */}
              {currentSite && (
                <>
                  <div className="hx-echo-row">
                    {currentSite.echoes.map((ec, idx) => (
                      <button
                        key={ec.label}
                        type="button"
                        className={'hx-echo-chip' + (activeEchoIdx === idx ? ' active' : '')}
                        onClick={() => setActiveEchoIdx((prev) => (prev === idx ? null : idx))}
                      >
                        {ec.label}
                      </button>
                    ))}
                  </div>
                  {activeEchoIdx !== null && currentSite.echoes[activeEchoIdx] && (
                    <div className="hx-echo-detail" data-testid="hex-echo-detail">
                      {currentSite.echoes[activeEchoIdx].text}
                    </div>
                  )}
                </>
              )}
                </>
              )}
            </div>

            <div className="hx-story-footer">
              <span>
                {activeWorldline ? (
                  activeWorldline.scope === 'continental' ? 'مسار تاريخي قاري · SATAC' : 'مسار تاريخي · الجزيرة العربية'
                ) : currentSite ? (
                  <bdi dir="ltr">{currentSite.unesco}</bdi>
                ) : (
                  <>
                    مواقع التراث العالمي <bdi dir="ltr">UNESCO</bdi>
                  </>
                )}
              </span>
              <span>
                <bdi dir="ltr">
                  {activeWorldlineNode
                    ? `${Math.abs(activeWorldlineNode.lat).toFixed(2)}°${activeWorldlineNode.lat >= 0 ? 'N' : 'S'}, ${Math.abs(activeWorldlineNode.lon).toFixed(2)}°${activeWorldlineNode.lon >= 0 ? 'E' : 'W'}`
                    : currentSite
                      ? currentSite.coords
                      : 'WGS84 Hex Atlas'}
                </bdi>
              </span>
            </div>
          </>
        )}
      </aside>
      )}

      {/* ADR-016 §2.7: O(1) SCALE-INVARIANT CONTEXT DOCK (WORLDLINE STEPPER OR VIEWPORT TOP-K) */}
      {!activeStory && (() => {
        if (activeWorldline) {
          const curNode = activeWorldline.nodes[activeWorldlineNodeIdx] ?? activeWorldline.nodes[0];
          return (
            <div className="hx-bottom-nav-wrap">
              {wlNodesOpen && (
                <div className="hx-wl-jump-popover" data-testid="hex-wl-jump-popover" role="listbox" aria-label="قائمة محطات المسار">
                  <div className="hx-wl-jump-head">
                    <span>{activeWorldline.name}</span>
                    <span className="hx-wl-jump-count">
                      <bdi dir="ltr">{activeWorldline.nodes.length}</bdi> محطات
                    </span>
                  </div>
                  <div className="hx-wl-jump-list">
                    {activeWorldline.nodes.map((node, idx) => (
                      <button
                        key={node.id}
                        type="button"
                        role="option"
                        aria-selected={activeWorldlineNodeIdx === idx}
                        className={'hx-wl-jump-item' + (activeWorldlineNodeIdx === idx ? ' active' : '')}
                        onClick={() => {
                          focusWorldlineNode(activeWorldline, idx);
                          setWlNodesOpen(false);
                        }}
                      >
                        <span className="hx-wl-jump-idx"><bdi dir="ltr">{idx + 1}</bdi></span>
                        <span className="hx-wl-jump-title">{node.title}</span>
                        <span className="hx-wl-jump-date">{node.dateLabel}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <nav className="hx-glass-pill hx-bottom-nav hx-wl-stepper" data-testid="hex-worldline-stepper" aria-label="مُنتقِل محطات خط الحياة">
                <button
                  type="button"
                  className="hx-nav-step-btn"
                  disabled={activeWorldlineNodeIdx <= 0}
                  onClick={() =>
                    activeWorldlineNodeIdx > 0 &&
                    focusWorldlineNode(activeWorldline, activeWorldlineNodeIdx - 1)
                  }
                >
                  → السابق
                </button>
                <button
                  type="button"
                  className={'hx-nav-step-btn hx-wl-stepper-center' + (wlNodesOpen ? ' active' : '')}
                  data-testid="hex-wl-stepper-trigger"
                  aria-expanded={wlNodesOpen}
                  onClick={() => setWlNodesOpen((v) => !v)}
                >
                  <span className="hx-wl-step-counter">
                    <bdi dir="ltr">{activeWorldlineNodeIdx + 1} / {activeWorldline.nodes.length}</bdi>
                  </span>
                  <span className="hx-wl-step-title">{curNode?.title}</span>
                  {curNode?.dateLabel && (
                    <span className="hx-wl-step-date">({curNode.dateLabel})</span>
                  )}
                  <span className="hx-wl-step-caret" aria-hidden="true">▾</span>
                </button>
                <button
                  type="button"
                  className="hx-nav-step-btn hx-nav-next-btn"
                  disabled={activeWorldlineNodeIdx >= activeWorldline.nodes.length - 1}
                  onClick={() =>
                    activeWorldlineNodeIdx < activeWorldline.nodes.length - 1 &&
                    focusWorldlineNode(activeWorldline, activeWorldlineNodeIdx + 1)
                  }
                >
                  التالي ←
                </button>
                <button
                  type="button"
                  className="hx-nav-step-btn hx-wl-exit-mini"
                  title="إغلاق خط الحياة"
                  onClick={exitWorldline}
                >
                  ✕
                </button>
              </nav>
            </div>
          );
        }
        return (
          <nav className="hx-glass-pill hx-bottom-nav hx-viewport-dock" data-testid="hex-viewport-dock" aria-label="أبرز المعالم في الإطار الحالي">
            <button
              type="button"
              className={'hx-nav-step-btn' + (activeFeaturedId === 'overview' && !selectedCluster ? ' active' : '')}
              onClick={() => selectStop('overview')}
            >
              نظرة شاملة
            </button>
            <button
              type="button"
              className={'hx-nav-step-btn' + (activeFeaturedId === 'continental' || (zoomUi.ratio >= 0.34 && zoomUi.ratio < 0.72) ? ' active' : '')}
              data-testid="hex-continental-btn"
              title="توسيع المشهد إلى العالم القديم (من الأندلس غرباً إلى السند وما وراء النهر شرقاً)"
              onClick={flyToContinentalView}
            >
              الامتداد القاري
            </button>
            <button
              type="button"
              className={'hx-nav-step-btn' + (activeFeaturedId === 'global' || zoomUi.ratio < 0.34 ? ' active' : '')}
              data-testid="hex-global-btn"
              title="توسيع المشهد إلى خريطة العالم الكاملة بالبلاطات السداسية المتدرجة"
              onClick={flyToGlobalView}
            >
              العالم
            </button>
            {viewportDockStops.map((stop) => (
              <button
                key={stop.id}
                type="button"
                className={
                  'hx-nav-step-btn' +
                  (activeFeaturedId === stop.id || (stop.cluster && selectedCluster?.key === stop.cluster.key) ? ' active' : '')
                }
                onClick={() => {
                  if (stop.cluster) {
                    setActiveStop('overview');
                    setActiveFeaturedId(stop.id);
                    setSelectedCluster(stop.cluster);
                    setCardCollapsed(false);
                    const p = latLonToWorld(stop.lat, stop.lon);
                    const tz = Math.min(2.1, Math.max(1.25, computeFitZoom() * 1.48));
                    camRef.current.tx = p.x;
                    camRef.current.ty = p.y - 12 / tz;
                    camRef.current.tz = tz;
                    clampCameraTargets();
                  } else {
                    selectFeaturedStop(stop);
                  }
                }}
              >
                {stop.label}
              </button>
            ))}
            <button
              type="button"
              className="hx-nav-step-btn hx-dock-more-btn"
              data-testid="hex-dock-more-btn"
              title="عرض جميع الحكايات والمعالم في الإطار الحالي"
              onClick={openExplorerInViewport}
            >
              المزيد…
            </button>
          </nav>
        );
      })()}

      {/* ADR-016 §2.7: UNIFIED ATLAS EXPLORER (COMMAND DRAWER FOR 10,000+ SCALE) */}
      {explorerOpen && (
        <HexExplorerDrawer
          inputRef={explorerInputRef}
          query={explorerQuery}
          kind={explorerKind}
          inViewport={explorerInViewport}
          eraOnly={explorerEraOnly}
          activeEra={activeEra}
          limit={explorerLimit}
          totalCount={explorerEntries.length}
          filteredEntries={filteredExplorerEntries}
          onQueryChange={(q) => {
            setExplorerQuery(q);
            setExplorerLimit(24);
          }}
          onKindChange={(k) => {
            setExplorerKind(k);
            setExplorerLimit(24);
          }}
          onToggleInViewport={() => {
            setExplorerInViewport((v) => !v);
            setExplorerLimit(24);
          }}
          onToggleEraOnly={() => {
            setExplorerEraOnly((v) => !v);
            setExplorerLimit(24);
          }}
          onLoadMore={() => setExplorerLimit((n) => n + 24)}
          onSelectEntry={selectExplorerEntry}
          onClose={() => setExplorerOpen(false)}
        />
      )}

      {/* BOTTOM-RIGHT STACK: HOVER TILE INSPECTOR + KNOWLEDGE STRIP + 4-LENS SWITCHER */}
      {!activeStory && (
      <div className="hx-bottom-right-stack">
        {hoveredTile && !isDragging && (
          <div className="hx-tile-inspector" aria-live="off">
            <div className="hx-tile-head">
              <span className="hx-tile-region">
                {nearbyVolcano ? `${hoveredTile.region} · ${nearbyVolcano}` : hoveredTile.region}
              </span>
              {hoveredTile.elevationM > 0 && (
                <span className="hx-tile-elev">
                  <bdi dir="ltr">~{hoveredTile.elevationM} m</bdi>
                </span>
              )}
            </div>
            <div className="hx-tile-biome">
              <span>
                {hoveredCluster
                  ? `${hoveredTile.biomeAr} · ${hoveredCluster.counts.total} سجل`
                  : hoveredTile.biomeAr}
              </span>
              <bdi dir="ltr">
                {hoveredTile.lat.toFixed(1)}°N, {hoveredTile.lon.toFixed(1)}°E
              </bdi>
            </div>
          </div>
        )}

        <div
          className="hx-glass-pill hx-knowledge-bar"
          role="group"
          aria-label="طبقات البيانات المعرفية"
          data-testid="hex-knowledge-bar"
        >
          {(['article', 'historical', 'geology'] as const).map((kind) => {
            const st = KNOWLEDGE_KIND_STYLE[kind];
            const count = scopedKindTotals[kind];
            const totalAll = kindTotals[kind];
            return (
              <button
                key={kind}
                type="button"
                aria-pressed={enabledKinds[kind]}
                className={'hx-kind-btn' + (enabledKinds[kind] ? ' active' : '')}
                style={{'--kind-color': st.color} as React.CSSProperties}
                title={`في الإطار والعصر النشطين: ${count} من إجمالي ${totalAll}`}
                onClick={() => toggleKind(kind)}
              >
                <span className="hx-kind-dot" aria-hidden="true" />
                <span>{st.label}</span>
                <span className="hx-kind-count">
                  <bdi dir="ltr">{count}</bdi>
                </span>
              </button>
            );
          })}
        </div>

        <nav className="hx-glass-pill hx-layer-switcher" role="tablist" aria-label="طبقات العصر">
          {getEraLayerOptions(activeEra).map((l) => (
            <button
              key={l.id}
              type="button"
              role="tab"
              aria-selected={activeLayer === l.id}
              className={'hx-layer-btn' + (activeLayer === l.id ? ' active' : '')}
              title={l.label}
              onClick={() => selectLayer(l.id)}
            >
              {l.label}
            </button>
          ))}
          <span className="hx-layer-sep" aria-hidden="true" />
          <button
            type="button"
            aria-pressed={showRealBasemap}
            className={'hx-layer-btn' + (showRealBasemap ? ' active' : '')}
            data-testid="hex-real-basemap-toggle"
            title="إظهار أو إخفاء طبقة التضاريس الحقيقية للعالم القديم تحت البلاطات"
            onClick={() => setShowRealBasemap((v) => !v)}
          >
            خريطة حقيقية
          </button>
        </nav>
      </div>
      )}

      {/* BOTTOM-LEFT MINI-MAP RADAR + SEMANTIC ZOOM TIER + ZOOM CONTROLS */}
      <div className="hx-minimap-wrap">
        <div className="hx-zoom-tier-pill" data-testid="hex-zoom-tier" title={activeTierDef.hint}>
          <span className="hx-zoom-tier-label">
            {zoomUi.ratio < 0.34 ? 'المشهد العالمي' : zoomUi.ratio < 0.72 ? 'الامتداد القاري' : activeTierDef.label}
          </span>
          <bdi dir="ltr">{zoomUi.ratio.toFixed(1)}×</bdi>
          <div className="hx-zoom-tier-dots" role="group" aria-label="مستويات التكبير الدلالي">
            {HEX_ZOOM_TIERS.map((tier) => (
              <button
                key={tier.id}
                type="button"
                className={'hx-tier-dot' + (zoomUi.tierId === tier.id ? ' active' : '')}
                aria-label={`تكبير دلالي: ${tier.label}`}
                aria-pressed={zoomUi.tierId === tier.id}
                title={`${tier.label} — ${tier.hint}`}
                onClick={() => zoomToTier(tier.targetRatio)}
              />
            ))}
          </div>
        </div>
        <div className="hx-minimap-box" title="انقر للانتقال السريع">
          <canvas
            ref={miniCanvasRef}
            className="hx-minimap-canvas"
            onClick={handleMinimapClick}
          />
        </div>
        <div className="hx-zoom-pill">
          <button
            type="button"
            className="hx-zoom-btn"
            aria-label="تكبير"
            onClick={() => {
              const maxZoom = Math.max(4.5, fitZoomRef.current * 4.8);
              camRef.current.tz = Math.min(maxZoom, camRef.current.tz * 1.25);
              scheduleRenderRef.current();
            }}
          >
            +
          </button>
          <button
            type="button"
            className="hx-zoom-btn"
            aria-label="تصغير"
            onClick={() => {
              const minZoom = Math.min(0.55, computeGlobalFitZoom() * 0.95);
              camRef.current.tz = Math.max(minZoom, camRef.current.tz * 0.8);
              scheduleRenderRef.current();
            }}
          >
            −
          </button>
          <button
            type="button"
            className="hx-zoom-btn"
            aria-label="إعادة ضبط الكاميرا"
            onClick={() => selectStop('overview')}
          >
            ⌂
          </button>
        </div>
      </div>

      {/* SOURCES MODAL */}
      {sourcesOpen && (
        <HexSourcesModal
          sourceMode={sourceMode}
          release={release}
          routes={routes}
          articles={articles}
          liveArticle={liveArticle}
          onClose={() => {
            setSourcesOpen(false);
            sourcesBtnRef.current?.focus();
          }}
        />
      )}
    </div>
  );
}
