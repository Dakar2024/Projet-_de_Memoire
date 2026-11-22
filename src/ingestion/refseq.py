"""Catalogue des transcrits RefSeq d'un gène, utilisé par la normalisation HGVS."""
from __future__ import annotations

from ingestion.http_client import NcbiClient

# ARNm RefSeq humains : seuls porteurs des accessions `NM_` citées par ClinVar.
REFSEQ_SEARCH_TEMPLATE = (
    "{gene}[gene] AND human[orgn] AND srcdb_refseq[prop] AND biomol_mrna[prop]"
)

# Résumés demandés par lots (368 ARNm pour BRCA1) ; au-delà de 200 UID, NCBI recommande un POST.
ESUMMARY_BATCH_SIZE = 200


def fetch_transcripts(client: NcbiClient, gene_symbol: str) -> list[dict]:
    """Récupère tous les transcrits RefSeq d'un gène, dans l'ordre de la recherche ; vide si non résolu."""
    uids = client.esearch(
        db="nuccore", term=REFSEQ_SEARCH_TEMPLATE.format(gene=gene_symbol)
    )
    summaries: dict[str, dict] = {}
    for start in range(0, len(uids), ESUMMARY_BATCH_SIZE):
        summaries.update(client.esummary_many(db="nuccore", uids=uids[start:start + ESUMMARY_BATCH_SIZE]))
    return [summaries[uid] for uid in uids]
