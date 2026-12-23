# Règle de repli : mode de transmission MedGen

Décidée le 10/12/2026 avant la relance du run de décembre, corrigée le 23/12/2026 : il ne s'agit pas d'une
panne mais d'un retrait durable de la donnée par NCBI. Code : `_inheritance_with_fallback` et
`_last_month_with_inheritance` dans `src/transformations/bronze_to_silver.py`.

## Constat

Au run du 10/12/2026, l'esummary MedGen de NCBI renvoie un bloc `<ModesOfInheritance>` vide pour
tous les concepts. Pour le panel cancer du sein, 0 concept sur 352 a un mode de transmission, contre 85 sur 351
en novembre. Le reste du `conceptmeta` est intact (OMIM, définitions, signes cliniques).
Un rejeu de l'ingestion MedGen le même matin a donné le même résultat.

Le contrôle d'avant publication a donc refusé le Silver des deux panels : `medgen_inheritance` était vide.
Il n'y a eu aucune écriture, et le Gold et l'index RAG sont restés sur novembre.

### Vérification du 23/12/2026 : retrait durable, pas une panne

| Vérification | Résultat |
|---|---|
| Bronze MedGen de novembre (`dt=2026-11-01`, panel cancer du sein) | 85 concepts sur 351 avec un mode de transmission |
| Bronze MedGen de décembre (`dt=2026-12-01`) | 0 sur 352 ; le bloc `<ModesOfInheritance>` est présent mais vide, le reste du `conceptmeta` est intact |
| esummary NCBI du 23/12/2026, Familial cancer of breast (C0346153, UID 87542) | `<ModesOfInheritance></ModesOfInheritance>`, toujours vide 13 jours après le run |
| Page web MedGen du même concept | plus aucune section « Mode of inheritance » |
| README du FTP MedGen (modifié le 19/11/2026) | aucune annonce |

La donnée a donc disparu de l'API et des pages de MedGen. Notre lecture du XML n'est pas en cause. Aucune
annonce officielle n'a été trouvée.

## Règle

1. Si MedGen renvoie au moins un mode de transmission pour le panel, on prend la donnée du mois. Rien ne change.
2. S'il n'en renvoie **aucun** pour tout le panel, ce n'est pas une absence réelle : MedGen ne fournit plus
   la donnée. On reprend alors la table `medgen_inheritance` déjà publiée pour ce panel, limitée aux CUI
   encore présents ce mois-ci. Le journal le signale par un avertissement « source dégradée », qui donne
   le dernier mois où MedGen a fourni un mode de transmission et l'âge de la donnée. Exemple au run de
   janvier : « dernière transmission fournie par MedGen : 2026-11, âge 2 mois ». Ce mois est retrouvé dans
   les partitions Bronze MedGen, qui sont conservées. Aucune colonne n'est ajoutée au Silver. Si aucune
   partition ne contient de transmission, le journal écrit « mois d'origine introuvable dans le Bronze ».
3. Sans version publiée, ou si la reprise est vide, la table reste vide et le contrôle bloque comme
   avant. Le contrôle qualité n'est pas assoupli.

## Justification

- **Pas d'invention :** chaque ligne reprise a été validée et publiée le mois précédent. Le mode de
  transmission d'une maladie ne change presque jamais d'un mois à l'autre.
- **Pas de perte silencieuse :** publier une table vide ferait disparaître la ligne « Inheritance » des
  fiches RAG sans que rien ne le signale.
- **Pas de blocage pour un enrichissement secondaire :** ClinVar, RefSeq, HPO et NCBI Gene sont sains.
- **Retour automatique possible :** si NCBI renvoie de nouveau des modes, la règle 1 s'applique sans
  intervention. Au 23/12/2026, rien ne l'annonce : il faut considérer la reprise comme durable.
- **Âge visible :** chaque run qui reprend la donnée le dit dans le journal, avec son âge en mois. La donnée
  figée ne passe donc pas inaperçue.

## Limite

Depuis décembre 2026, le mode de transmission est celui de novembre 2026, et il le restera tant que la
règle s'applique. Deux conséquences :
- un mode ajouté ou corrigé par NCBI après novembre n'apparaît pas ;
- une maladie qui entre dans le panel après novembre n'aura **jamais** de mode de transmission. Sa fiche RAG
  n'a pas de ligne « Inheritance », et le contrôle `inheritance_not_in_sources` empêche le modèle d'en
  inventer une.

Les autres solutions ont été écartées pour l'instant :
- prendre la transmission dans HPO (`phenotype.hpoa`, annotations de l'aspect « I », reliées par les
  numéros OMIM de `medgen_mim`) : la source est maintenue, mais c'est une nouvelle source alors que le
  périmètre est gelé avant la soutenance, et il faudrait mesurer sa couverture. C'est la piste à reprendre
  après la soutenance si le retrait se confirme ;
- tolérer une table vide : c'est une perte de donnée.

Tests : `tests/transformations/test_bronze_to_silver.py`, fonctions `test_inheritance_fallback_*`,
`test_months_between_*`, `test_last_month_with_inheritance_*` et `test_bronze_to_silver_*inheritance*`.
