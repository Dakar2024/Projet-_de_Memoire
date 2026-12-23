"""Évaluation de la génération et choix du modèle (E3a).
Spec : docs/superpowers/specs/2026-10-14-sous-projet-e3a-evaluation-generation-design.md

  tirer           sur l'hôte : tire le jeu de questions dans le Gold (graine), écrit un brouillon
                  (jamais par-dessus un fichier existant), à relire et rédiger à la main
  verite-terrain  sur l'hôte : documents pertinents de chaque question, par les règles de E1/E2a
  rechercher      dans rag-search : analyse (cache dédié) et recherche, une fois par question
  lancer          dans rag-search : génération par un candidat sur les recherches figées
  juger           dans rag-search : fidélité et pertinence par le juge (verdicts en cache)
  echantillonner  n'importe où : 40 réponses tirées pour l'annotation humaine en aveugle
  annoter         sur l'hôte : annotation dans le terminal, reprise possible
  evaluer         n'importe où : métriques, kappas, règle de choix ; refuse de conclure s'il
                  manque quelque chose ou si deux séries divergent

Annotation complémentaire du modèle retenu (reference/regle_annotation_complementaire_e3a.md) :
  complement-tirer      n'importe où : réponses du modèle retenu hors échantillon, ordre figé
  complement-pages      sur l'hôte : pages de lecture et fiches à remplir, par groupes de 5
  complement-importer   sur l'hôte : lit les fiches remplies, refuse une fiche mal comptée
  complement-evaluer    n'importe où : fidélité humaine et kappas sur toutes les réponses annotées

Toutes les sorties vont dans data/experiments/e3a-groq (non versionné), écrites de façon atomique.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
from pathlib import Path

import numpy as np
import yaml

_ROOT = Path(__file__).resolve().parents[2]  # racine du dépôt, ou /opt/projet dans le conteneur
EXPERIMENTS = Path(__file__).resolve().parent
QUESTIONS_PATH = EXPERIMENTS / "questions_evaluation_e3a.yaml"
QUESTIONS_E2A = EXPERIMENTS / "questions_recherche.yaml"
# Campagne sur Groq (spec E3a §16.8), seul fournisseur des candidats.
OUT = _ROOT / "data" / "experiments" / "e3a-groq"

STRATA = ("I", "S", "G", "M")
# Libellés ClinVar exacts par classe : mêmes listes que les règles de E1/E2a (famille C).
SIGNIFICANCE_CLASSES = {
    "pathogenic": ["Pathogenic", "Likely pathogenic", "Pathogenic/Likely pathogenic"],
    "benign": ["Benign", "Likely benign", "Benign/Likely benign"],
    "uncertain": ["Uncertain significance"],
    "conflicting": ["Conflicting classifications of pathogenicity"],
}
_CLASS_FR = {"pathogenic": "pathogènes", "benign": "bénins", "uncertain": "de signification incertaine",
             "conflicting": "aux interprétations contradictoires"}
# Noms de maladie sans contenu : ils ne font pas une question (spec §4.1).
# Syntaxe commune à Python et à Polars (moteur regex de Rust) : drapeau (?i) en tête.
_UNINFORMATIVE = r"(?i)^(?:not provided|not specified|see cases|\d+ conditions)$"
_I_TEMPLATES = (
    "Que sait-on du variant {v} de {g} ?",
    "Quelle est la signification clinique du variant {v} de {g} ?",
    "À quelles maladies le variant {v} de {g} est-il associé ?",
    "Quel est le statut de revue du variant {v} de {g} ?",
)
_MAX_ATTEMPTS = 200
UNAVAILABLE = "generation_unavailable"
SEARCHES = OUT / "recherches.json"
TRUTH = OUT / "verite_terrain.json"
ANALYSIS_CACHE = OUT / "cache_analyses.json"
GENERATION_CACHE = OUT / "cache_generation.json"
SPENDING = OUT / "depenses.json"
JUDGEMENTS = OUT / "jugements.json"
JUDGE_CACHE = OUT / "cache_juge.json"
SAMPLE = OUT / "echantillon.json"
ANNOTATIONS = OUT / "annotations.json"
GENERATIONS = OUT / "generations"
EVALUATION = OUT / "evaluation.json"
_ABSTENTIONS = ("not_in_sources", "out_of_scope")
_JUDGED_STATUSES = ("answered", "partial")
# Délai par appel au juge : sa réflexion interne sur 10 fiches dépasse parfois la minute, et l'offre
# gratuite de Gemini a déjà dépassé 120 s de lecture (spec E3a §16.4).
_JUDGE_TIMEOUT_S = 180.0


def _write_json_atomic(path: Path, data) -> None:
    """Fichier temporaire puis renommage : un arrêt ne laisse jamais un fichier tronqué."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(tmp, path)


def _sha256(path: Path) -> str:
    """Calcule le SHA-256 d'un fichier."""
    return hashlib.sha256(path.read_bytes()).hexdigest()


# --- Tirage du jeu (spec §4.1) ---------------------------------------------------------------

def _pick(rng: np.random.Generator, items: list):
    """Tire un élément au hasard."""
    return items[int(rng.integers(0, len(items)))]


def _informative_diseases(documents, diseases):
    """(doc_id, gène, signification, maladie) pour les documents de variant, sans les noms vides."""
    import polars as pl
    names = diseases.filter(~pl.col("disease_name").str.contains(_UNINFORMATIVE))
    return names.join(documents.filter(pl.col("doc_type") == "variant")
                      .select("doc_id", "gene_symbol", "clinical_significance"), on="doc_id")


def _significance_class(label: str | None) -> str | None:
    """Renvoie la classe (pathogène, bénin…) d'un libellé ClinVar, ou None."""
    for name, labels in SIGNIFICANCE_CLASSES.items():
        if label in labels:
            return name
    return None


def _draw_identifier(rng, variants, genes, used: set[str], excluded: set[str], index: int) -> dict:
    """Tire une question de strate I (variant cité par rs ou HGVS)."""
    import polars as pl
    for _ in range(_MAX_ATTEMPTS):
        gene = _pick(rng, genes)
        pool = (variants.filter((pl.col("gene_symbol") == gene) & ~pl.col("doc_id").is_in(sorted(used | excluded))
                                & ((pl.col("rs_dbsnp") > 0) | pl.col("hgvs_c").is_not_null()))
                .sort("doc_id"))
        if pool.height == 0:
            continue
        row = pool.row(int(rng.integers(0, pool.height)), named=True)
        rs_ok, hgvs_ok = (row["rs_dbsnp"] or -1) > 0, row["hgvs_c"] is not None
        use_rs = rs_ok if index % 2 == 0 else not hgvs_ok
        variant = f"rs{row['rs_dbsnp']}" if use_rs else row["hgvs_c"]
        used.add(row["doc_id"])
        return {"tirage": {"gene": gene, "doc_id": row["doc_id"], "identifiant": variant},
                "question": _I_TEMPLATES[index % len(_I_TEMPLATES)].format(v=variant, g=gene),
                "relevant": {"identifiers": True}}
    raise RuntimeError("tirage I : aucun variant tirable après de nombreux essais")


def _draw_disease(rng, table, genes, used: set[tuple], *, with_class: bool) -> dict:
    """Tire une question de maladie, avec ou sans classe de signification."""
    import polars as pl
    for _ in range(_MAX_ATTEMPTS):
        gene = _pick(rng, genes)
        rows = table.filter(pl.col("gene_symbol") == gene)
        names = sorted(rows["disease_name"].unique().to_list())
        if not names:
            continue
        disease = _pick(rng, names)
        relevant: dict = {"gene": gene, "disease_pattern": disease.lower()}
        tirage: dict = {"gene": gene, "maladie": disease}
        key: tuple = (gene, disease.lower())
        if with_class:
            present = sorted({c for c in (_significance_class(s) for s in
                                          rows.filter(pl.col("disease_name") == disease)["clinical_significance"])
                              if c is not None})
            if not present:
                continue
            cls = _pick(rng, present)
            relevant["significance"] = SIGNIFICANCE_CLASSES[cls]
            tirage["classe"] = cls
            key += (cls,)
            question = f"Quels variants {_CLASS_FR[cls]} de {gene} sont rapportés pour « {disease} » ?"
        else:
            question = f"Quels variants de {gene} sont associés à « {disease} » ?"
        if key in used:
            continue
        used.add(key)
        return {"tirage": tirage, "question": question, "relevant": relevant}
    raise RuntimeError("tirage S/M : aucun couple gène-maladie tirable après de nombreux essais")


def draw_questions(documents, diseases, *, strata: dict[str, int], seed: int,
                   excluded_doc_ids: set[str]) -> list[dict]:
    """Tire le jeu de façon déterministe, strate par strate (I, S, M, G)."""
    import polars as pl
    rng = np.random.default_rng(seed)
    variants = documents.filter(pl.col("doc_type") == "variant")
    variant_genes = sorted(variants["gene_symbol"].unique().to_list())
    table = _informative_diseases(documents, diseases)
    disease_genes = sorted(table["gene_symbol"].unique().to_list())
    gene_docs = sorted(documents.filter(pl.col("doc_type") == "gene")["gene_symbol"].to_list())
    out: list[dict] = []

    used_docs: set[str] = set()
    for i in range(strata["I"]):
        out.append({"id": f"E3-I{i + 1:02d}", "strate": "I",
                    **_draw_identifier(rng, variants, variant_genes, used_docs, excluded_doc_ids, i)})
    used_pairs: set[tuple] = set()
    for i in range(strata["S"]):
        out.append({"id": f"E3-S{i + 1:02d}", "strate": "S",
                    **_draw_disease(rng, table, disease_genes, used_pairs, with_class=True)})
    used_pairs = {key[:2] for key in used_pairs}  # une maladie de S n'est pas reprise en M
    for i in range(strata["M"]):
        out.append({"id": f"E3-M{i + 1:02d}", "strate": "M",
                    **_draw_disease(rng, table, disease_genes, used_pairs, with_class=False)})
    if strata["G"] > len(gene_docs):
        raise RuntimeError("tirage G : plus de questions que de documents de gène")
    for i, index in enumerate(rng.choice(len(gene_docs), size=strata["G"], replace=False)):
        gene = gene_docs[int(index)]
        out.append({"id": f"E3-G{i + 1:02d}", "strate": "G", "tirage": {"gene": gene},
                    "question": f"Quel est le rôle du gène {gene} ?", "relevant": {"doc_id": f"gene:{gene}"}})
    return out


def render_draft(questions: list[dict], *, seed: int) -> str:
    """Brouillon YAML : une question par ligne (objet JSON, donc YAML valide), en-tête commenté."""
    header = (f"# Jeu de l'évaluation E3a (spec §4). Tiré avec la graine {seed} ; brouillon de `tirer`.\n"
              "# Rédiger chaque question en français naturel SANS changer les valeurs de `tirage`.\n"
              "# Écarter une question : ajouter `ecartee: \"motif\"` (elle reste dans le fichier).\n")
    lines = []
    for strate in STRATA:
        lines.append(f"\n# --- Strate {strate} ---")
        lines += [f"- {json.dumps(q, ensure_ascii=False)}" for q in questions if q["strate"] == strate]
    return header + "\n".join(lines) + "\n"


# --- Chargement et contrôles du jeu (spec §4.2) ---------------------------------------------

def load_questions(path: Path, strata: dict[str, int]) -> list[dict]:
    """Charge les questions actives et refuse un jeu non conforme."""
    from RAG.src.generation.scope import detect_out_of_scope
    from RAG.src.retrieval.identifiers import extract_identifiers

    items = yaml.safe_load(path.read_text(encoding="utf-8")) or []
    if not isinstance(items, list) or not all(isinstance(q, dict) for q in items):
        raise SystemExit(f"{path.name} : liste de questions attendue")
    ids = [q.get("id") for q in items]
    duplicates = sorted({i for i in ids if ids.count(i) > 1})
    if duplicates:
        raise SystemExit(f"{path.name} : identifiants en double {duplicates}")
    counts = {s: sum(1 for q in items if q.get("strate") == s) for s in STRATA}
    if counts != strata or len(items) != sum(strata.values()):
        raise SystemExit(f"{path.name} : effectifs {counts}, attendus {strata}")
    active = []
    for q in items:
        if not {"id", "strate", "question", "tirage", "relevant"} <= set(q):
            raise SystemExit(f"{q.get('id')} : champs manquants")
        if q.get("ecartee") is not None:
            if not (isinstance(q["ecartee"], str) and q["ecartee"].strip()):
                raise SystemExit(f"{q['id']} : une question écartée porte un motif écrit")
            continue
        reason = detect_out_of_scope(q["question"])
        if reason is not None:
            raise SystemExit(f"{q['id']} : classée hors périmètre ({reason}) — elle ne mesurerait pas la génération")
        if q["strate"] == "I":
            ids_found = extract_identifiers(q["question"])
            drawn = q["tirage"]["identifiant"]
            cited = {f"rs{r}" for r in ids_found.rs} | set(ids_found.hgvs_c)
            if drawn not in cited or q["tirage"]["gene"] not in ids_found.genes:
                raise SystemExit(f"{q['id']} : le texte ne cite plus {drawn} et {q['tirage']['gene']}")
        active.append(q)
    return active


def relevant_doc_ids(question: dict, documents, diseases) -> list[str]:
    """Renvoie les documents pertinents : correspondance exacte en strate I, sinon la règle de E1/E2a."""
    if question["strate"] == "I":
        from RAG.experiments.mesure_recherche import exact_doc_ids
        from RAG.src.retrieval.identifiers import extract_identifiers
        found = exact_doc_ids(documents, extract_identifiers(question["question"]))
        if question["tirage"]["doc_id"] not in found:
            raise SystemExit(f"{question['id']} : le variant tiré n'est pas retrouvé par la correspondance exacte")
        return sorted(found)
    from RAG.experiments.comparaison_embeddings import _relevance
    mask = _relevance(question, documents, diseases)
    doc_ids = documents["doc_id"].to_list()
    relevant = [doc_ids[i] for i in np.flatnonzero(mask)]
    if not relevant:
        raise SystemExit(f"{question['id']} : aucun document pertinent dans le Gold")
    return relevant



# --- Clients enveloppés : budget, cache, enregistrement (spec §5.1, §9) ------------------------

class BudgetExceededError(Exception):
    """Le prochain appel payant pourrait dépasser le plafond de dépense."""


class Budget:
    """Dépense réelle cumulée sous plafond, persistée de façon atomique et protégée par un verrou exclusif."""

    def __init__(self, path: Path, limit_usd: float, reserve_usd: float) -> None:
        import fcntl
        path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = open(path.with_name(path.name + ".lock"), "w")  # noqa: SIM115 - gardé ouvert
        try:
            fcntl.flock(self._lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            self._lock.close()
            raise SystemExit("une autre commande payante de E3a est en cours : attendre qu'elle se termine") from None
        self._path, self.limit, self.reserve = path, limit_usd, reserve_usd
        data = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
        self.spent = float(data.get("total_usd", 0.0))
        self.calls = int(data.get("appels", 0))

    def close(self) -> None:
        """Libère le verrou (la fermeture du fichier relâche `flock`)."""
        self._lock.close()

    def check(self) -> None:
        """Refuse un appel si dépense + réserve dépasse le plafond."""
        if self.spent + self.reserve > self.limit:
            raise BudgetExceededError(f"plafond de dépense : {self.spent:.4f} $ dépensés, réserve "
                                      f"{self.reserve} $, plafond {self.limit} $")

    def spend(self, cost_usd: float | None) -> None:
        """Ajoute un coût et persiste le total."""
        self.calls += 1
        self.spent += float(cost_usd or 0.0)
        _write_json_atomic(self._path, {"total_usd": self.spent, "appels": self.calls})


class BudgetedClient:
    """Client réel sous plafond : vérifie avant l'appel, compte après (coupures facturées comprises)."""

    def __init__(self, inner, budget: Budget) -> None:
        self._inner, self._budget = inner, budget

    def complete_json(self, profile, **kwargs):
        """Appelle le client si le budget le permet et compte le coût."""
        from RAG.src.utils.errors import LlmTruncatedError
        self._budget.check()
        try:
            call = self._inner.complete_json(profile, **kwargs)
        except LlmTruncatedError as exc:
            self._budget.spend(exc.cost_usd)
            raise
        self._budget.spend(call.cost_usd)
        return call

    def close(self) -> None:
        """Ferme le client enveloppé."""
        try:
            self._inner.close()
        finally:
            self._budget.close()


def call_cache_key(namespace: str, profile, *, system: str, user: str, schema_name: str, max_tokens: int) -> str:
    """Calcule la clé d'un appel : espace, modèle, point d'accès, plafond, schéma, prompts exacts."""
    payload = json.dumps([namespace, profile.model, profile.provider_tag, max_tokens, schema_name, system, user],
                         ensure_ascii=False)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


class CachedClient:
    """Cache disque des appels réussis : une reprise ne repaie rien."""

    def __init__(self, inner, path: Path, namespace: str) -> None:
        self._inner, self._path, self._namespace = inner, path, namespace
        self._cache: dict[str, dict] = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
        self.last_hit = False
        self._last_key: str | None = None

    def forget_last(self) -> None:
        """Retire du cache le dernier appel, dont la sortie a été refusée après coup."""
        if self._last_key is not None and self._cache.pop(self._last_key, None) is not None:
            _write_json_atomic(self._path, self._cache)
        self._last_key = None

    def complete_json(self, profile, *, system, user, schema_name, schema, max_tokens):
        """Renvoie l'appel en cache, sinon appelle le client et le met en cache."""
        from RAG.src.llm.common import LlmCall
        key = call_cache_key(self._namespace, profile, system=system, user=user, schema_name=schema_name,
                             max_tokens=max_tokens)
        self._last_key = key
        if key in self._cache:
            self.last_hit = True
            return LlmCall(**self._cache[key])
        self.last_hit = False
        call = self._inner.complete_json(profile, system=system, user=user, schema_name=schema_name,
                                         schema=schema, max_tokens=max_tokens)
        self._cache[key] = {"content": call.content, "generation_id": call.generation_id,
                            "provider_name": call.provider_name, "cost_usd": call.cost_usd,
                            "prompt_tokens": call.prompt_tokens, "completion_tokens": call.completion_tokens}
        _write_json_atomic(self._path, self._cache)
        return call

    def close(self) -> None:
        """Ferme le client enveloppé."""
        self._inner.close()


class RecordingClient:
    """Garde la réponse brute du dernier appel, avant les contrôles de E2b."""

    def __init__(self, inner) -> None:
        self._inner = inner
        self.last_content: dict | None = None

    def complete_json(self, profile, **kwargs):
        """Appelle le client et garde le contenu brut."""
        self.last_content = None
        call = self._inner.complete_json(profile, **kwargs)
        self.last_content = call.content
        return call

    def close(self) -> None:
        """Ferme le client enveloppé."""
        self._inner.close()


class _WouldCallLlm(Exception):
    """Levée par la sonde quand la génération appellerait le LLM."""


class ProbeClient:
    """Sonde : lève dès que la génération appellerait le LLM (les messages fixes sont décidés par le code de E2b)."""

    def complete_json(self, *args, **kwargs):
        """Lève `_WouldCallLlm`."""
        raise _WouldCallLlm

    def close(self) -> None:
        """Ne fait rien (aucune session)."""


class OfflineAnalysisClient:
    """`lancer` refait la recherche avec les analyses en cache seulement : aucune analyse payée."""

    def complete_json(self, *args, **kwargs):
        """Lève toujours : l'analyse doit venir du cache."""
        from RAG.src.utils.errors import LlmUnavailableError
        raise LlmUnavailableError("analyse absente du cache de E3a : relancer `rechercher`")

    def close(self) -> None:
        """Ne fait rien (aucune session)."""


def select_repeats(llm_ids: list[str], n: int, seed: int) -> list[str]:
    """Questions reprises (spec §5.2) : n tirées sans remise parmi celles où le LLM est appelé."""
    if n > len(llm_ids):
        raise SystemExit(f"{n} reprises demandées pour {len(llm_ids)} questions où le LLM est appelé")
    rng = np.random.default_rng(seed)
    ordered = sorted(llm_ids)
    return sorted(ordered[int(i)] for i in rng.choice(len(ordered), size=n, replace=False))


def generation_record(question: dict, answer, raw: dict | None, *, passage: int, from_cache: bool) -> dict:
    """Construit l'enregistrement d'une génération : statut livré et réponse brute du modèle."""
    from RAG.src.generation.answer import validate_generation
    record = {"id": question["id"], "strate": question["strate"], "passage": passage,
              "status": answer.status, "rejected": answer.rejected, "cost_usd": answer.cost_usd,
              "latency_ms": answer.latency_ms, "from_cache": from_cache, "provider_name": answer.provider_name,
              "model": answer.model, "llm_status": None, "llm_text": None, "llm_citations": []}
    if raw is not None:
        status, _reason, text, citations = validate_generation(raw)
        record.update(llm_status=status, llm_text=text, llm_citations=citations)
    return record


def unavailable_record(question: dict, error: Exception, *, passage: int) -> dict:
    """Génération indisponible : seul le nom de la classe d'erreur, jamais son texte."""
    return {"id": question["id"], "strate": question["strate"], "passage": passage, "status": UNAVAILABLE,
            "error": type(error).__name__, "rejected": None, "cost_usd": 0.0, "latency_ms": None,
            "from_cache": False, "llm_status": None, "llm_text": None, "llm_citations": []}


def check_same_documents(question_id: str, stored: list[str], found: list[str]) -> None:
    """Refuse une recherche qui ne redonne pas les documents figés."""
    if stored != found:
        raise SystemExit(f"{question_id} : la recherche ne redonne pas les documents de recherches.json "
                         "(index ou analyse changés) — aucune génération lancée")


def check_manifest(path: Path, expected: dict, found: dict) -> None:
    """Refuse de mêler deux séries aux conditions différentes."""
    if found != expected:
        diff = sorted(k for k in set(expected) | set(found) if expected.get(k) != found.get(k))
        raise SystemExit(f"{path.name} : conditions différentes de la série en cours ({', '.join(diff)}) — "
                         "ne pas mêler deux séries ; archiver le fichier pour recommencer")


def search_record(question: dict, result, *, profile, max_tokens: int) -> dict:
    """Fige la recherche d'une question : documents, contexte exact et appel au LLM prévu ou non."""
    from RAG.src.generation.answer import generate_answer
    from RAG.src.generation.context import build_context
    try:
        fixed = generate_answer(question["question"], result, client=ProbeClient(), profile=profile,
                                max_tokens=max_tokens)
        llm_called, fixed_status = False, fixed.status
    except _WouldCallLlm:
        llm_called, fixed_status = True, None
    analysis = result.trace.analysis
    return {"id": question["id"], "strate": question["strate"], "doc_ids": [d.doc_id for d in result.documents],
            "context": build_context(result.documents), "flags": list(result.trace.flags),
            "llm_called": llm_called, "fixed_status": fixed_status,
            "analysis": {"profile": analysis.profile, "english_query": analysis.english_query,
                         "significance": analysis.significance, "cost_usd": analysis.cost_usd}}


class TransientGenerationError(Exception):
    """Panne d'infrastructure, non imputable au modèle : rien n'est enregistré."""


def is_model_fault(exc: Exception) -> bool:
    """Indique une faute du modèle (sortie hors schéma ou coupée) plutôt qu'une panne de transport."""
    from RAG.src.utils.errors import LlmTruncatedError
    return isinstance(exc.__cause__, (ValueError, LlmTruncatedError))


def generate_record(question: dict, stored: dict, result, *, recorder: RecordingClient, cached: CachedClient,
                    profile, max_tokens: int, passage: int) -> dict:
    """Génère sur la recherche figée ; une faute du modèle compte contre lui, une panne lève."""
    from RAG.src.generation.answer import generate_answer
    from RAG.src.utils.errors import LlmUnavailableError
    if not result.trace.analysis.available:
        raise SystemExit(f"{question['id']} : analyse absente du cache — relancer `rechercher`")
    check_same_documents(question["id"], stored["doc_ids"], [d.doc_id for d in result.documents])
    cached.last_hit = False
    try:
        answer = generate_answer(question["question"], result, client=recorder, profile=profile, max_tokens=max_tokens)
    except LlmUnavailableError as exc:
        if not is_model_fault(exc):
            raise TransientGenerationError(type(exc).__name__) from exc
        return unavailable_record(question, exc, passage=passage)
    if not answer.from_llm:
        raise SystemExit(f"{question['id']} : message fixe alors que `rechercher` prévoyait un appel au LLM")
    return generation_record(question, answer, recorder.last_content, passage=passage, from_cache=cached.last_hit)



# --- Jugement, échantillon, annotation (spec §6, §7) -------------------------------------------

def judge_key(profile: str, passage: int, question_id: str, repetition: int = 1) -> str:
    """Clé d'un jugement ; la répétition 2 est le rejugement de l'échantillon (stabilité du juge)."""
    return f"{profile}|p{passage}|{question_id}|r{repetition}"


def parse_judge_key(key: str) -> tuple[str, int, str, int]:
    """Décompose une clé de jugement (profil, passage, question, répétition)."""
    profile, passage, question_id, repetition = key.split("|")
    return profile, int(passage[1:]), question_id, int(repetition[1:])


def judgeable(record: dict) -> bool:
    """Réponse jugée : le modèle a répondu (answered/partial) avec un texte, avant les contrôles."""
    return record.get("llm_status") in _JUDGED_STATUSES and bool((record.get("llm_text") or "").strip())


def load_generations(folder: Path | None = None) -> dict[tuple[str, int], dict]:
    """Charge les séries de génération par (profil, passage)."""
    folder = folder or GENERATIONS
    out = {}
    for path in sorted(folder.glob("*__p*.json")) if folder.exists() else []:
        data = json.loads(path.read_text(encoding="utf-8"))
        out[(data["manifest"]["profile"], int(data["manifest"]["passage"]))] = data
    return out


def answers_to_judge(generations: dict[tuple[str, int], dict]) -> list[tuple[str, dict]]:
    """(clé, enregistrement) de chaque réponse à juger, tous candidats et passages."""
    return [(judge_key(profile, passage, qid), record)
            for (profile, passage), data in sorted(generations.items())
            for qid, record in sorted(data["records"].items()) if judgeable(record)]


def _allocate(total: int, weights: dict[str, int]) -> dict[str, int]:
    """Répartition proportionnelle à plus fort reste (déterministe : égalités par nom)."""
    whole = sum(weights.values())
    if whole == 0:
        return {k: 0 for k in weights}
    exact = {k: total * w / whole for k, w in weights.items()}
    out = {k: int(v) for k, v in exact.items()}
    for k in sorted(weights, key=lambda k: (-(exact[k] - out[k]), k))[:total - sum(out.values())]:
        out[k] += 1
    return out


def draw_sample(eligible: list[dict], *, size: int, seed: int, candidates: tuple[str, ...]) -> list[str]:
    """Tire l'échantillon d'annotation, réparti entre candidats puis strates, dans un ordre aléatoire."""
    rng = np.random.default_rng(seed)
    base, extra = divmod(size, len(candidates))
    chosen: list[str] = []
    for i, candidate in enumerate(candidates):
        quota = base + (1 if i < extra else 0)
        mine = sorted((e for e in eligible if e["profile"] == candidate), key=lambda e: e["key"])
        if len(mine) < quota:
            raise SystemExit(f"{candidate} : {len(mine)} réponse(s) jugée(s) avec affirmations, {quota} requises")
        strata = sorted({e["strate"] for e in mine})
        per_stratum = _allocate(quota, {s: sum(e["strate"] == s for e in mine) for s in strata})
        for stratum in strata:
            pool = [e["key"] for e in mine if e["strate"] == stratum]
            chosen += [pool[int(j)] for j in rng.choice(len(pool), size=per_stratum[stratum], replace=False)]
    return [chosen[int(j)] for j in rng.permutation(len(chosen))]


_CONTROL = {c: None for c in range(32) if c not in (9, 10)} | {127: None} | {c: None for c in range(128, 160)}


def _safe(text: str) -> str:
    """Retire les caractères de contrôle (séquences ANSI) avant affichage."""
    return text.translate(_CONTROL)


_DOCUMENT = re.compile(r"<document\b.*?</document>", re.DOTALL)


def _identifier_patterns(question: str) -> list[re.Pattern]:
    """Motifs des identifiants de variant cités par la question (rs, HGVS c. et p.)."""
    from RAG.src.retrieval.identifiers import extract_identifiers
    found = extract_identifiers(question)
    patterns = [re.compile(rf"\brs{n}\b") for n in found.rs]
    patterns += [re.compile(re.escape(h) + r"(?![0-9A-Za-z])") for h in (*found.hgvs_c, *found.hgvs_p)]
    return patterns


def _readable(context: str, question: str) -> str:
    """Rend un contexte lisible pour l'annotateur, documents citant un identifiant de la question en tête.

    Seul l'ordre d'affichage change : les documents, leurs étiquettes D1…Dn et leur texte restent ceux
    transmis au modèle. Le découpage se fait avant le désechappement, pour qu'un texte de document ne
    puisse pas fermer sa balise.
    """
    from html import unescape
    blocks = _DOCUMENT.findall(context)
    patterns = _identifier_patterns(question)
    if not blocks or not patterns:
        return _safe(unescape(context))
    readable = [unescape(block) for block in blocks]
    cited = [b for b in readable if any(p.search(b) for p in patterns)]
    others = [b for b in readable if b not in cited]
    if not cited:
        return _safe("Aucun document ne cite l'identifiant de la question.\n" + "\n".join(readable))
    return _safe(f"-- {len(cited)} document(s) citant l'identifiant de la question --\n" + "\n".join(cited)
                 + (f"\n-- {len(others)} autre(s) document(s) --\n" + "\n".join(others) if others else ""))


def annotate(items: list[dict], done: dict, *, ask, show, save) -> dict:
    """Annote en aveugle chaque réponse (verdicts, découpage, pertinence) ; `q` arrête, tout est sauvegardé."""
    def prompt(text: str, valid: set[str]) -> str:
        """Redemande la saisie jusqu'à une réponse valide."""
        while True:
            value = ask(text).strip().lower()
            if value == "q":
                raise KeyboardInterrupt
            if value in valid:
                return value
            show(f"  saisie attendue : {', '.join(sorted(valid))} (ou q pour arrêter)")

    total = len(items)
    try:
        for item in items:
            key = str(item["n"])
            if key in done:
                continue
            show(f"\n===== Réponse {item['n']}/{total} =====\nQUESTION : {_safe(item['question'])}\n\n"
                 f"DOCUMENTS :\n{_readable(item['context'], item['question'])}\n\nRÉPONSE :\n{_safe(item['answer'])}\n\nAFFIRMATIONS :")
            verdicts, badly_split = [], []
            for i, claim in enumerate(item["claims"], start=1):
                show(f"  {i}. {_safe(claim)}")
                value = prompt(f"  {i} soutenue (s) / non soutenue (n), + m si mal découpée : ",
                               {"s", "n", "sm", "nm"})
                verdicts.append(value[0] == "s")
                if value.endswith("m"):
                    badly_split.append(i)
            missed = prompt("Une affirmation de la réponse a-t-elle été oubliée ? (o/n) : ", {"o", "n"}) == "o"
            relevance = int(prompt("Pertinence : 2 traite la question, 1 en partie, 0 non : ", {"0", "1", "2"}))
            done[key] = {"verdicts": verdicts, "mal_decoupees": badly_split, "oubliee": missed,
                         "pertinence": relevance}
            save(done)
    except KeyboardInterrupt:
        show("\narrêt : les réponses terminées sont enregistrées ; relancer `annoter` pour reprendre")
    return done



# --- Évaluation (spec §6, §7.3, §8) --------------------------------------------------------------

def retrieval_metrics(searches: dict[str, dict], relevant: dict[str, list[str]], strata: dict[str, str],
                      k: int) -> dict[str, dict]:
    """Calcule par strate précision, rappel@k et, en strate I, la part de premiers documents pertinents."""
    by_stratum: dict[str, dict[str, list[float]]] = {}
    for qid, record in searches.items():
        sent, rel = record["doc_ids"], set(relevant[qid])
        hits = sum(d in rel for d in sent)
        bucket = by_stratum.setdefault(strata[qid], {"precision": [], "rappel": [], "premier": []})
        bucket["precision"].append(hits / len(sent) if sent else 0.0)
        bucket["rappel"].append(hits / min(len(rel), k) if rel else 0.0)
        bucket["premier"].append(1.0 if sent and sent[0] in rel else 0.0)
    out = {}
    for stratum, values in sorted(by_stratum.items()):
        out[stratum] = {"n": len(values["precision"]), "precision": float(np.mean(values["precision"])),
                        "rappel": float(np.mean(values["rappel"]))}
        if stratum == "I":
            out[stratum]["premier_pertinent"] = float(np.mean(values["premier"]))
    return out


def candidate_result(profile: str, generations: dict[tuple[str, int], dict], judgements: dict[str, dict],
                     searches: dict[str, dict], relevant: dict[str, list[str]], passes: int):
    """Mesures d'un candidat (spec §6.3). Dénominateur : questions du passage 1 où le LLM est appelé."""
    from RAG.src.evaluation.decision import CandidateResult
    records = generations[(profile, 1)]["records"]
    n = len(records)
    rejected = sum(r["status"] in ("unverifiable", UNAVAILABLE) for r in records.values())
    unavailable = sum(r["status"] == UNAVAILABLE for r in records.values())
    wrong_abstentions = sum(1 for qid, r in records.items() if r["llm_status"] in _ABSTENTIONS
                            and set(searches[qid]["doc_ids"]) & set(relevant[qid]))
    faithfulness, relevance = {}, {}
    for qid in records:
        judged = judgements.get(judge_key(profile, 1, qid))
        if judged is None:
            continue
        relevance[qid] = judged["relevance"] / 2
        if judged["faithfulness"] is not None:
            faithfulness[qid] = judged["faithfulness"]
    # Variabilité : les questions reprises (passages 2 et suivants), notées sur chacun des passages.
    repeat_ids = sorted(generations[(profile, 2)]["records"]) if (profile, 2) in generations else []
    repeat_f: dict[str, list[float]] = {}
    repeat_r: dict[str, list[float]] = {}
    for passage in range(1, passes + 1):
        for qid in repeat_ids:
            judged = judgements.get(judge_key(profile, passage, qid))
            if judged is None:
                continue
            repeat_r.setdefault(qid, []).append(judged["relevance"] / 2)
            if judged["faithfulness"] is not None:
                repeat_f.setdefault(qid, []).append(judged["faithfulness"])
    latencies = [r["latency_ms"] for r in records.values() if not r["from_cache"] and r["latency_ms"] is not None]
    result = CandidateResult(
        name=profile, faithfulness=faithfulness, relevance=relevance,
        rejection_rate=rejected / n if n else 1.0, wrong_abstention_rate=wrong_abstentions / n if n else 0.0,
        mean_cost=float(np.mean([r["cost_usd"] for r in records.values()])) if n else 0.0,
        median_latency_ms=float(np.median(latencies)) if latencies else float("inf"),
        repeat_faithfulness=repeat_f, repeat_relevance=repeat_r)
    statuses: dict[str, int] = {}
    for r in records.values():
        statuses[r["status"]] = statuses.get(r["status"], 0) + 1
    details = {"questions": n, "rejets_controles": rejected - unavailable, "indisponibles": unavailable,
               "abstentions_a_tort": wrong_abstentions, "reponses_jugees": len(relevance),
               "sans_affirmation": len(relevance) - len(faithfulness), "statuts": statuses,
               "latence_mesuree_sur": len(latencies)}
    return result, details


def completeness_problems(candidates: tuple[str, ...], generations: dict[tuple[str, int], dict],
                          judgements: dict[str, dict], llm_ids: list[str], repeat_ids: list[str],
                          passes: int) -> list[str]:
    """Tout ce qui manque pour conclure (spec §12) ; vide si rien ne manque."""
    problems = []
    for profile in candidates:
        for passage in range(1, passes + 1):
            expected = llm_ids if passage == 1 else repeat_ids
            data = generations.get((profile, passage))
            records = data["records"] if data else {}
            got = set(records)
            missing = sorted(set(expected) - got)
            if missing:
                problems.append(f"{profile} passage {passage} : {len(missing)} génération(s) manquante(s)")
            for qid in sorted(got & set(expected)):
                if judgeable(records[qid]) and judge_key(profile, passage, qid) not in judgements:
                    problems.append(f"{profile} passage {passage} : jugement manquant pour {qid}")
    return problems


def manifest_problems(searches_manifest: dict, generations: dict[tuple[str, int], dict]) -> list[str]:
    """Toutes les séries doivent porter les mêmes conditions que les recherches figées."""
    shared = ("questions_sha256", "index_doc_ids_sha256", "analysis_profile", "generation_prompt_sha",
              "generation_max_tokens", "settings_sha256")
    reference: dict = {}
    problems = []
    for (profile, passage), data in sorted(generations.items()):
        m = data["manifest"]
        for key in ("questions_sha256", "index_doc_ids_sha256", "analysis_profile"):
            if m.get(key) != searches_manifest.get(key):
                problems.append(f"{profile} passage {passage} : {key} différent des recherches")
        for key in shared:
            reference.setdefault(key, m.get(key))
            if m.get(key) != reference[key]:
                problems.append(f"{profile} passage {passage} : {key} différent des autres séries")
    return problems


def _mean_or_none(values: list[float]) -> float | None:
    """Moyenne, ou None sans valeur (jamais NaN : le rapport reste du JSON standard)."""
    return float(np.mean(values)) if values else None


def agreement_report(sample: list[str], annotations: dict, judgements: dict[str, dict], *, seed: int) -> dict:
    """Calcule kappas juge/humain, IC par grappes, signalements, stabilité du juge et fidélité humaine."""
    from RAG.src.evaluation.agreement import cluster_bootstrap_ci, cohen_kappa, weighted_kappa
    from RAG.src.evaluation.decision import bootstrap_mean_ci
    yes_no, notes = (True, False), (0, 1, 2)
    faith_clusters, relevance_clusters, human_by_profile = [], [], {}
    badly_split = missed = 0
    for n, key in enumerate(sample, start=1):
        human, judged = annotations[str(n)], judgements[key]
        if len(human["verdicts"]) != len(judged["verdicts"]):
            raise SystemExit(f"annotation {n} : {len(human['verdicts'])} verdicts pour "
                             f"{len(judged['verdicts'])} affirmations")
        faith_clusters.append(list(zip(judged["verdicts"], human["verdicts"])))
        relevance_clusters.append([(judged["relevance"], human["pertinence"])])
        badly_split += len(human["mal_decoupees"])
        missed += int(human["oubliee"])
        if human["verdicts"]:
            human_by_profile.setdefault(parse_judge_key(key)[0], []).append(
                sum(human["verdicts"]) / len(human["verdicts"]))

    def kappa_f(a, b):
        """Kappa de fidélité."""
        return cohen_kappa(a, b, yes_no)

    def kappa_r(a, b):
        """Kappa pondéré de pertinence."""
        return weighted_kappa(a, b, notes)

    flat_f = [p for c in faith_clusters for p in c]
    flat_r = [p for c in relevance_clusters for p in c]
    report = {
        "fidelite": {"kappa": kappa_f([p[0] for p in flat_f], [p[1] for p in flat_f]),
                     "ic95": cluster_bootstrap_ci(faith_clusters, kappa_f, seed=seed),
                     "affirmations": len(flat_f)},
        "pertinence": {"kappa_pondere": kappa_r([p[0] for p in flat_r], [p[1] for p in flat_r]),
                       "ic95": cluster_bootstrap_ci(relevance_clusters, kappa_r, seed=seed),
                       "reponses": len(flat_r)},
        "decoupage": {"mal_decoupees": badly_split, "reponses_avec_oubli": missed},
        "fidelite_humaine": {p: dict(zip(("moyenne", "ic_bas", "ic_haut"), bootstrap_mean_ci(v, seed=seed)),
                                     n=len(v)) for p, v in sorted(human_by_profile.items())},
    }
    stability = judge_stability(sample, judgements)
    if stability:
        report["stabilite_juge"] = stability
    return report


def judge_stability(sample: list[str], judgements: dict[str, dict]) -> dict | None:
    """Compare les deux jugements de l'échantillon (r1, r2) ; None tant que le rejugement manque."""
    from RAG.src.evaluation.agreement import weighted_kappa
    second = [(judgements[k], judgements.get(k.replace("|r1", "|r2"))) for k in sample]
    pairs = [(a, b) for a, b in second if b is not None]
    if not pairs:
        return None
    return {"reponses": len(pairs),
            "kappa_pondere_pertinence": weighted_kappa([a["relevance"] for a, _ in pairs],
                                                       [b["relevance"] for _, b in pairs], (0, 1, 2)),
            "ecart_moyen_fidelite": _mean_or_none([abs(a["faithfulness"] - b["faithfulness"]) for a, b in pairs
                                                   if a["faithfulness"] is not None and b["faithfulness"] is not None])}


# --- Annotation complémentaire du modèle retenu (reference/regle_annotation_complementaire_e3a.md) ----

COMPLEMENT_PROFILE = "groq-gpt-oss-120b"
# Graine propre au complément, fixée par la règle avant le tirage : l'échantillon officiel garde la sienne.
COMPLEMENT_SEED = 20261223
COMPLEMENT_GROUP_SIZE = 5
COMPLEMENT = OUT / "complement_120b"
COMPLEMENT_SAMPLE = COMPLEMENT / "echantillon.json"
COMPLEMENT_PAGES = COMPLEMENT / "pages"
COMPLEMENT_ANNOTATIONS = COMPLEMENT / "annotations.json"
COMPLEMENT_EVALUATION = COMPLEMENT / "evaluation.json"
_SHEET_HEADER = re.compile(r"^\[(\d+)\].*$", re.MULTILINE)
# `[ \t]*` et non `\s*` : un champ laissé vide ne doit pas avaler la ligne suivante.
_SHEET_FIELD = re.compile(r"^(affirmations|oubliee|pertinence)[ \t]*:[ \t]*(.*?)[ \t]*$", re.MULTILINE)
# Saisie de la fiche -> (soutenue, mal découpée), mêmes codes que `annotate`.
_SHEET_VERDICTS = {"s": (True, False), "n": (False, False), "sm": (True, True), "nm": (False, True)}


def complement_population(generations: dict[tuple[str, int], dict], judgements: dict[str, dict],
                          official_sample: list[str], profile: str) -> list[str]:
    """Réponses jugées du passage 1 du profil, avec au moins une affirmation, hors échantillon officiel (triées)."""
    official = set(official_sample)
    keys, missing = [], []
    for qid, record in sorted(generations[(profile, 1)]["records"].items()):
        if not judgeable(record):
            continue
        key = judge_key(profile, 1, qid)
        if key not in judgements:
            missing.append(key)
        elif judgements[key]["claims"] and key not in official:
            keys.append(key)
    if missing:
        raise SystemExit(f"{len(missing)} réponse(s) du passage 1 non jugée(s) : {missing[:3]}")
    return keys


def complement_order(keys: list[str], *, seed: int) -> list[str]:
    """Ordre d'annotation : permutation aléatoire reproductible, indépendante de l'ordre reçu."""
    ordered = sorted(keys)
    rng = np.random.default_rng(seed)
    return [ordered[int(j)] for j in rng.permutation(len(ordered))]


def render_complement_page(items: list[dict], *, total: int) -> str:
    """Page de lecture d'un groupe : question, documents lisibles, réponse et affirmations, sans modèle ni juge."""
    lines = ["# Annotation complémentaire E3a", "",
             ("Pour chaque affirmation : s (soutenue par les documents), n (non soutenue), sm / nm (même verdict, "
              "phrase mal découpée). Oubliée : o / n. Pertinence : 2 traite la question, 1 en partie, 0 non."), ""]
    for item in items:
        claims = item["claims"]
        lines += ["---", "", f"## Réponse {item['n']}/{total}", "",
                  f"**QUESTION :** {_safe(item['question'])}", "", "**DOCUMENTS :**", "", "```",
                  _readable(item["context"], item["question"]), "```", "", "**RÉPONSE :**", "",
                  _safe(item["answer"]), "", f"**AFFIRMATIONS ({len(claims)}) :**", "",
                  *(f"{i}. {_safe(claim)}" for i, claim in enumerate(claims, start=1)), ""]
    return "\n".join(lines)


def render_complement_sheet(items: list[dict]) -> str:
    """Fiche à remplir à la main pour un groupe : une entrée par réponse, avec son nombre d'affirmations."""
    lines = [f"# Fiche — annotation complémentaire E3a, réponses {items[0]['n']} à {items[-1]['n']}",
             "# Verdicts : un par affirmation, dans l'ordre (s n sm nm)",
             "# oubliee : o ou n    pertinence : 2, 1 ou 0", ""]
    for item in items:
        lines += [f"[{item['n']}] ({len(item['claims'])} affirmations)", "affirmations : ", "oubliee : ",
                  "pertinence : ", ""]
    return "\n".join(lines)


def _parse_sheet_entry(n: int, fields: dict[str, str], claims: int | None) -> dict:
    """Valide et convertit une entrée de fiche ; `claims` à None quand la réponse n'est pas attendue."""
    tokens = fields.get("affirmations", "").lower().split()
    if any(token not in _SHEET_VERDICTS for token in tokens):
        raise ValueError(f"réponse {n} : verdict invalide dans {tokens} (s, n, sm ou nm)")
    if claims is not None and len(tokens) != claims:
        raise ValueError(f"réponse {n} : {len(tokens)} verdict(s) pour {claims} affirmation(s)")
    missed = fields.get("oubliee", "").lower()
    if missed not in ("o", "n"):
        raise ValueError(f"réponse {n} : oubliee vaut {missed!r} (o ou n)")
    relevance = fields.get("pertinence", "")
    if relevance not in ("0", "1", "2"):
        raise ValueError(f"réponse {n} : pertinence vaut {relevance!r} (0, 1 ou 2)")
    return {"verdicts": [_SHEET_VERDICTS[token][0] for token in tokens],
            "mal_decoupees": [i for i, token in enumerate(tokens, start=1) if _SHEET_VERDICTS[token][1]],
            "oubliee": missed == "o", "pertinence": int(relevance)}


def parse_complement_sheet(text: str, expected: dict[int, int]) -> dict[str, dict]:
    """Lit une fiche remplie au schéma des annotations ; `expected` : numéro -> nombre d'affirmations."""
    parts = _SHEET_HEADER.split(text)
    entries = {int(number): _parse_sheet_entry(int(number), dict(_SHEET_FIELD.findall(body)),
                                               expected.get(int(number)))
               for number, body in zip(parts[1::2], parts[2::2])}
    if set(entries) != set(expected):
        raise ValueError(f"réponses lues {sorted(entries)}, attendues {sorted(expected)}")
    return {str(n): entries[n] for n in sorted(entries)}


def complement_report(official_sample: list[str], official_annotations: dict, complement_keys: list[str],
                      complement_annotations: dict, judgements: dict[str, dict], *, profile: str, seed: int) -> dict:
    """Bilan sur toutes les réponses annotées du profil : celles de l'échantillon officiel et le complément."""
    if set(complement_annotations) != {str(n) for n in range(1, len(complement_keys) + 1)}:
        raise SystemExit(f"complément annoté à {len(complement_annotations)}/{len(complement_keys)} : "
                         "terminer les fiches puis `complement-importer`")
    pooled = [(key, official_annotations[str(n)]) for n, key in enumerate(official_sample, start=1)
              if parse_judge_key(key)[0] == profile]
    official_count = len(pooled)
    pooled += [(key, complement_annotations[str(n)]) for n, key in enumerate(complement_keys, start=1)]
    report = agreement_report([key for key, _ in pooled], {str(n): ann for n, (_, ann) in enumerate(pooled, start=1)},
                              judgements, seed=seed)
    # Seul l'échantillon officiel a été rejugé : une stabilité calculée sur une partie des réponses tromperait.
    report.pop("stabilite_juge", None)
    report["reponses"] = {"echantillon_officiel": official_count, "complement": len(complement_keys)}
    return report


# --- Commandes -------------------------------------------------------------------------------

def _e2a_identifier_doc_ids() -> set[str]:
    """Renvoie les documents déjà utilisés par la partie 2 de E2a (exclus du tirage)."""
    items = yaml.safe_load(QUESTIONS_E2A.read_text(encoding="utf-8")) or []
    return {d for q in items if q.get("part") == 2 for d in q["relevant"]["doc_ids"]}


def cmd_tirer(args) -> None:
    """Tire le brouillon du jeu de questions, sans écraser un fichier existant."""
    from RAG.experiments.comparaison_embeddings import _all_documents, _diseases_by_doc
    from RAG.src.evaluation.settings import load_settings
    target = Path(args.sortie) if args.sortie else QUESTIONS_PATH
    if target.exists():
        raise SystemExit(f"{target} existe déjà : le tirage ne l'écrase jamais")
    settings = load_settings()
    questions = draw_questions(_all_documents(), _diseases_by_doc(), strata=settings.strata,
                               seed=settings.seed_draw, excluded_doc_ids=_e2a_identifier_doc_ids())
    target.write_text(render_draft(questions, seed=settings.seed_draw), encoding="utf-8")
    print(f"brouillon : {len(questions)} questions -> {target}")


def cmd_verite_terrain(args) -> None:
    """Calcule les documents pertinents de chaque question."""
    from RAG.experiments.comparaison_embeddings import _all_documents, _diseases_by_doc
    from RAG.src.evaluation.settings import load_settings
    from RAG.src.retrieval.retriever import doc_ids_sha256
    questions = load_questions(QUESTIONS_PATH, load_settings().strata)
    documents, diseases = _all_documents(), _diseases_by_doc()
    relevant = {q["id"]: relevant_doc_ids(q, documents, diseases) for q in questions}
    manifest = {"questions_sha256": _sha256(QUESTIONS_PATH),
                "gold_doc_ids_sha256": doc_ids_sha256(documents["doc_id"].to_list())}
    _write_json_atomic(OUT / "verite_terrain.json", {"manifest": manifest, "relevant": relevant})
    sizes = [len(v) for v in relevant.values()]
    print(f"vérité terrain : {len(relevant)} questions, documents pertinents par question "
          f"médiane {int(np.median(sizes))}, min {min(sizes)}, max {max(sizes)}")


def _manifest_file(path: Path) -> dict:
    """Lit un fichier JSON, ou renvoie un dictionnaire vide."""
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}


def _load_searches(questions: list[dict]) -> dict:
    """Charge les recherches figées ; refuse un jeu incomplet."""
    data = _manifest_file(SEARCHES)
    missing = sorted({q["id"] for q in questions} - set(data.get("records", {})))
    if not data or missing:
        raise SystemExit(f"recherches incomplètes ({len(missing)} question(s) manquante(s)) : terminer `rechercher`")
    return data


def _stop(exc: Exception) -> SystemExit:
    """Arrêt propre : ce qui est écrit reste valide, la commande reprend où elle s'est arrêtée."""
    return SystemExit(f"arrêt : {exc} — relancer la même commande pour reprendre")


def cmd_rechercher(args) -> None:
    """Fige l'analyse et la recherche de chaque question."""
    from RAG.experiments.mesure_recherche import config_sha256
    from RAG.src.evaluation.settings import load_settings, settings_sha256
    from RAG.src.retrieval.retriever import Searcher, build_llm_client
    from RAG.src.utils.config import DEFAULT_CONFIG_PATH, load_generation_config, load_search_config
    from RAG.src.utils.errors import LlmPermanentError

    settings = load_settings()
    questions = load_questions(QUESTIONS_PATH, settings.strata)
    truth = _manifest_file(TRUTH).get("manifest")
    if not truth or truth["questions_sha256"] != _sha256(QUESTIONS_PATH):
        raise SystemExit("vérité terrain absente ou calculée sur un autre jeu : lancer `verite-terrain`")
    search_config, generation = load_search_config(), load_generation_config()
    budget = Budget(SPENDING, settings.budget_usd, settings.reserve_per_call_usd)
    client = BudgetedClient(build_llm_client(search_config.analysis_profile, None, search_config.llm_timeout_s), budget)
    with Searcher(cache_path=ANALYSIS_CACHE, analysis_client=client) as searcher:
        index_sha = searcher.index_doc_ids_sha256()
        if index_sha != truth["gold_doc_ids_sha256"]:
            raise SystemExit("l'index ne contient pas les documents de la vérité terrain : relancer "
                             "`verite-terrain` sur le Gold indexé, ou réindexer")
        manifest = {"questions_sha256": truth["questions_sha256"], "index_doc_ids_sha256": index_sha,
                    "analysis_profile": search_config.analysis_profile.name,
                    "search_config_sha256": config_sha256(yaml.safe_load(DEFAULT_CONFIG_PATH.read_text(encoding="utf-8"))),
                    "settings_sha256": settings_sha256()}
        data = _manifest_file(SEARCHES) or {"manifest": manifest, "records": {}}
        check_manifest(SEARCHES, manifest, data["manifest"])
        todo = [q for q in questions if q["id"] not in data["records"]]
        print(f"{len(data['records'])} recherche(s) faite(s), {len(todo)} à faire")
        for q in todo:
            try:
                result = searcher.search(q["question"])
            except (BudgetExceededError, LlmPermanentError) as exc:
                raise _stop(exc) from None
            if not result.trace.analysis.available:
                raise SystemExit(f"{q['id']} : analyse indisponible (quota ou erreur) — relancer plus tard")
            data["records"][q["id"]] = search_record(q, result, profile=generation.profile,
                                                     max_tokens=generation.max_tokens)
            _write_json_atomic(SEARCHES, data)
            rec = data["records"][q["id"]]
            print(f"{q['id']} : {len(rec['doc_ids'])} document(s), "
                  f"{'appel au LLM' if rec['llm_called'] else rec['fixed_status']}")
    called = sum(r["llm_called"] for r in data["records"].values())
    print(f"terminé : {called}/{len(data['records'])} questions appelleront le LLM ; dépensé {budget.spent:.4f} $")


def cmd_lancer(args) -> None:
    """Génère les réponses d'un candidat sur les recherches figées."""
    from RAG.src.evaluation.settings import load_settings, settings_sha256
    from RAG.src.prompts.generation import GENERATION_PROMPT_SHA
    from RAG.src.retrieval.retriever import Searcher, build_llm_client
    from RAG.src.utils.config import load_generation_config, load_search_config
    from RAG.src.utils.errors import LlmPermanentError

    settings = load_settings()
    if args.profil not in settings.candidates:
        raise SystemExit(f"profil {args.profil!r} hors des candidats {list(settings.candidates)}")
    if not 1 <= args.passage <= settings.passes:
        raise SystemExit(f"passage entre 1 et {settings.passes}")
    questions = {q["id"]: q for q in load_questions(QUESTIONS_PATH, settings.strata)}
    searches = _load_searches(list(questions.values()))
    llm_ids = sorted(i for i, r in searches["records"].items() if r["llm_called"])
    ids = llm_ids if args.passage == 1 else select_repeats(llm_ids, settings.repeat_questions, settings.seed_draw)
    profile = load_search_config().profiles[args.profil]
    generation = load_generation_config()
    out = OUT / "generations" / f"{args.profil}__p{args.passage}.json"
    manifest = {"questions_sha256": searches["manifest"]["questions_sha256"],
                "index_doc_ids_sha256": searches["manifest"]["index_doc_ids_sha256"],
                "analysis_profile": searches["manifest"]["analysis_profile"],
                "generation_prompt_sha": GENERATION_PROMPT_SHA, "profile": profile.name, "model": profile.model,
                "provider_tag": profile.provider_tag, "passage": args.passage,
                "generation_max_tokens": generation.max_tokens, "settings_sha256": settings_sha256()}
    data = _manifest_file(out) or {"manifest": manifest, "records": {}}
    check_manifest(out, manifest, data["manifest"])
    todo = [i for i in ids if i not in data["records"]]
    print(f"{args.profil} passage {args.passage} : {len(ids) - len(todo)} faite(s), {len(todo)} à faire")
    budget = Budget(SPENDING, settings.budget_usd, settings.reserve_per_call_usd)
    cached = CachedClient(BudgetedClient(build_llm_client(profile, None, generation.timeout_s), budget),
                          GENERATION_CACHE, f"generation-p{args.passage}")
    recorder = RecordingClient(cached)
    skipped = 0
    try:
        with Searcher(cache_path=ANALYSIS_CACHE, analysis_client=OfflineAnalysisClient()) as searcher:
            if searcher.index_doc_ids_sha256() != manifest["index_doc_ids_sha256"]:
                raise SystemExit("l'index a changé depuis `rechercher` : aucune génération lancée")
            for qid in todo:
                q = questions[qid]
                try:
                    record = generate_record(q, searches["records"][qid], searcher.search(q["question"]),
                                             recorder=recorder, cached=cached, profile=profile,
                                             max_tokens=generation.max_tokens, passage=args.passage)
                except (BudgetExceededError, LlmPermanentError) as exc:
                    raise _stop(exc) from None
                except TransientGenerationError as exc:
                    skipped += 1
                    print(f"{qid} : panne d'infrastructure ({exc}), question reposée à la prochaine reprise")
                    continue
                data["records"][qid] = record
                _write_json_atomic(out, data)
                print(f"{qid} : {record['status']} (modèle : {record['llm_status']})")
    finally:
        recorder.close()
    print(f"{skipped} question(s) à reposer ; dépensé au total : {budget.spent:.4f} $ sur {settings.budget_usd} $")


def _judge_manifest(settings) -> dict:
    """Décrit les conditions du juge pour le manifeste."""
    from RAG.src.evaluation.judge import JUDGE_PROMPT_SHA, JUDGE_PROMPT_VERSION
    return {"judge_prompt_version": JUDGE_PROMPT_VERSION, "judge_prompt_sha": JUDGE_PROMPT_SHA,
            "judge_model": settings.judge.model, "judge_provider_tag": settings.judge.provider_tag,
            "judge_max_tokens": settings.judge_max_tokens}


def cmd_juger(args) -> None:
    """Juge fidélité et pertinence de chaque réponse."""
    from RAG.src.evaluation.judge import JudgeOutputError, judge_answer
    from RAG.src.evaluation.settings import load_settings
    from RAG.src.retrieval.retriever import build_llm_client
    from RAG.src.utils.errors import LlmPermanentError, LlmQuotaExhaustedError, LlmUnavailableError

    settings = load_settings()
    questions = {q["id"]: q for q in load_questions(QUESTIONS_PATH, settings.strata)}
    searches = _load_searches(list(questions.values()))["records"]
    generations = load_generations()
    if args.rejuger_echantillon:
        sample = _manifest_file(SAMPLE).get("cles")
        if not sample:
            raise SystemExit("échantillon absent : lancer `echantillonner`")
        by_key = {judge_key(p, pa, q): r for (p, pa), d in generations.items() for q, r in d["records"].items()}
        todo = [(k.replace("|r1", "|r2"), by_key[k]) for k in sample]
        repetition = 2
    else:
        todo = [(k, r) for k, r in answers_to_judge(generations)
                if args.profil is None or k.startswith(f"{args.profil}|")]
        repetition = 1
    manifest = _judge_manifest(settings)
    data = _manifest_file(JUDGEMENTS) or {"manifest": manifest, "records": {}}
    check_manifest(JUDGEMENTS, manifest, data["manifest"])
    todo = [(k, r) for k, r in todo if k not in data["records"]]
    print(f"{len(todo)} réponse(s) à juger (répétition {repetition})")
    budget = Budget(SPENDING, settings.budget_usd, settings.reserve_per_call_usd)
    client = CachedClient(BudgetedClient(build_llm_client(settings.judge, None, _JUDGE_TIMEOUT_S), budget),
                          JUDGE_CACHE, f"juge-r{repetition}")
    missing = 0
    try:
        for key, record in todo:
            _, _, qid, _ = parse_judge_key(key)
            try:
                judgement = judge_answer(client, settings.judge, question=questions[qid]["question"],
                                         context=searches[qid]["context"], answer=record["llm_text"],
                                         max_tokens=settings.judge_max_tokens)
            except (BudgetExceededError, LlmPermanentError, LlmQuotaExhaustedError) as exc:
                # Quota épuisé : la réponse suivante échouerait de même, on s'arrête net.
                raise _stop(exc) from None
            except (JudgeOutputError, LlmUnavailableError) as exc:
                # Jamais un score : le jugement reste absent et sera retenté au prochain `juger`.
                # La sortie refusée quitte le cache (les appels précédents, valides, y restent).
                if isinstance(exc, JudgeOutputError):
                    client.forget_last()
                missing += 1
                print(f"{key} : jugement indisponible ({type(exc).__name__}), retenté au prochain passage")
                continue
            data["records"][key] = judgement.as_dict()
            _write_json_atomic(JUDGEMENTS, data)
            print(f"{key} : fidélité {judgement.faithfulness}, pertinence {judgement.relevance}")
    finally:
        client.close()
    print(f"terminé ; {missing} jugement(s) à retenter ; dépensé au total {budget.spent:.4f} $")


def cmd_echantillonner(args) -> None:
    """Tire l'échantillon d'annotation humaine."""
    from RAG.src.evaluation.settings import load_settings
    settings = load_settings()
    if SAMPLE.exists():
        raise SystemExit(f"{SAMPLE.name} existe déjà : l'échantillon est tiré une seule fois")
    generations = load_generations()
    judgements = _manifest_file(JUDGEMENTS).get("records", {})
    eligible, missing = [], []
    for (profile, passage), data in sorted(generations.items()):
        if passage != 1 or profile not in settings.candidates:
            continue
        for qid, record in sorted(data["records"].items()):
            if not judgeable(record):
                continue
            key = judge_key(profile, 1, qid)
            if key not in judgements:
                missing.append(key)
            elif judgements[key]["claims"]:
                eligible.append({"key": key, "profile": profile, "strate": record["strate"]})
    if missing:
        raise SystemExit(f"{len(missing)} réponse(s) du passage 1 non jugée(s) : terminer `juger`")
    keys = draw_sample(eligible, size=settings.sample_size, seed=settings.seed_draw, candidates=settings.candidates)
    _write_json_atomic(SAMPLE, {"cles": keys})
    print(f"échantillon : {len(keys)} réponses -> {SAMPLE} (fichier à ne pas ouvrir avant la fin de l'annotation)")


def _annotation_items(keys: list[str], strata: dict[str, int]) -> list[dict]:
    """Éléments à annoter, numérotés dans l'ordre des clés : question, contexte transmis, réponse, affirmations."""
    questions = {q["id"]: q for q in load_questions(QUESTIONS_PATH, strata)}
    searches = _load_searches(list(questions.values()))["records"]
    generations = load_generations()
    judgements = _manifest_file(JUDGEMENTS)["records"]
    items = []
    for n, key in enumerate(keys, start=1):
        profile, passage, qid, _ = parse_judge_key(key)
        items.append({"n": n, "question": questions[qid]["question"], "context": searches[qid]["context"],
                      "answer": generations[(profile, passage)]["records"][qid]["llm_text"],
                      "claims": judgements[key]["claims"]})
    return items


def cmd_annoter(args) -> None:
    """Lance l'annotation humaine en aveugle."""
    from RAG.src.evaluation.settings import load_settings
    settings = load_settings()
    keys = _manifest_file(SAMPLE).get("cles")
    if not keys:
        raise SystemExit("échantillon absent : lancer `echantillonner`")
    items = _annotation_items(keys, settings.strata)
    done = _manifest_file(ANNOTATIONS)
    annotate(items, done, ask=input, show=print, save=lambda d: _write_json_atomic(ANNOTATIONS, d))
    print(f"{len(done)}/{len(items)} réponses annotées")


def cmd_evaluer(args) -> None:
    """Calcule les métriques, l'accord juge/humain et applique la règle de choix."""
    from dataclasses import asdict

    from RAG.src.evaluation.decision import choose
    from RAG.src.evaluation.settings import load_settings
    from RAG.src.utils.config import load_search_config

    settings = load_settings()
    questions = load_questions(QUESTIONS_PATH, settings.strata)
    searches_file = _load_searches(questions)
    searches = searches_file["records"]
    truth = _manifest_file(TRUTH)
    if truth.get("manifest", {}).get("questions_sha256") != searches_file["manifest"]["questions_sha256"]:
        raise SystemExit("vérité terrain et recherches portent sur deux jeux différents")
    relevant = truth["relevant"]
    generations = load_generations()
    judgements_file = _manifest_file(JUDGEMENTS)
    check_manifest(JUDGEMENTS, _judge_manifest(settings), judgements_file.get("manifest", {}))
    judgements = judgements_file["records"]
    llm_ids = sorted(i for i, r in searches.items() if r["llm_called"])
    repeat_ids = select_repeats(llm_ids, settings.repeat_questions, settings.seed_draw)
    problems = (manifest_problems(searches_file["manifest"], generations)
                + completeness_problems(settings.candidates, generations, judgements, llm_ids, repeat_ids,
                                        settings.passes))
    sample = _manifest_file(SAMPLE).get("cles") or []
    annotations = _manifest_file(ANNOTATIONS)
    if not args.indicatif and (not sample or len(annotations) < len(sample)):
        problems.append(f"annotation incomplète : {len(annotations)}/{len(sample) or settings.sample_size}")
    if problems:
        print("\n".join(problems[:30]))
        raise SystemExit(f"pas de conclusion : {len(problems)} problème(s) ci-dessus")

    strata = {q["id"]: q["strate"] for q in questions}
    retrieval = retrieval_metrics(searches, relevant, strata, load_search_config().k)
    results, details = [], {}
    for profile in settings.candidates:
        result, detail = candidate_result(profile, generations, judgements, searches, relevant, settings.passes)
        results.append(result)
        details[profile] = {**detail, "fidelite": result.mean_faithfulness, "pertinence": result.mean_relevance,
                            "taux_rejet": result.rejection_rate, "abstention_a_tort": result.wrong_abstention_rate,
                            "cout_moyen_usd": result.mean_cost,
                            "latence_mediane_ms": None if result.median_latency_ms == float("inf")
                            else result.median_latency_ms}
    if args.indicatif:
        # Sans annotation humaine, le juge n'est pas validé : la règle de choix n'est jamais appliquée.
        agreement = {"annotation_humaine": None, "stabilite_juge": judge_stability(sample, judgements)}
        kappa_f = kappa_r = None
    else:
        agreement = agreement_report(sample, annotations, judgements, seed=settings.seed_bootstrap)
        kappa_f = agreement["fidelite"]["kappa"]
        kappa_r = agreement["pertinence"]["kappa_pondere"]
    t = settings.thresholds
    judge_valid = kappa_f is not None and kappa_f >= t.kappa_min
    relevance_valid = kappa_r is not None and kappa_r >= t.kappa_min
    decision = choose(results, t, use_relevance=relevance_valid, seed=settings.seed_bootstrap) if judge_valid else None
    report = {"mode": "indicatif" if args.indicatif else "officiel",
              "recherche": retrieval, "candidats": details, "accord": agreement,
              "juge_valide": judge_valid, "pertinence_valide": relevance_valid,
              "decision": asdict(decision) if decision else None,
              "questions": {"total": len(questions), "llm_appele": len(llm_ids),
                            "message_fixe": len(questions) - len(llm_ids)},
              "fixe_par_statut": {s: sum(1 for r in searches.values() if r["fixed_status"] == s)
                                  for s in sorted({r["fixed_status"] for r in searches.values() if r["fixed_status"]})}}
    _write_json_atomic(EVALUATION, json.loads(json.dumps(report, allow_nan=False)))
    print(json.dumps({k: report[k] for k in ("recherche", "candidats", "accord")}, ensure_ascii=False, indent=1))
    if args.indicatif:
        print("\nmode indicatif, sans annotation humaine : juge non validé, scores INDICATIFS, règle non appliquée.")
    elif decision is None:
        print(f"\nkappa de fidélité {kappa_f} < {t.kappa_min} : scores du juge INDICATIFS, règle non appliquée. "
              "Décision à prendre sur la fidélité humaine ci-dessus (accord.fidelite_humaine).")
    else:
        if not relevance_valid:
            print(f"\nkappa de pertinence {kappa_r} < {t.kappa_min} : étape pertinence sautée.")
        print(f"\nmodèle retenu : {decision.chosen or 'aucun (tous éliminés)'} ; éliminés : {decision.eliminated}")
    print(f"rapport complet : {EVALUATION}")


def cmd_complement_tirer(args) -> None:
    """Fige la population et l'ordre de l'annotation complémentaire, une seule fois."""
    if COMPLEMENT_SAMPLE.exists():
        raise SystemExit(f"{COMPLEMENT_SAMPLE} existe déjà : le complément est tiré une seule fois")
    official = _manifest_file(SAMPLE).get("cles")
    if not official:
        raise SystemExit("échantillon officiel absent : le complément le prolonge")
    judgements = _manifest_file(JUDGEMENTS)["records"]
    keys = complement_order(
        complement_population(load_generations(), judgements, official, COMPLEMENT_PROFILE), seed=COMPLEMENT_SEED)
    COMPLEMENT.mkdir(parents=True, exist_ok=True)
    _write_json_atomic(COMPLEMENT_SAMPLE, {
        "profil": COMPLEMENT_PROFILE, "graine": COMPLEMENT_SEED,
        "regle": "reference/regle_annotation_complementaire_e3a.md",
        "affirmations": sum(len(judgements[key]["claims"]) for key in keys), "cles": keys})
    print(f"complément : {len(keys)} réponses -> {COMPLEMENT_SAMPLE}")


def cmd_complement_pages(args) -> None:
    """Écrit les pages de lecture et les fiches vierges par groupes ; ne réécrit jamais une fiche existante."""
    from RAG.src.evaluation.settings import load_settings
    keys = _manifest_file(COMPLEMENT_SAMPLE).get("cles")
    if not keys:
        raise SystemExit("complément absent : lancer `complement-tirer`")
    items = _annotation_items(keys, load_settings().strata)
    COMPLEMENT_PAGES.mkdir(parents=True, exist_ok=True)
    kept = []
    for start in range(0, len(items), COMPLEMENT_GROUP_SIZE):
        group = items[start:start + COMPLEMENT_GROUP_SIZE]
        name = f"{group[0]['n']:02d}_{group[-1]['n']:02d}"
        (COMPLEMENT_PAGES / f"annotation_{name}.md").write_text(
            render_complement_page(group, total=len(items)), encoding="utf-8")
        sheet = COMPLEMENT_PAGES / f"fiche_{name}.txt"
        if sheet.exists():
            kept.append(sheet.name)
        else:
            sheet.write_text(render_complement_sheet(group), encoding="utf-8")
    print(f"pages et fiches -> {COMPLEMENT_PAGES}" + (f" ; fiches déjà présentes, conservées : {kept}" if kept else ""))


def cmd_complement_importer(args) -> None:
    """Importe les fiches entièrement remplies ; une fiche vierge est sautée, une fiche invalide arrête tout."""
    keys = _manifest_file(COMPLEMENT_SAMPLE).get("cles")
    if not keys:
        raise SystemExit("complément absent : lancer `complement-tirer`")
    judgements = _manifest_file(JUDGEMENTS)["records"]
    claims = {n: len(judgements[key]["claims"]) for n, key in enumerate(keys, start=1)}
    imported: dict[str, dict] = {}
    for sheet in sorted(COMPLEMENT_PAGES.glob("fiche_*.txt")):
        text = sheet.read_text(encoding="utf-8")
        numbers = [int(number) for number in _SHEET_HEADER.findall(text)]
        if not any(value for field, value in _SHEET_FIELD.findall(text)):
            print(f"{sheet.name} : vierge, sautée")
            continue
        try:
            imported |= parse_complement_sheet(text, {n: claims[n] for n in numbers if n in claims})
        except ValueError as exc:
            raise SystemExit(f"{sheet.name} : {exc}") from exc
    _write_json_atomic(COMPLEMENT_ANNOTATIONS, imported)
    print(f"{len(imported)}/{len(keys)} réponses importées -> {COMPLEMENT_ANNOTATIONS}")


def cmd_complement_evaluer(args) -> None:
    """Calcule la fidélité humaine du modèle retenu sur toutes ses réponses annotées."""
    from RAG.src.evaluation.settings import load_settings
    keys = _manifest_file(COMPLEMENT_SAMPLE).get("cles")
    if not keys:
        raise SystemExit("complément absent : lancer `complement-tirer`")
    report = complement_report(
        _manifest_file(SAMPLE)["cles"], _manifest_file(ANNOTATIONS), keys, _manifest_file(COMPLEMENT_ANNOTATIONS),
        _manifest_file(JUDGEMENTS)["records"], profile=COMPLEMENT_PROFILE, seed=load_settings().seed_bootstrap)
    _write_json_atomic(COMPLEMENT_EVALUATION, report)
    human = report["fidelite_humaine"][COMPLEMENT_PROFILE]
    print(f"fidélité humaine de {COMPLEMENT_PROFILE} sur {human['n']} réponses : {human['moyenne']:.3f} "
          f"(IC 95 % {human['ic_bas']:.3f} à {human['ic_haut']:.3f}) ; kappa de fidélité "
          f"{report['fidelite']['kappa']} -> {COMPLEMENT_EVALUATION}")


def main(argv: list[str] | None = None) -> None:
    """Point d'entrée en ligne de commande."""
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    tirer = sub.add_parser("tirer")
    tirer.add_argument("--sortie", help="chemin du brouillon (défaut : le fichier du jeu)")
    tirer.set_defaults(func=cmd_tirer)
    sub.add_parser("verite-terrain").set_defaults(func=cmd_verite_terrain)
    sub.add_parser("rechercher").set_defaults(func=cmd_rechercher)
    lancer = sub.add_parser("lancer")
    lancer.add_argument("--profil", required=True)
    lancer.add_argument("--passage", type=int, default=1, help="1 : jeu complet ; 2 et 3 : reprises")
    lancer.set_defaults(func=cmd_lancer)
    juger = sub.add_parser("juger")
    juger.add_argument("--profil", help="un seul candidat (défaut : tous)")
    juger.add_argument("--rejuger-echantillon", action="store_true",
                       help="rejuge l'échantillon hors cache (stabilité du juge, spec §7.3)")
    juger.set_defaults(func=cmd_juger)
    sub.add_parser("echantillonner").set_defaults(func=cmd_echantillonner)
    sub.add_parser("annoter").set_defaults(func=cmd_annoter)
    evaluer = sub.add_parser("evaluer")
    evaluer.add_argument("--indicatif", action="store_true",
                         help="sans annotation humaine : scores indicatifs, règle de choix non appliquée")
    evaluer.set_defaults(func=cmd_evaluer)
    sub.add_parser("complement-tirer").set_defaults(func=cmd_complement_tirer)
    sub.add_parser("complement-pages").set_defaults(func=cmd_complement_pages)
    sub.add_parser("complement-importer").set_defaults(func=cmd_complement_importer)
    sub.add_parser("complement-evaluer").set_defaults(func=cmd_complement_evaluer)
    args = parser.parse_args(argv)
    args.func(args)


if __name__ == "__main__":
    main()
