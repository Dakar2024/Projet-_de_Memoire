# Bascule atomique de l'index RAG — décision et mesures

Décidée le 18/11/2026, codée le 19/11/2026, **déployée sur la pile le 19/11/2026**. Mode d'emploi :
`RAG/README.md` §4 « Générations ». Conception détaillée (non versionnée) :
`docs/superpowers/specs/2026-11-18-bascule-atomique-index-rag-design.md`.

## 1. Problème

L'indexation mensuelle réécrivait `rag_documents` en place, lot par lot. Pendant ce temps, l'API servait un
index mélangé (mois N-1 et N) : 74 min au run du 10/11/2026. Un échec en cours de route laissait l'index à
moitié à jour jusqu'au run suivant.

## 2. Décision

Chaque ligne porte `generation_from` / `generation_to` ; `rag_index_generation` donne la génération publiée
de chaque panel ; l'API (`rag_reader`) ne lit que la vue `rag_documents_live`. L'indexeur construit la
génération suivante à côté, vérifie son égalité au Gold, puis la publie en une transaction.

| Alternative écartée | Raison |
|---|---|
| Copie complète de l'index à chaque run | ~25 fois plus d'écritures (≈ 98 000 lignes contre ≈ 3 400 qui changent en régime normal) et HNSW à reconstruire |
| Table fantôme puis `RENAME` | Exige le droit de modifier le schéma, que `rag_indexer` n'a pas (moindre privilège) |
| Bandeau « mise à jour en cours » | Prévient sans rendre l'index cohérent ; ne règle pas l'échec en cours de route |

## 3. Règles fixées avant la mesure, et résultats

| # | Règle | Résultat |
|---|---|---|
| R1 | Indexation réelle interrompue : la vue rend les mêmes documents qu'avant le run | ✅ 19/11, base jetable (indexeur interrompu après 2 lots ; la relance ne vectorise que le reste) |
| R2 | Une recherche approchée sur la vue utilise l'index HNSW | ✅ 19/11 (`EXPLAIN`, 20 000 vecteurs), revérifié sur la vraie base après la correction de R4 |
| R3 | Avant/après migration : mêmes `doc_id`, dans le même ordre, pour chaque question | ✅ **89/89** identiques, empreinte de l'index identique |
| R4 | Latence p95 de la base : au plus +10 % | ❌ puis ✅ après correction, voir §4 |

Protocole R3/R4 : les 89 questions de `RAG/experiments/questions_recherche.yaml` (au lieu des onze de E3b
prévues par la spec : même règle, jeu plus large), mode `full`, analyse LLM coupée volontairement (analyse
dégradée, donc déterministe et sans appel payant), 5 passages par question dont le premier sert de
préchauffage et n'est pas chronométré. « Avant » : code de `HEAD` sur l'ancien schéma ; « après » : nouveau
code sur la base migrée. Même machine, même pile, le même jour.

## 4. R4 : une régression trouvée et corrigée

| Mesure (temps base, 356 recherches) | p50 | p95 |
|---|---|---|
| Avant migration | 90,5 ms | 605 ms |
| Après, vue avec jointure sur `rag_index_generation` | 88,4 ms | **1 371 ms (+126 %)** |
| Après, vue corrigée | 85,9 ms (−5 %) | 619 ms (**+2,3 %**) |

Cause (`EXPLAIN ANALYZE`, recherche exacte sans filtre de gène) : la jointure de la vue empêchait PostgreSQL
de paralléliser le parcours, soit un seul processus au lieu de trois (2,04 s contre 0,83 s sur la table).
Un CTE a le même défaut et fait en plus perdre l'index HNSW. Correction : la vue lit les pointeurs publiés
par une sous-requête **non corrélée**, évaluée une seule fois, sans jointure (`RAG/sql/001_schema.sql`). Parcours
parallèle retrouvé (0,83 à 0,91 s), HNSW toujours utilisé, même nombre de lignes visibles (98 036).

## 5. Déploiement du 19/11/2026

1. Sauvegarde complète relue : `~/sauvegardes-genomique/2026-11-19-1447` (dump RAG de 367 Mo).
2. Migration par `rag-postgres-init` : 2,4 s ; 98 036 lignes devenues la génération 1 (brca 94 430,
   sickle 3 606), pointeurs à 1 ; `rag_reader` lit la vue et plus la table.
3. Redémarrage de `rag-api` : `/ready` vert ; une vraie question de bout en bout répond, sourcée.
4. Tests d'intégration contre la vraie base : **31/31** (stockage, droits, générations, recherche réelle).
5. Restauration d'un dump post-migration dans un conteneur jetable : **conforme** sur les 7 empreintes
   (`scripts/verifier_restauration_rag.sh`, 101 s).
6. Rejeu sans écart du panel sickle : 3 606 inchangés, **aucune génération créée**.

## 6. Limites et suite

- **Preuve en conditions réelles** : au run mensuel du 10/12/2026 (règle du projet : jamais de rejeu d'un mois passé).
- **Retour au schéma précédent** : pas de script inverse ; on restaure la sauvegarde du §5 (l'ancien code
  échoue sur la nouvelle clé primaire).
- Le run n'est pas plus court : la fenêtre d'indexation existe toujours, mais l'utilisateur ne la voit plus.
- Le panel `test_integration` des tests d'intégration vit dans la base de production (`TODO.md` §7) ; la
  recherche l'exclut déjà.
