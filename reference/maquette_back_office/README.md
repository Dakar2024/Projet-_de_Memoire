# Maquette du back-office (décembre 2026)

Maquette interactive de la refonte du back-office administrateur. Elle sert de référence
visuelle avant l'implémentation dans `apps/frontend` et `apps/backend`. Toutes les données
sont fictives ; les adresses e-mail utilisent des domaines réservés `.example`.

Les fichiers `.dc.html` sont au format de l'outil de maquettage : ouverts seuls dans un
navigateur, ils n'affichent que le gabarit, pas les données.

## Écrans

| Fichier | Écran | Contenu |
|---|---|---|
| `Main.dc.html` | Vue d'ensemble | Inscrits, en ligne, hors ligne, en attente ; courbe des connexions (24 h, 7 j, 30 j) ; présence avec voyants ; demandes à traiter ; utilisateurs par fonction ; état du service |
| `Activity.dc.html` | Activité | Sessions, questions, carte de chaleur jour × heure, sessions récentes |
| `Users.dc.html` | Utilisateurs | Filtres par statut, recherche, tableau ; fiche profil (photo ou icône, fonction, établissement, usage prévu, quota) |
| `Requests.dc.html` | Demandes d'accès | Boîte de réception et fiche ; toute adresse e-mail est acceptée ; refus avec motif obligatoire |
| `Audit.dc.html` | Journal d'audit | Filtres par catégorie, recherche, niveaux Information / Attention / Critique |
| `Settings.dc.html` | Paramètres | Accès (validation manuelle), sécurité (2FA admin verrouillée), quota de l'assistant |

`canvas.json` décrit la disposition des écrans dans l'outil.

## Décisions prises sur la maquette

| Décision | Raison |
|---|---|
| L'administrateur est un compte système : il n'apparaît ni dans la liste ni dans les compteurs d'utilisateurs | Les indicateurs doivent décrire les professionnels qui utilisent Genomica, pas l'exploitant |
| Écran « Analytique ClinVar » retiré | L'administrateur gère les comptes et le service, pas l'analyse des variants |
| Vue d'ensemble centrée sur les utilisateurs ; délai de réponse relégué dans « État du service » ; nombre de questions dans « Activité » | Ce sont les informations dont l'administrateur a besoin au quotidien |
| Logo officiel de l'application (`apps/frontend/public/logo-mark.webp`, `logo-wordmark.webp`) | Cohérence avec le site public |
| Barre latérale repliable | Plus de place pour le contenu ; les icônes restent visibles |
| Cloche de notifications fonctionnelle (non lues, tout marquer comme lu, lien vers l'écran concerné) | Signaler les demandes et incidents sans quitter l'écran courant |

## Adaptation aux écrans

| Largeur | Disposition |
|---|---|
| Plus de 1024 px (ordinateur) | Barre latérale complète, repliable en colonne d'icônes |
| 641 à 1024 px (tablette) | Colonne d'icônes de 76 px, toujours repliée |
| 640 px ou moins (téléphone : iPhone, Android) | Barre d'onglets en bas avec libellés courts, barre du haut avec le logo, marge pour la zone sûre de l'iPhone (`env(safe-area-inset-bottom)`), panneau de notifications en pleine largeur |

Les grilles passent sur une colonne quand la place manque (`minmax(min(Npx, 100%), 1fr)`)
et les tableaux défilent horizontalement.

## Mise à jour du 13/12/2026, après l'implémentation

La maquette a été alignée sur ce qui est construit dans `apps/` (branche `feat/back-office`).

| Retiré de la maquette | Raison |
|---|---|
| « Sujets les plus demandés » (Activité) | Décision du propriétaire : pas de classement des sujets |
| Colonne « Langue » des sessions récentes | La langue d'une session n'est pas enregistrée |
| Domaines e-mail reconnus, alerte « adresse personnelle » | Toute adresse peut demander un compte ; chaque compte est validé à la main |
| Pastille « Tous les services opérationnels », lignes run ClinVar / index RAG / sauvegarde | Le back-office ne lit pas l'état du pipeline ; l'état du service se limite à l'assistant |
| Recherche globale « Ctrl K » | Non construite ; chaque liste a sa propre recherche |
| Notifications par e-mail (Paramètres), catégorie « Données » (Journal) | Aucun réglage ni événement correspondant dans l'application |

Écarts restants, assumés : la page « Usage et coûts » (`admin/analytics`) est conservée dans
l'application, au style de la maquette ; Paramètres y ajoute « Accepter de nouvelles demandes »,
le budget mensuel et la durée de conservation, et affiche en lecture seule la durée de session
et la règle de blocage (10 échecs par adresse en 15 min) ; le back-office propose un thème
sombre, absent de la maquette (palette vérifiée au niveau WCAG AA).

Réalisé côté serveur : présence « en ligne » (`last_seen_at`, activité dans les 5 dernières
minutes), exclusion de l'administrateur dans les requêtes, séries de présence, sessions,
carte de chaleur et délai p95.
