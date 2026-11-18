"""Modèle Compose tel que Docker l'exécute (inclusions, ancres et profils résolus), construit sans .env."""

from __future__ import annotations

import json
import shutil
import subprocess
from functools import cache
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
COMPOSE_FILE = ROOT / "docker-compose.yml"
CONFIG_TIMEOUT_S = 60
# `--no-interpolate` garde les `${VAR}` : les tests y lisent quels secrets du .env chaque service reçoit,
# et le modèle se construit sans .env (CI). `--profile *` : sans lui, les services gpu, outils et
# monitoring disparaîtraient du modèle, et leurs contrôles avec.
_CONFIG_COMMAND = (
    "docker", "compose", "-f", str(COMPOSE_FILE), "--project-directory", str(ROOT),
    "--profile", "*", "config", "--no-interpolate", "--format", "json",
)


@cache
def load_compose_model() -> dict[str, Any]:
    """Rend la sortie canonique de `docker compose config` ; échoue net si le CLI Docker manque."""
    if shutil.which("docker") is None:
        raise RuntimeError("CLI docker introuvable : les contrôles du Compose en ont besoin")
    result = subprocess.run(
        _CONFIG_COMMAND, capture_output=True, text=True, check=False, timeout=CONFIG_TIMEOUT_S
    )
    if result.returncode != 0:
        raise RuntimeError(f"docker compose config a échoué : {result.stderr.strip()}")
    return json.loads(result.stdout)
