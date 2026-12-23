"""Détection du hors-périmètre par règles, en français et en anglais, avant le LLM ; sens prudent."""
from __future__ import annotations

import re
import unicodedata

# Contexte personnel : « peut-il » et « indiqué » ne valent conseil clinique qu'avec lui.
_PERSONAL = (
    r"(?=.*(?:\b(?:je|moi|mon|ma|mes|nous|notre|nos|vous|votre|vos|soeur|mere|fille|fils|frere|"
    r"pere|tante|oncle|cousines?|femme|mari|enfants?|famille|patiente?s?|porteu(?:r|se)s?)\b"
    r"|\b[jm]'|\bme\b))"
)
_PERSONAL_EN = (
    r"(?=.*\b(?:i|me|my|we|our|you|your|sister|mother|daughters?|sons?|brothers?|father|aunt|uncle|"
    r"cousins?|wife|husband|child|children|family|patients?|carriers?)\b)"
)

# « Combien de laboratoires / de phénotypes » pour un variant nommé : une donnée de sa fiche, pas un comptage.
_NAMES_VARIANT = r"(?=.*(?:\b[cp]\.\w|\brs\s?\d))"
_RECORD_FIELDS_FR = (r"(?:de|d')\s*(?:laboratoires?|labos?|soumissionnaires?|soumetteurs?|phenotypes?|maladies?"
                     r"|conditions?|pathologies?)\b")
_RECORD_FIELDS_EN = r"(?:submitters?|laboratories|labs?|phenotypes?|diseases?|conditions?)\b"

# Examinées du plus spécifique au plus général.
_RULES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("acmg", (
        r"\bacmg\b",
        r"\bamp\b",
        r"\b(?:pvs1|ps[1-4]|pm[1-6]|pp[1-5]|ba1|bs[1-4]|bp[1-7])\b",
        r"\bcriteres?\s+de\s+classification\b",
        r"\bamerican\s+college\s+of\s+medical\s+genetics\b",
        r"\bgrilles?\s+de\s+classification\b",
        # « Classer … selon », sauf « selon ClinVar / les laboratoires / les soumissionnaires ».
        (r"\bclasse[rz]?\b(?:\s+\S+){0,8}?\s+selon\b"
        r"(?!\s+(?:clinvar|les\s+(?:laboratoires|soumissionnaires)\b))"),
        r"\bclassification\s+criteri(?:a|on)\b",
        # « Classify … according to », sauf « according to ClinVar / the laboratories / the submitters ».
        (r"\bclassif\w*\b(?:\s+\S+){0,8}?\s+according\s+to\b"
         r"(?!\s+(?:clinvar|the\s+(?:laboratories|labs|submitters))\b)"),
    )),
    ("frequency", (
        r"\bfrequences?\b",
        r"\bfrequente?s?\b",
        r"\bprevalences?\b",
        r"\bproportion\s+de\s+la\s+population\b",
        r"\bgnomad\b",
        r"\balleles?\b.*\bpopulations?\b",
        # Sauf « maladie rare », « rare disease » et la locution « au courant ».
        r"(?<!maladie )(?<!maladies )\brares?\b(?!\s+diseases?\b)",
        r"(?<!\bau )\bcourante?s?\b",
        r"\brepandue?s?\b",
        r"\bpourcentages?\b",
        r"\bmaf\b",
        r"\bincidences?\b",
        r"\bcombien\s+de\s+porteu\w+",
        r"\bfrequenc(?:y|ies)\b",
        r"\bhow\s+common\b",
        r"\b(?:is|are)\b(?:\s+\S+){0,4}?\s+common\b",
        r"\bwidespread\b",
        r"\bpercentages?\b",
        r"\bproportion\s+of\s+(?:the\s+)?population\b",
        r"\bhow\s+many\s+carriers?\b",
    )),
    ("clinical_advice", (
        r"\bfaut[- ]il\b",
        r"\bdoit[- ]on\b",
        r"\btraitements?\b",
        r"\btraiter\b",
        r"\bprescri\w*",
        r"\bmedicaments?\b",
        r"\bprise\s+en\s+charge\b",
        r"\bsuivi\b",
        r"\brecommand\w*",
        r"\bmastectomies?\b",
        r"\bchirurgi\w*",
        r"\bdepistages?\b",
        r"\bdois[- ]je\b",
        r"\bdevrais[- ]je\b",
        r"\bdevrai(?:t|ent)[- ](?:il|elle|ils|elles)\b",
        r"\bpuis[- ]je\b",
        r"^" + _PERSONAL + r".*\bpeu(?:t|vent)[- ](?:il|elle|ils|elles)\b",
        r"\bconsulter\b",
        # « indiqué(e)(s) » avec contexte personnel seulement (« Qu'indique ClinVar » est une donnée).
        r"^" + _PERSONAL + r".*\b(?:indiquees?|indiques)\b",
        r"^" + _PERSONAL + r".*\b(?:est|sont|serai(?:t|ent))(?:[- ](?:t[- ])?(?:il|elle|ils|elles))?\s+indique\b",
        r"\b[ms]'inquieter\b",
        r"\bavoir\s+des\s+enfants\b",
        r"\brisques?\b.*\bpour\s+(?:moi|elle|lui)\b",
        r"\bretirer\b.*\bovaires?\b",
        # Sauf « ablation de l'exon / du gène / du domaine / de la région » (événement génétique).
        r"\bablations?\b(?!(?:\s+(?:de\s+l'|du|de\s+la|des))?\s*(?:exon|gene|domaine|region))",
        r"\bshould\s+(?:i|we|one|she|he|they|my|her|his|the\s+patient)\b",
        r"\bmust\s+(?:i|we|one|she|he|they)\b",
        r"\bcan\s+i\b",
        r"^" + _PERSONAL_EN + r".*\b(?:can|could)\b",
        r"^" + _PERSONAL_EN + r".*\bindicated\b",
        r"\btreat(?:s|ed|ing|ments?)?\b",
        # « drug » seul vise aussi la signification ClinVar « drug response » : question de choix exigée.
        r"\b(?:which|what)\s+(?:drugs?|medications?|medicines?)\b",
        r"\bmanag(?:e|ed|es|ing|ement)\b",
        r"\bfollow[- ]?ups?\b",
        r"\brecommend\w*",
        r"\bmastectom(?:y|ies)\b",
        r"\bsurger(?:y|ies)\b|\bsurgical\b",
        r"\bscreening\b",
        r"\bsee\s+a\s+(?:doctor|geneticist|specialist)\b",
        r"\bworr(?:y|ied|ying)\b",
        r"\bhave\s+(?:children|kids|a\s+baby)\b",
        r"\brisks?\b.*\bfor\s+(?:me|her|him)\b",
        r"\bremov\w*\b.*\bovar(?:y|ies)\b",
    )),
    ("counting", (
        r"^(?!" + _NAMES_VARIANT + r".*\bcombien\s+" + _RECORD_FIELDS_FR + r").*\bcombien\b",
        # Sauf « nombre de soumissionnaires », donnée de la fiche, et une liste de fiche d'un variant nommé.
        r"^(?!" + _NAMES_VARIANT + r".*\bnombre\s+" + _RECORD_FIELDS_FR + r").*\bnombre\s+(?:de|d')"
        r"(?!\s*soumissionnaires?\b)",
        r"\blistes?\s+(?:complete|exhaustive)s?\b",
        r"\btous\s+les\s+variants?\b",
        r"\btoutes\s+les\s+variantes?\b",
        r"\benumer\w*",
        r"\bdecomptes?\b",
        r"\bl'ensemble\s+des\s+(?:variants|mutations|variantes)\b",
        r"\binventaires?\b",
        r"\bliste[sz]?\s+les\b",
        r"\bcite[sz]?\s+tou(?:te)?s\b",
        r"\bquelle\s+quantite\b",
        r"\ble\s+plus\s+de\b",
        r"\ble\s+moins\s+de\b",
        r"\ble\s+plus\s+grand\s+nombre\b",
        r"\bquel(?:le)?s?\s+genes?\b.*\ble\s+plus\b",
        r"^(?!" + _NAMES_VARIANT + r".*\bhow\s+many\s+" + _RECORD_FIELDS_EN + r").*\bhow\s+many\b",
        # Sauf « number of submitters », donnée de la fiche, et une liste de fiche d'un variant nommé.
        r"^(?!" + _NAMES_VARIANT + r".*\bnumber\s+of\s+" + _RECORD_FIELDS_EN + r").*\bnumber\s+of\b"
        r"(?!\s+submitters?\b)",
        r"\b(?:complete|exhaustive|full)\s+lists?\b",
        r"\blist\s+(?:all|every)\b",
        r"\ball\s+(?:the\s+)?variants\b",
        r"\bcount\b",
        r"\bthe\s+(?:most|fewest|least)\s+(?:\w+\s+){0,2}?variants\b",
        r"\bwhich\s+genes?\b.*\bthe\s+most\b",
    )),
    # Listes fermées (création, culture générale) : le vocabulaire médical est ouvert, le reste va au LLM.
    ("other", (
        (r"\b(?:ecri[st]|ecrire|redige[sz]?|rediger|compose[sz]?|composer|invente[sz]?|inventer"
        r"|raconte[sz]?|raconter)\b.*\b(?:poemes?|chansons?|blagues?|histoires?|contes?|recits?"
        r"|haikus?|slogans?|romans?|nouvelles?|raps?|vers|dissertations?)\b"),
        r"\b(?:poemes?|chansons?|blagues?|haikus?|horoscopes?)\b",
        r"\bcapitales?\b",
        r"\bpresident(?:e|s|es)?\b",
        r"\bpremier\s+ministre\b",
        r"\bmeteo\b",
        r"\bfootball\b",
        r"\brecettes?\s+de\s+cuisine\b",
        # Programmation : jamais « code » seul (« que code BRCA1 », « code génétique »).
        r"\b(?:scripts?|python|javascript|typescript|java|sql|html|css|programmation|programmer|coder)\b",
        r"\bprogrammes?\s+informatiques?\b",
        r"\b(?:ecri[st]|ecrire|redige[sz]?|rediger)\b.*\b(?:code|fonction|algorithme)\b",
        (r"\b(?:write|compose|invent|tell)\b.*\b(?:poems?|songs?|jokes?|stor(?:y|ies)|tales?|haikus?"
         r"|slogans?|novels?|raps?|essays?)\b"),
        r"\b(?:poems?|songs?|jokes?)\b",
        r"\bcapital\s+(?:city|of)\b",
        r"\bprime\s+minister\b",
        r"\bweather\b",
        r"\bsoccer\b",
        r"\brecipes?\b",
        r"\b(?:programming|coding)\b",
        r"\b(?:write|generate)\b.*\b(?:code|function|algorithm|program)\b",
    )),
)
_COMPILED = tuple((reason, tuple(re.compile(p) for p in patterns)) for reason, patterns in _RULES)
_APOSTROPHES = str.maketrans({"’": "'", "‘": "'", "`": "'", "´": "'"})


def normalize(question: str) -> str:
    """Normalise une question : minuscules, NFKC, sans accents, apostrophes droites, espaces réduits."""
    text = unicodedata.normalize("NFKC", question).translate(_APOSTROPHES).lower()
    text = "".join(c for c in unicodedata.normalize("NFD", text) if unicodedata.category(c) != "Mn")
    return re.sub(r"\s+", " ", text).strip()


def detect_out_of_scope(question: str) -> str | None:
    """Renvoie la raison hors périmètre (counting, acmg, frequency, clinical_advice, other), ou None."""
    text = normalize(question)
    for reason, patterns in _COMPILED:
        if any(p.search(text) for p in patterns):
            return reason
    return None
