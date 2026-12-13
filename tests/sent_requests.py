"""URL et paramètres des requêtes interceptées par `responses`, typés pour l'analyse statique."""
from __future__ import annotations

from urllib.parse import parse_qsl, urlsplit

from requests import PreparedRequest
from responses import Call


def sent_url(call: Call) -> str:
    """URL réellement envoyée ; `responses` la déclare facultative, elle ne l'est jamais après un envoi."""
    url = call.request.url
    assert url is not None
    return url


def sent_params(call: Call) -> dict[str, str]:
    """Paramètres décodés de la chaîne de requête, comme l'attribut `params` ajouté par `responses`."""
    return dict(parse_qsl(urlsplit(sent_url(call)).query))


def request_params(request: PreparedRequest) -> dict[str, str]:
    """Paramètres décodés d'une requête reçue par un rappel `responses.add_callback`."""
    assert request.url is not None
    return dict(parse_qsl(urlsplit(request.url).query))
