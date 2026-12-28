import {
  HEX_CITY_SITE_LIST,
  HEX_ERAS,
  HEX_REGIONAL_SITE_LIST,
  HEX_SEMANTIC_WAYPOINTS,
  HEX_SITES,
  type HexEraId,
  type HexTile
} from './hexAtlasData';

export const SAUDI_ANCHOR_SITES = [...HEX_REGIONAL_SITE_LIST, ...HEX_CITY_SITE_LIST];

export function roundRectPath(
  c2d: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  c2d.beginPath();
  c2d.moveTo(x + r, y);
  c2d.arcTo(x + w, y, x + w, y + h, r);
  c2d.arcTo(x + w, y + h, x, y + h, r);
  c2d.arcTo(x, y + h, x, y, r);
  c2d.arcTo(x, y, x + w, y, r);
  c2d.closePath();
}

export function traceHex(c2d: CanvasRenderingContext2D, x: number, y: number, r: number) {
  c2d.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 30);
    const px = x + r * Math.cos(a);
    const py = y + r * Math.sin(a);
    if (i === 0) c2d.moveTo(px, py);
    else c2d.lineTo(px, py);
  }
  c2d.closePath();
}

/** Smooth radial distance-based dim alpha (0..0.22) around active era focal sites & waypoints */
export function eraDimAlpha(t: HexTile, eraId: HexEraId): number {
  if (eraId === 'all' || eraId === 'modern_kingdom' || t.biome === 'sea' || t.biome === 'neighbor') {
    return 0;
  }
  const eraDef = HEX_ERAS.find((e) => e.id === eraId);
  if (!eraDef) return 0;
  let minDist = Infinity;
  for (const sid of eraDef.activeSites) {
    const s = HEX_SITES[sid];
    const d = Math.hypot(t.lon - s.lon, t.lat - s.lat);
    if (d < minDist) minDist = d;
  }
  for (const wp of HEX_SEMANTIC_WAYPOINTS) {
    if (wp.eras.includes(eraId)) {
      const d = Math.hypot(t.lon - wp.lon, t.lat - wp.lat) + 0.6;
      if (d < minDist) minDist = d;
    }
  }
  const u = Math.max(0, Math.min(1, (minDist - 3.4) / 4.8));
  const smooth = u * u * (3 - 2 * u);
  return smooth * 0.22;
}
