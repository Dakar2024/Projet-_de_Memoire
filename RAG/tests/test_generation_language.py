import glob

import pytest
import yaml

from RAG.src.generation.checks import check_no_history_narration, check_significances, verify_answer
from RAG.src.generation.language import answer_language, detect_language
from RAG.src.retrieval.retriever import RetrievedDocument
from RAG.src.utils.errors import GenerationRejectedError

TEXT = ("Variant NM_007294.4(BRCA1):c.5266dup (p.Gln1756fs), gene BRCA1. dbSNP rs80357906. "
        "ClinVar Variation ID 17677. Clinical significance: Pathogenic.\n"
        "Review status: reviewed by expert panel (12 submitters).\nLast evaluated: May 07, 2026.")
LIKELY_BENIGN = ("Variant NM_000518.5(HBB):c.315+80A>T, gene HBB. dbSNP rs1589892172. "
                 "ClinVar Variation ID 795403. Clinical significance: Likely benign.")


def doc(text=TEXT, sig="Pathogenic", doc_id="clinvar:32716", hgvs_c="c.5266dup"):
    return RetrievedDocument(doc_id=doc_id, doc_type="variant", text=text, gene_symbol="BRCA1",
                             clinical_significance=sig, review_status=None, rs_dbsnp=80357906,
                             hgvs_c=hgvs_c, hgvs_p=None, clinvar_variation_id=None,
                             clinvar_url=None, source_version="2026-11", similarity=0.9, stage="exact")


def _questions(path):
    def walk(node):
        if isinstance(node, dict):
            for key, value in node.items():
                if key == "question" and isinstance(value, str):
                    yield value
                else:
                    yield from walk(value)
        elif isinstance(node, list):
            for value in node:
                yield from walk(value)
    return list(walk(yaml.safe_load(open(path, encoding="utf-8"))))


# --- Détection de la langue -------------------------------------------------------------------

@pytest.mark.parametrize(("question", "expected"), [
    ("Le variant rs80357906 sur BRCA1 est-il pathogène ?", "fr"),
    ("Quelles maladies sont associées à HBB ?", "fr"),
    ("Is the variant rs80357906 in BRCA1 pathogenic?", "en"),
    ("Which diseases are associated with HBB variants?", "en"),
    ("rs80357906 ?", None),
    ("BRCA1 c.5266dup", None),
])
def test_language_is_read_from_function_words(question, expected):
    assert detect_language(question) == expected


def test_an_undecided_question_follows_the_interface_then_french():
    assert answer_language("rs80357906 ?", "en") == "en"
    assert answer_language("rs80357906 ?") == "fr"
    assert answer_language("Is rs80357906 pathogenic?", "fr") == "en"  # la question prime


def test_every_versioned_french_question_is_detected_as_french():
    paths = [p for p in sorted(glob.glob("RAG/experiments/questions_*.yaml"))
             if "embeddings" not in p and not p.endswith("_en.yaml")]
    questions = [q for path in paths for q in _questions(path)]
    assert len(questions) == 179
    assert {detect_language(q) for q in questions} == {"fr"}


@pytest.mark.parametrize("path", ["RAG/experiments/questions_embeddings.yaml",
                                  "RAG/experiments/questions_recherche_en.yaml"])
def test_every_english_question_is_detected_as_english(path):
    assert {detect_language(q) for q in _questions(path)} == {"en"}


def test_the_english_e2a_set_only_changes_the_question_text():
    # La vérité terrain ne dépend que des documents : tout champ autre que `question` reste celui du français.
    def load(path):
        return yaml.safe_load(open(path, encoding="utf-8"))

    french, english = load("RAG/experiments/questions_recherche.yaml"), load("RAG/experiments/questions_recherche_en.yaml")
    assert len(english) == 89
    assert [{**q, "question": None} for q in english] == [{**q, "question": None} for q in french]


# --- Contrôles en anglais ---------------------------------------------------------------------

def _rejected(answer, cited, question=""):
    with pytest.raises(GenerationRejectedError) as info:
        check_significances(answer, cited, question, "en")
    return str(info.value)


@pytest.mark.parametrize("answer", [
    "The variant c.5266dup is classified as Pathogenic.",
    "c.5266dup (rs80357906) is Pathogenic, reviewed by expert panel; last evaluated on May 07, 2026.",
    "c.5266dup is Pathogenic. Review status: criteria provided, multiple submitters, no conflicts.",
    "ClinVar does not document any phenotype for this variant. It is Pathogenic.",
])
def test_english_answers_stating_the_current_significance_pass(answer):
    check_significances(answer, [doc()], "", "en")


@pytest.mark.parametrize("answer", [
    "The variant c.5266dup is not Pathogenic.",
    "c.5266dup isn't Pathogenic.",
    "c.5266dup is possibly Pathogenic.",
    "c.5266dup may be Pathogenic.",
    "c.5266dup was previously classified as Pathogenic.",
    "c.5266dup is unlikely to be Pathogenic.",
    "c.5266dup is Benign.",
])
def test_negated_hedged_past_or_wrong_english_significances_are_rejected(answer):
    assert _rejected(answer, [doc()]) == "significance_not_in_sources"


@pytest.mark.parametrize("answer", ["c.5266dup is a VUS.", "c.5266dup is deleterious.", "c.5266dup is LP.",
                                    "c.5266dup is probably harmful."])
def test_off_table_english_qualifiers_are_rejected(answer):
    assert _rejected(answer, [doc()]) == "significance_not_in_sources"


def test_a_refutation_after_an_english_significance_is_rejected():
    assert _rejected("Is c.5266dup Pathogenic? No.", [doc()]) == "significance_not_in_sources"


def test_an_english_significance_is_paired_with_its_own_variant():
    benign = doc(LIKELY_BENIGN, "Likely benign", "clinvar:795403", "c.315+80A>T")
    check_significances("c.5266dup is Pathogenic and c.315+80A>T is Likely benign.", [doc(), benign], "", "en")
    assert _rejected("c.5266dup is Likely benign and c.315+80A>T is Pathogenic.",
                     [doc(), benign]) == "significance_not_in_sources"


def test_english_history_narration_is_rejected():
    with pytest.raises(GenerationRejectedError, match="history_narrated"):
        check_no_history_narration("It was reclassified in 2019.", "en")
    check_no_history_narration("It is Pathogenic.", "en")


def test_french_rules_stay_the_default_and_ignore_english_hedges():
    # « may » n'est pas une atténuation française : la règle française reste celle d'avant.
    check_significances("Le variant c.5266dup est pathogène (évalué en may 2026).", [doc()])
    with pytest.raises(GenerationRejectedError):
        check_significances("c.5266dup may be Pathogenic.", [doc()], "", "en")


def test_verify_answer_applies_the_english_rules_end_to_end():
    with pytest.raises(GenerationRejectedError):
        verify_answer("c.5266dup is not Pathogenic.", [doc()], ["clinvar:32716"], "answered", "", "en")
    verify_answer("c.5266dup is Pathogenic.", [doc()], ["clinvar:32716"], "answered", "", "en")


@pytest.mark.parametrize("question", [
    "s BRCA2 c.5946del pathogenic?",
    "BRCA2 c.5946del benign?",
    "review status BRCA1 c.5266dup",
    "submitters for PALB2 c.1592del",
])
def test_a_short_english_question_is_recognised_by_its_domain_words(question):
    """Faute de frappe du 12/12 : « s BRCA2 c.5946del pathogenic? » sans « Is » partait en français."""
    assert detect_language(question) == "en"


@pytest.mark.parametrize("question", [
    "BRCA2 c.5946del pathogene",
    "statut de revue BRCA1 c.5266dup",
    "laboratoires PALB2 c.1592del",
])
def test_a_short_french_question_without_accents_is_recognised(question):
    assert detect_language(question) == "fr"


def test_an_undecided_question_takes_the_language_of_the_previous_one():
    assert answer_language("BRCA2 c.5946del ?", "fr", previous="Is BRCA1 c.5266dup pathogenic?") == "en"


def test_the_question_language_wins_over_the_previous_one():
    assert answer_language("BRCA2 c.5946del est-il pathogène ?", "en", previous="Is it pathogenic?") == "fr"
