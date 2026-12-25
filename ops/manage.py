"""Privileged one-shot operations; never shipped in public API image."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys
from uuid import UUID
import psycopg
from psycopg import sql

ROOT=Path(__file__).resolve().parents[1]

def secret(name):
    value=Path("/run/secrets",name).read_text(encoding="utf-8").rstrip("\r\n")
    if len(value)<32 or any(c in value for c in "\r\n\x00"):
        raise ValueError("invalid deployment secret")
    return value

def connection():
    return psycopg.connect(host="db",dbname="satac",user="satac_admin",
                           password=secret("admin_password"),connect_timeout=10)

def migrations():
    result=[]
    for path in sorted((ROOT/"db/migrations").glob("*.sql")):
        raw=path.read_bytes()
        s=raw.decode("utf-8")
        if not re.match(r"\A(?:--[^\n]*\n|\s)*BEGIN;\s*",s) or not re.search(r"\nCOMMIT;\s*\Z",s):
            raise ValueError("migration transaction wrapper mismatch: "+path.name)
        body=re.sub(r"\A(?:--[^\n]*\n|\s)*BEGIN;\s*","",s,count=1)
        body=re.sub(r"\nCOMMIT;\s*\Z","",body,count=1)
        result.append((path.name,hashlib.sha256(raw).hexdigest(),body))
    if not result or [int(x[0][:4]) for x in result]!=list(range(1,len(result)+1)):
        raise ValueError("migration sequence gap")
    return result

def migrate(conn):
    planned=migrations()
    conn.autocommit=True
    conn.execute("SELECT pg_advisory_lock(716050)")
    try:
        with conn.transaction():
            if conn.execute("SELECT to_regclass('satac_ops.schema_migrations')").fetchone()[0] is None:
                if conn.execute("SELECT to_regnamespace('knowledge')").fetchone()[0] is not None:
                    raise RuntimeError("existing untracked schema")
                conn.execute("CREATE SCHEMA satac_ops")
                conn.execute("REVOKE ALL ON SCHEMA satac_ops FROM PUBLIC")
                conn.execute("CREATE TABLE satac_ops.schema_migrations(name text PRIMARY KEY,sha256 text NOT NULL,applied_at timestamptz NOT NULL DEFAULT clock_timestamp())")
        existing=conn.execute("SELECT name,sha256 FROM satac_ops.schema_migrations ORDER BY name").fetchall()
        if existing!=[(n,h) for n,h,_ in planned[:len(existing)]]:
            raise RuntimeError("migration history drift or downgrade")
        for name,digest,body in planned[len(existing):]:
            with conn.transaction():
                conn.execute(body,prepare=False)
                conn.execute("INSERT INTO satac_ops.schema_migrations(name,sha256) VALUES(%s,%s)",(name,digest))
        with conn.transaction():
            role=conn.execute("SELECT rolcanlogin,rolsuper,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls,rolinherit FROM pg_roles WHERE rolname='satac_runtime'").fetchone()
            if role is None:
                conn.execute("CREATE ROLE satac_runtime LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS")
            elif role!=(True,False,False,False,False,False,True):
                raise RuntimeError("unexpected runtime role attributes")
            conn.execute("GRANT satac_reader TO satac_runtime")
            memberships=conn.execute("SELECT rolname FROM pg_roles WHERE rolname<>'satac_runtime' AND pg_has_role('satac_runtime',oid,'MEMBER') ORDER BY rolname").fetchall()
            if memberships!=[("satac_reader",)] or conn.execute("SELECT has_schema_privilege('satac_runtime','knowledge','USAGE')").fetchone()[0]:
                raise RuntimeError("unexpected runtime privileges")
            conn.execute(sql.SQL("ALTER ROLE satac_runtime PASSWORD {}").format(sql.Literal(secret("reader_password"))))
        return {"applied":len(planned),"new":len(planned)-len(existing)}
    finally:
        conn.execute("SELECT pg_advisory_unlock(716050)")

def digest_projection(conn,ids):
    value=conn.execute("""SELECT encode(public.digest(convert_to(jsonb_agg(knowledge.project(x) ORDER BY x)::text,'UTF8'),'sha256'),'hex')
        FROM unnest(%s::uuid[]) x""",(ids,)).fetchone()[0]
    if not value: raise ValueError("empty proposal")
    return value

def stage(conn):
    from pipelines.import_genesis_places import import_sample
    from pipelines import import_encyclopedia,import_editorial_network,import_directory,import_routes,import_snapshots,import_geology,import_cells,import_extended_topics,import_natural_history,import_landscape_prehistory,import_ancient_civilizations,import_late_antiquity_early_islam,import_islamic_knowledge,import_medieval_late_arabia,import_saudi_state_history,import_contemporary_saudi,import_regional_atlas,import_biodiversity_living_atlas,import_cultural_heritage,import_geology_resources,import_cross_continental_trade,import_heritage_connections,import_deep_history,import_bronze_iron_age,import_ancient_polities,import_physical_environments,import_watersheds_coasts_biodiversity,import_agriculture_environmental_history,import_civilizational_institutions,import_global_maritime_connections,import_science_comparative_landscapes,import_foundation_knowledge
    ids=[]
    with conn.transaction():
        for importer in (import_sample,import_encyclopedia.stage,import_editorial_network.stage,import_directory.stage,
                         import_routes.stage,import_snapshots.stage,import_geology.stage,import_cells.stage,import_extended_topics.stage,import_natural_history.stage,import_landscape_prehistory.stage,import_ancient_civilizations.stage,import_late_antiquity_early_islam.stage,import_islamic_knowledge.stage,import_medieval_late_arabia.stage,import_saudi_state_history.stage,import_contemporary_saudi.stage,import_regional_atlas.stage,import_biodiversity_living_atlas.stage,import_cultural_heritage.stage,import_geology_resources.stage,import_cross_continental_trade.stage,import_heritage_connections.stage,import_deep_history.stage,import_bronze_iron_age.stage,import_ancient_polities.stage,import_physical_environments.stage,import_watersheds_coasts_biodiversity.stage,import_agriculture_environmental_history.stage,import_civilizational_institutions.stage,import_global_maritime_connections.stage,import_science_comparative_landscapes.stage,import_foundation_knowledge.stage):
            ids.extend(importer(conn))
        ids=sorted(ids)
        if len(ids)!=3759 or len(set(ids))!=len(ids):
            raise ValueError("unexpected restored candidate membership")
        return {"format":"satac-initial-proposal-v1","version_ids":[str(x) for x in ids],
                "projection_sha256":digest_projection(conn,ids)}

def stage_encyclopedia_growth(conn, batch):
    """Stage a content batch using the existing importer, not the initial release."""
    from pipelines.article_catalog import ROOT as ARTICLE_ROOT, iter_catalog
    from pipelines.import_natural_history import load_collection, stage_collection
    batches = {"early_islam_people_events_places.v1.json": 77,
               "saudi_built_heritage.v1.json": 41,
               "saudi_local_geography.v1.json": 80,
               "arabian_literature_learning.v1.json": 66,
               "arabian_tribes_markets_polities.v1.json": 73,
               "saudi_biodiversity_species.v1.json": 88,
               "saudi_geology_minerals_fossils.v1.json": 92,
               "saudi_protected_landscapes.v1.json": 16,
               "saudi_crafts_tools_materials.v1.json": 32,
               "saudi_agriculture_tools_irrigation_harvest.v1.json": 32,
               "saudi_coastal_fisheries_navigation.v1.json": 32,
               "saudi_archaeology_inscriptions_surveys.v1.json": 32,
               "satac_multilane_013_001.v1.json": 50,
               "satac_multilane_013_002.v1.json": 107,
               "satac_multilane_013_003.v1.json": 18,
               "satac_multilane_013_004.v1.json": 30,
               "satac_multilane_013_005.v1.json": 40,
               "satac_multilane_013_006.v1.json": 12,
               "satac_multilane_013_007.v1.json": 6,
               "satac_multilane_013_008.v1.json": 29,
               "satac_multilane_013_009.v1.json": 36,
               "satac_multilane_013_010.v1.json": 52,
               "satac_multilane_013_011.v1.json": 24,
               "satac_multilane_013_012.v1.json": 10,
               "satac_multilane_013_013.v1.json": 17,
               "satac_multilane_013_014.v1.json": 12,
               "satac_multilane_013_015.v1.json": 11,
               "satac_multilane_013_016.v1.json": 10,
               "satac_multilane_013_017.v1.json": 10,
               "satac_multilane_013_018.v1.json": 8,
               "satac_multilane_013_019.v1.json": 8,
               "satac_multilane_013_020.v1.json": 11,
               "satac_multilane_013_021.v1.json": 9,
               "satac_multilane_013_022.v1.json": 7,
               "satac_multilane_013_023.v1.json": 11,
               "satac_multilane_013_024.v1.json": 14,
               "satac_multilane_013_025.v1.json": 16,
               "satac_multilane_013_026.v1.json": 19,
               "satac_multilane_013_027.v1.json": 21,
               "satac_multilane_013_028.v1.json": 23,
               "satac_multilane_013_029.v1.json": 20,
               "satac_multilane_013_030.v1.json": 16,
               "satac_multilane_013_031.v1.json": 17,
               "satac_multilane_013_032.v1.json": 35,
               "satac_multilane_013_033.v1.json": 56,
               "satac_multilane_013_034.v1.json": 62,
               "satac_multilane_013_035.v1.json": 57,
               "satac_multilane_013_036.v1.json": 61,
               "satac_multilane_013_037.v1.json": 60,
               "satac_multilane_013_038.v1.json": 68,
               "satac_multilane_013_039.v1.json": 65,
               "satac_multilane_013_040.v1.json": 64,
               "satac_multilane_013_041.v1.json": 62,
               "satac_multilane_013_042.v1.json": 62,
               "satac_multilane_013_043.v1.json": 53,
               "satac_multilane_013_044.v1.json": 54,
               "satac_multilane_013_045.v1.json": 53,
               "satac_multilane_013_046.v1.json": 52,
               "satac_multilane_013_047.v1.json": 56,
               "satac_multilane_013_048.v1.json": 53,
               "satac_multilane_013_049.v1.json": 55,
               "satac_multilane_013_050.v1.json": 56,
               "satac_multilane_013_051.v1.json": 58,
               "satac_multilane_013_052.v1.json": 61,
               "satac_multilane_013_053.v1.json": 58,
               "satac_multilane_013_054.v1.json": 61,
               "satac_multilane_013_055.v1.json": 55,
               "satac_multilane_013_056.v1.json": 56,
               "satac_multilane_013_057.v1.json": 53,
               "satac_multilane_013_058.v1.json": 57,
               "satac_multilane_013_059.v1.json": 56,
               "satac_multilane_013_060.v1.json": 51,
               "satac_multilane_013_061.v1.json": 51,
               "satac_multilane_013_062.v1.json": 52,
               "satac_multilane_013_063.v1.json": 55,
               "satac_multilane_013_064.v1.json": 51,
               "satac_multilane_013_065.v1.json": 48,
               "satac_multilane_013_066.v1.json": 49,
               "satac_multilane_013_067.v1.json": 50,
               "satac_multilane_013_068.v1.json": 52,
               "satac_multilane_013_069.v1.json": 39,
               "satac_multilane_013_070.v1.json": 60,
               "satac_multilane_013_071.v1.json": 58,
               "satac_multilane_013_072.v1.json": 58,
               "satac_multilane_013_073.v1.json": 48,
               "satac_multilane_013_074.v1.json": 46,
               "satac_multilane_013_075.v1.json": 50,
               "satac_multilane_013_076.v1.json": 54,
               "satac_multilane_013_077.v1.json": 52,
               "satac_multilane_013_078.v1.json": 57,
               "satac_multilane_013_079.v1.json": 58,
               "satac_multilane_013_080.v1.json": 61,
               "satac_multilane_013_081.v1.json": 55,
               "satac_multilane_013_082.v1.json": 62,
               "satac_multilane_013_083.v1.json": 59,
               "satac_multilane_013_084.v1.json": 58,
               "satac_multilane_013_085.v1.json": 56,
               "satac_multilane_013_086.v1.json": 56,
               "satac_multilane_013_087.v1.json": 61,
               "satac_multilane_013_088.v1.json": 61,
               "satac_multilane_013_089.v1.json": 55,
               "satac_multilane_013_090.v1.json": 54,
               "satac_multilane_013_091.v1.json": 57,
               "satac_multilane_013_092.v1.json": 58,
               "satac_multilane_013_093.v1.json": 60,
               "satac_multilane_013_094.v1.json": 94,
               "satac_multilane_013_095.v1.json": 86,
               "satac_multilane_013_096.v1.json": 79,
               "satac_multilane_013_097.v1.json": 79,
               "satac_multilane_013_098.v1.json": 67,
               "satac_multilane_013_099.v1.json": 82,
               "satac_multilane_013_100.v1.json": 81,
               "satac_multilane_013_101.v1.json": 91,
               "satac_multilane_013_102.v1.json": 82,
               "satac_multilane_013_103.v1.json": 76,
               "satac_multilane_013_104.v1.json": 80,
               "satac_multilane_013_105.v1.json": 83,
               "satac_multilane_013_106.v1.json": 74,
               "satac_multilane_013_107.v1.json": 71,
               "satac_multilane_013_108.v1.json": 65,
               "satac_multilane_013_109.v1.json": 51,
               "satac_multilane_013_110.v1.json": 58,
               "satac_multilane_013_111.v1.json": 62,
               "satac_multilane_013_112.v1.json": 47,
               "satac_multilane_013_113.v1.json": 49,
               "satac_multilane_013_114.v1.json": 48,
               "satac_multilane_013_115.v1.json": 8,
               "satac_multilane_013_116.v1.json": 17,
               "satac_multilane_013_117.v1.json": 19,
               "satac_multilane_013_118.v1.json": 20,
               "satac_multilane_013_119.v1.json": 16,
               "satac_multilane_013_120.v1.json": 16,
               "satac_multilane_013_121.v1.json": 14,
               "satac_multilane_013_122.v1.json": 5,
               "satac_multilane_013_123.v1.json": 7,
               "satac_multilane_013_124.v1.json": 5,
               "satac_multilane_013_125.v1.json": 6,
               "satac_multilane_013_126.v1.json": 5,
               "satac_multilane_013_127.v1.json": 6,
               "satac_multilane_013_128.v1.json": 6,
               "satac_multilane_013_129.v1.json": 6,
               "satac_multilane_013_130.v1.json": 6,
               "satac_multilane_013_131.v1.json": 6,
               "satac_multilane_013_132.v1.json": 5,
               "satac_multilane_013_133.v1.json": 5,
               "satac_multilane_013_134.v1.json": 6,
               "satac_multilane_013_135.v1.json": 6,
               "satac_multilane_013_136.v1.json": 6,
               "satac_multilane_013_137.v1.json": 6,
               "satac_multilane_013_138.v1.json": 6,
               "satac_multilane_013_139.v1.json": 6,
               "satac_multilane_013_140.v1.json": 6,
               "satac_multilane_013_141.v1.json": 6,
               "satac_multilane_013_142.v1.json": 6,
               "satac_multilane_013_143.v1.json": 8,
               "satac_multilane_013_144.v1.json": 8,
               "satac_multilane_013_145.v1.json": 8,
               "satac_multilane_013_146.v1.json": 9,
               "satac_multilane_013_147.v1.json": 9,
               "satac_multilane_013_148.v1.json": 9,
               "satac_multilane_013_149.v1.json": 9,
               "satac_multilane_013_150.v1.json": 9,
               "satac_multilane_013_151.v1.json": 9,
               "satac_multilane_013_152.v1.json": 9,
               "satac_multilane_013_153.v1.json": 9,
               "satac_multilane_013_154.v1.json": 9,
               "satac_multilane_013_155.v1.json": 10,
               "satac_multilane_013_156.v1.json": 149,
               "satac_multilane_013_157.v1.json": 168,
               "satac_multilane_013_158.v1.json": 219,
               "satac_multilane_013_159.v1.json": 275,
               "satac_multilane_013_160.v1.json": 275,
               "satac_multilane_013_161.v1.json": 249,
               "satac_multilane_013_162.v1.json": 326,
               "satac_multilane_013_163.v1.json": 431,
               "satac_multilane_013_164.v1.json": 479,
               "satac_multilane_013_165.v1.json": 711,
               "satac_multilane_013_166.v1.json": 795,
               "satac_multilane_013_167.v1.json": 679,
               "satac_multilane_013_168.v1.json": 730,
               "satac_multilane_013_169.v1.json": 776,
               "satac_multilane_013_170.v1.json": 1039,
               "satac_multilane_013_171.v1.json": 1083,
               "satac_multilane_013_172.v1.json": 1085,
               "satac_multilane_013_173.v1.json": 1081,
               "satac_multilane_013_174.v1.json": 1088,
               "satac_multilane_013_175.v1.json": 1047,
               "satac_multilane_013_176.v1.json": 407,
               "satac_multilane_013_177.v1.json": 537,
               "satac_multilane_013_178.v1.json": 470,
               "satac_multilane_013_179.v1.json": 598,
               "satac_multilane_013_180.v1.json": 473,
               "satac_multilane_013_181.v1.json": 441,
               "satac_multilane_013_182.v1.json": 569,
               "satac_multilane_013_183.v1.json": 546,
               "satac_multilane_013_184.v1.json": 544,
               "satac_multilane_013_185.v1.json": 50,
               "satac_multilane_013_186.v1.json": 85,
               "satac_multilane_013_187.v1.json": 62}
    if batch not in batches:
        raise ValueError("unknown encyclopedia batch")
    prior = {a["id"] for _, _, rows in iter_catalog() for a in rows}
    for name, count in batches.items():
        data = load_collection(ARTICLE_ROOT / name, count, prior)
        if name == batch:
            namespace = name.removesuffix(".json")
            versions = stage_collection(conn, data, "encyclopedia:"+namespace,
                                        "encyclopedia-editorial:"+namespace,
                                        "encyclopedia-evidence:"+namespace)
            return {"batch":name,"articles":len(versions),
                    "version_ids":[str(v) for v in versions],"publication_decision":None}
        prior.update(row["article"]["id"] for row in data["articles"])
    raise ValueError("unknown encyclopedia batch")


def publish_initial(conn,args):
    raw=sys.stdin.buffer.read(2_000_001)
    if len(raw)>2_000_000 or hashlib.sha256(raw).hexdigest()!=args.manifest_sha256:
        raise ValueError("proposal digest mismatch")
    proposal=json.loads(raw)
    if proposal.get("format")!="satac-initial-proposal-v1":
        raise ValueError("invalid proposal")
    ids=[UUID(x) for x in proposal["version_ids"]]
    if len(ids)!=3759 or ids!=sorted(set(ids)):
        raise ValueError("invalid initial membership")
    # Acquire the session lock before taking a repeatable-read snapshot.
    conn.autocommit=True
    conn.execute("SELECT pg_advisory_lock(716032)")
    try:
        with conn.transaction():
            conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ")
            if conn.execute("SELECT EXISTS(SELECT 1 FROM knowledge.release)").fetchone()[0]:
                raise RuntimeError("initial publication only")
            if digest_projection(conn,ids)!=proposal["projection_sha256"]:
                raise ValueError("staged projection changed")
            conn.execute("SET LOCAL ROLE satac_publisher")
            digest=conn.execute("SELECT knowledge.publish(%s,%s)",(args.release,ids)).fetchone()[0]
            if digest!=proposal["projection_sha256"] or conn.execute("SELECT knowledge.verify_release(%s)",(args.release,)).fetchone()[0] is not True:
                raise RuntimeError("publication digest mismatch")
            return {"release_id":str(args.release),"manifest_sha256":digest,"members":len(ids)}
    finally:
        conn.execute("SELECT pg_advisory_unlock(716032)")


def main():
    p=argparse.ArgumentParser(description=__doc__)
    sub=p.add_subparsers(dest="command",required=True)
    sub.add_parser("migrate")
    sub.add_parser("stage")
    growth=sub.add_parser("stage-encyclopedia",help="Stage one encyclopedia growth batch")
    growth.add_argument("--batch",required=True)
    for command in ("stage-geonames","propose-geonames-release","publish-geonames-release"):
        geo=sub.add_parser(command)
        geo.add_argument("--archive-dir",required=True,type=Path)
        if command!="stage-geonames":
            geo.add_argument("--expected-current",required=True,type=UUID)
        if command=="publish-geonames-release":
            geo.add_argument("--release",required=True,type=UUID)
            geo.add_argument("--manifest-sha256",required=True)

    enrich=sub.add_parser("enrich", help="Preview or stage recorded article enrichment; never publishes")
    enrich.add_argument("--release",type=UUID,help="Explicit active release for staging; omit for offline preview")
    enrich_plan=sub.add_parser("propose-enrichment-release")
    enrich_plan.add_argument("--expected-current",required=True,type=UUID)
    enrich_pub=sub.add_parser("publish-enrichment-release")
    enrich_pub.add_argument("--expected-current",required=True,type=UUID)
    enrich_pub.add_argument("--release",required=True,type=UUID)
    enrich_pub.add_argument("--manifest-sha256",required=True)
    pub=sub.add_parser("publish-initial")
    pub.add_argument("--manifest-sha256",required=True)
    pub.add_argument("--release",required=True,type=UUID)
    activate=sub.add_parser("activate-release")
    activate.add_argument("--expected-current",required=True,type=UUID)
    activate.add_argument("--target",required=True,type=UUID)
    activate.add_argument("--manifest-sha256",required=True)
    activate.add_argument("--reason",required=True)
    activate.add_argument("--actor",required=True)
    embedded=sub.add_parser("revoke-embedded-source")
    embedded.add_argument("--source",required=True,type=UUID)
    embedded.add_argument("--reason",required=True)
    embedded.add_argument("--actor",required=True)
    asset=sub.add_parser("revoke-asset")
    asset.add_argument("--path",required=True)
    asset.add_argument("--reason",required=True)
    asset.add_argument("--actor",required=True)
    url=sub.add_parser("revoke-embedded-url")
    url.add_argument("--url",required=True)
    url.add_argument("--reason",required=True)
    url.add_argument("--actor",required=True)
    identity=sub.add_parser("assert-external-identity")
    identity.add_argument("--entity",required=True,type=UUID)
    identity.add_argument("--namespace",required=True)
    identity.add_argument("--external-id",required=True)
    identity.add_argument("--source",required=True,type=UUID)
    identity.add_argument("--locator")
    identity.add_argument("--actor",required=True)
    proposal=sub.add_parser("propose-identity")
    proposal.add_argument("--entity-a",required=True,type=UUID)
    proposal.add_argument("--entity-b",required=True,type=UUID)
    proposal.add_argument("--reason",required=True)
    proposal.add_argument("--actor",required=True)
    decision=sub.add_parser("decide-identity")
    decision.add_argument("--candidate",required=True,type=UUID)
    decision.add_argument("--expected",type=UUID)
    decision.add_argument("--decision",required=True,choices=("same_entity","distinct_entities","undetermined"))
    decision.add_argument("--reason",required=True)
    decision.add_argument("--reviewer",required=True)
    decision.add_argument("--source",type=UUID)
    decision.add_argument("--locator")
    review=sub.add_parser("record-claim-review")
    review.add_argument("--version",required=True,type=UUID)
    review.add_argument("--expected",type=UUID)
    review.add_argument("--decision",required=True,choices=("verified","review_required","disputed","known_incorrect"))
    review.add_argument("--reason",required=True)
    review.add_argument("--reviewer",required=True)
    link=sub.add_parser("stage-identity-link")
    link.add_argument("--decision",required=True,type=UUID)
    link.add_argument("--alias",required=True,type=UUID)
    link.add_argument("--canonical",required=True,type=UUID)
    a=p.parse_args()
    if a.command=="enrich" and a.release is None:
        from pipelines.stage_h3_domestic_enrichment import batch_candidates
        rows=[{"seed_id":row["seed_id"],"article_id":row["target_article"],
               "scope":scope,"added_sections":row["sections_after"]-row["sections_before"],
               "added_bibliography":row["new_source_count"]}
              for scope,external in (("domestic",False),("external",True))
              for row,_ in batch_candidates(external)]
        print(json.dumps({"count":len(rows),"candidates":rows,"publication_decision":None},ensure_ascii=False))
        return
    with connection() as conn:
        if a.command=="enrich":
            from pipelines.stage_h3_domestic_enrichment import stage_batch
            with conn.transaction():
                domestic=stage_batch(conn,a.release)
                external=stage_batch(conn,a.release,external=True)
                result={"expected_release":str(a.release),"count":domestic["count"]+external["count"],
                        "staged":domestic["staged"]+external["staged"],"publication_decision":None}
        elif a.command in ("stage-geonames","propose-geonames-release","publish-geonames-release"):
            from ops.geonames_release import run
            result=run(conn,a)
        elif a.command=="migrate":result=migrate(conn)
        elif a.command=="stage":result=stage(conn)
        elif a.command=="stage-encyclopedia":result=stage_encyclopedia_growth(conn,a.batch)
        elif a.command=="publish-initial":result=publish_initial(conn,a)
        elif a.command=="propose-enrichment-release":
            from ops.enrichment_release import prepare
            result=prepare(conn,a.expected_current)
        elif a.command=="publish-enrichment-release":
            from ops.enrichment_release import publish
            result=publish(conn,a)
        elif a.command=="stage-identity-link":
            with conn.transaction():
                conn.execute("SET LOCAL ROLE satac_curator")
                v=conn.execute("SELECT knowledge.stage_identity_link(%s,%s,%s)",(a.decision,a.alias,a.canonical)).fetchone()[0]
                result={"operation":a.command,"version_id":str(v)}
        elif a.command in ("assert-external-identity","propose-identity","decide-identity","record-claim-review"):
            with conn.transaction():
                conn.execute("SET LOCAL ROLE satac_curator")
                if a.command=="assert-external-identity":
                    value=conn.execute("SELECT knowledge.assert_external_identity(%s,%s,%s,%s,%s,%s)",
                        (a.entity,a.namespace,a.external_id,a.source,a.locator,a.actor)).fetchone()[0]
                elif a.command=="propose-identity":
                    value=conn.execute("SELECT knowledge.propose_identity(%s,%s,%s,%s)",
                        (a.entity_a,a.entity_b,a.reason,a.actor)).fetchone()[0]
                elif a.command=="decide-identity":
                    value=conn.execute("SELECT knowledge.decide_identity(%s,%s,%s,%s,%s,%s,%s)",
                        (a.candidate,a.expected,a.decision,a.reason,a.reviewer,a.source,a.locator)).fetchone()[0]
                else:
                    value=conn.execute("SELECT knowledge.record_claim_review(%s,%s,%s,%s,%s)",
                        (a.version,a.expected,a.decision,a.reason,a.reviewer)).fetchone()[0]
                result={"operation":a.command,"id":str(value)}
        elif a.command=="revoke-embedded-url":
            with conn.transaction():
                conn.execute("SET LOCAL ROLE satac_curator")
                conn.execute("SELECT knowledge.revoke_embedded_url(%s,%s,%s)",(a.url,a.reason,a.actor))
                result={"recorded":True,"operation":a.command}
        elif a.command=="revoke-asset":
            with conn.transaction():
                conn.execute("SET LOCAL ROLE satac_curator")
                conn.execute("SELECT knowledge.revoke_asset(%s,%s,%s)",(a.path,a.reason,a.actor))
                result={"recorded":True,"operation":a.command}
        elif a.command=="revoke-embedded-source":
            with conn.transaction():
                conn.execute("SET LOCAL ROLE satac_curator")
                conn.execute("SELECT knowledge.revoke_embedded_source(%s,%s,%s)",(a.source,a.reason,a.actor))
                result={"recorded":True,"operation":a.command}
        else:
            with conn.transaction():
                conn.execute("SET LOCAL ROLE satac_publisher")
                event=conn.execute("SELECT knowledge.activate_release(%s,%s,%s,%s,%s)",
                    (a.expected_current,a.target,a.manifest_sha256,a.reason,a.actor)).fetchone()[0]
                result={"activation_id":str(event),"release_id":str(a.target)}
    print(json.dumps(result,ensure_ascii=False,sort_keys=True,separators=(",",":")))

if __name__=="__main__":
    main()
