# Fiches maladie (MedGen + HPO) dans le RAG et correction des fiches gène

> Décidé et codé le 2026-12-08, **avant** la ré-indexation du run du 10/12/2026 et avant toute mesure.
> Point de départ : le guide de questions métier de l'utilisateur (cinq sources : ClinVar, NCBI Gene,
> MedGen, HPO, RefSeq). L'index ne permettait de répondre qu'aux questions sur ClinVar et sur le
> résumé NCBI Gene.

## 1. Constat (vérifié sur `rag_documents_live` et sur le Silver le 08/12/2026)

| Constat | Cause |
|---|---|
| L'index ne contenait que deux types de fiches : variant (98 018) et gène (18). La description, les identifiants et le mode de transmission des maladies, ainsi que les identifiants HP: des phénotypes, n'étaient pas indexés | choix de conception du 22/09 (`docs/superpowers/specs/2026-09-22-sous-projet-d-silver-gold-design.md` §4.1) : « l'unité est le variant ». Ces données n'allaient que dans `gold/analytique` |
| Fiche HBB : « Associated conditions: -; 6 conditions; 7 conditions; 8 conditions… », sans la drépanocytose. 8 fiches gène sur 18 touchées | 1) le Silver gardait les libellés de regroupement de ClinVar (« 8 conditions », nom et identifiant à la fois, 635 lignes) et « - » ; 2) la fiche gène triait ses maladies **par ordre alphabétique** avant de garder les 5 premières, alors que la spec demande « les plus fréquentes » |
| Les listes de phénotypes contenaient des modes de transmission (« Autosomal dominant inheritance ») et pouvaient contenir des signes déclarés **absents** par HPO (fréquence HP:0040285 « Excluded ») | aucun filtre ; ordre par identifiant HP: ou alphabétique |

## 2. Ce qui change

| Couche | Changement | Pourquoi |
|---|---|---|
| Silver (`bronze_to_silver._build_clinvar_variant_disease`) | les libellés « N conditions » et « - » sont écartés, comme « not provided » | ils ne désignent aucune maladie. Le parsing appartient au Silver (contrat de couche du Gold) |
| Gold RAG, fiche gène | maladies et phénotypes classés par **nombre de variants courants** du gène, puis par nom | conformité à la spec (« les plus fréquents ») ; ordre stable, donc `chunk_id` stable |
| Gold RAG, toutes fiches | phénotypes HPO : signes exclus (fréquence 0) et termes de mode de transmission retirés ; classement par **fréquence HPO décroissante**, fréquence inconnue en dernier | citer un signe absent serait faux ; la transmission a sa propre ligne. Fréquences : Köhler et al., *Nucleic Acids Research* 47(D1), 2019, D1018 (Very frequent 80-99 %, Frequent 30-79 %, Occasional 5-29 %, Very rare 1-4 %, Excluded 0 %) ; milieu de plage retenu |
| Gold RAG, **nouveau type `disease`** | une fiche par CUI MedGen du panel (`doc_id` `medgen:<CUI>`, 446 au 08/12) : nom, identifiants MedGen/OMIM/Orphanet/MONDO, mode de transmission, résumé MedGen (800 caractères), gènes du panel classés par nombre de variants, 15 phénotypes HPO avec leur identifiant | rend la phrase « cinq sources » vraie pour le RAG, pas seulement pour la pipeline ; les données étaient déjà dans le Silver |
| Gold, dimension maladie | `transformations/gold_disease.disease_dimension`, partagée par `dim_disease` et les fiches maladie | une seule règle de choix du nom et des identifiants (défaut D-E3b-1) pour les deux cibles |
| `quality_check_gold` | une fiche maladie par CUI du Silver, ni plus ni moins | même filet que pour les fiches variant et gène |
| Backend, front | `docId` transmis ; la carte de source affiche « NCBI Gene » ou « MedGen · CUI » avec un lien vers la notice MedGen, sans pastille de signification ; le rapport exporté cite la notice MedGen et la colonne `source_doc_id` | traçabilité : chaque fiche citée renvoie à sa notice d'origine |

**Ce que la fiche maladie ne contient pas, volontairement :** aucun décompte de variants ni aucune
classification. Compter et lister reviennent à l'Analytique (le RAG ne lit que 10 fiches), et les
contrôles déterministes n'acceptent une signification clinique que depuis une fiche de variant.

**Pas de fiche par phénotype** (871 termes) : une fiche d'une ligne est mal retrouvée par similarité ;
le phénotype garde son contexte dans la fiche de sa maladie, avec son identifiant HP:.

## 3. Mesures déjà faites (08/12/2026, Silver réel du 01/11, sans écriture dans le lac)

| Mesure | Résultat |
|---|---|
| Documents construits | 98 018 variant, 18 gène, 446 maladie |
| Taille, tokenizer de `NeuML/pubmedbert-base-embeddings` | max 436 tokens (maladie), 260 (gène), 257 (variant) ; **aucun au-delà de 512** → plafond de 15 phénotypes validé |
| Taille en caractères | max 1 681, sous le plafond de 2 000 du contrôle qualité |
| Fiches maladie sans phénotype HPO | 370 sur 446 : HPO n'annote une maladie que par OMIM/Orphanet, et beaucoup de concepts MedGen n'en ont pas |
| Fiche HBB, phénotypes | « Hypochromic microcytic anemia; Reduced beta/alpha synthesis ratio; Hepatomegaly… » (avant : ordre alphabétique avec « Autosomal dominant inheritance ») |
| Fiche drépanocytose (`medgen:C0002895`), phénotypes | « Chronic hemolytic anemia (HP:0004870); Hemolytic anemia (HP:0001878); Recurrent infections… » |

Le « 8 conditions » encore visible dans la fiche HBB construite le 08/12 disparaît au run du 10/12 :
le Silver sera reconstruit avec le nouveau filtre.

## 4. Règle de décision, fixée avant la mesure du 10/12/2026

La ré-indexation du 10/12 porte en une fois trois changements : RefSeq et bilingue
(`reference/regle_mesure_bilingue.md`), et les fiches maladie. Les conditions F1 à E3 de la règle
bilingue restent la **non-régression**. On y ajoute :

| # | Condition | Comment c'est vérifié |
|---|---|---|
| M1 | Les fiches maladie sont retrouvées | sur les 10 questions du §5, recherche complète (analyse `groq-gpt-oss-20b`, comme E2a) : une fiche attendue figure dans les 10 documents retrouvés pour **au moins 8 questions sur 10**. Référence avant changement : 0/10 par construction |
| M2 | Pas de régression des questions de variant | condition F2 de la règle bilingue (score E2a français ≥ score du 20/11 − 0,01) |
| M3 | Attribution si F2 échoue | E2a français rejoué sur une copie de l'index sans les lignes `doc_type = 'disease'` : si F2 passe alors, les fiches maladie sont en cause et sont retirées ou corrigées avant toute livraison |

Si M1 échoue, les fiches restent dans le Gold, mais le mémoire présente l'échec avec le score mesuré.
La correction attendue est alors le routage (fiche de maladie citée garantie dans les résultats),
décidé par une nouvelle mesure.

## 5. Questions de la condition M1 (gelées le 08/12/2026)

Aucune ne cite un gène : la recherche filtre par gène quand la question en nomme un, et une fiche
maladie n'a pas de gène (§6).

| # | Question | Fiches acceptées |
|---|---|---|
| 1 | Comment MedGen décrit-il la drépanocytose ? | `medgen:C0002895` |
| 2 | Quel est le mode de transmission de la drépanocytose ? | `medgen:C0002895` |
| 3 | Quels signes cliniques HPO sont associés à la drépanocytose ? | `medgen:C0002895` |
| 4 | Quels identifiants Orphanet et MONDO correspondent au syndrome de prédisposition au cancer du sein et de l'ovaire ? | `medgen:C0677776` |
| 5 | Quels gènes du panel sont liés au syndrome de Li-Fraumeni ? | `medgen:C0085390`, `medgen:C1835398` |
| 6 | Qu'est-ce que la bêta-thalassémie intermédiaire ? | `medgen:C0472767` |
| 7 | Quels phénotypes caractérisent le syndrome de Peutz-Jeghers ? | `medgen:C0031269` |
| 8 | Comment se transmet l'anémie de Fanconi ? | `medgen:C0015625` ou une fiche « Fanconi anemia complementation group … » |
| 9 | Décris le syndrome de Cowden. | `medgen:C0018553`, `medgen:C3554517`, `medgen:CN072330` |
| 10 | What is ataxia-telangiectasia? | `medgen:C0004135` |

## 6. Limites connues d'avance

- **Question qui nomme un gène** (« Quelles maladies sont associées à HBB ? ») : le filtre par gène de
  la recherche écarte les fiches maladie, dont `gene_symbol` est nul. La fiche gène, désormais
  correcte, répond à cette question ; la garantie d'une fiche maladie relève du routage (point 3 du
  plan du 08/12).
- Le nom d'une maladie est celui de ClinVar (« Hb SS disease » pour la drépanocytose) : le premier
  libellé alphabétique du CUI, règle de `dim_disease`. Le résumé MedGen, lui, emploie « Sickle cell
  disease ».
- GeneID, synonymes de gènes, position génomique (GRCh38) et HGVS génomique ne sont toujours pas
  collectés : les questions du guide qui les demandent restent sans réponse.
