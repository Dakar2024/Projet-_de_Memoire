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
