import json

import responses

from ingestion.http_client import NcbiClient, RateLimiter
from tests.sent_requests import request_params, sent_params

ESEARCH = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi"
ESUMMARY = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi"
NCBI_DEFAULT_RETMAX = 20


def _client():
    return NcbiClient(
        email="test@example.com",
        rate_limiter=RateLimiter(0.0, sleep_fn=lambda s: None),
    )


def _search(uids):
    return {"esearchresult": {"count": str(len(uids)), "idlist": uids}}


def _summaries(uids):
    # NCBI liste les UID du lot dans `uids`, pas forcément dans l'ordre demandé.
    return {"result": {"uids": list(reversed(uids)),
                       **{uid: {"accessionversion": f"NM_{uid}.1"} for uid in uids}}}


@responses.activate
def test_fetch_transcripts_returns_one_summary_per_uid():
    from ingestion.refseq import fetch_transcripts

    responses.add(responses.GET, ESEARCH, json=_search(["2778098787", "2240897268"]), status=200)
    responses.add(responses.GET, ESUMMARY, json={"result": {
        "uids": ["2778098787", "2240897268"],
        "2778098787": {"accessionversion": "NM_001432077.1", "slen": 11863},
        "2240897268": {"accessionversion": "NM_000059.4", "slen": 11986}}}, status=200)

    result = fetch_transcripts(_client(), "BRCA2")

    assert [t["accessionversion"] for t in result] == ["NM_001432077.1", "NM_000059.4"]
    assert result[0]["slen"] == 11863


@responses.activate
def test_fetch_transcripts_keeps_every_transcript_beyond_the_default_twenty():
    """TP53 compte 25 ARNm RefSeq : sans `retmax`, NCBI n'en renvoyait que 20 (dont NM_000546 manquant)."""
    from ingestion.refseq import fetch_transcripts

    uids = [str(1000 + i) for i in range(25)]

    def ncbi_search(request):
        # Comportement de NCBI : 20 UID par défaut, `retmax` au plus sinon ; `count` reste le total.
        retmax = int(request_params(request).get("retmax", NCBI_DEFAULT_RETMAX))
        body = {"esearchresult": {"count": str(len(uids)), "idlist": uids[:retmax]}}
        return 200, {}, json.dumps(body)

    responses.add_callback(responses.GET, ESEARCH, callback=ncbi_search)
    responses.add(responses.GET, ESUMMARY, json=_summaries(uids), status=200)

    result = fetch_transcripts(_client(), "TP53")

    assert [t["accessionversion"] for t in result] == [f"NM_{uid}.1" for uid in uids]


@responses.activate
def test_fetch_transcripts_summarises_by_batches_in_search_order():
    from ingestion.refseq import ESUMMARY_BATCH_SIZE, fetch_transcripts

    uids = [str(1000 + i) for i in range(ESUMMARY_BATCH_SIZE + 1)]
    responses.add(responses.GET, ESEARCH, json=_search(uids), status=200)
    responses.add(responses.GET, ESUMMARY, json=_summaries(uids[:ESUMMARY_BATCH_SIZE]), status=200)
    responses.add(responses.GET, ESUMMARY, json=_summaries(uids[ESUMMARY_BATCH_SIZE:]), status=200)

    result = fetch_transcripts(_client(), "BRCA1")

    assert [t["accessionversion"] for t in result] == [f"NM_{uid}.1" for uid in uids]
    assert len(responses.calls) == 3
    assert sent_params(responses.calls[2])["id"] == uids[-1]


@responses.activate
def test_fetch_transcripts_returns_empty_list_when_no_transcript():
    from ingestion.refseq import fetch_transcripts

    responses.add(responses.GET, ESEARCH, json=_search([]), status=200)

    assert fetch_transcripts(_client(), "HBS1L") == []
    assert len(responses.calls) == 1


@responses.activate
def test_fetch_transcripts_restricts_to_human_refseq_mrna():
    from ingestion.refseq import fetch_transcripts

    responses.add(responses.GET, ESEARCH, json=_search([]), status=200)

    fetch_transcripts(_client(), "BRCA1")

    sent = sent_params(responses.calls[0])
    assert sent["db"] == "nuccore"
    assert sent["term"] == (
        "BRCA1[gene] AND human[orgn] AND srcdb_refseq[prop] AND biomol_mrna[prop]"
    )
