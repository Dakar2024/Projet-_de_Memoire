"""Passage silver → gold/rag : un document textuel anglais par variant, par gène et par maladie MedGen."""
from __future__ import annotations

import hashlib
import re
from collections import Counter

import polars as pl
from deltalake import DeltaTable

from ingestion.config import PANEL_GENES
from ingestion.storage import layer_uri, storage_options
from transformations.bronze_to_silver import CLINVAR_DATE_FORMAT
from transformations.gold_disease import disease_dimension
from transformations.silver_io import read_silver

# Plafonds de listes : le modèle d'embedding tronque silencieusement au-delà de 512 tokens.
MAX_DISEASES = 5
MAX_PHENOTYPES = 10
# Une fiche maladie porte l'identifiant HP: de chaque phénotype ; 15 garde le texte sous 512 tokens (mesuré le 08/12/2026).
MAX_DISEASE_PHENOTYPES = 15

# Pourcentage représentatif (milieu de plage) des termes de fréquence HPO ; Excluded (0 %) = signe absent.
# Source : Köhler et al., Nucleic Acids Research 47(D1), 2019, D1018 (tableau des fréquences).
HPO_FREQUENCY_PERCENT = {
    "HP:0040280": 100.0,  # Obligate
    "HP:0040281": 89.5,   # Very frequent, 80-99 %
    "HP:0040282": 54.5,   # Frequent, 30-79 %
    "HP:0040283": 17.0,   # Occasional, 5-29 %
    "HP:0040284": 2.5,    # Very rare, 1-4 %
    "HP:0040285": 0.0,    # Excluded
}
_FRACTION = re.compile(r"^(\d+)/(\d+)$")
_PERCENT = re.compile(r"^(\d+(?:\.\d+)?)%$")
# Les termes de mode de transmission (sous-ontologie HP:0000005) ne sont pas des signes cliniques.
_INHERITANCE_TERM = re.compile(r"\binheritance$", re.IGNORECASE)

# Phénotype annoté : (nom HPO, fréquence en %, ou None si HPO ne la donne pas).
Phenotype = tuple[str, float | None]

# Garde chaque document sous les 2 000 caractères du contrôle qualité Gold.
MAX_SUMMARY_CHARS = 800

CLINVAR_VARIATION_URL = "https://www.ncbi.nlm.nih.gov/clinvar/variation/{variation_id}/"
REFSEQ_NUCCORE_URL = "https://www.ncbi.nlm.nih.gov/nuccore/{accession}"


def chunk_id(text: str) -> str:
    """Renvoie le SHA-256 du texte, qui permet au RAG de ne ré-embedder que les documents modifiés."""
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def format_list(values: list[str], cap: int) -> str:
    """Joint jusqu'à `cap` valeurs et indique combien ont été omises."""
    if not values:
        return ""
    kept = "; ".join(values[:cap])
    remainder = len(values) - cap
    return f"{kept}; and {remainder} more" if remainder > 0 else kept


def _blank(value: object) -> bool:
    """Indique une valeur à ne pas rendre : nulle, vide, « - » de ClinVar ou `-1` (pas d'identifiant dbSNP)."""
    return value is None or value == "" or value == "-" or value == -1


def _format_disease(disease: dict) -> str:
    """Rend une maladie avec son OMIM et son mode de transmission."""
    details = []
    if disease.get("omim_id"):
        details.append(f"OMIM {disease['omim_id']}")
    if disease.get("mode_inheritance"):
        details.append(f"inheritance: {disease['mode_inheritance']}")
    name = disease.get("disease_name") or "unnamed condition"
    return f"{name} ({', '.join(details)})" if details else name


def _truncate_summary(summary: str) -> str:
    """Coupe le résumé de façon déterministe sur une frontière de mot (sinon au plafond), suivi de « … »."""
    if len(summary) <= MAX_SUMMARY_CHARS:
        return summary
    cut = summary[:MAX_SUMMARY_CHARS]
    last_space = cut.rfind(" ")
    if last_space != -1:
        cut = cut[:last_space]
    return f"{cut} …"


def _versioned(accession: str, version: int | None) -> str:
    """Écrit une accession RefSeq avec sa version (`NM_007294.4`), ou seule si la version manque."""
    return accession if version is None else f"{accession}.{version}"


def refseq_line(accession: str | None, cited_version: int | None, current_version: int | None) -> str | None:
    """Rend la ligne RefSeq d'une fiche variant, en signalant la version périmée citée par ClinVar."""
    if accession is None:
        return None
    if current_version is None:
        # Transcrit absent du catalogue collecté : on ne cite que ce que dit ClinVar, sans rien affirmer de plus.
        return f"RefSeq transcript: {_versioned(accession, cited_version)} (as cited by ClinVar)."
    if cited_version is None or cited_version == current_version:
        return f"RefSeq transcript: {_versioned(accession, current_version)}."
    return (f"RefSeq transcript: {_versioned(accession, cited_version)} cited by ClinVar; "
            f"current RefSeq version: {_versioned(accession, current_version)}.")


def refseq_url(accession: str | None, cited_version: int | None, current_version: int | None) -> str | None:
    """Renvoie le lien NCBI du transcrit, vers la version courante quand elle est connue."""
    if accession is None:
        return None
    version = current_version if current_version is not None else cited_version
    return REFSEQ_NUCCORE_URL.format(accession=_versioned(accession, version))


def render_variant_document(
    variant: dict,
    diseases: list[dict],
    phenotypes: list[str],
    previous_significance: tuple[str, str] | None,
    refseq_current_version: int | None = None,
) -> str:
    """Rend le texte anglais d'un document variant (fonction pure), en omettant les clauses vides."""
    header = f"Variant {variant['name']}, gene {variant['gene_symbol']}"
    if not _blank(variant.get("cytogenetic")):
        header += f", chromosome {variant['cytogenetic']}"
    header += "."

    id_line = ""
    if not _blank(variant.get("rs_dbsnp")):
        id_line += f"dbSNP rs{variant['rs_dbsnp']}. "
    id_line += f"ClinVar Variation ID {variant['variationid']}. Type: {variant['type']}."

    lines = [header, id_line]
    refseq = refseq_line(variant.get("refseq_accession"), variant.get("refseq_version"), refseq_current_version)
    if refseq is not None:
        lines.append(refseq)
    if not _blank(variant.get("clinicalsignificance")):
        lines.append(f"Clinical significance: {variant['clinicalsignificance']}.")
    if not _blank(variant.get("reviewstatus")):
        lines.append(
            f"Review status: {variant['reviewstatus']} ({variant['numbersubmitters']} submitters)."
        )
    if not _blank(variant.get("lastevaluated")):
        lines.append(f"Last evaluated: {variant['lastevaluated']}.")
    if previous_significance is not None:
        previous, closed_on = previous_significance
        lines.append(f"Classification history: previously {previous} until {closed_on}.")
    if diseases:
        rendered = [_format_disease(disease) for disease in diseases]
        lines.append(f"Associated conditions: {format_list(rendered, MAX_DISEASES)}.")
    if phenotypes:
        lines.append(f"Related phenotypes (HPO): {format_list(phenotypes, MAX_PHENOTYPES)}.")
    return "\n".join(lines)


def render_gene_document(gene: dict, diseases: list[str], phenotypes: list[str]) -> str:
    """Rend le texte anglais d'un document gène (fonction pure)."""
    lines = [
        (f"Gene {gene['gene_symbol']} ({gene.get('description') or gene['gene_symbol']}), "
        f"location {gene.get('maplocation') or 'unknown'}."),
    ]
    if gene.get("summary"):
        lines.append(_truncate_summary(gene["summary"]))
    if diseases:
        lines.append(f"Associated conditions: {format_list(diseases, MAX_DISEASES)}.")
    if phenotypes:
        lines.append(f"Related phenotypes (HPO): {format_list(phenotypes, MAX_PHENOTYPES)}.")
    return "\n".join(lines)


def _by_variant_count(names: set[str], counts: Counter[str]) -> list[str]:
    """Trie par nombre de variants décroissant, puis par nom : ordre stable, donc `chunk_id` stable."""
    return sorted(names, key=lambda name: (-counts[name], name))


def render_disease_document(disease: dict, genes: list[str], phenotypes: list[tuple[str, str]]) -> str:
    """Rend le texte anglais d'une fiche maladie MedGen (fonction pure), sans aucun décompte ni classification de variant."""
    identifiers = [f"MedGen {disease['medgen_cui']}"]
    if disease.get("omim_id"):
        identifiers.append(f"OMIM {disease['omim_id']}")
    if disease.get("orpha_id"):
        identifiers.append(f"Orphanet {disease['orpha_id']}")
    if disease.get("mondo_id"):
        identifiers.append(disease["mondo_id"])
    lines = [f"Condition {disease['disease_name']} ({'; '.join(identifiers)})."]
    if disease.get("modes_inheritance"):
        lines.append(f"Inheritance: {disease['modes_inheritance']}.")
    if disease.get("clinical_summary"):
        lines.append(_truncate_summary(disease["clinical_summary"]))
    if genes:
        lines.append(f"Panel genes with ClinVar variants for this condition: {'; '.join(genes)}.")
    if phenotypes:
        rendered = [f"{name} ({hpo_id})" for hpo_id, name in phenotypes]
        lines.append(f"Related phenotypes (HPO): {format_list(rendered, MAX_DISEASE_PHENOTYPES)}.")
    return "\n".join(lines)


def documents_uri(lake_uri: str | None = None) -> str:
    """Renvoie l'URI de la table `gold/rag/documents`."""
    return f"{layer_uri('gold', lake_uri=lake_uri)}/rag/documents"


def _previous_significance(variants: pl.DataFrame) -> dict[str, tuple[str, str]]:
    """Renvoie, par variant reclassé, la dernière signification différente de l'actuelle et sa date de fin."""
    current = variants.filter(pl.col("is_current")).select(
        "alleleid", pl.col("clinicalsignificance").alias("current_significance")
    )
    # Filtrer avant de prendre la plus récente : une révision de date seule, après une vraie
    # reclassification, ferme une version de même signification qui masquerait l'historique.
    reclassified = (
        variants.filter(pl.col("valid_to").is_not_null())
        .join(current, on="alleleid", how="left")
        .filter(pl.col("clinicalsignificance").ne_missing(pl.col("current_significance")))
    )
    # Ordre stable : un choix instable ferait varier le texte, donc le hash du document.
    latest = (
        reclassified.sort("valid_to", maintain_order=True)
        .group_by("alleleid", maintain_order=True)
        .last()
    )
    return {
        row["alleleid"]: (row["clinicalsignificance"], row["valid_to"])
        for row in latest.iter_rows(named=True)
    }


def hpo_frequency_percent(frequency: str | None) -> float | None:
    """Convertit une fréquence HPO (terme HP:00402xx, « n/m » ou « x% ») en pourcentage ; None si inconnue."""
    if frequency in HPO_FREQUENCY_PERCENT:
        return HPO_FREQUENCY_PERCENT[frequency]
    fraction = _FRACTION.match(frequency or "")
    if fraction and int(fraction.group(2)) > 0:
        return 100 * int(fraction.group(1)) / int(fraction.group(2))
    percent = _PERCENT.match(frequency or "")
    return float(percent.group(1)) if percent else None


def _rank(percent: float | None) -> float:
    """Clé de tri d'une fréquence : inconnue en dernier."""
    return -1.0 if percent is None else percent


def _merge_phenotypes(target: dict[str, Phenotype], source: dict[str, Phenotype]) -> None:
    """Ajoute les phénotypes de `source` à `target`, en gardant pour chacun sa fréquence la plus haute."""
    for hpo_id, (name, percent) in source.items():
        known = target.get(hpo_id)
        if known is None or _rank(percent) > _rank(known[1]):
            target[hpo_id] = (name, percent)


def _by_frequency(phenotypes: dict[str, Phenotype]) -> list[tuple[str, str]]:
    """Renvoie les (identifiant HPO, nom) du plus fréquent au moins fréquent ; à égalité, par identifiant."""
    ranked = sorted(phenotypes.items(), key=lambda item: (-_rank(item[1][1]), item[0]))
    return [(hpo_id, name) for hpo_id, (name, _) in ranked]


def _phenotype_annotations(hpo_gene_phenotype: pl.DataFrame) -> dict[tuple[str, str], dict[str, Phenotype]]:
    """(gène, maladie `OMIM:`/`ORPHA:`) → phénotypes annotés, sans signe exclu ni terme de mode de transmission."""
    mapping: dict[tuple[str, str], dict[str, Phenotype]] = {}
    for row in hpo_gene_phenotype.iter_rows(named=True):
        percent = hpo_frequency_percent(row["frequency"])
        # Fréquence nulle : HPO déclare le signe absent ; le citer comme associé serait faux.
        if percent == 0 or _INHERITANCE_TERM.search(row["hpo_name"]):
            continue
        entries = mapping.setdefault((row["gene_symbol"], row["disease_id"]), {})
        _merge_phenotypes(entries, {row["hpo_id"]: (row["hpo_name"], percent)})
    return mapping


def _hpo_disease_ids(disease: dict) -> list[str]:
    """Identifiants sous lesquels HPO annote la maladie : `OMIM:` et `ORPHA:`, jamais le CUI MedGen."""
    return [f"{prefix}{disease[key]}" for prefix, key in (("OMIM:", "omim_id"), ("ORPHA:", "orpha_id")) if disease[key]]


def build_documents(logical_date: str, panel: str, lake_uri: str | None = None) -> pl.DataFrame:
    """Construit un document par variant courant, plus un par gène du panel."""
    variants = read_silver("clinvar_variant", panel, lake_uri)
    variant_gene = read_silver("clinvar_variant_gene", panel, lake_uri)
    variant_disease = read_silver("clinvar_variant_disease", panel, lake_uri)
    inheritance = read_silver("medgen_inheritance", panel, lake_uri)
    genes_table = read_silver("ncbi_gene", panel, lake_uri)
    gene_phenotype = read_silver("hpo_gene_phenotype", panel, lake_uri)
    refseq = read_silver("refseq_transcript", panel, lake_uri)
    concepts = read_silver("medgen_concept", panel, lake_uri)

    history = _previous_significance(variants)
    # Date réécrite comme ClinVar l'écrit (`Jul 14, 2026`) : le texte, donc le hash, ne change pas avec
    # le typage du Silver. `dt.strftime` de Polars ne dépend pas de la langue du système, à l'inverse de Python.
    current = variants.filter(pl.col("is_current")).with_columns(
        pl.col("lastevaluated").dt.strftime(CLINVAR_DATE_FORMAT)
    )
    gene_of = dict(variant_gene.select("alleleid", "gene_symbol").iter_rows())
    # Tous les modes d'une maladie, triés, comme `dim_disease` : un `dict` des lignes ne gardait
    # que le dernier lu, donc un mode choisi par l'ordre des lignes (défaut D-E3b-4).
    inheritance_of = dict(
        inheritance.group_by("cui")
        .agg(pl.col("mode_inheritance").drop_nulls().unique().sort().str.join("; "))
        .filter(pl.col("mode_inheritance") != "")
        .iter_rows()
    )
    annotations = _phenotype_annotations(gene_phenotype)
    # Une accession peut figurer sous deux gènes du panel : sa version courante est la plus haute.
    current_refseq = dict(refseq.group_by("accession").agg(pl.col("version").max()).iter_rows())

    diseases_of: dict[str, list[dict]] = {}
    # Tri stable : un ordre instable ferait varier le texte, donc le hash du document.
    for row in variant_disease.sort("disease_name", "medgen_cui", maintain_order=True).iter_rows(
        named=True
    ):
        diseases_of.setdefault(row["alleleid"], []).append({
            "disease_name": row["disease_name"],
            "omim_id": row["omim_id"],
            "orpha_id": row["orpha_id"],
            "mode_inheritance": inheritance_of.get(row["medgen_cui"]),
        })

    source_version = logical_date[:7]
    rows = []
    # Comptés sur les variants courants : la fiche gène cite d'abord ce qui est le plus documenté.
    disease_counts: dict[str, Counter[str]] = {}
    phenotype_counts: dict[str, Counter[str]] = {}
    for variant in current.iter_rows(named=True):
        allele = variant["alleleid"]
        gene_symbol = gene_of.get(allele, variant["genesymbol"])
        diseases = diseases_of.get(allele, [])
        annotated: dict[str, Phenotype] = {}
        for disease in diseases:
            for disease_id in _hpo_disease_ids(disease):
                _merge_phenotypes(annotated, annotations.get((gene_symbol, disease_id), {}))
        phenotypes = [name for _, name in _by_frequency(annotated)]
        disease_counts.setdefault(gene_symbol, Counter()).update(
            {disease["disease_name"] for disease in diseases if disease["disease_name"]}
        )
        phenotype_counts.setdefault(gene_symbol, Counter()).update(phenotypes)
        accession, cited_version = variant["refseq_accession"], variant["refseq_version"]
        current_version = current_refseq.get(accession)
        text = render_variant_document(
            {**variant, "gene_symbol": gene_symbol}, diseases, phenotypes, history.get(allele), current_version
        )
        rows.append({
            "doc_id": f"clinvar:{allele}", "chunk_id": chunk_id(text), "doc_type": "variant",
            "text": text, "gene_symbol": gene_symbol,
            "clinical_significance": variant["clinicalsignificance"],
            "review_status": variant["reviewstatus"],
            "rs_dbsnp": variant["rs_dbsnp"], "hgvs_c": variant["hgvs_c"],
            "hgvs_p": variant["hgvs_p"], "clinvar_variation_id": variant["variationid"],
            "clinvar_url": CLINVAR_VARIATION_URL.format(variation_id=variant["variationid"]),
            "refseq_url": refseq_url(accession, cited_version, current_version),
            "source_version": source_version, "collected_at": logical_date, "panel": panel,
        })

    gene_rows = {row["gene_symbol"]: row for row in genes_table.iter_rows(named=True)}
    for gene_symbol in PANEL_GENES[panel]:
        gene = gene_rows.get(gene_symbol, {"gene_symbol": gene_symbol})
        diseases_counted = disease_counts.get(gene_symbol, Counter())
        gene_diseases = _by_variant_count(set(diseases_counted), diseases_counted)
        # Tous les phénotypes HPO du gène, même ceux qu'aucun variant ne porte : ils passent en dernier.
        gene_phenotypes = _by_variant_count(
            {name for (symbol, _), entries in annotations.items() if symbol == gene_symbol
             for name, _ in entries.values()},
            phenotype_counts.get(gene_symbol, Counter()),
        )
        text = render_gene_document({**gene, "gene_symbol": gene_symbol}, gene_diseases, gene_phenotypes)
        rows.append({
            "doc_id": f"gene:{gene_symbol}", "chunk_id": chunk_id(text), "doc_type": "gene",
            "text": text, "gene_symbol": gene_symbol, "clinical_significance": None,
            "review_status": None, "rs_dbsnp": None, "hgvs_c": None, "hgvs_p": None,
            "clinvar_variation_id": None, "clinvar_url": None, "refseq_url": None,
            "source_version": source_version, "collected_at": logical_date, "panel": panel,
        })

    rows += _disease_rows(
        disease_dimension(variant_disease, inheritance, concepts), variant_disease, gene_of, annotations,
        source_version, logical_date, panel,
    )
    return pl.DataFrame(rows, schema=_DOCUMENT_SCHEMA)


def _disease_rows(
    diseases: pl.DataFrame, variant_disease: pl.DataFrame, gene_of: dict[str, str],
    annotations: dict[tuple[str, str], dict[str, Phenotype]], source_version: str, logical_date: str, panel: str,
) -> list[dict]:
    """Une fiche par CUI MedGen du panel : gènes classés par nombre de variants, phénotypes HPO de la maladie."""
    variant_counts: dict[str, Counter[str]] = {}
    for allele, cui in variant_disease.select("alleleid", "medgen_cui").unique().iter_rows():
        if cui is not None and allele in gene_of:
            variant_counts.setdefault(cui, Counter())[gene_of[allele]] += 1
    # Une maladie rassemble les annotations HPO de tous les gènes du panel.
    phenotypes_of: dict[str, dict[str, Phenotype]] = {}
    for (_, disease_id), entries in annotations.items():
        _merge_phenotypes(phenotypes_of.setdefault(disease_id, {}), entries)

    rows = []
    for disease in diseases.iter_rows(named=True):
        counts = variant_counts.get(disease["medgen_cui"], Counter())
        phenotypes: dict[str, Phenotype] = {}
        for disease_id in _hpo_disease_ids(disease):
            _merge_phenotypes(phenotypes, phenotypes_of.get(disease_id, {}))
        text = render_disease_document(disease, _by_variant_count(set(counts), counts), _by_frequency(phenotypes))
        rows.append({
            "doc_id": f"medgen:{disease['medgen_cui']}", "chunk_id": chunk_id(text), "doc_type": "disease",
            "text": text, "gene_symbol": None, "clinical_significance": None,
            "review_status": None, "rs_dbsnp": None, "hgvs_c": None, "hgvs_p": None,
            "clinvar_variation_id": None, "clinvar_url": None, "refseq_url": None,
            "source_version": source_version, "collected_at": logical_date, "panel": panel,
        })
    return rows


# Schéma explicite : une colonne entièrement nulle serait typée `Null` et ferait échouer le MERGE.
_DOCUMENT_SCHEMA = {
    "doc_id": pl.Utf8, "chunk_id": pl.Utf8, "doc_type": pl.Utf8, "text": pl.Utf8,
    "gene_symbol": pl.Utf8, "clinical_significance": pl.Utf8, "review_status": pl.Utf8,
    "rs_dbsnp": pl.Int64, "hgvs_c": pl.Utf8, "hgvs_p": pl.Utf8,
    "clinvar_variation_id": pl.Utf8, "clinvar_url": pl.Utf8, "refseq_url": pl.Utf8, "source_version": pl.Utf8,
    "collected_at": pl.Utf8, "panel": pl.Utf8,
}


def write_documents(documents: pl.DataFrame, panel: str, lake_uri: str | None = None) -> None:
    """Fusionne les documents du panel sur `doc_id` : inchangés non réécrits, disparus supprimés."""
    uri = documents_uri(lake_uri)
    options = storage_options(uri)
    if not DeltaTable.is_deltatable(uri, storage_options=options):
        documents.write_delta(
            uri, mode="overwrite", storage_options=options,
            delta_write_options={"partition_by": ["panel"]},
        )
        return

    merger = documents.write_delta(
        uri, mode="merge", storage_options=options,
        delta_merge_options={
            "predicate": "target.doc_id = source.doc_id AND target.panel = source.panel",
            "source_alias": "source", "target_alias": "target",
            # Ajoute à la table existante les colonnes nouvelles du document (refseq_url, 01/12/2026).
            "merge_schema": True,
        },
    )
    (
        merger.when_matched_update(
            updates={column: f"source.{column}" for column in _DOCUMENT_SCHEMA},
            predicate="target.chunk_id <> source.chunk_id",
        )
        .when_not_matched_insert_all()
        .when_not_matched_by_source_delete(predicate=f"target.panel = '{panel}'")
        .execute()
    )


def silver_to_gold_rag(logical_date: str, panel: str, lake_uri: str | None = None) -> None:
    """Construit `gold/rag/documents` du panel depuis le Silver, sans nettoyage."""
    write_documents(build_documents(logical_date, panel, lake_uri), panel, lake_uri)
