"""Aggregations behind the analytics screens: pure functions of a Gold snapshot, testable without MinIO."""

from __future__ import annotations

import polars as pl

from core.exceptions import NotFoundError
from features.analytics.lake import GoldSnapshot
from features.analytics.schemas import (
    AnalyticsExplorerResponse,
    AnalyticsPanel,
    AnalyticsReclassificationsResponse,
    ByClassCounts,
    ExplorerDisease,
    ExplorerGene,
    GeneDetailResponse,
    GeneDiseaseDetail,
    GenePhenotypeDetail,
    PanelId,
    PanelsResponse,
    PanelSummary,
    ReclassificationLatestItem,
    ReclassificationMonthItem,
    ReviewStarItem,
)
from features.analytics.significance import classify_significance

# The screens name panels after the disease; the Gold partitions them by a short id.
GOLD_PANEL: dict[AnalyticsPanel, str] = {"breast_cancer": "brca", "sickle_cell": "sickle"}
API_PANEL: dict[str, AnalyticsPanel] = {gold: api for api, gold in GOLD_PANEL.items()}
PANEL_ORDER: tuple[PanelId, ...] = ("brca", "sickle")

# Lists the screens show whole, without paging: the longest tail adds nothing readable to a chart.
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


def check_archive(snapshot: GoldSnapshot, archive: str | None) -> None:
    """The Gold keeps only the latest archive: asking for another one must fail, not answer with it."""
    if archive is not None and archive != snapshot.archive:
        raise NotFoundError(f"Archive {archive} indisponible : seule {snapshot.archive} est chargée.")


def explorer(snapshot: GoldSnapshot) -> AnalyticsExplorerResponse:
    """Every count of the archive, by gene × class × stars × type, plus diseases by gene × class."""
    variants = snapshot.variants
    cells = (
        variants.group_by("gene_symbol", "significance_class", "stars", "variant_type")
        .len()
        .sort("gene_symbol", "significance_class", "stars", "variant_type", nulls_last=True)
    )
    # A disease link carries the gene but not the class: the class comes from the variant itself.
    disease_cells = (
        snapshot.variant_diseases.join(variants.select("alleleid", "significance_class"), on="alleleid")
        .group_by("gene_symbol", "significance_class", "medgen_cui")
        .agg(pl.col("alleleid").n_unique())
        .sort("gene_symbol", "significance_class", "medgen_cui")
    )
    names = _disease_counts(snapshot.variant_diseases).select("medgen_cui", "disease_name")
    return AnalyticsExplorerResponse(
        archive=snapshot.archive,
        genes=[
            ExplorerGene(symbol=symbol, panel=API_PANEL[gold_panel])
            for symbol, gold_panel in snapshot.genes.select("gene_symbol", "panel").sort("gene_symbol").iter_rows()
        ],
        diseases=[ExplorerDisease(medgen_cui=cui, name=name) for cui, name in names.iter_rows()],
        cells=list(cells.iter_rows()),  # pyright: ignore[reportArgumentType]
        disease_cells=list(disease_cells.iter_rows()),  # pyright: ignore[reportArgumentType]
    )


def _disease_counts(variant_diseases: pl.DataFrame) -> pl.DataFrame:
    """Variants per disease; MedGen leaves a few concepts unnamed, so the identifier stands in for the name."""
    return (
        variant_diseases.group_by("medgen_cui")
        .agg(pl.col("disease_name").first(), pl.col("alleleid").n_unique().alias("variant_count"))
        .with_columns(pl.coalesce("disease_name", "medgen_cui").alias("disease_name"))
        .sort(["variant_count", "medgen_cui"], descending=[True, False])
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
