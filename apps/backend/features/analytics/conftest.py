import pytest

from features.analytics.lake import GoldSnapshot, load_snapshot
from features.analytics.testing import write_gold


@pytest.fixture(scope="session")
def gold_uri(tmp_path_factory: pytest.TempPathFactory) -> str:
    return write_gold(tmp_path_factory.mktemp("gold"))


@pytest.fixture(scope="session")
def snapshot(gold_uri: str) -> GoldSnapshot:
    return load_snapshot(gold_uri)
