# Chapitre 2 — Rectificatif (hors mémoire)

Écarts constatés le 11/11/2026 entre ce que décrit
`Chapitre 2 Analyse des besoins et Methodologie Genomica MANTSOUAKA.docx` et l'état réel du
projet. Chaque point donne la preuve, le risque, l'action proposée et ce qu'il faudra changer dans
le chapitre une fois corrigé. Classement du plus grave au moins grave. Les points R1 à R6 du
chapitre 3 restent valables et ne sont pas répétés ici.

## RC1 — Les mesures officielles de la recherche (E2a) et des réponses (E3a) n'ont pas été lancées (haute)

- **Constat.** Les protocoles du § 2.2.5.2 sont écrits, codés et testés, mais aucune série
  officielle n'existe : `data/experiments/` ne contient que `e3b/`, et
  `reference/mesure_recherche_e2a.md` n'existe pas. `RAG/config.yaml` sert encore le profil
  provisoire `essai-groq-gpt-oss-120b`, à la fois pour l'analyse et pour la génération.
- **Risque.** Le chapitre 4 ne pourra rapporter ni le choix du modèle ni la fidélité des réponses,
  alors que la question de recherche promet des réponses « pertinentes, sourcées et fidèles ».
- **Action.** Lancer d'abord E2a (vérité terrain, séries des trois candidats Groq, `evaluer`),
  puis E3a : 70 questions, deux reprises sur 20, jugement, annotation des 40 réponses (environ
  1 h 30), `evaluer`. Prévoir plusieurs jours, à cause du quota journalier des offres gratuites.
- **Dans le chapitre.** Tableau 2.11 : remplacer « profil provisoire » par le modèle retenu. Si les
  mesures ne peuvent pas être faites avant la soutenance, l'écrire comme limite au § 2.2.5.2.

## RC2 — Le dépôt ne reflète pas la décision de mesurer avec Groq et Gemini (haute)

- **Constat.** La décision du 20/10 (candidats Groq, juge Gemini appelé directement) est codée sur
  `rag/mesures-groq-gemini`, branche **non fusionnée** dans `qualite/clean-code`. Sur la branche
  courante, `RAG/README.md` (§ 8.5 et § 10) et `TODO.md` (vérifié le 16/10) décrivent encore les
  candidats OpenRouter et l'achat de crédits. Le rapport de recette `reference/recette_e2b.md`
  n'existe que sur `origin/rag/e2b-correctifs` et quelques branches voisines.
- **Action.** Relire puis fusionner la branche, rapatrier le rapport de recette, mettre à jour le
  README et le TODO. Au chapitre 4, documenter l'écart au protocole d'origine : le juge gratuit ne
  garantit pas la non-conservation des données (acceptable ici, car les fiches sont publiques et les
  questions inventées), et Groq ne publie pas la précision numérique de ses modèles.

## RC3 — Aucun protocole ne compare le RAG à un modèle de langage seul (moyenne à haute)

- **Constat.** L'introduction part du constat qu'un LLM seul invente des identifiants et inverse
  des significations, mais aucun protocole ne le mesure.
- **Action.** Ajouter à E3a un volet « sans fiches » : le modèle retenu répond aux 50 questions
  des familles « variant identifié » et « gène + maladie + signification » sans contexte. Mesures
  objectives, sans juge : signification correcte par rapport à la vérité terrain, et nombre
  d'identifiants inventés. La règle doit être écrite **avant** la mesure, par un amendement daté de
  la spécification E3a.
- **Dans le chapitre.** Ajouter une phrase au paragraphe « Fidélité et pertinence des réponses »
  du § 2.2.5.2 et une ligne au tableau 2.14.

## RC4 — Trois cas d'utilisation spécifiés ne sont pas exposés par l'application (moyenne)

- **Constat.** La figure 2.1 les montre en pointillés : consultation des indicateurs agrégés,
  réglage des quotas et du budget, consultation du journal d'audit et des avis. Les tables
  existent (`gold/analytique`, `app_settings`, `audit_log`, `feedback`), mais le backend n'a pas de
  route : `features/admin` ne propose que la liste, l'approbation et le refus des demandes
  d'accès, et il n'existe pas de module `analytics`.
- **Action.** Les implémenter (l'analytique est la prochaine étape prévue : DuckDB sur
  `gold/analytique`) ou les laisser comme perspective. Le chapitre est déjà honnête sur ce point.
- **Dans le chapitre.** Une fois les routes livrées, retirer les pointillés de la figure 2.1 et le
  paragraphe qui la suit.

## RC5 — Le protocole des ressources n'est pas outillé de bout en bout (moyenne)

- **Constat.** Les chiffres de ressources sont épars. La somme des **limites** mémoire des
  13 services du profil par défaut de `docker-compose.yml` atteint 13,2 Gio, au-dessus de la cible
  de 12 Go (ENF5), alors que la **consommation réelle** relevée au repos le 10/11 (`docker stats`)
  est d'environ 4,0 Gio pour le pipeline et le RAG.
- **Action.** Écrire un relevé reproductible (au repos, pendant un run, pendant une indexation,
  taille du disque), puis ramener la somme des limites sous 12 Go, ou expliquer que ce sont des
  plafonds jamais atteints en même temps.
- **Dans le chapitre.** ENF5 (tableau 2.4) : préciser si le critère porte sur les plafonds ou sur
  la consommation mesurée.

## RC6 — Les besoins des utilisateurs n'ont pas été recueillis formellement (moyenne)

- **Constat.** Les besoins du § 2.1.1 sont déduits du contexte et d'échanges avec un seul
  spécialiste (biologiste de l'Institut Pasteur de Dakar). Il n'existe ni grille d'entretien, ni
  compte rendu, ni test avec un utilisateur.
- **Action.** Mener un court entretien structuré avant la soutenance : soumettre le tableau 2.2
  (les questions réellement posées, celles qui manquent) et cinq réponses du système, puis
  consigner un compte rendu daté. Lui demander aussi s'il accepte d'être mentionné.
- **Dans le chapitre.** Premier paragraphe du § 2.1.1.1 : citer ce compte rendu.

## RC7 — La dernière recette de la génération est en échec (moyenne)

- **Constat.** Dernière recette E2b : 19/20 sur les questions à identifiant et 9/10 sur les pièges,
  pour des seuils de 100 %. La série de contrôle hors périmètre est compromise (`TODO.md`, § 1).
- **Action.** Refaire la recette avec le modèle retenu par E3a et une nouvelle série de contrôle.

## RC8 — Classification des gènes : vérifier le tableau 1 de Tung et al. (2024) (faible)

- **Constat.** Le chapitre reprend, comme le chapitre 1, la répartition des 12 gènes entre risque
  élevé et risque modéré selon Tung et al. (2024). Le résumé de l'article, lu sur Europe PMC le
  11/11, renvoie à son tableau 1 sans lister les gènes. La répartition n'a donc pas été vérifiée
  dans le texte intégral.
- **Action.** Contrôler le tableau 1 de l'article (accès JCO) et corriger les chapitres 1 et 2 si
  besoin. Trancher aussi le cas de NF1, que `reference/genes_cancer_sein.md` laisse « optionnel ».

## RC9 — La confidentialité repose sur un engagement, pas sur un contrôle (faible)

- **Constat.** L'application accepte du texte libre ; l'engagement « aucune donnée de patient »
  est une case datée, sans détection technique. Le profil de génération en service est le profil
  d'essai Groq, dont la non-conservation des données doit être activée à la main dans la console
  du fournisseur ; rien dans le dépôt ne prouve qu'elle l'est.
- **Action.** Vérifier le réglage, le consigner (date et capture), et mentionner l'absence de filtre
  comme limite.

## RC10 — Cohérence avec les autres chapitres (information)

- `chapitre3_pipeline.docx` cite Landrum et al. (2018) et Köhler et al. (2021), alors que les
  chapitres 1 et 2 citent Landrum et al. (2025) et Gargano et al. (2024) : il faut aligner le
  chapitre 3.
- La justification « scripts Python plutôt que NiFi ou Kafka » figure maintenant au § 2.2.3 ; le
  § 3.3.2 du chapitre 3 peut se réduire à un renvoi.
- Si le règlement du master demande de déclarer l'usage d'un assistant d'IA, le § 2.2.1
  (démarche de travail) est le bon endroit, en une phrase factuelle.
