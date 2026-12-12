# Résultats — mesure bilingue FR/EN et RefSeq dans le RAG

> Mesure faite du 10 au 12/12/2026, après la ré-indexation du run mensuel du 10/12/2026
> (Gold `1e19daa5db37`). Règle fixée d'avance : `reference/regle_mesure_bilingue.md` (01/12/2026).
> Données : `data/experiments/bilingue/` (vérité terrain, séries de recherche, réponses générées).

## 1. Verdict

**Changement accepté** : les cinq conditions sont remplies, avec un écart sur E3 en français (§3).

| # | Condition | Valeur mesurée | Seuil | Verdict |
|---|---|---|---|---|
| F1 | Aucune régression du filtre hors périmètre ni des identifiants extraits | empreinte `fd240e4b7d50` | `fd240e4b7d50` (code de `9239e55`) | OK |
| F2 | Recherche française inchangée | score moyen **0,849** | ≥ 0,805 (0,815 du 20/11 − 0,01) | OK |
| E1 | Questions anglaises à identifiant (partie 2) | **20/20** | 20/20 | OK |
| E2 | Recherche anglaise proche de la française | score moyen **0,824** | ≥ 0,799 (0,849 − 0,05) | OK |
| E3 | Réponse dans la langue de la question | 0 erreur : 89/89 en anglais, **55/55 en français** | 0 erreur sur 89 par langue | OK, sur échantillon en français |

Contrôles de cohérence des deux séries de recherche, tous vérifiés : mêmes questions que la vérité terrain
(empreinte), même modèle d'analyse (`groq-gpt-oss-20b`), même prompt d'analyse, même index que la vérité
terrain, même configuration.

La recherche française progresse de 0,815 à 0,849 avec le nouvel index (fiches citant leur transcrit RefSeq).
La recherche anglaise reste à 0,025 de la française, bien en dessous de la tolérance de 0,05.

## 2. Statuts des réponses générées

| Langue | Réponses | answered | not_in_sources | unverifiable | partial | out_of_scope |
|---|---|---|---|---|---|---|
| Anglais | 89/89 | 65 | 10 | 10 | 0 | 4 |
| Français | 55/89 | 48 | 4 | 2 | 1 | 0 |

Les statuts autres que `answered` sont des refus ou des réponses retenues par les contrôles déterministes.
E3 ne porte que sur la langue ; la fidélité des réponses n'est pas mesurée ici (règle §4).

## 3. Écart à la règle : E3 en français sur 55 questions au lieu de 89

**Ce qui s'est passé.** Les 178 générations de E3 passent par `groq-gpt-oss-120b` sur l'offre gratuite de
Groq. Après les 89 réponses anglaises, le quota de tokens journalier a été épuisé (erreurs 429 répétées).
Du 11/12 midi au 12/12 02h UTC, il n'a libéré que 2 à 3 réponses par heure : 55 réponses françaises
obtenues, 34 restantes, soit une quinzaine d'heures de plus.

**Décision (12/12/2026, validée par l'utilisateur).** Clore la mesure avec E3 en français sur les 55 réponses
obtenues, sans changer de modèle (la comparaison entre langues ne tiendrait plus) ni passer à une offre
payante. Décision prise après avoir vu les 55 réponses : elle est présentée comme un écart, pas comme la règle.

**Pourquoi le verdict tient.**
- Le prompt de génération français est inchangé (`generation-v6`, même empreinte, règle §5) : le risque de
  E3 portait sur le prompt anglais ajouté, mesuré en entier (89/89).
- F1 et F2, qui protègent le français, sont mesurées en entier et ne dépendent pas de la génération.

**Limite.** Les 55 réponses françaises couvrent la seule partie 1 (55 des 59 questions sans identifiant).
Les parties 2 (questions à identifiant) et 3 ne sont pas couvertes en français pour E3 ; elles le sont en
anglais. Les réponses déjà générées restent dans `data/experiments/bilingue/reponses/fr.json` :
`repondre --langue fr` reprend à la 56e question si l'on veut compléter la série plus tard.

## 4. Reproduire

```
venv/bin/python -m RAG.experiments.mesure_bilingue evaluer
```

La commande refuse une série incomplète : elle ne s'exécutera qu'une fois les 89 réponses françaises obtenues.
Les chiffres ci-dessus ont été calculés avec les mêmes fonctions du script (`decide`, `f1_fingerprint`,
`answer_in_language`, `_scores_of`), sans ce contrôle de complétude.
