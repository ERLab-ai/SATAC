"""D15-b: real archive and recorded editorial/knowledge growth, disposable CI clone only."""
import json
import os
import unittest
from unittest.mock import patch
from uuid import UUID, uuid4

import psycopg
from psycopg.conninfo import conninfo_to_dict
from fastapi.testclient import TestClient
from apps.api.main import app, _ARTICLE_ENTITY_CONTEXTS, _article_knowledge_entities, _claim_article_contexts, query_claims
from psycopg.rows import dict_row
from pipelines.literary_epigraphic_entities import stage as stage_entities, candidate_report, MANIFEST
from pipelines.stage_h3_domestic_enrichment import stage as stage_article
from pipelines.literary_text_excerpt import stage as stage_excerpt, report as excerpt_report
from pipelines.literary_text_reading import stage as stage_reading, report as reading_report
from pipelines.murayghan_witnesses import stage as stage_witnesses, report as witnesses_report
from pipelines.multidomain_knowledge import stage as stage_multidomain, report as multidomain_report
from pipelines.multidomain_editorial import stage as stage_context, GROUPS, association_specs
from pipelines.cultural_journeys import stage as stage_journeys, report as journey_report
from pipelines.natural_concepts import stage as stage_natural, report as natural_report, association_specs as natural_specs
from pipelines.wolf_taxonomy import stage as stage_taxa, report as taxa_report, association_specs as taxa_specs
from pipelines.wolf_occurrence import stage as stage_occurrence, report as occurrence_report
from pipelines.biodiversity_taxa import stage as stage_biodiversity, report as biodiversity_report, association_specs as biodiversity_specs
from pipelines.deep_history_concepts import stage as stage_deep_history, report as deep_history_report, association_specs as deep_history_specs
from pipelines.stratigraphic_age import stage as stage_stratigraphic, report as stratigraphic_report, association_specs as stratigraphic_specs
from pipelines.ordovician_rock_units import stage as stage_ordovician, report as ordovician_report, association_specs as ordovician_specs
from pipelines.diplomatic_connections import stage as stage_diplomatic, report as diplomatic_report, association_specs as diplomatic_specs
from pipelines.pilgrimage_infrastructure import stage as stage_pilgrimage, report as pilgrimage_report, association_specs as pilgrimage_specs
from pipelines.pilgrimage_stations import stage as stage_stations, report as station_report, association_specs as station_specs
from pipelines.jeddah_maritime_concepts import stage as stage_maritime, report as maritime_report, association_specs as maritime_specs
from pipelines.maritime_historical_witnesses import stage as stage_sea_witnesses, report as sea_witness_report, association_specs as sea_witness_specs
from pipelines.maritime_archaeological_witnesses import stage as stage_sea_archaeology, report as sea_archaeology_report, association_specs as sea_archaeology_specs
from pipelines.commodity_exchange_witnesses import stage as stage_commodities, report as commodity_report, association_specs as commodity_specs
from pipelines.economic_institution_witnesses import stage as stage_economic, report as economic_report, association_specs as economic_specs
from pipelines.urban_oasis_market_concepts import stage as stage_urban_oasis, report as urban_oasis_report, association_specs as urban_oasis_specs
from pipelines.traditional_resource_concepts import stage as stage_resources, report as resource_report, association_specs as resource_specs
from pipelines.traditional_craft_witnesses import stage as stage_crafts, report as craft_report, association_specs as craft_specs
from pipelines.mining_metallurgy_concepts import stage as stage_mining, report as mining_report, association_specs as mining_specs
from pipelines.land_transport_concepts import stage as stage_transport, report as transport_report, association_specs as transport_specs
from pipelines.communication_witnesses import stage as stage_communication, report as communication_report, association_specs as communication_specs
from pipelines.education_knowledge_witnesses import stage as stage_education, report as education_report, association_specs as education_specs
from pipelines.health_history_concepts import stage as stage_health, report as health_report, association_specs as health_specs
from pipelines.astronomy_timekeeping_witnesses import stage as stage_astronomy, report as astronomy_report, association_specs as astronomy_specs
from pipelines.historical_cartography_witnesses import stage as stage_cartography, report as cartography_report, association_specs as cartography_specs
from pipelines.physical_environment_witnesses import stage as stage_physical, report as physical_report, association_specs as physical_specs
from pipelines.watershed_coastal_ecology_witnesses import stage as stage_watershed, report as watershed_report, association_specs as watershed_specs
from pipelines.landscape_prehistory_witnesses import stage as stage_landscape, report as landscape_report, association_specs as landscape_specs
from pipelines.ancient_civilization_witnesses import stage as stage_ancient, report as ancient_report, association_specs as ancient_specs
from pipelines.ancient_polity_witnesses import stage as stage_polity, report as polity_report, association_specs as polity_specs
from pipelines.natural_history_witnesses import stage as stage_nathistory, report as nathistory_report, association_specs as nathistory_specs
from pipelines.arab_formation_age import stage as stage_arab_age, report as arab_age_report, association_specs as arab_age_specs
from pipelines.umluj_earthquake_witness import stage as stage_quake, report as quake_report, association_specs as quake_specs
from pipelines.red_sea_earthquake_1979 import stage as stage_quake79, report as quake79_report, association_specs as quake79_specs
from pipelines.al_wajh_sampling_events import stage as stage_sampling, report as sampling_report, association_specs as sampling_specs
from pipelines.coral_age_witnesses import stage as stage_coral_age, report as coral_age_report, association_specs as coral_age_specs
from pipelines.sheybarah_witnesses import stage as stage_sheybarah, report as sheybarah_report, association_specs as sheybarah_specs

BASE = UUID("a3700000-0000-4000-8000-000000000004")
ORIGINAL_ARCHIVE = UUID("a3700000-0000-4000-8000-000000000003")
# These three exact recorded successors are already members of BASE.
REUSED_CONTEXTS = {"qasim_formation_ordinal", "al_falah_schools", "farasan_biosphere"}
RELEASE = UUID("d1400000-0000-4000-8000-000000000003")
DB = "satac_d14_rehearsal"


@unittest.skipUnless(os.environ.get("SATAC_D14_REHEARSAL") == "1", "isolated D14 clone only")
class CombinedLiteraryRelease(unittest.TestCase):
    def test_combined_archive_and_public_read(self):
        for key in ("SATAC_ADMIN_TEST_DSN", "SATAC_READER_DSN"):
            config = conninfo_to_dict(os.environ[key])
            self.assertEqual(config.get("dbname"), DB)
            self.assertEqual(config.get("host"), "127.0.0.1")
        client = TestClient(app)

        def get(path, release=RELEASE, status=200, **params):
            response = client.get(path, params={"release": str(release), **params})
            self.assertEqual(response.status_code, status, response.text)
            return response.json()

        runs = json.loads(MANIFEST.read_bytes())["runs"]
        self.assertEqual(len(runs), 3)
        earlier_contexts=association_specs()
        contexts={**earlier_contexts,**natural_specs()}
        for slug, specs in taxa_specs().items():
            contexts[slug]=contexts.get(slug,())+specs
        for slug, specs in biodiversity_specs().items():
            self.assertNotIn(slug,contexts)
            contexts[slug]=specs
        for slug,specs in deep_history_specs().items():
            self.assertNotIn(slug,contexts)
            contexts[slug]=specs
        for slug,specs in stratigraphic_specs().items():
            contexts[slug]=contexts[slug]+specs
        for slug,specs in ordovician_specs().items():
            contexts[slug]=contexts[slug]+specs
        for slug,specs in diplomatic_specs().items():
            self.assertNotIn(slug,contexts)
            contexts[slug]=specs
        for slug,specs in pilgrimage_specs().items():
            self.assertNotIn(slug,contexts)
            contexts[slug]=specs
        for slug,specs in station_specs().items():
            contexts[slug]=contexts.get(slug,())+specs
        for slug,specs in maritime_specs().items():
            self.assertNotIn(slug,contexts)
            contexts[slug]=specs
        for slug,specs in sea_witness_specs().items():
            contexts[slug]=contexts.get(slug,())+specs
        for slug,specs in sea_archaeology_specs().items():
            contexts[slug]=contexts.get(slug,())+specs
        for slug,specs in commodity_specs().items():
            self.assertNotIn(slug,contexts)
            contexts[slug]=specs
        for slug,specs in economic_specs().items():
            self.assertNotIn(slug,contexts)
            contexts[slug]=specs
        for slug,specs in urban_oasis_specs().items():
            self.assertNotIn(slug,contexts)
            contexts[slug]=specs
        for slug,specs in resource_specs().items():
            self.assertNotIn(slug,contexts)
            contexts[slug]=specs
        for slug,specs in craft_specs().items():
            self.assertNotIn(slug,contexts)
            contexts[slug]=specs
        for slug,specs in mining_specs().items():
            self.assertNotIn(slug,contexts)
            contexts[slug]=specs
        for slug,specs in transport_specs().items():
            self.assertNotIn(slug,contexts)
            contexts[slug]=specs
        for slug,specs in communication_specs().items():
            self.assertNotIn(slug,contexts)
            contexts[slug]=specs
        for slug,specs in education_specs().items():
            self.assertNotIn(slug,contexts)
            contexts[slug]=specs
        for slug,specs in health_specs().items():
            self.assertNotIn(slug,contexts)
            contexts[slug]=specs
        for slug,specs in astronomy_specs().items():
            self.assertNotIn(slug,contexts)
            contexts[slug]=specs
        for slug,specs in cartography_specs().items():
            self.assertNotIn(slug,contexts)
            contexts[slug]=specs
        for slug,specs in physical_specs().items():
            self.assertNotIn(slug,contexts)
            contexts[slug]=specs
        for slug,specs in watershed_specs().items():
            self.assertNotIn(slug,contexts)
            contexts[slug]=specs
        for slug,specs in landscape_specs().items():
            self.assertNotIn(slug,contexts)
            contexts[slug]=specs
        for slug,specs in ancient_specs().items():
            self.assertNotIn(slug,contexts)
            contexts[slug]=specs
        for slug,specs in polity_specs().items():
            self.assertNotIn(slug,contexts)
            contexts[slug]=specs
        for slug,specs in nathistory_specs().items():
            self.assertNotIn(slug,contexts)
            contexts[slug]=specs
        for slug,specs in arab_age_specs().items():
            contexts[slug]=contexts[slug]+specs
        for slug,specs in quake_specs().items():
            contexts[slug]=contexts[slug]+specs
        for slug,specs in quake79_specs().items():
            contexts[slug]=contexts[slug]+specs
        contexts.update(sampling_specs())
        contexts.update(coral_age_specs())
        contexts.update(sheybarah_specs())
        self.assertEqual(contexts,{slug:_ARTICLE_ENTITY_CONTEXTS[slug] for slug in contexts})
        self.assertEqual(sum(len(v) for v in contexts.values()),159)
        runs.extend({"article_id":slug,"seed_id":seed} for slug,seed,_,_ in GROUPS)
        runs.extend([{"article_id":"farasan_biosphere","seed_id":"farasan-habitats"},
                     {"article_id":"arabian_wolf_genetics","seed_id":"wolf-fauna"}])
        self.assertEqual(len({r["article_id"] for r in runs}),9)
        retained_contexts=set(biodiversity_specs()) | set(deep_history_specs()) | set(diplomatic_specs()) | set(pilgrimage_specs()) | set(station_specs()) | set(maritime_specs()) | set(sea_witness_specs()) | set(sea_archaeology_specs()) | set(commodity_specs()) | set(economic_specs()) | set(urban_oasis_specs()) | set(resource_specs()) | set(craft_specs()) | set(mining_specs()) | set(transport_specs()) | set(communication_specs()) | set(education_specs()) | set(health_specs()) | set(astronomy_specs()) | set(cartography_specs()) | set(physical_specs()) | set(watershed_specs()) | set(landscape_specs()) | set(ancient_specs()) | set(polity_specs()) | set(nathistory_specs())
        retained_contexts.update(sampling_specs())
        retained_contexts.update(coral_age_specs())
        retained_contexts.update(sheybarah_specs())
        runs.extend({"article_id":slug,"seed_id":None} for slug in sorted(retained_contexts))
        self.assertEqual(len({r["article_id"] for r in runs}),100)
        with psycopg.connect(os.environ["SATAC_ADMIN_TEST_DSN"]) as conn:
            self.assertEqual(conn.execute("SELECT current_database()").fetchone()[0], DB)
            prior = conn.execute("SELECT release_id FROM knowledge.current_release").fetchone()[0]
            self.assertTrue(conn.execute("SELECT knowledge.verify_release(%s)", (BASE,)).fetchone()[0])
            base_members = [r[0] for r in conn.execute(
                "SELECT version_id FROM knowledge.release_member WHERE release_id=%s ORDER BY version_id", (BASE,))]
            before = {r["article_id"]: get("/api/v1/articles/" + r["article_id"], BASE,
                      include_knowledge_entities="true") for r in runs}
            self.assertTrue(all(not a["knowledge_entities"] for a in before.values()))
            replacements = {}
            reused = {}
            retained = {}
            for run in runs:
                slug = run["article_id"]
                old = conn.execute("""SELECT version_id FROM public_read.articles
                    WHERE release_id=%s AND article->>'id'=%s""", (BASE, slug)).fetchone()[0]
                if slug in retained_contexts:
                    retained[slug]=old
                    continue
                if slug in REUSED_CONTEXTS:
                    # Reconstruct the recorded successor from its actual original,
                    # not from the enriched snapshot. Require the identical member.
                    predecessor = conn.execute("""SELECT version_id FROM public_read.articles
                        WHERE release_id=%s AND article->>'id'=%s""",
                        (ORIGINAL_ARCHIVE,slug)).fetchone()[0]
                    self.assertNotEqual(predecessor,old,slug)
                    self.assertEqual(conn.execute("SELECT supersedes_id FROM knowledge.claim_version WHERE id=%s",
                                                  (old,)).fetchone()[0],predecessor,slug)
                    replay_one = (lambda vid: stage_context(conn,slug,vid)) if slug in earlier_contexts else (lambda vid: stage_article(conn,run["seed_id"],vid))
                    self.assertEqual(replay_one(predecessor),old,slug)
                    with self.assertRaisesRegex(ValueError,"expected eligible original article snapshot not found"):
                        replay_one(old)
                    reused[slug]=old
                    continue
                stage_one = (lambda: stage_context(conn,slug,old)) if slug in earlier_contexts else (lambda: stage_article(conn,run["seed_id"],old))
                new=stage_one()
                self.assertEqual(new,stage_one())
                replacements[old] = new
            self.assertEqual(set(reused),REUSED_CONTEXTS)
            self.assertEqual(len(replacements), 6)
            self.assertTrue(set(reused.values()) <= set(base_members))
            self.assertFalse(set(reused.values()) & set(replacements))
            staged = stage_entities(conn)
            self.assertEqual(staged, stage_entities(conn))
            ids = staged["entities"]
            versions = [UUID(v) for v in staged["staged_versions"]]
            self.assertEqual(len(set(versions)), 7)
            excerpt = stage_excerpt(conn)
            self.assertEqual(excerpt,stage_excerpt(conn))
            versions.append(excerpt)
            self.assertEqual(len(set(versions)),8)
            full_reading=stage_reading(conn)
            self.assertEqual(full_reading,stage_reading(conn))
            versions.append(full_reading)
            self.assertEqual(len(set(versions)),9)
            witnesses=stage_witnesses(conn)
            self.assertEqual(witnesses,stage_witnesses(conn))
            self.assertEqual(ids['abraha'],witnesses['entities']['abraha'])
            ids.update(witnesses['entities'])
            versions.extend(UUID(v) for v in witnesses['staged_versions'])
            self.assertEqual(len(set(versions)),12)
            growth=stage_multidomain(conn)
            self.assertEqual(growth,stage_multidomain(conn))
            self.assertFalse(set(ids)&set(growth["entities"]))
            ids.update(growth["entities"])
            versions.extend(UUID(v) for v in growth["staged_versions"])
            self.assertEqual(len(set(versions)),28)
            natural=stage_natural(conn)
            self.assertEqual(natural,stage_natural(conn))
            self.assertFalse(set(ids)&set(natural["entities"]))
            ids.update(natural["entities"])
            versions.extend(UUID(v) for v in natural["staged_versions"])
            self.assertEqual(len(set(versions)),34)
            taxa=stage_taxa(conn)
            self.assertEqual(taxa,stage_taxa(conn))
            self.assertFalse(set(ids)&set(taxa['entities']))
            ids.update(taxa['entities'])
            versions.extend(UUID(v) for v in taxa['staged_versions'])
            self.assertEqual(len(set(versions)),37)
            child=ids['taxon-canis-lupus-arabs']
            parent=ids['taxon-canis-lupus']
            concept=ids['field-wildlife-monitoring']
            for subject,obj in ((child,concept),(concept,parent),(child,child)):
                with self.assertRaises(psycopg.errors.CheckViolation):
                    with conn.transaction():
                        cid=uuid4()
                        conn.execute('INSERT INTO knowledge.claim(id) VALUES(%s)',(cid,))
                        conn.execute("""INSERT INTO knowledge.claim_version(id,claim_id,subject_id,predicate,object_id)
                            VALUES(%s,%s,%s,'TAXON_PARENT',%s)""",(uuid4(),cid,subject,obj))
            occurrence=stage_occurrence(conn)
            self.assertEqual(occurrence,stage_occurrence(conn))
            self.assertEqual(occurrence["entities"]["taxon-canis-lupus-arabs"],child)
            scope=occurrence["entities"]["wolf-study-area-tabuk-2025"]
            self.assertNotIn(scope,ids.values())
            versions.extend(UUID(v) for v in occurrence["staged_versions"])
            self.assertEqual(len(set(versions)),39)
            for subject,obj in ((concept,scope),(child,parent)):
                with self.assertRaises(psycopg.errors.CheckViolation):
                    with conn.transaction():
                        cid=uuid4()
                        conn.execute("INSERT INTO knowledge.claim(id) VALUES(%s)",(cid,))
                        conn.execute("""INSERT INTO knowledge.claim_version(id,claim_id,subject_id,predicate,object_id)
                            VALUES(%s,%s,%s,'TAXON_RECORDED_IN',%s)""",(uuid4(),cid,subject,obj))
            biodiversity=stage_biodiversity(conn)
            self.assertEqual(biodiversity,stage_biodiversity(conn))
            self.assertEqual(biodiversity["entities"]["seagrass-meadows"],ids["seagrass-meadows"])
            new_taxa={k:v for k,v in biodiversity["entities"].items() if k!="seagrass-meadows"}
            self.assertFalse(set(ids)&set(new_taxa))
            ids.update(new_taxa)
            versions.extend(UUID(v) for v in biodiversity["staged_versions"])
            self.assertEqual(len(set(versions)),43)
            turtle=ids["taxon-chelonia-mydas"]
            meadow=ids["seagrass-meadows"]
            for subject,obj in ((concept,meadow),(turtle,parent),(turtle,scope)):
                with self.assertRaises(psycopg.errors.CheckViolation):
                    with conn.transaction():
                        cid=uuid4()
                        conn.execute("INSERT INTO knowledge.claim(id) VALUES(%s)",(cid,))
                        conn.execute("""INSERT INTO knowledge.claim_version(id,claim_id,subject_id,predicate,object_id)
                            VALUES(%s,%s,%s,'TAXON_USES_HABITAT',%s)""",(uuid4(),cid,subject,obj))
            self.assertEqual(set(retained),retained_contexts)
            self.assertTrue(set(retained.values()) <= set(base_members))
            self.assertFalse(set(retained.values()) & set(replacements))
            deep=stage_deep_history(conn)
            self.assertEqual(deep,stage_deep_history(conn))
            self.assertFalse(set(ids)&set(deep["entities"]))
            ids.update(deep["entities"])
            versions.extend(UUID(v) for v in deep["staged_versions"])
            self.assertEqual(len(set(versions)),48)
            strata=stage_stratigraphic(conn)
            self.assertEqual(strata,stage_stratigraphic(conn))
            self.assertFalse(set(ids)&set(strata['entities']))
            ids.update(strata['entities'])
            versions.extend(UUID(v) for v in strata['staged_versions'])
            self.assertEqual(len(set(versions)),51)
            ordovician=stage_ordovician(conn)
            self.assertEqual(ordovician,stage_ordovician(conn))
            self.assertFalse(set(ids)&set(ordovician["entities"]))
            ids.update(ordovician["entities"])
            versions.extend(UUID(v) for v in ordovician["staged_versions"])
            self.assertEqual(len(set(versions)),59)
            diplomatic=stage_diplomatic(conn)
            self.assertEqual(diplomatic,stage_diplomatic(conn))
            self.assertFalse(set(ids)&set(diplomatic['entities']))
            ids.update(diplomatic['entities'])
            versions.extend(UUID(v) for v in diplomatic['staged_versions'])
            self.assertEqual(len(set(versions)),65)
            pilgrimage=stage_pilgrimage(conn)
            self.assertEqual(pilgrimage,stage_pilgrimage(conn))
            self.assertFalse(set(ids)&set(pilgrimage['entities']))
            ids.update(pilgrimage['entities'])
            versions.extend(UUID(v) for v in pilgrimage['staged_versions'])
            self.assertEqual(len(set(versions)),73)
            stations=stage_stations(conn)
            self.assertEqual(stations,stage_stations(conn))
            self.assertFalse(set(ids)&set(stations['entities']))
            ids.update(stations['entities'])
            versions.extend(UUID(v) for v in stations['staged_versions'])
            self.assertEqual(len(set(versions)),76)
            maritime=stage_maritime(conn)
            self.assertEqual(maritime,stage_maritime(conn))
            self.assertFalse(set(ids)&set(maritime['entities']))
            ids.update(maritime['entities'])
            versions.extend(UUID(v) for v in maritime['staged_versions'])
            self.assertEqual(len(set(versions)),81)
            sea_witnesses=stage_sea_witnesses(conn)
            self.assertEqual(sea_witnesses,stage_sea_witnesses(conn))
            self.assertFalse(set(ids)&set(sea_witnesses["entities"]))
            ids.update(sea_witnesses["entities"])
            versions.extend(UUID(v) for v in sea_witnesses["staged_versions"])
            self.assertEqual(len(set(versions)),86)
            sea_archaeology=stage_sea_archaeology(conn)
            self.assertEqual(sea_archaeology,stage_sea_archaeology(conn))
            self.assertFalse(set(ids)&set(sea_archaeology["entities"]))
            ids.update(sea_archaeology["entities"])
            versions.extend(UUID(v) for v in sea_archaeology["staged_versions"])
            self.assertEqual(len(set(versions)),92)
            commodities=stage_commodities(conn)
            self.assertEqual(commodities,stage_commodities(conn))
            self.assertFalse(set(ids)&set(commodities["entities"]))
            ids.update(commodities["entities"])
            versions.extend(UUID(v) for v in commodities["staged_versions"])
            self.assertEqual(len(set(versions)),97)
            economic=stage_economic(conn)
            self.assertEqual(economic,stage_economic(conn))
            self.assertFalse(set(ids)&set(economic["entities"]))
            ids.update(economic["entities"])
            versions.extend(UUID(v) for v in economic["staged_versions"])
            self.assertEqual(len(set(versions)),102)
            urban_oasis=stage_urban_oasis(conn)
            self.assertEqual(urban_oasis,stage_urban_oasis(conn))
            self.assertFalse(set(ids)&set(urban_oasis["entities"]))
            ids.update(urban_oasis["entities"])
            versions.extend(UUID(v) for v in urban_oasis["staged_versions"])
            self.assertEqual(len(set(versions)),107)
            resources=stage_resources(conn)
            self.assertEqual(resources,stage_resources(conn))
            self.assertFalse(set(ids)&set(resources["entities"]))
            ids.update(resources["entities"])
            versions.extend(UUID(v) for v in resources["staged_versions"])
            self.assertEqual(len(set(versions)),113)
            crafts=stage_crafts(conn)
            self.assertEqual(crafts,stage_crafts(conn))
            self.assertFalse(set(ids)&set(crafts["entities"]))
            ids.update(crafts["entities"])
            versions.extend(UUID(v) for v in crafts["staged_versions"])
            self.assertEqual(len(set(versions)),119)
            mining=stage_mining(conn)
            self.assertEqual(mining,stage_mining(conn))
            self.assertFalse(set(ids)&set(mining["entities"]))
            ids.update(mining["entities"])
            versions.extend(UUID(v) for v in mining["staged_versions"])
            self.assertEqual(len(set(versions)),124)
            transport=stage_transport(conn)
            self.assertEqual(transport,stage_transport(conn))
            self.assertFalse(set(ids)&set(transport["entities"]))
            ids.update(transport["entities"])
            versions.extend(UUID(v) for v in transport["staged_versions"])
            self.assertEqual(len(set(versions)),129)
            communication=stage_communication(conn)
            self.assertEqual(communication,stage_communication(conn))
            self.assertFalse(set(ids)&set(communication["entities"]))
            ids.update(communication["entities"])
            versions.extend(UUID(v) for v in communication["staged_versions"])
            self.assertEqual(len(set(versions)),134)
            education=stage_education(conn)
            self.assertEqual(education,stage_education(conn))
            self.assertFalse(set(ids)&set(education["entities"]))
            ids.update(education["entities"])
            versions.extend(UUID(v) for v in education["staged_versions"])
            self.assertEqual(len(set(versions)),139)
            health=stage_health(conn)
            self.assertEqual(health,stage_health(conn))
            self.assertFalse(set(ids)&set(health["entities"]))
            ids.update(health["entities"])
            versions.extend(UUID(v) for v in health["staged_versions"])
            self.assertEqual(len(set(versions)),144)
            astronomy=stage_astronomy(conn)
            self.assertEqual(astronomy,stage_astronomy(conn))
            self.assertFalse(set(ids)&set(astronomy["entities"]))
            ids.update(astronomy["entities"])
            versions.extend(UUID(v) for v in astronomy["staged_versions"])
            self.assertEqual(len(set(versions)),148)
            cartography=stage_cartography(conn)
            self.assertEqual(cartography,stage_cartography(conn))
            self.assertFalse(set(ids)&set(cartography["entities"]))
            ids.update(cartography["entities"])
            versions.extend(UUID(v) for v in cartography["staged_versions"])
            self.assertEqual(len(set(versions)),151)
            physical=stage_physical(conn)
            self.assertEqual(physical,stage_physical(conn))
            self.assertFalse(set(ids)&set(physical["entities"]))
            ids.update(physical["entities"])
            versions.extend(UUID(v) for v in physical["staged_versions"])
            self.assertEqual(len(set(versions)),155)
            watershed=stage_watershed(conn)
            self.assertEqual(watershed,stage_watershed(conn))
            self.assertFalse(set(ids)&set(watershed["entities"]))
            ids.update(watershed["entities"])
            versions.extend(UUID(v) for v in watershed["staged_versions"])
            self.assertEqual(len(set(versions)),158)
            landscape=stage_landscape(conn)
            self.assertEqual(landscape,stage_landscape(conn))
            self.assertFalse(set(ids)&set(landscape["entities"]))
            ids.update(landscape["entities"])
            versions.extend(UUID(v) for v in landscape["staged_versions"])
            self.assertEqual(len(set(versions)),162)
            ancient=stage_ancient(conn)
            self.assertEqual(ancient,stage_ancient(conn))
            self.assertFalse(set(ids)&set(ancient["entities"]))
            ids.update(ancient["entities"])
            versions.extend(UUID(v) for v in ancient["staged_versions"])
            self.assertEqual(len(set(versions)),166)
            polity=stage_polity(conn)
            self.assertEqual(polity,stage_polity(conn))
            self.assertFalse(set(ids)&set(polity["entities"]))
            ids.update(polity["entities"])
            versions.extend(UUID(v) for v in polity["staged_versions"])
            self.assertEqual(len(set(versions)),170)
            nathistory=stage_nathistory(conn)
            self.assertEqual(nathistory,stage_nathistory(conn))
            self.assertFalse(set(ids)&set(nathistory["entities"]))
            ids.update(nathistory["entities"])
            versions.extend(UUID(v) for v in nathistory["staged_versions"])
            self.assertEqual(len(set(versions)),174)
            arab_age=stage_arab_age(conn)
            self.assertEqual(arab_age,stage_arab_age(conn))
            self.assertFalse(set(ids)&set(arab_age["entities"]))
            ids.update(arab_age["entities"])
            versions.extend(UUID(v) for v in arab_age["staged_versions"])
            self.assertEqual(len(set(versions)),177)
            quake=stage_quake(conn)
            self.assertEqual(quake,stage_quake(conn))
            self.assertFalse(set(ids)&set(quake["entities"]))
            ids.update(quake["entities"])
            versions.extend(UUID(v) for v in quake["staged_versions"])
            self.assertEqual(len(set(versions)),178)
            quake79=stage_quake79(conn)
            self.assertEqual(quake79,stage_quake79(conn))
            self.assertFalse(set(ids)&set(quake79["entities"]))
            ids.update(quake79["entities"])
            versions.extend(UUID(v) for v in quake79["staged_versions"])
            self.assertEqual(len(set(versions)),179)
            sampling=stage_sampling(conn)
            self.assertEqual(sampling,stage_sampling(conn))
            self.assertFalse(set(ids)&set(sampling["entities"]))
            ids.update(sampling["entities"])
            versions.extend(UUID(v) for v in sampling["staged_versions"])
            self.assertEqual(len(set(versions)),182)
            coral_age=stage_coral_age(conn)
            self.assertEqual(coral_age,stage_coral_age(conn))
            self.assertFalse(set(ids)&set(coral_age["entities"]))
            ids.update(coral_age["entities"])
            versions.extend(UUID(v) for v in coral_age["staged_versions"])
            self.assertEqual(len(set(versions)),185)
            sheybarah=stage_sheybarah(conn)
            self.assertEqual(sheybarah,stage_sheybarah(conn))
            self.assertFalse(set(ids)&set(sheybarah["entities"]))
            ids.update(sheybarah["entities"])
            versions.extend(UUID(v) for v in sheybarah["staged_versions"])
            self.assertEqual(len(set(versions)),188)
            rock=ids['rock-unit-tuwaiq-limestone']
            age=ids['geologic-age-callovian']
            for subject,obj in ((concept,age),(rock,scope),(rock,rock)):
                with self.assertRaises(psycopg.errors.CheckViolation):
                    with conn.transaction():
                        cid=uuid4()
                        conn.execute('INSERT INTO knowledge.claim(id) VALUES(%s)',(cid,))
                        conn.execute("""INSERT INTO knowledge.claim_version(id,claim_id,subject_id,predicate,object_id)
                            VALUES(%s,%s,%s,'DEPOSITION_AGE',%s)""",(uuid4(),cid,subject,obj))
            self.assertTrue(set(replacements) <= set(base_members))
            self.assertEqual(conn.execute("SELECT release_id FROM knowledge.current_release").fetchone()[0], prior)
            self.assertEqual(conn.execute("""SELECT count(*) FROM public_read.release_claims
                WHERE version_id=ANY(%s)""", (versions + list(replacements.values()),)).fetchone()[0], 0)
            members = [replacements.get(v, v) for v in base_members] + versions
            self.assertEqual(len(set(members)), len(base_members) + 188)
            original_network=get("/api/v1/editorial-network",BASE)
            self.assertEqual(len(original_network["journeys"]),8)
            # Original archive lacks the new library and literary sections.
            with self.assertRaisesRegex(ValueError,"journey station section differs"):
                stage_journeys(conn,base_members)
            editorial_versions=stage_journeys(conn,members)
            self.assertEqual(editorial_versions,stage_journeys(conn,members))
            journey_rows=journey_report()["journeys"]
            self.assertEqual([row["ordinal"] for row in journey_rows],[8,9,10,11])
            self.assertEqual(len(editorial_versions),len(journey_rows))
            self.assertEqual(len(set(editorial_versions)),len(journey_rows))
            # Existing ordinals must not be admitted a second time.
            with self.assertRaisesRegex(ValueError,"journey ordinal already in proposed release"):
                stage_journeys(conn,members+editorial_versions)
            self.assertFalse(set(editorial_versions)&set(members))
            self.assertEqual(conn.execute("""SELECT count(*) FROM public_read.release_claims
                WHERE version_id=ANY(%s)""",(editorial_versions,)).fetchone()[0],0)
            members+=editorial_versions
            self.assertEqual(len(set(members)),len(base_members)+192)
            # Use the authorized publisher only; the entire database is dropped by CI.
            conn.execute("SET LOCAL ROLE satac_publisher")
            digest = conn.execute("SELECT knowledge.publish(%s,%s)", (RELEASE, members)).fetchone()[0]
            self.assertTrue(conn.execute("SELECT knowledge.verify_release(%s)", (RELEASE,)).fetchone()[0])
            conn.execute("RESET ROLE")
            self.assertEqual(conn.execute("SELECT count(*) FROM knowledge.release_member WHERE release_id=%s",
                                         (RELEASE,)).fetchone()[0], len(members))
            conn.commit()
            network=get("/api/v1/editorial-network")
            self.assertEqual(network["geometry_semantics"],"editorial_connections_not_routes")
            self.assertEqual(len(network["journeys"]),len(original_network["journeys"])+len(journey_rows))
            self.assertEqual([j["ordinal"] for j in network["journeys"]],list(range(12)))
            self.assertEqual(network["journeys"][:8],original_network["journeys"])
            for row,vid in zip(journey_rows,editorial_versions,strict=True):
                expected_journey={"ordinal":row["ordinal"],"record":row["record"]}
                self.assertEqual(next(j for j in network["journeys"] if j["ordinal"]==row["ordinal"]),expected_journey)
                cid=conn.execute("SELECT claim_id FROM knowledge.claim_version WHERE id=%s",(vid,)).fetchone()[0]
                claim=get("/api/v1/claims/"+str(cid))["claim"]
                self.assertEqual(claim["editorial"],expected_journey)
                self.assertNotIn("geometries",claim)
                self.assertNotIn("temporal",claim)
                self.assertTrue(claim["references"])
                self.assertTrue(all(e["stance"]=="context" for e in claim["references"]))
                get("/api/v1/claims/"+str(cid),BASE,status=404)
            self.assertEqual(get("/api/v1/editorial-network",BASE),original_network)
            expected = {}
            for c in candidate_report()["claims"]:
                if c["predicate"] == "NAME":
                    expected.setdefault(c["context_article"], {})[ids[c["subject"]]] = c["object"]
            names_by_key={c["subject"]:c["object"] for c in multidomain_report()["claims"]+natural_report()["claims"]+taxa_report()["claims"]+biodiversity_report()["claims"]+deep_history_report()["claims"]+stratigraphic_report()["claims"]+ordovician_report()["claims"]+diplomatic_report()["claims"]+pilgrimage_report()["claims"]+station_report()["claims"]+maritime_report()["claims"]+sea_witness_report()["claims"]+sea_archaeology_report()["claims"]+commodity_report()["claims"]+economic_report()["claims"]+urban_oasis_report()["claims"]+resource_report()["claims"]+craft_report()["claims"]+mining_report()["claims"]+transport_report()["claims"]+communication_report()["claims"]+education_report()["claims"]+health_report()["claims"]+astronomy_report()["claims"]+cartography_report()["claims"]+physical_report()["claims"]+watershed_report()["claims"]+landscape_report()["claims"]+ancient_report()["claims"]+polity_report()["claims"]+nathistory_report()["claims"]+arab_age_report()["claims"]+quake_report()["claims"]+quake79_report()["claims"]+sampling_report()["claims"]+coral_age_report()["claims"]+sheybarah_report()["claims"] if c["predicate"]=="NAME"}
            for slug,specs in contexts.items():
                expected[slug]={ids[key]:names_by_key[key] for key,*_ in specs}
            self.assertEqual(sum(len(v) for v in expected.values()),164)
            self.assertEqual(len(get("/api/v1/articles")["articles"]), 500)
            witness_contexts = set(physical_specs()) | set(watershed_specs()) | set(landscape_specs()) | set(ancient_specs()) | set(polity_specs()) | set(nathistory_specs())
            for slug, names in expected.items():
                row = get("/api/v1/articles/" + slug, include_knowledge_entities="true")
                self.assertEqual(row["release_id"], str(RELEASE))
                self.assertEqual({v["entity_id"]: v["name"] for v in row["knowledge_entities"]}, names)
                self.assertEqual(row["article"]["sections"][:len(before[slug]["article"]["sections"])],
                                 before[slug]["article"]["sections"])
                self.assertEqual(row["article"]["location"], before[slug]["article"]["location"])
                if slug in retained:
                    self.assertEqual(row['article'],before[slug]['article'])
                    self.assertEqual(conn.execute("SELECT version_id FROM public_read.articles WHERE release_id=%s AND article->>'id'=%s",(RELEASE,slug)).fetchone()[0],retained[slug])
                if slug in reused:
                    self.assertEqual(row["article"],before[slug]["article"])
                    self.assertEqual(conn.execute("""SELECT version_id FROM public_read.articles
                        WHERE release_id=%s AND article->>'id'=%s""",(RELEASE,slug)).fetchone()[0],reused[slug])
                self.assertEqual(get("/api/v1/articles/" + slug, BASE, include_knowledge_entities="true"), before[slug])
                if slug in contexts:
                    titles={v[3] for v in contexts[slug]}
                    changed={**row["article"],"sections":[{**s,"text":s["text"]+" تعديل اختباري"} if s["title"] in titles else s for s in row["article"]["sections"]]}
                    conn.execute("SET LOCAL ROLE satac_reader")
                    with conn.cursor(row_factory=dict_row) as reader:
                        self.assertEqual(_article_knowledge_entities(reader,RELEASE,changed),[])
                        self.assertEqual(_article_knowledge_entities(reader,BASE,row["article"]),[])
                    conn.execute("RESET ROLE")
                for link in row["knowledge_entities"]:
                    eid = link["entity_id"]
                    entity = get("/api/v1/entities/" + eid)
                    self.assertEqual(entity["kind"], link["kind"])
                    selected_name = next(n for n in entity["names"]
                                         if n["version_id"] == link["name_version_id"] and n["name"] == link["name"])
                    if slug in witness_contexts:
                        response = get("/api/v1/claims/" + selected_name["claim_id"], include_article_contexts="true")
                        claim = response["claim"]
                        self.assertEqual(response["article_contexts_role"],"editorial_context_only")
                        self.assertEqual(response["article_contexts"],[{
                            "article_id":slug,"title":row["article"]["title"],"section":link["section"],
                            "entity_id":eid,"name_version_id":link["name_version_id"]}])
                        self.assertEqual(claim["claim_id"], selected_name["claim_id"])
                        self.assertEqual(claim["version_id"], link["name_version_id"])
                        self.assertEqual(claim["subject_id"], eid)
                        self.assertEqual(claim["predicate"], "NAME")
                        self.assertTrue(claim["scientific_note"])
                        self.assertTrue(claim["references"])
                    get("/api/v1/entities/" + eid, BASE, status=404)
                    self.assertIn(eid, {r["entity_id"] for r in get("/api/v1/search", q=link["name"],
                                  type=link["kind"])["results"]})
            for subject, predicate, obj in (("asha-maymun", "AUTHORED", "asha-waddi-hurayra"),
                                             ("abraha", "ATTESTED_BY", "murayghan-ry506")):
                out = get("/api/v1/relations", entity_id=ids[subject], predicate=predicate, direction="out")["claims"]
                inc = get("/api/v1/relations", entity_id=ids[obj], predicate=predicate, direction="in")["claims"]
                self.assertEqual(len(out), 1 if predicate=="AUTHORED" else 2)
                matched=[c for c in out if c["object_id"]==ids[obj]]
                self.assertEqual(matched,inc)
                self.assertEqual(len(matched),1)
                self.assertEqual(matched[0]["subject_id"],ids[subject])
                self.assertTrue(matched[0]["references"])
                self.assertNotIn("temporal",matched[0])
                self.assertNotIn("geometries",matched[0])
                self.assertEqual(get("/api/v1/relations", entity_id=ids[subject], predicate=predicate,
                                     as_of="550")["claims"], [])
                self.assertEqual(get("/api/v1/relations", BASE, entity_id=ids[subject],
                                     predicate=predicate)["claims"], [])
            self.assertEqual(len({ids[k] for k in ("murayghan-ry506","murayghan-2","murayghan-3")}),3)
            for c in witnesses_report()["claims"]:
                if c["predicate"]!="NAME":
                    continue
                eid=ids[c["subject"]]
                row=get("/api/v1/entities/"+eid,include_text_excerpts="true",include_text_readings="true")
                self.assertEqual(row["kind"],"Artifact")
                self.assertEqual(row["names"][0]["name"],c["object"])
                self.assertEqual(row["text_excerpts"],[])
                self.assertEqual(row["text_readings"],[])
                claim=get("/api/v1/claims/"+row["names"][0]["claim_id"])["claim"]
                self.assertEqual(claim["references"][0]["locator"],c["locator"])
                self.assertNotIn("temporal",claim)
                self.assertNotIn("geometries",claim)
                get("/api/v1/entities/"+eid,BASE,status=404)
                self.assertIn(eid,{r["entity_id"] for r in get("/api/v1/search",q=c["object"],type="Artifact")["results"]})
            out=get("/api/v1/relations",entity_id=ids["abraha"],predicate="ATTESTED_BY",direction="out")["claims"]
            self.assertEqual({c["object_id"] for c in out},{ids["murayghan-ry506"],ids["murayghan-3"]})
            inc=get("/api/v1/relations",entity_id=ids["murayghan-3"],predicate="ATTESTED_BY",direction="in")["claims"]
            self.assertEqual(inc,[c for c in out if c["object_id"]==ids["murayghan-3"]])
            self.assertEqual(get("/api/v1/relations",entity_id=ids["murayghan-2"],predicate="ATTESTED_BY")["claims"],[])
            for c in multidomain_report()["claims"]+natural_report()["claims"]+taxa_report()["claims"]+biodiversity_report()["claims"]+deep_history_report()["claims"]+[c for c in stratigraphic_report()["claims"]+ordovician_report()["claims"]+diplomatic_report()["claims"]+pilgrimage_report()["claims"]+station_report()["claims"]+maritime_report()["claims"]+sea_witness_report()["claims"]+sea_archaeology_report()["claims"]+commodity_report()["claims"]+economic_report()["claims"]+urban_oasis_report()["claims"]+resource_report()["claims"]+craft_report()["claims"]+mining_report()["claims"]+transport_report()["claims"]+communication_report()["claims"]+education_report()["claims"]+health_report()["claims"]+astronomy_report()["claims"]+cartography_report()["claims"]+physical_report()["claims"]+watershed_report()["claims"]+landscape_report()["claims"]+ancient_report()["claims"]+polity_report()["claims"]+nathistory_report()["claims"]+arab_age_report()["claims"] if c["predicate"]=="NAME"]:
                eid=ids[c["subject"]]
                if c["predicate"]=="NAME":
                    row=get("/api/v1/entities/"+eid,include_text_excerpts="true",include_text_readings="true")
                    self.assertEqual(row["names"][0]["name"],c["object"])
                    self.assertEqual(row["text_excerpts"],[])
                    self.assertEqual(row["text_readings"],[])
                    claim=get("/api/v1/claims/"+row["names"][0]["claim_id"])["claim"]
                    self.assertEqual(claim["scientific_note"],c["note"])
                    self.assertTrue(claim["references"])
                    self.assertNotIn("temporal",claim)
                    self.assertNotIn("geometries",claim)
                    get("/api/v1/entities/"+eid,BASE,status=404)
                    self.assertIn(eid,{r["entity_id"] for r in get("/api/v1/search",q=c["object"],type=row["kind"])["results"]})
                else:
                    obj=ids[c["object"]]
                    out=get("/api/v1/relations",entity_id=eid,predicate=c["predicate"],direction="out")["claims"]
                    inc=get("/api/v1/relations",entity_id=obj,predicate=c["predicate"],direction="in")["claims"]
                    self.assertEqual(out,inc)
                    self.assertEqual(len(out),1)
                    self.assertEqual(out[0]["object_id"],obj)
                    self.assertNotIn("temporal",out[0])
                    self.assertNotIn("geometries",out[0])
            self.assertEqual(get("/api/v1/relations",BASE,entity_id=child,predicate="TAXON_PARENT")["claims"],[])
            self.assertEqual(get("/api/v1/relations",entity_id=child,predicate="TAXON_PARENT",as_of="2025")["claims"],[])
            self.assertEqual(get("/api/v1/search",q="Canis lupus arabs",type="Concept")["results"],[])
            self.assertIn(child,{r["entity_id"] for r in get("/api/v1/search",q="Canis lupus arabs",type="Taxon")["results"]})
            conn.execute("SET LOCAL ROLE satac_reader")
            with conn.cursor(row_factory=dict_row) as rd:
                rid, rows, cursor=query_claims(rd,RELEASE,None,200,None,"any",predicate="TAXON_PARENT",bbox="-180,-85,180,85")
                self.assertEqual(rid,RELEASE)
                self.assertEqual(rows,[])
                self.assertIsNone(cursor)
            conn.execute("RESET ROLE")
            place=get("/api/v1/entities/"+scope)
            self.assertEqual(place["kind"],"Place")
            self.assertEqual(place["names"][0]["name"],occurrence_report()["claims"][0]["object"])
            get("/api/v1/entities/"+scope,BASE,status=404)
            out=get("/api/v1/relations",entity_id=child,predicate="TAXON_RECORDED_IN",direction="out")["claims"]
            self.assertEqual(len(out),1)
            c=out[0]
            self.assertEqual(c["object_id"],scope)
            self.assertEqual(c["scientific_note"],occurrence_report()["claims"][1]["note"])
            self.assertEqual(c["references"][0]["locator"],occurrence_report()["claims"][1]["locator"])
            self.assertEqual(c["temporal"]["original_text"],occurrence_report()["claims"][1]["temporal"]["original_text"])
            self.assertNotIn("geometries",c)
            self.assertEqual(get("/api/v1/relations",entity_id=scope,predicate="TAXON_RECORDED_IN",direction="in")["claims"],out)
            self.assertEqual(get("/api/v1/relations",entity_id=child,predicate="TAXON_RECORDED_IN",as_of="2025",certainty="certain")["claims"],out)
            for year in ("2024","2026"):
                self.assertEqual(get("/api/v1/relations",entity_id=child,predicate="TAXON_RECORDED_IN",as_of=year)["claims"],[])
            self.assertEqual(get("/api/v1/relations",entity_id=parent,predicate="TAXON_RECORDED_IN")["claims"],[])
            self.assertEqual(get("/api/v1/relations",BASE,entity_id=child,predicate="TAXON_RECORDED_IN")["claims"],[])
            conn.execute("SET LOCAL ROLE satac_reader")
            with conn.cursor(row_factory=dict_row) as rd:
                rid, rows, cursor=query_claims(rd,RELEASE,None,200,None,"any",predicate="TAXON_RECORDED_IN",bbox="-180,-85,180,85")
                self.assertEqual(rid,RELEASE)
                self.assertEqual(rows,[])
                self.assertIsNone(cursor)
            conn.execute("RESET ROLE")
            use=get("/api/v1/relations",entity_id=turtle,predicate="TAXON_USES_HABITAT",direction="out")["claims"]
            self.assertEqual(len(use),1)
            self.assertEqual(use[0]["object_id"],meadow)
            self.assertEqual(use[0]["scientific_note"],biodiversity_report()["claims"][-1]["note"])
            self.assertTrue(use[0]["references"])
            self.assertEqual(get("/api/v1/relations",entity_id=meadow,predicate="TAXON_USES_HABITAT",direction="in")["claims"],use)
            self.assertEqual(get("/api/v1/relations",BASE,entity_id=turtle,predicate="TAXON_USES_HABITAT")["claims"],[])
            self.assertEqual(get("/api/v1/relations",entity_id=turtle,predicate="TAXON_USES_HABITAT",as_of="2022")["claims"],[])
            self.assertEqual(get("/api/v1/relations",entity_id=turtle,predicate="TAXON_RECORDED_IN")["claims"],[])
            conn.execute("SET LOCAL ROLE satac_reader")
            with conn.cursor(row_factory=dict_row) as rd:
                rid, rows, cursor=query_claims(rd,RELEASE,None,200,None,"any",predicate="TAXON_USES_HABITAT",bbox="-180,-85,180,85")
                self.assertEqual(rid,RELEASE)
                self.assertEqual(rows,[])
                self.assertIsNone(cursor)
            conn.execute("RESET ROLE")
            p=get("/api/v1/relations",entity_id=rock,predicate="DEPOSITION_AGE",direction="out")["claims"]
            self.assertEqual(len(p),1)
            self.assertEqual(p[0]["object_id"],age)
            self.assertEqual(p[0]["temporal"]["start_low"],"-167000000")
            self.assertEqual(p[0]["temporal"]["end_high"],"-160000000")
            self.assertEqual({e["stance"] for e in p[0]["references"]},{"supports","context"})
            self.assertEqual(len(p[0]["references"]),2)
            self.assertNotIn("geometries",p[0])
            self.assertEqual(get("/api/v1/relations",entity_id=age,predicate="DEPOSITION_AGE",direction="in")["claims"],p)
            self.assertEqual(get("/api/v1/relations",entity_id=rock,predicate="DEPOSITION_AGE",as_of="-163000000",certainty="possible")["claims"],p)
            self.assertEqual(get("/api/v1/relations",entity_id=rock,predicate="DEPOSITION_AGE",as_of="-163000000",certainty="certain")["claims"],[])
            self.assertEqual(get("/api/v1/relations",entity_id=rock,predicate="DEPOSITION_AGE",certainty="certain",**{"from":"-167000000","to":"-160000000"})["claims"],p)
            for year in ("-180000000","-150000000","2026"):
                self.assertEqual(get("/api/v1/relations",entity_id=rock,predicate="DEPOSITION_AGE",as_of=year)["claims"],[])
            self.assertEqual(get("/api/v1/relations",BASE,entity_id=rock,predicate="DEPOSITION_AGE")["claims"],[])
            profile=get("/api/v1/entities/"+rock+"/dated-profile",as_of="-163000000",certainty="possible")
            self.assertEqual(len(profile["records"]),1)
            self.assertEqual(profile["records"][0]["dimension"],"geological_age")
            self.assertEqual(profile["records"][0]["version_id"],p[0]["version_id"])
            self.assertEqual(get("/api/v1/entities/"+rock+"/dated-profile",as_of="2026")["records"],[])
            conn.execute("SET LOCAL ROLE satac_reader")
            with conn.cursor(row_factory=dict_row) as rd:
                rid, rows, cursor=query_claims(rd,RELEASE,None,200,None,"any",predicate="DEPOSITION_AGE",bbox="-180,-85,180,85")
                self.assertEqual(rid,RELEASE)
                self.assertEqual(rows,[])
                self.assertIsNone(cursor)
            conn.execute("RESET ROLE")
            # Independent scopes: a broad Qasim assignment and two sampled
            # Darriwilian assignments, not a transitive correlation or continuity.
            observed=[]
            for c in ordovician_report()["claims"]:
                if c["predicate"]!="DEPOSITION_AGE":
                    continue
                eid=ids[c["subject"]]
                obj=ids[c["object"]]
                rows=get("/api/v1/relations",entity_id=eid,predicate="DEPOSITION_AGE",direction="out")["claims"]
                self.assertEqual(len(rows),1)
                claim=rows[0]
                self.assertEqual(claim["object_id"],obj)
                self.assertEqual(claim["scientific_note"],c["note"])
                self.assertEqual({e["stance"] for e in claim["references"]},{"supports","context"})
                self.assertEqual(len(claim["references"]),2)
                self.assertNotIn("geometries",claim)
                for k in ("start_low","start_high","end_low","end_high"):
                    self.assertEqual(claim["temporal"][k],str(c["temporal"][k]))
                self.assertEqual(get("/api/v1/relations",entity_id=eid,predicate="DEPOSITION_AGE",as_of="-465000000",certainty="possible")["claims"],rows)
                self.assertEqual(get("/api/v1/relations",entity_id=eid,predicate="DEPOSITION_AGE",as_of="-465000000",certainty="certain")["claims"],[])
                self.assertEqual(get("/api/v1/relations",entity_id=eid,predicate="DEPOSITION_AGE",as_of="-163000000")["claims"],[])
                self.assertEqual(get("/api/v1/relations",BASE,entity_id=eid,predicate="DEPOSITION_AGE")["claims"],[])
                dated=get("/api/v1/entities/"+eid+"/dated-profile",as_of="-465000000",certainty="possible")
                self.assertEqual([x["version_id"] for x in dated["records"]],[claim["version_id"]])
                at450=get("/api/v1/relations",entity_id=eid,predicate="DEPOSITION_AGE",as_of="-450000000")["claims"]
                self.assertEqual(at450,rows if c["calibration"]=="wide" else [])
                if c["calibration"]=="darri":
                    observed.append(claim["version_id"])
            inverse=get("/api/v1/relations",entity_id=ids["geologic-age-darriwilian"],predicate="DEPOSITION_AGE",direction="in")["claims"]
            self.assertEqual({c["version_id"] for c in inverse},set(observed))
            arab_rock=ids["rock-unit-arab-formation"]
            arab_window=ids["geologic-age-kimmeridgian-tithonian-window"]
            rows=get("/api/v1/relations",entity_id=arab_rock,predicate="DEPOSITION_AGE",direction="out")["claims"]
            self.assertEqual(len(rows),1)
            c=rows[0]
            self.assertEqual(c["object_id"],arab_window)
            self.assertEqual(c["scientific_note"],arab_age_report()["claims"][-1]["note"])
            self.assertEqual({e["stance"] for e in c["references"]},{"supports","context"})
            self.assertNotIn("geometries",c)
            self.assertEqual(c["temporal"]["start_low"],"-156000000")
            self.assertEqual(c["temporal"]["end_high"],"-142000000")
            self.assertEqual(get("/api/v1/relations",entity_id=arab_window,predicate="DEPOSITION_AGE",direction="in")["claims"],rows)
            self.assertEqual(get("/api/v1/relations",entity_id=arab_rock,predicate="DEPOSITION_AGE",as_of="-150000000",certainty="possible")["claims"],rows)
            self.assertEqual(get("/api/v1/relations",entity_id=arab_rock,predicate="DEPOSITION_AGE",as_of="-150000000",certainty="certain")["claims"],[])
            for year in ("-163000000","-140000000","2026"):
                self.assertEqual(get("/api/v1/relations",entity_id=arab_rock,predicate="DEPOSITION_AGE",as_of=year)["claims"],[])
            profile=get("/api/v1/entities/"+arab_rock+"/dated-profile",as_of="-150000000",certainty="possible")
            self.assertEqual([v["version_id"] for v in profile["records"]],[c["version_id"]])
            self.assertEqual(profile["records"][0]["dimension"],"geological_age")
            self.assertEqual(get("/api/v1/relations",BASE,entity_id=arab_rock,predicate="DEPOSITION_AGE")["claims"],[])
            self.assertEqual(get("/api/v1/entities/"+arab_rock+"/dated-profile",as_of="2026")["records"],[])
            quake_id=ids["earthquake-usgs-usp000gxa6"]
            quake_name=get("/api/v1/entities/"+quake_id)["names"][0]
            quake_response=get("/api/v1/claims/"+quake_name["claim_id"])
            quake_claim=quake_response["claim"]
            self.assertNotIn("article_contexts",quake_response)
            reverse=get("/api/v1/claims/"+quake_name["claim_id"],include_article_contexts="true")
            self.assertEqual(reverse["claim"],quake_claim)
            self.assertEqual(reverse["article_contexts_role"],"editorial_context_only")
            conn.execute("SET LOCAL ROLE satac_reader")
            with conn.cursor(row_factory=dict_row) as rd:
                for field in ("version_id","subject_id","claim_id"):
                    self.assertEqual(_claim_article_contexts(rd,RELEASE,{**quake_claim,field:str(uuid4())}),[])
                self.assertEqual(_claim_article_contexts(rd,BASE,quake_claim),[])
            conn.execute("RESET ROLE")
            quake_article=get("/api/v1/articles/red_sea_rift",include_knowledge_entities="true")
            self.assertEqual(reverse["article_contexts"],[{
                "article_id":"red_sea_rift","title":quake_article["article"]["title"],
                "section":"الحرات على الحافة العربية","entity_id":quake_id,
                "name_version_id":quake_name["version_id"]}])
            get("/api/v1/claims/"+quake_name["claim_id"],BASE,status=404,include_article_contexts="true")
            # The same reader projection already enforces section and version identity.
            # A relation is not a NAME association even when its endpoints have article context.
            arab_relation=get("/api/v1/relations",entity_id=arab_rock,predicate="DEPOSITION_AGE")["claims"][0]
            self.assertEqual(get("/api/v1/claims/"+arab_relation["claim_id"],include_article_contexts="true")["article_contexts"],[])
            self.assertEqual(quake_claim["scientific_note"],quake_report()["claims"][0]["note"])
            self.assertEqual({e["stance"] for e in quake_claim["references"]},{"supports","context"})
            self.assertEqual(quake_claim["temporal"]["original_text"],"2009-05-19 06:38:32 UTC")
            self.assertEqual(quake_claim["geometries"][0]["geometry"]["coordinates"],[37.768,25.207])
            def observed(page):
                return [v for v in page["records"] if v["version_id"]==quake_name["version_id"]]
            for resolution in (5,8,15):
                cell=get("/api/v1/h3/point",lon=37.768,lat=25.207,resolution=resolution)["cell_id"]
                path="/api/v1/h3/cells/"+cell+"/dated-points"
                page=get(path,as_of="2009",certainty="certain",limit=100)
                self.assertTrue(page["complete"])
                self.assertFalse(page["local_presence_asserted"])
                self.assertEqual(len(observed(page)),1)
                self.assertEqual(observed(page)[0]["points"][0]["geometry"]["coordinates"],[37.768,25.207])
                self.assertFalse(observed(get(path,as_of="2008",limit=100)))
                self.assertFalse(observed(get(path,as_of="2010",limit=100)))
                self.assertFalse(observed(get(path,BASE,as_of="2009",limit=100)))
                if resolution==5:
                    other=get("/api/v1/h3/point",lon=38.768,lat=25.207,resolution=resolution)["cell_id"]
                    self.assertNotEqual(cell,other)
                    self.assertFalse(observed(get("/api/v1/h3/cells/"+other+"/dated-points",as_of="2009",limit=100)))
                    cmp=get("/api/v1/h3/cells/"+cell+"/dated-comparison",as_of="2009",compare_as_of="2010",limit=50)
                    self.assertTrue(cmp["complete"])
                    self.assertEqual(len(observed(cmp["left"])),1)
                    self.assertFalse(observed(cmp["right"]))
                    self.assertFalse(cmp["historical_change_asserted"])
            quake79_id=ids["earthquake-usgs-usp00010vz"]
            quake79_name=get("/api/v1/entities/"+quake79_id)["names"][0]
            q79=get("/api/v1/claims/"+quake79_name["claim_id"],include_article_contexts="true")
            self.assertEqual(q79["claim"]["scientific_note"],quake79_report()["claims"][0]["note"])
            self.assertEqual(q79["claim"]["geometries"][0]["geometry"]["coordinates"],[36.499,25.203])
            self.assertEqual(q79["claim"]["temporal"]["original_text"],"1979-05-25 17:10:56 UTC")
            self.assertEqual({e["stance"] for e in q79["claim"]["references"]},{"supports","context"})
            self.assertEqual(q79["article_contexts"][0]["section"],"من اليابسة إلى حوض بحري")
            v79,v09=quake79_name["version_id"],quake_name["version_id"]
            def selected(page):
                return {v["version_id"] for v in page["records"]}&{v79,v09}
            for resolution in (5,8):
                west=get("/api/v1/h3/point",lon=36.499,lat=25.203,resolution=resolution)["cell_id"]
                east=get("/api/v1/h3/point",lon=37.768,lat=25.207,resolution=resolution)["cell_id"]
                self.assertNotEqual(west,east)
                path="/api/v1/h3/cells/"+west
                self.assertEqual(selected(get(path+"/dated-points",as_of="1979",certainty="certain",limit=100)),{v79})
                self.assertEqual(selected(get(path+"/dated-points",as_of="2009",limit=100)),set())
                self.assertEqual(selected(get(path+"/dated-points",BASE,as_of="1979",limit=100)),set())
                pair=get(path+"/dated-comparison",compare_cell=east,certainty="certain",limit=50,**{"from":"1979","to":"2009"})
                self.assertTrue(pair["complete"])
                self.assertEqual(pair["mode"],"place")
                self.assertEqual(selected(pair["left"]),{v79})
                self.assertEqual(selected(pair["right"]),{v09})
                self.assertEqual(set(pair["shared_observed_version_ids"])&{v79,v09},set())
                self.assertFalse(pair["local_presence_asserted"])
                self.assertFalse(pair["historical_change_asserted"])
                # Discovery targets are exact released names and independent points.
                claim_path="/api/v1/claims/"+quake79_name["claim_id"]
                params={"point_comparison_cell":west,"from":"1979","to":"2009","certainty":"certain"}
                # A combined request reuses the verified article/name lookup;
                # ordinary reverse lookup and candidate-only output remain identical.
                with patch("apps.api.main._article_knowledge_entities", wraps=_article_knowledge_entities) as forward:
                    combined=get(claim_path,include_article_contexts="true",**params)
                    self.assertEqual(forward.call_count,1)
                self.assertEqual(combined["article_contexts"],q79["article_contexts"])
                self.assertEqual(combined["article_contexts_role"],"editorial_context_only")
                with patch("apps.api.main._article_knowledge_entities", wraps=_article_knowledge_entities) as forward:
                    candidate_response=get(claim_path,**params)
                    self.assertEqual(forward.call_count,1)
                self.assertNotIn("article_contexts",candidate_response)
                candidates=candidate_response["point_comparison"]
                self.assertEqual(combined["point_comparison"],candidates)
                self.assertEqual(candidates["source_version_id"],v79)
                self.assertEqual(candidates["role"],"shared_editorial_context_and_dated_point_only")
                self.assertFalse(candidates["local_presence_asserted"])
                self.assertTrue(candidates["complete"])
                self.assertEqual([(x["name_version_id"],x["cell_id"],x["coordinates"]) for x in candidates["targets"]],
                                 [(v09,east,[37.768,25.207])])
                reverse_targets=get("/api/v1/claims/"+quake_name["claim_id"],
                                    **{**params,"point_comparison_cell":east})["point_comparison"]["targets"]
                self.assertEqual([(x["name_version_id"],x["cell_id"]) for x in reverse_targets],[(v79,west)])
                self.assertEqual(get(claim_path,point_comparison_cell=west,as_of="1979")["point_comparison"]["targets"],[])
                self.assertEqual(get(claim_path,point_comparison_cell=east,as_of="1979")["point_comparison"]["targets"],[])
                self.assertEqual(get(claim_path,point_comparison_cell=east,**{"from":"1979","to":"2009"})["point_comparison"]["targets"],[])
                get(claim_path,BASE,status=404,**params)
                get(claim_path,status=422,point_comparison_cell=west)
                get(claim_path,status=422,point_comparison_cell="invalid",as_of="1979")
                time_pair=get(path+"/dated-comparison",as_of="1979",compare_as_of="2009",limit=50)
                self.assertEqual(selected(time_pair["left"]),{v79})
                self.assertEqual(selected(time_pair["right"]),set())
            samples=[]
            for c in sampling_report()["claims"]:
                eid=ids[c["subject"]]
                n=get("/api/v1/entities/"+eid)["names"][0]
                response=get("/api/v1/claims/"+n["claim_id"],include_article_contexts="true")
                payload=response["claim"]
                self.assertEqual(payload["geometries"][0]["geometry"]["coordinates"],c["geometry"]["coordinates"])
                self.assertEqual(payload["temporal"]["original_text"],c["temporal"]["original_text"])
                self.assertEqual(payload["scientific_note"],c["note"])
                self.assertEqual({e["stance"] for e in payload["references"]},{"supports","context"})
                self.assertEqual(response["article_contexts"][0]["article_id"],"al_wajh_carbonate_lagoon")
                self.assertEqual(response["article_contexts"][0]["section"],"المنهج")
                samples.append((c,n))
            sample_versions={n["version_id"] for _,n in samples}
            def sample_matches(page):
                return {v["version_id"] for v in page["records"]}&sample_versions
            for resolution in (5,8,15):
                cells={}
                for c,n in samples:
                    lon,lat=c["geometry"]["coordinates"]
                    cell=get("/api/v1/h3/point",lon=lon,lat=lat,resolution=resolution)["cell_id"]
                    cells.setdefault(cell,set()).add(n["version_id"])
                for cell,expected_samples in cells.items():
                    path="/api/v1/h3/cells/"+cell+"/dated-points"
                    page=get(path,as_of="2019",certainty="certain",limit=100)
                    self.assertTrue(page["complete"])
                    self.assertEqual(sample_matches(page),expected_samples)
                    self.assertFalse(page["local_presence_asserted"])
                    self.assertEqual(sample_matches(get(path,as_of="2018",limit=100)),set())
                    self.assertEqual(sample_matches(get(path,as_of="2020",limit=100)),set())
                    self.assertEqual(sample_matches(get(path,BASE,as_of="2019",limit=100)),set())
                # Actual cells, not distinct source identities, determine target eligibility.
                if resolution==8:
                    self.assertEqual(len(cells),3)
                if resolution in (5,8):
                    for c,n in samples:
                        cell=next(k for k,v in cells.items() if n["version_id"] in v)
                        q=get("/api/v1/claims/"+n["claim_id"],point_comparison_cell=cell,as_of="2019",certainty="certain")["point_comparison"]
                        self.assertTrue(q["complete"])
                        self.assertEqual({x["name_version_id"] for x in q["targets"]},sample_versions-cells[cell])
                        self.assertTrue(all(x["cell_id"]!=cell for x in q["targets"]))
                        self.assertFalse(q["local_presence_asserted"])
                        self.assertFalse(q["historical_change_asserted"])
            coarse_cells={get("/api/v1/h3/point",lon=c["geometry"]["coordinates"][0],
                              lat=c["geometry"]["coordinates"][1],resolution=0)["cell_id"] for c,_ in samples}
            self.assertEqual(len(coarse_cells),1)
            coarse_cell=next(iter(coarse_cells))
            for _,n in samples:
                q=get("/api/v1/claims/"+n["claim_id"],point_comparison_cell=coarse_cell,as_of="2019",
                      certainty="certain")["point_comparison"]
                self.assertEqual(q["targets"],[])
                self.assertTrue(q["complete"])
            # An editorial context cannot confer point/time eligibility on a concept.
            for c in coral_age_report()["claims"]:
                eid=ids[c["subject"]]
                n=get("/api/v1/entities/"+eid)["names"][0]
                claim_path="/api/v1/claims/"+n["claim_id"]
                response=get(claim_path,include_article_contexts="true")
                self.assertEqual(response["claim"]["scientific_note"],c["note"])
                self.assertEqual(response["claim"]["references"][0]["locator"],c["locator"])
                self.assertNotIn("temporal",response["claim"])
                self.assertNotIn("geometries",response["claim"])
                self.assertEqual(response["article_contexts"][0]["article_id"],"raised_coral_terraces")
                self.assertEqual(response["article_contexts"][0]["section"],"التأريخ")
                candidates=get(claim_path,point_comparison_cell=coarse_cell,as_of="2019",
                               certainty="certain")["point_comparison"]
                self.assertEqual(candidates["targets"],[])
                self.assertTrue(candidates["complete"])
                get(claim_path,BASE,status=404)
            for c in sheybarah_report()["claims"]:
                eid=ids[c["subject"]]
                n=get("/api/v1/entities/"+eid)["names"][0]
                path="/api/v1/claims/"+n["claim_id"]
                response=get(path,include_article_contexts="true")
                self.assertEqual(response["claim"]["scientific_note"],c["note"])
                self.assertEqual(response["claim"]["references"][0]["locator"],c["locator"])
                self.assertNotIn("temporal",response["claim"])
                self.assertNotIn("geometries",response["claim"])
                self.assertEqual(response["article_contexts"][0]["article_id"],"sheybarah_stromatolites")
                self.assertEqual(response["article_contexts"][0]["section"],c["section"])
                candidates=get(path,point_comparison_cell=coarse_cell,as_of="2021",
                               certainty="certain")["point_comparison"]
                self.assertEqual(candidates["targets"],[])
                self.assertTrue(candidates["complete"])
                get(path,BASE,status=404)
            delegation=ids["saudi-delegation-san-francisco-1945"]
            event=ids["san-francisco-conference-1945"]
            charter=ids["un-charter-1945"]
            for subject,predicate,obj in ((delegation,"PARTICIPATED_IN",event),(event,"ATTESTED_BY",charter)):
                out=get("/api/v1/relations",entity_id=subject,predicate=predicate,direction="out")["claims"]
                self.assertEqual(len(out),1)
                self.assertEqual(out[0]["object_id"],obj)
                self.assertTrue(out[0]["references"])
                self.assertNotIn("geometries",out[0])
                self.assertEqual(get("/api/v1/relations",entity_id=obj,predicate=predicate,direction="in")["claims"],out)
                self.assertEqual(get("/api/v1/relations",BASE,entity_id=subject,predicate=predicate)["claims"],[])
                if predicate=="PARTICIPATED_IN":
                    self.assertIn("editorial footnote 1",out[0]["references"][0]["locator"])
                    self.assertEqual(get("/api/v1/relations",entity_id=subject,predicate=predicate,as_of="1945",certainty="certain")["claims"],out)
                    for year in ("1944","1946"):
                        self.assertEqual(get("/api/v1/relations",entity_id=subject,predicate=predicate,as_of=year)["claims"],[])
                else:
                    self.assertNotIn("temporal",out[0])
            self.assertEqual(get("/api/v1/relations",entity_id=ids["frus-yalta-draft-469"],predicate="ATTESTED_BY")["claims"],[])
            self.assertEqual(get("/api/v1/relations",entity_id=delegation,predicate="TRAVELED_TO")["claims"],[])
            route=ids["darb-zubaydah-historical-route"]
            out=get("/api/v1/relations",entity_id=route,predicate="ATTESTED_BY",direction="out")["claims"]
            self.assertEqual(len(out),2)
            self.assertEqual({c["object_id"] for c in out},
                             {ids["darb-zubaydah-saudi-tentative-file-2022"],ids["darb-zubaydah-iraqi-tentative-file-2022"]})
            for c in out:
                self.assertTrue(c["references"])
                self.assertNotIn("temporal",c)
                self.assertNotIn("geometries",c)
                self.assertEqual(get("/api/v1/relations",entity_id=c["object_id"],predicate="ATTESTED_BY",direction="in")["claims"],[c])
            self.assertEqual(get("/api/v1/relations",BASE,entity_id=route,predicate="ATTESTED_BY")["claims"],[])
            self.assertEqual(get("/api/v1/relations",entity_id=route,predicate="ATTESTED_BY",as_of="2022")["claims"],[])
            # The whole historical identity is not a legacy segment or a new geometry.
            self.assertFalse(conn.execute("SELECT 1 FROM knowledge.legacy_crosswalk WHERE entity_id=%s",(route,)).fetchone())
            # Station-specific locators are part of the recorded evidence;
            # verify the real released NAME claims before the reader rehearsal.
            for c in station_report()["claims"]+maritime_report()["claims"]+sea_witness_report()["claims"]+sea_archaeology_report()["claims"]+commodity_report()["claims"]+economic_report()["claims"]+urban_oasis_report()["claims"]+resource_report()["claims"]+craft_report()["claims"]+mining_report()["claims"]+transport_report()["claims"]+communication_report()["claims"]+education_report()["claims"]+health_report()["claims"]+astronomy_report()["claims"]+cartography_report()["claims"]+physical_report()["claims"]+watershed_report()["claims"]+landscape_report()["claims"]+ancient_report()["claims"]+polity_report()["claims"]+nathistory_report()["claims"]:
                entity=get("/api/v1/entities/"+ids[c["subject"]])
                claim=get("/api/v1/claims/"+entity["names"][0]["claim_id"])["claim"]
                self.assertIn(c["locator"],{e["locator"] for e in claim["references"]})
            work=ids["asha-waddi-hurayra"]
            reading=get("/api/v1/entities/"+work,include_text_excerpts="true")
            self.assertEqual(len(reading["text_excerpts"]),1)
            self.assertFalse(reading["text_excerpts_truncated"])
            text=reading["text_excerpts"][0]
            self.assertEqual(text["version_id"],str(excerpt))
            self.assertEqual(text["object_text"],excerpt_report()["text"])
            self.assertEqual(text["references"][0]["locator"],excerpt_report()["locator"])
            self.assertNotIn("temporal",text)
            self.assertNotIn("geometries",text)
            self.assertEqual(get("/api/v1/entities/"+ids["murayghan-ry506"],include_text_excerpts="true")["text_excerpts"],[])
            self.assertNotIn("text_excerpts",get("/api/v1/entities/"+work))
            self.assertTrue(all(c["predicate"]!="TEXT_EXCERPT" for c in get("/api/v1/relations",entity_id=work)["claims"]))
            full=get("/api/v1/entities/"+work,include_text_readings="true")
            self.assertEqual(len(full["text_readings"]),1)
            self.assertFalse(full["text_readings_truncated"])
            payload=full["text_readings"][0]
            self.assertEqual(payload["version_id"],str(full_reading))
            self.assertEqual(payload["object_text"],reading_report()["text"])
            self.assertEqual(len(payload["object_text"].split("\n\n")),64)
            self.assertEqual(payload["references"][0]["locator"],reading_report()["locator"])
            self.assertNotIn("temporal",payload)
            self.assertNotIn("geometries",payload)
            self.assertTrue(all(c["predicate"]!="TEXT_READING" for c in get("/api/v1/relations",entity_id=work)["claims"]))
            self.assertNotIn("text_readings",get("/api/v1/entities/"+work))
            self.assertTrue(conn.execute("SELECT knowledge.verify_release(%s)", (BASE,)).fetchone()[0])
            print(json.dumps({"rehearsal_release": str(RELEASE), "base": str(BASE), "members": len(members),
                              "article_replacements": len(replacements), "reused_article_versions": len(reused),
                              "article_contexts":len(runs), "retained_article_versions":len(retained), "new_claims": len(versions),
                              "new_editorial_journeys":len(editorial_versions),
                              "editorial_associations": sum(len(v) for v in expected.values()),
                              "manifest_sha256": digest, "scope": "disposable_ci_clone"}, ensure_ascii=False))
