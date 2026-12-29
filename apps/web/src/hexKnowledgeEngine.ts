import type {ArticleSummary, DirectoryEntry, GeologyData} from './api';
import {
  HEX_COLS,
  HEX_H,
  HEX_ROWS,
  HEX_W,
  LAT_MAX,
  LAT_MIN,
  LON_MAX,
  LON_MIN,
  WORLD_LAT_MAX,
  WORLD_LAT_MIN,
  WORLD_LON_MAX,
  WORLD_LON_MIN,
  latLonToWorld,
  type HexEraId,
  type HexTile,
  type HexZoomTierId
} from './hexAtlasData';
import fallbackJson from './hexFallbackData.json';

export type KnowledgeKind = 'article' | 'historical' | 'geology';
export type KnowledgeSourceMode = 'live' | 'hybrid' | 'local';

export interface HexKnowledgeItem {
  id: string;
  kind: KnowledgeKind;
  title: string;
  subtitle?: string;
  category?: string;
  lat: number;
  lon: number;
  eras: HexEraId[];
  priority: number;
  articleId?: string;
  summary?: string;
  sourceMeta?: string;
  worldX: number;
  worldY: number;
  tileC: number;
  tileR: number;
  tileKey: string;
}

export interface HexCluster {
  key: string;
  x: number;
  y: number;
  lat: number;
  lon: number;
  tile: HexTile;
  items: HexKnowledgeItem[];
  counts: {
    article: number;
    historical: number;
    geology: number;
    total: number;
  };
  dominantKind: KnowledgeKind;
  leadItem: HexKnowledgeItem;
  isMulti: boolean;
}

export interface ScreenBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface LabelCandidate {
  id: string;
  text: string;
  sx: number;
  sy: number;
  width: number;
  height: number;
  priority: number;
  kind: KnowledgeKind;
  cluster: HexCluster;
}

export interface PlacedLabel extends LabelCandidate {
  box: ScreenBox;
  cx: number;
  cy: number;
  offsetDir: 'top' | 'bottom' | 'right' | 'left';
}

export interface LabelPlacementResult {
  placed: PlacedLabel[];
  suppressedCount: number;
  overlapCount: number;
}

export interface HexDensityMetrics {
  totalRecords: number;
  filteredRecords: number;
  clusterCount: number;
  placedLabels: number;
  suppressedLabels: number;
  labelOverlaps: number;
  sourceMode: KnowledgeSourceMode;
  breakdown: {
    article: number;
    historical: number;
    geology: number;
  };
  avgFrameMs: number;
  p95FrameMs: number;
}

export const KNOWLEDGE_KIND_STYLE: Record<
  KnowledgeKind,
  {label: string; color: string; bg: string; border: string}
> = {
  article: {
    label: 'مقالات',
    color: '#f2cf8d',
    bg: 'rgba(216, 171, 98, 0.20)',
    border: 'rgba(242, 207, 141, 0.65)'
  },
  historical: {
    label: 'مواضع تاريخية',
    color: '#7cc2f5',
    bg: 'rgba(95, 168, 224, 0.20)',
    border: 'rgba(124, 194, 245, 0.62)'
  },
  geology: {
    label: 'جيولوجيا',
    color: '#ee9878',
    bg: 'rgba(224, 132, 99, 0.20)',
    border: 'rgba(238, 152, 120, 0.62)'
  }
};

export function mapSatacEras(rawEras?: string[]): HexEraId[] {
  if (!rawEras || rawEras.length === 0) return ['all'];
  const mapped = new Set<HexEraId>();
  for (const raw of rawEras) {
    const k = raw.toLowerCase().trim();
    if (k === 'deep' || k === 'prehistoric' || k === 'geology') mapped.add('prehistoric');
    else if (k === 'ancient' || k === 'classical' || k === 'antiquity' || k === 'early_kingdoms') {
      mapped.add('early_kingdoms');
      mapped.add('late_antiquity');
    } else if (k === 'late_antiquity') {
      mapped.add('late_antiquity');
    } else if (k === 'prophetic' || k === 'rashidun' || k === 'early_islam' || k === 'prophetic_rashidun') {
      mapped.add('prophetic_rashidun');
    } else if (k === 'islamic' || k === 'medieval' || k === 'islamic_eras') {
      mapped.add('prophetic_rashidun');
      mapped.add('islamic_eras');
    } else if (k === 'states' || k === 'rail1908' || k === 'saudi_states' || k === 'unification') {
      mapped.add('saudi_states');
    } else if (k === 'modern' || k === 'contemporary' || k === 'modern_kingdom') {
      mapped.add('modern_kingdom');
    } else if (k === 'all') mapped.add('all');
  }
  if (mapped.size === 0) return ['all'];
  return Array.from(mapped);
}

export function buildLocalFallbackData(): {
  articles: ArticleSummary[];
  directory: DirectoryEntry[];
  geology: GeologyData;
} {
  const articles: ArticleSummary[] = fallbackJson.articles.map((a) => ({
    id: a.id,
    title: a.title,
    subtitle: a.subtitle,
    category: a.category,
    art: a.art,
    eras: a.eras,
    location: [a.location[0], a.location[1]] as [number, number],
    summary: a.summary,
    heritage_status: a.heritage_status
  }));

  const directory: DirectoryEntry[] = fallbackJson.historical.map((h) => ({
    entity_id: `local-hist-${h.id}`,
    collection: 'historical',
    region_label: h.region,
    record: {
      id: h.id,
      name: h.name,
      lon: h.lon,
      lat: h.lat,
      region: h.region,
      kind: h.kind
    },
    references: []
  }));

  const geoRecords: GeologyData['records'] = [
    ...fallbackJson.provinces.map((p) => ({
      type: 'province' as const,
      reference: 'USGS Arabian Geology',
      simplification_deg: 0.5,
      record: {
        id: p.id,
        name: p.name,
        en: p.en,
        kind: p.kind as 'shield' | 'basin' | 'volcanic' | 'structure' | 'other',
        ring: [] as [number, number][],
        anchor: [p.anchor[0], p.anchor[1]] as [number, number]
      }
    })),
    ...fallbackJson.volcanoes.map((v) => ({
      type: 'volcano' as const,
      reference: 'Smithsonian GVP',
      record: {
        id: v.id,
        name: v.name,
        en: v.en,
        lon: v.lon,
        lat: v.lat,
        elevation: v.elevation,
        period: v.period as 'holocene' | 'pleistocene',
        last: v.last,
        summary: v.summary,
        source: ''
      }
    }))
  ];

  return {
    articles,
    directory,
    geology: {
      release_id: 'local-fallback-v0.13',
      records: geoRecords,
      volcano_provinces: {}
    }
  };
}

export function buildTileLookup(tiles: HexTile[]): Map<string, HexTile> {
  const map = new Map<string, HexTile>();
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    map.set(`${t.c},${t.r}`, t);
  }
  return map;
}

export function snapWorldToHexTile(
  worldX: number,
  worldY: number,
  tileMap: Map<string, HexTile>
): HexTile | null {
  const approxR = Math.max(0, Math.min(HEX_ROWS - 1, Math.round(worldY / HEX_H)));
  const approxC = Math.max(
    0,
    Math.min(HEX_COLS - 1, Math.round((worldX - (approxR % 2 === 1 ? HEX_W * 0.5 : 0)) / HEX_W))
  );

  let best: HexTile | null = null;
  let bestD2 = Infinity;
  for (let dr = -1; dr <= 1; dr++) {
    const r = approxR + dr;
    if (r < 0 || r >= HEX_ROWS) continue;
    for (let dc = -1; dc <= 1; dc++) {
      const c = approxC + dc;
      if (c < 0 || c >= HEX_COLS) continue;
      const tile = tileMap.get(`${c},${r}`);
      if (!tile) continue;
      const dx = worldX - tile.x;
      const dy = worldY - tile.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = tile;
      }
    }
  }
  return best;
}

function inPeninsulaBounds(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= LAT_MIN &&
    lat <= LAT_MAX &&
    lon >= LON_MIN &&
    lon <= LON_MAX
  );
}

function inWorldBounds(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= WORLD_LAT_MIN &&
    lat <= WORLD_LAT_MAX &&
    lon >= WORLD_LON_MIN &&
    lon <= WORLD_LON_MAX
  );
}

function resolveKnowledgeTile(
  lat: number,
  lon: number,
  tileMap: Map<string, HexTile>
): {worldX: number; worldY: number; tileC: number; tileR: number; tileKey: string} | null {
  if (inPeninsulaBounds(lat, lon)) {
    const wp = latLonToWorld(lat, lon);
    const tile = snapWorldToHexTile(wp.x, wp.y, tileMap);
    if (!tile) return null;
    return {worldX: wp.x, worldY: wp.y, tileC: tile.c, tileR: tile.r, tileKey: `${tile.c},${tile.r}`};
  }
  if (!inWorldBounds(lat, lon)) return null;
  const wp = latLonToWorld(lat, lon);
  const r = Math.round(wp.y / HEX_H);
  const c = Math.round((wp.x - ((r & 1) !== 0 ? HEX_W * 0.5 : 0)) / HEX_W);
  return {worldX: wp.x, worldY: wp.y, tileC: c, tileR: r, tileKey: `w:${c},${r}`};
}

export function normalizeKnowledgeRecords(params: {
  articles: ArticleSummary[];
  directory: DirectoryEntry[];
  geology: GeologyData | null;
  tileMap: Map<string, HexTile>;
}): HexKnowledgeItem[] {
  const {articles, directory, geology, tileMap} = params;
  const items: HexKnowledgeItem[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < articles.length; i++) {
    const a = articles[i];
    if (!a.location || a.location.length < 2) continue;
    const lon = Number(a.location[0]);
    const lat = Number(a.location[1]);
    const resolved = resolveKnowledgeTile(lat, lon, tileMap);
    if (!resolved) continue;
    const key = `article:${a.id}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const isHeritage = Boolean(a.heritage_status);
    const rawTitle = a.short_name || a.title;
    const cleanTitle = rawTitle.split(/\s*[—–:]\s*/)[0].trim() || rawTitle;
    const isSecondaryInfra = /^(oil_tapline|oil_university)$/.test(a.id);
    items.push({
      id: a.id,
      kind: 'article',
      title: cleanTitle,
      subtitle: a.subtitle,
      category: a.category || 'مقال موسوعي',
      lat,
      lon,
      eras: mapSatacEras(a.eras),
      priority: isHeritage ? 98 : isSecondaryInfra ? 62 : 82,
      articleId: a.id,
      summary: a.summary,
      sourceMeta: a.heritage_status || a.category,
      worldX: resolved.worldX,
      worldY: resolved.worldY,
      tileC: resolved.tileC,
      tileR: resolved.tileR,
      tileKey: resolved.tileKey
    });
  }

  for (let i = 0; i < directory.length; i++) {
    const d = directory[i];
    const rec = d.record;
    if (!rec) continue;
    const lon = Number(rec.lon);
    const lat = Number(rec.lat);
    const resolved = resolveKnowledgeTile(lat, lon, tileMap);
    if (!resolved) continue;
    const key = `historical:${d.entity_id || rec.id}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const isTown = rec.kind === 'towns' || rec.kind === 'cities';
    const isWaystation = rec.kind === 'waystations' || rec.kind === 'wells';
    const isNaturalLandmark = rec.kind === 'oases' || rec.kind === 'valleys' || rec.kind === 'mountains';
    const histEras: HexEraId[] =
      d.collection === 'modern'
        ? ['saudi_states', 'modern_kingdom']
        : isNaturalLandmark
          ? ['prehistoric', 'early_kingdoms', 'late_antiquity', 'prophetic_rashidun', 'islamic_eras', 'saudi_states', 'modern_kingdom']
          : isTown
            ? ['early_kingdoms', 'late_antiquity', 'prophetic_rashidun', 'islamic_eras', 'saudi_states', 'modern_kingdom']
            : isWaystation
              ? ['late_antiquity', 'prophetic_rashidun', 'islamic_eras', 'saudi_states']
              : ['early_kingdoms', 'late_antiquity', 'prophetic_rashidun', 'islamic_eras'];
    items.push({
      id: String(d.entity_id || rec.id),
      kind: 'historical',
      title: rec.name,
      subtitle: d.region_label || String(rec.region || ''),
      category: isWaystation ? 'منزل قوافل' : isTown ? 'بلدة تاريخية' : 'موضع تاريخي',
      lat,
      lon,
      eras: histEras,
      priority: isTown ? 72 : 58,
      summary: `موضع موثق في المعجم التاريخي (${d.region_label || rec.region || 'الجزيرة العربية'}).`,
      sourceMeta: rec.kind || d.collection,
      worldX: resolved.worldX,
      worldY: resolved.worldY,
      tileC: resolved.tileC,
      tileR: resolved.tileR,
      tileKey: resolved.tileKey
    });
  }

  if (geology?.records?.length) {
    for (let i = 0; i < geology.records.length; i++) {
      const g = geology.records[i];
      if (g.type === 'volcano') {
        const v = g.record;
        const lon = Number(v.lon);
        const lat = Number(v.lat);
        const resolved = resolveKnowledgeTile(lat, lon, tileMap);
        if (!resolved) continue;
        const key = `geology:v:${v.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        items.push({
          id: `volcano-${v.id}`,
          kind: 'geology',
          title: v.name,
          subtitle: v.en,
          category: v.period === 'holocene' ? 'حرة بركانية (هولوسين)' : 'حرة بركانية (بليستوسين)',
          lat,
          lon,
          eras: ['all'],
          priority: 74,
          summary: v.summary || 'حقل بركاني ضمن الإقليم الجيولوجي للجزيرة العربية.',
          sourceMeta: v.last ? `آخر نشاط: ${v.last}` : v.period,
          worldX: resolved.worldX,
          worldY: resolved.worldY,
          tileC: resolved.tileC,
          tileR: resolved.tileR,
          tileKey: resolved.tileKey
        });
      } else if (g.type === 'province') {
        const p = g.record;
        if (!p.anchor || p.anchor.length < 2) continue;
        const lon = Number(p.anchor[0]);
        const lat = Number(p.anchor[1]);
        const resolved = resolveKnowledgeTile(lat, lon, tileMap);
        if (!resolved) continue;
        const key = `geology:p:${p.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        items.push({
          id: `province-${p.id}`,
          kind: 'geology',
          title: p.name,
          subtitle: p.en,
          category:
            p.kind === 'shield'
              ? 'الدرع العربي'
              : p.kind === 'basin'
                ? 'حوض رسوبي'
                : p.kind === 'volcanic'
                  ? 'إقليم بركاني'
                  : 'بنية جيولوجية',
          lat,
          lon,
          eras: ['all'],
          priority: 52,
          summary: `إقليم جيولوجي (${p.en}) وفق خريطة المسح الجيولوجي للجزيرة العربية.`,
          sourceMeta: p.kind,
          worldX: resolved.worldX,
          worldY: resolved.worldY,
          tileC: resolved.tileC,
          tileR: resolved.tileR,
          tileKey: resolved.tileKey
        });
      }
    }
  }

  return items;
}

export function aggregateHexKnowledge(params: {
  items: HexKnowledgeItem[];
  tileMap: Map<string, HexTile>;
  activeEra: HexEraId;
  enabledKinds: Record<KnowledgeKind, boolean>;
  zoomRatio: number;
}): {clusters: HexCluster[]; filteredCount: number} {
  const {items, tileMap, activeEra, enabledKinds, zoomRatio} = params;
  const useSuperHex = zoomRatio < 1.32;
  const bucketMap = new Map<string, HexKnowledgeItem[]>();
  let filteredCount = 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!enabledKinds[item.kind]) continue;
    if (
      activeEra !== 'all' &&
      !item.eras.includes('all') &&
      !item.eras.includes(activeEra)
    ) {
      continue;
    }
    filteredCount++;
    const isWorld = item.tileKey.startsWith('w:');
    const key = isWorld
      ? zoomRatio < 0.72
        ? `ws4:${Math.floor(item.tileC / 4)},${Math.floor(item.tileR / 4)}`
        : useSuperHex
          ? `ws2:${Math.floor(item.tileC / 2)},${Math.floor(item.tileR / 2)}`
          : item.tileKey
      : useSuperHex
        ? `s:${Math.floor(item.tileC / 2)},${Math.floor(item.tileR / 2)}`
        : item.tileKey;
    let list = bucketMap.get(key);
    if (!list) {
      list = [];
      bucketMap.set(key, list);
    }
    list.push(item);
  }

  const clusters: HexCluster[] = [];
  for (const [key, list] of bucketMap.entries()) {
    list.sort((a, b) => b.priority - a.priority || a.title.localeCompare(b.title, 'ar'));
    const leadItem = list[0];
    const anchorTile: HexTile | undefined =
      tileMap.get(leadItem.tileKey) ??
      (leadItem.tileKey.startsWith('w:')
        ? {
            c: leadItem.tileC,
            r: leadItem.tileR,
            x: leadItem.worldX,
            y: leadItem.worldY,
            lat: leadItem.lat,
            lon: leadItem.lon,
            biome: 'neighbor',
            region: leadItem.subtitle || 'الامتداد القاري والعالمي',
            biomeAr: 'امتداد عالمي',
            elevationM: 0,
            seed: 0,
            isCoastal: false,
            siteId: null
          }
        : undefined);
    if (!anchorTile) continue;

    let article = 0;
    let historical = 0;
    let geology = 0;
    for (let i = 0; i < list.length; i++) {
      const k = list[i].kind;
      if (k === 'article') article++;
      else if (k === 'historical') historical++;
      else geology++;
    }

    const dominantKind: KnowledgeKind =
      article >= historical && article >= geology
        ? 'article'
        : historical >= geology
          ? 'historical'
          : 'geology';

    clusters.push({
      key,
      x: anchorTile.x,
      y: anchorTile.y,
      lat: anchorTile.lat,
      lon: anchorTile.lon,
      tile: anchorTile,
      items: list,
      counts: {article, historical, geology, total: list.length},
      dominantKind,
      leadItem,
      isMulti: list.length > 1
    });
  }

  clusters.sort(
    (a, b) =>
      b.leadItem.priority + Math.min(24, b.counts.total * 2) -
      (a.leadItem.priority + Math.min(24, a.counts.total * 2))
  );

  return {clusters, filteredCount};
}

export function boxesOverlap(a: ScreenBox, b: ScreenBox): boolean {
  return !(a.x2 <= b.x1 || a.x1 >= b.x2 || a.y2 <= b.y1 || a.y1 >= b.y2);
}

export function placeNonOverlappingLabels(params: {
  candidates: LabelCandidate[];
  obstacles: ScreenBox[];
  vw: number;
  vh: number;
  zoomTierId: HexZoomTierId;
  rightSafeInset?: number;
}): LabelPlacementResult {
  const {candidates, obstacles, vw, vh, zoomTierId, rightSafeInset = 0} = params;
  const maxLabels = zoomTierId === 'macro' ? 10 : zoomTierId === 'corridor' ? 22 : 36;
  const padX = 5;
  const padY = 4;

  const sorted = [...candidates].sort((a, b) => b.priority - a.priority);
  const occupied: ScreenBox[] = [...obstacles];
  const seenBaseTitles = new Set<string>();
  const placed: PlacedLabel[] = [];
  let suppressedCount = 0;

  const minX = 18;
  const maxX = Math.max(minX + 80, vw - rightSafeInset - 18);
  const minY = 74;
  const maxY = Math.max(minY + 40, vh - 82);

  for (let i = 0; i < sorted.length; i++) {
    const cand = sorted[i];
    if (placed.length >= maxLabels) {
      suppressedCount++;
      continue;
    }
    const baseTitle = cand.text.replace(/\s*\(\+\d+\)\s*$/, '').trim();
    if (baseTitle && seenBaseTitles.has(baseTitle)) {
      suppressedCount++;
      continue;
    }
    if (cand.sx < -40 || cand.sx > vw + 40 || cand.sy < -40 || cand.sy > vh + 40) {
      suppressedCount++;
      continue;
    }

    const halfW = cand.width * 0.5;
    const halfH = cand.height * 0.5;
    const attempts: {dir: PlacedLabel['offsetDir']; cx: number; cy: number}[] = [
      {dir: 'top', cx: cand.sx, cy: cand.sy - 20},
      {dir: 'bottom', cx: cand.sx, cy: cand.sy + 21},
      {dir: 'right', cx: cand.sx + halfW + 14, cy: cand.sy},
      {dir: 'left', cx: cand.sx - halfW - 14, cy: cand.sy}
    ];

    let chosen: PlacedLabel | null = null;
    for (let j = 0; j < attempts.length; j++) {
      const att = attempts[j];
      const box: ScreenBox = {
        x1: att.cx - halfW - padX,
        y1: att.cy - halfH - padY,
        x2: att.cx + halfW + padX,
        y2: att.cy + halfH + padY
      };
      if (box.x1 < minX || box.x2 > maxX || box.y1 < minY || box.y2 > maxY) {
        continue;
      }
      if (box.x1 < 196 && box.y2 > vh - 220) {
        continue;
      }
      let collides = false;
      for (let k = 0; k < occupied.length; k++) {
        if (boxesOverlap(box, occupied[k])) {
          collides = true;
          break;
        }
      }
      if (!collides) {
        chosen = {
          ...cand,
          box,
          cx: att.cx,
          cy: att.cy,
          offsetDir: att.dir
        };
        break;
      }
    }

    if (chosen) {
      occupied.push(chosen.box);
      if (baseTitle) seenBaseTitles.add(baseTitle);
      placed.push(chosen);
    } else {
      suppressedCount++;
    }
  }

  let overlapCount = 0;
  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      if (boxesOverlap(placed[i].box, placed[j].box)) {
        overlapCount++;
      }
    }
  }

  return {placed, suppressedCount, overlapCount};
}
