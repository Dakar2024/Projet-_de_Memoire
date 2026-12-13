import pytest

from RAG.src.retrieval.identifiers import extract_identifiers


def test_rs_in_both_spellings():
    assert extract_identifiers("Le variant rs80357906 est-il pathogène ?").rs == (80357906,)
    assert extract_identifiers("Que sait-on de RS 334 ?").rs == (334,)


@pytest.mark.parametrize("text,expected", [
    ("NM_007294.4(BRCA1):c.68_69delAG", "c.68_69del"),
    ("la mutation c.5266dupC", "c.5266dup"),
    ("c.20A>T", "c.20A>T"),
    ("c.20a>t", "c.20A>T"),
    ("c.100_101delinsTT", "c.100_101delinsTT"),
    ("c.68+1G>A", "c.68+1G>A"),
    ("c.123_124insA", "c.123_124insA"),
])
def test_coding_hgvs_is_normalized_like_clinvar(text, expected):
    assert extract_identifiers(text).hgvs_c == (expected,)


@pytest.mark.parametrize("text,expected", [
    ("p.Glu7Val", "p.Glu7Val"),
    ("p.(Glu7Val)", "p.Glu7Val"),
    ("p.E7V", "p.Glu7Val"),
    ("p.R1443*", "p.Arg1443Ter"),
    ("p.Glu23ValfsTer17", "p.Glu23fs"),
    ("le variant p.Gln1756fs ?", "p.Gln1756fs"),
])
def test_protein_hgvs_is_normalized_to_three_letters(text, expected):
    assert extract_identifiers(text).hgvs_p == (expected,)


def test_panel_genes_are_recognized_case_insensitively_and_in_order():
    ids = extract_identifiers("brca2 et HBB, puis BRCA2 encore")

    assert ids.genes == ("BRCA2", "HBB")
    assert ids.out_of_panel == ()


def test_out_of_panel_genes_are_reported():
    assert extract_identifiers("Le variant rs123 sur MLH1").out_of_panel == ("MLH1",)
    assert extract_identifiers("Rôle du gène APC ?").out_of_panel == ("APC",)


def test_legacy_names_are_not_translated():
    """5382insC et Glu6Val sont des noms historiques, absents de ClinVar : ils ne
    produisent aucun identifiant plutôt qu'un identifiant deviné."""
    ids = extract_identifiers("La mutation 5382insC ou Glu6Val est-elle grave ?")

    assert (ids.rs, ids.hgvs_c, ids.hgvs_p) == ((), (), ())
    assert ids.has_variant_identifier is False


def test_rs_like_text_is_not_a_gene():
    assert extract_identifiers("RS80357906").out_of_panel == ()


def test_identifier_fragments_are_not_genes():
    """« R1443 » dans p.R1443* ressemble à un symbole de gène : il ne doit pas
    déclencher gene_out_of_panel."""
    assert extract_identifiers("p.R1443* sur BRCA1").out_of_panel == ()


def test_english_symbol_before_gene_is_reported():
    """En anglais le symbole précède « gene » : « the APC gene » doit être signalé comme « le gène APC »."""
    assert extract_identifiers("Is the APC gene involved in adenomatous polyposis?").out_of_panel == ("APC",)
    assert extract_identifiers("Are APC genes tested?").out_of_panel == ("APC",)
    assert extract_identifiers("What is the role of the BRCA1 gene?").out_of_panel == ()
    assert extract_identifiers("Which DNA repair gene is involved?").out_of_panel == ()


def test_lowercase_word_after_gene_is_not_a_gene():
    assert extract_identifiers("Le gène est-il impliqué dans la drépanocytose ?").out_of_panel == ()


def test_as_dict_is_json_ready():
    assert extract_identifiers("rs334 sur HBB").as_dict() == {
        "rs": [334], "hgvs_c": [], "hgvs_p": [], "genes": ["HBB"], "out_of_panel": [],
    }


@pytest.mark.parametrize("text,expected", [
    ("p.Gln1756Profs*74", "p.Gln1756fs"),
    ("p.Gln1756ProfsTer74", "p.Gln1756fs"),
    ("p.R1443X", "p.Arg1443Ter"),
    ("p.Arg1443X", "p.Arg1443Ter"),
    ("p.Arg1443*", "p.Arg1443Ter"),
    ("p.Arg1443Ter", "p.Arg1443Ter"),
])
def test_stop_codon_and_frameshift_spellings(text, expected):
    ids = extract_identifiers(text + " sur BRCA1")

    assert ids.hgvs_p == (expected,)
    assert ids.out_of_panel == ()


def test_x_is_not_accepted_as_reference_residue():
    assert extract_identifiers("p.X12A").hgvs_p == ()


def test_slash_separates_coding_and_protein_forms():
    ids = extract_identifiers("c.5266dupC/p.Gln1756fs")

    assert (ids.hgvs_c, ids.hgvs_p) == (("c.5266dup",), ("p.Gln1756fs",))


def test_gene_in_transcript_prefix_is_kept():
    """Le préfixe NM_…(GENE): est retiré avec l'identifiant, mais le gène qu'il cite
    doit rester dans la question : sinon la correspondance exacte n'est plus restreinte
    au bon gène."""
    ids = extract_identifiers("NM_007294.4(BRCA1):c.68_69delAG")

    assert ids.hgvs_c == ("c.68_69del",)
    assert ids.genes == ("BRCA1",) and ids.out_of_panel == ()


def test_out_of_panel_gene_in_transcript_prefix_is_reported():
    ids = extract_identifiers("Que dire de NM_000249.4(MLH1):c.1852_1854del ?")

    assert ids.genes == () and ids.out_of_panel == ("MLH1",)


def test_genes_keep_their_order_of_appearance_with_a_prefix():
    ids = extract_identifiers("HBB puis NM_007294.4(BRCA1):c.68_69delAG et brca2")

    assert ids.genes == ("HBB", "BRCA1", "BRCA2")


def test_variant_spans_give_positions_and_normalized_forms():
    from RAG.src.retrieval.identifiers import variant_spans
    text = "NM_007294.4(BRCA1):c.5266dupC (p.Gln1756fs), rs80357906 ; p.R1443*"
    spans = variant_spans(text)
    assert [form for _, _, form in spans] == ["c.5266dup", "p.Gln1756fs", "rs80357906", "p.Arg1443Ter"]
    assert spans == sorted(spans)
    assert [text[start:end].rstrip(")") for start, end, _ in spans][1:3] == ["p.Gln1756fs", "rs80357906"]
    # Formes identiques à celles d'extract_identifiers.
    ids = extract_identifiers(text)
    assert {f for _, _, f in spans} == {f"rs{r}" for r in ids.rs} | set(ids.hgvs_c) | set(ids.hgvs_p)


@pytest.mark.parametrize("text,expected", [
    ("TP53 R175H", "p.Arg175His"),
    ("BRCA1 C61G est-il pathogène ?", "p.Cys61Gly"),
    ("HBB E7V", "p.Glu7Val"),
    ("TP53 R213*", "p.Arg213Ter"),
])
def test_bare_one_letter_protein_change_next_to_a_panel_gene(text, expected):
    """Usage courant sans « p. » (chat du 12/12 : « TP53 R175H » restait sans réponse)."""
    ids = extract_identifiers(text)

    assert ids.hgvs_p == (expected,)
    assert ids.out_of_panel == ()


@pytest.mark.parametrize("text", ["R175H", "La fiche V600E", "le type E3A"])
def test_bare_one_letter_form_needs_a_panel_gene(text):
    """Sans gène du panel, « R175H » reste ambigu : aucun identifiant deviné."""
    assert extract_identifiers(text).hgvs_p == ()
