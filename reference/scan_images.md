# Scan des images Docker (Trivy)

**Date :** 18 novembre 2026
**Outil :** Trivy 0.70.0 (`aquasec/trivy:0.70.0`, `sha256:be1190af…`), en local sur des archives
`docker save` ; en CI par `aquasecurity/trivy-action` v0.36.0, épinglée par SHA
(`ed142fd0673e97e23eac54620cfb913e5ce36c25`, version immuable et signée,
<https://github.com/aquasecurity/trivy-action/releases/tag/v0.36.0>).
**Règle, fixée avant la mesure :** la CI échoue sur une faille **critique qui a un correctif**
(`severity: CRITICAL`, `ignore-unfixed: true`). Une faille sans correctif ne peut pas être traitée par
une mise à jour ; elle relève d'une décision de risque, pas d'un échec de build.

## Pourquoi l'action est épinglée par SHA

Les étiquettes de `trivy-action` ont été compromises en mars 2026 (attaque de la chaîne
d'approvisionnement ; l'éditeur a depuis migré ses étiquettes vers le préfixe `v`). Une étiquette peut être
déplacée, un SHA de commit non. Les actions internes de la v0.36.0 (`setup-trivy`, `actions/cache`) sont
elles aussi épinglées par SHA dans son `action.yaml`.

## Mesure (failles critiques et hautes corrigeables)

| Image | Critiques | Hautes | Origine | Statut en CI |
|---|---|---|---|---|
| `rag-api` (cible `production`) | 1 → **0** | 4 | `certifi` 2026.7.22 (GHSA-6q48-6c7w-9gw2) ; les hautes sont des paquets Debian (`apt`, `libpcre2`, `zlib1g`) | **bloquante** |
| Airflow (`docker/airflow`) | 19 | 152 | paquets Debian de `apache/airflow:3.3.1-python3.12` (`perl` deb12u3 → u4, `libbrotli1`…) | informative |
| MinIO serveur | 5 | 69 | `grpc` 1.72.0 et `amqp091-go` 1.10.0 compilés dans le binaire | informative |
| MinIO `mc` | 1 | 29 | `grpc` 1.71.0 | informative |

Correction appliquée le 18/11 : `certifi` 2026.10.23 (dernière version, publiée le 23/10/2026) dans
`docker/rag-api/requirements.lock`, régénéré avec `--upgrade-package certifi` seulement. La régénération a
aussi ajouté `prometheus-client`, présent dans `requirements.txt` depuis le 29/10 mais absent du verrou :
le verrou était en retard. Vérifié : pip-audit sans avis sur les deux verrous, Trivy sans faille critique
sur l'image reconstruite.

## Pourquoi Airflow et MinIO ne bloquent pas encore

- **Airflow** : la correction passe par une image de base plus récente, épinglée par empreinte
  (constats B1/B2 de `reference/audit_devops_compose.md`), puis par une reconstruction et un run de recette
  de toute la pile. C'est une décision de déploiement, pas un correctif de nuit.
- **MinIO** : le projet n'est plus maintenu ; corriger ses dépendances reviendrait à maintenir un fork.
  Le remplacement est prévu (niveau 3 de l'audit DevOps). D'ici là, MinIO ne doit jamais être exposé.

Ces deux images passent en bloquant (`blocking: true` dans la matrice) dès qu'elles sont corrigées.
