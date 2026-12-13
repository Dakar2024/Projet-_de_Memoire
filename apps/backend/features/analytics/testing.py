"""Miniature gold/analytique with the real schema, written as local Delta tables for the tests."""

from pathlib import Path

import polars as pl

ARCHIVE = "2026-11"

# A miniature Gold with the real schema: 2 genes per panel, labels that exercise the classes.
_GOLD: dict[str, dict[str, list]] = {
    "fact_variant": {
        "alleleid": ["1", "2", "3", "4", "5", "6", "7"],
        "gene_symbol": ["BRCA1", "BRCA1", "BRCA1", "BRCA2", "HBB", "HBB", "G6PD"],
        "clinical_significance": [
            "Pathogenic", "Pathogenic/Likely pathogenic", "Uncertain significance",
            "Conflicting classifications of pathogenicity", "Likely benign", "-", "Benign",
        ],
        "clinsig_simple": [1, 1, 0, 0, 0, -1, 0],
        "review_status": [
            "reviewed by expert panel", "criteria provided, single submitter", "-",
            "criteria provided, conflicting classifications", "no assertion criteria provided",
            "criteria provided, single submitter", "practice guideline",
        ],
        "chromosome": ["17", "17", "17", "13", "11", "11", "X"],
        "variant_type": [
            "single nucleotide variant", "Deletion", "single nucleotide variant", "Deletion",
            "single nucleotide variant", "Duplication", "single nucleotide variant",
        ],
        "panel": ["brca", "brca", "brca", "brca", "sickle", "sickle", "sickle"],
        "month": [ARCHIVE] * 7,
    },
    "fact_variant_disease": {
        "alleleid": ["1", "2", "3", "4", "5", "1"],
        "medgen_cui": ["C0677776", "C0677776", "C0346153", "C0677776", "C0002895", None],
        "disease_name": [
            "Hereditary breast ovarian cancer syndrome", "Hereditary breast ovarian cancer syndrome",
            "Familial cancer of breast", "Hereditary breast ovarian cancer syndrome", "Sickle cell anemia", "x",
        ],
        "gene_symbol": ["BRCA1", "BRCA1", "BRCA1", "BRCA2", "HBB", "BRCA1"],
        "panel": ["brca", "brca", "brca", "brca", "sickle", "brca"],
        "month": [ARCHIVE] * 6,
    },
    "fact_reclassification": {
        "alleleid": ["2", "6"],
        "gene_symbol": ["BRCA1", "HBB"],
        "significance_from": ["Uncertain significance", "Benign"],
        "significance_to": ["Pathogenic/Likely pathogenic", "Likely benign"],
        "review_status_to": ["criteria provided, single submitter"] * 2,
        "changed_on": ["2026-11-01", "2026-11-02"],
        "panel": ["brca", "sickle"],
    },
    "dim_gene": {
        "gene_symbol": ["BRCA1", "BRCA2", "HBB", "G6PD"],
        "name": ["BRCA1", "BRCA2", "HBB", "G6PD"],
        "description": ["BRCA1 DNA repair associated", "BRCA2 DNA repair associated", "hemoglobin subunit beta",
                        "glucose-6-phosphate dehydrogenase"],
        "maplocation": ["17q21.31", "13q13.1", "11p15.4", "Xq28"],
        "summary": ["Nuclear phosphoprotein.", "Tumor suppressor.", "Beta globin.", "Pentose phosphate pathway."],
        "panel": ["brca", "brca", "sickle", "sickle"],
    },
    "dim_disease": {
        "medgen_cui": ["C0677776", "C0346153", "C0002895", "C0002895"],
        "disease_name": ["Hereditary breast ovarian cancer syndrome", "Familial cancer of breast",
                         "Sickle cell anemia", "Sickle cell anemia"],
        "omim_id": ["604370", None, "603903", "603903"],
        "orpha_id": ["145", None, "232", "232"],
        "mondo_id": ["MONDO:0003582", None, "MONDO:0011382", "MONDO:0011382"],
        "panel": ["brca", "brca", "sickle", "brca"],
        "modes_inheritance": ["Autosomal dominant inheritance", None, "Autosomal recessive inheritance",
                              "Autosomal recessive inheritance"],
        "clinical_summary": ["Summary."] * 4,
    },
    "dim_review_status": {
        "review_status": [
            "practice guideline", "reviewed by expert panel", "criteria provided, single submitter",
            "criteria provided, conflicting classifications", "no assertion criteria provided", "-",
        ],
        "panel": ["brca"] * 6,
        "stars": [4, 3, 1, 1, 0, None],
    },
    "bridge_gene_phenotype": {
        "gene_symbol": ["BRCA1", "BRCA1", "BRCA1", "HBB"],
        "hpo_id": ["HP:0003002", "HP:0100615", "HP:0003002", "HP:0001903"],
        "frequency": ["12/12", None, "3/10", None],
        "disease_id": ["OMIM:604370"] * 4,
        "panel": ["brca", "brca", "brca", "sickle"],
    },
    "dim_phenotype": {
        "hpo_id": ["HP:0003002", "HP:0100615", "HP:0001903", "HP:0003002"],
        "hpo_name": ["Breast carcinoma", "Ovarian neoplasm", "Anemia", "Breast carcinoma"],
        "panel": ["brca", "brca", "sickle", "sickle"],
    },
}


def write_gold(root: Path) -> str:
    """Writes the miniature Gold as local Delta tables, like the pipeline does on MinIO."""
    for table, columns in _GOLD.items():
        pl.DataFrame(columns, strict=False).write_delta(str(root / table))
    return str(root)
