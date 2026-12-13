# Mesure officielle E2a — choix du modèle d'analyse (20/11/2026)

**Décision : `groq-gpt-oss-20b`** (`openai/gpt-oss-20b` servi par Groq) devient le profil d'analyse
(`llm.analysis_profile` de `RAG/config.yaml`).

Le modèle d'analyse lit la question en français, la traduit en anglais pour la recherche et en extrait la
signification clinique demandée. Il ne rédige pas la réponse : c'est le rôle du modèle de génération,
que fixera la mesure E3a.

## 1. Règle, fixée avant la mesure

Spec E2a §6.3 (mesure B) et amendement §10.2 du 20/10/2026, avant toute série officielle :

1. score moyen de chaque modèle sur les 89 questions (trois parties réunies), en recherche complète (V3) ;
2. le meilleur score désigne le meilleur modèle ;
3. écart de chaque autre modèle au meilleur : intervalle de confiance à 95 % par bootstrap apparié
   (10 000 tirages, graine fixe) ; s'il contient 0, les deux modèles ne se distinguent pas ;
4. les trois coûts valant 0 $ (offre gratuite), on retient parmi les modèles indistinguables du meilleur
   celui dont la **latence médiane d'analyse** est la plus basse.

Critère d'acceptation : les 20 questions à identifiants (partie 2) réussies à 100 %.

## 2. Conditions

| Élément | Valeur |
|---|---|
| Questions | 89, `RAG/experiments/questions_recherche.yaml` (empreinte `02142a3a2e48`) |
| Index | Gold `aabef55e36bd`, modèle d'embedding NeuML/pubmedbert-base-embeddings (ONNX) |
| Prompt d'analyse | `analysis-v1` |
| Configuration | `config_sha256` `cb06ce6b5fba` (sections `search` et `llm`) |
| Candidats | `openai/gpt-oss-120b`, `qwen/qwen3.8-27b`, `openai/gpt-oss-20b`, tous servis par Groq |
| Vérité terrain | recalculée le 20/11/2026 depuis le Gold, sans LLM |

Toutes les séries ont le même manifeste, contrôlé par `evaluer` avant toute conclusion.

## 3. Résultats

| Profil | P1-A (18) | P1-B (21) | P1-C (20) | P2 (20) | P3 (10) | Score moyen | Signification juste | Latence médiane | p95 |
|---|---|---|---|---|---|---|---|---|---|
| groq-gpt-oss-120b | 0,917 | 0,810 | 0,500 | 1,000 | 1,000 | 0,826 | 92,1 % | 2,1 s | 4,2 s |
| **groq-gpt-oss-20b** | 0,861 | 0,781 | 0,530 | 1,000 | 1,000 | 0,815 | 88,8 % | **1,6 s** | 4,6 s |
| groq-qwen3.8-27b | 0,833 | 0,810 | 0,605 | 1,000 | 1,000 | 0,833 | 92,1 % | 13,0 s | 31,4 s |

Écarts au meilleur score (qwen3.8-27b), bootstrap apparié :

| Écart | Valeur | IC 95 % |
|---|---|---|
| qwen3.8-27b − gpt-oss-120b | +0,007 | [−0,029 ; +0,040] |
| qwen3.8-27b − gpt-oss-20b | +0,018 | [−0,031 ; +0,069] |

Les deux intervalles contiennent 0 : **les trois modèles sont indistinguables**. Le départage par la
latence médiane retient gpt-oss-20b (1,6 s, contre 2,1 s et 13,0 s). Partie 2 : 20/20 pour les trois.

## 4. Apport de chaque ingrédient (gpt-oss-20b)

| Version | P1-A | P1-B | P1-C | P2 | P3 |
|---|---|---|---|---|---|
| V0 E1 (questions anglaises) | 0,853 | 0,862 | 0,305 | — | — |
| V1 similarité seule | 0,787 | 0,695 | 0,360 | 0,000 | 0,700 |
| V2 + filtres | 0,861 | 0,781 | 0,530 | 0,000 | 0,700 |
| V3 complète (+ exact, garde-fous) | 0,861 | 0,781 | 0,530 | 1,000 | 1,000 |

- La ligne V0 reprend les scores NeuML de E1 (`reference/choix_embedding.md`) : le fichier de scores de
  E1 n'existe plus dans `data/experiments/`. V0 n'entre pas dans la décision.
- Les filtres apportent l'essentiel sur la partie 1 ; la correspondance exacte et les garde-fous font
  passer les identifiants (P2) de 0 à 100 % et les pièges (P3) de 70 à 100 %.
- Diagnostic sans effet sur la décision : le rappel de l'index HNSW (`ef_search` 40) face à la recherche
  exacte vaut 0,565. La recherche reste donc exacte, comme décidé en E2a.

## 5. Observation : fragilité de qwen3.8-27b

Au premier passage, Groq a refusé 26 des 89 sorties de qwen3.8-27b, non conformes au schéma JSON
imposé (erreur 400). Le protocole prévoit ce cas : `evaluer` refuse de conclure tant qu'une analyse
manque, et le rejeu ne refait que les questions manquantes. Il a fallu cinq passages (26, 7, 2, 1, puis
0 échec). Sa latence médiane, 13 s, est aussi six à huit fois celle des deux autres. Ces deux points
pèseraient contre lui en service, même sans le départage.

## 6. Limites

- Un seul fournisseur (Groq, offre gratuite) : résultat valable pour ces modèles chez lui, à remesurer
  à tout changement de fournisseur (`reference/fournisseurs_llm.md`).
- Groq ne publie pas la précision numérique servie.
- Les latences dépendent de la charge de Groq au moment de la mesure (20/11/2026, entre 13 h 58 et 15 h UTC).
- Les scores de la partie 1 reposent sur la vérité terrain par règles de E1, pas sur un jugement humain.

## 7. Reproduire

Commandes : `RAG/README.md` §8.5. Séries et cache des analyses : `data/experiments/e2a-groq/`, vérité
terrain : `data/experiments/e2a/verite_terrain.json`. Ces fichiers sont hors Git et **hors de
`scripts/sauvegarde.sh`** : à copier à part pour garder la preuve de la mesure.
