from datetime import UTC, datetime, timedelta

from features.auth.presence import ONLINE_WINDOW, SEEN_REFRESH_INTERVAL, is_online, needs_refresh

NOW = datetime(2026, 12, 14, 10, 0, tzinfo=UTC)


def test_a_request_within_the_window_counts_as_online():
    assert is_online(NOW - ONLINE_WINDOW, NOW)
    assert is_online(NOW - timedelta(seconds=30), NOW)


def test_a_session_quiet_for_longer_than_the_window_is_offline():
    assert not is_online(NOW - ONLINE_WINDOW - timedelta(seconds=1), NOW)


def test_never_seen_or_signed_out_is_offline():
    assert not is_online(None, NOW)


def test_presence_is_written_at_most_once_per_interval():
    assert needs_refresh(None, NOW)
    assert not needs_refresh(NOW - timedelta(seconds=20), NOW)
    assert needs_refresh(NOW - SEEN_REFRESH_INTERVAL, NOW)


def test_the_refresh_interval_stays_below_the_online_window():
    # Otherwise an active user would flicker offline between two writes.
    assert SEEN_REFRESH_INTERVAL < ONLINE_WINDOW
