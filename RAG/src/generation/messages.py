"""Textes fixes de la réponse, jamais écrits par le LLM, en français et en anglais : messages, avertissement, significations."""
from __future__ import annotations

import re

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


OUT_OF_SCOPE: dict[str, str] = {
    "counting": ("Cet outil retrouve les fiches ClinVar les plus pertinentes pour une question ; "
                 "il ne compte pas les variants et ne dresse pas de liste exhaustive. Un comptage "
                 "relève d'une analyse dédiée de ClinVar."),
    "acmg": ("Cet outil ne classe pas les variants selon les critères ACMG : il restitue la "
             "classification déposée dans ClinVar. La classification reste l'acte du biologiste."),
    "frequency": ("Les fréquences en population (gnomAD, cohortes africaines) ne font pas partie "
                  "des sources de cet outil, qui s'appuie sur ClinVar, MedGen, HPO et NCBI Gene."),
    "clinical_advice": ("Cet outil ne donne pas de conseil de prise en charge ni d'interprétation "
                        "clinique : il restitue ce que ClinVar documente."),
    "other": "Cette question sort du périmètre de l'outil, limité aux données ClinVar du panel de 18 gènes.",
    "gene_out_of_panel": ("Ce gène ne fait pas partie du panel de l'outil (12 gènes du cancer du sein "
                          "héréditaire, 6 gènes de la drépanocytose et des modificateurs de l'hémoglobine "
                          "fœtale) : aucune fiche n'est disponible."),
}

OUT_OF_SCOPE_EN: dict[str, str] = {
    "counting": ("This tool finds the ClinVar records most relevant to a question; it does not count variants "
                 "or draw up exhaustive lists. A count requires a dedicated analysis of ClinVar."),
    "acmg": ("This tool does not classify variants with the ACMG criteria: it reports the classification "
             "submitted to ClinVar. Classification remains the laboratory geneticist's call."),
    "frequency": ("Population frequencies (gnomAD, African cohorts) are not among the sources of this tool, "
                  "which relies on ClinVar, MedGen, HPO and NCBI Gene."),
    "clinical_advice": ("This tool gives no management advice and no clinical interpretation: it reports what "
                        "ClinVar documents."),
    "other": "This question is outside the scope of the tool, limited to ClinVar data for the 18-gene panel.",
    "gene_out_of_panel": ("This gene is not part of the tool's panel (12 hereditary breast cancer genes, 6 genes "
                          "of sickle cell disease and fetal hemoglobin modifiers): no record is available."),
}

NO_DOCUMENT = "Aucune fiche ClinVar du panel ne correspond à cette question."
NO_DOCUMENT_EN = "No ClinVar record of the panel matches this question."
UNVERIFIABLE = ("La réponse générée n'a pas pu être vérifiée contre les fiches ClinVar retrouvées ; "
                "elle n'est pas affichée. Consultez directement les sources ci-dessous.")
UNVERIFIABLE_EN = ("The generated answer could not be verified against the ClinVar records found; it is not "
                   "shown. Please read the sources below directly.")


def out_of_scope(reason: str, language: Language = "fr") -> str:
    """Rend le message fixe d'une question hors périmètre."""
    return (OUT_OF_SCOPE_EN if language == "en" else OUT_OF_SCOPE)[reason]


def no_document(language: Language = "fr") -> str:
    """Rend le message d'une question sans fiche."""
    return NO_DOCUMENT_EN if language == "en" else NO_DOCUMENT


def unverifiable(language: Language = "fr") -> str:
    """Rend le message d'une réponse retenue par les contrôles."""
    return UNVERIFIABLE_EN if language == "en" else UNVERIFIABLE


def identifiers_not_found(identifiers: list[str], language: Language = "fr") -> str:
    """Rend le message des identifiants sans fiche."""
    listed = ", ".join(identifiers)
    if language == "en":
        return (f"No ClinVar record of the panel matches: {listed}. Please check the identifier "
                "(historical names such as \"5382insC\" or \"Glu6Val\" are not recognised).")
    return (f"Aucune fiche ClinVar du panel ne correspond à : {listed}. Vérifiez l'identifiant "
            "(les noms historiques comme « 5382insC » ou « Glu6Val » ne sont pas reconnus).")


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
