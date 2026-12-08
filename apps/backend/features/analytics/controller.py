from litestar import Controller, Request, get
from litestar.params import Parameter

from core.exceptions import NotFoundError
from core.guards import active_user_guard
from features.analytics import service
from features.analytics.lake import GoldCache, GoldSnapshot
from features.analytics.schemas import (
    AnalyticsDiseasesResponse,
    AnalyticsGenesResponse,
    AnalyticsOverview,
    AnalyticsPanel,
    AnalyticsReclassificationsResponse,
    AnalyticsReviewStatusResponse,
    AnalyticsVariantTypesResponse,
    GeneDetailResponse,
    PanelsResponse,
)

ArchiveParam = Parameter(query="archive", required=False, pattern=r"^\d{4}-\d{2}$")
SYMBOL_MAX_LENGTH = 32


async def _snapshot(request: Request, archive: str | None = None) -> GoldSnapshot:
    cache: GoldCache = request.app.state.gold
    snapshot = await cache.snapshot()
    service.check_archive(snapshot, archive)
    return snapshot


class AnalyticsController(Controller):
    """Figures of gold/analytique for signed-in users and the admin; read-only."""

    path = "/analytics"
    tags = ["Analytics"]
    guards = [active_user_guard]

    @get("/overview")
    async def overview(
        self, request: Request, panel: AnalyticsPanel | None = None, archive: str | None = ArchiveParam
    ) -> AnalyticsOverview:
        return service.overview(await _snapshot(request, archive), panel)

    @get("/genes")
    async def genes(
        self, request: Request, panel: AnalyticsPanel | None = None, archive: str | None = ArchiveParam
    ) -> AnalyticsGenesResponse:
        return service.genes(await _snapshot(request, archive), panel)

    @get("/genes/{symbol:str}")
    async def gene_detail(
        self, request: Request, symbol: str, archive: str | None = ArchiveParam
    ) -> GeneDetailResponse:
        detail = None
        if len(symbol) <= SYMBOL_MAX_LENGTH:
            detail = service.gene_detail(await _snapshot(request, archive), symbol)
        if detail is None:
            raise NotFoundError("Ce gène ne fait pas partie des panels.")
        return detail

    @get("/review-status")
    async def review_status(
        self, request: Request, panel: AnalyticsPanel | None = None, archive: str | None = ArchiveParam
    ) -> AnalyticsReviewStatusResponse:
        return service.review_status(await _snapshot(request, archive), panel)

    @get("/variant-types")
    async def variant_types(
        self, request: Request, panel: AnalyticsPanel | None = None, archive: str | None = ArchiveParam
    ) -> AnalyticsVariantTypesResponse:
        return service.variant_types(await _snapshot(request, archive), panel)

    @get("/diseases")
    async def diseases(
        self, request: Request, panel: AnalyticsPanel | None = None, archive: str | None = ArchiveParam
    ) -> AnalyticsDiseasesResponse:
        return service.diseases(await _snapshot(request, archive), panel)

    @get("/reclassifications")
    async def reclassifications(
        self, request: Request, panel: AnalyticsPanel | None = None, archive: str | None = ArchiveParam
    ) -> AnalyticsReclassificationsResponse:
        return service.reclassifications(await _snapshot(request, archive), panel)


@get("/panels", tags=["Analytics"])
async def list_panels(request: Request) -> PanelsResponse:
    """Public: the landing page shows the panel genes and the archive size before any sign-in."""
    return service.panels(await _snapshot(request))
