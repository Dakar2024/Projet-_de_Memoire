"""Content of the account e-mails. Pure: composing is tested, sending goes through a `Mailer`."""

from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Protocol
from urllib.parse import urlencode

from jinja2 import Environment, FileSystemLoader

from core.mail import LOGO_CID
from core.settings import settings

_jinja = Environment(loader=FileSystemLoader(Path(__file__).parent / "templates"), autoescape=True)

# The frontend routes are prefixed by the language (/fr/…, /en/…); e-mails are French for now.
_LANG = "fr"

# Same wording as the sign-up form (frontend `PROFESSION_LABELS`), so the admin reads what the applicant chose.
_PROFESSION_LABELS = {
    "medical_biologist": "Biologiste médical (génétique, hématologie)",
    "clinical_geneticist": "Médecin généticien",
    "genetic_counselor": "Conseiller en génétique",
    "oncologist": "Oncologue",
    "hematologist": "Hématologue",
    "pediatrician": "Pédiatre",
    "bioinformatician": "Bio-informaticien",
    "researcher": "Chercheur",
    "lab_technician": "Technicien de laboratoire",
    "intern": "Interne (médecine, pharmacie)",
    "teacher": "Enseignant",
    "student": "Étudiant",
    "other": "Autre",
}


@dataclass(frozen=True)
class Email:
    subject: str
    text:    str
    html:    str


class Mailer(Protocol):
    async def send(self, to: str, email: Email) -> None: ...


def frontend_url(path: str, **query: str) -> str:
    """Link into the frontend, always built from FRONTEND_URL (never from a client-supplied URL)."""
    url = f"{settings.FRONTEND_URL.rstrip('/')}/{_LANG}/{path.lstrip('/')}"
    return f"{url}?{urlencode(query)}" if query else url


def _compose(
    subject: str,
    title: str,
    paragraphs: list[str],
    *,
    button_url: str | None = None,
    button_label: str | None = None,
    footnote: str | None = None,
) -> Email:
    lines = [title, "", *paragraphs]
    if button_url:
        lines += ["", f"{button_label} : {button_url}"]
    if footnote:
        lines += ["", footnote]
    html = _jinja.get_template("message.html").render(
        app_name=settings.APP_NAME,
        logo_cid=LOGO_CID,
        year=datetime.now().year,
        title=title,
        paragraphs=paragraphs,
        button_url=button_url,
        button_label=button_label,
        footnote=footnote,
    )
    return Email(subject=f"{subject} — {settings.APP_NAME}", text="\n".join(lines), html=html)


def already_registered_email() -> Email:
    return _compose(
        "Demande d'inscription",
        "Un compte existe déjà pour cette adresse",
        [
            "Quelqu'un, probablement vous, a demandé à créer un compte avec cette adresse.",
            "Vous pouvez vous connecter, ou réinitialiser votre mot de passe si vous l'avez oublié.",
        ],
        button_url=frontend_url("sign-in"),
        button_label="Se connecter",
        footnote="Si vous n'êtes pas à l'origine de cette demande, ignorez ce message.",
    )


def access_request_email(*, user_id: str, full_name: str, email: str, profession: str, organization: str) -> Email:
    """Admin notice: the applicant's profile summary, and a button that opens this very request."""
    return _compose(
        "Nouvelle demande d'accès",
        "Nouvelle demande d'accès à examiner",
        [
            f"{full_name} a demandé un accès à la plateforme.",
            f"E-mail : {email}",
            f"Fonction : {_PROFESSION_LABELS.get(profession, profession)}",
            f"Établissement : {organization}",
        ],
        button_url=frontend_url("admin/requests", user=user_id),
        button_label="Examiner la demande",
    )


def approved_email(token: str) -> Email:
    """Sent on approval: the button activates the account, which also proves the mailbox belongs to the applicant."""
    return _compose(
        "Compte validé",
        "Votre compte a été validé",
        [
            "Bonne nouvelle : votre demande d'accès a été acceptée.",
            "Cliquez sur le bouton ci-dessous pour activer votre compte, puis connectez-vous.",
        ],
        button_url=frontend_url("verify-email", token=token),
        button_label="Activer mon compte",
        footnote=f"Ce lien est valable {settings.ACTIVATION_TOKEN_HOURS // 24} jours. "
        "S'il a expiré, essayez de vous connecter : un nouveau lien vous sera proposé.",
    )


def rejected_email(reason: str | None) -> Email:
    paragraphs = ["Votre demande d'accès à la plateforme n'a pas été acceptée."]
    if reason:
        paragraphs.append(f"Motif : {reason}")
    paragraphs.append("Aucune autre action n'est nécessaire de votre part.")
    return _compose("Demande d'accès", "Votre demande d'accès n'a pas été acceptée", paragraphs)


def reset_password_email(token: str) -> Email:
    return _compose(
        "Réinitialisation du mot de passe",
        "Réinitialisez votre mot de passe",
        ["Vous avez demandé à réinitialiser votre mot de passe."],
        button_url=frontend_url("reset-password", token=token),
        button_label="Choisir un nouveau mot de passe",
        footnote=f"Ce lien est valable {settings.RESET_TOKEN_MINUTES} min. "
        "Si vous n'êtes pas à l'origine de cette demande, ignorez ce message.",
    )
