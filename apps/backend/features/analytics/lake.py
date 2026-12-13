"""Reads gold/analytique (Delta tables on MinIO) into memory, at most once an hour per worker.

The Gold only changes at the monthly run and the useful columns weigh a few tens of MB, so each worker
keeps one snapshot: every request is then an in-memory aggregation, with no MinIO round trip.
"""

from __future__ import annotations

import asyncio
import logging
import time
from collections.abc import Callable
from dataclasses import dataclass

import anyio
import polars as pl
from deltalake.exceptions import DeltaError

from core.exceptions import AppError
from core.settings import settings
from features.analytics.significance import classify_significance

logger = logging.getLogger(__name__)

S3_SCHEME = "s3://"

# Only the columns the screens use: the whole Gold would cost memory in every worker.
_COLUMNS: dict[str, list[str]] = {
    "fact_variant": [
        "alleleid", "gene_symbol", "clinical_significance", "review_status", "chromosome", "variant_type",
        "panel", "month",
    ],
    "fact_variant_disease": ["alleleid", "medgen_cui", "disease_name", "gene_symbol", "panel"],
    "fact_reclassification": ["alleleid", "gene_symbol", "significance_from", "significance_to", "changed_on", "panel"],
    "dim_gene": ["gene_symbol", "description", "maplocation", "summary", "panel"],
    "dim_disease": ["medgen_cui", "omim_id", "orpha_id", "mondo_id", "modes_inheritance"],
    "dim_review_status": ["review_status", "stars"],
    "bridge_gene_phenotype": ["gene_symbol", "hpo_id", "frequency"],
    "dim_phenotype": ["hpo_id", "hpo_name"],
}


class AnalyticsUnavailableError(AppError):
    code = "unavailable"
    status = 503


@dataclass(frozen=True)
class GoldSnapshot:
    """The Gold tables of the latest archive; `fact_variant` carries its class and review stars."""

    archive: str
    variants: pl.DataFrame
    variant_diseases: pl.DataFrame
    reclassifications: pl.DataFrame
    genes: pl.DataFrame
    diseases: pl.DataFrame
    gene_phenotypes: pl.DataFrame
    phenotypes: pl.DataFrame


def _storage_options(uri: str) -> dict[str, str] | None:
    """MinIO credentials of the read-only analytics account; None for a local path (tests)."""
    if not uri.startswith(S3_SCHEME):
        return None
    return {
        "aws_endpoint_url": settings.LAKE_ENDPOINT_URL,
        "aws_region": "us-east-1",
        "aws_access_key_id": settings.LAKE_ACCESS_KEY,
        "aws_secret_access_key": settings.LAKE_SECRET_KEY,
        # Plain HTTP stays on the internal Docker network between the API and the MinIO proxy.
        "aws_allow_http": "true",
    }


def _read(gold_uri: str, table: str) -> pl.DataFrame:
    uri = f"{gold_uri.rstrip('/')}/{table}"
    return pl.read_delta(uri, columns=_COLUMNS[table], storage_options=_storage_options(uri), credential_provider=None)


def _with_classes(variants: pl.DataFrame, review_stars: pl.DataFrame) -> pl.DataFrame:
    """Adds `significance_class` and `stars`; a status the Gold cannot rate keeps null stars."""
    labels = variants["clinical_significance"].unique().to_list()
    classes = {label: classify_significance(label) for label in labels}
    stars = review_stars.unique("review_status").with_columns(pl.col("stars").cast(pl.Int8))
    return variants.with_columns(
        pl.col("clinical_significance").replace_strict(classes, return_dtype=pl.String).alias("significance_class"),
    ).join(stars, on="review_status", how="left")


def load_snapshot(gold_uri: str) -> GoldSnapshot:
    """Blocking: run it in a thread. Raises AnalyticsUnavailableError when the lake cannot be read."""
    try:
        tables = {table: _read(gold_uri, table) for table in _COLUMNS}
    except (DeltaError, OSError) as error:
        # The lake address and the error class are enough to diagnose; never the credentials.
        logger.error("Gold illisible (%s) : %s", gold_uri, type(error).__name__)
        raise AnalyticsUnavailableError("Les données analytiques sont momentanément indisponibles.") from error
    variants = tables["fact_variant"]
    return GoldSnapshot(
        archive=str(variants["month"].max() or ""),
        variants=_with_classes(variants, tables["dim_review_status"]),
        # A disease row without MedGen identifier cannot be counted or linked.
        variant_diseases=tables["fact_variant_disease"].filter(pl.col("medgen_cui").is_not_null()),
        reclassifications=tables["fact_reclassification"],
        genes=tables["dim_gene"],
        # dim_disease repeats a disease shared by both panels.
        diseases=tables["dim_disease"].unique("medgen_cui", keep="first"),
        gene_phenotypes=tables["bridge_gene_phenotype"],
        phenotypes=tables["dim_phenotype"].unique("hpo_id", keep="first"),
    )


class GoldCache:
    """One snapshot per worker, reloaded after `ttl_s`; concurrent requests share a single reload."""

    def __init__(
        self,
        gold_uri: str,
        ttl_s: float,
        loader: Callable[[str], GoldSnapshot] = load_snapshot,
        time_fn: Callable[[], float] = time.monotonic,
    ) -> None:
        self._gold_uri = gold_uri
        self._ttl_s = ttl_s
        self._loader = loader
        self._time_fn = time_fn
        self._snapshot: GoldSnapshot | None = None
        self._loaded_at = 0.0
        self._lock = asyncio.Lock()

    async def snapshot(self) -> GoldSnapshot:
        # An uncontended asyncio lock costs nothing; during a reload the other requests wait for it.
        async with self._lock:
            if self._snapshot is None or self._time_fn() - self._loaded_at >= self._ttl_s:
                self._snapshot = await anyio.to_thread.run_sync(self._loader, self._gold_uri)
                self._loaded_at = self._time_fn()
            return self._snapshot
