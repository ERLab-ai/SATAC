"""Build the full-corpus spatiotemporal index for the Aperture Full-Corpus Visual Lab.

Reads ALL real SATAC articles (500 baseline + 661 curated_thematic + 23,247 multilane),
145 historic routes, and 56 geologic records without modifying any source data or
publishing anything. Outputs a compact JSON bundle to apps/web/public/lab/aperture-corpus.json
for real-density stress testing of visual decluttering (e.g., 4,503 records over Riyadh).
"""
from __future__ import annotations

import argparse
from collections import Counter
import json
from pathlib import Path
from typing import Any

from pipelines.article_catalog import ROOT, iter_catalog
from pipelines.curate_multilane_corpus import (
    _detect_non_saudi_cluster,
    canonicalize_category,
    classify_record,
)
from pipelines.encyclopedia_growth_manifest import load_growth_manifest

DOMAINS: list[dict[str, str]] = [
    {
        "id": "strata",
        "label": "الأرض والجيولوجيا والمياه",
        "short": "الأرض والمياه",
        "color": "#e08e5a",
        "stageLabel": "مسرح الطبقات والعمق",
    },
    {
        "id": "anatomy",
        "label": "العمارة والآثار والحرف",
        "short": "العمارة والحرف",
        "color": "#ebb96c",
        "stageLabel": "مسرح التشريح والآلية",
    },
    {
        "id": "corridor",
        "label": "الطرق والموانئ والقارات",
        "short": "الممرات والقارات",
        "color": "#5ec6eb",
        "stageLabel": "مسرح التدفق والممرات",
    },
    {
        "id": "place",
        "label": "المدن والواحات والأزمنة",
        "short": "المواضع والأزمنة",
        "color": "#f5dc9f",
        "stageLabel": "مسرح تداخل الأزمنة",
    },
    {
        "id": "constellation",
        "label": "الدول والشخصيات والأدب",
        "short": "الدول والأعلام",
        "color": "#c69cf4",
        "stageLabel": "مسرح خط الحياة والشبكة",
    },
    {
        "id": "evidence",
        "label": "النقوش والشواهد والعلوم",
        "short": "الشواهد والعلوم",
        "color": "#6ce2cf",
        "stageLabel": "طاولة مقارنة الشواهد",
    },
    {
        "id": "biome",
        "label": "الطبيعة والمحميات والمناخ",
        "short": "الطبيعة والمناخ",
        "color": "#6bd194",
        "stageLabel": "مسرح الموئل والارتفاع",
    },
    {
        "id": "delta",
        "label": "التحوّلات والتنمية والقياسات",
        "short": "التحولات والقياسات",
        "color": "#f1948e",
        "stageLabel": "مسرح التحول والقياس",
    },
]

ERAS: list[dict[str, str]] = [
    {"id": "deep", "label": "العمق الجيولوجي", "span": "500 مليون – 10 آلاف ق.م", "color": "#e08e5a"},
    {"id": "ancient", "label": "الممالك القديمة", "span": "10 آلاف ق.م – 600م", "color": "#ebb96c"},
    {"id": "islamic", "label": "العصر الإسلامي", "span": "600 – 1727م", "color": "#5ec6eb"},
    {"id": "states", "label": "الدول السعودية", "span": "1727 – 1932م", "color": "#6ce2cf"},
    {"id": "modern", "label": "المملكة المعاصرة", "span": "1932 – اليوم", "color": "#c69cf4"},
]
ERA_BIT = {"deep": 1, "ancient": 2, "islamic": 4, "states": 8, "modern": 16}

RICH_STAGE_IDS = frozenset({
    "saq_aquifer",
    "formation_saq",
    "harrat_lunayyir_2009",
    "najdi_house",
    "hijazi_rawashin",
    "mustatils_landscape",
    "desalination_history",
    "hejaz_railway",
    "haramain_rail",
    "indian_ocean_monsoon",
    "chinese_ceramics_trade",
    "early_arabic_writing",
    "dadan_early_date_palms",
    "saudi_census_1974",
    "saudi_development_plans",
    "raydah_reserve",
    "hegra",
    "diriyah_origins",
    "faw",
    "hima",
})


def map_domain_idx(canonical_cat: str, raw_cat: str, title: str, art: str) -> int:
    """Deterministically map a record to one of the 8 visual stage domains."""
    blob = f"{raw_cat} {title}"
    # 0: Strata (Geology, aquifers, volcanoes, fossils, earthquakes)
    if canonical_cat == "الجيولوجيا وعلوم الأرض" or any(
        k in blob for k in ("تكوين ", "خزان ", "حرة ", "بركان", "أحافير", "أردوفيش", "صخور", "معادن", "تعدين", "زلزال")
    ):
        return 0
    # 5: Evidence (Inscriptions, manuscripts, writing, dating, astronomy/science witnesses)
    if any(k in blob for k in ("نقش", "نقوش", "مخطوط", "كربون", "تأريخ", "شاهد", "خط الجزم", "خط عربي")):
        return 5
    # 2: Corridor (Routes, ports, railways, cross-continental trade/maritime)
    if canonical_cat == "العلاقات الإقليمية وعبر القارات" or art in ("route", "port") or any(
        k in blob for k in ("درب ", "طريق ", "سكة ", "قطار ", "ميناء", "موانئ", "ملاح", "قوافل", "المحيط الهندي", "خزف", "عبر القارات", "طيران", "مطار")
    ):
        return 2
    # 6: Biome (Nature, biodiversity, reserves, climate, coasts/coral/water)
    if canonical_cat in ("البيئة والحياة الفطرية والمناخ", "المياه والبحار والسواحل") and not any(
        k in blob for k in ("تحلية", "سد", "أفلاج", "خزان", "ري ", "زراع")
    ):
        return 6
    # 1: Anatomy (Architecture, crafts, tools, stone structures, irrigation, desalination, arts)
    if canonical_cat in ("الآثار والنقوش والتراث العمراني", "الفنون والثقافة والتراث غير المادي") or art in ("tomb", "terrace", "dam") or any(
        k in blob for k in ("عمارة", "بيت ", "روشان", "مستطيل", "قصر ", "قلعة", "حصن", "حرف", "سدو", "فخار", "تحلية", "ري ", "زراع", "متحف", "معرض")
    ):
        return 1
    # 4: Constellation (States, people, tribes, literature, Islamic history)
    if canonical_cat in (
        "الدولة السعودية والتاريخ السياسي",
        "التاريخ الإسلامي والحضارة",
        "الأدب واللغة والإعلام",
        "التاريخ القديم والقبائل والمجتمع",
    ):
        return 4
    # 3: Place stratigraphy (Geography, cities, oases, regions)
    if canonical_cat == "الجغرافيا والمواضع والأقاليم" or art == "oasis":
        return 3
    # 7: Delta & Measurements (Economy, education, health, science/tech, modern transformation)
    return 7


def _era_mask(eras: list[str] | None) -> int:
    mask = 0
    for e in eras or []:
        mask |= ERA_BIT.get(str(e).lower().strip(), 0)
    return mask or ERA_BIT["modern"]


def _short_text(text: str | None, limit: int = 155) -> str:
    s = " ".join((text or "").split())
    if len(s) <= limit:
        return s
    return s[: limit - 1].rstrip() + "…"


def build_index(output: Path) -> dict[str, Any]:
    records: list[list[Any]] = []
    id_to_idx: dict[str, int] = {}
    categories: list[str] = []
    cat_to_idx: dict[str, int] = {}
    raw_related: list[tuple[int, list[str]]] = []
    curated_sections: dict[str, dict[str, Any]] = {}

    tier_counts = Counter()
    domain_counts = Counter()
    era_counts = Counter()
    non_saudi_gulf = 0

    def add_article(
        article: dict[str, Any],
        sources_map: dict[str, Any],
        *,
        tier: int,
        anchor: str | None = None,
        store_details: bool = False,
    ) -> None:
        nonlocal non_saudi_gulf
        aid = str(article.get("id") or "").strip()
        if not aid or aid in id_to_idx:
            return
        loc = article.get("location")
        if not isinstance(loc, list) or len(loc) != 2:
            return
        try:
            lon = round(float(loc[0]), 4)
            lat = round(float(loc[1]), 4)
        except (TypeError, ValueError):
            return
        if not (-180.0 <= lon <= 180.0 and -65.0 <= lat <= 82.0):
            return

        title = str(article.get("short_name") or article.get("title") or aid).strip()
        full_title = str(article.get("title") or title).strip()
        raw_cat = str(article.get("category") or "").strip()
        canonical_cat = canonicalize_category(raw_cat)
        art = str(article.get("art") or "").strip()
        domain_idx = map_domain_idx(canonical_cat, raw_cat, full_title, art)
        emask = _era_mask(article.get("eras"))

        flags = 0
        if tier > 0 and _detect_non_saudi_cluster(loc):
            flags |= 1
            non_saudi_gulf += 1
        if article.get("heritage_status"):
            flags |= 2
        if aid in RICH_STAGE_IDS:
            flags |= 4

        if canonical_cat not in cat_to_idx:
            cat_to_idx[canonical_cat] = len(categories)
            categories.append(canonical_cat)
        cat_idx = cat_to_idx[canonical_cat]

        idx = len(records)
        id_to_idx[aid] = idx
        records.append([
            aid,
            title,
            lon,
            lat,
            emask,
            domain_idx,
            tier,
            flags,
            _short_text(article.get("summary") or article.get("subtitle"), 115),
            cat_idx,
        ])

        tier_counts[tier] += 1
        domain_counts[domain_idx] += 1
        for e_name, bit in ERA_BIT.items():
            if emask & bit:
                era_counts[e_name] += 1

        rel = article.get("related")
        if isinstance(rel, list) and rel:
            raw_related.append((idx, [str(x) for x in rel if isinstance(x, str)]))

        if store_details:
            secs = [
                {
                    "title": str(s.get("title") or ""),
                    "text": _short_text(s.get("text") or s.get("body"), 420),
                }
                for s in (article.get("sections") or [])[:4]
                if isinstance(s, dict)
            ]
            curated_sections[aid] = {
                "fullTitle": full_title,
                "subtitle": str(article.get("subtitle") or ""),
                "category": raw_cat or canonical_cat,
                "heritage": str(article.get("heritage_status") or ""),
                "sections": secs,
            }

    # 1. Baseline 500 articles (tier 0 = curated_core)
    for _name, doc, rows in iter_catalog():
        sources_map = doc.get("sources") if isinstance(doc, dict) else {}
        for a in rows:
            add_article(a, sources_map or {}, tier=0, store_details=True)

    # 2. Growth manifest batches (curated_thematic -> tier 0; multilane -> tier 1/2 via curator)
    _, entries = load_growth_manifest()
    for name, _count, manifest_tier in entries:
        doc = json.loads((ROOT / name).read_text(encoding="utf-8"))
        sources_map = doc.get("sources") if isinstance(doc, dict) else {}
        rows = doc.get("articles", doc if isinstance(doc, list) else [])
        for item in rows:
            if isinstance(item, dict) and "article" in item:
                a = item["article"]
                anchor = item.get("anchor")
            else:
                a = item
                anchor = None
            if not isinstance(a, dict):
                continue
            if manifest_tier == "curated_thematic":
                add_article(a, sources_map or {}, tier=0, anchor=anchor, store_details=True)
            else:
                cls = classify_record(a, sources_map or {}, anchor=anchor)
                rec_tier = 2 if cls["record_kind"] == "ephemeral_news_or_announcement" else 1
                add_article(a, sources_map or {}, tier=rec_tier, anchor=anchor, store_details=False)

    # Resolve cross-links to compact integer pairs (prioritize curated & cross-location threads)
    link_set: set[tuple[int, int]] = set()
    for src_idx, targets in raw_related:
        src_rec = records[src_idx]
        for t_id in targets:
            dst_idx = id_to_idx.get(t_id)
            if dst_idx is not None and dst_idx != src_idx:
                dst_rec = records[dst_idx]
                if src_rec[6] == 0 or dst_rec[6] == 0 or (abs(src_rec[2] - dst_rec[2]) > 0.25 or abs(src_rec[3] - dst_rec[3]) > 0.25):
                    pair = (src_idx, dst_idx) if src_idx < dst_idx else (dst_idx, src_idx)
                    link_set.add(pair)
    links = sorted([a, b] for a, b in link_set)

    # Load historic routes (145 segments)
    routes_raw = json.loads((ROOT / "routes.v0.13.json").read_text(encoding="utf-8"))
    routes = [
        [[round(float(pt[0]), 3), round(float(pt[1]), 3)] for pt in seg["coordinates"]]
        for seg in routes_raw
        if isinstance(seg, dict) and isinstance(seg.get("coordinates"), list) and len(seg["coordinates"]) >= 2
    ]

    # Load geology reference anchors
    geo_raw = json.loads((ROOT / "geology.v0.13.json").read_text(encoding="utf-8"))
    geology = []
    for v in geo_raw.get("volcanoes", []):
        geology.append([v["name"], round(float(v["lon"]), 3), round(float(v["lat"]), 3), "volcano"])
    for p in geo_raw.get("provinces", []):
        anc = p.get("anchor")
        if isinstance(anc, list) and len(anc) == 2:
            geology.append([p["name"], round(float(anc[0]), 3), round(float(anc[1]), 3), p.get("kind", "province")])

    payload = {
        "format": "satac-aperture-full-corpus-lab-v1",
        "counts": {
            "total": len(records),
            "curated_core": tier_counts[0],
            "durable_corpus": tier_counts[1],
            "archive_stream": tier_counts[2],
            "non_saudi_gulf": non_saudi_gulf,
            "links": len(links),
            "routes": len(routes),
            "geology": len(geology),
        },
        "domainCounts": [domain_counts[i] for i in range(len(DOMAINS))],
        "eraCounts": {e["id"]: era_counts[e["id"]] for e in ERAS},
        "domains": DOMAINS,
        "eras": ERAS,
        "categories": categories,
        "records": records,
        "details": curated_sections,
        "links": links,
        "routes": routes,
        "geology": geology,
    }

    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return {
        "output": str(output),
        "bytes": output.stat().st_size,
        "counts": payload["counts"],
        "domainCounts": dict(zip([d["id"] for d in DOMAINS], payload["domainCounts"])),
        "eraCounts": payload["eraCounts"],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("apps/web/public/lab/aperture-corpus.json"),
    )
    args = parser.parse_args()
    summary = build_index(args.output)
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
