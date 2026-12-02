import pytest

from RAG.experiments.mesure_bilingue import (
    F1_REFERENCE_SHA,
    _load,
    answer_in_language,
    check_same_ground,
    decide,
    f1_fingerprint,
    versioned_questions,
)

GOOD = {"f1_sha": F1_REFERENCE_SHA, "french_mean": 0.815, "english_mean": 0.78, "english_part2": [1.0] * 20,
        "wrong_language": {"fr": [], "en": []}}


def test_the_versioned_questions_keep_the_fingerprint_fixed_before_the_bilingual_change():
    questions = versioned_questions()
    assert len(questions) == 238
    assert f1_fingerprint(questions) == F1_REFERENCE_SHA


def test_the_english_set_shares_the_french_ground_truth():
    check_same_ground(_load("fr"), _load("en"))


def test_a_changed_ground_truth_is_refused():
    english = _load("en")
    english[0] = {**english[0], "relevant": {"doc_id": "gene:BRCA2"}}
    with pytest.raises(SystemExit, match="autre chose que le texte"):
        check_same_ground(_load("fr"), english)


def test_every_condition_passes_on_a_good_measure():
    assert all(c["ok"] for c in decide(**GOOD).values())


@pytest.mark.parametrize(("change", "failed"), [
    ({"f1_sha": "0" * 64}, "F1"),
    ({"french_mean": 0.804}, "F2"),
    ({"english_part2": [1.0] * 19 + [0.0]}, "E1"),
    ({"english_part2": []}, "E1"),
    ({"english_mean": 0.764}, "E2"),
    ({"wrong_language": {"fr": [], "en": ["P2-01"]}}, "E3"),
])
def test_each_condition_fails_on_its_own(change, failed):
    verdict = decide(**{**GOOD, **change})
    assert [name for name, c in verdict.items() if not c["ok"]] == [failed]


def test_the_thresholds_are_inclusive():
    verdict = decide(**{**GOOD, "french_mean": 0.805, "english_mean": 0.755})
    assert verdict["F2"]["ok"] and verdict["E2"]["ok"]


def test_answers_in_the_wrong_language_are_listed():
    answers = {"P2-01": {"answer": "The variant rs80357906 is classified as Pathogenic."},
               "P2-02": {"answer": "Le variant rs555607708 est classé pathogène."},
               "P2-03": {"answer": "rs1050828"}}
    assert answer_in_language(answers, "en") == ["P2-02", "P2-03"]
