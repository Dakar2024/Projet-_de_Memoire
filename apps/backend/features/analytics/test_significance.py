import pytest

from features.analytics.significance import classify_significance

# Every label present in gold/analytique.fact_variant on 2026-12-07, with the expected class.
GOLD_LABELS = {
    "Uncertain significance": "VUS",
    "Likely benign": "LB",
    "Pathogenic": "P",
    "Conflicting classifications of pathogenicity": "conflicting",
    "Benign/Likely benign": "B",
    "Benign": "B",
    "Likely pathogenic": "LP",
    "Pathogenic/Likely pathogenic": "P",
    "-": "other",
    "other": "other",
    "not provided": "other",
    "Pathogenic; other": "P",
    "no classification for the single variant": "other",
    "Uncertain significance; other": "VUS",
    "drug response": "other",
    "Affects": "other",
    "Uncertain significance/VUS-high": "VUS",
    "Conflicting classifications of pathogenicity; risk factor": "conflicting",
    "Pathogenic/Likely pathogenic/Likely pathogenic, low penetrance": "P",
    "Pathogenic/Likely pathogenic/Pathogenic, low penetrance": "P",
    "no classifications from unflagged records": "other",
    "Pathogenic; Affects": "P",
    "Likely pathogenic, low penetrance": "LP",
    "Pathogenic/Likely pathogenic; other": "P",
    "VUS-high": "other",
    "Uncertain significance/VUS-mid": "VUS",
}


@pytest.mark.parametrize(("label", "expected"), GOLD_LABELS.items())
def test_every_gold_label_has_its_class(label: str, expected: str):
    assert classify_significance(label) == expected


def test_case_and_spaces_do_not_matter():
    assert classify_significance("  likely PATHOGENIC ") == "LP"


@pytest.mark.parametrize("label", [None, ""])
def test_a_missing_label_is_other(label: str | None):
    assert classify_significance(label) == "other"
