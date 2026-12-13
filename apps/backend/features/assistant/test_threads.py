from datetime import UTC, datetime
from uuid import uuid4

import pytest

from core.exceptions import ValidationError
from features.assistant.threads import (
    conversation_title,
    decode_cursor,
    encode_cursor,
    escape_like,
    messages_to_drop,
    previous_question,
)


def test_short_question_is_the_title():
    assert conversation_title("  Quelle est la\nsignification de c.68_69del ?  ") == (
        "Quelle est la signification de c.68_69del ?"
    )


def test_long_question_is_cut_at_60_characters():
    title = conversation_title("BRCA1 " * 30)
    assert len(title) == 60
    assert title.endswith("…")


def test_cursor_round_trip():
    stamp, conversation_id = datetime(2026, 10, 23, 1, 2, 3, 456789, tzinfo=UTC), uuid4()
    assert decode_cursor(encode_cursor(stamp, conversation_id)) == (stamp, conversation_id)


@pytest.mark.parametrize("cursor", ["", "garbage", "bm90LWEtZGF0ZXx4", encode_cursor(datetime(2026, 1, 1), uuid4())])
def test_bad_cursor_is_a_validation_error(cursor: str):
    with pytest.raises(ValidationError):
        decode_cursor(cursor)


def test_like_wildcards_are_escaped():
    assert escape_like("50%_a\\b") == "50\\%\\_a\\\\b"


def _thread(n_exchanges: int):
    ids = [uuid4() for _ in range(2 * n_exchanges)]
    return ids, [(i, "user" if k % 2 == 0 else "assistant") for k, i in enumerate(ids)]


def test_editing_a_question_drops_it_and_everything_after():
    ids, thread = _thread(3)
    assert messages_to_drop(thread, ids[2], keep_answer=False) == ids[2:]


def test_rewinding_keeps_the_question_and_its_answer():
    ids, thread = _thread(3)
    assert messages_to_drop(thread, ids[2], keep_answer=True) == ids[4:]


def test_rewinding_to_the_last_question_drops_nothing():
    ids, thread = _thread(2)
    assert messages_to_drop(thread, ids[2], keep_answer=True) == []


@pytest.mark.parametrize("target", ["answer", "unknown"])
def test_only_a_question_of_the_thread_can_be_a_target(target: str):
    ids, thread = _thread(2)
    assert messages_to_drop(thread, ids[1] if target == "answer" else uuid4(), keep_answer=False) is None


def _texts(n_exchanges: int):
    ids = [uuid4() for _ in range(2 * n_exchanges)]
    return ids, [(i, "user" if k % 2 == 0 else "assistant", f"m{k}") for k, i in enumerate(ids)]


def test_previous_question_is_the_last_one_asked():
    _, thread = _texts(2)
    assert previous_question(thread, None) == "m2"


def test_an_edited_question_looks_before_itself():
    ids, thread = _texts(3)
    assert previous_question(thread, ids[4]) == "m2"


def test_a_new_thread_has_no_previous_question():
    assert previous_question([], None) is None
    ids, thread = _texts(1)
    assert previous_question(thread, ids[0]) is None
