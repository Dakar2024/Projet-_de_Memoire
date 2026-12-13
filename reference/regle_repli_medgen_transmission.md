# Règle de repli : mode de transmission MedGen

Décidée le 10/12/2026 avant la relance du run de décembre. Code :
`_inheritance_with_fallback` dans `src/transformations/bronze_to_silver.py`.

## Constat

Au run du 10/12/2026, l'esummary MedGen de NCBI renvoie un bloc `<ModesOfInheritance>` vide pour
tous les concepts. Pour le panel cancer du sein, 0 concept sur 352 a un mode de transmission, contre 85 sur 351
en novembre. Le reste du `conceptmeta` est intact (OMIM, définitions, signes cliniques).
Un rejeu de l'ingestion MedGen le même matin a donné le même résultat.

Le contrôle d'avant publication a donc refusé le Silver des deux panels : `medgen_inheritance` était vide.
Il n'y a eu aucune écriture, et le Gold et l'index RAG sont restés sur novembre.

## Règle

1. Si MedGen renvoie au moins un mode de transmission pour le panel, on prend la donnée du mois. Rien ne change.
2. S'il n'en renvoie **aucun** pour tout le panel, on considère que la source est en panne. Ce n'est pas
   une absence réelle. On reprend alors la table `medgen_inheritance` déjà publiée pour ce panel,
   limitée aux CUI encore présents ce mois-ci. Le journal le signale par un avertissement
   « source dégradée ».
3. Sans version publiée, ou si la reprise est vide, la table reste vide et le contrôle bloque comme
   avant. Le contrôle qualité n'est pas assoupli.

## Justification

- **Pas d'invention :** chaque ligne reprise a été validée et publiée le mois précédent. Le mode de
  transmission d'une maladie ne change presque jamais d'un mois à l'autre.
- **Pas de perte silencieuse :** publier une table vide ferait disparaître la ligne « Inheritance » des
  fiches RAG sans que rien ne le signale.
- **Pas de blocage pour un enrichissement secondaire :** ClinVar, RefSeq, HPO et NCBI Gene sont sains.
- **Retour automatique :** dès que NCBI renvoie de nouveau des modes, la règle 1 s'applique.

## Limite

Pour décembre 2026, le mode de transmission est celui de novembre. Un mode ajouté ou corrigé par NCBI
entre-temps n'apparaît pas. Les autres alternatives ont été écartées :
- prendre la transmission dans HPO (`phenotype.hpoa`) : c'est une nouvelle source, alors que le
  périmètre est gelé ;
- tolérer une table vide : c'est une perte de donnée.

Tests : `tests/transformations/test_bronze_to_silver.py`, fonctions `test_inheritance_fallback_*` et
`test_bronze_to_silver_*inheritance*`.
