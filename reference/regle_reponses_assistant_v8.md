# Règle de décision : réponses de l'assistant (`generation-v8`) et messages sans réponse

> Fixée le 2026-12-21, **avant** la mesure sur la recette E3a, après le retour d'un utilisateur de test.
> Le code est écrit sur la branche `feat/assistant-reponses`. Il n'est pas déployé : la pile locale monte
> ce dossier, donc un redémarrage de `rag-api` l'activerait.

## 1. Constat (test utilisateur du 21/12/2026)

| Message | Réponse avant | Cause |
|---|---|---|
| « que sais tu faire ? » | présentation de l'outil | règle exacte `^que sais-tu faire$` |
| « tu sais faire quoi », « fais-moi une démo », « tu ne m'aides pas ? » | « Aucune fiche ClinVar du panel… » | même intention, tournure non reconnue : recherche puis aucun document |
| « bof », « uhuhjkkkk… » | « Aucune fiche… » | un message sans question part en recherche |
| « écris-moi un petit script python » | hors périmètre, étiquette « Conseil clinique » | aucune règle pour la programmation ; le prompt ne nommait que `acmg` et `clinical_advice` |
| « donne-moi une info qui se trouve sur ClinVar » | un variant BRCA1 pris au hasard | une demande sans objet renvoie le document le moins éloigné |

S'y ajoutent trois défauts : le message sans réponse affiché deux fois (bandeau et texte) ; le mot « fiche »
(vocabulaire interne de l'index) dans les refus ; et des réponses réduites à une définition, alors que la fiche
contient le type de variant, le transcrit, le nombre de soumissionnaires, la date d'évaluation, les maladies
et les phénotypes. Le plafond de 1 500 caractères et 5 éléments par liste date du prompt v5. Il avait été
posé après une réponse de plus de 4 000 caractères.

## 2. Ce qui change

1. **Conversation sans recherche ni LLM** (`RAG/src/generation/conversation.py`). Toutes les tournures de
   « que sais-tu faire » reçoivent la même présentation. Deux nouveaux sujets : `unclear` (réaction ou suite
   de touches) et `vague` (demande sans objet : on demande de préciser). Les trois répondent avec des
   questions d'exemple. Un message qui nomme un gène ou un variant n'est jamais de la conversation.
2. **Hors domaine** (`scope.py`) : règles pour la programmation (« script », « python », « SQL », « écris…
   une fonction / du code »), jamais pour « code » seul (« que code BRCA1 »).
3. **Messages fixes** (`messages.py`) : ce qui manque, puis quoi faire, avec un exemple, sans « fiche ».
4. **Sources** (`answer.py`, `AnswerBlock.tsx`) : seules les sources citées par le modèle s'affichent. Une
   réponse non vérifiable ne montre plus les 10 candidats de la recherche. Un refus ou une conversation n'en
   montre jamais.
5. **Prompt `generation-v8`** : un gabarit par ligne. D'abord une phrase qui répond, puis **Classification**
   (statut de revue traduit par une table fixe avec ses étoiles, alignée sur `_REVIEW_STATUS_STARS` du Gold),
   **Variant** (type traduit par une table fixe), **Maladies associées** (recopiées telles quelles) et
   **Phénotypes**. Les dates sont en français, le séparateur est « ; ». La réponse fait au plus 2 500
   caractères et 8 éléments par liste ; le plafond dur reste à 4 000 caractères.
6. **Deux contrôles déterministes** (`checks.py`) :
   - `inheritance_not_in_sources` : un mode de transmission absent des documents cités et de la question
     rejette la réponse ;
   - `unfilled_slot` : une case du gabarit restée vide (« OMIM ? », « <date> ») rejette la réponse.

   Un « et N autres » sans nombre devient « et d'autres ».
7. **Corrections après l'essai utilisateur du 23/12/2026** (20 questions, captures d'écran). Toutes sont
   déterministes, aucune ne touche au prompt ni aux statuts mesurés par E3a :
   - **Nombre restant recalculé** (`fix_list_counts`). Défaut vu dans 10 réponses sur 10 : le modèle coupe
     la liste à 8 éléments mais recopie le « and N more » de la fiche (BRCA2 c.5946del : « et 32 autres »
     au lieu de 34 ; HBB c.20A>T : « et 5 autres » maladies au lieu de 10). Le reste vaut désormais la taille
     de la liste de la fiche citée moins les éléments affichés. La correction n'est faite que si une seule
     fiche citée porte cette liste, sinon la ligne et sa fiche ne s'apparient pas. Avec un séparateur
     virgule, le nombre affiché est incertain : on écrit « et d'autres ».
   - **`absence_not_in_sources`** (`check_absence_claims`). Défaut vu une fois, le plus grave : « ClinVar ne
     documente pas de phénotype pour ce variant » sur BRCA2 c.5946del, dont la fiche en liste 42. Une
     absence de phénotypes ou de maladies est rejetée quand toutes les fiches citées portent cette liste.
   - **Comptage** (`scope.py`). « Combien de phénotypes / maladies » pour un variant nommé n'est plus un
     comptage : c'est la taille d'une liste de sa fiche, comme le nombre de soumissionnaires.
   - **Message `VARIANT_WITHOUT_ANSWER`**. Quand le variant est trouvé par son identifiant exact mais que le
     modèle répond `not_in_sources`, le message ne demande plus de « préciser le gène et le variant ».

   Restent à décider par la mesure, parce qu'ils changent le prompt ou un statut compté par E3a : corriger une
   prémisse fausse (« pourquoi c.5946del est classé bénin ? ») au lieu de s'abstenir ; répondre à la question
   dès la première phrase ; traduire les modes de transmission par une table fixe et ne les attribuer qu'à la
   maladie qui les porte.

## 3. Essai réel (21/12/2026, 15 questions, processus séparé du service)

Il a été conduit en trois passes, avec corrections entre les passes.

- **Passe 1** : la structure est suivie, mais la forme varie (« 3★ », dates anglaises, « Deletion »).
- **Passe 2** : la forme est homogène, mais le modèle prête « autosomique dominante » à toutes les maladies de
  BRCA2 c.5946del, dont la fiche ne donne **aucun** mode de transmission. Il écrit aussi « OMIM ? ». Les
  contrôles existants ne vérifient pas les maladies : la réponse serait passée. Ce cas est à l'origine des
  deux contrôles du §2.6 et de la consigne « maladies recopiées telles quelles ».
- **Passe 3** : 15/15 statuts attendus et 0 rejet. Le mode de transmission n'est cité que quand la fiche le
  donne (HBB). Les nombres restants sont exacts (HBB : 10 phénotypes dans la fiche + 92 = 94).

Les deux contrôles ont été rejoués sur les réponses enregistrées de la mesure bilingue (49 FR, 65 EN). Aucune
case vide n'a été trouvée. Une transmission reprise de la question (« maladie récessive ») est désormais admise.

## 4. Règle (fixée avant la mesure)

Mesure : la recette E3a (`questions_evaluation_e3a.yaml`, 70 questions), avec le profil
`groq-gpt-oss-120b` et l'index courant, en comparant `generation-v8` à `generation-v7`
(`reference/resultats_e3a.md`).

`generation-v8` est accepté seulement si **toutes** les conditions sont remplies :

| # | Condition | Comment c'est vérifié |
|---|---|---|
| R1 | Taux de rejet ≤ 10 % (v7 : 4,3 %) | contrôles déterministes, calculés par le code |
| R2 | Abstention à tort ≤ 5 % (v7 : 2,9 %) | vérité terrain par règles |
| R3 | Aucun fait inventé dans 20 réponses `answered` tirées au sort | annotation humaine (maladies, transmission, statut de revue, dates) |
| R4 | Gabarit respecté dans ces 20 réponses (phrase de réponse, puis lignes étiquetées) | annotation humaine |

Si R1 ou R2 échoue, le prompt est corrigé ou ramené à `generation-v7`, sans toucher au reste (conversation,
messages, sources). Si R3 échoue, la réponse fautive devient un cas de test et un contrôle est ajouté avant
toute nouvelle mesure.
