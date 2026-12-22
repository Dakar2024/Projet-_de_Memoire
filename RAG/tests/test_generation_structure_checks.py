"""Garde-fous de la réponse structurée (generation-v8) : transmission prêtée à tort, case de gabarit non remplie."""
import pytest

from RAG.src.generation.checks import (
    check_inheritance,
    check_no_unfilled_slot,
    fill_unknown_counts,
    verify_answer,
)
from RAG.src.retrieval.retriever import RetrievedDocument
from RAG.src.utils.errors import GenerationRejectedError

# Extraits réels des documents Gold du 21/12/2026 : BRCA2 sans transmission, HBB avec.
BRCA2 = ("Variant NM_000059.4(BRCA2):c.5946del (p.Ser1982fs), gene BRCA2, chromosome 13q13.1.\n"
         "dbSNP rs80359550. ClinVar Variation ID 9325. Type: Deletion.\nClinical significance: Pathogenic.\n"
         "Associated conditions: BRCA2-related cancer predisposition; Breast-ovarian cancer, familial, "
         "susceptibility to, 2 (OMIM 612555); and 9 more.")
HBB = ("Variant NM_000518.5(HBB):c.20A>T (p.Glu7Val), gene HBB, chromosome 11p15.4.\n"
       "dbSNP rs334. ClinVar Variation ID 15333. Clinical significance: Pathogenic.\n"
       "Associated conditions: Dominant beta-thalassemia (OMIM 603902, inheritance: Autosomal dominant inheritance).")


def doc(text, doc_id="clinvar:24364"):
    return RetrievedDocument(doc_id=doc_id, doc_type="variant", text=text, gene_symbol="BRCA2",
                             clinical_significance="Pathogenic", review_status="reviewed by expert panel",
                             rs_dbsnp=None, hgvs_c="c.5946del", hgvs_p="p.Ser1982fs", clinvar_variation_id="9325",
                             clinvar_url=None, source_version="2026-12", similarity=0.9, stage="exact")


def _code(fn, *args):
    with pytest.raises(GenerationRejectedError) as excinfo:
        fn(*args)
    return str(excinfo.value)


# Cas observé à l'essai réel : « autosomique dominante » prêté à chaque maladie d'une fiche qui n'en dit rien.
@pytest.mark.parametrize("answer", [
    "**Maladies associées** : BRCA2-related cancer predisposition (autosomique dominante).",
    "**Associated diseases**: BRCA2-related cancer predisposition (autosomal dominant).",
    "Transmission récessive liée à l'X.",
])
def test_an_inheritance_absent_from_the_cited_documents_is_rejected(answer):
    assert _code(check_inheritance, answer, [doc(BRCA2)]) == "inheritance_not_in_sources"


def test_an_inheritance_given_by_the_document_is_accepted():
    check_inheritance("**Maladies associées** : Dominant beta-thalassemia (OMIM 603902, autosomique dominante).",
                      [doc(HBB, "clinvar:30372")])


@pytest.mark.parametrize("answer", ["BRCA2-related cancer predisposition (OMIM ?).", "dernière évaluation le <date>."])
def test_an_unfilled_slot_is_rejected(answer):
    assert _code(check_no_unfilled_slot, answer) == "unfilled_slot"


def test_hgvs_arrows_are_not_taken_for_slots():
    check_no_unfilled_slot("Le variant HBB c.20A>T est classé pathogène dans ClinVar.")


@pytest.mark.parametrize("raw,expected", [
    ("Splenomegaly ; et N autres (voir la fiche ClinVar).", "Splenomegaly ; et d'autres (voir la fiche ClinVar)."),
    ("Anemia; and N others (see the ClinVar record).", "Anemia; and others (see the ClinVar record)."),
    ("Anemia; and N more.", "Anemia; and more."),
    ("Splenomegaly ; et 32 autres (voir la fiche ClinVar).", "Splenomegaly ; et 32 autres (voir la fiche ClinVar)."),
])
def test_an_unknown_count_is_written_without_a_number(raw, expected):
    assert fill_unknown_counts(raw) == expected


def test_the_full_chain_rejects_an_invented_inheritance():
    answer = ("Le variant BRCA2 c.5946del (p.Ser1982fs) est classé pathogène dans ClinVar.\n"
              "**Maladies associées** : BRCA2-related cancer predisposition (autosomique dominante).")
    d = doc(BRCA2)
    assert _code(verify_answer, answer, [d], [d.doc_id], "answered") == "inheritance_not_in_sources"


def test_an_inheritance_named_by_the_question_may_be_echoed():
    question = "Variants pathogènes responsables d'une maladie récessive de la réparation de l'ADN"
    check_inheritance("Ces variants sont associés à un syndrome récessif.", [doc(BRCA2)], question)
