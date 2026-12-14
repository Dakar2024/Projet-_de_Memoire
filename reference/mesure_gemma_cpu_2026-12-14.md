# Mesure : Gemma 3 4B sur le CPU du serveur de production (14/12/2026)

**Question.** Un modèle local sur CPU peut-il remplacer ou secourir Groq (quota gratuit : 8 000 jetons/min, 200 000 jetons/jour) pour l'assistant ?

**Règle de décision fixée avant la mesure.** Une question Genomica (environ 2 500 jetons de contexte lus, 600 écrits) doit tenir sous le délai du RAG, 120 s (`apps/backend/core/settings.py`, `RAG_TIMEOUT_S`).

## Protocole

- Serveur : Contabo Cloud VPS 8 (8 vCPU partagés AMD EPYC, 24 Go), production en service, sans ingestion en cours.
- Moteur : `ghcr.io/ggml-org/llama.cpp:full`, `llama-bench`, image `sha256:54acf9b420753aeae4d9a1c2fafb7c133b3ab6f9fc2ea85fd2e8258599f9ce6f`, build `6790357d4`.
- Modèle : `ggml-org/gemma-3-4b-it-GGUF`, fichier `gemma-3-4b-it-Q4_K_M.gguf` (2,31 Gio, 3,88 milliards de paramètres).
- Conteneur limité à 6 Go et à une faible priorité CPU (`--cpu-shares 256`) pour ne pas gêner la production ; 2 répétitions.
- Charge de fond : environ 3 (deux conteneurs Airflow consommaient chacun environ 1 cœur au repos).

## Résultats

| Fils | Lecture du contexte (pp2500) | Écriture (tg600) |
|---|---|---|
| 4 | 15,59 ± 1,74 jetons/s | 3,34 ± 0,39 jetons/s |
| 8 | 20,33 ± 6,00 jetons/s | non terminé en 30 min (arrêté) |

Temps estimé d'une question à 4 fils : 2 500 / 15,6 ≈ 160 s de lecture + 600 / 3,3 ≈ 180 s d'écriture, soit **environ 5 à 6 minutes**, une question à la fois (environ 10 par heure).

## Décision

Règle non tenue (environ 340 s contre 120 s autorisées) : **pas de modèle local sur ce serveur**, ni en principal ni en secours. La montée en charge de l'assistant passe par l'offre payante de Groq ou par un serveur doté d'un GPU, à décider séparément.
