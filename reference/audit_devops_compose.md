# Audit DevOps de `docker-compose.yml`

> 16/11/2026. Source de vérité : `docker-compose.yml` (965 lignes), lu en entier, avec les fichiers
> qu'il référence (Dockerfiles, `nginx.conf`, `squid.conf`, `create-buckets.sh`, `sauvegarde*.sh`,
> `restaurer.sh`, `prometheus.yml`, `RAG/tests/test_compose_security.py`, la surcharge E3b).
> Les constats marqués **[vérifié]** ont été contrôlés sur la pile en marche le 16/11, par des
> commandes en lecture seule. Ceux marqués **[à vérifier]** dépendent d'un comportement que je n'ai pas
> pu tester.
> Aucune modification n'a été appliquée. Tout ce qui suit attend l'accord du propriétaire.

**Statut au 18/11/2026 — niveau 1 appliqué** (étapes 0 à 3 du §8) :

| Constat | Commit | Vérification sur la pile |
|---|---|---|
| S1 `.env` lisible par Airflow | `9e3baa9` | `.env` absent des 5 conteneurs ; DAG chargés sans erreur |
| S2 secrets des tâches hors du scheduler | `9e3baa9` | aucun secret tiers dans apiserver, dag-processor, triggerer ; connexions `admin` et `monitoring` OK ; lecture du Silver par le compte de service ; alerte `dag_test_alerte` reçue |
| D2 sauvegarde avec le compte root | `4b3f2cd` | compte `sauvegarde` : lecture OK, écriture refusée |
| D3 modèles absents de la sauvegarde | `4b3f2cd` | `models/` dans la copie (836 Mo) |
| D1 copie sur le même disque | `4b3f2cd` (mécanisme) | **destination à choisir** : C: et D: sont deux partitions du même SSD ; `COPIE_EXTERNE` attend un disque externe ou un hôte distant |

Restauration de la sauvegarde du 18/11 01 h 57 vérifiée (`verifier_restauration_lac_airflow.sh`) :
base Airflow identique, 493 objets identiques octet pour octet, 24 tables Delta relues. Les niveaux 2 et
3 restent à faire.

---

## 0. Verdict en cinq lignes

1. Pour un Compose mono-machine, le fichier est **nettement au-dessus de la moyenne** : réseaux internes par
   défaut, sortie du RAG filtrée par Squid, images épinglées par empreinte, limites mémoire mesurées,
   secrets du RAG cloisonnés et testés. L'audit précédent en sous-estime une partie.
2. **Le défaut le plus grave n'apparaît pas dans le premier audit.** Le montage `.:/opt/projet:ro`
   (l. 64) donne à tous les conteneurs Airflow le fichier `.env`, donc **tous** les secrets de la pile :
   compte root de MinIO, propriétaire de la base vectorielle, clés LLM, Grafana. Ce montage annule le
   cloisonnement des secrets construit partout ailleurs. **[vérifié]**
3. Le deuxième risque concerne les données : **la sauvegarde est sur le même disque physique que les
   données**. Or une partie du lac est irremplaçable : les archives ClinVar d'avant 2023 et l'historique
   SCD2.
4. Le troisième risque est un composant en fin de vie : MinIO n'a plus de correctifs publics. C'est déjà
   documenté et atténué (M5). Ce n'est pas bloquant tant que tout reste sur `127.0.0.1`, mais ça
   **bloque** une vraie mise en production.
5. Ni Celery, ni Kubernetes, ni la réplication du RAG ne sont justifiés aujourd'hui. Le §6 donne les
   signaux mesurables qui les justifieraient.

---

## 1. Points forts (à conserver)

| Ce qui est bien fait | Où | Pourquoi c'est juste |
|---|---|---|
| Réseaux `internal: true` par défaut : seuls 5 réseaux ont une sortie, chacun justifié | l. 921-965 | Le plus efficace des contrôles réseau dans Compose |
| Sortie du RAG uniquement par Squid : liste blanche de 2 domaines, IP littérales refusées, CONNECT 443 seul | l. 508-540, `squid.conf` | Défense en profondeur contre l'exfiltration et le SSRF venant du LLM |
| Passerelle nginx : 3 routes, une méthode chacune, pas de chaîne de requête, corps de 8 Ko, limitation de débit | l. 591-626, `rag-gateway/nginx.conf` | Surface d'attaque minimale, limite testée contre celle de l'API |
| Pile RAG en `read_only` + `cap_drop: ALL` + `no-new-privileges`, non-root | l. 102-122 | Durcissement complet du code qui touche aux entrées utilisateur |
| Secrets du RAG cloisonnés **et testés** (`test_only_the_airflow_scheduler_sees_rag_secrets`) | l. 88-97, `RAG/tests/test_compose_security.py` | Une règle que la CI vérifie, pas seulement une intention |
| Comptes MinIO de service, sans `s3:DeleteObjectVersion` pour Airflow, versioning activé | `create-buckets.sh` | Une tâche compromise peut masquer un objet, mais pas purger son historique |
| Filtre nginx devant MinIO pour les CVE 2026 non corrigées | l. 208-247, `minio/nginx.conf` | Atténuation documentée (M5) d'un composant sans correctif |
| Images épinglées par `sha256`, dépendances du RAG installées `--require-hashes --only-binary` | l. 144, 211, 394…, `rag-api/Dockerfile` | Builds reproductibles, chaîne d'approvisionnement contrôlée |
| Limites mémoire **mesurées** et commentées (pic de 2 Go ClinVar, 1,01 Go TEI) | l. 349-350, 478-479 | À ne pas toucher (contrainte n° 5) |
| `depends_on` avec `service_healthy` / `service_completed_successfully`, `stop_grace_period` de PostgreSQL | partout | Démarrage ordonné, arrêt propre des bases |
| Garde contre la dérive du modèle d'embedding (`check_index_models`) | `RAG/src/retrieval/retriever.py:209` | L'API refuse un index construit avec un autre modèle |
| Sauvegarde qui relit chaque dump, reportée si un run est en cours, **restauration vérifiée** sur une pile isolée | `scripts/sauvegarde*.sh`, `verifier_restauration_*` | Beaucoup de projets en production n'ont pas ça |
| Ports publiés sur `127.0.0.1` uniquement, Prometheus sans port | l. 229, 315, 610, 892 | Rien n'est exposé au réseau local |

---

## 2. Constats

Gravité : **critique**, exploitable depuis l'extérieur ou perte de données probable ; **élevée**, une
compromission interne devient totale, ou une perte de données est possible ; **moyenne**, un
durcissement manquant avec un impact limité ; **faible**, de l'hygiène.

Aucun constat n'est « critique » : rien n'écoute hors de `127.0.0.1`.

### 2.1 Sécurité

**S1 — `.env` lisible par tous les conteneurs Airflow (élevée) [vérifié]**
- Où : l. 64, `- .:/opt/projet:ro`, hérité par `airflow-init`, `-apiserver`, `-scheduler`,
  `-dag-processor` et `-triggerer`.
- Constat : `docker exec genomique-airflow-apiserver test -r /opt/projet/.env` réussit. Le fichier fait
  30 lignes et contient `MINIO_ROOT_PASSWORD`, `RAG_OWNER_PASSWORD`, `OPENROUTER_API_KEY`, etc.
- Risque : une tâche qui parse un fichier ClinVar malveillant, ou une dépendance PyPI compromise, obtient
  le compte root de MinIO. Ce compte permet de **purger les versions** du lac, ce que le compte de
  service interdit justement. La tâche dispose aussi d'une sortie Internet libre (S5). Le montage
  `:ro` empêche d'écrire, pas de lire. `reference/audit_securite.md` §4.3 le mentionne sans en tirer la
  conséquence.
- Ce qui montre que le problème est connu : `monitoring-exporter` monte déjà `src` et `data` « pas le
  dépôt entier, qui contient le .env » (l. 765).
- Correction : monter `dags/`, `src/`, `scripts/` et `RAG/` un par un (§5.1). Les imports des DAG ont
  été relevés : `dags.common`, `ingestion`, `transformations`, `scripts.*`, `RAG.src`. Rien d'autre.

**S2 — Secrets des tâches donnés à des composants qui n'en ont pas besoin (moyenne) [vérifié]**
- Où : l. 36, 43-44, 47 et 51, dans l'ancre `&airflow-env` héritée par tous les services Airflow.
- Constat : l'`airflow-apiserver`, seul composant Airflow avec un port HTTP, voit
  `AWS_SECRET_ACCESS_KEY`, `AIRFLOW_CONN_SMTP_DEFAULT` (clé Resend), `NCBI_API_KEY` et
  `AIRFLOW_ADMIN_PASSWORD`.
- Les callbacks d'échec sont attachés aux tâches (`default_args`), donc exécutés dans le scheduler. Il
  n'y a aucun opérateur différé, donc le triggerer n'en a pas besoin non plus.
- Limite à connaître : avec LocalExecutor, le code des tâches tourne **dans** le scheduler et hérite
  forcément de `AIRFLOW__API_AUTH__JWT_SECRET` et de la connexion à la base. Le cloisonnement protège les
  autres composants, pas Airflow contre ses propres tâches.

**S3 — cAdvisor : socket Docker et socket containerd montés en `:ro` (moyenne) [vérifié]**
- Où : l. 807-808.
- Constat : le montage `:ro` n'empêche pas `connect()` sur un socket Unix. Test du 16/11 : un conteneur
  root, sans réseau, avec `docker.sock` monté en `:ro`, obtient `GET /version → HTTP 200`. Un `POST`
  passe par le même `connect()`.
- Conséquence : compromettre cAdvisor, c'est être root sur l'hôte. Le socket containerd donne le même
  pouvoir.
- Ce qui modère le risque : profil `monitoring` facultatif, réseau interne, aucun port publié, image
  épinglée. Le choix est déjà documenté comme « seule concession de privilège ». Il est accepté, pas
  ignoré.

**S4 — `minio-server` tourne en root (moyenne) [vérifié]**
- Où : l. 177-206, sans `user:`. Le Dockerfile de MinIO ne déclare pas de `USER`.
- Constat : `docker exec genomique-minio id` renvoie `uid=0(root)`.
- Risque : c'est le composant aux CVE connues non corrigées. Une faille qui contourne le filtre nginx
  s'exécuterait en root dans le conteneur, sans `cap_drop` ni `read_only`.

**S5 — Base Airflow, MinIO-proxy, StatsD et Airflow sur un réseau qui sort sur Internet (moyenne) [vérifié]**
- Où : `genomique-network`, l. 925-926, non interne. Concerne `postgres` (l. 158-159), `minio-init`,
  `statsd-exporter` et tous les Airflow.
- Constat : `docker exec genomique-postgres wget https://www.ncbi.nlm.nih.gov` réussit.
- Seuls le scheduler (téléchargements, SMTP) et l'apiserver (publication de port) ont besoin d'un réseau
  non interne. La sortie d'Airflow n'est pas filtrée, alors que celle du RAG l'est. Le composant qui
  traite le plus de données externes est le moins contrôlé en sortie.

**S6 — Le rôle applicatif `airflow` est le superutilisateur d'amorçage (faible) [vérifié]**
- Où : l. 30 et 153 (`POSTGRES_USER: airflow`).
- Constat : la requête sur `pg_roles` renvoie `airflow|t`. Un superutilisateur peut lancer
  `COPY … TO PROGRAM`, c'est-à-dire exécuter du shell dans le conteneur `postgres`.
- Pourquoi la gravité est faible : les tâches ont déjà ce rôle. Le gain se limite à empêcher un rebond
  vers le conteneur `postgres`.
- PostgreSQL interdit de retirer `SUPERUSER` au rôle d'amorçage. La seule voie propre est un dump puis
  une restauration (§5, niveau 3).

**S7 — Gestionnaire d'authentification de développement (faible en local, bloquant en production)**
- Où : l. 35, `SIMPLE_AUTH_MANAGER`. Airflow le présente comme un outil de développement. C'est déjà noté
  dans `audit_securite.md` §5.2.

**S8 — Limitation de débit par IP (faible en local, à revoir en production)**
- Où : `rag-gateway/nginx.conf`, `limit_req_zone $binary_remote_addr`.
- Derrière un reverse proxy TLS, toutes les requêtes arriveraient avec l'IP du proxy : la limite
  deviendrait globale. Il faudra `real_ip_header` et `set_real_ip_from` le jour où un proxy de bord sera
  ajouté.

### 2.2 Bonnes pratiques Docker et Compose

**B1 — Image de base Airflow sans empreinte, dépendances sans contraintes ni hash (moyenne)**
- Où : `docker/airflow/Dockerfile`, l. 2 et 6.
- `apache/airflow:3.3.1-python3.12` n'est pas épinglé par digest. Le `pip install` n'utilise ni le
  fichier de contraintes officiel d'Airflow ni `--require-hashes`, alors que l'image du RAG le fait.
- Risque : deux builds faits à des dates différentes peuvent donner deux environnements différents. Seul
  `apache-airflow` est figé, pas ses dépendances transitives.

**B2 — Pas de mise à jour automatique des empreintes (moyenne)**
- Où : partout. Exemple l. 509 : « Empreinte à rafraîchir à chaque avis de sécurité Squid ».
- Épingler un digest fige aussi les failles. Sans Renovate ou Dependabot, l'épinglage devient de la
  dette de sécurité au bout de quelques mois.

**B3 — Aucune limite de PID ni de CPU (faible)**
- Où : partout.
- Au repos, le 16/11 : 187 PID pour Grafana, 107 pour `monitoring-exporter`, 49 pour TEI. Il n'y a pas
  encore de mesure pendant un run.
- Le CPU n'a d'intérêt que pour `rag-embeddings`, qui « sature le processeur » (l. 297) pendant
  l'indexation. Ailleurs, une limite rallongerait les runs sans rien protéger.

**B4 — Le code est monté depuis l'hôte, pas embarqué dans l'image (sans gravité en dev, bloquant en prod)**
- Où : l. 64 et 557-559.
- C'est le bon choix pour un poste de développement. En production, il empêche le retour arrière par
  tag d'image : l'image ne dit pas quel code elle exécute.

**B5 — `NCBI_EMAIL` sans garde (faible)**
- Où : l. 46, `${NCBI_EMAIL}` sans `:?`. Une valeur vide passe en silence.
- Les autres exceptions (`RAG_API_KEY`, clés LLM en `:-`) sont **justifiées**. Test du 16/11 avec Compose
  v5.2.0 : `${X:?}` fait échouer **tout** le fichier, même pour un service d'un profil inactif.

**B6 — Pas de rétention pour `airflow-logs` ni pour la base de métadonnées (faible)**
- Ni les journaux de tâches ni les tables `dag_run`, `xcom` et `job` ne sont purgés. Le volume est
  faible avec des runs mensuels. Un `airflow db clean` trimestriel suffit.

**Organisation du fichier : bonne.**
- Ancres cohérentes, fusions `<<: [*a, *b]` sans clé en conflit, en-têtes de section, commentaires qui
  donnent le pourquoi.
- La seule complexité réelle est le service à double nom `minio` (proxy) / `minio-server`, et elle est
  expliquée.
- Je ne recommande **pas** de découper le fichier maintenant (§4).

### 2.3 Préparation à la production

| Exigence | État | Commentaire |
|---|---|---|
| Sauvegarde | ⚠️ Partielle | Scripts, relecture, report pendant un run, restauration testée : bien. **Copie sur le même disque physique** (D1). Utilise le compte root de MinIO (D2). |
| Restauration testée | ✅ | `verifier_restauration_lac*.sh`, `verifier_restauration_rag.sh`, sur la pile isolée E3b |
| TLS | ❌ | Acceptable tant que tout reste sur `127.0.0.1`. Prérequis de toute exposition. |
| Authentification | ⚠️ | API RAG : clé comparée en temps constant. Airflow : gestionnaire de dev (S7). Grafana : admin local. |
| Secrets | ⚠️ | Variables d'environnement depuis `.env`. Correct en dev, à faire évoluer en prod (§3, point 3). |
| Images | ⚠️ | Construites sur la machine, pas de registre. Code monté (B4). |
| Journaux | ✅ dev / ⚠️ prod | Rotation `json-file` bornée. Pas d'agrégation, ce qui suffit pour une machine. |
| Haute disponibilité | ❌ assumé | Une machine, un disque. Cohérent avec des runs mensuels. Le besoin réel est la **reprise** (sauvegarde hors machine), pas la HA. |
| Migrations de schéma | ⚠️ | Airflow : `db migrate`. RAG : un seul `001_schema.sql` idempotent, rejoué à chaque démarrage. Il faudra une table de versions au premier `002`. |
| Retour arrière | ⚠️ | Possible par `git revert` + `up -d`, puisque le code est monté. Pas encore par image. |
| Composant en fin de vie | ❌ | MinIO (M5) : bloquant pour une exposition, atténué localement. |
| Supervision de la supervision | ❌ | Si Grafana s'arrête, plus aucune alerte de monitoring. Les e-mails d'échec d'Airflow restent indépendants. |

### 2.4 Données et RAG

**D1 — Sauvegarde sur le même disque que les données (élevée)**
- Où : `scripts/sauvegarde.sh`, l. 8, `$HOME/sauvegardes-genomique`. C'est le vhdx de WSL, sur C:, le
  même disque que les volumes Docker.
- Une panne du disque, une corruption du vhdx ou un `wsl --unregister` efface le lac **et** ses copies.
- `create-buckets.sh` le rappelle : « les archives ClinVar d'avant 2023 sont introuvables ». L'historique
  SCD2 ne se reconstruit pas non plus.

**D2 — La sauvegarde lit le lac avec le compte root (moyenne)**
- Où : `sauvegarde.sh`, l. 45.
- `mc mirror` n'a besoin que de `GetObject` et `ListBucket`, c'est-à-dire de la politique
  `monitoring-lake-read`, qui existe déjà.

**D3 — Les modèles d'embedding ne sont pas sauvegardés (moyenne)**
- Où : `data/models/` est absent de `sauvegarde.sh` et ignoré par Git.
- Sans le modèle exact, l'index existant devient inutilisable : la garde `check_index_models` refuse,
  à juste titre. Il faudrait alors tout réindexer avec un autre modèle et refaire les mesures.
- Le modèle se régénère par `rag-model-export` seulement tant que la révision Hugging Face existe
  **[à vérifier]**.

**D4 — Lien Gold → index RAG non tracé (faible)**
- `rag_documents` stocke `embedding_model`, `source_version` et `collected_at`. Je n'ai pas vérifié si
  `source_version` désigne la version Delta de la table Gold d'origine **[à vérifier]**.
- Si ce n'est pas le cas, on ne peut pas répondre à la question « l'index est-il en retard sur Gold ? »,
  ni l'alerter.

**D5 — Écritures Delta concurrentes (faible) [à vérifier]**
- `storage_options` ne déclare ni verrou ni `AWS_S3_ALLOW_UNSAFE_RENAME`. Pourtant les écritures
  passent, ce qui laisse penser que delta-rs 1.6 utilise des écritures conditionnelles sur MinIO.
- La protection documentée reste le pool `conversion_lourde`, à 1. Ce pool ne couvre pas un script lancé
  à la main, comme `scripts/migrer_types_silver.py`. Règle d'exploitation : mettre les DAG en pause
  avant ce genre de script.

**Déjà solide :**
- protocole de partition `begin → data → manifest → _SUCCESS` ;
- versioning des buckets, sans expiration sur `raw` ;
- VACUUM à 30 jours ;
- report de la sauvegarde pendant un run ;
- fraîcheur du lac exportée vers Prometheus ;
- empreinte des `doc_id` indexés.

---

## 3. Réévaluation du premier audit

| # | Recommandation | Verdict | Pourquoi | Mise en œuvre |
|---|---|---|---|---|
| 1 | Environnements Airflow spécialisés | **Nuancée, à faire, mais après S1** | Retirer des variables à l'apiserver ne sert à rien tant qu'il lit `.env` (S1). Avec LocalExecutor, les tâches gardent de toute façon le secret JWT et la connexion à la base. Le gain réel : l'apiserver, seul composant exposé, ne porte plus les clés MinIO, Resend et NCBI. | Ancre `x-airflow-task-env` réservée au scheduler, mots de passe admin au seul `airflow-init` (§5.1) |
| 2 | Socket Docker de cAdvisor | **Validée sur le constat, nuancée sur le remède** | Constat vérifié (S3). Mais un proxy de socket Docker ne règle que la moitié du problème : cAdvisor monte aussi `containerd.sock`, un socket gRPC que ces proxys ne filtrent pas. | Durcir (`read_only`, `cap_drop`, `pids_limit`), garder le profil facultatif, documenter le risque accepté. En production, faire tourner cAdvisor hors de la pile applicative. Tester si `containerd.sock` reste indispensable **[à vérifier]** |
| 3 | Secrets par fichiers ou gestionnaire | **Nuancée, niveau 2 en dev, niveau 3 pour le gestionnaire** | Sans Swarm, un secret Compose n'est qu'un montage du fichier hôte. Le gain : rien dans `docker inspect`, rien d'hérité par les sous-processus. Mais `./` est sur drvfs, où tout est en 777 (`.env` l'est) : les fichiers de secrets devraient vivre sur ext4. | Seulement là où l'image lit nativement un fichier : `POSTGRES_PASSWORD_FILE`, `GF_SECURITY_ADMIN_PASSWORD__FILE`, `AIRFLOW__DATABASE__SQL_ALCHEMY_CONN_SECRET`/`_CMD`, `MINIO_ROOT_PASSWORD_FILE` **[à vérifier sur ce build]**. TEI n'a pas d'équivalent connu. Vault, Infisical ou un coffre cloud : seulement avec une vraie cible de production. |
| 4 | Séparer dev et prod | **Rejetée maintenant** | Il n'existe aucun environnement de production. Découper aujourd'hui duplique la configuration et casse `test_compose_security.py`, qui lit un seul fichier. | Le jour venu : une surcharge `compose.prod.yaml`, et des tests qui lisent `docker compose config --format json` (§4) |
| 5 | Pas de code monté en production | **Validée pour la prod, rejetée pour le dev** | Le montage `:ro` est un bon choix en dev. En prod, l'image doit contenir son code : immuable, et retour arrière par tag. | Étape `release` dans les Dockerfiles qui fait `COPY dags src scripts RAG`, puis la surcharge prod sans montage |
| 6 | Rendre les secrets obligatoires | **Déjà fait** | `:?` partout (l. 21, 30, 33, 36, 43…). Les `:-` restants sont justifiés : test Compose v5.2.0, un `:?` bloque même les profils inactifs. | Seul reste `NCBI_EMAIL` (B5) |
| 7 | Épingler toutes les images par digest | **Presque fait, l'essentiel manque ailleurs** | Les 10 images tirées sont épinglées. Reste la base Airflow (B1). Le vrai manque est la **mise à jour** automatique des digests (B2). | Digest sur `FROM apache/airflow`, Renovate ou Dependabot |
| 8 | Retirer les `container_name` | **Rejetée maintenant** | `sauvegarde*.sh` et `restaurer.sh` adressent les conteneurs par nom. Les retirer casse la sauvegarde pour un gain nul tant qu'on ne réplique pas. | À retirer de `rag-api` seulement, le jour de la réplication (niveau 3) |
| 9 | Limites CPU et PID | **Validée pour les PID, nuancée pour le CPU** | `pids_limit` coûte peu et borne un emballement de processus. Une limite CPU ne se justifie que sur `rag-embeddings`. | Mesurer pendant un run mensuel, puis appliquer une règle fixée **avant** la mesure (§5.4) |
| 10 | Sauvegarde et restauration testée | **Déjà fait en grande partie** | La restauration est vérifiée sur une pile isolée. Manquent la copie hors machine (D1), le moindre privilège (D2) et les modèles (D3). | §5.3 |
| 11 | Préparer CeleryExecutor | **Rejetée** | Runs mensuels, parallélisme 4, pools à 1 : aucune saturation. Celery ajoute un broker et des workers à surveiller et sauvegarder. Les pools restent valides avec Celery : ils vivent en base. | Signaux de bascule au §6. Seule préparation utile : aucune tâche ne doit passer de fichier à une autre par le disque local **[à vérifier]** |
| 12 | Mise à l'échelle horizontale du RAG et de TEI | **Rejetée** | Le goulot est le fournisseur LLM, avec un plafond de 30 req/min voulu pour la dépense. TEI encode une question à la fois. | Signaux au §6 |

**Ce que le premier audit a manqué :** S1 (le plus grave), S4, S5, S6, D1, D2, D3, B1 (contraintes
Airflow), et la fin de maintenance de MinIO comme bloquant de production.

---

## 4. Architecture cible

Les composants ne changent pas. Seuls changent les montages, les variables, un réseau et le
durcissement de trois services.

```mermaid
flowchart LR
  subgraph hote[Hôte : 127.0.0.1 seulement]
    U[Navigateur / client API]
  end
  subgraph ab[airflow-backend : interne, NOUVEAU]
    PG[(postgres)]
    MP[minio : proxy nginx]
    SX[statsd-exporter]
    AS[airflow-apiserver]
    SC[airflow-scheduler]
    DP[dag-processor]
    TR[triggerer]
  end
  %% scheduler, apiserver et proxy MinIO sont aussi sur genomique-network (sortie Internet / ports publiés)
  subgraph mb[minio-backend : interne]
    MS[(minio-server : non-root)]
  end
  subgraph rn[rag-network : interne]
    RPG[(rag-postgres)]
    TEI[rag-embeddings]
  end
  subgraph rp[rag-proxy-net : interne]
    API[rag-api]
    SQ[rag-proxy Squid]
  end
  subgraph gw[rag-gateway-net : interne]
    GW[rag-gateway]
  end
  subgraph mon[monitoring-network : interne]
    PR[prometheus]
    GF[grafana]
    CA[cadvisor : durci]
    ME[monitoring-exporter]
  end
  U -->|8080| AS
  U -->|9000/9001| MP
  U -->|8090| GW
  U -->|3000| GF
  MP --> MS
  SC --> PG & MP & SX & RPG & TEI
  SC -->|NCBI, SMTP| Internet((Internet))
  GW --> API
  API --> RPG & TEI & SQ
  SQ -->|openrouter.ai, api.groq.com:443| Internet
  PR --> SX & ME & MP & CA
  ME --> MP & AS
  GF --> PR
  GF -->|SMTP 465| Internet
```

**Communications autorisées.** Tout ce qui n'est pas listé est impossible, faute de réseau commun.

| De → vers | Réseau | Pourquoi |
|---|---|---|
| Airflow (5 services) → `postgres`, `minio`, `statsd-exporter` | `airflow-backend` | Base de métadonnées, lac, métriques |
| `airflow-scheduler` → Internet | `genomique-network` | Téléchargements NCBI, ClinVar, HPO ; SMTP Resend (callbacks d'échec) |
| `airflow-scheduler` → `rag-postgres`, `rag-embeddings` | `rag-network` | Indexation, avec le compte `rag_indexer` |
| `airflow-apiserver` ↔ hôte | `genomique-network` | Publication du port 8080 (un réseau interne ne publie rien) |
| `minio` (proxy) ↔ hôte, scripts de sauvegarde | `genomique-network` | Ports 9000/9001, `mc` jetable de `sauvegarde.sh` et `restaurer.sh` |
| `rag-api` → Internet | via Squid seulement | Liste blanche de 2 domaines |
| `dag-processor`, `triggerer`, `postgres`, `statsd-exporter`, `minio-init` → Internet | **plus aucun** | Aucun besoin |

Variante écartée : passer aussi la sortie d'Airflow par Squid. Le SMTP de `smtplib` ne sait pas passer
par un proxy HTTP. Les téléchargements HPO suivent des redirections vers des hôtes variables, ce qui
rend une liste blanche fragile. Si on le veut un jour : une première passe en mode « journal seul »
pendant un run mensuel pour relever les hôtes réels, puis la liste blanche (niveau 3).

### Organisation des fichiers

**Recommandation : ne rien découper aujourd'hui.** Un fichier unique avec des profils (`gpu`, `outils`,
`monitoring`) plus une surcharge (E3b) est la bonne forme pour une seule machine. Les tests et les
scripts reposent sur ce fichier unique.

Le jour d'une cible de production :

```
docker-compose.yml          # inchangé : base commune, utilisée en dev
compose.prod.yaml           # surcharge : image: registre@sha256, volumes du code !reset, proxy TLS de bord
docker/<service>/           # inchangé ; Dockerfiles avec une étape `release` qui copie le code
docker/e3b/                 # inchangé
RAG/tests/test_compose_security.py  # lit `docker compose -f … config --format json` (configuration fusionnée)
```

---

## 5. Modifications concrètes

### Niveau 1 — Indispensable

#### 5.1 Airflow : montages explicites et secrets des tâches au seul scheduler (S1 + S2)

| | |
|---|---|
| Problème | `.env` lisible partout ; secrets des tâches dans l'apiserver |
| Bénéfice | Une tâche compromise n'obtient plus le root MinIO, le propriétaire RAG ni les clés LLM. L'apiserver ne porte plus de secret tiers. |
| Coût | ~20 lignes, une nouvelle ancre |
| Régressions possibles | Un import hors des 4 dossiers → erreur d'import de DAG, visible tout de suite (`airflow dags list-import-errors`) |

Ancres concernées et services qui en héritent :
- `x-airflow-common` : init, apiserver, scheduler, dag-processor, triggerer ;
- `&airflow-env` : les mêmes, plus scheduler et init qui le fusionnent explicitement.

```yaml
x-airflow-common: &airflow-common
  build:
    context: .
    dockerfile: docker/airflow/Dockerfile
  user: "${AIRFLOW_UID:?AIRFLOW_UID obligatoire, sortie de id -u sur l hôte}:0"
  security_opt:
    - no-new-privileges:true
  logging: *default-logging
  # Configuration sans secret tiers : l'apiserver, le dag-processor et le triggerer s'en contentent.
  environment: &airflow-env
    AIRFLOW__CORE__EXECUTOR: LocalExecutor
    AIRFLOW__CORE__LOAD_EXAMPLES: "false"
    # Les tâches tournent dans le conteneur du scheduler : au-delà de 4, risque d'OOM.
    AIRFLOW__CORE__PARALLELISM: "4"
    AIRFLOW__DATABASE__SQL_ALCHEMY_CONN: postgresql+psycopg2://airflow:${POSTGRES_PASSWORD:?POSTGRES_PASSWORD obligatoire, à renseigner}@postgres:5432/airflow
    AIRFLOW__CORE__DAGS_FOLDER: /opt/projet/dags
    AIRFLOW__CORE__EXECUTION_API_SERVER_URL: http://airflow-apiserver:8080/execution/
    AIRFLOW__API_AUTH__JWT_SECRET: ${AIRFLOW_JWT_SECRET:?AIRFLOW_JWT_SECRET obligatoire, à renseigner}
    AIRFLOW__CORE__SIMPLE_AUTH_MANAGER_USERS: admin:admin,monitoring:viewer
    AIRFLOW__CORE__SIMPLE_AUTH_MANAGER_PASSWORDS_FILE: /opt/airflow/logs/simple_auth_manager_passwords.json.generated
    PYTHONPATH: /opt/projet:/opt/projet/src
    # Gardé partout : sans LAKE_URI, le code bascule en silence sur un lac local (src/ingestion/config.py).
    LAKE_URI: "s3://"
    AWS_ENDPOINT_URL: "http://minio:9000"
    AWS_REGION: us-east-1
    NCBI_EMAIL: ${NCBI_EMAIL:?NCBI_EMAIL obligatoire, à renseigner}
    # Lu à l'analyse des DAG (alert_args) : absent du dag-processor, les DAG perdraient leurs callbacks.
    ALERT_EMAIL: ${ALERT_EMAIL:-}
    AIRFLOW__METRICS__STATSD_ON: "True"
    AIRFLOW__METRICS__STATSD_HOST: statsd-exporter
    AIRFLOW__METRICS__STATSD_PORT: "9125"
    AIRFLOW__METRICS__STATSD_PREFIX: airflow
    AIRFLOW__METRICS__STATSD_INFLUXDB_ENABLED: "True"
    AIRFLOW__METRICS__LEGACY_NAMES_ON: "False"
  # Dossier par dossier : la racine du dépôt contient le .env, donc tous les secrets de la pile.
  volumes:
    - ./dags:/opt/projet/dags:ro
    - ./src:/opt/projet/src:ro
    - ./scripts:/opt/projet/scripts:ro
    - ./RAG:/opt/projet/RAG:ro
    - ./data:/opt/projet/data
    - ./data/models:/opt/projet/data/models:ro
    - airflow-logs:/opt/airflow/logs
  working_dir: /opt/projet
  networks:
    - genomique-network
  depends_on:
    postgres:
      condition: service_healthy
    minio:
      condition: service_healthy

# Secrets des tâches : avec LocalExecutor, elles s'exécutent dans le scheduler, seul à les recevoir.
x-airflow-task-env: &airflow-task-env
  # Compte de service limité aux quatre buckets du médaillon, jamais les identifiants root.
  AWS_ACCESS_KEY_ID: ${MINIO_AIRFLOW_USER:?MINIO_AIRFLOW_USER obligatoire, à renseigner}
  AWS_SECRET_ACCESS_KEY: ${MINIO_AIRFLOW_PASSWORD:?MINIO_AIRFLOW_PASSWORD obligatoire, à renseigner}
  NCBI_API_KEY: ${NCBI_API_KEY:-}
  # Callbacks d'échec attachés aux tâches (default_args) : exécutés dans le processus de la tâche.
  AIRFLOW_CONN_SMTP_DEFAULT: '{"conn_type": "smtp", "host": "smtp.resend.com", "port": 465, "login": "resend", "password": "${RESEND_API_KEY:-}", "extra": {"from_email": "${ALERT_FROM:-}", "disable_tls": true, "timeout": 30, "retry_limit": 3}}'
```

Dans les services :

```yaml
  airflow-init:
    <<: *airflow-common
    # … inchangé …
    environment:
      <<: *airflow-env
      # Seul service à connaître les mots de passe : il les écrit dans le fichier du gestionnaire.
      AIRFLOW_ADMIN_PASSWORD: ${AIRFLOW_ADMIN_PASSWORD:?AIRFLOW_ADMIN_PASSWORD obligatoire, à renseigner}
      AIRFLOW_MONITORING_PASSWORD: ${AIRFLOW_MONITORING_PASSWORD:?AIRFLOW_MONITORING_PASSWORD obligatoire, à renseigner}

  airflow-scheduler:
    <<: *airflow-common
    # … inchangé …
    environment:
      <<: [*airflow-env, *airflow-task-env, *rag-indexer-env]
```

Notes :
- `NCBI_EMAIL` passe en `:?` (B5). Il est déjà renseigné dans `.env`, donc Compose ne bloquera pas.
- Les clés des trois ancres fusionnées sont disjointes. L'ordre de la liste `<<:` n'a donc pas d'effet.
- Le fichier des mots de passe reste lisible par le scheduler, dans le volume des journaux. Je ne le
  déplace pas : le scheduler détient déjà le secret JWT, qui permet de fabriquer un jeton admin. Le
  déplacer ne protégerait rien.

Tests à écrire **avant** la modification, dans `RAG/tests/test_compose_security.py` :

```python
AIRFLOW = [name for name in SERVICES if name.startswith("airflow")]
TASK_SECRETS = {"MINIO_AIRFLOW_PASSWORD", "RESEND_API_KEY", "NCBI_API_KEY"}


def test_no_airflow_service_mounts_the_repository_root():
    for name in AIRFLOW:
        sources = {str(v).split(":", 1)[0] for v in SERVICES[name].get("volumes", [])}
        assert "." not in sources and "./" not in sources, name


def test_only_the_scheduler_receives_task_secrets():
    for name in AIRFLOW:
        seen = _secrets_read_by(name) & TASK_SECRETS
        assert seen == (TASK_SECRETS if name == "airflow-scheduler" else set()), name


def test_only_airflow_init_receives_the_admin_password():
    for name in AIRFLOW:
        assert ("AIRFLOW_ADMIN_PASSWORD" in _secrets_read_by(name)) == (name == "airflow-init"), name
```

#### 5.2 Sauvegarde hors machine, en lecture seule, avec les modèles (D1, D2, D3)

| | |
|---|---|
| Problème | Copie sur le même disque ; compte root ; modèles absents |
| Bénéfice | Survit à la perte du disque ou du vhdx ; une copie compromise ne donne aucun droit d'écriture |
| Coût | Un compte MinIO de plus, ~10 lignes de shell, un support externe (disque USB ou stockage distant) |
| Régressions possibles | Aucune sur la pile ; la sauvegarde dure un peu plus (modèles : quelques centaines de Mo) |

`docker/minio/create-buckets.sh` : même politique de lecture, compte distinct. Une rotation de l'un ne
casse pas l'autre, et le journal d'accès dit qui a lu.

```sh
# Sauvegarde : lecture seule, même politique que l'exportateur, compte distinct.
mc admin user add local "$MINIO_BACKUP_USER" "$MINIO_BACKUP_PASSWORD"
mc admin policy attach local monitoring-lake-read --user "$MINIO_BACKUP_USER" || true
```

`docker-compose.yml`, `minio-init.environment` :

```yaml
      MINIO_BACKUP_USER: ${MINIO_BACKUP_USER:?MINIO_BACKUP_USER obligatoire, à renseigner}
      MINIO_BACKUP_PASSWORD: ${MINIO_BACKUP_PASSWORD:?MINIO_BACKUP_PASSWORD obligatoire, à renseigner}
```

`scripts/sauvegarde.sh` :

```bash
-  -e MC_HOST_lac="http://${MINIO_ROOT_USER}:${MINIO_ROOT_PASSWORD}@minio:9000" \
+  -e MC_HOST_lac="http://${MINIO_BACKUP_USER}:${MINIO_BACKUP_PASSWORD}@minio:9000" \
```

```bash
echo "== modèles d'embedding (sans eux, l'index existant est inutilisable)"
cp -a data/models "${CIBLE}/models"

# Copie hors machine : la copie locale partage le disque des volumes Docker.
if [ -n "${COPIE_EXTERNE:-}" ]; then
  echo "== copie vers ${COPIE_EXTERNE}"
  rsync -a "${CIBLE}" "${COPIE_EXTERNE}/"
fi
```

- `rsync` copie le nouvel instantané sans `--delete` : une copie locale corrompue ou effacée ne se
  propage pas. La rotation du support externe se gère à part, avec une rétention plus longue.
- Si la cible est un stockage distant plutôt qu'un disque, **restic** remplace `rsync`. Il chiffre,
  déduplique et vérifie l'intégrité (`restic check`). C'est une dépendance nouvelle, justifiée seulement
  dans ce cas.
- Le lac contient des données publiques ; le dump Airflow ne contient pas de secret (aucune connexion
  stockée en base). Le chiffrement n'est donc pas indispensable sur un disque personnel.

### Niveau 2 — Recommandé

#### 5.3 Réseau `airflow-backend` interne (S5)

| | |
|---|---|
| Bénéfice | `postgres`, `statsd-exporter`, `minio-init`, `dag-processor` et `triggerer` n'ont plus de sortie Internet |
| Coût | 1 réseau, 7 listes `networks` modifiées |
| Régressions possibles | Aucune pour les scripts : `minio` reste sur `genomique-network`, donc `sauvegarde.sh` et `restaurer.sh` continuent de passer par `genomique_genomique-network` |

```yaml
networks:
  # Airflow, sa base, le proxy MinIO et StatsD : sans accès sortant. Sous-réseau fixé : alloué
  # automatiquement, il pourrait prendre 172.31.0.0/16 et chevaucher les /24 fixés ci-dessous.
  airflow-backend:
    driver: bridge
    internal: true
    ipam:
      config:
        - subnet: 172.31.249.0/24
```

```yaml
x-airflow-common:            # héritée par init, dag-processor, triggerer
  networks:
    - airflow-backend
  airflow-apiserver:
    networks: [airflow-backend, genomique-network, monitoring-network]
  airflow-scheduler:
    networks: [airflow-backend, genomique-network, rag-network]
  postgres:
    networks: [airflow-backend]
  minio:
    networks: [genomique-network, airflow-backend, minio-backend, monitoring-network]
  minio-init:
    networks: [airflow-backend]
  statsd-exporter:
    networks: [airflow-backend, monitoring-network]
```

`docker/e3b/docker-compose.e3b.yml` : les sous-réseaux 252 et 253 y sont déjà pris. Ajouter :

```yaml
  airflow-backend:
    ipam: !override
      config:
        - subnet: 172.31.248.0/24
```

Test : `test_postgres_has_no_route_to_internet`. Il vérifie que tous les réseaux de `postgres` sont
`internal`.

#### 5.4 Limites de PID mesurées et durcissement de cAdvisor (B3, S3)

Règle fixée **avant** la mesure, comme l'exige le projet :
`pids_limit = max(64, 3 × pic mesuré pendant un run mensuel complet)`.

Pour `rag-embeddings`, `cpus` = le nombre de cœurs qui garde la latence p95 de `/v1/questions` sous
le seuil de l'évaluation pendant une indexation. Sans dégradation mesurée, pas de limite CPU.

Mesure :

```bash
while sleep 5; do docker stats --no-stream --format '{{.Name}} {{.PIDs}}'; done | tee pids.log
# puis : sort -k2 -n pids.log | awk '{m[$1]=$2} END {for (s in m) print s, m[s]}'
```

```yaml
  cadvisor:
    # … inchangé …
    read_only: true
    cap_drop:
      - ALL
    pids_limit: 64   # 23 au repos le 16/11 ; à confirmer par la mesure
```

`cap_drop: ALL` sur cAdvisor est **[à vérifier]**. Il reste root, propriétaire des deux sockets, et les
fichiers de `/sys/fs/cgroup` sont lisibles par tous. Si des métriques disparaissent, réintroduire
uniquement `DAC_READ_SEARCH`.

#### 5.5 `minio-server` non-root et racine en lecture seule (S4)

```yaml
  minio-server:
    # … inchangé …
    user: "10001:10001"
    read_only: true
    tmpfs:
      - /tmp
    cap_drop:
      - ALL
    environment:
      # … inchangé …
      # minio (certificats) et mc (healthcheck) écrivent sous HOME : la racine est en lecture seule.
      HOME: /tmp
```

C'est **[à vérifier]** sur la pile E3b avant la pile principale. `audit_securite.md` §6.2 montre que
`cap_drop` a déjà cassé `mc`. Le volume existant appartient à root : il faut le `chown` (§7, étape 5).

#### 5.6 Reproductibilité de l'image Airflow (B1, B2)

```dockerfile
FROM apache/airflow:3.3.1-python3.12@sha256:<digest relevé par `docker buildx imagetools inspect`>
# Contraintes officielles : figent les dépendances transitives qu'Airflow a testées.
RUN pip install --no-cache-dir "apache-airflow==3.3.1" \
      --constraint "https://raw.githubusercontent.com/apache/airflow/constraints-3.3.1/constraints-3.12.txt" \
      -r /tmp/requirements.txt -r /tmp/rag-requirements.txt
```

**[à vérifier]** : que les versions de `requirements.txt` sont compatibles avec ces contraintes. Le
commentaire sur `multidict<7.2` laisse prévoir au moins un arbitrage.

Ensuite, un bot de mise à jour des digests pour `docker-compose.yml` et les Dockerfiles : Renovate, ou
Dependabot si son support de Compose couvre ce cas **[à vérifier sur la doc officielle]**. Chaque mise
à jour arrive en PR, testée.

#### 5.7 Autres points de niveau 2, sans YAML pour l'instant

- **Secrets par fichiers** là où l'image le permet (§3, point 3), dans un dossier sur ext4, hors drvfs.
- **Lien Gold → index** (D4) : une table `index_runs` (version Delta Gold source, modèle, date,
  empreinte des `doc_id`), puis une métrique « index en retard sur Gold » dans `monitoring-exporter`.
- **Âge de la dernière sauvegarde** exporté et alerté au-delà de 8 jours (la sauvegarde visée est
  hebdomadaire).
- **`airflow db clean`** trimestriel (B6).

### Niveau 3 — Évolutions futures (sur signal, pas avant)

| Évolution | Signal qui la déclenche |
|---|---|
| Remplacer MinIO par un S3 maintenu (Ceph RGW, SeaweedFS, AIStor sous licence, ou S3 cloud). Le code ne voit que `s3://` + `AWS_ENDPOINT_URL`. Prérequis : versioning, écritures conditionnelles pour Delta, migration par `mc mirror` vérifiée par `verifier_restauration_lac.py`. | Toute exposition hors de `127.0.0.1`, ou une nouvelle CVE que le filtre ne peut pas bloquer |
| Surcharge `compose.prod.yaml` : images de registre avec digest, code embarqué, proxy TLS de bord devant `rag-gateway` seulement, avec `real_ip` (S8) | Première cible hors du poste de développement |
| Interfaces d'administration (Airflow, Grafana, console MinIO) jamais publiques : tunnel SSH ou VPN (WireGuard) | Idem |
| Gestionnaire d'authentification Airflow de production (S7) | Plus d'un utilisateur humain |
| Rôle `airflow` non superutilisateur (S6), par dump puis restauration dans une base initialisée avec `POSTGRES_USER=postgres` | À coupler avec la prochaine montée de version majeure de PostgreSQL, qui impose déjà un dump/restauration |
| Sortie d'Airflow par Squid (journal seul d'abord, puis liste blanche) | Exposition, ou exigence de conformité |
| Object Lock sur `raw` | Exigence d'immuabilité réglementaire (impose de recréer le bucket) |
| Battement de cœur externe (« supervision de la supervision ») | Fonctionnement sans surveillance humaine régulière |

---

## 6. Évolutivité : ce qui est prématuré, et quand ça cesse de l'être

| Axe | Aujourd'hui | Signal mesurable de bascule | Première marche (la moins chère) |
|---|---|---|---|
| Exécuteur Airflow | LocalExecutor, parallélisme 4, pools à 1 | Pic mémoire du scheduler > 80 % de 3 Go **malgré** les pools ; ou besoin d'une 2e machine | Monter `memory` sur mesure. Ensuite Celery + Redis. Les pools restent valides (en base). Les tâches ne doivent échanger que par MinIO. |
| API RAG | 1 worker uvicorn | p95 de `/v1/questions` dégradée **hors** latence LLM ; ou 429 légitimes fréquents | `--workers 2`, après avoir vérifié l'état en mémoire (sémaphores, caches). Puis répliques derrière la passerelle (retirer `container_name` ; le `resolver` de nginx répartit déjà). |
| Embeddings | TEI sur CPU ; profil GPU pour réindexer | Indexation > fenêtre mensuelle, ou latence d'encodage des questions > 10 % du temps de réponse | Profil `gpu` existant ; une seconde instance seulement si l'API est répliquée |
| Stockage | MinIO un nœud, un disque | Volume > 50 % du disque, ou besoin de durabilité multi-disque | Remplacement de MinIO (niveau 3) plutôt que l'extension d'un composant sans correctif |
| PostgreSQL | 2 instances séparées : bon choix de cloisonnement | Requêtes vectorielles > SLO (index HNSW à régler d'abord) | Réglage de pgvector avant toute réplique en lecture |
| Monitoring | Prometheus 90 j / 2 Go, Grafana | Plusieurs machines | Agrégation des journaux (Loki) et Alertmanager à ce moment-là, pas avant |
| Kubernetes | — | Plusieurs machines **et** une équipe pour l'exploiter | Non pertinent pour ce projet |

---

## 7. Tableau de priorisation

| Problème | Gravité | Impact | Correction | Priorité |
|---|---|---|---|---|
| S1 `.env` monté dans Airflow (l. 64) | Élevée | Une tâche compromise obtient tous les secrets, dont le root MinIO | Montages explicites (§5.1) | **N1** |
| D1 Sauvegarde sur le même disque | Élevée | Perte définitive des archives pré-2023 et du SCD2 | Copie externe (§5.2) | **N1** |
| D3 Modèles hors sauvegarde | Moyenne | Index inutilisable après perte du modèle | `cp data/models` (§5.2) | **N1** |
| S2 Secrets des tâches dans l'apiserver (l. 36-51) | Moyenne | Le seul composant exposé porte les clés MinIO et Resend | Ancre `x-airflow-task-env` (§5.1) | **N1** |
| D2 Sauvegarde avec le compte root (sauvegarde.sh l. 45) | Moyenne | Le moindre privilège n'est pas respecté | Compte en lecture (§5.2) | **N1** |
| S5 Postgres et services internes avec Internet (l. 925) | Moyenne | Exfiltration possible après compromission | `airflow-backend` (§5.3) | N2 |
| S4 `minio-server` en root (l. 177) | Moyenne | Composant à CVE connues, sans durcissement | Non-root, `read_only` (§5.5) | N2 |
| S3 Sockets montés dans cAdvisor (l. 807-808) | Moyenne | Root sur l'hôte si cAdvisor est compromis | Durcissement, risque documenté (§5.4) | N2 |
| B1/B2 Image Airflow non reproductible, digests figés | Moyenne | Builds divergents, failles figées | Digest, contraintes, bot (§5.6) | N2 |
| B3 Pas de `pids_limit` | Faible | Emballement de processus non borné | Mesure + règle (§5.4) | N2 |
| D4 Lien Gold → index | Faible | Retard de l'index invisible | `index_runs` (§5.7) | N2 |
| MinIO sans maintenance | Élevée en prod, faible en local | Plus de correctifs | Remplacement (§5, N3) | N3 (bloquant prod) |
| S7 Authentification Airflow de dev | Faible en local | — | Gestionnaire de production | N3 (bloquant prod) |
| S6 `airflow` superutilisateur | Faible | Rebond vers le conteneur postgres | Dump/restauration lors d'une montée de version | N3 |
| S8 Limite de débit par IP | Faible | Limite globale derrière un proxy | `real_ip` | N3 |
| B5 `NCBI_EMAIL` sans garde (l. 46) | Faible | Valeur vide silencieuse | `:?` (§5.1) | N1 (inclus) |
| B6 Pas de rétention des journaux et de la base | Faible | Croissance lente | `airflow db clean` | N2 |

---

## 8. Plan de migration

Principe : une étape = un commit = un retour arrière possible. Chaque étape se fait **hors run** :
`sauvegarde_si_necessaire.sh` sait déjà détecter un run en cours, avec la même requête que ci-dessous.

**Étape 0 — Préalables (toutes les étapes)**

```bash
docker exec genomique-postgres psql -U airflow -d airflow -Atc \
  "SELECT count(*) FROM dag_run WHERE state IN ('running','queued')"   # doit valoir 0
./scripts/sauvegarde.sh
docker compose config > /tmp/compose-avant.yml   # référence pour comparer
```

**Étape 1 — Tests de caractérisation**
- Fichiers : `RAG/tests/test_compose_security.py`.
- Ajouter les 3 tests du §5.1 et celui du §5.3. Ils doivent **échouer** aujourd'hui, ce qui prouve
  qu'ils détectent le problème.
- Risque : nul. Retour arrière : aucun nécessaire.

**Étape 2 — Montages et secrets Airflow (§5.1)**
- Fichiers : `docker-compose.yml`. Services : les 5 Airflow.
- Commandes :

```bash
docker compose up -d --force-recreate airflow-init airflow-apiserver airflow-scheduler airflow-dag-processor airflow-triggerer
docker compose exec airflow-scheduler sh -c 'test ! -e /opt/projet/.env && echo OK'
docker compose exec airflow-apiserver sh -c 'env | grep -cE "AWS_SECRET|SMTP_DEFAULT|ADMIN_PASSWORD"'   # 0
docker compose exec airflow-scheduler airflow dags list-import-errors                                   # vide
pytest -q RAG/tests/test_compose_security.py
```

- Test fonctionnel : déclencher `dag_test_alerte`, qui doit envoyer l'e-mail (vérifie le SMTP dans le
  scheduler et les callbacks), puis une tâche courte qui lit MinIO.
- Risque : un import hors des 4 dossiers.
- Retour arrière : `git revert` puis la même commande `up -d`. Aucune donnée n'est touchée.

**Étape 3 — Sauvegarde (§5.2)**
- Fichiers : `create-buckets.sh`, `docker-compose.yml` (`minio-init`), `.env.example`, `.env`,
  `sauvegarde.sh`.
- Commandes :

```bash
docker compose up -d minio-init
COPIE_EXTERNE=/mnt/e/sauvegardes ./scripts/sauvegarde.sh
./scripts/verifier_restauration_lac_airflow.sh   # sur la copie externe
```

- Risque : un compte mal attaché fait échouer la sauvegarde. Elle échoue bruyamment (`set -e`), sans
  rien supprimer : la rotation vient après.
- Retour arrière : revenir au compte root dans le script.

**Étape 4 — Réseau `airflow-backend` (§5.3)**
- Fichiers : `docker-compose.yml`, `docker/e3b/docker-compose.e3b.yml`.
- Commandes :

```bash
docker compose up -d   # recrée les services dont les réseaux changent ; postgres redémarre (stop_grace_period 60 s)
docker exec genomique-postgres sh -c 'wget -q -T 5 -O /dev/null https://www.ncbi.nlm.nih.gov && echo FUITE || echo bloqué'
./scripts/sauvegarde.sh                      # le chemin réseau du mc jetable fonctionne toujours
```

- Test fonctionnel : un run complet d'un panel le mois suivant, ou un déclenchement manuel conforme à la
  règle « mois en cours uniquement ».
- Risque : conflit de sous-réseau avec un autre projet Docker de la machine (`genomica-apps`,
  `breastai`). Vérifier d'abord avec
  `docker network inspect $(docker network ls -q) | grep -n 172.31.249`.
- Retour arrière : `git revert` puis `up -d` ; le réseau orphelin se supprime avec
  `docker network rm genomique_airflow-backend`.

**Étape 5 — MinIO non-root (§5.5), d'abord sur la pile E3b**
- Fichiers : `docker-compose.yml`. Service : `minio-server`.
- Commandes :

```bash
# Recette sur E3b (volumes séparés), puis pile principale :
docker compose stop minio minio-server
docker run --rm -v genomique_minio-data:/data alpine:3.24.2@sha256:294b683cb724975bec92580e1e685676bd4b50bda910ddb8c51d4cabeaec77e6 chown -R 10001:10001 /data
docker compose up -d minio-server minio
docker exec genomique-minio id                       # uid=10001
python -I scripts/verifier_restauration_lac.py …     # ou relecture d'une table Gold
```

- Risque : MinIO refuse de démarrer (écriture sous HOME ou dans le volume). Il ne démarre pas du tout,
  donc rien n'est écrit dans un état partiel.
- Retour arrière : `chown -R 0:0` sur le volume, puis `git revert`.

**Étape 6 — PID (§5.4) :** mesurer pendant le run mensuel suivant, appliquer la règle, recréer les
services un par un. Retour arrière : retirer la ligne.

**Étape 7 — Image Airflow (§5.6) :** sur une branche. Construire, lancer `pytest tests_airflow -q`, faire
un run de panel sur E3b, comparer les sorties Gold avec `scripts/comparer_piles.sh`, puis basculer.
Retour arrière : l'image précédente reste dans le cache local (`docker image ls`), on la retague.

Après chaque étape : mettre à jour `reference/audit_securite.md` (statut des constats) et
`docs/PROJECT.md` s'il existe.

---

## 9. Ce que je n'ai pas vérifié

- Les comportements marqués **[à vérifier]** : `cap_drop` sur cAdvisor ; MinIO non-root avec HOME en
  tmpfs ; `MINIO_ROOT_PASSWORD_FILE` sur ce build compilé ; écritures conditionnelles de delta-rs sur
  MinIO ; compatibilité des contraintes Airflow 3.3.1 avec `requirements.txt` ; support de Compose par
  Dependabot ; sens de `source_version`.
- Le pic de PID pendant un run (seules les valeurs au repos ont été relevées).
- Les dépendances du code Airflow ont été déduites des imports des DAG. Une lecture de fichier
  dynamique hors des 4 dossiers m'aurait échappé : c'est le rôle de `list-import-errors` et du run de
  test de l'étape 2.
