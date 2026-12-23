# À faire

Ce qui n'est pas encore fait. Les audits complets sont dans `reference/audit_securite.md`,
`reference/audit_production.md` et `reference/audit_devops_compose.md` ; ce qui est livré se lit dans
`CLAUDE.md` et les rapports de `reference/`.

**Dernière vérification :** 19 novembre 2026, chaque ligne confrontée à l'état réel du dépôt, du lac
et de Prometheus.

---

## 1. Migration sur un VPS (décidée le 17/11/2026)

Tout le projet part sur un VPS. Seul le frontend sera public (création de comptes) ; Airflow, Grafana,
MinIO et l'API restent privés (tunnel SSH ou WireGuard).

- [ ] **Choisir la destination de la copie hors machine** (D1) : disque externe ou hôte distant, puis
      `COPIE_EXTERNE=… ./scripts/sauvegarde.sh` et une vérification de restauration sur cette copie.
      Le reste du niveau 1 est appliqué (18/11, `9e3baa9`, `4b3f2cd`).
- [ ] **`compose.prod.yaml`** : code embarqué dans les images (B4), proxy TLS devant le frontend seul,
      API jamais exposée.
- [ ] **Durcissement du serveur** : SSH par clé seulement, pare-feu (80, 443, SSH), administration par tunnel.
- [ ] **Copie des volumes, pas de réingestion** : les mois passés ne se rejouent pas (archives ClinVar
      antérieures à 2023, règle « mois en cours uniquement »). Restauration vérifiée par
      `scripts/verifier_restauration_*.sh` avant bascule.
- [ ] **RGPD du frontend public** : mention d'information, suppression de compte (déjà `DELETE /api/me`),
      durée de conservation des conversations (aujourd'hui sans limite) à justifier ou à borner.
- [ ] **MinIO sans maintenance** : risque accepté jusqu'à la soutenance tant qu'il reste sur le réseau
      interne, à écrire dans `reference/` ; remplacement ensuite (niveau 3 de l'audit DevOps).

## 2. Pipeline de données

- [ ] **Bascule atomique de l'index RAG : preuve au run du 10/12** (déployée le 19/11, R1 à R4 tenues,
      `reference/bascule_index_rag.md`) : vérifier dans l'e-mail de succès « génération 2 publiée » pour
      chaque panel, et que l'API a répondu pendant l'indexation.
- [ ] **Nom de maladie contenant un `;`** (variant `235216`, « … t(12;21) … ») : la maladie est gardée
      sans nom, et journalisée depuis le 17/11. Corriger le découpage seulement si les cas se multiplient.
      Cas voisin, compté dans la même statistique : si le nombre de groupes `|` diffère entre noms et
      identifiants, le variant perd **toutes** ses maladies (filtre de `_build_clinvar_variant_disease`) ;
      0 cas en novembre.

## 3. Qualité et CI

- [ ] **Image Airflow : 19 failles critiques corrigeables** (paquets Debian de l'image de base) : épingler une
      image de base récente par empreinte (B1/B2 de l'audit DevOps), reconstruire, recette, puis passer
      `airflow` en `blocking: true` dans le job `images` de la CI. Détail : `reference/scan_images.md`.
- [ ] **Image rag-api : 4 failles hautes** dans les paquets Debian de `python:3.12-slim` : nouvelle empreinte.
- [ ] **`transformers` 4.57.6 de l'image d'export** (`docker/embeddings/requirements-export.txt`) : 7 avis
      (PYSEC-2025-217, PYSEC-2026-2288 à 2290, 3929, 4174, CVE-2026-145808 publié le 06/12/2026), acceptés dans
      la CI car aucun chemin n'est utilisé (modèles épinglés par SHA, pas de `Trainer`, torch 2.14.1, jamais
      `transformers serve` : l'image ne lance que `export_model.py`). Passer en ≥ 5.10 change sans doute l'export
      ONNX, donc l'empreinte du modèle et tout l'index : à décider par mesure (canari), pas en passant.

## 4. RAG — terminer les mesures

Les mesures passent par Groq (candidats) et Gemini (juge) : décision du 20/10, code reporté sur cette
branche le 20/11. OpenRouter est retiré le 20/11 (`reference/fournisseurs_llm.md`). Avant E2a : clés Groq
et Gemini régénérées ; dossiers `e2a-groq` et `e3a-groq` créés sur l'hôte le 20/11.

- [ ] **Lancer E3a** avec le juge Gemini. Fixe `llm.generation_profile`, encore provisoire. Aucune sortie
      `e3a-groq/` à ce jour.
- [ ] **Annoter les 40 réponses** (environ 1 h 30, `annoter`) sans ouvrir `echantillon.json`.
- [ ] **Refaire la recette E2b avec le modèle retenu**, avec une **nouvelle série de contrôle P4**
      (l'actuelle est compromise). Dernière recette : échec P2 19/20 et P3 9/10.
- [ ] **Décider du nettoyage des listes de phénotypes** (« Autosomal dominant inheritance »,
      « Middle age onset » occupent des places sur dix) d'après la première mesure E3a.
- [x] **E3b — niveau 7a** (23/12/2026) : 11/11 fiches conformes au concept près (7/11 au libellé exact :
      renommages ClinVar), rejouable par `scripts/verifier_justesse.py --confronter`. Recommandé : rouvrir
      soi-même deux fiches avant la soutenance.
- [ ] **E3a — annotation complémentaire du modèle retenu** (`reference/regle_annotation_complementaire_e3a.md`) :
      **reportée en perspective** (décision de l'étudiant du 23/12/2026 : pas de changement à la veille de la
      soutenance ; la fidélité publiée reste celle des 14 réponses annotées). Pour la reprendre : remplir les
      9 fiches de `data/experiments/e3a-groq/complement_120b/pages/` (41 réponses, 174 affirmations, ~2 h), puis `complement-importer` et `complement-evaluer`, et reporter dans `reference/resultats_e3a.md`.
- [ ] **E3c — audit général et politique de garantie** : spec, plan, implémentation.
- [ ] **Fusion des branches** vers `main`, avec accord. `reference/recette_e2b.md` est sur `main`
      (04d5973) mais pas sur `qualite/clean-code` : la fusion le ramènera.

## 5. Application web (`apps/`)

Livrés : comptes (inscription, vérification, connexion, administration, suppression) et assistant
(relais RAG, quotas, historique).

- [ ] **Analytique** : DuckDB sur `gold/analytique` avec un compte MinIO en lecture seule, `/api/panels` et
      `/api/analytics/*`, puis retirer `VITE_PANELS_FIXTURE` (encore utilisé par `src/shared/api/backend.ts`).
- [ ] Ensuite : administration complète, préférences, SSO Entra ID, filtre par panel (après évolution du
      RAG), traductions anglaises.
- [ ] **Design des e-mails** (alerte d'échec, rappels J-2 et jour J), une fois le design de l'application
      validé : tout est dans `dags/common/emails.py`.

## 6. Sécurité (critique dès la mise sur le VPS)

Références : `reference/audit_securite.md`.

- [ ] **TLS sur MinIO**, endpoint en `https://` (T1).
- [ ] **Accès à Airflow** par tunnel seulement, ou proxy TLS avec authentification (D2) ; gestionnaire
      d'authentification de production (S7 de l'audit DevOps).
- [ ] **Secrets par fichiers montés** plutôt que par variables d'environnement (D5).

## 7. RAG — durcissements différés

- [ ] **Verrou de l'image d'export hors x86_64**, si l'export doit tourner ailleurs.
- [ ] **Sortir les tests d'intégration de la base de production** (panel `test_integration` dans
      `rag-postgres`). La recherche filtre déjà sur les panels réels.
- [ ] **Automatiser l'aller-retour indexation + rejeu** (spec E1 §7.3), prouvé à la main le 04/10.
- [ ] **Journaliser la déconnexion du client** avant la réponse (seuls `late_error` et `late_result`
      le sont).

## Fait depuis la vérification du 16/10

- **Mesure E2a** (20/11/2026) : `groq-gpt-oss-20b` retenu comme modèle d'analyse
  (`reference/mesure_recherche_e2a.md`).
- Bascule atomique de l'index RAG déployée (19/11) : sauvegarde, migration (2,4 s), R3 89/89 questions
  identiques, R4 p95 +2,3 % après correction d'une régression de +126 % (vue non parallélisée), 31 tests
  d'intégration verts sur la pile, restauration conforme. Détail : `reference/bascule_index_rag.md`.
- pyright bloquant en CI sur le RAG aussi (19/11) : 78 erreurs → 0, sans changement de comportement.
- `explode` de Polars avec `empty_as_null=True` explicite (19/11) : comportement actuel figé avant Polars 2.0,
  qui changera la valeur par défaut.

- Monitoring au run du 10/11 : les métriques de tâches existent (40 séries `airflow_task_duration`).
  Pic du scheduler sur 15 jours : 1,96 Go sur 3 Go (65 %), sous le seuil d'alerte de 90 % : pas de
  recalibrage nécessaire.
- D-E3b-4 appliqué au Gold RAG par le run du 10/11 (20 824 documents BRCA re-vectorisés pour ce seul motif).
- Pipeline : reclassifications, historique RAG, P19 et typage Silver (14/11), maladies désalignées
  comptées (17/11, `29bc7dd`).
- `ruff` bloquant depuis le 26/10.
- Niveau 1 de l'audit DevOps (18/11) : Airflow ne lit plus `.env`, secrets des tâches au seul scheduler,
  sauvegarde en lecture seule avec les modèles, restauration vérifiée.
- Scan Trivy des images en CI (18/11) : bloquant pour `rag-api` (`certifi` corrigé), informatif pour
  Airflow et MinIO (`reference/scan_images.md`).
- pyright bloquant en CI sur le pipeline (18/11) : 112 erreurs → 0, sans changement de comportement hormis
  deux échecs devenus explicites (expéditeur SMTP absent, XML VCV sans `VariationID`).
- Tableau Grafana « exécution » (18/11) : ses quatre panneaux de tâches lisaient des compteurs StatsD
  nés à 1, que `increase()` ignore (0, `NaN`, `+Inf`), et remis à zéro à chaque redémarrage de
  `statsd-exporter`. Ils lisent désormais le dernier run de chaque DAG dans la base d'Airflow
  (`genomics_last_run_*`, `monitoring-exporter`).
