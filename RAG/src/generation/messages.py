"""Textes fixes de la réponse, jamais écrits par le LLM, en français et en anglais : messages, avertissement, significations."""
from __future__ import annotations

import re

from ingestion.config import BREAST_CANCER_GENES, SICKLE_CELL_GENES
from RAG.src.generation.language import Language

SIGNIFICANCE_FR: dict[str, str] = {
    "Pathogenic": "pathogène",
    "Likely pathogenic": "probablement pathogène",
    "Benign": "bénin",
    "Likely benign": "probablement bénin",
    "Uncertain significance": "signification incertaine",
    "Conflicting classifications of pathogenicity": "interprétations contradictoires",
    "other": "autre",
    "not provided": "non renseignée",
    "risk factor": "facteur de risque",
    "low penetrance": "faible pénétrance",
}

# Statut de revue ClinVar → (libellé français, étoiles) ; mêmes clés et étoiles que `_REVIEW_STATUS_STARS`
# du Gold analytique (test_generation_messages.py échoue si elles divergent).
REVIEW_STATUS_FR: dict[str, tuple[str, int]] = {
    "practice guideline": ("recommandation de pratique clinique", 4),
    "reviewed by expert panel": ("revu par un panel d'experts", 3),
    "criteria provided, multiple submitters, no conflicts": (
        "critères fournis, plusieurs soumissionnaires, sans conflit", 2),
    "criteria provided, single submitter": ("critères fournis, un seul soumissionnaire", 1),
    "criteria provided, conflicting classifications": ("critères fournis, classifications divergentes", 1),
    "no assertion criteria provided": ("aucun critère d'évaluation fourni", 0),
    "no assertion provided": ("aucune assertion fournie", 0),
    "no classification provided": ("aucune classification fournie", 0),
    "no classification for the single variant": ("aucune classification pour le variant seul", 0),
    "no classifications from unflagged records": ("aucune classification issue de soumissions non signalées", 0),
}

# Type de variant ClinVar (colonne `Type` de variant_summary) → français ; un type absent reste tel quel.
VARIANT_TYPE_FR: dict[str, str] = {
    "single nucleotide variant": "substitution d'un nucléotide",
    "Deletion": "délétion",
    "Duplication": "duplication",
    "Insertion": "insertion",
    "Indel": "délétion-insertion",
    "Microsatellite": "microsatellite",
    "Inversion": "inversion",
    "Tandem duplication": "duplication en tandem",
    "copy number loss": "perte de copies",
    "copy number gain": "gain de copies",
    "Complex": "réarrangement complexe",
    "Translocation": "translocation",
    "fusion": "fusion",
    "protein only": "changement protéique seul",
    "Variation": "variation",
}

_SPLIT = re.compile(r"(/|; |, )")


def translate_significance(label: str | None) -> str | None:
    """Traduit terme à terme un libellé ClinVar, même composite ; un terme inconnu est gardé tel quel."""
    if label is None:
        return None
    parts = _SPLIT.split(label)
    out = []
    for part in parts:
        if part == "/":
            out.append(" / ")
        elif part in ("; ", ", "):
            out.append(" ; " if part == "; " else ", ")
        else:
            out.append(SIGNIFICANCE_FR.get(part.strip(), part.strip()))
    return "".join(out)


def significance_terms_fr() -> tuple[str, ...]:
    """Renvoie les termes français de signification, du plus long au plus court."""
    main = [SIGNIFICANCE_FR[k] for k in ("Pathogenic", "Likely pathogenic", "Benign", "Likely benign",
                                         "Uncertain significance",
                                         "Conflicting classifications of pathogenicity")]
    return tuple(sorted(main, key=len, reverse=True))


def disclaimer(archive: str | None, language: Language = "fr") -> str:
    """Rend l'avertissement affiché sous chaque réponse."""
    if language == "en":
        label = f"archive {archive}" if archive else "unknown archive"
        return (f"An aid to consulting ClinVar ({label}); it does not replace the clinical interpretation "
                "of a laboratory geneticist.")
    label = f"archive {archive}" if archive else "archive inconnue"
    return (f"Aide à la consultation de ClinVar ({label}) ; ne remplace pas l'interprétation "
            "clinique d'un biologiste.")


_EXAMPLE_FR = "« BRCA2 c.5946del est-il pathogène ? »"
_EXAMPLE_EN = "\"Is BRCA2 c.5946del pathogenic?\""
# Une question par usage (variant, phénotypes, gène) ; toutes ont une réponse dans l'index.
_EXAMPLES_FR = (_EXAMPLE_FR, "« Quels phénotypes sont associés à HBB c.20A>T ? »",
                "« Quelles maladies sont liées au gène PALB2 ? »")
_EXAMPLES_EN = (_EXAMPLE_EN, "\"Which phenotypes are associated with HBB c.20A>T?\"",
                "\"Which diseases are linked to the PALB2 gene?\"")


def _examples(language: Language) -> str:
    """Rend les questions d'exemple, une par ligne."""
    return "\n".join(f"- {example}" for example in (_EXAMPLES_EN if language == "en" else _EXAMPLES_FR))


def _panel(language: Language) -> str:
    """Rend les 18 gènes couverts, par panel."""
    breast, sickle = ", ".join(sorted(BREAST_CANCER_GENES)), ", ".join(sorted(SICKLE_CELL_GENES))
    if language == "en":
        return f"**Breast cancer**: {breast}\n**Sickle cell disease and fetal hemoglobin**: {sickle}"
    return f"**Cancer du sein** : {breast}\n**Drépanocytose et hémoglobine fœtale** : {sickle}"


OUT_OF_SCOPE: dict[str, str] = {
    "counting": ("Genomica retrouve les informations ClinVar les plus pertinentes pour une question ; "
                 "il ne compte pas les variants et ne dresse pas de liste exhaustive. Un comptage "
                 "relève d'une analyse dédiée de ClinVar : l'écran Analytique donne les répartitions "
                 "par gène, par classification et par niveau de revue."),
    "acmg": ("Genomica ne classe pas les variants selon les critères ACMG : il restitue la "
             "classification déposée dans ClinVar. La classification reste l'acte du biologiste."),
    "frequency": ("Les fréquences en population (gnomAD, cohortes africaines) ne font pas partie "
                  "des sources de Genomica, qui s'appuie sur ClinVar, MedGen, HPO, NCBI Gene et RefSeq."),
    "clinical_advice": ("Genomica ne donne pas de conseil de prise en charge ni d'interprétation "
                        "clinique : il restitue ce que ClinVar documente sur un variant."),
    "other": ("Cette demande sort du périmètre de Genomica, qui répond uniquement sur les variants, les gènes "
              "et les maladies de son panel de 18 gènes (ClinVar, MedGen, HPO, NCBI Gene, RefSeq). "
              f"Par exemple : {_EXAMPLE_FR}"),
    "gene_out_of_panel": ("Ce gène ne fait pas partie du panel de Genomica (12 gènes du cancer du sein, "
                          "6 gènes de la drépanocytose et des modificateurs de l'hémoglobine "
                          "fœtale) : Genomica n'a aucune donnée sur lui."),
}

OUT_OF_SCOPE_EN: dict[str, str] = {
    "counting": ("Genomica finds the ClinVar information most relevant to a question; it does not count variants "
                 "or draw up exhaustive lists. A count requires a dedicated analysis of ClinVar: the Analytics "
                 "screen gives the breakdowns by gene, classification and review level."),
    "acmg": ("Genomica does not classify variants with the ACMG criteria: it reports the classification "
             "submitted to ClinVar. Classification remains the laboratory geneticist's call."),
    "frequency": ("Population frequencies (gnomAD, African cohorts) are not among the sources of Genomica, "
                  "which relies on ClinVar, MedGen, HPO, NCBI Gene and RefSeq."),
    "clinical_advice": ("Genomica gives no management advice and no clinical interpretation: it reports what "
                        "ClinVar documents about a variant."),
    "other": ("This request is outside the scope of Genomica, which only answers about the variants, genes and "
              "diseases of its 18-gene panel (ClinVar, MedGen, HPO, NCBI Gene, RefSeq). "
              f"For example: {_EXAMPLE_EN}"),
    "gene_out_of_panel": ("This gene is not part of the Genomica panel (12 breast cancer genes, 6 genes "
                          "of sickle cell disease and fetal hemoglobin modifiers): Genomica has no data on it."),
}

NO_DOCUMENT = ("Je n'ai trouvé aucune information ClinVar qui réponde à cette question parmi les 18 gènes "
               "couverts par Genomica.\nPour une recherche précise, indiquez le gène et le variant (notation c. "
               f"ou p., ou identifiant rs), par exemple : {_EXAMPLE_FR}")
NO_DOCUMENT_EN = ("I found no ClinVar information answering this question among the 18 genes covered by "
                  "Genomica.\nFor a precise search, give the gene and the variant (c. or p. notation, or rs "
                  f"identifier), for example: {_EXAMPLE_EN}")
# Variant trouvé par son identifiant, mais sans la donnée demandée : lui redemander gène et variant serait absurde.
VARIANT_WITHOUT_ANSWER = ("Les informations ClinVar de ce variant ne permettent pas de répondre à cette question "
                          "telle qu'elle est posée.\nVous pouvez demander sa classification, ses maladies associées "
                          "ou ses phénotypes.")
VARIANT_WITHOUT_ANSWER_EN = ("The ClinVar information on this variant does not answer this question as asked.\n"
                             "You can ask for its classification, associated diseases or phenotypes.")
# Avec sources : le lecteur peut les consulter ; sans, seule une reformulation l'aide.
UNVERIFIABLE = ("La réponse rédigée n'a pas passé les contrôles de fidélité aux sources : par prudence, "
                "elle n'est pas affichée. Consultez directement les entrées ClinVar citées ci-dessous.")
UNVERIFIABLE_EN = ("The drafted answer did not pass the source-fidelity checks: as a precaution, it is not "
                   "shown. Please read the ClinVar entries cited below directly.")
UNVERIFIABLE_NO_SOURCE = ("La réponse rédigée n'a pas passé les contrôles de fidélité aux sources : par prudence, "
                          "elle n'est pas affichée. Reformulez la question en précisant le gène et le variant.")
UNVERIFIABLE_NO_SOURCE_EN = ("The drafted answer did not pass the source-fidelity checks: as a precaution, it is "
                             "not shown. Please rephrase the question with the gene and the variant.")


def out_of_scope(reason: str, language: Language = "fr") -> str:
    """Rend le message fixe d'une question hors périmètre."""
    return (OUT_OF_SCOPE_EN if language == "en" else OUT_OF_SCOPE)[reason]


def no_document(language: Language = "fr") -> str:
    """Rend le message d'une question sans fiche."""
    return NO_DOCUMENT_EN if language == "en" else NO_DOCUMENT


def variant_without_answer(language: Language = "fr") -> str:
    """Rend le message d'un variant trouvé dont les données ne répondent pas à la question."""
    return VARIANT_WITHOUT_ANSWER_EN if language == "en" else VARIANT_WITHOUT_ANSWER


def unverifiable(language: Language = "fr", *, with_sources: bool = True) -> str:
    """Rend le message d'une réponse retenue par les contrôles ; il ne renvoie aux sources que s'il y en a."""
    if with_sources:
        return UNVERIFIABLE_EN if language == "en" else UNVERIFIABLE
    return UNVERIFIABLE_NO_SOURCE_EN if language == "en" else UNVERIFIABLE_NO_SOURCE


def identifiers_not_found(identifiers: list[str], language: Language = "fr") -> str:
    """Rend le message des identifiants sans fiche."""
    listed = ", ".join(identifiers)
    if language == "en":
        return (f"No ClinVar entry matches {listed} among the 18 genes covered by Genomica.\nPlease check the "
                "notation: use the HGVS c. or p. notation or the rs identifier (historical names such as "
                "\"5382insC\" or \"Glu6Val\" are not recognised).")
    return (f"Aucune entrée ClinVar ne correspond à {listed} parmi les 18 gènes couverts par Genomica.\n"
            "Vérifiez la notation : utilisez la notation HGVS c. ou p., ou l'identifiant rs (les noms "
            "historiques comme « 5382insC » ou « Glu6Val » ne sont pas reconnus).")


def history_sentence(variant: str | None, variation_id: str | None, previous: str, until: str,
                     language: Language = "fr") -> str:
    """Rend la phrase d'historique d'une source (nom HGVS et Variation ID, jamais l'AlleleID interne)."""
    designation = ", ".join(part for part in (variant, f"Variation ID {variation_id}" if variation_id else None)
                            if part)
    where = f" ({designation})" if designation else ""
    if language == "en":
        return f"ClinVar history{where}: classified \"{previous}\" until {until}, before the current classification."
    return (f"Historique ClinVar{where} : classé « {previous} » jusqu'au {until}, "
            "avant la classification actuelle.")


def out_of_panel(genes: list[str], language: Language = "fr") -> str:
    """Rend le message d'un gène hors panel : le gène nommé, puis les 18 gènes couverts, par panel."""
    named = ", ".join(genes)
    if language == "en":
        subject = f"**{named}** is" if genes else "This gene is"
        return (f"{subject} not part of the Genomica panel, which covers 18 genes:\n{_panel(language)}\n"
                "For this gene, please consult ClinVar directly.")
    subject = f"**{named}** ne fait" if len(genes) == 1 else f"**{named}** ne font" if genes else "Ce gène ne fait"
    return (f"{subject} pas partie du panel de Genomica, qui couvre 18 gènes :\n{_panel(language)}\n"
            "Pour ce gène, consultez directement ClinVar.")


_SOURCES_FR = ("- **ClinVar** : classification clinique des variants ;\n- **NCBI Gene** : description et localisation "
               "des gènes ;\n- **RefSeq** : transcrits de référence (NM_…) ;\n- **MedGen** : maladies associées ;\n"
               "- **HPO** : phénotypes cliniques.")
_SOURCES_EN = ("- **ClinVar**: clinical classification of variants;\n- **NCBI Gene**: gene description and location;\n"
               "- **RefSeq**: reference transcripts (NM_…);\n- **MedGen**: associated diseases;\n"
               "- **HPO**: clinical phenotypes.")

CONVERSATION: dict[str, str] = {
    "greeting": ("Bonjour ! Je suis Genomica, un assistant de consultation des données ClinVar pour 18 gènes : "
                 f"12 du cancer du sein et 6 de la drépanocytose.\nPosez-moi une question sur un variant, par exemple : "
                 f"{_EXAMPLE_FR}"),
    "thanks": "Avec plaisir. Posez une autre question sur un variant ou un gène du panel quand vous voulez.",
    "about": ("Genomica aide à consulter les données publiques de génétique médicale pour un panel de 18 gènes : "
              "12 du cancer du sein et 6 de la drépanocytose.\n"
              "**Ce que je fais** : pour un variant, je donne sa classification clinique dans ClinVar, son niveau de "
              "revue, les maladies et les phénotypes associés ; pour un gène ou une maladie du panel, je décris ce "
              "que les sources en disent. Chaque réponse cite ses sources, avec un lien vers ClinVar.\n"
              "**Ce que je ne fais pas** : classer un variant selon l'ACMG, donner une fréquence en population ou "
              "un avis clinique. Pour les comptages, voir l'écran Analytique.\n"
              f"**Essayez par exemple** :\n{_examples('fr')}"),
    "sources": f"Genomica s'appuie sur **5 sources publiques**, mises à jour chaque mois :\n{_SOURCES_FR}",
    "author": ("Genomica a été développé par MANTSOUAKA MPINDOU Franck Arthur, étudiant en Master 2 Intelligence "
               "Artificielle (Data Engineering), dans le cadre de son mémoire de Master."),
    "unclear": ("Je n'ai pas trouvé de question dans ce message. Je réponds aux questions sur les variants, les "
                "gènes et les maladies du panel de 18 gènes, par exemple :\n"
                f"{_examples('fr')}\nVous pouvez aussi me demander ce que je sais faire ou quelles sont mes sources."),
    "vague": ("Votre demande est trop générale pour que je retrouve une information précise. Indiquez un gène, un "
              f"variant ou une maladie du panel, par exemple :\n{_examples('fr')}\nLes 18 gènes couverts :\n"
              f"{_panel('fr')}"),
}

CONVERSATION_EN: dict[str, str] = {
    "greeting": ("Hello! I am Genomica, an assistant for consulting ClinVar data for 18 genes: 12 breast cancer "
                 f"genes and 6 sickle cell disease genes.\nAsk me about a variant, for example: {_EXAMPLE_EN}"),
    "thanks": "You are welcome. Ask another question about a variant or a gene of the panel whenever you like.",
    "about": ("Genomica helps consult public medical genetics data for an 18-gene panel: 12 breast cancer genes and "
              "6 sickle cell disease genes.\n"
              "**What I do**: for a variant, I give its clinical classification in ClinVar, its review level, and "
              "the associated diseases and phenotypes; for a gene or a disease of the panel, I describe what the "
              "sources say about it. Every answer cites its sources, with a link to ClinVar.\n"
              "**What I do not do**: ACMG classification, population frequencies or clinical advice. For counts, "
              "see the Analytics screen.\n"
              f"**Try for example**:\n{_examples('en')}"),
    "sources": f"Genomica relies on **5 public sources**, updated every month:\n{_SOURCES_EN}",
    "author": ("Genomica was developed by MANTSOUAKA MPINDOU Franck Arthur, a Master 2 student in Artificial "
               "Intelligence (Data Engineering), as part of a master's thesis."),
    "unclear": ("I found no question in this message. I answer questions about the variants, genes and diseases "
                f"of the 18-gene panel, for example:\n{_examples('en')}\nYou can also ask me what I can do or "
                "which sources I use."),
    "vague": ("Your request is too general for me to find precise information. Name a gene, a variant or a "
              f"disease of the panel, for example:\n{_examples('en')}\nThe 18 genes covered:\n{_panel('en')}"),
}


def conversation(topic: str, language: Language = "fr") -> str:
    """Rend le message fixe d'un sujet de conversation."""
    return (CONVERSATION_EN if language == "en" else CONVERSATION)[topic]
