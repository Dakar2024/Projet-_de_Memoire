# Règle : annotation humaine complémentaire du modèle retenu (E3a)

> Fixée le 23/12/2026, **avant** tout tirage et toute annotation complémentaire. Toute modification
> ultérieure de cette règle est datée et justifiée ici, jamais faite après avoir vu les résultats.

> **Statut (23/12/2026) : reportée en perspective.** L'échantillon a été tiré et les fiches générées, mais
> aucune annotation n'a été faite : l'étudiant a choisi de ne rien changer à la veille de la soutenance.
> Aucun résultat partiel n'existe ; la fidélité publiée reste celle des 14 réponses (§1). La règle s'applique
> telle quelle le jour où l'annotation est reprise.

## 1. Pourquoi

La fidélité humaine de `groq-gpt-oss-120b`, modèle retenu par E3a, repose sur **14 réponses** annotées
(`reference/resultats_e3a.md` §2.1) : 0,918, IC 95 % de 0,825 à 1,000. La borne basse passe sous le seuil de
0,90, et l'intervalle est trop large pour décrire le modèle en service.

## 2. Ce que la mesure ne fait pas

- Elle **ne refait pas le choix du modèle**. La décision E3a du 06/12/2026 est appliquée sur l'échantillon de
  40 réponses tiré avant la mesure ; la reprendre après avoir vu de nouveaux résultats serait un choix a
  posteriori. Elle reste acquise quel que soit le résultat.
- Elle **ne modifie pas** les 40 annotations officielles, l'échantillon officiel, les prompts, les questions ni
  `RAG/experiments/evaluation_e3a.yaml`.
- Les annotations sont faites **par l'étudiant**, à la main. Aucun pré-remplissage par un LLM (motif : §4.2 de
  `resultats_e3a.md`, fiche écartée car pré-remplie à 81 %).

## 3. Population et ordre

- **Population** : toutes les réponses du passage 1 de `groq-gpt-oss-120b` qui ont été jugées et portent au
  moins une affirmation, **moins** les 14 déjà annotées : 41 réponses, 174 affirmations (dénombrées le
  23/12/2026 avant tirage ; strates I 19, S 11, M 6, G 5).
- C'est un **recensement** : avec les 14 déjà annotées, les 55 réponses jugées du modèle sont toutes annotées.
- **Ordre d'annotation** : permutation aléatoire, graine `20261223`, figée dans le fichier d'échantillon avant
  la première page.

## 4. Protocole d'annotation

Identique à celui du 06/12/2026 :
- mêmes définitions (affirmation soutenue par les documents transmis ou non, `m` si mal découpée, affirmation
  oubliée, pertinence 2 / 1 / 0) ;
- mêmes documents, dans le même affichage (documents citant l'identifiant de la question en tête) ;
- pages sans la note du juge ; groupes de 5 réponses, fiche texte remplie à la main puis importée par l'outil,
  qui refuse une fiche dont le nombre de verdicts ne correspond pas aux affirmations.

**Écart assumé** : l'aveugle sur le modèle n'a plus d'objet, toutes les réponses venant du même modèle.
L'aveugle sur le juge est maintenu.

## 5. Ce qui est calculé et rapporté

Sur les **55 réponses** (14 + 41) :
1. **fidélité humaine** de `groq-gpt-oss-120b` : moyenne par réponse de la part d'affirmations soutenues et IC
   95 % par bootstrap (même fonction et même graine de bootstrap que E3a) ;
2. **kappa juge / humain** de fidélité et de pertinence, avec IC par grappes, en complément du kappa des 40 ;
3. affirmations mal découpées et réponses avec oubli.

Le résultat est rapporté **quel qu'il soit** dans `reference/resultats_e3a.md`. Si la moyenne est sous 0,90
ou si la borne basse reste sous 0,90, c'est écrit comme une limite du modèle en service, sans changer la
décision du §2.

## 6. Outil

`RAG/experiments/evaluation_generation.py`, commandes `complement-tirer`, `complement-pages`,
`complement-importer`, `complement-evaluer`. Sorties dans `data/experiments/e3a-groq/complement_120b/`.
