# Conception d'un pipeline de Data Engineering pour un système RAG d'interrogation intelligente de données génomiques : application à l'interprétation des variants ADN

[![CI](https://github.com/Dakar2024/Projet-_de_Memoire/actions/workflows/ci.yml/badge.svg)](https://github.com/Dakar2024/Projet-_de_Memoire/actions/workflows/ci.yml)

Projet de mémoire de **Master 2 Intelligence Artificielle (Data Engineering)**, réalisé par
**MANTSOUAKA MPINDOU Franck Arthur** — <arthur@mantsouaka.tech>.

**Genomica** permet à un professionnel de santé de poser une question en langage naturel sur un
variant de l'ADN (« HBB c.20A>T est-il pathogène ? ») et d'obtenir une réponse **sourcée**, reliée à
la fiche ClinVar, MedGen ou NCBI d'origine. Quand l'information n'est pas dans les sources,
l'assistant le dit au lieu d'inventer.

Derrière cette interface, le cœur du projet est un **pipeline de données** : il collecte chaque mois
les bases publiques de génétique médicale, les normalise, les historise et les contrôle, pour
constituer la base de connaissances que le RAG interroge.

![Page d'accueil de Genomica](.github/images/landing.png)

## Problématique

> Comment concevoir un pipeline de data engineering **générique, reproductible et sobre en
> ressources**, capable de collecter, normaliser et structurer des données génomiques publiques
> hétérogènes, afin de constituer une base de connaissances **fiable, traçable et actualisable**,
> permettant à un système RAG de fournir aux professionnels de santé des réponses en langage naturel
> **pertinentes, sourcées et fidèles** aux données scientifiques sur les variants de l'ADN d'intérêt
> clinique ?

Le périmètre actuel couvre **2 maladies et 18 gènes** :

| Panel | Gènes |
|---|---|
| Cancer du sein (`brca`) | BRCA1, BRCA2, TP53, PALB2, PTEN, CDH1, STK11, ATM, CHEK2, BARD1, RAD51C, RAD51D |
| Drépanocytose et modificateurs (`sickle`) | HBB, BCL11A, HBS1L, MYB, KLF1, G6PD |

**Ce périmètre n'est pas figé.** Les gènes ne sont écrits qu'à un seul endroit
(`PANEL_GENES`, `src/ingestion/config.py`) ; le pipeline, le RAG et l'application les y lisent.
- **Ajouter une maladie** = ajouter une entrée (la liste de ses gènes). Le DAG Airflow du panel est
  généré automatiquement, avec la même chaîne, les mêmes contrôles et le même modèle Gold.
- **Ajouter une source** = écrire son module de collecte et sa normalisation en Silver. Le reste est
  réutilisé tel quel : protocole de partition, contrôles qualité, orchestration, Gold, indexation,
  application.

## Sources de données

| Source | Ce qu'elle apporte | Accès |
|---|---|---|
| **ClinVar** (NCBI) | Les variants et leur signification clinique (pathogène, bénin, VUS…), avec le niveau de preuve (étoiles) | Archive mensuelle complète `variant_summary` (~9 millions de lignes), immuable donc rejouable |
| **NCBI Gene** | La fiche de chaque gène : nom, localisation, résumé | API E-utilities |
| **RefSeq** (NCBI) | Les transcrits de référence, pour normaliser la notation des variants (HGVS) | API E-utilities (`nuccore`) |
| **MedGen** (NCBI) | Les maladies : définition, numéros OMIM, modes de transmission | API E-utilities |
| **HPO** | Les signes cliniques (phénotypes) associés à chaque gène | Fichier de la release taguée + API `ontology.jax.org` |

Toutes ces sources sont publiques et ne contiennent **aucune donnée patient**.

## Architecture globale

```mermaid
flowchart LR
    subgraph SRC["Sources publiques"]
        CV[ClinVar]
        NG[NCBI Gene]
        RS[RefSeq]
        MG[MedGen]
        HP[HPO]
    end

    subgraph PIPE["Pipeline de données · Airflow 3 + Polars + Delta Lake sur MinIO"]
        RAW[("raw<br/>tel que reçu")]
        BRZ[("bronze<br/>Parquet")]
        SIL[("silver<br/>10 tables Delta<br/>historique SCD2")]
        GLD[("gold<br/>étoile analytique<br/>+ fiches RAG")]
        RAW --> BRZ --> SIL --> GLD
    end

    subgraph RAG["RAG"]
        IDX["Indexation<br/>PubMedBERT (ONNX)"]
        VEC[("PostgreSQL<br/>+ pgvector")]
        API["API RAG<br/>Litestar"]
        LLM["Groq<br/>gpt-oss-20b / 120b"]
        IDX --> VEC
        API --> VEC
        API --> LLM
    end

    subgraph APP["Application Genomica"]
        BE["Backend<br/>Litestar + Piccolo"]
        DB[("PostgreSQL<br/>comptes, conversations")]
        FE["Frontend<br/>TanStack Start"]
        FE --> BE --> DB
    end

    SRC --> RAW
    GLD --> IDX
    GLD -->|analytique| BE
    BE -->|clé d'API| API
    PIPE -. métriques .-> MON["Prometheus + Grafana<br/>alertes e-mail"]
```

| Brique | Rôle |
|---|---|
| **raw** | Copie fidèle de la source, jamais modifiée : tout retraitement repart d'elle sans rappeler les API |
| **bronze** | Même contenu, en Parquet, noms de colonnes uniformisés |
| **silver** | Données filtrées (panel, GRCh38), dédoublonnées, typées, reliées (variant – gène – maladie – phénotype) et **historisées** (SCD2 : une reclassification garde l'ancienne version et sa date de fin) |
| **gold** | Modèle en étoile pour l'analytique (faits variants, maladies, reclassifications ; dimensions) et une fiche texte par variant, maladie et gène pour le RAG |
| **RAG** | Recherche (identifiants exacts + filtres + similarité vectorielle), puis réponse rédigée à partir des seules fiches, et contrôles déterministes avant affichage |
| **Genomica** | Comptes validés par un administrateur, assistant conversationnel, tableau de bord analytique |

Garanties du pipeline :
- **Idempotence** : chaque partition suit le protocole `begin → données → manifest → _SUCCESS` ;
  un rejeu donne le même résultat, sans doublon.
- **Qualité avant écriture** (write-audit-publish) : le Silver est contrôlé avant d'être publié,
  `quality_check_gold` bloque la suite si le Gold ne reflète pas le Silver.
- **Mois en cours uniquement** : un mois passé est refusé.
- **Index sans interruption** : la nouvelle génération de l'index est construite à côté de l'ancienne
  puis basculée d'un coup ; une bascule qui supprimerait plus de 5 % des fiches est refusée.

## Diagrammes de l'application

### Cas d'utilisation

```mermaid
flowchart LR
    PRO(["Professionnel de santé"])
    ADM(["Administrateur"])
    AF(["Airflow (planificateur)"])

    subgraph G["Genomica"]
        UC1([Demander un accès])
        UC2([Se connecter])
        UC3([Poser une question sur un variant])
        UC4([Consulter les sources citées])
        UC5([Exporter une conversation PDF / CSV])
        UC6([Explorer l'analytique ClinVar])
        UC7([Valider ou refuser une demande d'accès])
        UC8([Se connecter avec double authentification])
        UC9([Suspendre un compte, régler les quotas])
        UC10([Suivre l'usage et la qualité du service])
    end

    UC11([Collecter et publier le mois en cours])

    PRO --- UC1 & UC2 & UC3 & UC4 & UC5 & UC6
    ADM --- UC8 & UC7 & UC9 & UC10
    AF --- UC11
    UC3 -. inclut .-> UC4
```

### Classes (données de l'application)

```mermaid
classDiagram
    direction LR
    class User {
        UUID id
        email
        hashed_password  Argon2
        role  admin | user
        status  pending_review | active | rejected | suspended
        profession
        daily_quota_override
        totp_secret
    }
    class EmailVerificationToken {
        token_hash  SHA-256
        expires_at
    }
    class PasswordResetToken {
        token_hash  SHA-256
        expires_at
    }
    class MfaRecoveryCode
    class Conversation {
        title
        pinned
        deleted_at
    }
    class Message {
        role  user | assistant
        content
        status
        archive
    }
    class MessageSource {
        doc_id
        significance
        clinvar_url
        refseq_url
    }
    class Feedback {
        rating
        comment
    }
    class DailyUsage {
        day
        used
    }
    class UsageEvent {
        status
        cost_usd
        latency_ms
    }
    class AuditLog {
        action
        target_type
    }
    class AppSettings {
        registration_mode
        default_daily_quota
        conversation_retention_days
    }

    User "1" --> "*" EmailVerificationToken
    User "1" --> "*" PasswordResetToken
    User "1" --> "*" MfaRecoveryCode
    User "1" --> "*" Conversation
    Conversation "1" --> "*" Message
    Message "1" --> "*" MessageSource
    Message "1" --> "0..1" Feedback
    User "1" --> "*" DailyUsage
    User "1" --> "*" UsageEvent
    User "1" --> "*" AuditLog : auteur
```

### Séquence : une question posée dans Genomica

```mermaid
sequenceDiagram
    actor P as Professionnel
    participant F as Frontend
    participant B as Backend
    participant R as API RAG
    participant V as pgvector
    participant L as Groq (LLM)

    P->>F: « HBB c.20A>T est-il pathogène ? »
    F->>B: POST /api/assistant/questions (cookie de session)
    B->>B: session, quota du jour
    B->>R: POST /v1/questions (X-API-Key)
    R->>R: règles déterministes : identifiants, gène hors panel, salutation
    R->>L: analyse (gpt-oss-20b) : signification demandée, traduction
    R->>V: identifiants exacts + filtres + similarité (k = 10)
    V-->>R: fiches ClinVar / MedGen / gène
    R->>L: rédaction (gpt-oss-120b) à partir des fiches D1…Dn
    R->>R: contrôles : citations, identifiants, sinon refus
    R-->>B: réponse + sources
    B->>B: enregistre la conversation et l'usage
    B-->>F: réponse
    F-->>P: réponse et cartes de sources cliquables
```

## Genomica en images

| Assistant | Analytique |
|---|---|
| ![Assistant : réponse sourcée](.github/images/assistant.png) | ![Explorateur analytique ClinVar](.github/images/analytics.png) |

L'assistant cite chaque fiche utilisée (ClinVar, transcrit RefSeq). L'analytique est un explorateur
à filtrage croisé : un clic sur un gène, une classe, un niveau d'étoiles ou un type de variant filtre
tous les graphiques.

## Technologies

| Domaine | Technologies |
|---|---|
| Données | ![Python](https://img.shields.io/badge/Python_3.12-3776AB?logo=python&logoColor=white) ![Airflow](https://img.shields.io/badge/Apache_Airflow_3-017CEE?logo=apacheairflow&logoColor=white) ![Polars](https://img.shields.io/badge/Polars-CD792C?logo=polars&logoColor=white) ![Delta Lake](https://img.shields.io/badge/Delta_Lake-00ADD4) ![Parquet](https://img.shields.io/badge/Parquet-50ABF1?logo=apacheparquet&logoColor=white) ![MinIO](https://img.shields.io/badge/MinIO-C72E49?logo=minio&logoColor=white) |
| RAG | ![PostgreSQL](https://img.shields.io/badge/PostgreSQL_+_pgvector-4169E1?logo=postgresql&logoColor=white) ![ONNX](https://img.shields.io/badge/PubMedBERT_ONNX-005CED?logo=onnx&logoColor=white) ![Groq](https://img.shields.io/badge/Groq-F55036) ![Litestar](https://img.shields.io/badge/Litestar-202235) |
| Backend | ![Litestar](https://img.shields.io/badge/Litestar-202235) ![Pydantic](https://img.shields.io/badge/Pydantic-E92063?logo=pydantic&logoColor=white) ![Redis](https://img.shields.io/badge/Redis-FF4438?logo=redis&logoColor=white) ![uv](https://img.shields.io/badge/uv-DE5FE9?logo=uv&logoColor=white) |
| Frontend | ![React](https://img.shields.io/badge/React-149ECA?logo=react&logoColor=white) ![TanStack](https://img.shields.io/badge/TanStack_Start-FF4154?logo=tanstack&logoColor=white) ![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white) ![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?logo=tailwindcss&logoColor=white) ![Bun](https://img.shields.io/badge/Bun-000000?logo=bun&logoColor=white) ![Vite](https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white) |
| Exploitation | ![Docker](https://img.shields.io/badge/Docker_Compose-2496ED?logo=docker&logoColor=white) ![nginx](https://img.shields.io/badge/nginx-009639?logo=nginx&logoColor=white) ![Prometheus](https://img.shields.io/badge/Prometheus-E6522C?logo=prometheus&logoColor=white) ![Grafana](https://img.shields.io/badge/Grafana-F46800?logo=grafana&logoColor=white) ![GitHub Actions](https://img.shields.io/badge/GitHub_Actions-2088FF?logo=githubactions&logoColor=white) |

## Démarrer le projet à la main

Chaque partie démarre seule. Ordre conseillé : **pile de données → RAG → backend → frontend**.

### Prérequis

- Docker avec Docker Compose v2 ; Python 3.12 ; [uv](https://docs.astral.sh/uv/) ; [Bun](https://bun.sh).
- Une adresse e-mail pour l'API NCBI (clé NCBI facultative : 10 requêtes/s au lieu de 3).
- Une clé Groq (offre gratuite) pour les réponses du RAG.

### 1. Pipeline de données et RAG (racine du dépôt)

```bash
cp .env.example .env          # puis remplir les valeurs (commentées dans le fichier) ; chmod 600 .env
docker compose --env-file .env up -d --build                       # Airflow, MinIO, RAG
docker compose --env-file .env --profile monitoring up -d          # + Prometheus et Grafana
docker compose ps                                                  # tout doit être « healthy »
```

Dans Airflow (http://127.0.0.1:8080, utilisateur `admin`), activer les DAG : l'acquisition du mois
en cours part aussitôt, puis chaque 10 du mois. Lancement à la main :

```bash
docker compose exec airflow-scheduler airflow dags trigger dag_acquisition_sources
```

### 2. Interroger le RAG sans l'interface Genomica

L'API RAG n'est joignable que depuis la machine (`127.0.0.1:8090`) et exige la clé `RAG_API_KEY`
du `.env` :

```bash
set -a; . ./.env; set +a
curl -s http://127.0.0.1:8090/health
curl -s -H "X-API-Key: $RAG_API_KEY" -H 'Content-Type: application/json' \
  -d '{"question": "Quelle est la signification clinique de HBB c.20A>T ?"}' \
  http://127.0.0.1:8090/v1/questions
```

Corps accepté : `question` (1 à 1 000 caractères), `lang` (`fr` | `en`, facultatif), `trace`
(`true` ajoute la trace de recherche). La réponse contient `status`, `answer`, `sources`, `language`
et les durées par étape. Pour lancer l'API RAG hors Docker, en développement :
`uvicorn app:app --port 8000 --reload` depuis la racine (voir `app.py`).

### 3. Backend Genomica (`apps/backend`)

```bash
cd apps/backend
cp .env.example .env          # RAG_API_KEY, base, e-mail, clés du lac en lecture
docker compose up -d --build  # API (migrations appliquées au démarrage), worker, PostgreSQL, Redis
docker compose logs -f api
```

Le code est monté dans le conteneur et rechargé à chaque modification. Pour les outils en local :
`uv sync`, puis `make lint` et `make test`.

Documentation interactive des endpoints : **http://127.0.0.1:8100/docs**.

### 4. Frontend Genomica (`apps/frontend`)

```bash
cd apps/frontend
cp .env.example .env          # VITE_USE_MOCKS=false et API_PROXY_TARGET=http://localhost:8100 pour le vrai backend
bun install
bun run dev                   # http://127.0.0.1:3001
```

Avec `VITE_USE_MOCKS=true`, le frontend tourne seul, sur des données simulées.

### Endpoints du backend

Tous sous `/api`, sauf `/health`. Les routes de l'assistant et de l'analytique exigent une session
active ; celles de `/admin` exigent le rôle administrateur.

| Domaine | Endpoints |
|---|---|
| Comptes | `POST /auth/register` · `POST /auth/verify-email` · `POST /auth/resend-verification` · `POST /auth/login` · `DELETE /auth/logout` · `POST /auth/forgot-password` · `POST /auth/reset-password` |
| Profil | `GET` `PATCH /auth/me` · `GET` `PUT` `DELETE /auth/me/avatar` · `PATCH /auth/me/password` · `DELETE /me` · `GET /me/usage` |
| Administrateur (connexion) | `POST /auth/admin/login` · `POST /auth/admin/totp/setup` · `POST /auth/admin/totp/enable` · `POST /auth/admin/totp/verify` |
| Assistant | `POST /assistant/questions` · `GET /assistant/conversations` · `GET` `PATCH` `DELETE /assistant/conversations/{id}` · `POST /assistant/conversations/{id}/rewind` · `PUT /assistant/messages/{id}/feedback` |
| Analytique | `GET /panels` (public) · `GET /analytics/explorer` · `GET /analytics/genes/{symbol}` · `GET /analytics/reclassifications` |
| Administration | `GET /admin/dashboard` · `GET /admin/users` · `GET` `PATCH` `DELETE /admin/users/{id}` · `POST /admin/users/{id}/suspend` · `POST /admin/users/{id}/activate` · `GET /admin/requests/` · `POST /admin/requests/{id}/approve` · `POST /admin/requests/{id}/reject` · `GET /admin/domains/{domain}/accounts` · `POST /admin/domains/{domain}/suspend` · `GET /admin/activity` · `GET /admin/analytics` · `GET /admin/audit` · `GET` `PATCH /admin/settings` |

### Ports et sécurité

| Service | Adresse |
|---|---|
| Frontend | http://127.0.0.1:3001 |
| Backend | http://127.0.0.1:8100 |
| API RAG (passerelle nginx) | http://127.0.0.1:8090 |
| Airflow | http://127.0.0.1:8080 |
| Grafana | http://127.0.0.1:3000 |
| Console MinIO | http://127.0.0.1:9011 |

- **Tous les ports sont liés à `127.0.0.1`** : rien n'est joignable depuis le réseau. L'API RAG n'est
  jamais exposée publiquement : seul le backend l'appelle, avec sa clé.
- Backend : CORS limité à `ALLOWED_ORIGINS`, contrôle de l'origine contre le CSRF, cookie de session
  `HttpOnly`, limitation du débit par IP (partagée dans Redis), mots de passe Argon2, double
  authentification de l'administrateur, journaux sans le texte des questions.
- RAG : clé comparée en temps constant, base en lecture seule (`rag_reader`), sorties réseau
  uniquement par un proxy autorisé, documents présentés au modèle sous des étiquettes neutres
  (défense contre l'injection de prompt).
- Secrets uniquement dans `.env` (ignoré par Git) ; `.env.example` ne contient que des valeurs vides.

## Orchestration (Airflow)

| DAG | Rôle | Déclenchement |
|---|---|---|
| `dag_acquisition_sources` | Télécharge ClinVar et HPO, communs aux panels | Le 10 de chaque mois à 06:00 UTC |
| `dag_genomic_pipeline_brca` / `_sickle` | Un DAG par panel, généré depuis la configuration : sources NCBI, raw → bronze → silver → gold, contrôles, indexation RAG | À la fin de l'acquisition |
| `dag_rappel_acquisition` | Rappels e-mail avant le run mensuel | Planifié |

| Liste des DAG | Un DAG de panel : ses 16 tâches et ses derniers runs |
|---|---|
| ![Airflow : liste des DAG](.github/images/airflow-dags.png) | ![Airflow : DAG du panel cancer du sein](.github/images/airflow-dag.png) |

Guide de prise en main (lancer un run, lire un échec, relancer une tâche) : `reference/guide_airflow.md`.

## Monitoring

Prometheus collecte les métriques d'Airflow, des conteneurs et des données (variants courants,
documents RAG, reclassifications, âge des partitions, espace disque) ; Grafana les affiche dans trois
tableaux : vue d'ensemble, exécution, infrastructure. Quatre alertes partent par e-mail : aucun run
réussi depuis 40 jours, disque presque plein, conteneur proche de sa limite mémoire, cible de
monitoring injoignable. Chaque run de panel envoie aussi un e-mail de succès ou d'échec.

![Grafana : vue d'ensemble](.github/images/grafana-vue-ensemble.png)

![Grafana : exécution des runs](.github/images/grafana-execution.png)

## Évaluation

| Mesure | Résultat |
|---|---|
| Justesse du pipeline : 400 variants tirés au hasard, comparés à l'API ClinVar | **400/400** conformes (IC de Wilson 95 % : 99,05 – 100 %) |
| Robustesse : 6 pannes provoquées (conteneur tué, disque plein, source coupée, archive tronquée, double déclenchement, mois passé) | 6/6 maîtrisées ; défauts trouvés et corrigés |
| Fidélité des réponses (annotation humaine, modèle retenu `gpt-oss-120b`) | **0,918** ; abstention à tort 2,9 % ; rejet 4,3 % |
| Questions avec identifiant (HGVS, rs) | rappel de la recherche **1,00** ; 20/20 en anglais |
| Coût | **0 $ par question** (offre gratuite de Groq), CPU seul |

Chaque choix (modèle d'embedding, modèles de langage, prompt, bilinguisme) a été décidé par une
mesure, avec une règle de décision écrite **avant** la mesure. Détails et limites : `reference/`
(`rapport_e3b.md`, `resultats_e3a.md`, `mesure_recherche_e2a.md`, `resultats_mesure_bilingue.md`).

## Tests et intégration continue

```bash
pytest -q && pytest tests_airflow -q                              # pipeline et RAG (sans réseau)
cd apps/backend && uv run pytest -q && make test-integration      # backend (unitaires, puis PostgreSQL + Redis jetables)
cd apps/frontend && bun x tsc --noEmit && bun run test            # frontend
```

La CI GitHub Actions rejoue à chaque push : tests du pipeline et du RAG, structure des DAG, ruff et
pyright bloquants, backend (ruff, pyright, tests), frontend (tsc, vitest), audit des dépendances
(`pip-audit`) et scan des images Docker (Trivy). Les actions sont épinglées par SHA.

## Exploitation

| Besoin | Où regarder |
|---|---|
| Mettre en ligne (déploiement automatique à chaque push sur `main`) | `deploy/README.md` |
| Sauvegarder le lac, Airflow et la base vectorielle | `./scripts/sauvegarde.sh` (rotation des 4 dernières copies) |
| Vérifier qu'une sauvegarde se restaure | `./scripts/verifier_restauration_rag.sh`, `./scripts/verifier_restauration_lac_airflow.sh` |
| Tout restaurer | `./scripts/restaurer.sh` |
| Reprendre après un incident (mois manqué, échec, table corrompue) | `reference/procedure_reprise.md` |
| Alertes e-mail (Resend) | variables `RESEND_API_KEY`, `ALERT_FROM`, `ALERT_EMAIL` du `.env` ; test : DAG `dag_test_alerte` |
| Détails du RAG (index, API, mesures) | `RAG/README.md` |
| Détails de l'application | `apps/backend/README.md`, `apps/frontend/README.md` |

## Structure du dépôt

```
src/              logique du pipeline : connecteurs, passages de couches, contrôles qualité, monitoring
scripts/          un script d'ingestion par source (écrit dans raw), sauvegarde et restauration
dags/             DAG Airflow : acquisition mensuelle + un DAG par panel
RAG/              indexation, recherche, génération, contrôles, API, expériences de mesure
apps/backend/     API Genomica (Litestar) : comptes, assistant, analytique, administration
apps/frontend/    interface Genomica (TanStack Start)
docker/           images et configuration : Airflow, MinIO, RAG, Prometheus, Grafana
reference/        décisions, mesures, audits et procédures, avec leurs sources
tests/            tests du pipeline ; tests_airflow/ : structure des DAG
```

## Auteur

**MANTSOUAKA MPINDOU Franck Arthur** — Master 2 Intelligence Artificielle (Data Engineering) —
<arthur@mantsouaka.tech>

Genomica est une aide à la consultation de bases publiques. Elle ne remplace pas l'interprétation
clinique d'un biologiste.
