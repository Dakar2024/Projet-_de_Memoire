#!/bin/sh
# Met le serveur à jour sur un commit de main : code de la pile données (monté depuis ce dépôt), puis
# images Genomica construites par la CI. Si le commit échoue, revient au dernier commit déployé avec succès.
# Usage : deploy/deploy.sh <sha>   (lancé par .github/workflows/deploy.yml, ou à la main pour un retour arrière)
set -eu

REPO_DIR=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
# Hors du dépôt : un `git checkout` ne doit pas pouvoir l'effacer.
STATE_FILE="$HOME/.genomica-deployed"

# Chaîne de && : `set -e` ne s'applique pas dans une fonction appelée par un `if`.
deploy() {
    sha=$1
    git fetch --quiet origin main &&
        git checkout --quiet --detach "$sha" &&
        # Images de la pile données : dépendances seulement (le code est monté), reconstruites depuis le cache.
        # Seuls les conteneurs dont l'image ou la configuration change sont recréés : un run Airflow en cours continue.
        docker compose --profile monitoring up -d --build --remove-orphans &&
        IMAGE_TAG=$sha docker compose -f apps/compose.prod.yml --env-file apps/backend/.env pull --quiet &&
        IMAGE_TAG=$sha docker compose -f apps/compose.prod.yml --env-file apps/backend/.env up -d --remove-orphans --wait
}

main() {
    [ $# -eq 1 ] || { echo "usage : $0 <sha>" >&2; return 2; }
    previous=$(cat "$STATE_FILE" 2>/dev/null || true)
    cd "$REPO_DIR"
    if deploy "$1"; then
        echo "$1" >"$STATE_FILE"
        echo "déployé : $1"
        return 0
    fi
    echo "échec du déploiement de $1" >&2
    if [ -n "$previous" ] && [ "$previous" != "$1" ]; then
        echo "retour à $previous" >&2
        deploy "$previous" || echo "le retour arrière a aussi échoué : intervention manuelle" >&2
    fi
    return 1
}

# Tout le script est lu avant de s'exécuter : le checkout peut remplacer ce fichier sans le corrompre.
main "$@"
exit $?
