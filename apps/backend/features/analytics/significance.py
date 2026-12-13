"""ClinVar significance label → one of the seven classes shown by the analytics screens.

Same rule as `significanceTone` in apps/frontend/src/features/assistant/significance.ts, so a variant
gets the same colour in an assistant source card and in a chart.
"""

from __future__ import annotations

from typing import Literal

SignificanceClass = Literal["P", "LP", "VUS", "LB", "B", "conflicting", "other"]

CLASS_ORDER: tuple[SignificanceClass, ...] = ("P", "LP", "VUS", "LB", "B", "conflicting", "other")

# Checked in order: "likely pathogenic" before "pathogenic", "likely benign" before "benign".
_PREFIXES: tuple[tuple[str, SignificanceClass], ...] = (
    ("likely pathogenic", "LP"),
    ("pathogenic", "P"),
    ("uncertain significance", "VUS"),
    ("likely benign", "LB"),
    ("benign", "B"),
)


def classify_significance(label: str | None) -> SignificanceClass:
    """Composite labels keep their first, strongest term; anything conflicting never looks settled."""
    if not label:
        return "other"
    value = label.strip().lower()
    if "conflicting" in value:
        return "conflicting"
    for prefix, significance_class in _PREFIXES:
        if value.startswith(prefix):
            return significance_class
    return "other"
