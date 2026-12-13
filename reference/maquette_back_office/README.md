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
| `Activity.dc.html` | Activité | Sessions, questions, carte de chaleur jour × heure, sujets les plus demandés, sessions récentes |
| `Users.dc.html` | Utilisateurs | Filtres par statut, recherche, tableau ; fiche profil (photo ou icône, fonction, établissement, usage prévu, quota) |
| `Requests.dc.html` | Demandes d'accès | Boîte de réception et fiche ; alerte sur adresse personnelle ; refus avec motif obligatoire |
| `Audit.dc.html` | Journal d'audit | Filtres par catégorie, recherche, niveaux Information / Attention / Critique |
| `Settings.dc.html` | Paramètres | Accès, domaines reconnus, sécurité (2FA admin verrouillée), quota de l'assistant, notifications |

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

## Ce que l'implémentation devra ajouter

- **Présence « en ligne »** : l'application n'enregistre aujourd'hui que `last_login_at`.
  Il faudra un champ de dernière activité, mis à jour au plus une fois par minute ;
  « en ligne » = une activité dans les 5 dernières minutes. Pas besoin de temps réel.
- **Exclusion de l'administrateur** côté serveur (`role = 'admin'`) dans la liste et les
  compteurs, pas seulement à l'affichage.
- **Retrait de la route** `admin/analytics` du back-office.
