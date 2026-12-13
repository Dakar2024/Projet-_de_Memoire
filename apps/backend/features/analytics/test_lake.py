from pathlib import Path

import pytest

from features.analytics.lake import AnalyticsUnavailableError, GoldCache, GoldSnapshot, load_snapshot


def test_classes_and_stars_are_attached_to_each_variant(snapshot: GoldSnapshot):
    row = snapshot.variants.filter(snapshot.variants["alleleid"] == "2").row(0, named=True)
    assert (row["significance_class"], row["stars"]) == ("P", 1)


def test_shared_diseases_and_phenotypes_appear_once(snapshot: GoldSnapshot):
    assert snapshot.diseases["medgen_cui"].is_duplicated().sum() == 0
    assert snapshot.phenotypes["hpo_id"].is_duplicated().sum() == 0


def test_a_missing_gold_is_reported_as_unavailable(tmp_path: Path):
    with pytest.raises(AnalyticsUnavailableError):
        load_snapshot(str(tmp_path / "absent"))


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


class _Clock:
    def __init__(self) -> None:
        self.now = 0.0

    def __call__(self) -> float:
        return self.now


@pytest.mark.anyio
async def test_the_snapshot_is_reloaded_only_after_its_lifetime(snapshot: GoldSnapshot):
    loads: list[str] = []
    clock = _Clock()

    def loader(uri: str) -> GoldSnapshot:
        loads.append(uri)
        return snapshot

    cache = GoldCache("s3://gold/analytique", ttl_s=3600, loader=loader, time_fn=clock)
    await cache.snapshot()
    clock.now = 3599
    await cache.snapshot()
    assert len(loads) == 1
    clock.now = 3600
    await cache.snapshot()
    assert len(loads) == 2


@pytest.mark.anyio
async def test_a_failed_load_is_retried_at_the_next_request(snapshot: GoldSnapshot):
    attempts: list[int] = []

    def loader(_: str) -> GoldSnapshot:
        attempts.append(1)
        if len(attempts) == 1:
            raise AnalyticsUnavailableError("down")
        return snapshot

    cache = GoldCache("s3://gold/analytique", ttl_s=3600, loader=loader, time_fn=_Clock())
    with pytest.raises(AnalyticsUnavailableError):
        await cache.snapshot()
    assert await cache.snapshot() is snapshot
