# Déploiement de Genomica sur le serveur

Un push sur `main`, une fois la CI verte, met le site à jour sans intervention :

```
push sur main ──> CI (tests, lint, scans) ──> deploy.yml : images backend + frontend publiées sur GHCR
                                                         └─> SSH : deploy/deploy.sh <sha> sur le serveur
                                                                    ├─ git checkout <sha> (code de la pile données)
                                                                    ├─ docker compose up -d --build (pile données, depuis le cache)
                                                                    └─ apps/compose.prod.yml : pull (3 essais) + up --wait
                                                             └─> vérification de https://genomica.mantsouaka.tech
```

Si un conteneur ne devient pas sain, `deploy.sh` remet le dernier commit déployé avec succès, et la CI passe au
rouge. Une autre branche que `main` n'est jamais déployée.

| Élément | Valeur |
|---|---|
| Serveur | `deploy@vps.mantsouaka.tech` (Ubuntu 24.04, Docker, pare-feu : 22, 80, 443) |
| Dépôt sur le serveur | `/mnt/genomica/Projet-_de_Memoire` |
| Site public | `https://genomica.mantsouaka.tech` : nginx de l'hôte → frontend `127.0.0.1:3001` |
| Images | `ghcr.io/dakar2024/genomica-{backend,frontend}:<sha>`, publiques (aucun identifiant sur le serveur) |
| Dernier commit déployé | `~/.genomica-deployed` sur le serveur |

Airflow, Grafana et la console MinIO ne sont jamais publics. On les ouvre par un tunnel SSH, par exemple :
`ssh -L 8080:127.0.0.1:8080 -L 3000:127.0.0.1:3000 deploy@vps.mantsouaka.tech`.

## Mise en place (une seule fois)

### 1. Clé SSH dédiée à la CI

Sur ton PC, une clé qui ne sert qu'au déploiement (ce n'est pas ta clé personnelle) :

```bash
ssh-keygen -t ed25519 -f ~/.ssh/genomica_deploy -C "github-actions-deploy" -N ""
ssh-copy-id -i ~/.ssh/genomica_deploy.pub deploy@vps.mantsouaka.tech
```

Empreinte du serveur : la lire **sur le serveur** et la comparer à celle de `ssh-keyscan`. On ne fait pas
confiance au premier contact.

```bash
ssh deploy@vps.mantsouaka.tech 'ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub'
ssh-keyscan -t ed25519 vps.mantsouaka.tech | tee /tmp/known_hosts | ssh-keygen -lf -   # même empreinte ?
```

### 2. GitHub

Dans *Settings → Environments*, créer l'environnement `production`, puis restreindre ses déploiements à la
branche `main`. Y ajouter deux secrets :

| Secret | Contenu |
|---|---|
| `DEPLOY_SSH_KEY` | le contenu de `~/.ssh/genomica_deploy` (clé privée) |
| `DEPLOY_KNOWN_HOSTS` | le contenu de `/tmp/known_hosts` |

Dans *Settings → Secrets and variables → Actions → Variables*, ajouter la variable `DEPLOY_ENABLED` avec la valeur
`true`, **seulement quand les étapes 3 à 5 sont faites**. Sans elle, les images sont publiées mais rien n'est
déployé.

### 3. nginx et HTTPS (sur le serveur, avec sudo)

```bash
cd /mnt/genomica/Projet-_de_Memoire
# Retrait du module ACME (le crash de nginx du 07/12 a suivi son chargement) et des anciens sites.
sudo sed -i '/load_module modules\/ngx_http_acme_module.so;/d' /etc/nginx/nginx.conf
sudo rm /etc/nginx/conf.d/vps.mantsouaka.tech.conf
sudo nginx -t && sudo systemctl reload nginx
# Certificat : le plugin nginx de certbot sert le défi sur le port 80, puis recharge nginx à chaque renouvellement.
sudo certbot certonly --nginx -d genomica.mantsouaka.tech --deploy-hook "systemctl reload nginx"
# Site Genomica, et adresses autorisées sur /admin (fichier propre au serveur, non versionné).
sudo cp deploy/nginx/genomica.conf /etc/nginx/conf.d/genomica.conf
echo "allow <ton-ip>;" | sudo tee /etc/nginx/genomica-admin-ips.conf
sudo rm /etc/nginx/conf.d/default.conf
sudo nginx -t && sudo systemctl reload nginx
```

### 4. Fichiers d'environnement (sur le serveur, jamais dans Git)

| Fichier | Modèle | Valeurs propres à la production |
|---|---|---|
| `.env` (racine) | `.env.example` | **nouveaux** mots de passe, différents de ceux du PC |
| `apps/backend/.env` | `apps/backend/.env.example` | `APP_ENV=production`, `FRONTEND_URL=https://genomica.mantsouaka.tech`, `ALLOWED_ORIGINS=["https://genomica.mantsouaka.tech"]`, `TRUST_FORWARDED_FOR=true`, nouveau `SECRET_KEY` |

Après chaque création : `chmod 600 <fichier>`. Pour générer un mot de passe : `openssl rand -base64 32`.

### 5. Données (une seule fois, depuis le PC)

On copie les données au lieu de les réingérer, car la règle « mois en cours uniquement » rend les mois passés
introuvables :

1. sur le PC, `COPIE_EXTERNE=deploy@vps.mantsouaka.tech:/mnt/genomica/sauvegardes ./scripts/sauvegarde.sh` ;
2. sur le serveur, démarrer la pile données (`docker compose --profile monitoring up -d --build`), puis
   `./scripts/restaurer.sh --pile genomique --pile-principale <copie>` ;
3. copier aussi `data/models` (le modèle d'embedding ONNX), qui n'est pas dans le lac.

Ensuite, premier déploiement à la main : `deploy/deploy.sh <sha de main>`. Après ça, `DEPLOY_ENABLED=true`.

## Au quotidien

| Besoin | Commande |
|---|---|
| Mettre en ligne | fusionner (ou pousser) dans `main` ; suivre l'onglet *Actions*, workflow « Déploiement » |
| Revenir à une version | sur le serveur : `/mnt/genomica/Projet-_de_Memoire/deploy/deploy.sh <sha>` |
| Version en ligne | `cat ~/.genomica-deployed` |
| Journaux de l'application | `docker compose -f apps/compose.prod.yml --env-file apps/backend/.env logs -f api frontend` (avec `IMAGE_TAG=$(cat ~/.genomica-deployed)`) |
| Autoriser une adresse sur `/admin` | ajouter `allow <ip>;` dans `/etc/nginx/genomica-admin-ips.conf`, puis `sudo nginx -t && sudo systemctl reload nginx` |
| Suspendre le déploiement automatique | variable `DEPLOY_ENABLED` à `false` |

Les données (lac, base vectorielle) ne passent pas par ce déploiement : le run mensuel d'Airflow les met à jour
sur le serveur. Une modification de `docker-compose.yml` redémarre les conteneurs concernés : éviter d'en fusionner
une pendant le run du 10.

## Limites connues

- La CSP autorise les scripts en ligne (`'unsafe-inline'`) : l'hydratation de TanStack Start en injecte sans
  nonce. Le reste est fermé : aucune ressource tierce, aucun cadre.
- La restriction de `/admin` porte sur les pages. Les actions d'administration passent par les server functions
  (`/_serverFn`) : elles restent protégées par le rôle administrateur et la double authentification du backend.
- Si le proxy Cloudflare (nuage orange) est activé un jour, nginx verra les adresses de Cloudflare : il faudra
  alors configurer `real_ip_header CF-Connecting-IP` avec les plages de Cloudflare.
