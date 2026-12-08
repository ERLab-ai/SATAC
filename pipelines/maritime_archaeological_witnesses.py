"""D19-f: bounded Red Sea archaeological candidate records; staging only."""
import json
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / 'data/discovery/maritime-archaeological-witnesses.v1.json'


def report():
    from pipelines.article_catalog import iter_catalog
    from pipelines.h3_growth import digest
    raw = json.loads(DATA.read_bytes())
    if raw['format'] != 'satac-maritime-archaeological-witnesses-v1':
        raise ValueError('unexpected maritime archaeology format')
    sources = raw['sources']
    expected_urls = {
        'aynuna': 'https://open.icm.edu.pl/items/5f0ce060-572c-4fda-8537-34109ab27101/full',
        'aynuna_upper': 'https://pamjournal.publisherspanel.com/article/145030/en',
        'umluj': 'https://archaeopresspublishing.com/ojs/index.php/PSAS/article/view/1235',
        'hijaz': 'https://ajaonline.org/field-report/1943/',
    }
    if {k: v['url'] for k, v in sources.items()} != expected_urls:
        raise ValueError('unexpected maritime archaeological source')
    catalog = {a['id']: a for _, _, rows in iter_catalog() for a in rows}
    entities = raw['entities']
    if len({e['key'] for e in entities}) != len(entities):
        raise ValueError('duplicate maritime archaeological candidate')
    claims = []
    for e in entities:
        if set(e) != {'key','kind','name','article','section','source','locator','note'}:
            raise ValueError('unexpected candidate fields (no geometry or location detail)')
        if e['article'] not in {'aynuna_leuke_kome', 'ocean'}:
            raise ValueError('unexpected article scope')
        if e['kind'] not in {'Place', 'Concept', 'Artifact'} or not e['locator'] or not e['note']:
            raise ValueError('invalid maritime archaeological witness')
        s = next(s for s in catalog[e['article']]['sections'] if s['title'] == e['section'])
        claims.append({'subject': e['key'], 'predicate': 'NAME', 'object': e['name'],
                       'source': sources[e['source']], 'locator': e['locator'], 'note': e['note'],
                       'context_article': e['article'], 'section': s['title'],
                       'section_sha256': digest({'title': s['title'], 'text': s['text']})})
    return {'version': raw['format'], 'entities': [{'key': e['key'], 'kind': e['kind']} for e in entities],
            'claims': claims, 'identity_resolution': 'not_assessed', 'geometry_asserted': False,
            'temporal_extent_asserted': False, 'individual_travel_asserted': False,
            'publication_decision': None}


def association_specs():
    from pipelines.h3_growth import digest
    r = report()
    kinds = {e['key']: e['kind'] for e in r['entities']}
    result = {}
    for c in r['claims']:
        result.setdefault(c['context_article'], []).append(
            (c['subject'], kinds[c['subject']], digest(c), c['section'], c['section_sha256']))
    return {slug: tuple(rows) for slug, rows in result.items()}


def stage(conn):
    from pipelines.literary_epigraphic_entities import stage_report
    return stage_report(conn, report())
