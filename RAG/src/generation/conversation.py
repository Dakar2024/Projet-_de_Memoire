"""Messages de conversation (salutation, remerciement, questions sur Genomica) : reconnus sans LLM, avant la recherche."""
from __future__ import annotations

import re
from typing import Literal

from RAG.src.generation.scope import normalize
from RAG.src.retrieval.identifiers import extract_identifiers

Topic = Literal["greeting", "thanks", "about", "sources", "author", "unclear", "vague"]

_PUNCTUATION = re.compile(r"[?!.,;:¿¡«»\"()]+")
# Ce qui désigne l'outil lui-même : une question sur les sources « de ClinVar » ne parle pas de Genomica.
_TOOL = r"(?:genomica|\btu\b|\btes\b|\bvous\b|\bvos\b|\btoi\b|\byou\b|\byour\b|outil|tool|\bapp|chatbot|assistant|s'appuie|relies)"
_GREETING = r"^(?:bonjour|bonsoir|salut|coucou|hello|hi|hey|good (?:morning|afternoon|evening))(?: genomica)?$"
_THANKS = r"^(?:merci(?: beaucoup| bien)?|thanks?(?: you)?(?: very much| a lot)?|thx)(?: genomica)?$"
# Toutes les façons de demander ce que fait l'outil reçoivent la même présentation : message entier exigé,
# sauf « démo » et « capacités » adressés à l'outil, qui ne désignent jamais une donnée génomique.
_ABOUT = "|".join((
    r"(?:^|\b)(?:c'est quoi|qu'est-ce que|what is|what's|a quoi sert|sert a quoi|presente|explique|explain)\b.*genomica",
    r"genomica\b.*\b(?:sert a quoi|fait quoi|does)\b",
    r"^(?:que|qu')\s*(?:sais|peux|savez|pouvez)[- ](?:tu|vous) faire$",
    r"^qu'est[- ]ce que (?:tu|vous) (?:sais|peux|savez|pouvez|fais|faites)(?: faire)?$",
    r"^(?:tu|vous) (?:sais|peux|savez|pouvez) faire quoi$",
    r"^(?:tu fais|vous faites) quoi$",
    r"^(?:qui es[- ]tu|qui etes[- ]vous|a quoi sers[- ]tu|a quoi servez[- ]vous|presente[- ]toi|presentez[- ]vous)$",
    r"^(?:aide|help|help me|aide[- ]moi|aidez[- ]moi|j'ai besoin d'aide)$",
    r"^(?:tu (?:ne )?m'aides? pas|(?:tu peux|peux[- ]tu|vous pouvez|pouvez[- ]vous) m'aider)$",
    (r"^comment (?:ca marche|ca fonctionne|tu fonctionnes|fonctionnes[- ]tu|t'utiliser|utiliser genomica"
     r"|(?:je |on )?(?:fais|fait|m'en sers|s'en sert))$"),
    r"\b(?:demo|demonstration)s?\b",
    r"(?=.*" + _TOOL + r").*\b(?:capacites|fonctionnalites|possibilites|capabilities|features)\b",
    (r"^(?:what can you do(?: for me)?|what do you do|who are you|how does (?:it|this|genomica) work"
     r"|how do i use (?:it|this|genomica)|can you help(?: me)?|show me (?:a demo|what you can do))$"),
))
# Réaction sans question (« bof », « ok ») ou suite de touches : aucune recherche n'a de sens.
_REACTION = (r"^(?:bof|ok|okay|ok d'accord|d'accord|dac|mouais|ouais|oui|non|bah|ben|bon|bref|hmm+|hum+|euh+|heu+"
             r"|ah+|oh+|pff+|lol|mdr|cool|super|nul|yes|no|nope|yep|meh|hm+|so|well)$")
# Sans chiffre : une séquence d'ADN (« insAAAA ») ou un identifiant n'est jamais pris pour du bruit.
_GIBBERISH = r"^(?!.*\d)(?:.*([a-z])\1{3,}.*|[^\saeiouy']{6,})$"
# Demande d'information sans objet (« donne-moi une info sur ClinVar ») : on demande de préciser plutôt que
# de renvoyer le document le moins éloigné, sans rapport avec un besoin.
_VAGUE = (
    r"^(?:(?:donne|donnez|dis|dites|montre|montrez|cite|citez|trouve|trouvez|propose|proposez|apprends|apprenez)"
    r"(?:[- ]?(?:moi|nous))? )?(?:une?|des|quelques?|n'importe quel(?:le)?s?) (?:petite?s? )?"
    r"(?:info|infos|information|informations|chose|choses|exemple|exemples|donnee|donnees|variant|variants"
    r"|fiche|fiches)(?: (?:de|d'un|d'une) (?:variants?|genes?|maladies?))?(?: au hasard| interessante?s?| importante?s?)?"
    r"(?: (?:qui se trouve(?:nt)?|qui (?:est|sont)|disponibles?|que tu (?:as|connais)|presente?s?))?"
    r"(?: (?:sur|dans|de|du|en) (?:clinvar|genomica|ncbi|ta base(?: de donnees)?|tes (?:sources|donnees)"
    r"|la base(?: de donnees)?))?$"
    r"|^(?:give|show|tell|find)(?: me)? (?:an?|some|any) (?:piece of )?"
    r"(?:info|information|thing|things|example|examples|data|variant|variants|record|records)"
    r"(?: (?:from|in|on|about) (?:clinvar|genomica|your (?:data|database|sources)))?$"
)
# Examinées dans cet ordre : « qui a développé Genomica » ne doit pas tomber dans la présentation générale.
_TOPICS: tuple[tuple[Topic, re.Pattern[str]], ...] = (
    ("greeting", re.compile(_GREETING)),
    ("thanks", re.compile(_THANKS)),
    ("author", re.compile(r"\b(?:qui|who)\b.*\b(?:developpe|cree|concu|realise|fait|built|made|created|developed|"
                          r"designed)\b.*" + _TOOL)),
    ("sources", re.compile(r"(?=.*" + _TOOL + r").*\b(?:sources?|bases? de donnees|databases?)\b")),
    ("about", re.compile(_ABOUT)),
    ("vague", re.compile(_VAGUE)),
    ("unclear", re.compile(_REACTION + "|" + _GIBBERISH)),
)


# Salutation, remerciement et message incompris doivent être le message entier ; les autres sujets tolèrent
# un « bonjour » en tête.
_WHOLE_MESSAGE: frozenset[Topic] = frozenset({"greeting", "thanks", "unclear"})
_OPENING_GREETING = re.compile(r"^(?:bonjour|bonsoir|salut|hello|hi|hey) (?=\S)")


def detect_conversation(message: str) -> Topic | None:
    """Renvoie le sujet d'un message de conversation, ou None dès qu'il nomme un gène ou un variant."""
    ids = extract_identifiers(message)
    if ids.genes or ids.has_variant_identifier or ids.out_of_panel:
        return None
    whole = " ".join(_PUNCTUATION.sub(" ", normalize(message)).split())
    if not whole:
        # Ponctuation seule (« ??? ») : rien à chercher.
        return "unclear"
    without_greeting = _OPENING_GREETING.sub("", whole)
    for topic, pattern in _TOPICS:
        if pattern.search(whole if topic in _WHOLE_MESSAGE else without_greeting):
            return topic
    return None
