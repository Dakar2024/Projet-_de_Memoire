import pytest

from RAG.src.generation import messages
from RAG.src.generation.conversation import detect_conversation
from RAG.src.generation.pipeline import answer_question


@pytest.mark.parametrize("message,topic", [
    ("bonjour", "greeting"),
    ("Bonjour genomica", "greeting"),
    ("Salut !", "greeting"),
    ("hello ?", "greeting"),
    ("Good morning", "greeting"),
    ("merci", "thanks"),
    ("Merci beaucoup !", "thanks"),
    ("thank you", "thanks"),
    ("C'est quoi Genomica ?", "about"),
    ("Genomica sert à quoi ?", "about"),
    ("Que sais-tu faire ?", "about"),
    ("Qui es-tu ?", "about"),
    ("What is Genomica?", "about"),
    ("What can you do?", "about"),
    ("Quelles sources utilises-tu ?", "sources"),
    ("Sur combien de sources Genomica s'appuie ?", "sources"),
    ("Quelles sont tes sources ?", "sources"),
    ("Which data sources do you use?", "sources"),
    ("Qui a développé Genomica ?", "author"),
    ("Bonjour, qui a créé cet outil ?", "author"),
    ("Who built this tool?", "author"),
])
def test_conversation_messages_are_recognised(message, topic):
    assert detect_conversation(message) == topic


@pytest.mark.parametrize("message", [
    "Bonjour, BRCA2 c.5946del est-il pathogène ?",
    "Merci, et pour BRCA1 c.5266dup ?",
    "Quelles sources citent TP53 R175H ?",
    "Qui a soumis PALB2 c.1592del ?",
    "c'est l'adn",
    "2+2=",
    "q ?",
    "HBB",
])
def test_a_genomic_question_is_never_taken_for_conversation(message):
    assert detect_conversation(message) is None


def test_conversation_answers_without_search_nor_llm():
    def fail(*_):
        raise AssertionError("ni recherche ni génération pour une salutation")

    out = answer_question("Bonjour !", search=fail, generate=fail, language="fr")

    assert out.answer.status == "conversational"
    assert out.answer.answer == messages.conversation("greeting", "fr")
    assert out.answer.sources == () and out.answer.from_llm is False
    assert out.search.documents == ()


def test_conversation_answer_follows_the_language():
    def fail(*_):
        raise AssertionError("ni recherche ni génération pour une salutation")

    out = answer_question("Hello", search=fail, generate=fail, language="en")
    assert out.answer.answer == messages.conversation("greeting", "en")


def test_every_topic_has_a_message_in_both_languages():
    for topic in ("greeting", "thanks", "about", "sources", "author", "unclear", "vague"):
        assert messages.conversation(topic, "fr") and messages.conversation(topic, "en")


def test_sources_answer_names_the_five_sources():
    text = messages.conversation("sources", "fr")
    assert all(name in text for name in ("ClinVar", "NCBI Gene", "RefSeq", "MedGen", "HPO"))


# Formulations relevées lors d'un test utilisateur (décembre 2026) : la même intention, la même réponse.
@pytest.mark.parametrize("message", [
    "que sais tu faire ?",
    "tu sais faire quoi",
    "Que pouvez-vous faire ?",
    "Qu'est-ce que tu sais faire ?",
    "fait moi une petite démonstration de tes capacités ?",
    "je te demande de me faire une démo de ce que tu sais faire",
    "tu ne m'aides pas ?",
    "Bonjour, tu peux m'aider ?",
    "comment ça marche ?",
    "Aide",
    "show me what you can do",
])
def test_every_way_of_asking_what_genomica_does_gets_the_same_answer(message):
    assert detect_conversation(message) == "about"


@pytest.mark.parametrize("message", ["bof", "Ok", "uhuhjkkkkkkkkkkkkkkkkk", "jkjkjkjk", "???", "mdr"])
def test_a_message_without_a_question_is_unclear(message):
    assert detect_conversation(message) == "unclear"


@pytest.mark.parametrize("message", [
    "donne moi une info qui se trouve sur clinvar",
    "Donne-moi un exemple de variant",
    "une information au hasard",
    "Give me an example",
])
def test_a_request_without_an_object_asks_for_details(message):
    assert detect_conversation(message) == "vague"


@pytest.mark.parametrize("message", [
    "Donne-moi un exemple de variant pathogène de BRCA1",
    "donne moi des infos sur la drépanocytose",
    "Qu'est-ce que la drépanocytose ?",
    "Que code le gène BRCA1 ?",
    "dbsnp",
    "c.5266_5267insAAAA",
    "Variants pathogènes responsables d'une anémie héréditaire",
])
def test_a_question_with_a_subject_still_goes_to_the_search(message):
    assert detect_conversation(message) is None


@pytest.mark.parametrize("topic", ["unclear", "vague"])
def test_unclear_and_vague_answers_offer_examples_in_both_languages(topic):
    assert "BRCA2 c.5946del" in messages.conversation(topic, "fr")
    assert "BRCA2 c.5946del" in messages.conversation(topic, "en")


def test_vague_answer_lists_the_covered_genes():
    assert "PALB2" in messages.conversation("vague", "fr") and "HBB" in messages.conversation("vague", "en")
