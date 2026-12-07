import pytest
from pydantic import ValidationError as PydanticValidationError

from core.exceptions import ValidationError
from features.admin.schemas import SettingsPatch, UserUpdate, validate_account_status, validate_admin_days


def test_admin_settings_normalize_and_validate_domains():
    domains = ["@CHU-Example.fr", "lab.example.org", "chu-example.fr"]
    settings = SettingsPatch.model_validate({"allowedEmailDomains": domains})
    assert settings.allowed_email_domains == ["chu-example.fr", "lab.example.org"]

    with pytest.raises(PydanticValidationError):
        SettingsPatch.model_validate({"allowedEmailDomains": ["not a domain"]})
    with pytest.raises(PydanticValidationError):
        SettingsPatch.model_validate({"defaultDailyQuota": 100_001})
    with pytest.raises(PydanticValidationError):
        SettingsPatch.model_validate({"conversationRetentionDays": 0})


def test_admin_user_edits_are_limited_to_the_quota():
    assert UserUpdate.model_validate({"dailyQuotaOverride": 100_000}).daily_quota_override == 100_000
    for identity in ({"fullName": "X"}, {"profession": "medical_biologist"}, {"organization": "Lab"}):
        with pytest.raises(PydanticValidationError):
            UserUpdate.model_validate(identity)
    with pytest.raises(PydanticValidationError):
        UserUpdate.model_validate({"dailyQuotaOverride": 100_001})


def test_admin_filters_only_accept_supported_values():
    assert validate_account_status("inactive") == "inactive"
    with pytest.raises(ValidationError):
        validate_account_status("unknown")
    assert validate_admin_days(365) == 365
    assert validate_admin_days(1) == 1  # "today", the dashboard's default period
    with pytest.raises(ValidationError):
        validate_admin_days(14)
