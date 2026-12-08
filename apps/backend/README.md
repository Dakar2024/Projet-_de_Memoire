# Backend Genomica — Litestar + Piccolo + PostgreSQL

Backend for frontend de l'application Genomica, construit sur le starter imposé
[`Dakar2024/api-starter-Litestar`](https://github.com/Dakar2024/api-starter-Litestar).
Modèle de données et logique métier : [`MODELISATION_BACKEND.md`](MODELISATION_BACKEND.md).

**Écarts avec le starter** : uv au lieu de `requirements.txt` ; PyJWT au lieu de `python-jose`
(GHSA-3qf3-8w2g-rqmx, sans correctif) ; routes métier sous `/api` ; erreurs `{"error", "message"}` ;
JSON en camelCase (`core/schemas.py`) ; compteurs de débit dans Redis ; plus de MinIO public ; la photo de profil est réencodée par Pillow et stockée en base.

---

## Stack

| Couche | Technologie |
|---|---|
| Framework | [Litestar](https://litestar.dev) — async ASGI, OpenAPI auto-généré |
| ORM & Migrations | [Piccolo](https://piccolo-orm.com) — async, migrations intégrées |
| Base de données | PostgreSQL 16 |
| Auth | JWT PyJWT (HTTP-only cookie) + Argon2 (hachage mot de passe) |
| Validation | Pydantic v2 + pydantic-settings |
| Email | aiosmtplib + Jinja2 (templates HTML), Resend en SMTP |
| Tests | Pytest + Litestar TestClient |
| Task queue | [Huey](https://huey.readthedocs.io) + Redis — tâches async et cron jobs |
| Serveur prod | Uvicorn (`--workers 2`) |
| Outillage | uv (`uv.lock`), ruff, pyright |

---

## Structure

```
api-starter/
│
├── app.py                  # Entrypoint — instancie l'app Litestar
├── pyproject.toml · uv.lock
├── Dockerfile
├── compose.yml             # API + worker + PostgreSQL + Redis
├── Makefile                # Commandes dev
│
├── core/                   # Utilitaires partagés entre toutes les features
│   ├── settings.py         # Variables d'environnement (pydantic-settings)
│   ├── database.py         # Connexion PostgreSQL + registre des migrations Piccolo
│   ├── exceptions.py       # Hiérarchie d'erreurs + handlers HTTP
│   ├── guards.py           # session_guard, active_user_guard, admin_guard
│   ├── security.py         # contrôle d'Origin (CSRF), IP du client, limites par e-mail/IP
│   ├── redis.py            # client Redis partagé
│   ├── mail.py             # send_email() — transport SMTP générique
│   ├── schemas.py          # CamelModel, base des schémas (camelCase sur le réseau)
│   └── worker.py           # instance Huey
│
├── features/               # Un dossier par domaine métier
│   └── auth/               # Feature authentification (incluse par défaut)
│       ├── controller.py   # Routes HTTP (/auth/*, /users/*)
│       ├── service.py      # Logique métier (stubs à implémenter)
│       ├── schemas.py      # Pydantic request/response models
│       ├── tables.py       # Tables Piccolo (User, PasswordResetToken)
│       ├── helpers.py      # JWT, hachage, user_to_response, email helpers
│       ├── exceptions.py   # Exceptions spécifiques auth
│       ├── piccolo_app.py  # Déclaration des tables pour les migrations
│       ├── templates/      # Templates HTML des emails (Jinja2)
│       │   └── reset_password.html
│       └── test_*.py       # Tests Pytest, à côté du code testé
│
└── scripts/
    └── new_feature.py      # Générateur de feature (voir Makefile)
```

---

## Démarrage rapide

### Prérequis
- Docker + Docker Compose, avec la pile données/RAG du dépôt démarrée : `compose.yml` rejoint ses
  réseaux externes `genomique_rag-api-ingress` (passerelle RAG) et `genomique_lake-app-ingress` (MinIO).
- [uv](https://docs.astral.sh/uv/) pour le développement local (Python 3.13 installé par uv).

### 1. Configurer

```bash
cp .env.example .env   # remplir SECRET_KEY, POSTGRES_PASSWORD, ADMIN_*, MAIL_*
```

### 2. Lancer avec Docker

```bash
make up
```

- **API** → http://localhost:8100 (8000 est pris par Portainer sur cette machine)
- **Docs** → http://localhost:8100/docs
- **PostgreSQL** → 127.0.0.1:5433

Les migrations sont appliquées au démarrage ; le code est monté et rechargé à chaud.

### 3. Tests et lint

```bash
make test               # tests unitaires, sans base ni Redis
make test-integration   # PostgreSQL et Redis jetables (compose.test.yml), puis tests marqués integration
make lint               # uv run ruff check . && uv run pyright
```

> Sous WSL, ne pas créer le `.venv` dans la copie `C:` si uv est aussi utilisé depuis Windows :
> les binaires d'un environnement ne servent pas à l'autre.

---

## Variables d'environnement

Copier `.env.example` → `.env` et remplir les champs. Les champs sans valeur par défaut sont **obligatoires** — l'API refusera de démarrer si l'un d'eux est manquant.

| Variable | Obligatoire | Description |
|---|---|---|
| `POSTGRES_USER` | Oui | Utilisateur PostgreSQL |
| `POSTGRES_PASSWORD` | Oui | Mot de passe PostgreSQL |
| `POSTGRES_DB` | Oui | Nom de la base de données |
| `SECRET_KEY` | Oui | Clé de signature JWT |
| `ADMIN_EMAIL` | Oui | Email du compte admin créé au démarrage |
| `ADMIN_PASSWORD` | Oui | Mot de passe du compte admin |
| `APP_NAME` | Non | Nom affiché dans les emails et l'OpenAPI |
| `ALLOWED_ORIGINS` | Non | Liste JSON des origines CORS autorisées |

---

## Ajouter une feature

```bash
make feature name=clients
```

Génère automatiquement dans `features/clients/` :

```
controller.py   service.py   schemas.py   tables.py
helpers.py      exceptions.py   piccolo_app.py
test_clients.py   templates/   migrations/
```

Ensuite :

1. **Implémenter** `features/clients/service.py`
2. **Enregistrer la table** dans `core/database.py` :
   ```python
   APP_REGISTRY = AppRegistry(apps=[
       "features.auth.piccolo_app",
       "features.clients.piccolo_app",  # ← ajouter
   ])
   ```
3. **Enregistrer le controller** dans `app.py` :
   ```python
   from features.clients.controller import ClientsController

   app = Litestar(
       route_handlers=[..., ClientsController],
   )
   ```
4. **Créer la migration** :
   ```bash
   make migration app=clients
   ```

---

## Commandes Makefile

| Commande | Description |
|---|---|
| `make up` | Lance tous les services Docker |
| `make down` | Arrête les services Docker |
| `make logs` | Affiche les logs de l'API |
| `make dev` | Serveur local avec hot-reload |
| `make install` | Installe les dépendances (`uv sync`) |
| `make migrate` | Applique toutes les migrations |
| `make migration app=xxx` | Génère une migration pour la feature `xxx` |
| `make feature name=xxx` | Génère le squelette d'une nouvelle feature |
| `make worker` | Lance le worker Huey en local |
| `make test` | Lance tous les tests Pytest |
| `make lint` | Lance ruff puis pyright |

---

## Comptes — routes

Cycle de vie et règles : `MODELISATION_BACKEND.md` § 4.1. Toutes les routes sont sous `/api`.
Corps JSON en camelCase ; erreurs au format `{"error": <code>, "message": <texte>}`.

| Méthode | Route | Garde | Description |
|---|---|---|---|
| `POST` | `/auth/register` | public, limité | demande d'accès, e-mail aux admins (réponse neutre, 202) |
| `POST` | `/auth/verify-email` | public, limité | lien d'activation de l'e-mail « Compte validé » : le compte devient `active` |
| `POST` | `/auth/resend-verification` | public, limité | nouveau lien d'activation pour un compte validé (réponse neutre) |
| `POST` | `/auth/login` | public, limité | cookie de session ; `remember` → cookie de 30 jours. Refuse un administrateur (`admin_sign_in_required`) |
| `DELETE` | `/auth/logout` | — | supprime le cookie |
| `GET` | `/auth/me` | `active` | profil, dont `status` |
| `PATCH` | `/auth/me` | `active` | nom, fonction, établissement |
| `GET` · `PUT` · `DELETE` | `/auth/me/avatar` | `active`, limité | photo (JPEG/PNG/WebP ≤ 2 Mo, réencodée) ou icône |
| `PATCH` | `/auth/me/password` | `active` | ferme les autres sessions |
| `POST` | `/auth/forgot-password` · `/auth/reset-password` | public, limité | lien valable 60 min |
| `DELETE` | `/me` | `active` | effacement du compte (mot de passe requis) |

## Connexion administrateur

Page à part (`/admin/sign-in` côté front) et double authentification obligatoire, selon OWASP :
« Require MFA for administrative or other high privileged users »
([MFA Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html)).
Code TOTP à 6 chiffres (RFC 6238, application Google/Microsoft Authenticator) ; la première connexion
lie l'application et affiche une seule fois 8 codes de secours à usage unique.

| Méthode | Route | Garde | Description |
|---|---|---|---|
| `POST` | `/auth/admin/login` | public, limité | mot de passe → `challenge` valable 5 min et `step` (`enroll` ou `verify`) ; aucune session |
| `POST` | `/auth/admin/totp/setup` | `challenge` | première fois : secret, lien `otpauth://` et QR code (SVG) |
| `POST` | `/auth/admin/totp/enable` | `challenge`, limité | premier code : active le facteur, renvoie les codes de secours, ouvre la session |
| `POST` | `/auth/admin/totp/verify` | `challenge`, limité | code de l'application (`code`) ou de secours (`recoveryCode`) → session |

- La session admin porte la marque `mfa` ; `core/guards.py` refuse tout jeton admin qui ne l'a pas.
- Session de 8 h (`ADMIN_SESSION_HOURS`), cookie de session de navigateur, jamais « se souvenir de moi ».
- Secret TOTP chiffré en base (Fernet, clé dérivée de `SECRET_KEY` par HKDF) : changer `SECRET_KEY`
  oblige à réinitialiser le facteur (`UPDATE users SET totp_secret = NULL, totp_enabled_at = NULL`).
- Un code ne sert qu'une fois (dernier pas de 30 s mémorisé) ; 5 essais par compte et par 5 min.
- En production, le proxy inverse doit en plus limiter `/admin` et `/api/auth/admin` au réseau de l'administrateur.

## Administration — routes

Toutes les routes `/admin/*` requièrent un compte administrateur actif. Les périodes `days` sont
limitées à `7`, `30`, `90` ou `365` (défaut `30`). L'inactivité est calculée à partir de la dernière
connexion réussie : un compte dont le statut d'accès est `active` est inactif si aucune connexion
n'a eu lieu dans les 30 derniers jours (ou si aucune connexion n'est enregistrée). Ce même seuil
alimente les compteurs du tableau de bord, les filtres de comptes et le résumé d'activité.

| Méthode | Route | Description |
|---|---|---|
| `GET` | `/api/admin/dashboard?days=30` | Compteurs, inscriptions, activité quotidienne et derniers événements plateforme + audit |
| `GET` | `/api/admin/users?query=&status=&mailbox=&limit=50&offset=0` | Recherche paginée; statuts `active`, `inactive`, `pending`, `suspended`, `rejected`; `mailbox` = `personal` ou `institutional` |
| `GET` | `/api/admin/users/{uuid}` | Détail d'un compte, photo comprise (lecture seule) |
| `PATCH` | `/api/admin/users/{uuid}` | Quota quotidien uniquement : l'identité appartient à l'utilisateur |
| `GET` | `/api/admin/domains/{domaine}/accounts` | Comptes actifs et en attente d'un domaine personnel |
| `POST` | `/api/admin/domains/{domaine}/suspend` | Suspend les comptes actifs d'un domaine personnel déjà retiré de la liste (choix explicite, audité) |
| `POST` | `/api/admin/users/{uuid}/suspend` · `/activate` | Transition de statut contrôlée |
| `DELETE` | `/api/admin/users/{uuid}` | Effacement de compte et de son historique; conserve l'audit |
| `GET` | `/api/admin/activity?days=30` | Événements `login`, `logout`, `question`, résumé des sessions et comptes inactifs, sans IP ni contenu |
| `GET` | `/api/admin/analytics?days=30` | Agrégats de `UsageEvent`, sans contenu de message |
| `GET` | `/api/admin/audit?limit=50&offset=0` | Journal paginé des actions sensibles |
| `GET` · `PATCH` | `/api/admin/settings` | Lit ou modifie les paramètres globaux; chaque modification est auditée |

Les réponses sont en camelCase. Les résumés d'activité exposent `totalEvents`, `loginCount`,
`questionCount`, `sessionCount`, `activeUsers` et `inactiveUsers`. Les sessions correspondent aux
connexions réussies enregistrées. `inactiveUsers` liste jusqu'à 100 comptes sans connexion depuis
30 jours. Les réponses des routes dashboard et audit partagent la forme d'entrée d'audit
`{ id, actorId, actorEmail, action, targetType, targetId, details, createdAt }`.

| Méthode | Route | Description |
|---|---|---|
| `GET` | `/api/admin/requests` | Profils en attente d'examen |
| `POST` | `/api/admin/requests/{id}/approve` · `/reject` | Décision auditée ; e-mail au demandeur (lien d'activation, ou refus) |

Codes d'erreur propres aux comptes : `invalid_credentials`, `admin_sign_in_required`, `invalid_mfa_code`,
`mfa_already_enabled`, `mfa_not_enabled`, `account_pending_review`,
`account_pending_activation`, `account_rejected`, `account_suspended`, `email_not_professional`,
`registration_closed`, `invalid_token`, `invalid_password`, `invalid_transition`, `last_admin`.

---

## Assistant — routes

Flux complet : `MODELISATION_BACKEND.md` § 4.2. Garde : compte `active`.

| Méthode | Route | Description |
|---|---|---|
| `POST` | `/assistant/questions` | quota → budget → RAG → enregistrement de la question, de la réponse et des sources |
| `GET` | `/assistant/conversations?cursor=&q=` | historique de la barre latérale, 30 par page, recherche dans les titres |
| `GET` | `/assistant/conversations/{id}` | fil complet avec sources figées (404 si elle appartient à un autre) |
| `PATCH` | `/assistant/conversations/{id}` | titre, épingle |
| `DELETE` | `/assistant/conversations/{id}` | suppression douce, purge la nuit suivante |
| `PUT` | `/assistant/messages/{id}/feedback` | utile (+1) / à améliorer (−1), commentaire |
| `GET` | `/me/usage` | quota du jour, remise à zéro (minuit UTC) |

Codes d'erreur : `quota_exceeded` (429), `budget_exhausted`, `assistant_busy`, `assistant_unavailable`,
`index_building` (503), `panel_filter_unavailable` (422).

---

## Analytique — routes

Lecture de `gold/analytique` (tables Delta sur MinIO) avec Polars + `deltalake`, la même bibliothèque
que celle qui écrit le Gold. Chaque worker garde le Gold en mémoire une heure (`ANALYTICS_CACHE_SECONDS`) :
il ne change qu'au run mensuel. Garde : compte `active` (utilisateurs et admin), sauf `/panels`.

| Méthode | Route | Description |
|---|---|---|
| `GET` | `/panels` | **publique** : gènes des panels, nombre de variants, maladies, phénotypes (page d'accueil) |
| `GET` | `/analytics/overview?panel=&archive=` | indicateurs : total, répartition par classe, gènes, maladies |
| `GET` | `/analytics/genes` | variants par gène et par classe |
| `GET` | `/analytics/genes/{symbol}` | fiche gène : classes, étoiles, maladies (15), phénotypes HPO (40) |
| `GET` | `/analytics/review-status` | variants par niveau de revue (0 à 4 étoiles, `dim_review_status.stars`) |
| `GET` | `/analytics/variant-types` | types de variation et chromosomes |
| `GET` | `/analytics/diseases` | 12 maladies les plus citées |
| `GET` | `/analytics/reclassifications` | reclassifications par mois et par gène, 10 dernières |

- `panel` : `breast_cancer` ou `sickle_cell` (`brca` / `sickle` dans le Gold), absent = tous.
- `archive` : facultatif. Le Gold ne garde que le dernier mois chargé ; un autre mois répond 404.
- Classes de signification : `features/analytics/significance.py`, même règle que le front.
- Accès au lac : compte MinIO `MINIO_APP_ANALYTICS_USER` (pile données), en **lecture seule sur
  `gold/analytique/*`** (refusé ailleurs, vérifié), via le réseau interne `genomique_lake-app-ingress`.
  Ses identifiants vont dans `LAKE_ACCESS_KEY` / `LAKE_SECRET_KEY`.
- Lac injoignable : `unavailable` (503) ; la requête suivante réessaie.

---

## Protéger une route

```python
from core.guards import active_user_guard

class MyController(Controller):
    guards = [active_user_guard]  # toutes les routes du controller
```

ou sur une route spécifique :

```python
@get("/secret", guards=[admin_guard])
async def secret(self) -> dict:
    ...
```

---

## Tâches en arrière-plan (Huey)

Les tâches sont définies dans `features/<feature>/tasks.py` et exécutées par le worker Huey.
Chaque module de tâches doit être importé dans `core/tasks.py` : c'est ce que charge le worker.

**Tâche ponctuelle** — déclenché depuis un controller ou un service :

```python
# features/auth/tasks.py
@huey.task()
def send_welcome_task(to_email: str, name: str) -> None:
    asyncio.run(send_welcome_email(to_email, name))

# Appel depuis le service (non bloquant)
send_welcome_task(user.email, user.full_name)
```

**Cron job** — s'exécute automatiquement selon le planning :

```python
@huey.periodic_task(crontab(minute="0", hour="3"))  # tous les jours à 3h
def cleanup_expired_tokens() -> None:
    ...
```

**Lancer le worker en local :**

```bash
make worker
```

En production le worker tourne comme service Docker séparé (`worker` dans `compose.yml`).

---

## Envoyer un email

Ajouter un template HTML dans `features/ma_feature/templates/`, puis dans `helpers.py` :

```python
async def send_welcome_email(to_email: str, name: str) -> None:
    await send_email(
        to=to_email,
        subject=f"Bienvenue — {settings.APP_NAME}",
        text=f"Bonjour {name}",
        html=_render("welcome.html", name=name),
    )
```
