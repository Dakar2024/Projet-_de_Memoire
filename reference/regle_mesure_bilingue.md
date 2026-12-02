# Règle de décision — RefSeq dans le RAG et réponses bilingues (FR/EN)

> Fixée le 2026-12-01, **avant** tout code et toute mesure, et validée par l'utilisateur le même jour.
> Elle couvre les deux chantiers prévus après E3a (`reference/resultats_e3a.md`) : RefSeq dans les
> fiches variants (option A) et les réponses dans la langue de la question.

## 1. Ce qui change

1. Chaque fiche variant cite son transcrit RefSeq. Si ClinVar cite une version périmée, la fiche donne
   aussi la version courante. Un lien `refseq_url` (page `nuccore` du NCBI) accompagne chaque source citée.
2. La langue de la question est détectée par le code (mots-outils, sans LLM). Si la détection ne
   conclut pas, on prend la langue de l'interface (`lang`), puis le français. Seuls le français et
   l'anglais sont prévus. La réponse et les textes fixes suivent cette langue.

Les deux changements modifient le texte de toutes les fiches, donc tout l'index. Ils sont ré-indexés en
une seule fois par le run mensuel du 10/12/2026 : aucun rejeu manuel (règle « mois en cours uniquement »).

## 2. Mesure (après la ré-indexation du 10/12/2026)

Jeu anglais : les 89 questions de E2a (`RAG/experiments/questions_recherche.yaml`), traduites en anglais
une par une, sans changer les identifiants, et relues par l'utilisateur avant la mesure. La vérité terrain
est celle des questions françaises : elle ne dépend que des documents.

Le modèle d'analyse est celui retenu par E2a (`groq-gpt-oss-20b`), en recherche complète.

## 3. Règle (fixée d'avance)

Le changement est accepté seulement si **toutes** ces conditions sont remplies :

| # | Condition | Comment c'est vérifié |
|---|---|---|
| F1 | Aucune régression du filtre hors périmètre et des contrôles en français | verdicts des 238 questions des YAML identiques avant/après (empreinte) |
| F2 | Recherche française inchangée à 0,01 près | score moyen E2a français après ré-indexation ≥ score du 20/11/2026 − 0,01 |
| E1 | Questions anglaises à identifiant toutes réussies | partie 2 de E2a en anglais : 20/20 |
| E2 | Recherche anglaise proche de la française | score moyen anglais ≥ score moyen français (même index) − 0,05 |
| E3 | Réponse dans la langue de la question | détection par le code sur les réponses générées : 100 % |

Si F1 ou F2 échoue, le changement est corrigé ou retiré. Si seule E2 échoue, l'anglais reste
disponible mais le mémoire le présente comme moins performant, avec l'écart mesuré.

## 4. Limites connues d'avance

- Le corpus reste en anglais (fiches ClinVar) ; seule la langue de la question et de la réponse change.
- La qualité des réponses anglaises (fidélité) n'est pas mesurée par un juge : E3a portait sur le
  français et n'a pas été validée par une annotation humaine (`reference/resultats_e3a.md`).

## 5. Décisions d'implémentation (01/12/2026)

| Décision | Pourquoi |
|---|---|
| Prompt de génération français inchangé (empreinte de `generation-v6`) ; prompt anglais ajouté (`generation-v7`) | les réponses françaises enregistrées restent rejouables et la non-régression française est garantie par construction |
| Prompt d'analyse inchangé (`analysis-v1`) au lieu d'un `analysis-v2` | il demande déjà une reformulation anglaise, triviale pour une question anglaise ; le changer aurait exposé la recherche française (F2). E2 dira s'il faut un prompt anglais dédié |
| Contrôles : jeu de règles français identique, jeu anglais ajouté | verdicts identiques sur les 329 réponses françaises de E3a (ancien et nouveau module comparés). Les règles anglaises rejettent dans le doute (négation, atténuation, passé, « VUS »…) |
| Détection par mots-outils | 238 questions des YAML classées sans erreur (179 françaises, 59 anglaises de E1) |

## 6. Préparation de la mesure (02/12/2026, avant la ré-indexation)

| Décision | Pourquoi |
|---|---|
| Jeu anglais `questions_recherche_en.yaml` : partie 1 = questions d'origine de E1, parties 2 et 3 traduites | la partie 1 française est la traduction de E1 (validée le 04/10) : reprendre l'original évite une seconde traduction. Seul le texte change, contrôlé par un test et par `verite-terrain` |
| Correction : « the APC gene » signalé hors panel comme « le gène APC » | trouvée en comparant les identifiants extraits FR/EN ; aucune des 268 questions versionnées ne change, sauf P3-04 anglaise |
| F1 = empreinte du verdict hors périmètre et des identifiants extraits des 238 questions, comparée à celle du code de `9239e55` | les contrôles des réponses françaises sont déjà prouvés identiques (329/329, §5) ; l'empreinte est identique au 02/12/2026 |
| F2 : référence 0,815 (gpt-oss-20b, `reference/mesure_recherche_e2a.md` §3) | score arrondi publié ; seuil 0,805 |
| E3 mesurée sur les réponses aux 89 questions dans chaque langue (178 générations Groq, gratuites) | vérifie aussi que le français reste en français |
| Script séparé `RAG/experiments/mesure_bilingue.py`, sorties dans `data/experiments/bilingue` | la campagne E2a et sa vérité terrain du 20/11 ne sont pas touchées |

Risque connu, à observer à la mesure : la ligne RefSeq ajoutée aux fiches peut amener le modèle à parler
d'une « ancienne version » du transcrit dans une phrase qui donne aussi la signification ; les
contrôles (« ancien », « obsolete », « outdated ») retiendraient alors la réponse (statut `unverifiable`).
