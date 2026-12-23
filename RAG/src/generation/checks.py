"""Contrôles déterministes de la réponse (français ou anglais) : citations, identifiants, significations actuelles."""
from __future__ import annotations

import html
import re
import unicodedata
from collections.abc import Sequence
from dataclasses import dataclass

from RAG.src.generation.language import Language
from RAG.src.generation.messages import SIGNIFICANCE_FR, significance_terms_fr, translate_significance
from RAG.src.retrieval.identifiers import extract_identifiers, variant_spans
from RAG.src.retrieval.retriever import RetrievedDocument
from RAG.src.utils.errors import GenerationRejectedError

# Variation ID ClinVar sous ses formes écrites, hors année, date ou effectif après « ClinVar ».
_VARIATION_ID = re.compile(
    r"(?:Variation(?:\s+ID)?|ClinVar(?:\s+(?:ID|n°|no\.?|#)|(?!\s*[:#°]?\s*(?:19|20)\d\d\b))|VCV0*|/variation/)"
    r"\s*[:#°]?\s*(\d{2,9})\b(?!-\d)(?!\s*(?:soumett|laborat|submitter|centre))",
    re.IGNORECASE,
)
_LABELS = sorted(SIGNIFICANCE_FR, key=len, reverse=True)
_TYPOGRAPHY = str.maketrans({c: " " for c in "«»’‘“”…\u00a0\u202f"})
# Tirets Unicode ramenés à « - » : « c.68‑2A>G » (trait d'union insécable) reste un HGVS contrôlé.
_DASHES = str.maketrans({c: "-" for c in
                         "\u2010\u2011\u2012\u2013\u2014\u2015\u2212\u2e3a\u2e3b\u02d7\u2796\ufe58"})
_PANEL_STATUSES = ("answered", "partial")


def _clean(answer: str) -> str:
    """Rend la réponse comparable : entités HTML décodées, NFKC, caractères de format retirés, tirets unifiés."""
    text = unicodedata.normalize("NFKC", html.unescape(answer))
    return "".join(c for c in text if unicodedata.category(c) != "Cf").translate(_DASHES)


def check_citations(citations: Sequence[str], documents: Sequence[RetrievedDocument], status: str) -> None:
    """Exige des citations parmi les documents transmis, et au moins une pour une réponse."""
    transmitted = {d.doc_id for d in documents}
    unknown = [c for c in citations if c not in transmitted]
    if unknown:
        raise GenerationRejectedError("citation_not_transmitted", unknown)
    if status in ("answered", "partial") and not citations:
        raise GenerationRejectedError("no_citation")


@dataclass(frozen=True)
class _VariantIds:
    """Identifiants de variant normalisés d'un texte ou d'un document (rs, c., p., Variation ID)."""
    rs: frozenset = frozenset()
    c: frozenset = frozenset()
    p: frozenset = frozenset()
    vid: frozenset = frozenset()

    def __or__(self, other: _VariantIds) -> _VariantIds:
        return _VariantIds(self.rs | other.rs, self.c | other.c, self.p | other.p, self.vid | other.vid)

    def __contains__(self, key: str) -> bool:
        return key in self.rs or key in self.c or key in self.p or key in self.vid


# Variantes d'écriture (« dbSNP 80357999 », « rs-12345 », « p.(…) », « c. 5266 dup ») ramenées à la forme extraite.
_VARIANT_FORMS = (
    (re.compile(r"\bdbSNP\s*[:#]?\s*(?:rs\s*)?(\d+)", re.IGNORECASE), r"rs\1"),
    (re.compile(r"\brs\s*-\s*(\d+)", re.IGNORECASE), r"rs\1"),
    (re.compile(r"\bp\.\s*\(([^()\s]+)\)"), r"p.\1"),
    (re.compile(r"\b([cp])\.\s+(?=[\d*+-]|[A-Z][a-z]{2}\d)"), r"\1."),
    (re.compile(r"\b(c\.[0-9_+*-]+)\s+(?=(?:del|dup|ins)|[ACGT]>)", re.IGNORECASE), r"\1"),
)
# HGVS mitochondrial (« m.3243A>G »), contrôlé comme un c.
_MITO = re.compile(r"\bm\.\d+(?:_\d+)?(?:[ACGT]>[ACGT]|del[ACGT]*|dup[ACGT]*|ins[ACGT]+)", re.IGNORECASE)
# Notation de répétition (« c.569CTC[1] ») : crochets conservés.
_REPEAT = re.compile(r"\bc\.[0-9_+*-]+[ACGT]+\[\d+\]", re.IGNORECASE)
# Indels protéiques en phase (« p.Pro191del »), absents de l'extraction de la recherche.
_P_INFRAME = re.compile(
    r"\bp\.\(?([A-Z][a-z]{2}\d+(?:_[A-Z][a-z]{2}\d+)?(?:delins(?:[A-Z][a-z]{2})+|del|dup|ins(?:[A-Z][a-z]{2})+))"
    r"\)?(?![\w*])")


def _local_spans(text: str) -> list[tuple[int, int, str]]:
    """Renvoie (début, fin, forme) des répétitions et indels protéiques en phase."""
    return ([(m.start(), m.end(), "c." + m.group()[2:].upper()) for m in _REPEAT.finditer(text)]
            + [(m.start(), m.end(), "p." + m.group(1)) for m in _P_INFRAME.finditer(text)])


def _normalize_variant_forms(text: str) -> str:
    """Ramène les variantes d'écriture d'identifiants à la forme extraite."""
    for pattern, replacement in _VARIANT_FORMS:
        text = pattern.sub(replacement, text)
    return text


def _text_ids(text: str) -> _VariantIds:
    """Extrait les identifiants de variant d'un texte."""
    text = _normalize_variant_forms(text)
    ids = extract_identifiers(text)
    local = _local_spans(text)
    return _VariantIds(frozenset(f"rs{r}" for r in ids.rs),
                       frozenset(ids.hgvs_c) | frozenset(m.group() for m in _MITO.finditer(text))
                       | frozenset(key for _, _, key in local if key.startswith("c.")),
                       frozenset(ids.hgvs_p) | frozenset(key for _, _, key in local if key.startswith("p.")),
                       frozenset(_VARIATION_ID.findall(text)))


def _doc_ids(d: RetrievedDocument) -> _VariantIds:
    """Renvoie les identifiants d'un document : texte et champs."""
    fields = _VariantIds(frozenset({f"rs{d.rs_dbsnp}"} if d.rs_dbsnp is not None else ()),
                         frozenset({d.hgvs_c} if d.hgvs_c else ()), frozenset({d.hgvs_p} if d.hgvs_p else ()),
                         frozenset({d.clinvar_variation_id} if d.clinvar_variation_id else ()))
    return _text_ids(d.text) | fields


def _docs_ids(documents: Sequence[RetrievedDocument]) -> _VariantIds:
    """Réunit les identifiants de plusieurs documents."""
    out = _VariantIds()
    for d in documents:
        out |= _doc_ids(d)
    return out


def _missing(found: _VariantIds, allowed: _VariantIds) -> list[str]:
    """Liste les identifiants trouvés mais non autorisés."""
    return (sorted(found.rs - allowed.rs, key=lambda r: r[2:]) + sorted(found.c - allowed.c)
            + sorted(found.p - allowed.p) + [f"ClinVar {v}" for v in sorted(found.vid - allowed.vid)])


# Mise en forme (gras, code, guillemets, balises) remplacée par des espaces, positions inchangées, signes HGVS gardés.
_MARKUP_KEEP = set(".,;:?!()/+-*>=%#°'’_")
_MARKUP_STARS = re.compile(r"\*{2,}|_{2,}")
_ITALIC_OPEN = re.compile(r"(?<![\w.*])[*_](?=\S)")
_ITALIC_CLOSE = re.compile(r"(?<=[A-Za-zÀ-ÿ>)\]])[*_](?![\w*])")
# Apostrophe ASCII hors d'un mot : guillemet simple.
_QUOTE = re.compile(r"(?<![A-Za-zÀ-ÿ])'|'(?![A-Za-zÀ-ÿ])")


def _blank(match: re.Match) -> str:
    """Remplace une correspondance par autant d'espaces."""
    return " " * len(match.group())


def _stars(match: re.Match) -> str:
    """Efface un gras ou italique en gardant l'étoile d'un « p.Arg337* »."""
    run = match.group()
    before = match.string[match.start() - 1] if match.start() else ""
    if run[0] == "*" and before.isdigit() and len(run) % 2:
        return "*" + " " * (len(run) - 1)
    return " " * len(run)


def _unmark(text: str, *, quotes: bool = True) -> str:
    """Ramène la mise en forme à des espaces, longueur inchangée ; `quotes` traite aussi l'apostrophe hors mot."""
    protected = {i for m in _REPEAT.finditer(text) for i in range(m.start(), m.end())}
    chars = [c if (c.isalnum() or c.isspace() or c in _MARKUP_KEEP or i in protected) else " "
             for i, c in enumerate(text)]
    text = "".join(chars)
    text = _MARKUP_STARS.sub(_stars, text)
    text = _ITALIC_OPEN.sub(_blank, text)
    text = _ITALIC_CLOSE.sub(_blank, text)
    return _QUOTE.sub(_blank, text) if quotes else text


def _answer_text(answer: str) -> str:
    """Prépare la réponse à l'extraction : nettoyée, typographie et mise en forme ramenées à des espaces."""
    return _unmark(_clean(answer).translate(_TYPOGRAPHY))


def check_identifiers(answer: str, documents: Sequence[RetrievedDocument], status: str = "answered") -> None:
    """Exige que tout identifiant de la réponse (rs, HGVS, ClinVar, gène) figure dans les documents transmis."""
    answer = _answer_text(answer)
    found = extract_identifiers(answer)
    offending = _missing(_text_ids(answer), _docs_ids(documents))
    if offending:
        raise GenerationRejectedError("identifier_not_in_sources", offending)
    if status in _PANEL_STATUSES:
        # Gènes autorisés : ceux des documents et ceux cités dans leurs textes.
        allowed_genes = {d.gene_symbol for d in documents if d.gene_symbol}
        for d in documents:
            ids = extract_identifiers(d.text)
            allowed_genes |= set(ids.genes) | set(ids.out_of_panel)
        unknown_genes = (set(found.genes) | set(found.out_of_panel)) - allowed_genes
        if unknown_genes:
            raise GenerationRejectedError("identifier_not_in_sources", [f"gène {g}" for g in sorted(unknown_genes)])


def check_identifiers_cited(answer: str, cited: Sequence[RetrievedDocument]) -> None:
    """Exige que tout identifiant de variant de la réponse appartienne à un document cité."""
    offending = _missing(_text_ids(_answer_text(answer)), _docs_ids(cited))
    if offending:
        raise GenerationRejectedError("identifier_not_cited", offending)


# Étiquette D_k en référence : entre parenthèses, après un mot de renvoi, ou en tête de phrase (« cycline D1 » exclue).
_LABEL = r"D\s?\d+"
_LABEL_LIST = rf"{_LABEL}(?:\s*(?:[,;]|et|ou|and)\s*{_LABEL})*"
# Mot de renvoi facultatif dans une parenthèse : « (voir D2) », « (cf. D3) », « (selon D4) ».
_PAREN_LEAD = (r"(?:(?:voir|cf\.?|selon)(?:\s+par\s+ex(?:emple|\.)?)?\s+"
               r"|(?:documents?|sources?|fiches?)\s*:?\s*)?")
_LABEL_REFERENCE = re.compile(
    rf"[(\[]\s*{_PAREN_LEAD}(?P<paren>{_LABEL_LIST})\s*[)\]]"
    rf"|(?<![\w-])(?:documents?|sources?|fiches?|voir|selon|cf\.?)\s+(?P<keyword>{_LABEL_LIST})(?![\w-])"
    rf"|(?:^|[.!?]\s+)(?P<head>{_LABEL})\s*:",
    re.IGNORECASE | re.MULTILINE)


# Référence en incise dont toutes les étiquettes sont citées : retirable sans tronquer la phrase.
_PAREN_REFERENCE = re.compile(rf"[ \t]*[(\[]\s*{_PAREN_LEAD}(?P<labels>{_LABEL_LIST})\s*[)\]]", re.IGNORECASE)


def _label_set(text: str) -> set[str]:
    """Renvoie les étiquettes D_k d'un texte, normalisées."""
    return {re.sub(r"\s", "", m).upper() for m in re.findall(_LABEL, text, re.IGNORECASE)}


def strip_cited_labels(answer: str, citations: Sequence[str]) -> str:
    """Retire les références en incise dont toutes les étiquettes sont citées ; le reste est inchangé."""
    cited = {re.sub(r"\s", "", c).upper() for c in citations}

    def replace(match: re.Match) -> str:
        """Retire la référence si toutes ses étiquettes sont citées."""
        return "" if _label_set(match.group("labels")) <= cited else match.group()

    stripped = _PAREN_REFERENCE.sub(replace, answer)
    # Espaces laissés en fin de ligne par un retrait.
    return stripped if stripped == answer else re.sub(r"[ \t]+$", "", stripped, flags=re.MULTILINE)


def check_document_labels(answer: str, documents: Sequence[RetrievedDocument]) -> None:
    """Rejette une étiquette D_k restée en référence dans le texte (la retirer pourrait tronquer la phrase)."""
    labels = {f"D{index}" for index in range(1, len(documents) + 1)}
    if not labels:
        return
    found: set[str] = set()
    for match in _LABEL_REFERENCE.finditer(_clean(answer)):
        group = match.group("paren") or match.group("keyword") or match.group("head")
        found |= {re.sub(r"\s", "", m).upper() for m in re.findall(_LABEL, group, re.IGNORECASE)}
    offending = sorted(found & labels)
    if offending:
        raise GenerationRejectedError("document_label_in_text", offending)


def _spaced(text: str) -> str:
    """Construit le motif d'une expression, espaces multiples tolérés."""
    return r"\s+".join(re.escape(word) for word in text.split())


def _french_pattern(term: str) -> str:
    """Construit le motif d'un terme français, accords féminin et pluriel compris."""
    for key, pattern in _FEMININE_PLURAL.items():
        if term.endswith(key):
            prefix = term[: -len(key)].strip()
            lead = _spaced(prefix) + r"\s+" if prefix else ""
            return rf"\b{lead}(?:{pattern})\b"
    return rf"\b{_spaced(term)}\b"


_FEMININE_PLURAL = {"bénin": r"b[ée]nin(?:e|s|es)?|b[ée]nigne(?:s)?",
                    "pathogène": r"pathog[èe]ne(?:s)?",
                    "signification incertaine": r"signification(?:s)?\s+(?:\S+\s+){0,2}?incertaine(?:s)?",
                    "interprétations contradictoires":
                        r"interpr[ée]tation(?:s)?\s+(?:\S+\s+){0,3}?contradictoire(?:s)?"}


def _build_terms() -> list[tuple[str, re.Pattern]]:
    """Construit les motifs de signification (français et anglais), du plus long au plus court."""
    entries: list[tuple[int, str, str]] = []
    for term in significance_terms_fr():
        entries.append((len(term), term, _french_pattern(term)))
    for label, fr in SIGNIFICANCE_FR.items():
        if label in ("other", "not provided"):
            continue
        english = r"[\s_-]+".join(re.escape(word) for word in label.split())
        entries.append((len(label), fr, rf"\b{english}\b"))
    entries.append((len("facteur de risque"), "facteur de risque", r"\bfacteurs?\s+de\s+risque\b"))
    entries.append((len("faible pénétrance"), "faible pénétrance", r"\bfaible\s+p[ée]n[ée]trance\b"))
    entries.sort(key=lambda e: e[0], reverse=True)
    return [(fr, re.compile(pat, re.IGNORECASE)) for _, fr, pat in entries]


_TERMS = _build_terms()
# Qualificatifs hors table : rejetés d'office, qu'ils figurent ou non dans les documents.
_OFF_TABLE = re.compile(
    r"\bVUS\b|\bd[ée]l[ée]t[èe]res?\b|\bneutres?\b|\bind[ée]termin[ée]e?s?\b|"
    r"\bsignification\s+inconnue\b|\bpathog[ée]niques?\b|\bvraisemblablement\b|\bà\s+risque\b|"
    r"\binoffensi\w*|\banodin\w*|\bsans\s+(?:danger|risque|cons[ée]quence)\w*|\bb[ée]n[ée]fique\w*|"
    # Classes ACMG chiffrées (« classe 5 », « classé en classe 3 », « classe ACMG 4 »).
    r"\bclasse\s+(?:ACMG\s+)?[1-5]\b"
    # « classé 5 / V », « de classe V » (« classe I » reste, vocabulaire de biologie).
    r"|\bclass(?:é|ee)e?s?\s+(?:en\s+)?(?:classe\s+)?(?:[1-5]|IV|V|I{1,3})\b|\bclasse\s+(?:IV|V)\b",
    re.IGNORECASE,
)
# Abréviations P, LP, B, LB (lettre seule après un verbe de classement ou entre parenthèses).
_ABBREVIATIONS = re.compile(
    r"(?<![\w./-])(?:P/LP|LP/P|B/LB|LB/B|LP|LB)(?![\w/-])"
    r"|(?:\b(?:class[ée]e?s?|cat[ée]goris[ée]e?s?|est|sont)|:)\s+(?:en\s+|comme\s+)?[PB](?![\w/-]|\.\w)"
    r"|\(\s*[PB]\s*\)"
    # « classé b » en minuscule.
    r"|(?i:\bclass[ée]e?s?\s+(?:en\s+|comme\s+)?[pb])(?![\w/-]|\.\w)"
)
_NEGATIONS = {"pas", "non", "ni", "jamais", "plus", "aucun", "aucune"}
# Négation ou inversion lexicale n'importe où dans une phrase à signification : phrase rejetée (prudent).
_SENTENCE_NEGATION = re.compile(
    r"\b(?:ne|pas|aucune?s?|jamais|rien|sans|ni|non)\b|\bn'"
    r"|\bloin\s+d|\btout\s+sauf\b|\bpeu\s+probable\w*|\bimprobable\w*|\b[ée]cart[ée]\w*"
    r"|\bexclu(?!sivement)\w*|\bà\s+tort\b|\bfaux\b|\bfausse\w*|\bcontrairement\b"
    r"|\br[ée]fut\w*|\binfirm(?!i[eè]r)\w*"
    r"|\berreur\w*|\bcontest\w*|\bdiscutable\w*|\bdouteu\w*|\bremis\w*\s+en\s+cause"
    r"|\bobsol[èe]te\w*|\bancien(?:ne)?s?\b",
    re.IGNORECASE)
# Atténuations et renforcements : une signification ClinVar est affirmée telle quelle.
_SENTENCE_HEDGE = re.compile(
    r"\b(?:potentiellement|possiblement|[ée]ventuellement|hautement|pourrai\w*)\b|\bpeut[- ]être\b"
    r"|\bpr[ée]sum\w*|\bsuppos\w*|\bsuspect\w*|\bsembl\w*|\bserai\w*|\bfaiblement\b"
    r"|\bplut[ôo]t\b|\ba\s+priori\b",
    re.IGNORECASE)
# « pourrait » + verbe de conséquence après tous les termes : ne porte pas sur la signification.
_CONSEQUENCE_COULD = re.compile(
    r"\bpourrai\w*\s+(?:augmenter|accro[îi]tre|favoriser|entra[îi]ner|contribuer|expliquer|pr[ée]disposer)\b",
    re.IGNORECASE)
# Temps passé : raconterait une classification passée, que seul le code restitue.
_SENTENCE_PAST = re.compile(r"\b(?:[ée]tai(?:t|ent)|fut|furent|longtemps)\b", re.IGNORECASE)
# Phrase réduite à une réfutation (« Pathogène ? Non. ») : rejetée si la précédente porte un terme.
_REFUTATION = re.compile(
    r"^\W*(?:(?:absolument|totalement|compl[èe]tement|tout\s+[àa]\s+fait|c['’]est)\s+)?"
    r"(?:non|faux|fausse|inexact\w*|incorrect\w*|erron[ée]\w*|(?:que\s+)?nenni|ou\s+pas)\W*$", re.IGNORECASE)
_SENTENCES = re.compile(r"(?<=[.!?;])\s+")
# Formules fermées dont la négation ne porte jamais sur la signification, masquées avant le test.
_NEUTRAL_PHRASES = re.compile(
    r"\b(?:aucun|sans|pas\s+de)\s+conflits?(?:\s+d['’]\s*interpr[ée]tations?)?\b"
    r"|\baucune?\s+crit[èe]res?\s+(?:d['’]\s*[ée]valuation\s+)?fournie?s?\b"
    r"|\bclinvar\s+ne\s+documente\s+pas\s+de\s+ph[ée]notypes?\s+pour\s+ce\s+variant\b"
    r"|\bnon[- ]sph[ée]rocytaires?\b"
    # « sans mention de syndrome… » précise la condition, jamais la signification.
    r"|\bsans\s+(?:mention|pr[ée]cision)\s+(?:de\s+|d['’]\s*|du\s+|des\s+)"
    r"(?:syndromes?|maladies?|conditions?|ph[ée]notypes?|pathologies?|affections?|sous[- ]types?)\b",
    re.IGNORECASE,
)


# « autres variantes non listées ici », masquée sauf si un terme de signification la suit.
_TRUNCATED_LIST = re.compile(
    r"\bautres\s+variant(?:e)?s?\s+non\s+list[ée]e?s?\s+ici\b(?!\s+(?:comme|en\s+tant))", re.IGNORECASE)


def _mask_truncated_list(sentence: str, rules: _Rules) -> str:
    """Masque la mention de liste tronquée quand aucune signification ne la suit."""
    for match in reversed(list(rules.truncated_list.finditer(sentence))):
        tail = sentence[match.end():]
        if any(pattern.search(tail) for _, pattern in rules.terms) or rules.isolated_uncertain.search(tail):
            continue
        sentence = sentence[:match.start()] + " " * (match.end() - match.start()) + sentence[match.end():]
    return sentence


def _negated(text: str, start: int, rules: _Rules) -> bool:
    """Indique une négation parmi les trois mots qui précèdent `start`."""
    before = text[:start].lower()
    if rules.negation_suffix:
        before = before.replace("’", "'")
    words = re.findall(r"[\wéèêàçùô']+", before)[-3:]
    return any(word in rules.negations or (rules.negation_suffix and word.endswith(rules.negation_suffix))
               for word in words)


def _term_spans(sentence: str, rules: _Rules) -> list[tuple[int, str]]:
    """Renvoie les termes de signification d'une phrase et leur position ; lève sur négation, atténuation ou passé."""
    found: list[tuple[int, str]] = []
    remaining = sentence
    for term, pattern in rules.terms:
        for match in pattern.finditer(remaining):
            if _negated(sentence, match.start(), rules):
                raise GenerationRejectedError(
                    "significance_not_in_sources", [f"négation devant « {match.group()} » : {sentence.strip()}"])
            found.append((match.start(), term))
        remaining = pattern.sub(lambda m: " " * len(m.group()), remaining)
    # « incertain » (« uncertain ») isolé vaut « signification incertaine ».
    for match in rules.isolated_uncertain.finditer(remaining):
        found.append((match.start(), "signification incertaine"))
    negation = rules.sentence_negation.search(sentence.replace("’", "'")) if found else None
    if negation:
        raise GenerationRejectedError(
            "significance_not_in_sources", [f"négation « {negation.group()} » dans la phrase : {sentence.strip()}"])
    last_term = max((pos for pos, _ in found), default=-1)
    consequence = [m.span() for m in rules.consequence_could.finditer(sentence) if m.start() > last_term]
    hedges = [m for m in rules.hedge.finditer(sentence)
              if not any(start <= m.start() < end for start, end in consequence)] if found else []
    hedge = hedges[0] if hedges else None
    if hedge:
        raise GenerationRejectedError(
            "significance_not_in_sources", [f"atténuation « {hedge.group()} » dans la phrase : {sentence.strip()}"])
    past = rules.past.search(sentence) if found else None
    if past:
        raise GenerationRejectedError(
            "significance_not_in_sources", [f"temps passé « {past.group()} » dans la phrase : {sentence.strip()}"])
    return sorted(found)


def _labels_in(text: str) -> set[str]:
    """Renvoie les libellés ClinVar d'un texte, du plus long au plus court."""
    found, remaining = set(), text
    for label in _LABELS:
        pattern = re.compile(rf"\b{re.escape(label)}\b")
        if pattern.search(remaining):
            found.add(label)
            remaining = pattern.sub(" ", remaining)
    return found


_NAME_LISTS = re.compile(r"^(?:Associated conditions|Related phenotypes \(HPO\)):\s*(.+)$", re.MULTILINE)
_TRAILING_DETAILS = re.compile(r"\s*\([^()]*\)\s*$")


def _disease_names(cited: Sequence[RetrievedDocument]) -> list[str]:
    """Renvoie les noms de maladie (≥ 2 mots) des documents cités qui contiennent un terme de signification."""
    names: set[str] = set()
    for d in cited:
        for line in _NAME_LISTS.findall(d.text):
            for raw in line.rstrip(".").split("; "):
                name = _TRAILING_DETAILS.sub("", raw).strip().rstrip(".")
                if len(name.split()) >= 2 and any(p.search(name) for _, p in _TERMS):
                    names.add(name)
    return sorted(names, key=len, reverse=True)


# Terme recopié de la question avec son mot précédent neutralisé, sauf si ce mot désigne un variant ou une classification.
_VARIANT_CARRIERS = re.compile(
    r"^(?:variant\w*|mutation\w*|all[èe]le\w*|forme\w*|modification\w*|changement\w*|alt[ée]ration\w*"
    r"|substitution\w*|d[ée]l[ée]tion\w*|insertion\w*|duplication\w*|class\w*|cat[ée]goris\w*"
    r"|consid[ée]r\w*|jug[ée]\w*|reconnu\w*|signification\w*|statut\w*|interpr[ée]t\w*"
    r"|est|sont|[êe]tre|comme|et|ou|tr[èe]s|plus|moins)$", re.IGNORECASE)
_WORD_BEFORE = re.compile(r"([^\W\d_][\w'’-]*)\s+$")


def _fold(text: str) -> str:
    """Replie un texte (minuscules, sans accents, espaces réduits) pour le comparer à la question."""
    folded = unicodedata.normalize("NFD", text.lower())
    folded = "".join(c for c in folded if unicodedata.category(c) != "Mn")
    return re.sub(r"\s+", " ", folded).strip()


def _mask_question_phrases(text: str, question: str, rules: _Rules) -> str:
    """Masque les termes recopiés tels quels de la question, hors porteurs de variant."""
    if not question:
        return text
    folded_question = f" {_fold(question)} "
    spans: list[tuple[int, int]] = []
    for _term, pattern in rules.terms:
        for match in pattern.finditer(text):
            before = _WORD_BEFORE.search(text[:match.start()])
            if not before or rules.variant_carriers.match(before.group(1)):
                continue
            if f" {_fold(before.group(1) + ' ' + match.group())} " in folded_question:
                spans.append(match.span())
    for start, end in sorted(spans, reverse=True):
        text = text[:start] + " " * (end - start) + text[end:]
    return text


def _mask_disease_names(text: str, cited: Sequence[RetrievedDocument]) -> str:
    """Masque les noms de maladie des documents cités qui contiennent un terme de signification."""
    for name in _disease_names(cited):
        pattern = re.compile(rf"(?<!\w){_spaced(_unmark(_clean(name), quotes=False))}(?!\w)", re.IGNORECASE)
        text = pattern.sub(lambda m: " " * len(m.group()), text)
    return text


# Ligne de la signification actuelle ; elle s'arrête avant une éventuelle ligne d'historique.
_CURRENT_LINE = re.compile(r"Clinical significance:\s*(.*?)(?:\.(?:\s|$)|\n|Classification history:|$)")


def _translated(labels: set[str]) -> set[str]:
    """Traduit en français des libellés ClinVar, composites découpés."""
    out: set[str] = set()
    for label in labels:
        for part in re.split(r"/|; |, ", label):
            translated = translate_significance(part.strip())
            if translated:
                out.add(translated)
    return out


def _current(d: RetrievedDocument) -> set[str]:
    """Renvoie les significations actuelles d'un document en français (jamais l'historique)."""
    labels = {d.clinical_significance} if d.clinical_significance else set()
    for match in _CURRENT_LINE.finditer(d.text):
        labels |= _labels_in(match.group(1))
    return _translated(labels)


def _mentions(sentence: str, names: Sequence[str] = ()) -> list[tuple[int, int, str]]:
    """Renvoie les identifiants de variant d'une phrase, noms historiques des fiches citées compris."""
    spans = (variant_spans(sentence) + _local_spans(sentence)
             + [(m.start(), m.end(), m.group(1)) for m in _VARIATION_ID.finditer(sentence)])
    for name in names:
        pattern = re.compile(rf"(?<![\w-]){_spaced(name)}(?![\w-])", re.IGNORECASE)
        spans += [(m.start(), m.end(), _name_key(name)) for m in pattern.finditer(sentence)]
    return sorted(spans)


# Nom historique d'une fiche sans HGVS (« G6PD ZURICH »), apparié comme un identifiant.
_DOC_TITLE = re.compile(r"^Variant (?P<name>[^,\n]+), gene\b")


def _doc_name(d: RetrievedDocument) -> str | None:
    """Renvoie le nom historique d'une fiche sans HGVS, s'il est assez distinctif, sinon None."""
    match = _DOC_TITLE.match(d.text)
    if not match:
        return None
    name = match.group("name").strip()
    if re.search(r"[cpgmn]\.|[:()]", name) or len(name) < 6 or not re.search(r"[A-Z]", name) or " " not in name:
        return None
    return name


def _name_key(name: str) -> str:
    """Clé d'appariement d'un nom historique."""
    return "nom:" + " ".join(name.lower().split())


_RESPECTIVELY = re.compile(r"\brespectivement\b", re.IGNORECASE)
# Terme dans une parenthèse ouverte juste après le variant.
_INSIDE_PARENTHESIS = re.compile(r"[(\[][^()\[\]]*$")
_OTHERS = re.compile(r"\bautres?\b", re.IGNORECASE)
_TERM_BREAK = re.compile(r"[()\[\]]|\bautres?\b", re.IGNORECASE)
# Terme écrit avant son variant : début de ligne, écart, nom porteur, en-tête de section.
_LINE_PREFIX = re.compile(r"[\s\-+#>\d.)]*")
_FORWARD_GAP = re.compile(r"[ \t]*:?[ \t]*\(?[ \t]*")
_CARRIER_NOUN = re.compile(
    r"\b(?:variant|variante|mutation|all[èe]le|substitution|d[ée]l[ée]tion|duplication|insertion)s?\s*$",
    re.IGNORECASE)
_SECTION_TAIL = re.compile(r"[ \t]*:?[ \t]*")
_SECTION_NOUN = re.compile(r"#|\b(?:variant|variante|mutation)s?\b", re.IGNORECASE)
_INCERTAIN = re.compile(r"\bincertain\w*", re.IGNORECASE)
_PLURAL_TERM = re.compile(r"\b(?:pathog[èe]nes|b[ée]nins|b[ée]nignes|incertaines)\b", re.IGNORECASE)


def _term_end(sentence: str, pos: int, rules: _Rules) -> int:
    """Renvoie la fin du plus long terme de signification qui commence à `pos`."""
    ends = [m.end() for _, pattern in rules.terms if (m := pattern.match(sentence, pos))]
    if (m := rules.isolated_uncertain.match(sentence, pos)):
        ends.append(m.end())
    return max(ends, default=pos)


def _check_variant_pairing(sentence: str, terms: list[tuple[int, str]],
                           keyed: Sequence[tuple[_VariantIds, set[str], str]], names: Sequence[str],
                           rules: _Rules) -> None:
    """Relie chaque terme de signification aux variants voisins et le compare à la fiche citée de chacun."""
    # Phrase découpée en blocs alternés de variants et de termes ; `keyed` : (identifiants, significations, doc_id).
    # 1. Un bloc de termes porte sur les variants qui le précèdent (« respectivement » : dans l'ordre).
    # 2. Un bloc de termes en tête de phrase vaut pour les variants sans signification propre.
    # 3. Sinon un variant sans signification prend le bloc « d'autres … » qui suit, ou le bloc qui précède.
    # 4. Un bloc détaché par une parenthèse vise les mêmes variants ; par « autres », des variants non nommés.
    # 5. Un terme écrit avant son variant sur la même ligne porte sur les variants qui le suivent.
    # 6. Un en-tête de section seul sur sa ligne vaut jusqu'au suivant.
    # Sens « après » par défaut : regarder des deux côtés laisserait passer une permutation entre voisins.

    def docs_of(key: str) -> frozenset[str]:
        """Fiches citées qui portent un identifiant."""
        return frozenset(doc_id for ids, _, doc_id in keyed if key in ids)

    def significances(variant: list[str]) -> set[str]:
        """Significations actuelles des fiches d'un variant."""
        return {sig for key in variant for ids, sigs, _ in keyed if key in ids for sig in sigs}

    def reject(variant: list[str], said) -> None:
        """Rejette une signification non conforme à la fiche du variant."""
        raise GenerationRejectedError("significance_not_in_sources", [
            (f"signification non conforme à la fiche du variant {variant[0]} : {', '.join(said)} "
            f"(fiche : {', '.join(sorted(significances(variant))) or 'aucune'} ; phrase : {sentence.strip()})")])

    def check(variants: list[list[str]], group: list[str], *, every_term: bool) -> None:
        """Vérifie un bloc de termes contre des variants."""
        for variant in variants:
            if not significances(variant) & set(group):
                reject(variant, group)
        if every_term:
            for term in group:
                if not any(term in significances(v) for v in variants):
                    reject(variants[-1], [term])

    def pair(variants: list[list[str]], group: list[str]) -> None:
        """Applique un bloc de termes à une suite de variants, comptés par fiche."""
        cards: list[list] = []
        for variant in variants:
            docs = frozenset().union(*(docs_of(key) for key in variant))
            same = next((card for card in cards if card[0] & docs), None)
            if same is None:
                cards.append([docs, list(variant)])
            else:
                same[1].extend(variant)
        if rules.respectively.search(sentence) and len(group) >= 2 and len(group) == len(cards):
            for (_, variant), term in zip(cards, group):
                if term not in significances(variant):
                    reject(variant, [term])
            return
        check(variants, group, every_term=True)

    # Identifiants hors fiches citées : déjà traités par check_identifiers_cited.
    mentions = [(start, end, key) for start, end, key in _mentions(sentence, names) if docs_of(key)]
    if not mentions:
        return
    events = sorted([(start, end, "v", key) for start, end, key in mentions]
                    + [(pos, pos, "t", term) for pos, term in terms])
    # Bloc : [type "v"/"t", valeurs, positions de début, fin du dernier élément].
    blocks: list[list] = []
    for start, end, kind, value in events:
        # Une parenthèse ou « autres » entre deux termes ouvre un nouveau bloc.
        split = (kind == "t" and blocks and blocks[-1][0] == "t"
                 and rules.term_break.search(sentence[blocks[-1][2][-1]:start]))
        if not blocks or blocks[-1][0] != kind or split:
            blocks.append([kind, [], [], end])
        block = blocks[-1]
        block[3] = _term_end(sentence, start, rules) if kind == "t" else max(block[3], end)
        if kind == "t":
            block[1].append(value)
            block[2].append(start)
        elif block[1] and docs_of(value) & docs_of(block[1][-1][-1]):
            block[1][-1].append(value)
        else:
            block[1].append([value])
            block[2].append(start)
    header = blocks[0][1] if blocks[0][0] == "t" else None
    own: set[int] = set()  # variants (id()) ayant une signification propre
    others: dict[int, list[str]] = {}  # suite de variants -> bloc « d'autres … » qui la suit
    scopes: dict[int, list[list[str]]] = {}  # bloc de termes -> variants visés
    sections: set[int] = set()  # blocs de termes en-têtes de section
    for i, (kind, group, positions, end) in enumerate(blocks):
        if kind != "t":
            continue
        line_start = sentence.rfind("\n", 0, positions[0]) + 1
        line_end = sentence.find("\n", end)
        line_end = len(sentence) if line_end < 0 else line_end
        before, after = sentence[line_start:positions[0]], sentence[end:line_end]
        previous_run = blocks[i - 1] if i and blocks[i - 1][0] == "v" else None
        next_run = blocks[i + 1] if i + 1 < len(blocks) and blocks[i + 1][0] == "v" else None
        line_head = _LINE_PREFIX.fullmatch(before) is not None
        # Règle 5 : vise aussi les variants précédents, sauf en début de ligne, après un nom porteur ou s'ils sont déjà qualifiés.
        if next_run is not None and next_run[2][0] < line_end and (
                line_head or _FORWARD_GAP.fullmatch(sentence[end:next_run[2][0]])):
            targets = next_run[1]
            scopes[i] = targets
            pair(targets, group)
            forward_only = (previous_run is None or line_head
                            or rules.carrier_noun.search(sentence[previous_run[3]:positions[0]])
                            or all(id(v) in own for v in previous_run[1]))
            own |= {id(v) for v in targets}
            if forward_only:
                continue
        # Règle 6 : en-tête de section seul sur sa ligne, sans « : » avant lui.
        elif (i and next_run is not None and ":" not in before and _SECTION_TAIL.fullmatch(after)
              and _SECTION_NOUN.search(before)
              and not any(line_start <= start < line_end for start, _, _ in mentions)):
            sections.add(i)
            continue
        if i == 0:
            continue
        if blocks[i - 1][0] == "t":
            # Règle 4.
            previous = scopes.get(i - 1)
            if previous and not rules.others.search(sentence[blocks[i - 1][2][-1]:positions[0]]):
                scopes[i] = previous
                check(previous, group, every_term=True)
            continue
        _, variants, starts, last_end = blocks[i - 1]
        between = sentence[starts[-1]:positions[0]]
        if rules.others.search(sentence[last_end:positions[0]]):
            # Règle 3 : « X et d'autres variants pathogènes ».
            others[i - 1] = group
            continue
        # Parenthèse : ce seul variant, sauf terme au pluriel après une liste.
        if _INSIDE_PARENTHESIS.search(between) and not any(
                rules.plural_term.search(sentence[pos:_term_end(sentence, pos, rules)]) for pos in positions):
            variants = variants[-1:]
        scopes.setdefault(i, variants)
        own |= {id(v) for v in variants}
        pair(variants, group)
    previous_terms, governing_header = None, header
    for i, (kind, group, _, _) in enumerate(blocks):
        if kind == "t":
            previous_terms = group
            if i in sections:
                governing_header = group
            continue
        orphans = [v for v in group if id(v) not in own]
        governing = governing_header if governing_header is not None else others.get(i, previous_terms)
        if orphans and governing is not None:
            check(orphans, governing, every_term=False)


def check_significances(answer: str, cited: Sequence[RetrievedDocument], question: str = "",
                        language: Language = "fr") -> None:
    """Exige que chaque signification soit la signification actuelle d'un document cité, et de la fiche du variant visé."""
    rules = RULES[language]
    names = [name for d in cited if (name := _doc_name(d))]
    keyed = [(_doc_ids(d) | _VariantIds(vid=frozenset({_name_key(n)} if (n := _doc_name(d)) else ())),
              _current(d), d.doc_id) for d in cited]
    current: set[str] = set()
    for _ids, sigs, _doc_id in keyed:
        current |= sigs
    text = _normalize_variant_forms(_unmark(_clean(answer), quotes=False))
    off_table = rules.off_table.search(text) or rules.abbreviations.search(text)
    if off_table:
        raise GenerationRejectedError("significance_not_in_sources",
                                      [f"qualificatif hors table : {off_table.group()}"])
    text = _mask_disease_names(text, cited)
    text = _mask_question_phrases(text, question, rules)
    text = rules.neutral_phrases.sub(lambda m: " " * len(m.group()), text)
    previous_terms: list = []
    context: list[str] = []  # variants nommés par la dernière phrase qui en nomme
    for sentence in _SENTENCES.split(text):
        if previous_terms and rules.refutation.match(sentence):
            raise GenerationRejectedError(
                "significance_not_in_sources", [f"réfutation après un terme de signification : {sentence.strip()}"])
        sentence = _mask_truncated_list(sentence, rules)
        terms = _term_spans(sentence, rules)
        unsourced = {t for _, t in terms} - current
        if unsourced:
            raise GenerationRejectedError(
                "significance_not_in_sources",
                [f"terme absent des documents cités : {t} (phrase : {sentence.strip()})" for t in sorted(unsourced)])
        plain = _unmark(sentence.translate(_TYPOGRAPHY))
        named = [key for _s, _e, key in _mentions(plain, names) if any(key in ids for ids, _, _ in keyed)]
        if terms and named:
            _check_variant_pairing(plain, terms, keyed, names, rules)
        elif terms and context and not rules.anaphora_skip.search(sentence):
            _check_inherited(context, [t for _, t in terms], keyed, sentence)
        elif named and previous_terms and rules.same.search(sentence):
            _check_inherited(named, [t for _, t in previous_terms], keyed, sentence)
        previous_terms = terms
        if named:
            context = named
        elif not terms:
            context = []


# Entre phrases : des termes sans variant visent les variants de la phrase précédente (sauf « autres »…).
# Des variants sans terme mais avec « aussi », « également »… reprennent les termes précédents.
_ANAPHORA_SKIP = re.compile(r"\bautres?\b|\bplusieurs\b|\bcertain", re.IGNORECASE)
_SAME = re.compile(r"\b(?:aussi|[ée]galement|de\s+m[êe]me|idem|pareillement|l['’]\s*est)\b", re.IGNORECASE)


def _check_inherited(variants: list[str], said: list[str], keyed, sentence: str) -> None:
    """Vérifie des termes hérités d'une phrase voisine contre les fiches des variants visés."""
    def significances(key: str) -> set[str]:
        """Significations actuelles des fiches d'un identifiant."""
        return {sig for ids, sigs, _ in keyed if key in ids for sig in sigs}

    for key in variants:
        if not significances(key) & set(said):
            raise GenerationRejectedError("significance_not_in_sources", [
                (f"signification non conforme à la fiche du variant {key} (phrase voisine) : {', '.join(said)} "
                f"(fiche : {', '.join(sorted(significances(key))) or 'aucune'} ; phrase : {sentence.strip()})")])
    for term in said:
        if not any(term in significances(key) for key in variants):
            raise GenerationRejectedError("significance_not_in_sources", [
                (f"signification non conforme aux variants de la phrase voisine : {term} "
                f"(variants : {', '.join(variants)} ; phrase : {sentence.strip()})")])


# Marqueurs d'historique raconté, volontairement larges (faux positifs acceptés).
_HISTORY_NARRATION = re.compile(
    r"\b(?:auparavant|pr[ée]c[ée]demment|initialement|anciennement|ant[ée]rieur\w*|reclass\w*)"
    r"|\bjusqu['’]\s*(?:en|au|à|a)\s+\S*\s*(?:19|20)\d\d",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class _Rules:
    """Motifs qui dépendent de la langue de la réponse ; les motifs français sont ceux d'avant le 01/12/2026."""

    terms: list[tuple[str, re.Pattern]]
    negations: frozenset[str]
    negation_suffix: str | None
    sentence_negation: re.Pattern
    hedge: re.Pattern
    consequence_could: re.Pattern
    past: re.Pattern
    refutation: re.Pattern
    neutral_phrases: re.Pattern
    truncated_list: re.Pattern
    off_table: re.Pattern
    abbreviations: re.Pattern
    variant_carriers: re.Pattern
    respectively: re.Pattern
    others: re.Pattern
    term_break: re.Pattern
    carrier_noun: re.Pattern
    isolated_uncertain: re.Pattern
    plural_term: re.Pattern
    anaphora_skip: re.Pattern
    same: re.Pattern
    history_narration: re.Pattern


_FRENCH_RULES = _Rules(
    terms=_TERMS, negations=frozenset(_NEGATIONS), negation_suffix=None, sentence_negation=_SENTENCE_NEGATION,
    hedge=_SENTENCE_HEDGE, consequence_could=_CONSEQUENCE_COULD, past=_SENTENCE_PAST, refutation=_REFUTATION,
    neutral_phrases=_NEUTRAL_PHRASES, truncated_list=_TRUNCATED_LIST, off_table=_OFF_TABLE,
    abbreviations=_ABBREVIATIONS, variant_carriers=_VARIANT_CARRIERS, respectively=_RESPECTIVELY, others=_OTHERS,
    term_break=_TERM_BREAK, carrier_noun=_CARRIER_NOUN, isolated_uncertain=_INCERTAIN, plural_term=_PLURAL_TERM,
    anaphora_skip=_ANAPHORA_SKIP, same=_SAME, history_narration=_HISTORY_NARRATION,
)

# Anglais : mêmes garde-fous, volontairement larges (dans le doute, la réponse est retenue, jamais livrée fausse).
# « May » suivi d'un chiffre est une date (« Last evaluated: May 07, 2026 »), pas une atténuation.
_ENGLISH_RULES = _Rules(
    # « conflicting interpretations » : forme libre du libellé ClinVar, ajoutée après les libellés exacts.
    terms=[*_TERMS, ("interprétations contradictoires", re.compile(
        r"\bconflicting\s+(?:\S+\s+){0,2}?(?:classifications?|interpretations?)\b", re.IGNORECASE))],
    negations=frozenset({"not", "no", "never", "neither", "nor", "none", "without", "cannot", "nothing"}),
    negation_suffix="n't",
    sentence_negation=re.compile(
        r"\b(?:not|no|never|none|neither|nor|without|cannot|nothing)\b|n't\b|\bunlikely\b|\bruled\s+out\b"
        r"|\bexclud\w*|\bincorrect\w*|\bfalse\w*|\bwrong\w*|\bcontrary\b|\brefut\w*|\bdisput\w*|\bquestionab\w*"
        r"|\bdoubt\w*|\berror\w*|\berroneous\w*|\bobsolete\b|\boutdated\b|\bformer(?:ly)?\b",
        re.IGNORECASE),
    hedge=re.compile(
        r"\b(?:potentially|possibly|perhaps|maybe|presumably|supposedly|apparently|probably|highly|weakly"
        r"|rather|might|could|would)\b|\bmay\b(?!\s+\d)|\bsuspect\w*|\bseem\w*|\bappear\w*|\ba\s+priori\b",
        re.IGNORECASE),
    consequence_could=re.compile(
        r"\b(?:could|may|might)\s+(?:increase|raise|favou?r|cause|lead|contribute|explain|predispose)\w*",
        re.IGNORECASE),
    past=re.compile(
        r"\b(?:was|were)\s+(?:(?:previously|formerly|once|initially|originally)\s+)?(?:classified|considered"
        r"|reported|interpreted|labell?ed|listed|categori[sz]ed|deemed)\b|\bused\s+to\b|\bformerly\b|\bpreviously\b",
        re.IGNORECASE),
    refutation=re.compile(
        r"^\W*(?:(?:absolutely|completely|totally|that\s+is|it\s+is)\s+)?"
        r"(?:no|not\s+at\s+all|not\s+really|false|untrue|incorrect\w*|wrong|inaccurate\w*|erroneous\w*)\W*$",
        re.IGNORECASE),
    neutral_phrases=re.compile(
        r"\bno\s+conflicts?(?:\s+of\s+interpretations?)?\b|\bno\s+assertion\s+criteria\s+provided\b"
        r"|\bno\s+classification\s+for\s+the\s+single\s+variant\b"
        r"|\bclinvar\s+does\s+not\s+document\s+(?:any\s+)?phenotypes?\s+for\s+this\s+variant\b"
        r"|\bnon[- ]spherocytic\b"
        r"|\bwithout\s+(?:mention|specification)\s+of\s+(?:an?\s+|the\s+)?"
        r"(?:syndromes?|diseases?|conditions?|phenotypes?|disorders?|subtypes?)\b",
        re.IGNORECASE),
    truncated_list=re.compile(r"\bother\s+variants?\s+not\s+listed\s+here\b(?!\s+(?:as|like))", re.IGNORECASE),
    off_table=re.compile(
        r"\bVUS\b|\bdeleterious\b|\bneutral\b|\bundetermined\b|\bindeterminate\b|\bunknown\s+significance\b"
        r"|\bharmless\b|\binnocuous\b|\bbeneficial\b|\bprobably\b|\bat\s+risk\b"
        r"|\bclass\s+(?:ACMG\s+)?(?:[1-5]|IV|V)\b|\bclassified\s+(?:as\s+)?(?:class\s+)?(?:[1-5]|IV|V)\b",
        re.IGNORECASE),
    abbreviations=re.compile(
        r"(?<![\w./-])(?:P/LP|LP/P|B/LB|LB/B|LP|LB)(?![\w/-])"
        r"|(?:\b(?:classified|categori[sz]ed|is|are)|:)\s+(?:as\s+)?[PB](?![\w/-]|\.\w)"
        r"|\(\s*[PB]\s*\)"
        r"|(?i:\bclassified\s+(?:as\s+)?[pb])(?![\w/-]|\.\w)"),
    variant_carriers=re.compile(
        r"^(?:variant\w*|mutation\w*|allele\w*|form\w*|change\w*|alteration\w*|substitution\w*|deletion\w*"
        r"|insertion\w*|duplication\w*|class\w*|categori\w*|consider\w*|judged|deemed|recogni\w*|significance"
        r"|status|interpret\w*|is|are|be|as|and|or|very|more|less)$", re.IGNORECASE),
    respectively=re.compile(r"\brespectively\b", re.IGNORECASE),
    others=re.compile(r"\bothers?\b", re.IGNORECASE),
    term_break=re.compile(r"[()\[\]]|\bothers?\b", re.IGNORECASE),
    carrier_noun=re.compile(
        r"\b(?:variant|mutation|allele|substitution|deletion|duplication|insertion)s?\s*$", re.IGNORECASE),
    isolated_uncertain=re.compile(r"\buncertain\w*", re.IGNORECASE),
    # Un adjectif anglais ne s'accorde pas : jamais de pluriel qui étende une parenthèse à toute une liste.
    plural_term=re.compile(r"(?!)"),
    anaphora_skip=re.compile(r"\bothers?\b|\bseveral\b|\bsome\b|\bcertain\b", re.IGNORECASE),
    same=re.compile(r"\b(?:also|likewise|similarly|too)\b|\bas\s+well\b|\bthe\s+same\b", re.IGNORECASE),
    history_narration=re.compile(
        r"\b(?:previously|formerly|initially|originally|earlier|reclassif\w*)\b|\buntil\s+\S*\s*(?:19|20)\d\d",
        re.IGNORECASE),
)

RULES: dict[Language, _Rules] = {"fr": _FRENCH_RULES, "en": _ENGLISH_RULES}


def check_no_history_narration(answer: str, language: Language = "fr") -> None:
    """Rejette une réponse qui raconte l'historique de classification (restitué par le code)."""
    match = RULES[language].history_narration.search(_clean(answer))
    if match:
        raise GenerationRejectedError("history_narrated", [f"marqueur d'historique : {match.group()}"])


# Mode de transmission cité dans la réponse → mot qui doit figurer dans un document cité (texte Gold, en anglais).
_INHERITANCE_TERMS: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"\bautosom\w*", re.IGNORECASE), "autosomal"),
    (re.compile(r"\bdominan\w*", re.IGNORECASE), "dominant"),
    (re.compile(r"\br[ée]cessi\w*", re.IGNORECASE), "recessive"),
    (re.compile(r"\bli[ée]e?s?\s+(?:à|a)\s+l['’]\s*X\b|\bX[- ]linked\b", re.IGNORECASE), "x-linked"),
    (re.compile(r"\bmitochondri\w*", re.IGNORECASE), "mitochondrial"),
)
# Case de gabarit non remplie : « OMIM ? », « <date> ».
_UNFILLED_SLOT = re.compile(r"<[^<>\n]{1,60}>|\b(?:OMIM|MedGen|Orphanet|dbSNP|NM_)\s*\?", re.IGNORECASE)
# « et N autres » laissé tel quel quand le document ne donne pas le nombre.
_UNFILLED_COUNT = re.compile(r"\b(?:et|and)\s+N\s+(autres|others|more)\b")
_COUNT_WITHOUT_NUMBER = {"autres": "et d'autres", "others": "and others", "more": "and more"}


def check_inheritance(answer: str, cited: Sequence[RetrievedDocument], question: str = "") -> None:
    """Rejette un mode de transmission absent des documents cités et de la question (le modèle le prête à tort)."""
    sources = " ".join(d.text for d in cited).lower()
    text, asked = _clean(answer), _clean(question)
    missing = sorted({key for pattern, key in _INHERITANCE_TERMS
                      if pattern.search(text) and key not in sources and not pattern.search(asked)})
    if missing:
        raise GenerationRejectedError("inheritance_not_in_sources", missing)


def check_no_unfilled_slot(answer: str) -> None:
    """Rejette une réponse qui laisse une case du gabarit vide ou devinée (« OMIM ? »)."""
    match = _UNFILLED_SLOT.search(_clean(answer))
    if match:
        raise GenerationRejectedError("unfilled_slot", [match.group()])


def fill_unknown_counts(answer: str) -> str:
    """Remplace « et N autres » par « et d'autres » : le nombre manquait au document, rien n'est inventé."""
    return _UNFILLED_COUNT.sub(lambda m: _COUNT_WITHOUT_NUMBER[m.group(1)], answer)


# Ligne de liste du gabarit → ligne de la fiche qui la nourrit.
_LIST_FIELDS = {"maladies associées": "Associated conditions", "associated diseases": "Associated conditions",
                "phénotypes": "Related phenotypes (HPO)", "phenotypes": "Related phenotypes (HPO)"}
_LIST_LINE = re.compile(
    r"^(?P<head>[\s*_]*(?P<label>Maladies associées|Associated diseases|Phénotypes|Phenotypes)[\s*_]*:\s*)"
    r"(?P<items>.+?)\s*;?\s*\b(?P<word>et|and)\s+(?P<n>\d+)\s+(?P<rest>autres?|others?|more)\b"
    r"(?P<see>[ \t]*\((?:voir|see)\b[^()\n]*\))?",
    re.IGNORECASE | re.MULTILINE)
# Dernier élément d'une liste de fiche tronquée par silver_to_gold_rag.format_list.
_SOURCE_REMAINDER = re.compile(r"^and (\d+) more$")


def _record_list_size(d: RetrievedDocument, field: str) -> int | None:
    """Renvoie la taille complète d'une liste de fiche (éléments écrits + « and N more »), ou None si absente."""
    match = re.search(rf"^{re.escape(field)}:\s*(.+)$", d.text, re.MULTILINE)
    if not match:
        return None
    items = [item for item in match.group(1).rstrip(".").split("; ") if item]
    more = _SOURCE_REMAINDER.match(items[-1]) if items else None
    return len(items) - 1 + int(more.group(1)) if more else len(items)


def _remainder(match: re.Match, size: int) -> str:
    """Réécrit une ligne de liste avec le reste juste : taille de la fiche moins les éléments affichés."""
    head, items, french = match.group("head"), match.group("items").rstrip(), match.group("word").lower() == "et"
    see = match.group("see") or ""
    if ";" not in items and "," in items:
        # Séparateur virgule : les noms de maladie en contiennent, le nombre affiché est incertain.
        return f"{head}{items} {_COUNT_WITHOUT_NUMBER['autres' if french else 'others']}{see}"
    left = size - len([item for item in items.split(";") if item.strip()])
    if left <= 0:
        return f"{head}{items}"
    if french:
        return f"{head}{items} ; et {left} {'autre' if left == 1 else 'autres'}{see}"
    noun = "more" if match.group("rest").lower() == "more" else "other" if left == 1 else "others"
    return f"{head}{items}; and {left} {noun}{see}"


def fix_list_counts(answer: str, cited: Sequence[RetrievedDocument]) -> str:
    """Recalcule « et N autres » sur la fiche citée : le modèle recopie le reste de la fiche sans compter ce qu'il coupe."""

    def replace(match: re.Match) -> str:
        """Corrige une ligne si une seule fiche citée porte cette liste (sinon la ligne et sa fiche ne s'apparient pas)."""
        field = _LIST_FIELDS[match.group("label").lower()]
        sizes = [size for d in cited if (size := _record_list_size(d, field)) is not None]
        return _remainder(match, sizes[0]) if len(sizes) == 1 else match.group()

    return _LIST_LINE.sub(replace, answer)


# Absence imposée par la règle 4 du prompt : fausse quand chaque fiche citée porte la liste.
_ABSENCE_CLAIMS = (
    (re.compile(r"\bne\s+documente\s+pas\s+de\s+ph[ée]notypes?\b|\baucun\s+ph[ée]notype"
                r"|\bdoes\s+not\s+document\s+any\s+phenotypes?\b|\bno\s+phenotypes?\b", re.IGNORECASE),
     "Related phenotypes (HPO)", "phénotypes"),
    (re.compile(r"\bne\s+documente\s+pas\s+de\s+maladies?\b|\baucune\s+maladie"
                r"|\bdoes\s+not\s+document\s+any\s+(?:diseases?|conditions?)\b|\bno\s+associated\s+"
                r"(?:diseases?|conditions?)\b", re.IGNORECASE),
     "Associated conditions", "maladies"),
)


def check_absence_claims(answer: str, cited: Sequence[RetrievedDocument]) -> None:
    """Rejette une absence affirmée (« aucun phénotype ») quand toutes les fiches citées portent cette liste."""
    text = _clean(answer)
    false_claims = [label for pattern, field, label in _ABSENCE_CLAIMS
                    if cited and pattern.search(text) and all(f"\n{field}:" in f"\n{d.text}" for d in cited)]
    if false_claims:
        raise GenerationRejectedError("absence_not_in_sources", false_claims)


def check_not_empty(text: str) -> None:
    """Rejette une réponse vide."""
    if not text.strip():
        raise GenerationRejectedError("empty_answer")


def verify_answer(text: str, documents: Sequence[RetrievedDocument], citations: Sequence[str],
                  status: str, question: str = "", language: Language = "fr") -> None:
    """Applique toute la chaîne de contrôles, partagée par la génération et le diagnostic hors ligne."""
    check_not_empty(text)
    if status == "not_in_sources":
        check_identifiers(text, [], status=status)
        check_no_history_narration(text, language)
        check_significances(text, [], question, language)
        return
    by_id = {d.doc_id: d for d in documents}
    check_citations(citations, documents, status)
    check_document_labels(text, documents)
    check_identifiers(text, documents, status=status)
    cited = [by_id[c] for c in citations]
    check_identifiers_cited(text, cited)
    check_no_unfilled_slot(text)
    check_absence_claims(text, cited)
    check_inheritance(text, cited, question)
    check_no_history_narration(text, language)
    check_significances(text, cited, question, language)


def explain_rejection(text: str, documents: Sequence[RetrievedDocument], citations: Sequence[str],
                      status: str, question: str = "", language: Language = "fr") -> dict | None:
    """Renvoie le motif de rejet d'une réponse ({"reason", "detail"}), ou None si elle passe."""
    try:
        verify_answer(text, documents, citations, status, question, language)
    except GenerationRejectedError as exc:
        return {"reason": str(exc), "detail": list(exc.detail)}
    return None
