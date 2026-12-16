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

docker compose version >/dev/null 2>&1 || fail "Install Docker with the Compose plugin."
docker info >/dev/null 2>&1 || fail "Cannot reach Docker. Check that the daemon is running and your account has access."
if [ -e .env ]; then
  echo "Reusing your settings and starting HollyFilms."
  exec docker compose up -d --build --wait
fi

printf 'Jellyfin URL (press Enter to install a new server) '
IFS= read -r JELLYFIN_URL
JELLYFIN_URL=${JELLYFIN_URL%/}
COMPOSE_PROFILES=
mode=check
if [ -z "$JELLYFIN_URL" ]; then
  mode=init
  COMPOSE_PROFILES=jellyfin
  JELLYFIN_URL=http://jellyfin:8096
  secret 'Choose a password for HollyAdmin (at least 12 characters) '
  [ "${#answer}" -ge 12 ] || fail "The password must be at least 12 characters long."
  HF_INITIAL_PASSWORD=$answer
  secret 'Confirm the password '
  [ "$answer" = "$HF_INITIAL_PASSWORD" ] || fail "Passwords do not match."
  # Compose validates all services even when starting only Jellyfin.
  JELLYFIN_API_KEY=pending
else
  printf '%s\n' "$JELLYFIN_URL" | grep -Eq '^https?://[A-Za-z0-9.-]+(:[0-9]+)?$' ||
    fail "Use a URL such as http://192.168.1.20:8096 or https://jellyfin.example.org"
  case "$JELLYFIN_URL" in
    *://localhost|*://localhost:*|*://127.*) fail "Use an address reachable from the containers, such as the LAN IP of your Jellyfin server." ;;
  esac
  secret 'Paste your Jellyfin API key '
  JELLYFIN_API_KEY=$answer
fi
unset answer
printf 'Domain for automatic HTTPS (press Enter for local access only) '
IFS= read -r DOMAIN
WEB_PORT=${WEB_PORT:-8080}
JELLYFIN_PORT=${JELLYFIN_PORT:-8096}
for port in "$WEB_PORT" "$JELLYFIN_PORT"; do
  case "$port" in ''|*[!0-9]*) fail "Invalid port. Choose a number between 1 and 65535." ;; esac
  [ "$port" -gt 0 ] && [ "$port" -le 65535 ] || fail "Invalid port. Choose a number between 1 and 65535."
done
PUBLIC_ORIGIN=http://localhost:$WEB_PORT
if [ -n "$DOMAIN" ]; then
  printf '%s\n' "$DOMAIN" | grep -Eq '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$' ||
    fail "Enter just the domain name, for example films.example.org."
  PUBLIC_ORIGIN=https://$DOMAIN
  COMPOSE_PROFILES=${COMPOSE_PROFILES:+$COMPOSE_PROFILES,}https
fi

POSTGRES_PASSWORD=$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')
[ "${#POSTGRES_PASSWORD}" = 64 ] || fail "Could not generate the PostgreSQL password."
export COMPOSE_PROFILES PUBLIC_ORIGIN DOMAIN WEB_PORT JELLYFIN_PORT
export JELLYFIN_URL JELLYFIN_API_KEY POSTGRES_PASSWORD

echo "Building the web and API images…"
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
case "$JELLYFIN_API_KEY" in ''|*[!a-zA-Z0-9_-]*) fail "Invalid Jellyfin API key." ;; esac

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
printf '\nOpen HollyFilms at %s\n' "$PUBLIC_ORIGIN"
case "$COMPOSE_PROFILES" in
  *jellyfin*) echo "Sign in as HollyAdmin. Add your videos to media/films and media/series in the repository root." ;;
  *) echo "Sign in with your Jellyfin account." ;;
esac
