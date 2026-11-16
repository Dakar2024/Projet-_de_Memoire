# Contenu du mémoire — suivi de rédaction

Fichier de pilotage de la rédaction : où l'on en est, ce qui est écrit, validé, et ce qui reste.
Le cadre (question, objectifs, plan) est dans `reference/Problematique_Projet_RAG_Genomique.md`.

**Échéance :** 12 novembre 2026 — l'essentiel des chapitres rédigé et soumis au directeur.

## Légende

| Case | Signification |
|---|---|
| `[ ]` | À faire |
| `[~]` | Rédigé, en relecture par l'étudiant |
| `[x]` | Rédigé **et validé** par le directeur de mémoire |

Une section n'est cochée `[x]` qu'après validation du directeur. Chaque texte produit indique
l'emplacement où il est rangé (à fixer par l'étudiant).

---

## Vue d'ensemble

| Partie | État | Emplacement du texte | Soumis le | Validé le |
|---|---|---|---|---|
| Introduction générale | `[x]` (hors §3 Structure, à remplacer) | *à préciser* | — | avant le 06/11 |
| Chapitre 1 — État de l'art | `[ ]` plan proposé le 06/11 | *à préciser* | | |
| Chapitre II — Analyse des besoins et méthodologie | `[~]` révisé le 11/11 ; plan restructuré le 16/11 (couches 0–6, architecture globale, numérotation romaine) | `memoire/Chapitre 2 Analyse des besoins et Methodologie Genomica MANTSOUAKA.docx` ; rectificatif `memoire/chapitre2_rectificatif.md` | | |
| Chapitre 3 — Pipeline de données | `[~]` rédigé le 10/11, + rectificatif R1–R6 | `memoire/chapitre3_pipeline.docx` | | |
| Chapitre 4 — Système RAG | `[ ]` | | | |
| Chapitre 5 — Intégration, résultats et discussion | `[ ]` | | | |
| Conclusion générale | `[ ]` | | | |
| Résumé / Abstract | `[ ]` | | | |
| Bibliographie | `[ ]` (tenue au fil de l'eau, voir plus bas) | | | |

---

## Introduction générale

- [x] 1. Contexte et justification
- [x] Problématique
- [x] 2. Objectifs de la recherche (OS1 à OS4)
- [~] 3. Structure du mémoire — **à remplacer** par la version en 5 chapitres (texte proposé le 06/11)

## Chapitre 1 — État de l'art (plan proposé, à valider)

- [ ] 1.1 Le domaine : des variants ADN à leur interprétation
  - [ ] 1.1.1 Variants, référence GRCh38, nomenclatures (HGVS, rsID)
  - [ ] 1.1.2 Interprétation clinique : le cadre ACMG/AMP et ses cinq classes
  - [ ] 1.1.3 Les deux cas d'étude : cancer du sein héréditaire, drépanocytose
- [ ] 1.2 Les ressources génomiques publiques
  - [ ] 1.2.1 ClinVar, MedGen, NCBI Gene, RefSeq, HPO, dbSNP
  - [ ] 1.2.2 Hétérogénéité des identifiants et des formats
  - [ ] 1.2.3 Versions et reclassifications des variants
  - [ ] 1.2.4 Biais populationnels et populations africaines
- [ ] 1.3 L'ingénierie des données appliquée aux données biomédicales
  - [ ] 1.3.1 ETL, ELT ; entrepôt, lac, lakehouse ; architecture en médaillon
  - [ ] 1.3.2 Formats et tables transactionnelles (Parquet, Delta Lake)
  - [ ] 1.3.3 Historisation (dimensions à évolution lente)
  - [ ] 1.3.4 Qualité des données, provenance, principes FAIR
  - [ ] 1.3.5 Orchestration et pipelines biomédicaux existants (Monarch, Open Targets)
- [ ] 1.4 Grands modèles de langage et génération augmentée par récupération
  - [ ] 1.4.1 LLM et hallucinations
  - [ ] 1.4.2 Le RAG ; recherche lexicale, dense et hybride
  - [ ] 1.4.3 Modèles d'embedding biomédicaux
  - [ ] 1.4.4 Bases vectorielles et recherche approximative des plus proches voisins
- [ ] 1.5 RAG et LLM appliqués à la biomédecine et à la génomique
- [ ] 1.6 Évaluation des systèmes RAG (métriques de recherche, RAGAS, LLM juge)
- [ ] 1.7 Synthèse et positionnement du travail (tableau comparatif, manque identifié)

## Chapitre II — Analyse des besoins et méthodologie (restructuré le 16/11, validé par l'étudiant)

Plan de l'école conservé mot pour mot (II.1 / II.2), couches 0 à 6 du directeur comme fil
conducteur, architecture globale présentée couche par couche. Numérotation romaine (II.x.y).
Le chapitre II **spécifie** (quoi, pourquoi) ; le chapitre III **met en œuvre** (comment, chiffres mesurés).
`[~]` = texte existant à reprendre dans le .docx du 11/11 ; `[ ]` = à rédiger.

- [~] Introduction — rappel de l'objectif général ; le chapitre répond à OS1 et pose les bases d'OS2–OS4 ; annonce du plan
- [ ] II.1 Spécification des besoins et des données
  - [~] II.1.1 Analyse et spécification des besoins
    - [~] II.1.1.1 Acteurs du système (tableau)
    - [~] II.1.1.2 Besoins exprimés sous forme de questions (familles traitées et refusées)
    - [ ] II.1.1.3 Besoins fonctionnels, regroupés par grande fonction : collecte périodique, transformation et
          contrôle, stockage historisé, recherche et réponse sourcée, application, orchestration et supervision (EF1–EF10 rangées dessous)
    - [~] II.1.1.4 Besoins non fonctionnels (ENF1–ENF9)
    - [~] II.1.1.5 Diagrammes de cas d'utilisation (application ; exploitation du pipeline et du RAG)
    - [ ] II.1.1.6 Traçabilité : tableau OS → exigences → chapitre → métrique
  - [ ] II.1.2 Architecture globale de la solution **(nouveau)**
    - [ ] II.1.2.1 Vue d'ensemble en sept couches (figure : couche → composants → chapitre qui la détaille)
    - [ ] II.1.2.2 Rôle de chaque couche (couches 0 à 6, un paragraphe chacune ; 5 et 6 détaillées au chapitre V)
    - [ ] II.1.2.3 Environnement d'exécution : pourquoi une infrastructure locale conteneurisée (coût nul,
          indépendance vis-à-vis d'un cloud, contrainte de 12 Go, reproductibilité)
  - [~] II.1.3 Sources de données (couche 0) : critères C1–C5, sources retenues et écartées, provenance, panel de 18 gènes (Tung et al., 2024)
  - [ ] II.1.4 Description des données (couche 1) : structure, dictionnaire des variables clés, formats, volumes,
        fréquence de mise à jour ; diagramme de classes de la base de connaissances (ex-fig. 2.3)
  - [~] II.1.5 Processus de collecte (diagramme d'activité)
  - [~] II.1.6 Pré-processing des données (couche 2) : raw → bronze → silver → gold, puis préparation pour le RAG
        (fiches documentaires, découpage, embeddings)
- [~] II.2 Méthodologie
  - [~] II.2.1 Démarche de travail (sous-projets, cycle, règle de décision fixée avant la mesure)
  - [ ] II.2.2 Outils et technologies, par couche : tableau avec logos + 3 à 4 lignes par outil (ce que c'est, rôle ici, pourquoi lui)
  - [~] II.2.3 Choix des algorithmes et modèles (couche 3) : recherche hybride, PubMedBERT, LLM candidats ; chaîne RAG
  - [~] II.2.4 Justification des choix (choix, alternatives écartées)
  - [~] II.2.5 Paramètres et configuration
  - [~] II.2.6 Évaluation des performances (couche 4)
    - [~] II.2.6.1 Métriques utilisées
    - [~] II.2.6.2 Protocole d'évaluation (données, recherche, réponses, ressources)
    - [~] II.2.6.3 Menaces sur la validité
- [~] Conclusion (transition vers le chapitre III), références bibliographiques et webographie
- [ ] Déplacer le diagramme de classes de l'application (ex-fig. 2.4) au chapitre V, § 5.3
- [ ] Renuméroter figures et tableaux (II.1, II.2… ou 2.1, 2.2… — à aligner sur le template de l'école)
- [ ] Rectificatif à traiter : `memoire/chapitre2_rectificatif.md` (RC1–RC10)

## Chapitre 3 — Pipeline de données (couches 0, 1, 2)

- [~] Introduction du chapitre + vue d'ensemble de l'architecture (figure 3.1)
- [~] 3.1 Couche 0 — Sources et provenance (3.1.1 collecte, 3.1.2 versions, 3.1.3 manifeste)
- [~] 3.2 Couche 1 — Description des données et des variables (3.2.1 volumes, 3.2.2 ClinVar, 3.2.3 contexte)
- [ ] Décision du 16/11 : la spécification des sources et des variables passe au chapitre II ; renommer 3.1 en
      « Mise en œuvre de la collecte » et 3.2 en « Volumes réels des données », réduire aux aspects mesurés, renvoyer à II.1.3 et II.1.4
- [~] 3.3 Couche 2 — Collecte, transformations raw → bronze → silver → gold (3.3.1 à 3.3.5)
- [~] 3.4 Contrôles qualité et historisation des reclassifications (3.4.1 schéma, 3.4.2 WAP Silver, 3.4.3 SCD2)
- [~] 3.5 Orchestration (Airflow), idempotence, reprise sur panne (3.5.1 à 3.5.5, figure 3.2)
- [~] 3.6 Résultats propres au pipeline (3.6.1 actualisation de novembre, 3.6.2 pannes, 3.6.3 justesse, 3.6.4 ressources)
- [~] Conclusion du chapitre, références
- [ ] Rectificatif à traiter (hors mémoire, fin du .docx) : R1 variants retirés jamais clôturés ; R2 `fact_reclassification` ×4,4 ;
      R3 Silver non typé ; R4 provenance HPO/MedGen absente des documents ; R5 ajout de panel = code ; R6 grille 7a à cocher
- [ ] Après corrections : mettre à jour §3.4.3, tableaux 3.8, 3.10, 3.13, 3.14 et retirer la note de travail en tête

## Chapitre 4 — Système RAG (couches 2 embeddings, 3, 4)

- [ ] 4.1 Base de connaissances : du Gold aux documents, vectorisation, indexation
- [ ] 4.2 Couche 3 — Modèles retenus (embedding, LLM) et leur rôle
- [ ] 4.3 Analyse de la question et recherche hybride
- [ ] 4.4 Génération de la réponse et vérification des citations
- [ ] 4.5 Couche 4 — Choix par mesure et évaluation (recherche, fidélité, justesse)

## Chapitre 5 — Intégration, résultats et discussion (couches 5, 6)

- [ ] 5.1 Architecture de bout en bout et déploiement
- [ ] 5.2 Couche 5 — Exploitation des résultats (réponses sourcées, couche analytique)
- [ ] 5.3 Couche 6 — Usage par les acteurs : l'application (diagramme de classes venu du chapitre II ;
      diagramme de séquence « poser une question » envisagé)
- [ ] 5.4 Ressources consommées et sobriété
- [ ] 5.5 Discussion : réponse à la question de recherche, OS1 à OS4
- [ ] 5.6 Limites

## Conclusion générale

- [ ] Bilan, perspectives

---

## Bibliographie — suivi des références

Une référence n'entre dans le mémoire qu'une fois **vérifiée** (titre, auteurs, revue, année, DOI
ou URL contrôlés sur la source) **et lue** au moins dans son résumé par l'étudiant.

| Clé | Référence | Utilisée en | Vérifiée | Lue |
|---|---|---|---|---|
| Armbrust2020 | Armbrust et al. (2020), Delta Lake, PVLDB 13(12), doi:10.14778/3415478.3415560 | Ch. 2, 3 | ✅ Crossref | |
| Databricks | Databricks (s.d.), *Medallion architecture*, databricks.com/glossary/medallion-architecture | Ch. 3 | ✅ URL | |
| denDunnen2016 | den Dunnen et al. (2016), HGVS 2016 update, Hum Mutat 37(6), doi:10.1002/humu.22981 | Ch. 3 | ✅ Crossref | |
| Kimball2013 | Kimball & Ross (2013), *The Data Warehouse Toolkit*, 3ᵉ éd., Wiley, ISBN 978-1-118-53080-1 | Ch. 2, 3 | ✅ page éditeur Wiley | |
| Kohler2021 | Köhler et al. (2021), HPO in 2021, NAR 49(D1), doi:10.1093/nar/gkaa1043 | Ch. 2, 3 | ✅ Crossref | |
| Landrum2018 | Landrum et al. (2018), ClinVar, NAR 46(D1), doi:10.1093/nar/gkx1153 | Ch. 2, 3 | ✅ Crossref | |
| Sayers2022 | Sayers (2022), *A General Introduction to the E-utilities*, NBK25497 | Ch. 2, 3 | ✅ extrait de la page (3 req/s, 10 avec clé) | |
| Tung2024 | Tung et al. (2024), ASCO Guideline, JCO 42(21), doi:10.1200/JCO.24.00662 | Ch. 1, 2 | ✅ résumé Europe PMC ; ⏳ tableau 1 à lire | |
| Wilson1927 | Wilson (1927), JASA 22(158), doi:10.1080/01621459.1927.10502953 | Ch. 2, 3 | ✅ Crossref | |
| BCAC2021 | Breast Cancer Association Consortium (2021), NEJM 384(5), doi:10.1056/NEJMoa1913948 | Ch. 2 | ✅ Crossref + résumé Europe PMC | |
| Cohen1960 | Cohen (1960), Educ Psychol Meas 20(1), doi:10.1177/001316446002000104 | Ch. 2 | ✅ Crossref | |
| Cohen1968 | Cohen (1968), Psychol Bull 70(4), doi:10.1037/h0026256 | Ch. 2 | ✅ Crossref | |
| Efron1979 | Efron (1979), Ann Stat 7(1), doi:10.1214/aos/1176344552 | Ch. 2 | ✅ Crossref | |
| Es2024 | Es et al. (2024), RAGAs, EACL 2024 demos, doi:10.18653/v1/2024.eacl-demo.16 | Ch. 2 | ✅ Crossref | |
| Kato2018 | Kato et al. (2018), Sickle cell disease, Nat Rev Dis Primers 4, doi:10.1038/nrdp.2018.10 | Ch. 2 | ✅ Crossref + résumé | |
| Lewis2020 | Lewis et al. (2020), Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks, NeurIPS 33, p. 9459–9474, arXiv:2005.11401 | Ch. 1, 2 (II.1.2) | ✅ page des actes NeurIPS + arXiv (16/11) | |
| LandisKoch1977 | Landis & Koch (1977), Biometrics 33(1), doi:10.2307/2529310 | Ch. 2 | ✅ Crossref | |
| Panickssery2024 | Panickssery, Bowman & Feng (2024), arXiv:2404.13076 | Ch. 2 | ✅ arXiv | |
| Popejoy2016 | Popejoy & Fullerton (2016), Nature 538, doi:10.1038/538161a | Intro, Ch. 2 | ✅ Crossref | |
| Richards2015 | Richards et al. (2015), Genet Med 17(5), doi:10.1038/gim.2015.30 | Intro, Ch. 2 | ✅ Crossref | |
| Uda2008 | Uda et al. (2008), PNAS 105(5), doi:10.1073/pnas.0711566105 | Ch. 2 | ✅ Crossref | |
| Wilkinson2016 | Wilkinson et al. (2016), FAIR, Sci Data 3, doi:10.1038/sdata.2016.18 | Ch. 2 | ✅ Crossref | |
| Zheng2023 | Zheng et al. (2023), LLM-as-a-judge, arXiv:2306.05685 | Ch. 2 | ✅ arXiv | |

---

## Journal

| Date | Ce qui a été fait |
|---|---|
| 06/11/2026 | Problématique réécrite à partir de l'introduction ; plan en 5 chapitres ; plan du chapitre 1 proposé |
| 10/11/2026 | Chapitre 3 rédigé (`memoire/chapitre3_pipeline.docx`, 23 p.), chiffres du run réel du 10/11 ; rectificatif R1–R6 joint |
| 10/11/2026 | Chapitre 2 rédigé (`memoire/chapitre2_besoins_methodologie.docx`, 21 p.) ; 13 références ajoutées et vérifiées ; rectificatif RC1–RC9 joint |
| 11/11/2026 | Chapitre 2 révisé selon le plan du template et aligné sur le chapitre 1 ; 8 schémas en formes Word natives (cas d'utilisation, classes, activité) ; logos des technologies ; rectificatif à part (RC1–RC10) |
| 16/11/2026 | Plan du chapitre II restructuré : plan de l'école conservé, couches 0–6 du directeur en fil conducteur, architecture globale ajoutée (II.1.2), traçabilité OS → exigences, numérotation romaine ; spécification des sources et variables rapatriée du chapitre III ; diagramme de classes de l'application déplacé au chapitre V |
