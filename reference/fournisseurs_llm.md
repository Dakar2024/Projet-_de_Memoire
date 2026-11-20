# Fournisseurs LLM du RAG — décision du 20/11/2026

## 1. Décision

Le RAG n'utilise plus que deux fournisseurs, tous deux en offre gratuite :

| Rôle | Fournisseur | Où c'est réglé |
|---|---|---|
| Analyse de la question, génération de la réponse, candidats de E2a et E3a | Groq | `RAG/config.yaml`, section `llm` |
| Juge de l'évaluation E3a (le « surveillant ») | Gemini, appelé en direct depuis l'hôte | `RAG/experiments/evaluation_e3a.yaml` |

OpenRouter est **retiré** : client, profils en réserve, clé `OPENROUTER_API_KEY`, autorisation de
sortie du proxy Squid.

## 2. Pourquoi

- **Budget nul** : OpenRouter est payant. Depuis le 20/10/2026, les mesures se faisaient déjà sur Groq
  et Gemini ; les profils OpenRouter étaient seulement gardés « en réserve ».
- **Code mort** : un client jamais appelé reste à maintenir, à tester et à relire.
- **Surface d'attaque réduite** : une clé secrète de moins, et le proxy sortant n'ouvre plus qu'un seul
  domaine (`api.groq.com`).

## 3. Alternative écartée

| Alternative | Raison du rejet |
|---|---|
| Garder OpenRouter en réserve | Aucune perspective de budget avant la soutenance ; coût de maintenance sans usage |

## 4. Conséquences à assumer (à citer dans le mémoire)

- **Zéro rétention** : Groq la propose, à activer dans *Data Controls* de sa console ; l'offre gratuite
  de Gemini ne la propose pas et réutilise les requêtes. Seules des questions de test et des fiches
  ClinVar publiques partent vers Gemini ; `config.yaml` refuse tout profil Gemini pour l'application.
- **Candidats** : des modèles ouverts de taille moyenne servis par Groq, sans modèle fermé de pointe.
  C'est un écart au protocole d'origine, imposé par le budget (`reference/rapport_e3a.md` §1.1).
- **Quotas gratuits** : une campagne interrompue par un quota reprend le lendemain, là où elle s'était
  arrêtée.
- Les rapports déjà écrits (`reference/rapport_e3a.md`) gardent la trace de la première conception
  avec OpenRouter : c'est l'histoire du projet, elle n'est pas réécrite.

## 5. Vérification

Le 20/11/2026 :
- `pytest -q` (1 805 tests) et `pytest tests_airflow -q` (81 tests) : tous verts ;
- `ruff check .` : aucune erreur ;
- `pyright` : aucune erreur, sur le RAG comme sur le pipeline.

Les tests d'intégration du proxy vérifient maintenant que Groq est joignable et qu'OpenRouter est refusé
(`RAG/tests/test_api_integration.py`).
