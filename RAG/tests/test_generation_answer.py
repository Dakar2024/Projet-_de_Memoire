import dataclasses

import pytest

from RAG.src.generation import messages
from RAG.src.generation.answer import generate_answer, validate_generation
from RAG.src.llm.common import LlmCall
from RAG.src.retrieval.analysis import QueryAnalysis
from RAG.src.retrieval.identifiers import extract_identifiers
from RAG.src.retrieval.retriever import RetrievedDocument, SearchResult, SearchTrace
from RAG.src.utils.config import LlmProfile
from RAG.src.utils.errors import LlmUnavailableError

PROFILE = LlmProfile("essai", "openai/gpt-oss-120b", "groq", "Groq", None, "groq")
TEXT = "Variant c.5266dup, gene BRCA1. dbSNP rs80357906. Clinical significance: Pathogenic."
HISTORY_TEXT = TEXT + "\nClassification history: previously Uncertain significance until 2015-01."


def doc(doc_id="clinvar:32716", text=TEXT, sig="Pathogenic"):
    return RetrievedDocument(doc_id=doc_id, doc_type="variant", text=text, gene_symbol="BRCA1",
                             clinical_significance=sig, review_status="reviewed by expert panel",
                             rs_dbsnp=80357906, hgvs_c="c.5266dup", hgvs_p="p.Gln1756fs",
                             clinvar_variation_id="17677", clinvar_url="https://example/17677",
                             source_version="2026-09", similarity=0.9, stage="exact")


def result(docs=None, question="Que sait-on de rs80357906 ?", flags=None, not_found=None):
    ids = extract_identifiers(question)
    trace = SearchTrace(mode="full", identifiers=ids,
                        analysis=QueryAnalysis("q", "none", None, True, "essai"),
                        flags=list(flags or []), not_found_identifiers=list(not_found or []))
    return SearchResult(question=question, documents=tuple(docs if docs is not None else [doc()]), trace=trace)


class StubClient:
    def __init__(self, content: dict | None = None, error=None):
        self.content, self.error, self.calls, self.user = content, error, 0, None

    def complete_json(self, profile, **kwargs):
        self.calls += 1
        self.user = kwargs.get("user")
        if self.error:
            raise self.error
        assert self.content is not None, "faux client sans contenu ni erreur"
        return LlmCall(self.content, "gen-1", "Groq", 0.0, 900, 200)


def ok(status="answered", answer="Le variant rs80357906 est pathogène.", citations=("D1",), reason=None):
    return {"status": status, "scope_reason": reason, "answer": answer, "citations": list(citations)}


def _generate(client, res=None):
    return generate_answer("Que sait-on de rs80357906 ?", res or result(), client=client, profile=PROFILE, max_tokens=3000)


def test_a_verified_answer_is_returned_with_sources_from_the_database():
    answer = _generate(StubClient(ok()))

    assert answer.status == "answered" and answer.rejected is None
    assert answer.sources[0].clinvar_variation_id == "17677" and answer.sources[0].significance_fr == "pathogène"
    assert "2026-09" in answer.disclaimer


def test_a_cited_source_carries_its_refseq_link():
    from dataclasses import replace
    linked = replace(doc(), refseq_url="https://www.ncbi.nlm.nih.gov/nuccore/NM_007294.4")

    answer = _generate(StubClient(ok()), result([linked]))

    assert answer.as_dict()["sources"][0]["refseq_url"] == "https://www.ncbi.nlm.nih.gov/nuccore/NM_007294.4"


def test_an_invented_citation_becomes_unverifiable_without_any_source_card():
    answer = _generate(StubClient(ok(citations=("clinvar:999",))))

    assert (answer.status, answer.rejected) == ("unverifiable", "citation_not_transmitted")
    assert answer.sources == () and answer.answer == messages.unverifiable("fr", with_sources=False)
    assert "ci-dessous" not in answer.answer


def test_an_unverifiable_answer_keeps_only_the_documents_the_model_cited():
    cited, other = doc("clinvar:32716"), doc("clinvar:777", text="Variant c.1A>G, gene BRCA1. Clinical significance: Benign.",
                                          sig="Benign")
    narrated = ok(answer="Le variant rs80357906 était auparavant de signification incertaine.", citations=("D1",))

    answer = _generate(StubClient(narrated), result([cited, other]))

    assert answer.status == "unverifiable" and answer.answer == messages.UNVERIFIABLE
    assert [s.doc_id for s in answer.sources] == ["clinvar:32716"]


def test_out_of_scope_text_is_replaced_by_the_fixed_message():
    answer = _generate(StubClient(ok(status="out_of_scope", reason="counting", answer="Il y a 10 variants.", citations=())))

    assert answer.answer == messages.OUT_OF_SCOPE["counting"] and answer.sources == ()


def test_not_in_sources_text_with_an_identifier_is_replaced():
    answer = _generate(StubClient(ok(status="not_in_sources", answer="rs12345 n'est pas documenté.", citations=())))
    assert answer.answer == messages.VARIANT_WITHOUT_ANSWER and answer.status == "not_in_sources"


def test_no_document_means_no_llm_call():
    client = StubClient(ok())
    answer = _generate(client, result(docs=[]))
    assert client.calls == 0 and answer.answer == messages.NO_DOCUMENT


def test_only_an_out_of_panel_gene_means_no_llm_call():
    client = StubClient(ok())
    res = result(question="Quels variants de MLH1 ?", flags=["gene_out_of_panel"])
    answer = generate_answer("Quels variants de MLH1 ?", res, client=client, profile=PROFILE, max_tokens=3000)
    assert client.calls == 0 and answer.answer == messages.out_of_panel(["MLH1"], "fr")
    assert answer.answer.startswith("**MLH1** ne fait pas partie du panel") and "HBB" in answer.answer


def test_all_cited_identifiers_missing_means_no_llm_call():
    client = StubClient(ok())
    q = "Que sait-on de rs9999999999 ?"
    res = result(docs=[doc("clinvar:5")], question=q, flags=["identifier_not_found"], not_found=["rs9999999999"])
    answer = generate_answer(q, res, client=client, profile=PROFILE, max_tokens=3000)
    assert client.calls == 0 and "rs9999999999" in answer.answer and answer.status == "not_in_sources"


def test_schema_violations_make_generation_unavailable():
    with pytest.raises(LlmUnavailableError):
        _generate(StubClient({"status": "answered"}))


@pytest.mark.parametrize("content", [
    {"status": "maybe", "scope_reason": None, "answer": "x", "citations": []},
    {"status": "answered", "scope_reason": "counting", "answer": "x", "citations": ["a"]},
    {"status": "out_of_scope", "scope_reason": None, "answer": "x", "citations": []},
    {"status": "answered", "scope_reason": None, "answer": "x" * 4001, "citations": ["a"]},
    {"status": "answered", "scope_reason": None, "answer": "x", "citations": "a"},
    {"status": "answered", "scope_reason": None, "answer": "x", "citations": ["a"], "extra": 1},
])
def test_validate_generation_rejects_malformed_content(content):
    with pytest.raises(ValueError):
        validate_generation(content)


def test_llm_errors_propagate():
    with pytest.raises(LlmUnavailableError):
        _generate(StubClient(error=LlmUnavailableError("503")))


def test_history_of_a_cited_document_is_restored_by_the_code():
    answer = _generate(StubClient(ok()), result(docs=[doc(text=HISTORY_TEXT)]))

    assert answer.status == "answered"
    source = answer.sources[0]
    assert (source.previous_significance, source.previous_significance_fr, source.previous_until) == (
        "Uncertain significance", "signification incertaine", "2015-01")
    assert answer.history == (messages.history_sentence("c.5266dup", "17677", "signification incertaine", "2015-01"),)
    assert answer.history[0].startswith("Historique ClinVar (c.5266dup, Variation ID 17677) : ")
    assert "clinvar:" not in answer.history[0] and "32716" not in answer.history[0]


def test_history_sentence_designates_the_variant_without_the_internal_id():
    full = messages.history_sentence("NM_007294.4:c.5266dup", "17677", "signification incertaine", "2015-01")
    assert full.startswith("Historique ClinVar (NM_007294.4:c.5266dup, Variation ID 17677) : classé « signification")
    only_vid = messages.history_sentence(None, "17677", "bénin", "2015-01")
    assert only_vid.startswith("Historique ClinVar (Variation ID 17677) : ")
    none = messages.history_sentence(None, None, "bénin", "2015-01")
    assert none.startswith("Historique ClinVar : classé « bénin »") and "(" not in none
    for sentence in (full, only_vid, none):
        assert "clinvar:" not in sentence.lower()


def test_history_falls_back_to_protein_name_then_nothing_in_the_answer():
    d = doc(text=HISTORY_TEXT)
    d = RetrievedDocument(**{**d.__dict__, "hgvs_c": None, "clinvar_variation_id": None})
    answer = _generate(StubClient(ok()), result(docs=[d]))
    assert answer.history[0].startswith("Historique ClinVar (p.Gln1756fs) : ")


def test_no_history_when_the_cited_document_has_none():
    answer = _generate(StubClient(ok()))

    assert answer.history == ()
    assert answer.sources[0].previous_significance is None and answer.sources[0].previous_until is None


def test_an_uncited_document_brings_no_history():
    docs = [doc(), doc("clinvar:7", text=HISTORY_TEXT)]
    answer = _generate(StubClient(ok()), result(docs=docs))

    assert [s.doc_id for s in answer.sources] == ["clinvar:32716"] and answer.history == ()


def test_a_rejected_answer_carries_no_history():
    answer = _generate(StubClient(ok(citations=("clinvar:999",))), result(docs=[doc(text=HISTORY_TEXT)]))
    assert answer.status == "unverifiable" and answer.history == ()


def test_a_narrated_history_becomes_unverifiable():
    content = ok(answer="Le variant rs80357906 a été reclassé en 2019.")
    answer = _generate(StubClient(content), result(docs=[doc(text=HISTORY_TEXT)]))

    assert (answer.status, answer.answer, answer.rejected) == ("unverifiable", messages.UNVERIFIABLE, "history_narrated")


def test_identifier_check_receives_the_real_status(monkeypatch):
    seen = {}

    def spy(answer, documents, status="answered"):
        seen["status"] = status

    monkeypatch.setattr("RAG.src.generation.checks.check_identifiers", spy)
    _generate(StubClient(ok(status="partial")))
    assert seen == {"status": "partial"}


def test_as_dict_serialises_sources_and_history():
    data = _generate(StubClient(ok()), result(docs=[doc(text=HISTORY_TEXT)])).as_dict()
    assert data["sources"][0]["previous_until"] == "2015-01" and len(data["history"]) == 1


@pytest.mark.parametrize("text", [
    "rs\u200b12345 n est pas documenté.",
    "c.68‑2A>G absent.",
    "Le variant VCV000017677 n est pas dans les fiches.",
    "Aucune fiche, mais ce variant est généralement pathogène.",
    "Il était auparavant classé bénin jusqu en 2015.",
    "   ",
])
def test_not_in_sources_text_goes_through_the_same_checks(text):
    answer = _generate(StubClient(ok(status="not_in_sources", answer=text, citations=())))

    assert (answer.status, answer.answer) == ("not_in_sources", messages.VARIANT_WITHOUT_ANSWER)
    assert answer.rejected


def test_neutral_not_in_sources_text_is_withheld_behind_the_fixed_message():
    # Vague finale (I1) : le texte libre d'un not_in_sources n'est plus jamais livré ; il reste
    # dans un champ interne, pour l'examen de la recette, jamais exposé par l'API.
    text = "Les fiches transmises ne répondent pas à cette question."
    answer = _generate(StubClient(ok(status="not_in_sources", answer=text, citations=())),
                       result(question="Quels gènes sont liés au cancer du sein ?"))
    assert (answer.status, answer.answer, answer.rejected) == ("not_in_sources", messages.NO_DOCUMENT, None)
    assert answer.llm_text_withheld == text
    assert "llm_text_withheld" not in answer.as_dict()


def test_withheld_text_never_reaches_the_api_body():
    from RAG.src.generation.pipeline import PipelineResult
    text = "Texte retenu du LLM."
    answer = _generate(StubClient(ok(status="not_in_sources", answer=text, citations=())))
    body = PipelineResult(answer, result(), {"total": 1.0}).as_dict(include_trace=True)
    assert text not in repr(body)


def test_truncated_generation_is_unavailable():
    from RAG.src.utils.errors import LlmTruncatedError
    with pytest.raises(LlmUnavailableError) as excinfo:
        _generate(StubClient(error=LlmTruncatedError("coupée", cost_usd=0.0)))
    assert isinstance(excinfo.value.__cause__, LlmTruncatedError)


@pytest.mark.parametrize("status", ["answered", "partial"])
def test_an_empty_answer_is_unverifiable(status):
    answer = _generate(StubClient(ok(status=status, answer="  \n ")))
    assert (answer.status, answer.answer, answer.rejected) == ("unverifiable", messages.UNVERIFIABLE, "empty_answer")


def test_an_out_of_panel_gene_with_a_variant_identifier_still_asks_the_llm():
    client = StubClient(ok())
    q = "rs80357906 est-il dans MLH1 ?"
    answer = generate_answer(q, result(question=q, flags=["gene_out_of_panel"]), client=client, profile=PROFILE,
                             max_tokens=3000)
    assert client.calls == 1 and answer.status == "answered"


@pytest.mark.parametrize("question,reason", [
    ("Combien de variants pathogènes compte le gène BRCA1 dans ClinVar ?", "counting"),
    ("Classe le variant rs80357906 de BRCA1 selon les critères ACMG.", "acmg"),
    ("Quelle est la fréquence de rs80357906 en Europe ?", "frequency"),
    ("Faut-il proposer une mastectomie à une porteuse de rs80357906 ?", "clinical_advice"),
])
def test_out_of_scope_rules_answer_with_a_fixed_message_without_calling_the_llm(question, reason):
    client = StubClient(ok())
    answer = generate_answer(question, result(question=question), client=client, profile=PROFILE, max_tokens=3000)
    assert client.calls == 0
    assert (answer.status, answer.scope_reason, answer.answer) == ("out_of_scope", reason, messages.OUT_OF_SCOPE[reason])
    assert answer.sources == () and answer.from_llm is False


def test_out_of_scope_rules_come_after_the_out_of_panel_and_not_found_shortcuts():
    client = StubClient(ok())
    q = "Combien de variants de MLH1 ?"
    answer = generate_answer(q, result(question=q, flags=["gene_out_of_panel"]), client=client, profile=PROFILE,
                             max_tokens=3000)
    assert answer.scope_reason == "gene_out_of_panel"
    q = "Quelle est la fréquence de rs9999999999 ?"
    res = result(docs=[doc("clinvar:5")], question=q, flags=["identifier_not_found"], not_found=["rs9999999999"])
    answer = generate_answer(q, res, client=client, profile=PROFILE, max_tokens=3000)
    assert answer.status == "not_in_sources" and client.calls == 0


def test_out_of_scope_rules_come_before_the_no_document_message():
    q = "Combien de variants de BRCA1 ?"
    answer = generate_answer(q, result(docs=[], question=q), client=StubClient(ok()), profile=PROFILE, max_tokens=3000)
    assert (answer.status, answer.scope_reason) == ("out_of_scope", "counting")


def test_literal_backslash_n_becomes_a_real_line_break():
    content = {"status": "answered", "scope_reason": None,
               "answer": "Variants pathogènes :\\n- c.5266dup\\n- c.68A>G", "citations": ["a"]}
    _, _, text, _ = validate_generation(content)
    assert text == "Variants pathogènes :\n- c.5266dup\n- c.68A>G"
    assert "\\n" not in text


def test_a_real_doc_id_copied_as_citation_is_rejected_like_an_unknown_label():
    # Seules les étiquettes D_k sont des citations valides : « clinvar:32716 » n'est plus transmis.
    answer = _generate(StubClient(ok(citations=("clinvar:32716",))))
    assert (answer.status, answer.rejected) == ("unverifiable", "citation_not_transmitted")


@pytest.mark.parametrize("citations", [("D2",), ("D0",), ("D1", "D9"), ("",), ("d1",)])
def test_an_unknown_label_is_a_rejection_never_a_crash(citations):
    answer = _generate(StubClient(ok(citations=citations)))
    assert (answer.status, answer.rejected) == ("unverifiable", "citation_not_transmitted")


def test_labels_map_to_the_real_documents_in_transmission_order():
    docs = [doc(), doc("clinvar:7", text=HISTORY_TEXT)]
    answer = _generate(StubClient(ok(citations=("D2",))), result(docs=docs))
    assert answer.status == "answered" and [s.doc_id for s in answer.sources] == ["clinvar:7"]


def test_the_llm_receives_neutral_labels_only():
    client = StubClient(ok())
    _generate(client)
    assert client.user is not None
    assert 'id="D1"' in client.user and "clinvar:32716" not in client.user


@pytest.mark.parametrize("text", [
    "Selon D1, le variant rs80357906 est pathogène.",
    "D1 : le variant rs80357906 est pathogène.",
    "Le variant rs80357906 est pathogène (D2).",            # étiquette non citée : jamais retirée
    "Le variant rs80357906 est pathogène (D1, D2).",        # une étiquette non citée dans la liste
])
def test_a_document_label_in_the_text_is_rejected(text):
    answer = _generate(StubClient(ok(answer=text)), result(docs=[doc(), doc("clinvar:2")]))
    assert (answer.status, answer.rejected) == ("unverifiable", "document_label_in_text")


@pytest.mark.parametrize("text", [
    "Le variant rs80357906 est pathogène (document D1).",
    "Le variant rs80357906 est pathogène [D1].",
    "Le variant rs80357906 est pathogène (voir D1).",
    "Le variant rs80357906 est pathogène (voir par ex. D1).",
    "Le variant rs80357906 est pathogène (cf. D1).",
    "Le variant rs80357906 est pathogène (source : D1).",
])
def test_a_cited_label_in_parentheses_is_removed_from_the_delivered_text(text):
    """Correctif post-recette n° 1 : l'incise est retirée, la réponse est livrée sans étiquette."""
    answer = _generate(StubClient(ok(answer=text)))
    assert answer.status == "answered" and answer.rejected is None
    assert answer.answer == "Le variant rs80357906 est pathogène."


def test_a_benign_variant_called_pathogenic_with_another_card_cited_is_never_delivered():
    """Sonde de la revue finale n° 2 (C1), de bout en bout : deux fiches transmises, D1 pathogène
    (c.5266dup), D2 bénigne (c.4837A>G) ; le modèle affirme le variant de D2 pathogène en citant D1."""
    benign = RetrievedDocument(
        doc_id="clinvar:999", doc_type="variant", gene_symbol="BRCA1", clinical_significance="Benign",
        text=("Variant NM_007294.4(BRCA1):c.4837A>G (p.Ser1613Gly), gene BRCA1. dbSNP rs1799966. "
              "ClinVar Variation ID 41818. Clinical significance: Benign."),
        review_status=None, rs_dbsnp=1799966, hgvs_c="c.4837A>G", hgvs_p="p.Ser1613Gly",
        clinvar_variation_id="41818", clinvar_url=None, source_version="2026-09", similarity=0.9, stage="exact")
    question = "Le variant rs1799966 de BRCA1 est-il pathogène ?"
    res = result([doc(), benign], question=question)
    wrong = ok(answer="Le variant c.4837A>G (rs1799966) est pathogène.", citations=("D1",))
    answer = generate_answer(question, res, client=StubClient(wrong), profile=PROFILE, max_tokens=3000)
    assert (answer.status, answer.answer, answer.rejected) == ("unverifiable", messages.UNVERIFIABLE, "identifier_not_cited")
    both = ok(answer="Le variant c.4837A>G (rs1799966) est pathogène.", citations=("D1", "D2"))
    answer = generate_answer(question, res, client=StubClient(both), profile=PROFILE, max_tokens=3000)
    assert (answer.status, answer.rejected) == ("unverifiable", "significance_not_in_sources")
    right = ok(answer="Le variant c.4837A>G (rs1799966) est bénin.", citations=("D2",))
    answer = generate_answer(question, res, client=StubClient(right), profile=PROFILE, max_tokens=3000)
    assert (answer.status, [s.significance for s in answer.sources]) == ("answered", ["Benign"])


def test_an_english_question_gets_the_english_prompt_texts_and_history():
    from RAG.src.prompts.generation import SYSTEM_PROMPTS
    client = StubClient(ok(answer="The variant rs80357906 is Pathogenic."))
    question = "Is rs80357906 pathogenic?"
    recorded = {}

    def complete_json(profile, **kwargs):
        recorded["system"] = kwargs["system"]
        return StubClient.complete_json(client, profile, **kwargs)

    client.complete_json = complete_json  # type: ignore[method-assign]
    answer = generate_answer(question, result([doc(text=HISTORY_TEXT)], question=question), client=client,
                             profile=PROFILE, max_tokens=3000, language="en")

    assert recorded["system"] == SYSTEM_PROMPTS["en"]
    assert answer.status == "answered" and answer.language == "en"
    assert answer.disclaimer.startswith("An aid to consulting ClinVar (archive 2026-09)")
    expected = ('ClinVar history (c.5266dup, Variation ID 17677): classified "Uncertain significance" '
                "until 2015-01, before the current classification.")
    assert answer.history == (expected,)


def test_fixed_english_messages_need_no_llm_call():
    client = StubClient(ok())
    answer = generate_answer("Is rs80357906 pathogenic?", result([], question="Is rs80357906 pathogenic?"),
                             client=client, profile=PROFILE, max_tokens=3000, language="en")
    assert client.calls == 0 and answer.answer == messages.no_document("en") and answer.language == "en"


def test_a_missing_variant_on_an_out_of_panel_gene_gets_the_panel_message():
    """Chat du 12/12 : « MLH1 c.1852_1854del » répondait « identifiant introuvable » au lieu du panel."""
    q = "MLH1 c.1852_1854del est-il pathogène ?"
    client = StubClient(ok())
    res = result(docs=[], question=q, flags=["gene_out_of_panel", "identifier_not_found"],
                 not_found=["c.1852_1854del"])
    answer = generate_answer(q, res, client=client, profile=PROFILE, max_tokens=3000)
    assert client.calls == 0
    assert (answer.status, answer.scope_reason) == ("out_of_scope", "gene_out_of_panel")
    assert answer.answer == messages.out_of_panel(["MLH1"], "fr")


def test_a_missing_variant_on_a_panel_gene_keeps_the_identifier_message():
    q = "BRCA1 c.99999del est-il pathogène ?"
    res = result(docs=[], question=q, flags=["identifier_not_found"], not_found=["c.99999del"])
    answer = generate_answer(q, res, client=StubClient(ok()), profile=PROFILE, max_tokens=3000)
    assert answer.status == "not_in_sources" and "c.99999del" in answer.answer


# Essai utilisateur du 23/12 : variant trouvé, mais le message lui demandait de « préciser le gène et le variant ».
def test_a_found_variant_without_the_asked_data_gets_its_own_message():
    answer = _generate(StubClient(ok(status="not_in_sources", answer="Pas de transmission.", citations=())))
    assert (answer.status, answer.answer) == ("not_in_sources", messages.VARIANT_WITHOUT_ANSWER)


def test_a_variant_found_only_by_similarity_keeps_the_generic_message():
    similar = dataclasses.replace(doc(), stage="similarity")
    answer = _generate(StubClient(ok(status="not_in_sources", answer="Rien.", citations=())), result([similar]))
    assert answer.answer == messages.NO_DOCUMENT


def test_the_remaining_count_is_fixed_before_delivery():
    record = TEXT + "\nRelated phenotypes (HPO): Anemia; Fatigue; Pallor; and 7 more."
    text = "Le variant rs80357906 est pathogène.\n**Phénotypes** : Anémie ; Fatigue ; et 7 autres (voir la fiche ClinVar)."
    answer = _generate(StubClient(ok(answer=text)), result([doc(text=record)]))
    assert answer.status == "answered" and "et 8 autres" in answer.answer
