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


class AnalyticsOverview(BaseModel):
    archive: str
    panel: AnalyticsPanel | None
    total_variants: int
    by_class: ByClassCounts
    gene_count: int
    disease_count: int


class GeneAnalyticsItem(BaseModel):
    symbol: str
    panel: AnalyticsPanel
    total: int
    by_class: ByClassCounts


class AnalyticsGenesResponse(BaseModel):
    archive: str
    items: list[GeneAnalyticsItem]


class ReviewStarItem(BaseModel):
    stars: Stars
    count: int


class AnalyticsReviewStatusResponse(BaseModel):
    items: list[ReviewStarItem]


class VariantTypeItem(BaseModel):
    type: str
    count: int


class ChromosomeItem(BaseModel):
    chromosome: str
    count: int


class AnalyticsVariantTypesResponse(BaseModel):
    by_type: list[VariantTypeItem]
    by_chromosome: list[ChromosomeItem]


class DiseaseItem(BaseModel):
    name: str
    medgen_cui: str
    variant_count: int


class AnalyticsDiseasesResponse(BaseModel):
    items: list[DiseaseItem]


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
