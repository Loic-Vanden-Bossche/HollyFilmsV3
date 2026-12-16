#!/bin/sh
set -eu
cd "$(dirname "$0")"
umask 077

fail() { printf '%s\n' "$1" >&2; exit 1; }
secret() {
  printf '%s' "$1" >&2
  if [ -t 0 ]; then
    trap 'stty echo' EXIT
    trap 'exit 1' HUP INT TERM
    stty -echo
  fi
  IFS= read -r answer
  if [ -t 0 ]; then
    stty echo
    trap - EXIT HUP INT TERM
  fi
  printf '\n' >&2
}

docker compose version >/dev/null 2>&1 || fail "Installe Docker avec le plugin Compose."
docker info >/dev/null 2>&1 || fail "Docker est arrêté ou inaccessible."
if [ -e .env ]; then
  echo "Configuration existante conservée. Redémarrage de HollyFilms."
  exec docker compose up -d --build --wait
fi

printf 'Adresse de ton Jellyfin (Entrée pour en installer un neuf) : '
IFS= read -r JELLYFIN_URL
JELLYFIN_URL=${JELLYFIN_URL%/}
COMPOSE_PROFILES=
mode=check
if [ -z "$JELLYFIN_URL" ]; then
  mode=init
  COMPOSE_PROFILES=jellyfin
  JELLYFIN_URL=http://jellyfin:8096
  secret 'Choisis le mot de passe de HollyAdmin (12 caractères minimum) : '
  [ "${#answer}" -ge 12 ] || fail "Mot de passe trop court."
  HF_INITIAL_PASSWORD=$answer
  secret 'Confirme le mot de passe : '
  [ "$answer" = "$HF_INITIAL_PASSWORD" ] || fail "Les mots de passe diffèrent."
  # Compose validates all services even when starting only Jellyfin.
  JELLYFIN_API_KEY=pending
else
  printf '%s\n' "$JELLYFIN_URL" | grep -Eq '^https?://[A-Za-z0-9.-]+(:[0-9]+)?$' ||
    fail "Adresse attendue : http://192.168.1.20:8096 ou https://jellyfin.example.org"
  case "$JELLYFIN_URL" in
    *://localhost|*://localhost:*|*://127.*) fail "Utilise une adresse accessible depuis Docker, par exemple l’IP du serveur." ;;
  esac
  secret 'Clé API créée dans Jellyfin : '
  JELLYFIN_API_KEY=$answer
fi
unset answer
printf 'Domaine pour HTTPS automatique (Entrée pour rester en local) : '
IFS= read -r DOMAIN
WEB_PORT=${WEB_PORT:-8080}
JELLYFIN_PORT=${JELLYFIN_PORT:-8096}
for port in "$WEB_PORT" "$JELLYFIN_PORT"; do
  case "$port" in ''|*[!0-9]*) fail "Port invalide." ;; esac
  [ "$port" -gt 0 ] && [ "$port" -le 65535 ] || fail "Port invalide."
done
PUBLIC_ORIGIN=http://localhost:$WEB_PORT
if [ -n "$DOMAIN" ]; then
  printf '%s\n' "$DOMAIN" | grep -Eq '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$' ||
    fail "Saisis uniquement un nom de domaine, par exemple films.example.org."
  PUBLIC_ORIGIN=https://$DOMAIN
  COMPOSE_PROFILES=${COMPOSE_PROFILES:+$COMPOSE_PROFILES,}https
fi

POSTGRES_PASSWORD=$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')
[ "${#POSTGRES_PASSWORD}" = 64 ] || fail "Génération du mot de passe PostgreSQL impossible."
export COMPOSE_PROFILES PUBLIC_ORIGIN DOMAIN WEB_PORT JELLYFIN_PORT
export JELLYFIN_URL JELLYFIN_API_KEY POSTGRES_PASSWORD

echo "Construction des images web et API…"
docker compose build api web
if [ "$mode" = init ]; then
  mkdir -p ../media/films ../media/series
  docker compose up -d --wait jellyfin
  export HF_INITIAL_PASSWORD
  JELLYFIN_API_KEY=$(docker compose run --rm --no-deps -T -e HF_INITIAL_PASSWORD api node --input-type=module - init < setup.mjs)
  unset HF_INITIAL_PASSWORD
else
  docker compose run --rm --no-deps -T api node --input-type=module - check < setup.mjs
fi
case "$JELLYFIN_API_KEY" in ''|*[!a-zA-Z0-9_-]*) fail "Clé Jellyfin invalide." ;; esac

# Do not overwrite credentials, even if a second installer finished meanwhile.
set -C
cat > .env <<EOF
COMPOSE_PROFILES=$COMPOSE_PROFILES
DOMAIN=$DOMAIN
PUBLIC_ORIGIN=$PUBLIC_ORIGIN
WEB_PORT=$WEB_PORT
JELLYFIN_PORT=$JELLYFIN_PORT
JELLYFIN_URL=$JELLYFIN_URL
JELLYFIN_API_KEY=$JELLYFIN_API_KEY
POSTGRES_PASSWORD=$POSTGRES_PASSWORD
EOF
docker compose up -d --wait
printf '\nHollyFilms est prêt sur %s\n' "$PUBLIC_ORIGIN"
case "$COMPOSE_PROFILES" in
  *jellyfin*) echo "Connecte-toi avec HollyAdmin. Dépose tes vidéos dans media/films et media/series à la racine du dépôt." ;;
  *) echo "Connecte-toi avec ton compte Jellyfin." ;;
esac
