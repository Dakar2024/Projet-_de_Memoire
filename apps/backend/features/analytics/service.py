"""Aggregations behind the analytics screens: pure functions of a Gold snapshot, testable without MinIO."""

from __future__ import annotations

import polars as pl

from core.exceptions import NotFoundError
from features.analytics.lake import GoldSnapshot
from features.analytics.schemas import (
    AnalyticsDiseasesResponse,
    AnalyticsGenesResponse,
    AnalyticsOverview,
    AnalyticsPanel,
    AnalyticsReclassificationsResponse,
    AnalyticsReviewStatusResponse,
    AnalyticsVariantTypesResponse,
    ByClassCounts,
    ChromosomeItem,
    DiseaseItem,
    GeneAnalyticsItem,
    GeneDetailResponse,
    GeneDiseaseDetail,
    GenePhenotypeDetail,
    PanelId,
    PanelsResponse,
    PanelSummary,
    ReclassificationLatestItem,
    ReclassificationMonthItem,
    ReviewStarItem,
    VariantTypeItem,
)
from features.analytics.significance import classify_significance

# The screens name panels after the disease; the Gold partitions them by a short id.
GOLD_PANEL: dict[AnalyticsPanel, str] = {"breast_cancer": "brca", "sickle_cell": "sickle"}
API_PANEL: dict[str, AnalyticsPanel] = {gold: api for api, gold in GOLD_PANEL.items()}
PANEL_ORDER: tuple[PanelId, ...] = ("brca", "sickle")

# Lists the screens show whole, without paging: the longest tail adds nothing readable to a chart.
TOP_DISEASES = 12
TOP_GENE_DISEASES = 15
TOP_GENE_PHENOTYPES = 40
LATEST_RECLASSIFICATIONS = 10

STAR_LEVELS = (0, 1, 2, 3, 4)


def _in_panel(frame: pl.DataFrame, panel: AnalyticsPanel | None) -> pl.DataFrame:
    return frame if panel is None else frame.filter(pl.col("panel") == GOLD_PANEL[panel])


def _by_class(variants: pl.DataFrame) -> ByClassCounts:
    counts = variants.group_by("significance_class").len()
    return ByClassCounts(**dict(counts.iter_rows()))


def _review_stars(variants: pl.DataFrame) -> list[ReviewStarItem]:
    """Every level from 0 to 4, even empty; variants whose status has no rating are left out."""
    counts = dict(variants.filter(pl.col("stars").is_not_null()).group_by("stars").len().iter_rows())
    return [ReviewStarItem(stars=level, count=counts.get(level, 0)) for level in STAR_LEVELS]  # pyright: ignore[reportArgumentType]


def _chromosome_key(chromosome: str) -> tuple[int, int | str]:
    """Numeric chromosomes in order, then X, Y, MT."""
    return (0, int(chromosome)) if chromosome.isdigit() else (1, chromosome)


def check_archive(snapshot: GoldSnapshot, archive: str | None) -> None:
    """The Gold keeps only the latest archive: asking for another one must fail, not answer with it."""
    if archive is not None and archive != snapshot.archive:
        raise NotFoundError(f"Archive {archive} indisponible : seule {snapshot.archive} est chargée.")


def overview(snapshot: GoldSnapshot, panel: AnalyticsPanel | None) -> AnalyticsOverview:
    variants = _in_panel(snapshot.variants, panel)
    return AnalyticsOverview(
        archive=snapshot.archive,
        panel=panel,
        total_variants=variants.height,
        by_class=_by_class(variants),
        gene_count=_in_panel(snapshot.genes, panel).height,
        disease_count=_in_panel(snapshot.variant_diseases, panel)["medgen_cui"].n_unique(),
    )


def genes(snapshot: GoldSnapshot, panel: AnalyticsPanel | None) -> AnalyticsGenesResponse:
    variants = _in_panel(snapshot.variants, panel)
    items = [
        _gene_item(symbol, gene_panel, variants.filter(pl.col("gene_symbol") == symbol))
        for symbol, gene_panel in _in_panel(snapshot.genes, panel).select("gene_symbol", "panel").iter_rows()
    ]
    items.sort(key=lambda item: item.total, reverse=True)
    return AnalyticsGenesResponse(archive=snapshot.archive, items=items)


def _gene_item(symbol: str, gold_panel: str, variants: pl.DataFrame) -> GeneAnalyticsItem:
    return GeneAnalyticsItem(
        symbol=symbol, panel=API_PANEL[gold_panel], total=variants.height, by_class=_by_class(variants)
    )


def review_status(snapshot: GoldSnapshot, panel: AnalyticsPanel | None) -> AnalyticsReviewStatusResponse:
    return AnalyticsReviewStatusResponse(items=_review_stars(_in_panel(snapshot.variants, panel)))


def variant_types(snapshot: GoldSnapshot, panel: AnalyticsPanel | None) -> AnalyticsVariantTypesResponse:
    variants = _in_panel(snapshot.variants, panel)
    by_type = variants.group_by("variant_type").len().sort(["len", "variant_type"], descending=[True, False])
    by_chromosome = variants.filter(pl.col("chromosome").is_not_null()).group_by("chromosome").len()
    return AnalyticsVariantTypesResponse(
        by_type=[VariantTypeItem(type=name, count=count) for name, count in by_type.iter_rows()],
        by_chromosome=sorted(
            (ChromosomeItem(chromosome=name, count=count) for name, count in by_chromosome.iter_rows()),
            key=lambda item: _chromosome_key(item.chromosome),
        ),
    )


def _disease_counts(variant_diseases: pl.DataFrame) -> pl.DataFrame:
    return (
        variant_diseases.group_by("medgen_cui")
        .agg(pl.col("disease_name").first(), pl.col("alleleid").n_unique().alias("variant_count"))
        .sort(["variant_count", "medgen_cui"], descending=[True, False])
    )


def diseases(snapshot: GoldSnapshot, panel: AnalyticsPanel | None) -> AnalyticsDiseasesResponse:
    counts = _disease_counts(_in_panel(snapshot.variant_diseases, panel)).head(TOP_DISEASES)
    return AnalyticsDiseasesResponse(
        items=[
            DiseaseItem(name=row["disease_name"], medgen_cui=row["medgen_cui"], variant_count=row["variant_count"])
            for row in counts.iter_rows(named=True)
        ]
    )


def _class_changes(changes: pl.DataFrame) -> pl.DataFrame:
    """Keeps changes of simplified class: a relabelling inside one class (Benign → Benign/Likely benign) is not."""
    labels = pl.concat([changes["significance_from"], changes["significance_to"]]).fill_null("").unique().to_list()
    classes = {label: classify_significance(label or None) for label in labels}

    def class_of(column: str) -> pl.Expr:
        return pl.col(column).fill_null("").replace_strict(classes, return_dtype=pl.String)

    return changes.filter(class_of("significance_from") != class_of("significance_to"))


def reclassifications(snapshot: GoldSnapshot, panel: AnalyticsPanel | None) -> AnalyticsReclassificationsResponse:
    archived = _in_panel(snapshot.reclassifications, panel)
    changes = _class_changes(archived)
    by_month = (
        changes.with_columns(pl.col("changed_on").str.slice(0, 7).alias("month"))
        .group_by("month", "gene_symbol")
        .len()
        .sort(["month", "gene_symbol"])
    )
    latest = changes.sort(["changed_on", "alleleid"], descending=[True, False]).head(LATEST_RECLASSIFICATIONS)
    return AnalyticsReclassificationsResponse(
        # Reclassifications compare two archives: none can exist before the second one is loaded.
        available_from_next_archive=archived.height == 0,
        by_month=[
            ReclassificationMonthItem(month=month, gene=gene, count=count)
            for month, gene, count in by_month.iter_rows()
        ],
        latest=[
            ReclassificationLatestItem(
                variant_id=int(row["alleleid"]),
                gene=row["gene_symbol"],
                from_class=classify_significance(row["significance_from"]),
                to=classify_significance(row["significance_to"]),
                changed_on=row["changed_on"],
            )
            for row in latest.iter_rows(named=True)
        ],
    )


def gene_detail(snapshot: GoldSnapshot, symbol: str) -> GeneDetailResponse | None:
    """None when the symbol is not one of the panel genes."""
    symbol = symbol.strip().upper()
    gene_rows = snapshot.genes.filter(pl.col("gene_symbol") == symbol)
    if gene_rows.is_empty():
        return None
    gene = gene_rows.row(0, named=True)
    variants = snapshot.variants.filter(pl.col("gene_symbol") == symbol)
    return GeneDetailResponse(
        archive=snapshot.archive,
        symbol=symbol,
        panel=API_PANEL[gene["panel"]],
        name=gene["description"] or symbol,
        location=gene["maplocation"] or "",
        description=gene["summary"] or "",
        by_class=_by_class(variants),
        review_stars=_review_stars(variants),
        diseases=_gene_diseases(snapshot, symbol),
        phenotypes=_gene_phenotypes(snapshot, symbol),
    )


def _gene_diseases(snapshot: GoldSnapshot, symbol: str) -> list[GeneDiseaseDetail]:
    counts = _disease_counts(snapshot.variant_diseases.filter(pl.col("gene_symbol") == symbol)).head(TOP_GENE_DISEASES)
    rows = counts.join(snapshot.diseases, on="medgen_cui", how="left").sort(
        ["variant_count", "medgen_cui"], descending=[True, False]
    )
    return [
        GeneDiseaseDetail(
            name=row["disease_name"],
            omim_id=row["omim_id"],
            orpha_id=row["orpha_id"],
            mondo_id=row["mondo_id"],
            inheritance=row["modes_inheritance"],
            variant_count=row["variant_count"],
        )
        for row in rows.iter_rows(named=True)
    ]


def _gene_phenotypes(snapshot: GoldSnapshot, symbol: str) -> list[GenePhenotypeDetail]:
    rows = (
        snapshot.gene_phenotypes.filter(pl.col("gene_symbol") == symbol)
        .unique("hpo_id", keep="first")
        .join(snapshot.phenotypes, on="hpo_id", how="inner")
        .sort("hpo_name")
        .head(TOP_GENE_PHENOTYPES)
    )
    return [
        GenePhenotypeDetail(hpo_id=row["hpo_id"], name=row["hpo_name"], frequency=row["frequency"])
        for row in rows.iter_rows(named=True)
    ]


def panels(snapshot: GoldSnapshot) -> PanelsResponse:
    variant_counts = dict(snapshot.variants.group_by("panel").len().iter_rows())
    gene_counts = dict(snapshot.variants.group_by("gene_symbol").len().iter_rows())
    summaries = []
    for panel_id in PANEL_ORDER:
        symbols = snapshot.genes.filter(pl.col("panel") == panel_id)["gene_symbol"].to_list()
        symbols.sort(key=lambda symbol: gene_counts.get(symbol, 0), reverse=True)
        summaries.append(PanelSummary(id=panel_id, genes=symbols, variant_count=variant_counts.get(panel_id, 0)))
    return PanelsResponse(
        archive=snapshot.archive,
        variant_count=snapshot.variants.height,
        disease_count=snapshot.variant_diseases["medgen_cui"].n_unique(),
        phenotype_count=snapshot.phenotypes.height,
        panels=summaries,
    )
