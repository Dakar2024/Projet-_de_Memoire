"""Mesure bilingue FR/EN (reference/regle_mesure_bilingue.md), à lancer après la ré-indexation du 10/12/2026.

Quatre étapes, chacune avec son lieu d'exécution :
  verite-terrain        sur l'hôte (lit le Gold dans MinIO) : documents pertinents des questions françaises,
                        communs aux deux langues ; refuse un jeu anglais qui changerait autre chose que le texte
  mesurer --langue L    dans rag-search : recherche complète des 89 questions de E2a dans la langue L
  repondre --langue L   dans rag-search : réponse complète (recherche puis génération) de chaque question,
                        reprenable ; sert à E3 (langue de la réponse)
  evaluer               n'importe où : conditions F1, F2, E1, E2, E3 de la règle fixée d'avance

Sorties dans data/experiments/bilingue (jamais dans les dossiers de E2a ou E3a).
"""
from __future__ import annotations

import argparse
import glob
import hashlib
import json
from pathlib import Path

import numpy as np
import yaml

from RAG.experiments.mesure_recherche import (
    K,
    _scores_of,
    _sha256,
    check_analysis_failure,
    config_sha256,
    ground_truth,
    permanent_error_exit,
)

_EXPERIMENTS = Path(__file__).resolve().parent
QUESTIONS = {"fr": _EXPERIMENTS / "questions_recherche.yaml", "en": _EXPERIMENTS / "questions_recherche_en.yaml"}
LANGUAGES = tuple(QUESTIONS)
OUT = Path(__file__).resolve().parents[2] / "data" / "experiments" / "bilingue"
# Modèle d'analyse retenu par E2a (reference/mesure_recherche_e2a.md) : la règle l'impose pour la mesure.
ANALYSIS_PROFILE = "groq-gpt-oss-20b"
# Score moyen français de groq-gpt-oss-20b le 20/11/2026 (reference/mesure_recherche_e2a.md §3).
FRENCH_SCORE_E2A = 0.815
F2_TOLERANCE = 0.01
E2_TOLERANCE = 0.05
# Empreinte F1 des 238 questions des YAML (verdict hors périmètre et identifiants extraits), calculée avec le
# code du commit 9239e55, avant le chantier bilingue ; recalculée à l'identique le 02/12/2026.
F1_REFERENCE_SHA = "fd240e4b7d501fb5670e5784734fe942e530735a58dd21909fb5972581840cf6"


def _load(language: str) -> list[dict]:
    """Charge les 89 questions de E2a dans une langue."""
    return yaml.safe_load(QUESTIONS[language].read_text(encoding="utf-8"))


def _write(path: Path, data: dict) -> None:
    """Écrit un JSON en remplaçant le fichier d'un coup (pas de fichier à moitié écrit)."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    tmp.replace(path)


# --- Fonctions pures, testées -----------------------------------------------------------

def check_same_ground(french: list[dict], english: list[dict]) -> None:
    """Refuse un jeu anglais qui ne différerait pas du français par le seul texte des questions."""
    def without_text(questions: list[dict]) -> list[dict]:
        """Retire le texte, seul champ qui change d'une langue à l'autre."""
        return [{key: value for key, value in q.items() if key != "question"} for q in questions]

    if without_text(french) != without_text(english):
        raise SystemExit("le jeu anglais change autre chose que le texte des questions : vérité terrain non commune")


def f1_fingerprint(questions: list[str]) -> str:
    """Empreinte du verdict hors périmètre et des identifiants extraits de chaque question."""
    from RAG.src.generation.scope import detect_out_of_scope
    from RAG.src.retrieval.identifiers import extract_identifiers

    rows = sorted([q, detect_out_of_scope(q), extract_identifiers(q).as_dict()] for q in questions)
    return hashlib.sha256(json.dumps(rows, ensure_ascii=False, sort_keys=True).encode("utf-8")).hexdigest()


def versioned_questions() -> list[str]:
    """Les 238 questions des YAML versionnés, jeu anglais de E2a exclu (il est postérieur à la règle)."""
    def walk(node):
        """Parcourt le YAML et renvoie chaque champ `question`."""
        if isinstance(node, dict):
            for key, value in node.items():
                if key == "question" and isinstance(value, str):
                    yield value
                else:
                    yield from walk(value)
        elif isinstance(node, list):
            for value in node:
                yield from walk(value)

    paths = [p for p in sorted(glob.glob(str(_EXPERIMENTS / "questions_*.yaml"))) if not p.endswith("_en.yaml")]
    return [q for path in paths for q in walk(yaml.safe_load(Path(path).read_text(encoding="utf-8")))]


def answer_in_language(answers: dict[str, dict], language: str) -> list[str]:
    """Renvoie les questions dont la réponse n'est pas détectée dans la langue attendue."""
    from RAG.src.generation.language import detect_language

    return sorted(qid for qid, a in answers.items() if detect_language(a["answer"]) != language)


def decide(*, f1_sha: str, french_mean: float, english_mean: float, english_part2: list[float],
           wrong_language: dict[str, list[str]]) -> dict[str, dict]:
    """Applique la règle fixée d'avance : chaque condition avec sa valeur et son verdict."""
    return {
        "F1": {"ok": f1_sha == F1_REFERENCE_SHA, "valeur": f1_sha[:12], "attendu": F1_REFERENCE_SHA[:12]},
        "F2": {"ok": french_mean >= FRENCH_SCORE_E2A - F2_TOLERANCE, "valeur": round(french_mean, 3),
               "attendu": f">= {FRENCH_SCORE_E2A - F2_TOLERANCE:.3f}"},
        "E1": {"ok": bool(english_part2) and all(english_part2),
               "valeur": f"{sum(english_part2):.0f}/{len(english_part2)}", "attendu": "20/20"},
        "E2": {"ok": english_mean >= french_mean - E2_TOLERANCE, "valeur": round(english_mean, 3),
               "attendu": f">= {french_mean - E2_TOLERANCE:.3f}"},
        "E3": {"ok": not any(wrong_language.values()), "valeur": wrong_language, "attendu": "aucune"},
    }


# --- Sous-commandes --------------------------------------------------------------------

def cmd_verite_terrain(args) -> None:
    """Calcule la vérité terrain sur le Gold ré-indexé, commune aux deux langues."""
    french, english = _load("fr"), _load("en")
    check_same_ground(french, english)
    relevant, gold_sha = ground_truth(french)
    manifest = {"questions_sha256": {lang: _sha256(path) for lang, path in QUESTIONS.items()},
                "gold_doc_ids_sha256": gold_sha}
    _write(OUT / "verite_terrain.json", {"manifest": manifest, "relevant": relevant})
    print(f"vérité terrain : {len(relevant)} questions, Gold {gold_sha[:12]}")


def cmd_mesurer(args) -> None:
    """Lance la recherche complète des 89 questions dans une langue."""
    from RAG.src.prompts.analysis import PROMPT_SHA, PROMPT_VERSION
    from RAG.src.retrieval.retriever import Searcher
    from RAG.src.utils.config import DEFAULT_CONFIG_PATH
    from RAG.src.utils.errors import LlmPermanentError

    results, failures = {}, []
    try:
        with Searcher(profile_name=ANALYSIS_PROFILE, cache_path=OUT / "cache_analyses.json") as searcher:
            index_sha = searcher.index_doc_ids_sha256()
            for q in _load(args.langue):
                r = searcher.search(q["question"], mode="full").as_dict()
                analysis = r["trace"]["analysis"]
                check_analysis_failure(q["id"], analysis, ANALYSIS_PROFILE)
                if not analysis["available"]:
                    failures.append(f"{q['id']} : {analysis['error']}")
                results[q["id"]] = {"doc_ids": [d["doc_id"] for d in r["documents"]],
                                    "stages": [d["stage"] for d in r["documents"]], "flags": r["trace"]["flags"],
                                    "identifiers": r["trace"]["identifiers"], "analysis": analysis}
            if searcher.index_doc_ids_sha256() != index_sha:
                raise SystemExit("index modifié pendant la mesure (indexation concurrente) : remesurer")
            profile = searcher.config.analysis_profile
    except LlmPermanentError as exc:
        raise permanent_error_exit(exc) from None
    if failures:
        raise SystemExit("analyses indisponibles, mesure non enregistrée (relancer ; le cache garde les "
                         "réussites) :\n" + "\n".join(failures))
    manifest = {"langue": args.langue, "questions_sha256": _sha256(QUESTIONS[args.langue]),
                "profile": profile.name, "model": profile.model, "prompt_version": PROMPT_VERSION,
                "prompt_sha256": PROMPT_SHA, "k": K,
                "config_sha256": config_sha256(yaml.safe_load(DEFAULT_CONFIG_PATH.read_text(encoding="utf-8"))),
                "index_doc_ids_sha256": index_sha}
    _write(OUT / "runs" / f"{args.langue}.json", {"manifest": manifest, "results": results})
    print(f"{args.langue} : {len(results)} questions")


def cmd_repondre(args) -> None:
    """Fait répondre le RAG complet à chaque question ; reprend là où une exécution précédente s'est arrêtée."""
    from RAG.src.generation.pipeline import QuestionPipeline
    from RAG.src.utils.errors import LlmPermanentError

    path = OUT / "reponses" / f"{args.langue}.json"
    questions_sha = _sha256(QUESTIONS[args.langue])
    done = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {"questions_sha256": questions_sha,
                                                                               "answers": {}}
    if done["questions_sha256"] != questions_sha:
        raise SystemExit(f"{path.name} : questions modifiées depuis les premières réponses, supprimer le fichier")
    try:
        with QuestionPipeline(1) as pipeline:
            slot = pipeline.acquire()
            if slot is None:
                raise SystemExit("aucun emplacement libre dans le pipeline")
            for q in _load(args.langue):
                if q["id"] in done["answers"]:
                    continue
                a = pipeline.ask(slot, q["question"]).answer
                done["answers"][q["id"]] = {"status": a.status, "language": a.language, "answer": a.answer,
                                            "model": a.model, "cost_usd": a.cost_usd}
                _write(path, done)
    except LlmPermanentError as exc:
        raise permanent_error_exit(exc) from None
    print(f"{args.langue} : {len(done['answers'])} réponses")


def cmd_evaluer(args) -> None:
    """Contrôle la cohérence des séries puis applique la règle F1, F2, E1, E2, E3."""
    from RAG.src.prompts.analysis import PROMPT_SHA, PROMPT_VERSION

    truth = json.loads((OUT / "verite_terrain.json").read_text(encoding="utf-8"))
    relevant = {qid: set(ids) for qid, ids in truth["relevant"].items()}
    runs, answers = {}, {}
    for lang in LANGUAGES:
        run = json.loads((OUT / "runs" / f"{lang}.json").read_text(encoding="utf-8"))
        m = run["manifest"]
        checks = {"questions": m["questions_sha256"] == _sha256(QUESTIONS[lang]) == truth["manifest"][
                      "questions_sha256"][lang],
                  "profil d'analyse": m["profile"] == ANALYSIS_PROFILE,
                  "prompt": (m["prompt_version"], m["prompt_sha256"]) == (PROMPT_VERSION, PROMPT_SHA),
                  "index de la vérité terrain": m["index_doc_ids_sha256"] == truth["manifest"]["gold_doc_ids_sha256"]}
        broken = [name for name, ok in checks.items() if not ok]
        if broken:
            raise SystemExit(f"série {lang} incohérente ({', '.join(broken)}) : remesurer")
        runs[lang] = run
        reponses = json.loads((OUT / "reponses" / f"{lang}.json").read_text(encoding="utf-8"))
        if reponses["questions_sha256"] != _sha256(QUESTIONS[lang]) or len(reponses["answers"]) != len(relevant):
            raise SystemExit(f"réponses {lang} incomplètes ou sur d'autres questions : relancer repondre")
        answers[lang] = reponses["answers"]
    if runs["fr"]["manifest"]["config_sha256"] != runs["en"]["manifest"]["config_sha256"]:
        raise SystemExit("configuration différente entre les deux séries : remesurer")

    questions = _load("fr")
    scores = {lang: _scores_of(run, questions, relevant) for lang, run in runs.items()}
    means = {lang: float(np.mean(list(s.values()))) for lang, s in scores.items()}
    part2 = [scores["en"][q["id"]] for q in questions if q["part"] == 2]
    verdict = decide(f1_sha=f1_fingerprint(versioned_questions()), french_mean=means["fr"],
                     english_mean=means["en"], english_part2=part2,
                     wrong_language={lang: answer_in_language(a, lang) for lang, a in answers.items()})
    _write(OUT / "evaluation.json", {"scores_par_question": scores, "moyennes": means, "regle": verdict})

    print(f"Gold {truth['manifest']['gold_doc_ids_sha256'][:12]} ; score moyen FR {means['fr']:.3f}, "
          f"EN {means['en']:.3f} (référence FR du 20/11 : {FRENCH_SCORE_E2A})\n")
    print("| Condition | Valeur | Attendu | Verdict |\n|---|---|---|---|")
    for name, c in verdict.items():
        print(f"| {name} | {c['valeur']} | {c['attendu']} | {'OK' if c['ok'] else 'ÉCHEC'} |")
    if not (verdict["F1"]["ok"] and verdict["F2"]["ok"]):
        print("\nF1 ou F2 échoue : le changement est corrigé ou retiré (règle §3).")
    elif not all(c["ok"] for c in verdict.values()):
        print("\nUne condition anglaise échoue : voir la règle §3 (E2 seule : anglais présenté comme moins performant).")
    else:
        print("\nToutes les conditions sont remplies : le changement est accepté.")


def main(argv: list[str] | None = None) -> None:
    """Point d'entrée en ligne de commande."""
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(required=True)
    sub.add_parser("verite-terrain").set_defaults(func=cmd_verite_terrain)
    for name, func in (("mesurer", cmd_mesurer), ("repondre", cmd_repondre)):
        p = sub.add_parser(name)
        p.add_argument("--langue", choices=LANGUAGES, required=True)
        p.set_defaults(func=func)
    sub.add_parser("evaluer").set_defaults(func=cmd_evaluer)
    args = parser.parse_args(argv)
    args.func(args)


if __name__ == "__main__":
    main()
