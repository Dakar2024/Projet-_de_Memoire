"""Passage bronze → silver : dix tables Delta typées, historique SCD2 sur `clinvar_variant`."""
from __future__ import annotations

import io
import json
import logging
import re

import polars as pl
from deltalake import DeltaTable

from ingestion.config import BRONZE, PANEL_GENES
from ingestion.errors import ConfigurationError, OutOfOrderMonthError, SourceSchemaError
from ingestion.medgen import parse_medgen_conceptmeta
from ingestion.storage import (
    find_complete_partitions,
    get_bytes,
    layer_uri,
    partition_uri,
    scan_parquet,
    storage_options,
)
from transformations.quality_check_silver import (
    SilverQualityError,
    find_disease_alignment_error,
    find_retirement_error,
    find_silver_errors,
)
from transformations.silver_io import silver_table_uri

log = logging.getLogger(__name__)

# Colonnes techniques bronze, jamais propagées en Silver.
_BRONZE_TECHNICAL_COLUMNS = ["_source_version", "_logical_date", "_ingested_at"]

# Exemples d'`alleleid` cités au journal : assez pour retrouver le cas dans ClinVar, sans noyer le log.
_LOGGED_EXAMPLES = 5

# Date d'une partition dans son chemin (`.../dt=2026-12-01/panel=brca`).
_PARTITION_DATE = re.compile(r"/dt=(\d{4}-\d{2}-\d{2})/")


def _read_bronze_table(bronze_partition: str) -> pl.DataFrame:
    """Lit le `data.parquet` d'une partition bronze, sans ses colonnes techniques."""
    df = pl.read_parquet(io.BytesIO(get_bytes(f"{bronze_partition}/data.parquet")))
    return df.drop(_BRONZE_TECHNICAL_COLUMNS, strict=False)


def _write_silver_snapshot(df: pl.DataFrame, table_uri: str, panel: str) -> None:
    """Remplace les lignes du seul panel courant dans une table Silver sans historique."""
    df.write_delta(
        table_uri,
        mode="overwrite",
        storage_options=storage_options(table_uri),
        delta_write_options={"partition_by": ["panel"], "predicate": f"panel = '{panel}'"},
    )


def _load_clinvar_variants(bronze_partition: str, genes: list[str]) -> pl.DataFrame:
    """Lit les variants ClinVar GRCh38 du panel, dédoublonnés par `alleleid` (source commune des tables variant)."""
    grch38 = (
        scan_parquet(f"{bronze_partition}/data.parquet")
        .drop(_BRONZE_TECHNICAL_COLUMNS, strict=False)
        .filter(pl.col("assembly") == "GRCh38")
    )
    # Filtre au panel avant `.collect()` : tout le ClinVar GRCh38 en mémoire tue le worker (OOM).
    panel_ids = (
        grch38.select("alleleid", pl.col("genesymbol").str.split(";").alias("gene_symbol"))
        .explode("gene_symbol", empty_as_null=True)
        .filter(pl.col("gene_symbol").is_in(genes))
        .select("alleleid")
        .unique()
        .collect()["alleleid"]
        .to_list()
    )
    return (
        grch38.filter(pl.col("alleleid").is_in(panel_ids))
        .unique(subset=["alleleid"], keep="first", maintain_order=True)
        .collect()
    )


def _build_clinvar_variant_gene(clinvar_variants: pl.DataFrame, genes: list[str]) -> pl.DataFrame:
    """Éclate `genesymbol` (gènes joints par `;`) et garde le panel : cette table définit les variants du panel."""
    exploded = (
        clinvar_variants.select(["alleleid", "genesymbol"])
        .with_columns(pl.col("genesymbol").str.split(";").alias("gene_symbol"))
        .explode("gene_symbol", empty_as_null=True)
        .drop("genesymbol")
    )
    return exploded.filter(pl.col("gene_symbol").is_in(genes))


# Identifiants de maladie portés par `phenotypeids` (MedGen accepte aussi la forme `CN123`).
_DISEASE_ID_PATTERNS = {
    "medgen_cui": r"MedGen:(CN?\d+)",
    "omim_id": r"OMIM:(\d+)",
    "orpha_id": r"Orphanet:(\d+)",
    "mondo_id": r"MONDO:(MONDO:\d+)",
}

# Libellés « sans maladie » de ClinVar ; ils ont leur propre CUI, d'où un filtre sur le nom.
_PLACEHOLDER_DISEASE_NAMES = ["not provided", "not specified"]
# Libellés de regroupement (« 6 conditions », nom et identifiant à la fois) et « - » (aucune maladie) :
# ils ne désignent aucune maladie et remplissaient les listes des fiches gène du RAG.
_GROUP_LABEL_PATTERN = r"^(-|\d+ conditions?)$"


def _build_clinvar_variant_disease(clinvar_variants: pl.DataFrame) -> pl.DataFrame:
    """Éclate `phenotypelist`/`phenotypeids` en une ligne par (variant, maladie) ; nom nul si désalignés."""
    groups = (
        clinvar_variants.select(
            "alleleid",
            pl.col("phenotypelist").str.split("|").alias("group_names"),
            pl.col("phenotypeids").str.split("|").alias("group_ids"),
        )
        .filter(pl.col("group_names").list.len() == pl.col("group_ids").list.len())
        .explode("group_names", "group_ids", empty_as_null=True)
        .with_columns(
            pl.col("group_names").str.split(";").alias("names"),
            pl.col("group_ids").str.split(";").alias("ids"),
        )
    )
    same_length = pl.col("names").list.len() == pl.col("ids").list.len()
    aligned = groups.filter(same_length).explode("names", "ids", empty_as_null=True)
    misaligned = (
        groups.filter(~same_length)
        .explode("ids", empty_as_null=True)
        .with_columns(pl.lit(None, dtype=pl.Utf8).alias("names"))
    )

    rows = pl.concat([
        aligned.select("alleleid", "names", "ids"),
        misaligned.select("alleleid", "names", "ids"),
    ]).with_columns(
        pl.col("names").str.strip_chars().alias("disease_name"),
        *[
            pl.col("ids").str.extract(pattern, 1).alias(column)
            for column, pattern in _DISEASE_ID_PATTERNS.items()
        ],
    )

    without_id = pl.all_horizontal(
        [pl.col(column).is_null() for column in _DISEASE_ID_PATTERNS]
    )
    name = pl.col("disease_name").str.to_lowercase()
    placeholder = name.is_in(_PLACEHOLDER_DISEASE_NAMES) | name.str.contains(_GROUP_LABEL_PATTERN)
    return (
        rows.filter(~placeholder.fill_null(False) & ~(without_id & pl.col("disease_name").is_null()))
        .select("alleleid", "disease_name", *_DISEASE_ID_PATTERNS)
        .unique(subset=["alleleid", "disease_name", "medgen_cui"], keep="first")
    )


def _phenotype_group_sizes(column: str) -> pl.Expr:
    """Nombre de sous-entrées (`;`) de chaque groupe (`|`) d'une colonne de phénotypes ClinVar."""
    return pl.col(column).str.split("|").list.eval(pl.element().str.split(";").list.len())


def _misaligned_disease_variants(clinvar_variants: pl.DataFrame) -> pl.Series:
    """`alleleid` dont `_build_clinvar_variant_disease` perd des maladies ou leur nom : structures différentes."""
    sizes_differ = _phenotype_group_sizes("phenotypelist").ne_missing(_phenotype_group_sizes("phenotypeids"))
    return clinvar_variants.filter(sizes_differ)["alleleid"]


# `NM_014855.3(AP5Z1):c.80_83delinsTGCTG (p.X)` → accession, version, HGVS c. et p. (optionnel).
_HGVS_PATTERN = re.compile(
    r"^(?P<accession>[A-Z]+_\d+)\.(?P<version>\d+)\([^)]+\):(?P<hgvs_c>[^\s(]+)"
    r"(?:\s*\((?P<hgvs_p>p\.[^)]+)\))?"
)


def _parse_hgvs(name: str) -> dict:
    """Extrait accession, version et HGVS d'un nom ClinVar ; champs nuls s'il n'est pas reconnu."""
    match = _HGVS_PATTERN.match(name)
    if not match:
        return {"refseq_accession": None, "refseq_version": None, "hgvs_c": None, "hgvs_p": None}
    return {
        "refseq_accession": match.group("accession"),
        "refseq_version": int(match.group("version")),
        "hgvs_c": match.group("hgvs_c"),
        "hgvs_p": match.group("hgvs_p"),
    }


# Le bronze garde ClinVar en texte ; le Silver type les dates et les quantités. Les identifiants
# (`alleleid`, `variationid`, `geneid`) restent du texte : clés de jointure, jamais calculées.
CLINVAR_DATE_FORMAT = "%b %d, %Y"
_CLINVAR_DATE_COLUMNS = ("lastevaluated", "somaticclinicalimpactlastevaluated", "oncogenicitylastevaluated")
_CLINVAR_INTEGER_COLUMNS = ("start", "stop", "positionvcf", "numbersubmitters", "clinsigsimple")
_CLINVAR_BOOLEAN_COLUMNS = {"testedingtr": {"Y": True, "N": False}}
# « - » est la valeur « non renseigné » de ClinVar, pas une valeur illisible.
_CLINVAR_MISSING = "-"
_UNREADABLE_EXAMPLES = 3


def _clinvar_conversion(column: str) -> pl.Expr | None:
    """Conversion non stricte d'une colonne ClinVar texte (« - » → nul) ; `None` si elle reste du texte."""
    text = pl.when(pl.col(column) != _CLINVAR_MISSING).then(pl.col(column))
    if column in _CLINVAR_DATE_COLUMNS:
        return text.str.strptime(pl.Date, CLINVAR_DATE_FORMAT, strict=False)
    if column in _CLINVAR_INTEGER_COLUMNS:
        return text.cast(pl.Int64, strict=False)
    if column in _CLINVAR_BOOLEAN_COLUMNS:
        return text.replace_strict(_CLINVAR_BOOLEAN_COLUMNS[column], default=None, return_dtype=pl.Boolean)
    return None


def type_clinvar_columns(df: pl.DataFrame) -> pl.DataFrame:
    """Type les dates, quantités et booléens ClinVar encore en texte ; refuse toute valeur illisible hors « - »."""
    # Colonne déjà typée laissée telle quelle : la migration du Silver existant se rejoue sans effet.
    # Colonnes présentes seulement : `raw_to_bronze` garantit déjà l'en-tête complet de ClinVar.
    conversions = {
        column: expr
        for column in df.columns
        if df.schema[column] == pl.Utf8 and (expr := _clinvar_conversion(column)) is not None
    }
    typed = df.with_columns(**conversions)
    errors = []
    for column in conversions:
        source = df[column]
        unreadable = source.filter(typed[column].is_null() & source.is_not_null() & (source != _CLINVAR_MISSING))
        if unreadable.len():
            examples = unreadable.unique(maintain_order=True).head(_UNREADABLE_EXAMPLES).to_list()
            errors.append(f"{column} : {unreadable.len()} valeur(s) illisible(s), ex. {examples}")
    if errors:
        raise SourceSchemaError(
            "ClinVar a changé le format de colonnes typées en Silver, rien n'a été écrit : "
            + "; ".join(errors) + " ; adapter type_clinvar_columns (bronze_to_silver) avant de relancer"
        )
    return typed


def _build_clinvar_variant_rows(
    clinvar_variants: pl.DataFrame, refseq_df: pl.DataFrame, variant_gene: pl.DataFrame
) -> pl.DataFrame:
    """Construit une ligne typée par variant du panel, HGVS parsé et validé contre RefSeq (SCD2 ajouté à l'écriture)."""
    panel_ids = variant_gene["alleleid"].unique().to_list()

    filtered = type_clinvar_columns(
        clinvar_variants.filter(pl.col("alleleid").is_in(panel_ids))
    ).with_columns(pl.col("rs_dbsnp").cast(pl.Int64))

    parsed = [
        {"alleleid": row["alleleid"], **_parse_hgvs(row["name"])}
        for row in filtered.select(["alleleid", "name"]).to_dicts()
    ]
    hgvs_df = pl.DataFrame(
        parsed,
        schema={
            "alleleid": pl.Utf8, "refseq_accession": pl.Utf8,
            "refseq_version": pl.Int64, "hgvs_c": pl.Utf8, "hgvs_p": pl.Utf8,
        },
    )

    known_accessions = set(refseq_df["accession"].to_list())
    # `fill_null(False)` : un HGVS non reconnu vaut `False`, pas `null`.
    hgvs_df = hgvs_df.with_columns(
        pl.col("refseq_accession")
        .is_in(known_accessions)
        .fill_null(False)
        .alias("refseq_accession_known")
    )

    return filtered.join(hgvs_df, on="alleleid")


def _build_ncbi_gene(bronze_partition: str) -> pl.DataFrame:
    """Extrait les champs connus d'`esummary_json` ; un gène non résolu garde sa ligne, champs nuls."""
    df = _read_bronze_table(bronze_partition)
    rows = [
        {
            "gene_symbol": row["gene_symbol"],
            **{
                field: json.loads(row["esummary_json"]).get(field)
                for field in ("name", "description", "maplocation", "summary")
            },
        }
        for row in df.to_dicts()
    ]
    # Schéma explicite : une colonne entièrement nulle serait typée `Null`, refusé par Delta.
    return pl.DataFrame(
        rows,
        schema={
            "gene_symbol": pl.Utf8, "name": pl.Utf8, "description": pl.Utf8,
            "maplocation": pl.Utf8, "summary": pl.Utf8,
        },
    )


def _build_refseq_transcript(bronze_partition: str) -> pl.DataFrame:
    """Éclate `transcripts_json` en une ligne par transcrit (`NM_007294.4` → accession + version)."""
    df = _read_bronze_table(bronze_partition)
    rows = []
    for row in df.to_dicts():
        for transcript in json.loads(row["transcripts_json"]):
            accession, _, version = transcript["accessionversion"].partition(".")
            rows.append({
                "gene_symbol": row["gene_symbol"],
                "accession": accession,
                "version": int(version) if version else None,
            })
    return pl.DataFrame(rows, schema={"gene_symbol": pl.Utf8, "accession": pl.Utf8, "version": pl.Int64})


def _build_medgen_tables(bronze_partition: str) -> tuple[pl.DataFrame, pl.DataFrame, pl.DataFrame]:
    """Construit `medgen_concept`, `medgen_mim` et `medgen_inheritance` depuis le `conceptmeta`."""
    df = _read_bronze_table(bronze_partition)

    concept_rows, mim_rows, inheritance_rows = [], [], []
    for row in df.to_dicts():
        esummary = json.loads(row["esummary_json"])
        conceptmeta = esummary.get("conceptmeta")
        parsed = parse_medgen_conceptmeta(conceptmeta) if conceptmeta else {
            "mim_number": None, "mim_numbers": [], "mode_inheritance": None,
            "modes_inheritance": [], "clinical_summary": None, "definitions": [],
        }
        concept_rows.append({
            "cui": row["cui"],
            "conceptmeta_xml": conceptmeta,
            "mim_number": parsed["mim_number"] or None,
            "mode_inheritance": parsed["mode_inheritance"] or None,
            "clinical_summary": parsed["clinical_summary"] or None,
        })
        mim_rows.extend({"cui": row["cui"], "mim_number": mim} for mim in parsed["mim_numbers"])
        inheritance_rows.extend(
            {"cui": row["cui"], "mode_inheritance": mode} for mode in parsed["modes_inheritance"]
        )

    # Schéma explicite : un CUI non résolu laisse des colonnes entièrement nulles.
    return (
        pl.DataFrame(
            concept_rows,
            schema={
                "cui": pl.Utf8, "conceptmeta_xml": pl.Utf8, "mim_number": pl.Utf8,
                "mode_inheritance": pl.Utf8, "clinical_summary": pl.Utf8,
            },
        ),
        pl.DataFrame(mim_rows, schema={"cui": pl.Utf8, "mim_number": pl.Utf8}),
        pl.DataFrame(inheritance_rows, schema={"cui": pl.Utf8, "mode_inheritance": pl.Utf8}),
    )


def _inheritance_with_fallback(
    fresh: pl.DataFrame,
    concept: pl.DataFrame,
    published: pl.DataFrame | None,
    origin_month: str | None,
    logical_date: str,
) -> pl.DataFrame:
    """Reprend la transmission publiée si MedGen n'en renvoie aucune ; sans version publiée, le contrôle bloque."""
    # MedGen a retiré la transmission de son esummary et de ses pages en décembre 2026 (0 sur 352 contre 85 sur
    # 351 en novembre) : la reprise est durable, d'où l'âge de la donnée au journal.
    if not fresh.is_empty() or published is None:
        return fresh
    kept = published.filter(pl.col("cui").is_in(concept["cui"].to_list())).select(fresh.columns)
    if not kept.is_empty():
        origin = (
            f"dernière transmission fournie par MedGen : {origin_month[:7]}, "
            f"âge {_months_between(origin_month, logical_date)} mois"
            if origin_month
            else "mois d'origine introuvable dans le Bronze"
        )
        log.warning(
            "medgen_inheritance : source dégradée (aucun mode de transmission renvoyé), "
            "%d ligne(s) reprises de la version publiée ; %s",
            kept.height,
            origin,
        )
    return kept


def _months_between(start_date: str, end_date: str) -> int:
    """Nombre de mois calendaires entre deux dates ISO (`AAAA-MM-JJ`), le jour étant ignoré."""
    start_year, start_month = int(start_date[:4]), int(start_date[5:7])
    end_year, end_month = int(end_date[:4]), int(end_date[5:7])
    return (end_year - start_year) * 12 + end_month - start_month


def _last_month_with_inheritance(panel: str, logical_date: str, lake_uri: str | None) -> str | None:
    """Date de la dernière partition Bronze MedGen antérieure qui contient au moins un mode de transmission."""
    # Relit le Bronze, conservé sans purge, plutôt qu'ajouter une colonne : le schéma Silver reste inchangé.
    partitions = find_complete_partitions(f"{layer_uri(BRONZE, lake_uri)}/medgen")
    dated = []
    for partition in partitions:
        match = _PARTITION_DATE.search(partition)
        if match and partition.endswith(f"/panel={panel}") and match.group(1) < logical_date:
            dated.append((match.group(1), partition))
    for partition_date, partition in sorted(dated, reverse=True):
        if not _build_medgen_tables(partition)[2].is_empty():
            return partition_date
    return None


def _build_hpo_gene_phenotype(bronze_partition: str, genes: list[str]) -> pl.DataFrame:
    """Garde les lignes HPO des gènes du panel (vide pour HBS1L et MYB, c'est attendu)."""
    df = _read_bronze_table(bronze_partition)
    return df.filter(pl.col("gene_symbol").is_in(genes))


def _build_hpo_term(bronze_partition: str) -> pl.DataFrame:
    """Extrait definition/synonyms/xrefs de `details_json` ; un terme retiré garde sa ligne."""
    df = _read_bronze_table(bronze_partition)
    rows = []
    for row in df.to_dicts():
        details = json.loads(row["details_json"])
        rows.append({
            "gene_symbol": row["gene_symbol"],
            "hpo_id": row["hpo_id"],
            "hpo_name": row["hpo_name"],
            "definition": details.get("definition") or None,
            "synonyms": details.get("synonyms") or [],
            "xrefs": details.get("xrefs") or [],
        })
    # Schéma explicite : des listes toutes vides seraient typées `List(Null)`, refusé par Delta.
    return pl.DataFrame(
        rows,
        schema={
            "gene_symbol": pl.Utf8, "hpo_id": pl.Utf8, "hpo_name": pl.Utf8,
            "definition": pl.Utf8, "synonyms": pl.List(pl.Utf8), "xrefs": pl.List(pl.Utf8),
        },
    )


# Seuls ces champs (reclassification) créent une nouvelle version SCD2.
_CLINVAR_WATCHED_FIELDS = ["clinicalsignificance", "reviewstatus", "lastevaluated"]


def _check_month_order(table_uri: str, panel: str, logical_date: str) -> None:
    """Refuse un mois antérieur au plus récent `valid_from` du panel ; le même mois reste rejouable.

    La fusion SCD2 compare toujours aux lignes courantes : un mois ancien rejoué après un plus
    récent fermerait les versions récentes avant leur début et rendrait l'état ancien courant.
    """
    if not DeltaTable.is_deltatable(table_uri, storage_options=storage_options(table_uri)):
        return
    latest = (
        pl.read_delta(table_uri, columns=["panel", "valid_from"], storage_options=storage_options(table_uri))
        .filter(pl.col("panel") == panel)
        .select(pl.col("valid_from").max())
        .item()
    )
    if latest is not None and logical_date < latest:
        raise OutOfOrderMonthError(
            f"clinvar_variant ({panel}) contient déjà le mois {latest} : y ajouter {logical_date} "
            "après lui fausserait l'historique SCD2 (voir reference/procedure_reprise.md)"
        )


def _changed_rows(rows: pl.DataFrame, current: pl.DataFrame) -> pl.DataFrame:
    """Lignes de `rows` nouvelles ou dont un champ surveillé diffère de la version courante."""
    # `_matched_current` distingue « sans correspondance » d'un champ surveillé réellement nul.
    current_watched = (
        current.select(["alleleid"] + _CLINVAR_WATCHED_FIELDS)
        .rename({f: f"cur_{f}" for f in _CLINVAR_WATCHED_FIELDS})
        .with_columns(pl.lit(True).alias("_matched_current"))
    )
    joined = rows.join(current_watched, on="alleleid", how="left")
    # `ne_missing` et non `!=` : détecte aussi la transition `null → valeur`.
    changed = pl.any_horizontal(
        [pl.col(f).ne_missing(pl.col(f"cur_{f}")) for f in _CLINVAR_WATCHED_FIELDS]
    ) | pl.col("_matched_current").is_null()
    return joined.filter(changed).drop(
        [f"cur_{f}" for f in _CLINVAR_WATCHED_FIELDS] + ["_matched_current"]
    )


def _retired_variants(rows: pl.DataFrame, current: pl.DataFrame) -> pl.DataFrame:
    """Versions courantes absentes du lot du mois : sorties du panel, fermées sans nouvelle version (P19)."""
    return current.join(rows.select("alleleid"), on="alleleid", how="anti")


def _read_published_panel(table_uri: str, panel: str) -> pl.DataFrame | None:
    """Lit une table Silver du panel telle qu'elle est publiée ; `None` si la table n'existe pas encore."""
    if not DeltaTable.is_deltatable(table_uri, storage_options=storage_options(table_uri)):
        return None
    return pl.read_delta(table_uri, storage_options=storage_options(table_uri)).filter(
        pl.col("panel") == panel
    )


def _check_typed_schema(published: pl.DataFrame | None) -> None:
    """Refuse un `clinvar_variant` publié encore en texte : la fusion échouerait sur un schéma différent."""
    if published is not None and published.schema["lastevaluated"] == pl.Utf8:
        raise ConfigurationError(
            "clinvar_variant est encore en texte (écrit avant le typage du Silver, ou sauvegarde restaurée) : "
            "lancer `python scripts/migrer_types_silver.py` dans le conteneur scheduler, puis relancer "
            "(voir reference/procedure_reprise.md)"
        )


def _project_clinvar_variant(rows: pl.DataFrame, published: pl.DataFrame | None) -> pl.DataFrame:
    """`alleleid` et `is_current` de `clinvar_variant` du panel après la fusion SCD2, sans rien écrire."""
    new_current = rows.select("alleleid").with_columns(pl.lit(True).alias("is_current"))
    if published is None:
        return new_current
    current = published.filter(pl.col("is_current"))
    changed = _changed_rows(rows, current)
    # La fusion ferme la version courante d'un variant changé ou absent du lot ; seul le changé
    # reçoit une nouvelle version.
    closed_ids = pl.concat([changed["alleleid"], _retired_variants(rows, current)["alleleid"]])
    closed = pl.col("alleleid").is_in(closed_ids.implode())
    return pl.concat([
        published.select("alleleid", (pl.col("is_current") & ~closed).alias("is_current")),
        changed.select("alleleid").with_columns(pl.lit(True).alias("is_current")),
    ])


def _write_clinvar_variant(
    rows: pl.DataFrame, table_uri: str, panel: str, logical_date: str
) -> None:
    """Écrit `clinvar_variant` en SCD2 (création, sinon MERGE) ; `rows` porte déjà `panel`, rejeu idempotent."""
    if not DeltaTable.is_deltatable(table_uri, storage_options=storage_options(table_uri)):
        initial = rows.with_columns([
            pl.lit(logical_date).alias("valid_from"),
            pl.lit(None, dtype=pl.Utf8).alias("valid_to"),
            pl.lit(True).alias("is_current"),
        ])
        initial.write_delta(
            table_uri,
            mode="overwrite",
            storage_options=storage_options(table_uri),
            delta_write_options={"partition_by": ["panel"]},
        )
        return

    current = pl.read_delta(table_uri, storage_options=storage_options(table_uri)).filter(
        pl.col("is_current") & (pl.col("panel") == panel)
    )
    to_process = _changed_rows(rows, current)
    retired = _retired_variants(rows, current)

    if to_process.is_empty() and retired.is_empty():
        return

    # Une fermeture ne lit que la clé et le panel : ses autres colonnes restent nulles (`diagonal`).
    close_ids = pl.concat([
        to_process.filter(pl.col("alleleid").is_in(current["alleleid"].implode()))["alleleid"],
        retired["alleleid"],
    ])
    close_rows = pl.DataFrame({"merge_key": close_ids}).with_columns(
        pl.lit(panel).alias("panel"), pl.lit("close").alias("action")
    )
    insert_rows = to_process.with_columns([
        pl.lit(None, dtype=pl.Utf8).alias("merge_key"),
        pl.lit("insert_new").alias("action"),
        pl.lit(logical_date).alias("valid_from"),
        pl.lit(None, dtype=pl.Utf8).alias("valid_to"),
        pl.lit(True).alias("is_current"),
    ])
    staged = pl.concat([close_rows, insert_rows], how="diagonal")

    merger = staged.write_delta(
        table_uri,
        mode="merge",
        storage_options=storage_options(table_uri),
        delta_merge_options={
            "predicate": (
                "target.alleleid = source.merge_key AND target.panel = source.panel "
                "AND target.is_current = true"
            ),
            "source_alias": "source",
            "target_alias": "target",
        },
    )
    write_cols = [c for c in staged.columns if c not in ("merge_key", "action")]
    (
        merger.when_matched_update(
            updates={"is_current": "false", "valid_to": f"'{logical_date}'"},
            predicate="source.action = 'close'",
        )
        .when_not_matched_insert(
            updates={c: f"source.{c}" for c in write_cols},
            predicate="source.action = 'insert_new'",
        )
        .execute()
    )


def bronze_to_silver(logical_date: str, panel: str, lake_uri: str | None = None) -> None:
    """Construit les dix tables Silver du panel ; seule `clinvar_variant` garde un historique (SCD2)."""
    genes = PANEL_GENES[panel]
    # Avant toute écriture : les neuf instantanés reviendraient eux aussi au mois ancien.
    _check_month_order(silver_table_uri("clinvar_variant", lake_uri), panel, logical_date)

    clinvar_partition = partition_uri(BRONZE, "clinvar", logical_date, lake_uri=lake_uri)
    hpo_partition = partition_uri(BRONZE, "hpo", logical_date, lake_uri=lake_uri)
    ncbi_gene_partition = partition_uri(BRONZE, "ncbi_gene", logical_date, panel=panel, lake_uri=lake_uri)
    refseq_partition = partition_uri(BRONZE, "refseq", logical_date, panel=panel, lake_uri=lake_uri)
    medgen_partition = partition_uri(BRONZE, "medgen", logical_date, panel=panel, lake_uri=lake_uri)
    hpo_terms_partition = partition_uri(BRONZE, "hpo_terms", logical_date, panel=panel, lake_uri=lake_uri)

    clinvar_variants = _load_clinvar_variants(clinvar_partition, genes)
    variant_gene = _build_clinvar_variant_gene(clinvar_variants, genes)
    panel_variants = clinvar_variants.filter(pl.col("alleleid").is_in(variant_gene["alleleid"].unique().to_list()))
    variant_disease = _build_clinvar_variant_disease(panel_variants)
    misaligned = _misaligned_disease_variants(panel_variants)
    refseq_transcript = _build_refseq_transcript(refseq_partition)
    variant_rows = _build_clinvar_variant_rows(clinvar_variants, refseq_transcript, variant_gene)

    concept, mim, inheritance = _build_medgen_tables(medgen_partition)
    if inheritance.is_empty():
        inheritance = _inheritance_with_fallback(
            inheritance,
            concept,
            _read_published_panel(silver_table_uri("medgen_inheritance", lake_uri), panel),
            _last_month_with_inheritance(panel, logical_date, lake_uri),
            logical_date,
        )
    hpo_gene_phenotype = _build_hpo_gene_phenotype(hpo_partition, genes)
    hpo_term = _build_hpo_term(hpo_terms_partition)
    ncbi_gene = _build_ncbi_gene(ncbi_gene_partition)

    variant_rows = variant_rows.with_columns(pl.lit(panel).alias("panel"))
    variant_uri = silver_table_uri("clinvar_variant", lake_uri)
    snapshots = {
        "clinvar_variant_disease": variant_disease,
        "clinvar_variant_gene": variant_gene,
        "ncbi_gene": ncbi_gene,
        "refseq_transcript": refseq_transcript,
        "medgen_concept": concept,
        "medgen_mim": mim,
        "medgen_inheritance": inheritance,
        "hpo_gene_phenotype": hpo_gene_phenotype,
        "hpo_term": hpo_term,
    }
    # Contrôle avant publication (O-E3b-2) : refusé, le Silver garde sa version précédente.
    published = _read_published_panel(variant_uri, panel)
    _check_typed_schema(published)
    errors = find_silver_errors(
        {"clinvar_variant": _project_clinvar_variant(variant_rows, published), **snapshots},
        panel,
    )
    if published is not None:
        current = published.filter(pl.col("is_current"))
        retirement_error = find_retirement_error(
            current.height, _retired_variants(variant_rows, current).height
        )
        if retirement_error:
            errors.append(retirement_error)
    # Journalisé même sous le seuil : rien ne disparaît du Silver sans laisser de trace.
    if not misaligned.is_empty():
        log.warning(
            "clinvar_variant_disease : %d variant(s) sur %d ont des maladies désalignées, "
            "écartées ou sans nom ; ex. %s",
            misaligned.len(), panel_variants.height, misaligned.head(_LOGGED_EXAMPLES).to_list(),
        )
    alignment_error = find_disease_alignment_error(panel_variants.height, misaligned.len())
    if alignment_error:
        errors.append(alignment_error)
    if errors:
        raise SilverQualityError("Silver non publié, rien n'a été écrit : " + "; ".join(errors))

    _write_clinvar_variant(variant_rows, variant_uri, panel, logical_date)
    for table, df in snapshots.items():
        _write_silver_snapshot(
            df.with_columns(pl.lit(panel).alias("panel")), silver_table_uri(table, lake_uri), panel
        )
