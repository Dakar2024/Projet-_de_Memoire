"""Annotation humaine complémentaire du modèle retenu (E3a) : population, pages, import des fiches, bilan."""

import pytest

from RAG.experiments import evaluation_generation as ev

PROFILE = "groq-gpt-oss-120b"


def _generations():
    def records(statuses):
        return {qid: {"strate": "I", "llm_status": status, "llm_text": "Réponse."} for qid, status in statuses.items()}

    return {
        (PROFILE, 1): {"records": records({"Q1": "answered", "Q2": "partial", "Q3": "answered", "Q4": "not_in_sources",
                                           "Q5": "answered"})},
        (PROFILE, 2): {"records": records({"Q1": "answered"})},
        ("groq-gpt-oss-20b", 1): {"records": records({"Q1": "answered"})},
    }


def _judgements():
    key = ev.judge_key
    return {
        key(PROFILE, 1, "Q1"): {"claims": ["a"]}, key(PROFILE, 1, "Q2"): {"claims": ["a", "b"]},
        key(PROFILE, 1, "Q3"): {"claims": []}, key(PROFILE, 1, "Q5"): {"claims": ["a"]},
        key(PROFILE, 2, "Q1"): {"claims": ["a"]}, key("groq-gpt-oss-20b", 1, "Q1"): {"claims": ["a"]},
    }


def test_population_is_the_judged_first_pass_of_the_profile_minus_the_official_sample():
    official = [ev.judge_key(PROFILE, 1, "Q1"), ev.judge_key("groq-gpt-oss-20b", 1, "Q1")]

    keys = ev.complement_population(_generations(), _judgements(), official, PROFILE)

    # Q1 déjà annotée, Q3 sans affirmation, Q4 abstention, passage 2 et autre modèle exclus.
    assert keys == [ev.judge_key(PROFILE, 1, "Q2"), ev.judge_key(PROFILE, 1, "Q5")]


def test_population_refuses_an_unjudged_answer():
    judgements = _judgements()
    del judgements[ev.judge_key(PROFILE, 1, "Q5")]

    with pytest.raises(SystemExit, match="non jugée"):
        ev.complement_population(_generations(), judgements, [], PROFILE)


def test_draw_order_is_a_reproducible_permutation():
    keys = [f"k{i}" for i in range(20)]

    first = ev.complement_order(keys, seed=20261223)

    assert sorted(first) == sorted(keys)
    assert first == ev.complement_order(list(reversed(keys)), seed=20261223)
    assert first != keys


ITEMS = [
    {"n": 1, "question": "Que sait-on du variant rs334 de HBB ?",
     "context": '<document id="D1" gene="HBB">Variant c.20A&gt;T. dbSNP rs334.</document>',
     "answer": "Le variant est pathogène.", "claims": ["rs334 est pathogène", "rs334 est sur HBB"]},
    {"n": 2, "question": "Quels gènes ?", "context": '<document id="D1">x</document>', "answer": "Aucun.",
     "claims": ["Aucun gène"]},
]


def test_pages_show_the_answer_and_its_claims_without_model_nor_judge():
    page = ev.render_complement_page(ITEMS, total=41)

    assert "## Réponse 1/41" in page and "## Réponse 2/41" in page
    assert "c.20A>T" in page  # documents désechappés pour la lecture
    assert "1. rs334 est pathogène" in page and "2. rs334 est sur HBB" in page
    for hidden in ("gpt-oss", "groq", PROFILE, "faithfulness", "relevance", "soutenue\""):
        assert hidden not in page


def test_sheet_template_lists_each_answer_with_its_claim_count():
    sheet = ev.render_complement_sheet(ITEMS)

    assert "[1] (2 affirmations)" in sheet and "[2] (1 affirmations)" in sheet
    assert sheet.count("affirmations :") == 2


FILLED = """# Fiche
[1] (2 affirmations)
affirmations : s nm
oubliee : o
pertinence : 1

[2] (1 affirmations)
affirmations : N
oubliee : n
pertinence : 2
"""


def test_filled_sheet_is_parsed_with_the_annotation_schema():
    parsed = ev.parse_complement_sheet(FILLED, {1: 2, 2: 1})

    assert parsed == {
        "1": {"verdicts": [True, False], "mal_decoupees": [2], "oubliee": True, "pertinence": 1},
        "2": {"verdicts": [False], "mal_decoupees": [], "oubliee": False, "pertinence": 2},
    }


def test_sheet_with_a_wrong_claim_count_is_refused():
    with pytest.raises(ValueError, match=r"réponse 1 : 2 verdict\(s\) pour 3 affirmation\(s\)"):
        ev.parse_complement_sheet(FILLED, {1: 3, 2: 1})


@pytest.mark.parametrize(("line", "message"), [
    ("affirmations : s x", "verdict"),
    ("oubliee : peut-être", "oubliee"),
    ("pertinence : 3", "pertinence"),
])
def test_sheet_with_an_invalid_value_is_refused(line, message):
    filled = FILLED.replace({"verdict": "affirmations : s nm", "oubliee": "oubliee : o",
                             "pertinence": "pertinence : 1"}[message], line, 1)

    with pytest.raises(ValueError, match=message):
        ev.parse_complement_sheet(filled, {1: 2, 2: 1})


def test_sheet_with_an_unexpected_or_missing_answer_is_refused():
    with pytest.raises(ValueError, match="attendues"):
        ev.parse_complement_sheet(FILLED, {1: 2, 2: 1, 3: 1})


def _annotation(verdicts, relevance=2):
    return {"verdicts": verdicts, "mal_decoupees": [], "oubliee": False, "pertinence": relevance}


def test_report_pools_the_official_and_complementary_annotations_of_the_profile_only():
    official = [ev.judge_key(PROFILE, 1, "Q1"), ev.judge_key("groq-gpt-oss-20b", 1, "Q1")]
    official_annotations = {"1": _annotation([True]), "2": _annotation([False])}
    complement = [ev.judge_key(PROFILE, 1, "Q2"), ev.judge_key(PROFILE, 1, "Q5")]
    complement_annotations = {"1": _annotation([True, False]), "2": _annotation([True])}
    judgements = {key: {"verdicts": [True] * len(_judgements()[key]["claims"]), "relevance": 2}
                  for key in official + complement}

    report = ev.complement_report(official, official_annotations, complement, complement_annotations, judgements,
                                  profile=PROFILE, seed=1)

    human = report["fidelite_humaine"]
    assert list(human) == [PROFILE]
    assert human[PROFILE]["n"] == 3
    assert human[PROFILE]["moyenne"] == pytest.approx((1 + 0.5 + 1) / 3)
    assert report["fidelite"]["affirmations"] == 4
    assert report["reponses"] == {"echantillon_officiel": 1, "complement": 2}
    assert "stabilite_juge" not in report


def test_report_refuses_an_incomplete_annotation():
    complement = [ev.judge_key(PROFILE, 1, "Q2"), ev.judge_key(PROFILE, 1, "Q5")]
    with pytest.raises(SystemExit, match="1/2"):
        ev.complement_report([], {}, complement, {"1": _annotation([True, False])}, {}, profile=PROFILE, seed=1)
