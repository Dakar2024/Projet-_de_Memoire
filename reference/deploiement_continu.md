# Déploiement continu : choix et incident du premier déploiement (13/12/2026)

## Chaîne retenue

Un push sur `main`, une fois la CI verte, déclenche `.github/workflows/deploy.yml` :
images backend et frontend construites en CI et publiées sur GHCR (étiquette = SHA du commit),
puis connexion SSH au serveur et `deploy/deploy.sh <sha>`. Détails et mise en place : `deploy/README.md`.

| Choix | Raison |
|---|---|
| Images de l'application construites en CI, pas sur le serveur | Un artefact construit une fois, identifié par le SHA ; le serveur ne compile rien. |
| Pile données reconstruite sur le serveur, depuis le cache | Ses images ne portent que les dépendances (le code est monté depuis le dépôt). |
| Clé SSH dédiée, empreinte du serveur épinglée (`DEPLOY_KNOWN_HOSTS`) | Pas de confiance au premier contact ; la clé se révoque sans toucher à l'accès personnel. |
| Environnement GitHub `production` limité à `main` | Un workflow modifié sur une autre branche ne peut pas lire la clé du serveur. |
| Variable `DEPLOY_ENABLED` | Interrupteur : les images se publient sans déploiement tant que le serveur n'est pas prêt. |
| Retour automatique au dernier SHA déployé | Un conteneur qui ne devient pas sain ne laisse pas le site cassé. |

## Incident du premier déploiement

**Constat.** Deux déploiements de suite ont échoué au téléchargement des images, sur
`failed to copy: … read: connection reset by peer` (serveur en IPv6 vers `pkg-containers.githubusercontent.com`).

**Mesures sur le serveur**, pour isoler la cause avant de corriger :

| Test | Résultat |
|---|---|
| Image frontend (443 Mo) via `docker pull` | réussi du premier coup |
| Les 10 couches du backend, une par une, avec `curl` en IPv4 puis en IPv6 | toutes complètes |
| Trois grosses images publiques de GHCR téléchargées en parallèle | réussi |
| `docker pull` du backend (1,56 Go, dont une couche de 300 Mo) | coupé au 1ᵉʳ essai, réussi au 2ᵉ |

**Conclusion.** Ni la configuration, ni IPv6 en soi, ni la visibilité des images : Docker se fait parfois couper
la connexion pendant la grosse couche du backend. Un nouvel essai reprend les couches déjà reçues et termine.

## Décisions

1. **Images rendues publiques** (décision du propriétaire, 13/12). Le dépôt est public : les images ne contiennent
   que ce code compilé, et aucun secret (ceux-ci restent dans les `.env` du serveur). Le serveur n'a plus besoin
   de se connecter au registre : la connexion avec le jeton du job est retirée du workflow, une étape de moins
   qui peut échouer, et aucun jeton GitHub ne transite plus par le serveur.
2. **Trois essais de téléchargement** dans `deploy.sh` (`PULL_ATTEMPTS=3`, 10 s d'attente), règle fixée à partir
   du constat ci-dessus : le 2ᵉ essai a suffi. Au-delà de trois échecs, le déploiement échoue et revient au SHA
   précédent comme avant.

Premier déploiement réussi : commit `2cf9680`, site `https://genomica.mantsouaka.tech` (200 sur `/fr`,
`/fr/admin` redirigé vers la connexion administrateur).
