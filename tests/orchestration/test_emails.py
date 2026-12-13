import dataclasses
import datetime as dt

from markupsafe import escape

from dags.common.emails import (
    LOGO_CID,
    Failure,
    RunSuccess,
    catch_up_email,
    critical_path_seconds,
    failure_email,
    reminder_email,
    success_email,
)
from dags.common.preflight import Check, Reminder, Status

EARLY = Reminder(run_date=dt.date(2026, 11, 10), days_left=2)
RUN_DAY = Reminder(run_date=dt.date(2026, 11, 10), days_left=0)


def test_every_pipeline_email_uses_the_application_design_with_its_logo():
    """Même gabarit que les e-mails de compte : carte blanche, logo intégré, pied de page."""
    for email in (
        reminder_email(EARLY, [], Status.OK),
        catch_up_email(SCHEDULED, STARTED, "2026-11-01"),
        failure_email(FAILURE),
        success_email(SUCCESS),
    ):
        assert f'src="cid:{LOGO_CID}"' in email.html
        assert "Genomica" in email.html
        assert email.subject.startswith("[genomique] ")
        assert email.text.strip()


def test_reminder_subject_shows_deadline_run_date_and_status():
    assert reminder_email(EARLY, [], Status.WARNING).subject == (
        "[genomique] J-2 : run du 10/11/2026 — À surveiller"
    )
    assert reminder_email(RUN_DAY, [], Status.OK).subject.startswith("[genomique] Jour J")


def test_reminder_lists_every_check_and_asks_for_action_when_not_ok():
    checks = [Check("Espace disque", Status.WARNING, "8.0 Gio libres")]

    email = reminder_email(EARLY, checks, Status.WARNING)

    assert "le 10/11/2026 à 06:00 UTC, dans 2 jours" in email.html
    for body in (email.html, email.text):
        assert "Espace disque" in body and "8.0 Gio libres" in body and "À surveiller" in body
        assert "Corriger" in body


def test_reminder_says_nothing_to_do_when_every_check_is_ok():
    email = reminder_email(EARLY, [Check("Lac", Status.OK, "joignable")], Status.OK)

    assert "Rien à faire" in email.html


def test_reminder_escapes_check_details():
    """Un détail vient parfois d'une réponse réseau : il ne doit pas injecter de HTML."""
    html = reminder_email(EARLY, [Check("x", Status.WARNING, "<script>")], Status.WARNING).html

    assert "<script>" not in html
    assert "&lt;script&gt;" in html


def test_reminder_gives_the_start_time_rather_than_a_delay():
    """Un rappel rattrapé en retard ne doit pas annoncer « dans une heure »."""
    assert "(10/11/2026) à 06:00 UTC" in reminder_email(RUN_DAY, [], Status.OK).html
    assert "demain" in reminder_email(Reminder(dt.date(2026, 11, 10), 1), [], Status.OK).html


SCHEDULED = dt.datetime(2026, 11, 10, 6, tzinfo=dt.UTC)
STARTED = dt.datetime(2026, 11, 15, 9, 12, tzinfo=dt.UTC)


def test_catch_up_subject_names_the_missed_run():
    assert catch_up_email(SCHEDULED, STARTED, "2026-11-01").subject == (
        "[genomique] Rattrapage : run du 10/11/2026 lancé en retard"
    )


def test_catch_up_gives_the_missed_and_actual_start_times():
    html = catch_up_email(SCHEDULED, STARTED, "2026-11-01").html

    assert "10/11/2026 à 06:00 UTC" in html
    assert "15/11/2026 à 09:12 UTC" in html


def test_catch_up_names_the_month_actually_processed():
    """Machine éteinte le 10/11, rallumée le 03/12 : le run traite décembre, pas novembre."""
    email = catch_up_email(SCHEDULED, dt.datetime(2026, 12, 3, 8, tzinfo=dt.UTC), "2026-12-01")

    assert "Mois traité : 12/2026" in email.text
    assert "11/2026 n'est pas rattrapé" in email.text


def test_catch_up_says_nothing_is_skipped_within_the_same_month():
    html = catch_up_email(SCHEDULED, STARTED, "2026-11-01").html

    assert "Mois traité : 11/2026" in html
    assert "pas rattrapé" not in html


# Champs facultatifs de `Failure` gardés en constantes : les tests les comparent comme des `str`.
FAILURE_DESCRIPTION = "Pipeline médaillon — Cancer du sein et de l'ovaire"
FAILURE_LOG_URL = "http://localhost:8080/dags/dag_genomic_pipeline_brca/runs/x/tasks/bronze_to_silver"
FAILURE = Failure(
    dag_id="dag_genomic_pipeline_brca",
    dag_description=FAILURE_DESCRIPTION,
    task_id="bronze_to_silver",
    run_id="asset_triggered__2026-11-10T06:21:00",
    try_number=1,
    definitive=True,
    error="silver/clinvar_variant contient déjà le mois 2026-11 <brca>",
    log_url=FAILURE_LOG_URL,
)


def test_failure_subject_names_the_task_for_mail_filters():
    assert failure_email(FAILURE).subject == (
        "[genomique] Échec dag_genomic_pipeline_brca.bronze_to_silver"
    )


def test_failure_says_what_failed_in_plain_words():
    email = failure_email(FAILURE)

    assert FAILURE_DESCRIPTION in email.text
    assert str(escape(FAILURE_DESCRIPTION)) in email.html
    for body in (email.html, email.text):
        assert "asset_triggered__2026-11-10T06:21:00" in body


def test_a_definitive_failure_asks_to_fix_the_cause_before_relaunching():
    """AirflowFailException : une relance referait la même erreur."""
    text = failure_email(FAILURE).text

    assert "sans relance" in text
    assert "Corriger la cause" in text


def test_a_failure_after_retries_suggests_a_transient_cause():
    text = failure_email(Failure(**{**FAILURE.__dict__, "definitive": False, "try_number": 4})).text

    assert "après 4 essais" in text
    assert "plus tard" in text


def test_failure_shows_the_error_escaped_with_a_link_to_the_log():
    email = failure_email(FAILURE)

    assert "contient déjà le mois 2026-11 &lt;brca&gt;" in email.html
    assert f'href="{FAILURE.log_url}"' in email.html
    assert "Ouvrir le journal" in email.html
    assert FAILURE_LOG_URL in email.text


def test_failure_points_to_the_recovery_procedure():
    assert "reference/procedure_reprise.md" in failure_email(FAILURE).text


def test_failure_without_log_url_has_no_button():
    email = failure_email(Failure(**{**FAILURE.__dict__, "log_url": None}))

    assert "Ouvrir le journal" not in email.html


SUCCESS = RunSuccess(
    dag_id="dag_genomic_pipeline_brca",
    dag_description="Pipeline médaillon — Cancer du sein",
    run_id="asset_triggered__2026-11-10T06:21:00",
    month="2026-11-01",
    started=dt.datetime(2026, 11, 10, 6, 21, tzinfo=dt.UTC),
    ended=dt.datetime(2026, 11, 10, 6, 29, 9, tzinfo=dt.UTC),
    critical_path=489.0,
    clear_number=0,
    index={"embedded": 12, "deleted": 3, "unchanged": 93612, "generation": 4},
    longest=[("ingest_medgen", 260.4), ("bronze_to_silver", 8.2)],
    run_url="http://localhost:8080/dags/dag_genomic_pipeline_brca/runs/asset_triggered__2026-11-10T06%3A21%3A00",
)


def test_success_subject_names_the_dag_and_the_month():
    assert success_email(SUCCESS).subject == "[genomique] Succès dag_genomic_pipeline_brca — 11/2026"


def test_success_gives_month_start_and_duration():
    text = success_email(SUCCESS).text

    assert "Mois traité : 11/2026" in text
    assert "10/11/2026 à 06:21 UTC" in text
    assert "8 min 09 s" in text
    assert "Pipeline médaillon — Cancer du sein" in text


def test_success_reports_the_rag_index_and_the_longest_tasks():
    text = success_email(SUCCESS).text

    assert "12 vectorisés, 3 supprimés, 93 612 inchangés" in text
    assert "génération 4 publiée" in text
    assert "ingest_medgen" in text and "4 min 20 s" in text


def test_success_links_to_the_run():
    email = success_email(SUCCESS)

    assert f'href="{SUCCESS.run_url}"' in email.html
    assert "Ouvrir le run" in email.html


def test_a_run_relaunched_after_a_failure_says_so():
    """Cas demandé : la relance d'un run en échec est passée, jusqu'au bout."""
    email = success_email(RunSuccess(**{**SUCCESS.__dict__, "clear_number": 1}))

    assert email.subject.endswith("après relance")
    assert "terminé après relance" in email.text


def test_a_first_time_success_does_not_mention_a_relaunch():
    assert "relance" not in success_email(SUCCESS).text


def test_success_without_index_report_still_composes():
    """Index absent du XCom (run d'avant cette version, par exemple) : le mail part quand même."""
    text = success_email(RunSuccess(**{**SUCCESS.__dict__, "index": None})).text

    assert "Index RAG" not in text


def test_the_critical_path_follows_the_longest_chain_of_dependent_tasks():
    """Deux branches parallèles : seule la plus longue compte, l'autre tourne en même temps."""
    upstream = {"start": set(), "slow": {"start"}, "fast": {"start"}, "end": {"slow", "fast"}}
    durations = {"start": 3.0, "slow": 280.0, "fast": 5.0, "end": 4.0}

    assert critical_path_seconds(durations, upstream) == 287.0


def test_a_task_without_duration_adds_nothing_to_the_critical_path():
    """Tâche sautée ou pas encore terminée (l'e-mail lui-même) : absente des durées."""
    upstream = {"start": set(), "end": {"start"}}

    assert critical_path_seconds({"start": 3.0}, upstream) == 3.0


# Run drépanocytose du 10/11/2026 : 81 min 39 s, dont 417,5 s de chemin critique.
WAITED = RunSuccess(**{
    **SUCCESS.__dict__,
    "started": dt.datetime(2026, 11, 10, 6, 41, 1, tzinfo=dt.UTC),
    "ended": dt.datetime(2026, 11, 10, 8, 2, 40, tzinfo=dt.UTC),
    "critical_path": 417.5,
})


def test_success_gives_the_time_spent_waiting_for_a_free_slot():
    """Cas du 10/11 : la drépanocytose a attendu l'indexation RAG du cancer du sein (pool partagé)."""
    text = success_email(WAITED).text

    assert "durée 81 min 39 s, dont 74 min 42 s d'attente d'un créneau libre" in text


def test_success_hides_a_wait_shorter_than_a_minute():
    """En deçà, l'écart n'est que le délai de lancement des tâches par Airflow."""
    run = RunSuccess(**{**SUCCESS.__dict__, "critical_path": 489.0 - 59})

    assert "d'attente d'un créneau libre" not in success_email(run).text


def test_success_says_when_the_served_index_did_not_change():
    """Rejeu sans écart avec le Gold : aucune génération, l'index servi reste celui d'avant."""
    index = {"embedded": 0, "deleted": 0, "unchanged": 93615, "generation": None}

    assert "index servi inchangé" in success_email(dataclasses.replace(SUCCESS, index=index)).text


def test_success_accepts_a_report_written_before_generations():
    """Relance d'un run antérieur au 19/11/2026 : son bilan XCom n'a pas de clé `generation`."""
    index = {"embedded": 1, "deleted": 0, "unchanged": 2}

    assert "1 vectorisés, 0 supprimés, 2 inchangés." in success_email(dataclasses.replace(SUCCESS, index=index)).text
