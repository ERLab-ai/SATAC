"""Deterministic offline curation, canonical taxonomy normalization, and anchor audit
for SATAC multilane encyclopedia growth batches.

Read-only by default: never mutates source JSON files in ``data/migration_samples``
and never writes to PostgreSQL or publishes a release. Produces a reproducible
audit report classifying every multilane record by:

  1. Canonical Arabic taxonomy category (16 standard SATAC domains instead of
     1,540 fragmented strings).
  2. Structural record kind:
     - ``ephemeral_news_or_announcement`` (short press releases, MOUs, event notices)
     - ``cultural_work_or_exhibition`` (gallery/auction/museum single-item entries)
     - ``academic_study_summary`` (single-paper empirical study abstracts)
     - ``encyclopedic_durable`` (durable geographic, historical, institutional,
       geological, ecological, or heritage overview records)
  3. Anchor clutter & scope flags (overcrowded anchors such as
     ``article:gulf_pearling`` or ``article:region_*``, and non-Saudi Gulf
     coordinate clusters requiring XXXII-E8 scope verification or re-anchoring).

Usage:
  python -m pipelines.curate_multilane_corpus
  python -m pipelines.curate_multilane_corpus --output /path/to/report.json
"""
from __future__ import annotations

import argparse
from collections import Counter
import json
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

from pipelines.article_catalog import ROOT
from pipelines.encyclopedia_growth_manifest import load_growth_manifest

FORMAT_VERSION = "satac-multilane-curation-audit-v1"

# Ordered deterministic rules mapping 1,540+ ad-hoc Arabic category strings into
# 16 canonical SATAC taxonomy labels. Every string maps to a canonical label.
TAXONOMY_RULES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("الجيولوجيا وعلوم الأرض", (
        "جيولوج", "بركان", "حرة", "رهط", "أحافير", "حفري", "معادن", "تعدين",
        "صخور", "زلزال", "زلازل", "تكتون", "طبقات", "تكوين", "كربون", "كهوف", "نفط",
    )),
    ("المياه والبحار والسواحل", (
        "مياه", "مائي", "خزان", "أودية", "وادي", "بحر", "بحري", "ساحل", "سواحل",
        "مرجان", "شعاب", "خليج", "ميناء", "موانئ", "ملاح", "لؤلؤ", "تحلية", "سدود",
    )),
    ("البيئة والحياة الفطرية والمناخ", (
        "بيئة", "طبيع", "حيوي", "نبات", "حيوان", "فطري", "بري", "محمي", "مناخ",
        "طقس", "رياح", "صحراء", "غاب", "شجر", "نخل", "زراع", "تربة", "مراعي",
    )),
    ("الآثار والنقوش والتراث العمراني", (
        "آثار", "أثري", "نقوش", "نقش", "عمران", "معمار", "تراث عمراني", "قلاع",
        "حصون", "قصور", "عمارة", "بناء", "حجري", "تراث عالمي", "متاحف", "متحف",
    )),
    ("الجغرافيا والمواضع والأقاليم", (
        "جغرافي", "مواضع", "مدن", "محافظ", "قرى", "واحات", "واحة", "مناطق", "إقليم",
        "خرائط", "مساح", "طرق", "نقل", "سكك", "سكة", "قطار", "طيران", "مطار",
    )),
    ("التاريخ الإسلامي والحضارة", (
        "إسلام", "نبو", "راشد", "خلافة", "أموي", "عباسي", "حج", "حرمين", "مكة",
        "المدينة", "مساجد", "مسجد", "فقه", "حديث", "مخطوط", "وقف", "أوقاف",
    )),
    ("الدولة السعودية والتاريخ السياسي", (
        "سعود", "توحيد", "درعية", "سياس", "دبلوماس", "ملوك", "إمارة", "دولة",
        "حكم", "نظام أساسي", "عسكرية", "معارك", "حدود",
    )),
    ("التعليم والبحث العلمي", (
        "تعليم", "جامع", "مدرس", "مدارس", "تدريب", "مهني", "بحث", "بحوث",
        "أكاديم", "مكتبات", "مكتبة", "منح", "مناهج",
    )),
    ("العلوم والتقنية والابتكار", (
        "علم", "علوم", "تقني", "تكنولوج", "طاقة", "فضاء", "فلك", "حاسوب",
        "رقمي", "هندس", "صناع", "ابتكار", "اتصالات", "كهرباء", "ذكي",
    )),
    ("الصحة والطب", (
        "صحة", "صحي", "طب", "مستشف", "وباء", "دواء", "صيدل", "تمريض", "غذاء",
    )),
    ("الاقتصاد والتجارة والمؤسسات", (
        "اقتصاد", "تجار", "أسواق", "سوق", "مؤسس", "مالي", "بنوك", "مصرف",
        "عمل أهلي", "خيري", "جمعيات", "تنمية", "استثمار", "إدارة", "بلدي", "حكوم",
    )),
    ("الأدب واللغة والإعلام", (
        "أدب", "شعر", "شعراء", "لغة", "لغو", "خط عربي", "كتب", "نشر", "صحاف",
        "إعلام", "إذاعة", "تلفزيون", "مسرح", "رواية", "قصة", "مؤلف", "أعلام",
    )),
    ("الفنون والثقافة والتراث غير المادي", (
        "فنون", "فن", "ثقاف", "تراث", "موسيق", "تشكيل", "سينما", "حرف",
        "صناعات تقليد", "أزياء", "قهوة", "سدو", "عرضة", "مهرجان", "رياضة",
    )),
    ("العلاقات الإقليمية وعبر القارات", (
        "قارات", "دولي", "عالمي", "إقليمي", "خليجي", "بحر أحمر", "محيط هندي",
    )),
    ("التاريخ القديم والقبائل والمجتمع", (
        "قديم", "ممالك", "تاريخ", "قبائل", "قبيلة", "مجتمع", "اجتماع", "أسر",
        "أنساب", "سكان", "تعداد", "ذاكرة", "وثائق", "توثيق", "أرشيف",
    )),
)
FALLBACK_CATEGORY = "معارف عامة وموضوعات متنوعة"

CANONICAL_CATEGORIES: frozenset[str] = frozenset(
    [label for label, _ in TAXONOMY_RULES] + [FALLBACK_CATEGORY]
)

GALLERY_AND_AUCTION_HOSTS: frozenset[str] = frozenset({
    "www.barjeelartfoundation.org",
    "barjeelartfoundation.org",
    "www.christies.com",
    "christies.com",
    "www.sothebys.com",
    "sothebys.com",
    "www.thethirdline.com",
    "thethirdline.com",
    "www.fannaporter.com",
    "fannaporter.com",
    "www.ivde.net",
    "ivde.net",
    "leilahellergallery.com",
    "www.leilahellergallery.com",
    "collections.qm.org.qa",
    "www.greenartgallery.com",
    "greenartgallery.com",
    "www.tabariartspace.com",
    "www.lawrieshabibi.com",
    "www.athrart.com",
    "www.meemgallery.com",
})

ACADEMIC_PAPER_HOSTS: frozenset[str] = frozenset({
    "www.sciencedirect.com",
    "sciencedirect.com",
    "www.mdpi.com",
    "mdpi.com",
    "pubmed.ncbi.nlm.nih.gov",
    "pmc.ncbi.nlm.nih.gov",
    "eric.ed.gov",
    "link.springer.com",
    "www.tandfonline.com",
    "onlinelibrary.wiley.com",
    "www.nature.com",
    "journals.plos.org",
    "www.frontiersin.org",
    "www.researchgate.net",
    "academic.oup.com",
    "www.cambridge.org",
})

NEWS_AGENCY_HOSTS: frozenset[str] = frozenset({
    "www.spa.gov.sa",
    "spa.gov.sa",
    "www.wam.ae",
    "wam.ae",
    "www.qna.org.qa",
    "qna.org.qa",
    "www.bna.bh",
    "www.kuna.net.kw",
})

EPHEMERAL_TITLE_PREFIXES: tuple[str, ...] = (
    "إطلاق ", "افتتاح ", "تدشين ", "إعلان ", "برنامج ", "اتفاق ", "اتفاقية ",
    "مذكرة ", "مبادرة ", "اختتام ", "انطلاق ", "توقيع ", "استضافة ", "تنظيم ",
    "فعاليات ", "مؤتمر ", "ندوة ", "ورشة ", "ملتقى ", "حفل ", "مشاركة ",
)

CULTURAL_WORK_TITLE_PREFIXES: tuple[str, ...] = (
    "معرض ", "«", "عمل ", "لوحة ", "منحوتة ", "فيلم ", "عرض ",
)

ACADEMIC_TITLE_PREFIXES: tuple[str, ...] = (
    "دراسة ", "مقارنة ", "تقييم ", "تحليل ", "قياس ", "اختبار ", "تجربة ",
    "مسح ", "رصد ", "تقدير ", "نمذجة ", "فحص ",
)

OVERCROWDED_ANCHOR_PREFIXES: tuple[str, ...] = (
    "article:gulf_pearling",
    "article:arabian_gulf_water_exchange",
    "article:oman_aflaj_irrigation",
    "article:region_",
)

# Non-Saudi Gulf metropolitan coordinate hubs observed with heavy clustering
NON_SAUDI_GULF_CLUSTERS: tuple[tuple[str, float, float, float], ...] = (
    ("dubai_uae", 55.27, 25.20, 0.20),
    ("sharjah_uae", 55.42, 25.36, 0.15),
    ("abu_dhabi_uae", 54.37, 24.45, 0.25),
    ("doha_qatar", 51.53, 25.29, 0.25),
    ("manama_bahrain", 50.58, 26.22, 0.15),
    ("kuwait_city", 47.98, 29.37, 0.25),
    ("muscat_oman", 58.41, 23.59, 0.25),
)


def canonicalize_category(raw_category: str | None) -> str:
    """Deterministically map any raw Arabic category string onto one of 16 canonical labels."""
    text = (raw_category or "").strip()
    if not text:
        return FALLBACK_CATEGORY
    for canonical, keywords in TAXONOMY_RULES:
        if any(kw in text for kw in keywords):
            return canonical
    return FALLBACK_CATEGORY


def _extract_hosts(article: dict[str, Any], sources_map: dict[str, Any]) -> set[str]:
    hosts: set[str] = set()
    for sid in article.get("sources") or []:
        pair = sources_map.get(sid)
        if isinstance(pair, list) and len(pair) >= 2 and isinstance(pair[1], str):
            host = (urlsplit(pair[1]).hostname or "").lower()
            if host:
                hosts.add(host)
    return hosts


def _detect_non_saudi_cluster(loc: Any) -> str | None:
    if not isinstance(loc, list) or len(loc) != 2:
        return None
    lon, lat = loc[0], loc[1]
    if not (isinstance(lon, (int, float)) and isinstance(lat, (int, float))):
        return None
    for name, cl_lon, cl_lat, tol in NON_SAUDI_GULF_CLUSTERS:
        if abs(lon - cl_lon) <= tol and abs(lat - cl_lat) <= tol:
            return name
    return None


def classify_record(
    article: dict[str, Any],
    sources_map: dict[str, Any],
    anchor: str | None = None,
) -> dict[str, Any]:
    """Classify a single staged article deterministically without mutating it."""
    title = (article.get("title") or "").strip()
    summary = (article.get("summary") or "").strip()
    sections = article.get("sections") or []
    body = " ".join((s.get("text") or s.get("body") or "") for s in sections if isinstance(s, dict))
    char_len = len(summary) + len(body)
    hosts = _extract_hosts(article, sources_map)
    eras = list(article.get("eras") or [])
    canonical_cat = canonicalize_category(article.get("category"))

    # Deterministic structural kind classification
    if hosts and hosts <= GALLERY_AND_AUCTION_HOSTS:
        record_kind = "cultural_work_or_exhibition"
    elif hosts & GALLERY_AND_AUCTION_HOSTS and title.startswith(CULTURAL_WORK_TITLE_PREFIXES):
        record_kind = "cultural_work_or_exhibition"
    elif hosts and hosts <= NEWS_AGENCY_HOSTS:
        record_kind = "ephemeral_news_or_announcement"
    elif (hosts & NEWS_AGENCY_HOSTS) and title.startswith(EPHEMERAL_TITLE_PREFIXES):
        record_kind = "ephemeral_news_or_announcement"
    elif title.startswith(EPHEMERAL_TITLE_PREFIXES) and eras == ["modern"] and char_len < 420:
        record_kind = "ephemeral_news_or_announcement"
    elif hosts and hosts <= ACADEMIC_PAPER_HOSTS and (
        title.startswith(ACADEMIC_TITLE_PREFIXES) or char_len < 420
    ):
        record_kind = "academic_study_summary"
    elif title.startswith(CULTURAL_WORK_TITLE_PREFIXES) and canonical_cat == "الفنون والثقافة والتراث غير المادي":
        record_kind = "cultural_work_or_exhibition"
    else:
        record_kind = "encyclopedic_durable"

    anchor_str = anchor or ""
    cluttered_anchor = any(anchor_str.startswith(p) for p in OVERCROWDED_ANCHOR_PREFIXES)
    non_saudi_cluster = _detect_non_saudi_cluster(article.get("location"))

    return {
        "id": article.get("id"),
        "record_kind": record_kind,
        "raw_category": article.get("category"),
        "canonical_category": canonical_cat,
        "eras": eras,
        "char_len": char_len,
        "cluttered_anchor": cluttered_anchor,
        "anchor": anchor_str,
        "non_saudi_cluster": non_saudi_cluster,
        "reanchor_recommended": cluttered_anchor or (non_saudi_cluster is not None),
        "ready_for_encyclopedia_tier": (
            record_kind == "encyclopedic_durable"
            and not cluttered_anchor
            and non_saudi_cluster is None
        ),
    }


def audit_multilane(root: Path = ROOT) -> dict[str, Any]:
    """Run read-only curation & taxonomy normalization audit over all multilane batches."""
    manifest, batches = load_growth_manifest(root / "encyclopedia_growth_manifest.v1.json")
    kind_counts: Counter[str] = Counter()
    canonical_counts: Counter[str] = Counter()
    raw_categories: set[str] = set()
    era_counts: Counter[str] = Counter()
    cluster_counts: Counter[str] = Counter()
    cluttered_anchor_count = 0
    reanchor_recommended_count = 0
    ready_count = 0
    total = 0
    batch_count = 0

    for name, expected, tier in batches:
        if tier != "multilane_staging":
            continue
        batch_count += 1
        data = json.loads((root / name).read_bytes())
        sources_map = data.get("sources") or {}
        rows = data["articles"]
        if len(rows) != expected:
            raise ValueError(f"manifest count mismatch for {name}: {len(rows)} != {expected}")
        for row in rows:
            article = row["article"]
            anchor = row.get("anchor")
            res = classify_record(article, sources_map, anchor)
            total += 1
            kind_counts[res["record_kind"]] += 1
            canonical_counts[res["canonical_category"]] += 1
            if res["raw_category"]:
                raw_categories.add(res["raw_category"])
            era_counts.update(res["eras"])
            if res["cluttered_anchor"]:
                cluttered_anchor_count += 1
            if res["non_saudi_cluster"]:
                cluster_counts[res["non_saudi_cluster"]] += 1
            if res["reanchor_recommended"]:
                reanchor_recommended_count += 1
            if res["ready_for_encyclopedia_tier"]:
                ready_count += 1

    return {
        "format": FORMAT_VERSION,
        "scope": "read-only deterministic curation audit of multilane_staging batches; no files mutated and no release published",
        "publication_decision": None,
        "baseline_plus_curated_thematic_articles": (
            manifest["baseline_catalog_articles"] + manifest["tiers"]["curated_thematic"]["articles"]
        ),
        "multilane_batches": batch_count,
        "multilane_articles": total,
        "record_kinds": dict(kind_counts.most_common()),
        "raw_distinct_categories": len(raw_categories),
        "canonical_distinct_categories": len(canonical_counts),
        "canonical_categories": dict(canonical_counts.most_common()),
        "era_memberships": dict(era_counts.most_common()),
        "cluttered_anchor_records": cluttered_anchor_count,
        "non_saudi_gulf_cluster_records": dict(cluster_counts.most_common()),
        "reanchor_recommended_records": reanchor_recommended_count,
        "direct_encyclopedia_ready_records": ready_count,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", help="Optional path to write JSON audit report")
    args = parser.parse_args()
    result = json.dumps(audit_multilane(), ensure_ascii=False, indent=2, sort_keys=True)
    if args.output:
        out = Path(args.output)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(result + "\n", encoding="utf-8", newline="\n")
    else:
        print(result)


if __name__ == "__main__":
    main()
