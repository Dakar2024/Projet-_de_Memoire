import pytest
from pydantic import ValidationError as PydanticValidationError

from core.exceptions import ValidationError
from features.admin.schemas import SettingsPatch, UserUpdate, validate_account_status, validate_admin_days


def test_admin_settings_normalize_and_validate_domains():
    settings = SettingsPatch(allowedEmailDomains=["@CHU-Example.fr", "lab.example.org", "chu-example.fr"])
    assert settings.allowed_email_domains == ["chu-example.fr", "lab.example.org"]

    with pytest.raises(PydanticValidationError):
        SettingsPatch(allowedEmailDomains=["not a domain"])
    with pytest.raises(PydanticValidationError):
        SettingsPatch(defaultDailyQuota=100_001)
    with pytest.raises(PydanticValidationError):
        SettingsPatch(conversationRetentionDays=0)


def test_admin_user_edits_validate_profession_and_quota():
    assert UserUpdate(profession="medical_biologist", dailyQuotaOverride=100_000).profession == "medical_biologist"
    with pytest.raises(PydanticValidationError):
        UserUpdate(profession="not_a_profession")
    with pytest.raises(PydanticValidationError):
        UserUpdate(dailyQuotaOverride=100_001)


def test_admin_filters_only_accept_supported_values():
    assert validate_account_status("inactive") == "inactive"
    with pytest.raises(ValidationError):
        validate_account_status("unknown")
    assert validate_admin_days(365) == 365
    with pytest.raises(ValidationError):
        validate_admin_days(14)
