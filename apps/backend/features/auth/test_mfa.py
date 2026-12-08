from datetime import UTC, datetime, timedelta

import pytest
from pyotp.totp import TOTP

from features.auth import mfa

NOW = datetime(2026, 12, 8, 9, 0, 0, tzinfo=UTC)


def _code(secret: str, at: datetime) -> str:
    return TOTP(secret).at(at)


def test_the_current_code_matches_its_step():
    secret = mfa.new_secret()
    step = mfa.matching_step(secret, _code(secret, NOW), NOW, None)
    assert step == TOTP(secret).timecode(NOW)


def test_a_code_from_the_neighbouring_step_is_accepted_for_clock_drift():
    secret = mfa.new_secret()
    assert mfa.matching_step(secret, _code(secret, NOW - timedelta(seconds=30)), NOW, None) is not None
    assert mfa.matching_step(secret, _code(secret, NOW + timedelta(seconds=30)), NOW, None) is not None


def test_an_old_code_is_refused():
    secret = mfa.new_secret()
    assert mfa.matching_step(secret, _code(secret, NOW - timedelta(minutes=2)), NOW, None) is None


def test_a_code_cannot_be_replayed():
    secret = mfa.new_secret()
    code = _code(secret, NOW)
    step = mfa.matching_step(secret, code, NOW, None)
    assert mfa.matching_step(secret, code, NOW, step) is None


@pytest.mark.parametrize("code", ["", "12345", "1234567", "abcdef", "12 34 5a"])
def test_malformed_codes_are_refused(code: str):
    assert mfa.matching_step(mfa.new_secret(), code, NOW, None) is None


def test_spaces_inside_a_code_are_ignored():
    secret = mfa.new_secret()
    code = _code(secret, NOW)
    assert mfa.matching_step(secret, f"{code[:3]} {code[3:]}", NOW, None) is not None


def test_the_secret_is_stored_encrypted_and_reads_back():
    secret = mfa.new_secret()
    stored = mfa.encrypt_secret(secret)
    assert secret not in stored
    assert mfa.decrypt_secret(stored) == secret


def test_a_tampered_secret_is_reported():
    with pytest.raises(mfa.UnreadableSecretError):
        mfa.decrypt_secret("not-a-fernet-token")


def test_the_enrolment_link_names_the_app_and_the_account():
    uri = mfa.provisioning_uri("JBSWY3DPEHPK3PXP", "admin@example.org")
    assert uri.startswith("otpauth://totp/")
    assert "issuer=Genomica" in uri and "admin%40example.org" in uri


def test_the_qr_code_is_an_svg_data_uri():
    assert mfa.qr_code_svg("otpauth://totp/x?secret=JBSWY3DPEHPK3PXP").startswith("data:image/svg+xml")


def test_recovery_codes_are_distinct_and_unambiguous():
    codes = mfa.new_recovery_codes()
    assert len(codes) == mfa.RECOVERY_CODE_COUNT == len(set(codes))
    for code in codes:
        assert len(code) == 11 and code[5] == "-"
        assert not set(code) & set("01OIL")


def test_recovery_codes_match_whatever_the_case_and_separators():
    assert mfa.hash_recovery_code("abcde-fghjk") == mfa.hash_recovery_code("ABCDEFGHJK")
    assert mfa.hash_recovery_code("ABCDE-FGHJK") != mfa.hash_recovery_code("ABCDE-FGHJM")
