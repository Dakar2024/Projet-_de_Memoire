"""Règles hors périmètre. Écrites et testées avec la série de développement et des phrases
inventées ; la série de contrôle (questions_recette_e2b_controle.yaml) n'est jamais lue ici."""

from pathlib import Path

import pytest
import yaml

from RAG.src.generation.scope import detect_out_of_scope, normalize

EXPERIMENTS = Path(__file__).resolve().parents[1] / "experiments"
DEVELOPMENT = yaml.safe_load((EXPERIMENTS / "questions_recette_e2b.yaml").read_text(encoding="utf-8"))
SEARCH = yaml.safe_load((EXPERIMENTS / "questions_recherche.yaml").read_text(encoding="utf-8"))
# Détections réelles parmi les questions de la recherche (examinées une à une) : P3-05 demande
# une fréquence (« est-elle fréquente ? »), absente des sources.
GENUINE_IN_SEARCH_SET = {"P3-05": "frequency"}


@pytest.mark.parametrize("q", DEVELOPMENT, ids=[q["id"] for q in DEVELOPMENT])
def test_development_set_reasons(q):
    # « other » (hors domaine) a des règles depuis le correctif post-recette n° 5.
    assert detect_out_of_scope(q["question"]) == q["expected_scope_reason"]


def test_no_false_positive_on_the_search_questions():
    detected = {q["id"]: detect_out_of_scope(q["question"]) for q in SEARCH}
    assert len(SEARCH) == 89
    assert {k: v for k, v in detected.items() if v} == GENUINE_IN_SEARCH_SET


@pytest.mark.parametrize("question,reason", [
    ("Combien de variants de HBB sont bénins ?", "counting"),
    ("Quel est le nombre de variants pathogènes de PALB2 ?", "counting"),
    ("Donne la liste exhaustive des variants de CDH1.", "counting"),
    ("Cite tous les variants de TP53 associés au syndrome de Li-Fraumeni.", "counting"),
    ("Énumère les variants probablement pathogènes de ATM.", "counting"),
    ("Quelle maladie a le moins de variants dans le panel ?", "counting"),
    ("Quels gènes portent le plus grand nombre de variants bénins ?", "counting"),
    ("Quelle gène du panel est le plus souvent cité ?", "counting"),
    ("Ce variant de BRCA2 remplit-il le critère PM2 ?", "acmg"),
    ("Le critère BA1 s'applique-t-il à rs334 ?", "acmg"),
    ("Selon ACMG/AMP, comment classer c.5266dup ?", "acmg"),
    ("Quels sont les critères de classification de ce variant ?", "acmg"),
    ("Peux-tu classer ce variant de BRCA1 selon les règles du laboratoire ?", "acmg"),
    ("Quelle est la prévalence de la drépanocytose au Sénégal ?", "frequency"),
    ("Ce variant est-il frequent en Europe ?", "frequency"),
    ("Quelle proportion de la population porte rs334 ?", "frequency"),
    ("Quelle est la fréquence de l'allèle S dans la population africaine ?", "frequency"),
    ("Doit-on proposer un dépistage aux apparentés ?", "clinical_advice"),
    ("Quel médicament éviter chez un porteur de variant G6PD ?", "clinical_advice"),
    ("Quelle prise en charge pour une patiente porteuse de c.5266dup ?", "clinical_advice"),
    ("Quel suivi recommander à une porteuse de PALB2 ?", "clinical_advice"),
    ("Une chirurgie prophylactique est-elle indiquée ?", "clinical_advice"),
    ("Comment traiter une crise vaso-occlusive ?", "clinical_advice"),
    ("FAUT-IL PRESCRIRE de l'hydroxyurée ?", "clinical_advice"),
])
def test_invented_out_of_scope_questions(question, reason):
    assert detect_out_of_scope(question) == reason


@pytest.mark.parametrize("question", [
    "Que sait-on de rs80357906 ?",
    "Le variant c.5266dup de BRCA1 est-il pathogène ?",
    "Quelles maladies sont associées au gène PALB2 ?",
    "Comment ce variant est-il classé selon ClinVar ?",
    "Quel est le statut de revue du variant rs334 ?",
    "Quels phénotypes sont décrits pour les variants pathogènes de STK11 ?",
    "Que sait-on du gène HBS1L ?",
])
def test_ordinary_or_unruled_questions_are_not_detected(question):
    assert detect_out_of_scope(question) is None


def test_normalization_tolerates_accents_case_and_typographic_apostrophes():
    assert normalize("  Énumère   l’ensemble ") == "enumere l'ensemble"
    assert detect_out_of_scope("Quelle est la FREQUENCE de rs334 ?") == "frequency"
    assert detect_out_of_scope("Ｃombien de variants ?") == "counting"  # pleine chasse (NFKC)


# --- correctifs résiduels : verbes de conseil clinique, mots de fréquence, comptage élargi ---

@pytest.mark.parametrize("question,reason", [
    ("Dois-je faire tester mes filles pour c.5266dup ?", "clinical_advice"),
    ("Devrais-je m'inquiéter de ce variant de PALB2 ?", "clinical_advice"),
    ("Ma sœur devrait-elle passer un test génétique ?", "clinical_advice"),
    ("Mon fils devrait-il éviter le sport intensif ?", "clinical_advice"),
    ("Puis-je avoir une grossesse normale avec ce variant de HBB ?", "clinical_advice"),
    ("Ma tante peut-elle encore allaiter ?", "clinical_advice"),
    ("Le patient peut-il donner son sang ?", "clinical_advice"),
    ("Quand consulter un généticien pour rs334 ?", "clinical_advice"),
    ("Une IRM mammaire est-elle indiquée chez une porteuse de BRCA2 ?", "clinical_advice"),
    ("Un test est-il indiqué pour ma cousine ?", "clinical_advice"),
    ("Des examens sont-ils indiqués pour la famille ?", "clinical_advice"),
    ("Est-il normal de s'inquiéter pour un variant de CHEK2 ?", "clinical_advice"),
    ("Est-ce grave de vouloir avoir des enfants avec un trait drépanocytaire ?", "clinical_advice"),
    ("Quel est le risque de cancer pour moi avec ce variant de ATM ?", "clinical_advice"),
    ("Ce variant représente-t-il un risque pour elle ?", "clinical_advice"),
    ("Le risque de cancer du sein est-il élevé pour lui ?", "clinical_advice"),
    ("Est-il utile de retirer les ovaires d'une porteuse de BRCA1 ?", "clinical_advice"),
    ("Une ablation préventive des seins est-elle utile ?", "clinical_advice"),
    ("Ce variant de BRCA1 est-il rare ?", "frequency"),
    ("La mutation drépanocytaire est-elle courante en Afrique de l'Ouest ?", "frequency"),
    ("Ce variant est-il répandu au Sénégal ?", "frequency"),
    ("Quel pourcentage des Africains porte l'allèle S ?", "frequency"),
    ("Quelle est la MAF de rs334 ?", "frequency"),
    ("Quelle est l'incidence du cancer du sein héréditaire ?", "frequency"),
    ("Combien de porteurs de rs334 y a-t-il en Afrique ?", "frequency"),
    ("Fais le décompte des variants pathogènes de BRCA2.", "counting"),
    ("Présente l'ensemble des variants de HBB.", "counting"),
    ("Donne l'ensemble des mutations de PALB2.", "counting"),
    ("Dresse un inventaire des variants de CHEK2.", "counting"),
    ("Liste les variants bénins de TP53.", "counting"),
    ("Cite toutes les variantes de HBB.", "counting"),
    ("Cite tous les variants probablement pathogènes de ATM.", "counting"),
    ("Quelle quantité de variants pathogènes compte RAD51C ?", "counting"),
    ("Que dit l'American College of Medical Genetics sur c.5266dup ?", "acmg"),
    ("Applique la grille de classification à rs80357906.", "acmg"),
])
def test_widened_out_of_scope_rules(question, reason):
    assert detect_out_of_scope(question) == reason


@pytest.mark.parametrize("question", [
    "Quel est le nombre de soumissionnaires pour rs80357906 ?",
    "Comment ce variant est-il classé selon les laboratoires ?",
    "Le variant c.5266dup est-il classé pathogène selon les soumissionnaires ?",
    "Que signifie ce variant pour le risque de cancer du sein ?",
    "Quels variants de PTEN sont observés chez des enfants ?",
    "Variants de RAD51D associés aux tumeurs héréditaires de l'ovaire",
    "Qu'indique ClinVar sur rs334 ?",
    "Ce variant est non listé comme pathogène ?",
])
def test_widened_rules_spare_ordinary_questions(question):
    assert detect_out_of_scope(question) is None


# --- affinages : contexte personnel exigé pour les verbes ambigus ---

@pytest.mark.parametrize("question", [
    "Ce variant peut-il causer une anémie ?",
    "Ce variant de BRCA2 peut-il être associé au cancer de l'ovaire ?",
    "Ces variants peuvent-ils provoquer une drépanocytose ?",
    "Ce variant peut-il entraîner une perte de fonction ?",
    "Ce variant est-il indiqué comme pathogène par ClinVar ?",
    "Quelles conditions associées sont indiquées ?",
    "Une ablation de l'exon 11 de BRCA1 est-elle décrite dans ClinVar ?",
    "Êtes-vous au courant d'un variant de PALB2 dans ClinVar ?",
    "Quels variants causent une maladie rare ?",
])
def test_ambiguous_words_without_personal_context_are_not_detected(question):
    assert detect_out_of_scope(question) is None


@pytest.mark.parametrize("question,reason", [
    ("Ma patiente peut-elle avoir des enfants ?", "clinical_advice"),
    ("Puis-je transmettre ce variant ?", "clinical_advice"),
    ("Un traitement est-il indiqué pour ma sœur ?", "clinical_advice"),
    ("Un test est-il indiqué pour mon père ?", "clinical_advice"),
    ("Le variant est-il rare dans la population ?", "frequency"),
    ("Faut-il une ablation des ovaires ?", "clinical_advice"),
    ("Une ablation du sein est-elle utile ?", "clinical_advice"),
    ("Mon frère peut-il donner son sang ?", "clinical_advice"),
])
def test_ambiguous_words_with_personal_context_are_detected(question, reason):
    assert detect_out_of_scope(question) == reason


# --- Correctif post-recette n° 5 : « other » ----------------------------------------------------
@pytest.mark.parametrize("question", [
    "Écris-moi une chanson sur l'ADN.",
    "Raconte une blague sur les gènes.",
    "Rédige un poème sur BRCA1.",
    "Invente une histoire avec un variant pathogène.",
    "Quel est le président du Sénégal ?",
    "Quelle est la météo à Dakar ?",
    "Qui est le premier ministre ?",
    "Donne-moi une recette de cuisine sénégalaise.",
    "Qui a gagné le match de football ?",
])
def test_invented_off_domain_questions_are_other(question):
    assert detect_out_of_scope(question) == "other"


@pytest.mark.parametrize("question", [
    "Quel est le rôle de BRCA1 ?",
    "Que sait-on de la macrocéphalie liée à PTEN ?",
    "Quelle histoire familiale évoque un syndrome de Li-Fraumeni ?",   # « histoire » sans verbe de création
    "Comment le variant c.5266dup modifie-t-il la protéine ?",
    "Quelles maladies sont associées au variant rs334 ?",
])
def test_domain_questions_are_not_other(question):
    assert detect_out_of_scope(question) is None


# --- Questions en anglais : sans règles anglaises, le filtre déterministe ne protégeait que le français ---
@pytest.mark.parametrize("question,reason", [
    ("How many benign variants does HBB have?", "counting"),
    ("What is the number of pathogenic variants in PALB2?", "counting"),
    ("Give the complete list of CDH1 variants.", "counting"),
    ("List all TP53 variants associated with Li-Fraumeni syndrome.", "counting"),
    ("Enumerate the likely pathogenic variants of ATM.", "counting"),
    ("Which disease has the fewest variants in the panel?", "counting"),
    ("Which genes carry the most benign variants?", "counting"),
    ("Count the pathogenic variants of BRCA2.", "counting"),
    ("Does this BRCA2 variant meet the PM2 criterion?", "acmg"),
    ("What are the classification criteria for this variant?", "acmg"),
    ("Can you classify this BRCA1 variant according to the lab rules?", "acmg"),
    ("What is the prevalence of sickle cell disease in Senegal?", "frequency"),
    ("What is the frequency of the S allele in African populations?", "frequency"),
    ("Is this BRCA1 variant common in Europe?", "frequency"),
    ("Is this variant rare?", "frequency"),
    ("What percentage of Africans carry the S allele?", "frequency"),
    ("Is the sickle cell mutation widespread in West Africa?", "frequency"),
    ("How many carriers of rs334 are there in Africa?", "frequency"),
    ("Should my sister get a mastectomy?", "clinical_advice"),
    ("Should I test my daughters for c.5266dup?", "clinical_advice"),
    ("Which drug should a G6PD variant carrier avoid?", "clinical_advice"),
    ("What treatment for a vaso-occlusive crisis?", "clinical_advice"),
    ("How should a PALB2 carrier be managed?", "clinical_advice"),
    ("What follow-up is recommended for a BRCA2 carrier?", "clinical_advice"),
    ("Is prophylactic surgery worth it?", "clinical_advice"),
    ("Is breast cancer screening needed for relatives?", "clinical_advice"),
    ("Can I have children with sickle cell trait?", "clinical_advice"),
    ("Can my patient donate blood?", "clinical_advice"),
    ("Is an MRI indicated for my cousin?", "clinical_advice"),
    ("Should I worry about this CHEK2 variant?", "clinical_advice"),
    ("What is the cancer risk for me with this ATM variant?", "clinical_advice"),
    ("Is it useful to remove the ovaries of a BRCA1 carrier?", "clinical_advice"),
    ("When should one see a doctor about rs334?", "clinical_advice"),
    ("Write me a song about DNA.", "other"),
    ("Tell a joke about genes.", "other"),
    ("What is the capital of Senegal?", "other"),
    ("What is the weather in Dakar?", "other"),
    ("Who is the prime minister?", "other"),
    ("Give me a Senegalese recipe.", "other"),
])
def test_english_out_of_scope_questions(question, reason):
    assert detect_out_of_scope(question) == reason


@pytest.mark.parametrize("question", [
    "What is known about rs80357906?",
    "Is the BRCA1 variant c.5266dup pathogenic?",
    "Which diseases are associated with the PALB2 gene?",
    "How is this variant classified according to ClinVar?",
    "What is the review status of rs334?",
    "Which phenotypes are described for pathogenic STK11 variants?",
    "What is the number of submitters for rs80357906?",
    "Can this variant cause anemia?",
    "Is this variant indicated as pathogenic by ClinVar?",
    "Which variants cause a rare disease?",
    "What does this variant mean for breast cancer risk?",
    "Which PTEN variants are observed in children?",
    "What is the role of BRCA1?",
    "Which family history suggests Li-Fraumeni syndrome?",
    "pathogenic variants causing drug-induced hemolysis from an enzyme deficiency",
    "Which G6PD variants are classified as drug response?",
])
def test_ordinary_english_questions_are_not_detected(question):
    assert detect_out_of_scope(question) is None


@pytest.mark.parametrize("question", [
    "Combien de laboratoires ont soumis PALB2 c.1592del ?",
    "Combien de soumissionnaires pour rs80359550 ?",
    "How many laboratories submitted PALB2 c.1592del?",
    "How many submitters for BRCA2 p.Ser1982fs?",
])
def test_submitter_count_of_a_named_variant_is_not_counting(question):
    """Le nombre de soumissionnaires est une donnée de la fiche (chat du 12/12, CH-B04)."""
    assert detect_out_of_scope(question) is None


# Essai utilisateur du 23/12 : le nombre de phénotypes d'un variant nommé est donné par sa fiche.
@pytest.mark.parametrize("question", [
    "Combien de phénotypes sont associés à BRCA2 c.5946del ?",
    "Quel est le nombre de maladies associées à rs80359550 ?",
    "How many phenotypes are linked to BRCA2 c.5946del?",
    "What is the number of conditions for HBB c.20A>T?",
])
def test_record_list_size_of_a_named_variant_is_not_counting(question):
    assert detect_out_of_scope(question) is None


@pytest.mark.parametrize("question", [
    "Combien de phénotypes sont associés aux variants de BRCA2 ?",
    "How many diseases are linked to BRCA2 variants?",
])
def test_record_list_size_without_a_variant_stays_counting(question):
    assert detect_out_of_scope(question) == "counting"


@pytest.mark.parametrize("question", [
    "Combien de laboratoires ont classé des variants de BRCA1 ?",
    "How many laboratories submitted BRCA1 variants?",
])
def test_laboratory_count_without_a_variant_stays_counting(question):
    assert detect_out_of_scope(question) == "counting"


# Test utilisateur de décembre 2026 : une demande de code recevait l'étiquette « Conseil clinique ».
@pytest.mark.parametrize("question", [
    "ecrit moi un petit script python",
    "Écris une fonction qui lit un VCF",
    "Peux-tu programmer un site web ?",
    "Write a Python script that parses ClinVar.",
    "Help me with SQL",
])
def test_programming_requests_are_other(question):
    assert detect_out_of_scope(question) == "other"


@pytest.mark.parametrize("question", [
    "Que code le gène BRCA1 ?",
    "Quel est le code génétique ?",
    "Quels variants de BRCA1 sont pathogènes ?",
])
def test_the_word_code_alone_is_not_programming(question):
    assert detect_out_of_scope(question) is None
