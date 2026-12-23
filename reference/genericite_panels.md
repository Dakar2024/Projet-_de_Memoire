# Généricité du pipeline vis-à-vis des panels de gènes

**Date :** 23/12/2026
**Objet :** établir, preuve à l'appui, en quel sens le pipeline est « générique » (problématique du mémoire), et
dire où s'arrête cette généricité.

## Conclusion

Le pipeline est **générique vis-à-vis des panels de gènes** : ajouter une maladie revient à déclarer son panel
dans la configuration, sans modifier le code du pipeline. Il n'est **pas** générique vis-à-vis des **sources** :
une nouvelle base exige son module d'ingestion et son analyseur, par conception (un adaptateur par source).

## Ce qu'exige un nouveau panel

| Couche | Ce qui change | Fichier |
|---|---|---|
| Configuration | Une entrée `"<id>": [gènes]` dans `PANEL_GENES` | `src/ingestion/config.py` |
| Orchestration | Rien : un DAG `dag_genomic_pipeline_<id>` est créé pour chaque panel configuré | `dags/dag_genomic_pipeline.py` |
| Ingestion, Bronze, Silver, Gold, contrôles qualité | Rien : chaque étape lit `PANEL_GENES[panel]` | `src/transformations/*.py` |
| Indexation et recherche RAG | Rien : l'indexeur et le moteur de recherche lisent `PANEL_GENES` | `RAG/src/ingestion/indexer.py`, `RAG/src/retrieval/retriever.py` |
| Libellé du DAG (facultatif) | Une entrée dans `PANEL_LABELS` ; sinon l'identifiant sert de libellé | `dags/common/panels.py` |
| Présentation (hors pipeline) | Textes de l'assistant qui nomment les deux maladies et « 18 gènes », filtre de panel de l'application web | `RAG/src/generation/messages.py`, `apps/backend/features/{assistant,analytics}/`, `apps/frontend/src/features/assistant/` |

Seule l'orchestration demandait une ligne de code par panel (les deux DAG étaient déclarés à la main). Depuis le
23/12/2026, ils sont générés par une boucle sur la configuration, sous les mêmes identifiants : rien ne change pour
les deux panels existants.

## Preuves

| Test | Ce qu'il établit |
|---|---|
| `tests/transformations/test_new_panel_end_to_end.py` (4 tests) | Un panel absent du code (mucoviscidose, gène CFTR), déclaré seulement dans la configuration, traverse **raw → bronze → silver → gold** : partitions raw aux formats réels des six sources, conversion Bronze, Silver, contrôle Silver, Gold RAG et analytique, contrôle Gold. Ses documents ne contiennent que son gène (un variant BRCA1 de l'archive partagée est écarté), et le rejeu est idempotent. |
| `tests_airflow/test_panels.py` (2 tests ajoutés) | Le module expose un DAG par panel configuré, sous son identifiant habituel ; un panel ajouté à la configuration obtient son DAG, avec toutes ses tâches, sans modifier le code. |

Suites complètes après le changement : 2 076 tests (pipeline et RAG) et 83 tests (DAG) verts ; `ruff check` et
pyright sans erreur sur les fichiers modifiés.

## Limites

- **Pas de run réel d'un troisième panel.** La preuve repose sur des partitions raw construites aux formats réels,
  pas sur une ingestion NCBI réelle. Un run réel sur la pile demanderait une ingestion complète (ClinVar ≈ 442 Mo)
  et modifierait le lac de production : non fait.
- **Sources fixes.** Les six sources (ClinVar, HPO fichier et termes, NCBI Gene, RefSeq, MedGen) ont chacune leur
  module d'ingestion et leur schéma Bronze figé.
- **Couche de présentation.** Les textes de l'assistant et le filtre de l'application web énumèrent les deux
  panels : ils sont à adapter pour un troisième, sans effet sur les données.

## Formulation recommandée pour le mémoire

« Le pipeline est générique vis-à-vis des panels de gènes : une nouvelle maladie se déclare par sa liste de
gènes dans la configuration, et un test de bout en bout le démontre sur un panel absent du code (mucoviscidose,
gène CFTR), de la couche brute à la couche Gold. L'ajout d'une nouvelle source de données exige en revanche un
module d'ingestion dédié. »
