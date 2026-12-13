"""Analytics responses: snake_case like apps/frontend/src/features/analytics/schemas.ts, except /api/panels."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from core.schemas import CamelModel
from features.analytics.significance import SignificanceClass

AnalyticsPanel = Literal["breast_cancer", "sickle_cell"]
PanelId = Literal["brca", "sickle"]
Stars = Literal[0, 1, 2, 3, 4]


class ByClassCounts(BaseModel):
    P: int = 0
    LP: int = 0
    VUS: int = 0
    LB: int = 0
    B: int = 0
    conflicting: int = 0
    other: int = 0


class ReviewStarItem(BaseModel):
    stars: Stars
    count: int


class ReclassificationMonthItem(BaseModel):
    month: str
    gene: str
    count: int


class ReclassificationLatestItem(BaseModel):
    variant_id: int
    gene: str
    # `from` is a Python keyword: only the serialized name is `from` (prefer_alias in app.py).
    from_class: SignificanceClass = Field(serialization_alias="from")
    to: SignificanceClass
    changed_on: str


class AnalyticsReclassificationsResponse(BaseModel):
    available_from_next_archive: bool
    by_month: list[ReclassificationMonthItem]
    latest: list[ReclassificationLatestItem]


class GeneDiseaseDetail(BaseModel):
    name: str
    omim_id: str | None
    orpha_id: str | None
    mondo_id: str | None
    inheritance: str | None
    variant_count: int


class GenePhenotypeDetail(BaseModel):
    hpo_id: str
    name: str
    frequency: str | None


class GeneDetailResponse(BaseModel):
    archive: str
    symbol: str
    panel: AnalyticsPanel
    name: str
    location: str
    description: str
    by_class: ByClassCounts
    review_stars: list[ReviewStarItem]
    diseases: list[GeneDiseaseDetail]
    phenotypes: list[GenePhenotypeDetail]


# Rows as tuples: the explorer ships every cell of the archive, and keys repeated a thousand times outweigh the data.
ExplorerCell = tuple[str, SignificanceClass, Stars | None, str, int]
"""gene, class, review stars (None when ClinVar gives no rating), variant type, variant count."""
ExplorerDiseaseCell = tuple[str, SignificanceClass, str, int]
"""gene, class, MedGen CUI, number of distinct variants linked to that disease."""


class ExplorerGene(BaseModel):
    symbol: str
    panel: AnalyticsPanel


class ExplorerDisease(BaseModel):
    medgen_cui: str
    name: str


class AnalyticsExplorerResponse(BaseModel):
    """Whole archive, cut by gene × class × stars × type: the page cross-filters it without another request."""

    archive: str
    genes: list[ExplorerGene]
    diseases: list[ExplorerDisease]
    cells: list[ExplorerCell]
    disease_cells: list[ExplorerDiseaseCell]


class PanelSummary(CamelModel):
    id: PanelId
    genes: list[str]
    variant_count: int


class PanelsResponse(CamelModel):
    """GET /api/panels, public, read by the landing page (camelCase like the other app contracts)."""

    archive: str
    variant_count: int
    disease_count: int
    phenotype_count: int
    panels: list[PanelSummary]
