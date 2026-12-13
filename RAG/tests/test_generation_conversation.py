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
    for topic in ("greeting", "thanks", "about", "sources", "author"):
        assert messages.conversation(topic, "fr") and messages.conversation(topic, "en")


def test_sources_answer_names_the_five_sources():
    text = messages.conversation("sources", "fr")
    assert all(name in text for name in ("ClinVar", "NCBI Gene", "RefSeq", "MedGen", "HPO"))
