# Résultats E3a — Évaluation de la génération (mode indicatif)

> Mesure terminée le 2026-12-01. **Juge non validé** : l'annotation humaine en aveugle prévue par le
> protocole (spec E3a §7, `RAG/experiments/evaluation_e3a.yaml`) n'a pas été faite. Les scores du juge sont
> donc **indicatifs** et la règle de choix fixée d'avance **n'est pas appliquée** : aucun modèle de génération
> n'est désigné officiellement. Un contrôle humain sur 10 réponses (02/12/2026, §4.3) indique que le juge est
> **trop indulgent**. Sorties : `data/experiments/e3a-groq/evaluation.json` (non versionné).

## 1. Ce qui a été fait

| Étape | Résultat |
|---|---|
| Jeu de questions | 70 questions tirées (strates I 25, S 25, G 10, M 10), figées le 14/10/2026 |
| Recherche figée | 70 recherches ; les 70 questions appellent le LLM (aucun message fixe) |
| Générations | 330/330 : 3 candidats × (70 questions au passage 1 + 20 reprises aux passages 2 et 3), Groq, 0 $ |
| Jugements | 330/330 par `gemini-3.5-flash-lite` (offre gratuite), 0 $ ; plus 40 rejugements de l'échantillon |
| Annotation humaine | validation à 40 **non faite** ; contrôle ponctuel sur 10 réponses le 02/12/2026 (§4.3) |
| Évaluation | `evaluer --indicatif` (mode ajouté le 01/12/2026 : refuse toujours une série incomplète ou divergente) |

Le corpus est celui d'avant l'ajout de RefSeq au RAG, et les questions sont en français seulement
(`ecart-refseq`, `rag-bilingue-fr-en` : chantiers prévus après E3a).

## 2. Résultats par candidat (indicatifs)

| Mesure | `groq-gpt-oss-120b` | `groq-qwen3.8-27b` | `groq-gpt-oss-20b` | Seuil (règle) |
|---|---|---|---|---|
| Fidélité moyenne (juge) | **0,925** | **0,974** | **0,896** | ≥ 0,90 |
| Pertinence moyenne (0 à 1) | 0,945 | 1,000 | 0,945 | départage |
| Taux de rejet | 4,3 % (3/70) | 8,6 % (6/70) | 8,6 % (6/70) | ≤ 25 % |
| Abstention à tort | 2,9 % (2/70) | **11,4 % (8/70)** | 4,3 % (3/70) | ≤ 10 % |
| Réponses jugées | 55 | 50 | 55 | — |
| Latence médiane de génération | 16,8 s | 31,0 s | 15,8 s | départage |
| Coût moyen | 0 $ | 0 $ | 0 $ | départage |

Statuts des 70 réponses brutes :

| Statut | 120b | qwen | 20b |
|---|---|---|---|
| answered | 50 | 33 | 49 |
| partial | 2 | 11 | 0 |
| not_in_sources | 15 | 13 | 15 |
| unverifiable | 3 | 6 | 6 |
| out_of_scope | 0 | 7 | 0 |

**Lecture, à titre indicatif seulement.** Si le juge avait été validé, les seuils fixés d'avance
élimineraient `groq-qwen3.8-27b` (abstention à tort 11,4 % > 10 %) et `groq-gpt-oss-20b` (fidélité
0,896 < 0,90), et retiendraient `groq-gpt-oss-120b`. Deux réserves :

- l'élimination de `gpt-oss-20b` se joue à 0,004 du seuil, un écart du même ordre que l'imprécision d'une
  moyenne sur 55 réponses ;
- Qwen est le plus fidèle mais aussi le plus prudent : il s'abstient ou répond en partie plus souvent, ce
  qui protège la fidélité au prix de réponses utiles.

Le profil de génération en service (`RAG/config.yaml`, `generation_profile: essai-groq-gpt-oss-120b`) reste
**provisoire** ; cette mesure ne suffit pas à le rendre officiel.

## 3. Recherche (vérité terrain par règles, sans LLM)

| Strate | n | Précision | Rappel |
|---|---|---|---|
| I (identifiant) | 25 | 0,12 | **1,00** (premier document pertinent : 100 %) |
| S (signification) | 25 | 0,14 | **0,31** |
| G (gène) | 10 | 0,07 | 0,70 |
| M (maladie) | 10 | 0,31 | 0,66 |

Les questions à identifiant sont parfaites. Les questions par signification clinique (S) ont un rappel faible ;
c'est la piste d'amélioration la plus nette du RAG, analysée ci-dessous.

### 3.1 Pourquoi le rappel S est faible (analyse du 02/12/2026)

Une question S croise **trois critères exacts** : un gène, une signification clinique et une maladie précise,
souvent rare (« Quels variants pathogènes de CHEK2 sont rapportés dans le thymome ? »). Le rappel vaut
documents trouvés / min(documents pertinents, 10) : il n'est donc pas plafonné par les 10 documents
renvoyés. 14 des 25 questions n'ont qu'**un seul** document pertinent (médiane : 1).

Deux causes, vérifiées sur le texte indexé des documents pertinents :

1. **La maladie est absente du texte indexé.** La fiche ne cite que les premières maladies associées, puis
   « and N more ». Pour 8 questions sur 25, au moins un document pertinent ne contient pas le nom de la maladie ;
   pour 3 d'entre elles (S06, S18, S22), aucun. Aucune recherche sur le texte ne peut les trouver.
2. **La maladie est noyée.** Quand elle est présente, c'est une maladie parmi des dizaines (jusqu'à
   « and 121 more ») et des phénotypes. Le vecteur de la fiche reflète surtout les maladies dominantes : la
   maladie demandée ne fait pas remonter la fiche parmi les centaines de fiches du même gène et de la même
   signification.

**Piste : aiguiller ces questions vers une requête structurée.** Une question S est un filtre, pas une question
de ressemblance. L'analyse extrait déjà le gène et la signification et traduit la question en anglais ; il lui
faudrait aussi le nom de la maladie. La question serait alors envoyée à une requête SQL sur une table
variant × maladie (toutes les maladies de ClinVar, Silver `clinvar_variant_disease`, sans troncature), qui
renvoie la liste exacte et le nombre total ; les fiches trouvées sont ensuite données au modèle de génération.
La recherche sémantique reste pour les questions libres. Points durs : rapprocher le nom de maladie demandé de
celui de ClinVar (synonymes ; les identifiants MedGen ou OMIM aideraient) et tenir la table à jour à chaque run.
Le gain se mesurerait sur la strate S de E3a, avec une règle fixée avant la mesure. Non réalisé : périmètre gelé
jusqu'à la soutenance.

## 4. Fiabilité du juge

### 4.1 Stabilité (juge contre lui-même)

Les 40 réponses de l'échantillon ont été jugées deux fois, hors cache :

- écart moyen de fidélité entre les deux jugements : **0,009** (sur une échelle de 0 à 1) ;
- kappa pondéré de pertinence : **0,66**.

Le juge est stable sur la fidélité ; sa note de pertinence l'est moins.

### 4.2 Pourquoi pas de validation humaine

L'annotation humaine en aveugle des 40 réponses n'a pas été faite. Une fiche a été remplie le 01/12/2026,
mais sa provenance (`annotation_papier/provenance_annotation_e3a.json`) montre que 81 % des verdicts,
37 réponses « oubliée » sur 40 et 39 pertinences sur 40 venaient d'un pré-remplissage par un LLM (Claude)
non retouché. Elle n'a donc pas été importée comme annotation humaine. L'utilisateur a choisi de conclure en mode
indicatif plutôt que de refaire l'annotation sur une fiche vierge.

### 4.3 Contrôle humain ponctuel sur 10 réponses (02/12/2026)

L'utilisateur a annoté à la main, en aveugle (ni modèle ni note du juge affichés), les **10 premières réponses
de l'échantillon** : son ordre a été tiré au hasard à sa création, et la règle « les 10 premières » a été fixée
avant de lire les réponses. Fiche : `annotation_papier/fiche_humaine_10.txt` ; calcul :
`data/experiments/e3a-groq/controle_humain_10.json`. Ce n'est pas la validation à 40 du protocole et elle
n'est pas enregistrée comme telle.

| Mesure | Valeur |
|---|---|
| Accord brut de fidélité (affirmations) | 38/52 |
| Kappa de fidélité | **0,24** (IC 95 % par grappes : 0,00 à 0,77) |
| Kappa de fidélité sans la réponse 5 | 0,61 (38/42) |
| Part d'affirmations soutenues | juge **0,88**, humain **0,69** |
| Pertinence | juge : 2 aux 10 réponses ; humain : 2 (×4), 1 (×5), 0 (×1) ; kappa pondéré 0 (le juge ne varie pas) |
| Affirmations signalées mal découpées / réponses avec oubli | 15 / 3 |

**Lecture.** L'écart vient surtout d'une réponse (question M sur CDH1 et les tumeurs de l'estomac) : le modèle
présente dix variants comme associés à la « condition Stomach cancer », alors que ce terme n'apparaît que
dans les phénotypes HPO liés (*Related phenotypes*), pas dans les maladies associées au variant
(*Associated conditions*). Le juge a accepté les dix affirmations ; l'annotateur humain les a refusées.
Le juge laisse donc passer une confusion de sens entre phénotype lié et maladie associée, et il note la
pertinence sans nuance.

Conséquences, à titre indicatif (10 réponses, une réponse pèse lourd) :

- les fidélités du §2 sont **probablement surestimées** ; l'écart entre candidats n'est pas remis en cause par ce
  contrôle, qui ne compare pas les modèles ;
- le juge ne serait pas validé s'il fallait appliquer le seuil de kappa (0,6) à ces 10 réponses ;
- piste d'amélioration : distinguer dans les fiches et le prompt « maladies associées » et « phénotypes liés ».

### 4.4 Accord entre deux LLM (complément, pas une validation)

La fiche entièrement remplie par Claude a été comparée au juge Gemini
(`data/experiments/e3a-groq/accord_gemini_claude.json`) :

| Mesure | Valeur |
|---|---|
| Kappa de fidélité (224 affirmations) | 0,87 (IC 95 % par grappes : 0,40 à 1,00) |
| Kappa pondéré de pertinence (40 réponses) | 1,00 |
| Affirmations signalées mal découpées | 11 |
| Réponses avec une affirmation oubliée | 9 |

Cet accord dit seulement que deux LLM de familles différentes (Google, Anthropic) jugent de façon proche.
Il ne dit pas s'ils se trompent ensemble. On ne peut pas non plus vérifier que l'annotation de Claude était faite en aveugle : elle
a été produite dans une session qui avait accès aux fichiers de la campagne. L'intervalle de confiance
très large vient du petit nombre de réponses (40) et du regroupement par réponse.

## 5. Écarts au protocole et limites

1. **Juge non validé** (§4) : c'est la limite principale. Les scores sont indicatifs et aucune désignation n'est officielle.
   Le contrôle humain sur 10 réponses (§4.3) le trouve trop indulgent.
2. **Changement de juge** le 22/11/2026 : `gemini-3.8-flash` (20 requêtes/jour gratuites) remplacé par
   `gemini-3.5-flash-lite`, avant tout jugement retenu (les 330 jugements sont tous du même juge).
3. **Empreinte des réglages** : depuis le 30/11/2026, elle exclut le juge. Les manifestes existants ont été migrés
   après vérification que seul le juge différait ; une sauvegarde d'avant la migration est conservée.
4. Offres gratuites : pas de zéro rétention chez Google ; trois candidats ouverts de taille moyenne, sans
   modèle fermé de pointe.
5. Questions en français seulement ; corpus sans RefSeq.
6. Rappel faible des questions S (§3.1) : maladie absente ou noyée dans le texte des fiches.

## 6. Ce qui permettrait de conclure officiellement

Annoter les 40 réponses à la main sur une fiche vierge (`annotation_papier/`, outil dans le dossier de
travail de l'utilisateur ; la page interactive du §4.3 peut servir pour les 30 restantes), puis lancer
`evaluer` sans `--indicatif`. Le rejugement et tout le reste
sont déjà faits : seule l'annotation manque.
