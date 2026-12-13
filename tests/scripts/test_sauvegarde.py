"""Garde-fous de scripts/sauvegarde.sh, lus dans le script : il n'a pas de logique testable sans la pile."""
from __future__ import annotations

from tests.compose_model import ROOT, load_compose_model

SCRIPT = (ROOT / "scripts" / "sauvegarde.sh").read_text(encoding="utf-8")


def test_backup_reads_the_lake_without_the_root_account():
    """Le compte root peut purger les versions du lac ; la sauvegarde n'a besoin que de lire (D2)."""
    assert "MINIO_ROOT" not in SCRIPT
    assert "MINIO_BACKUP_USER" in SCRIPT


def test_backup_account_is_created_by_minio_init_only():
    services = load_compose_model()["services"]
    holders = {name for name, service in services.items()
               if "MINIO_BACKUP_PASSWORD" in (service.get("environment") or {})}
    assert holders == {"minio-init"}


def test_backup_includes_the_embedding_models():
    """Sans le modèle exact, l'index RAG sauvegardé est inutilisable (D3)."""
    assert "data/models" in SCRIPT
