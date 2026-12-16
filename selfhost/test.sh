#!/bin/sh
# Exercise the same installer as a new user, never load the operator's .env.
set -eu
cd "$(dirname "$0")/.."
umask 077
workspace=$(pwd -P)
mkdir -p apps/infrastructure/.artifacts
artifacts=$(cd apps/infrastructure/.artifacts && pwd -P)
test "$artifacts" = "$workspace/apps/infrastructure/.artifacts"
run=$(mktemp -d "$artifacts/selfhost-XXXXXXXX")
export COMPOSE_PROJECT_NAME="hf-test-$(od -An -N8 -tx1 /dev/urandom | tr -d ' \n')"
unset COMPOSE_FILE COMPOSE_ENV_FILES COMPOSE_PROFILES MOVIES_DIR SERIES_DIR
unset GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET GOOGLE_PASSWORD_KEY TMDB_API_TOKEN
unset SEERR_URL SEERR_API_KEY VAPID_SUBJECT VAPID_PUBLIC_KEY VAPID_PRIVATE_KEY
export WEB_PORT=${TEST_WEB_PORT:-58080} JELLYFIN_PORT=${TEST_JELLYFIN_PORT:-58096}
git archive --format=tar HEAD apps package.json yarn.lock .yarnrc.yml > "$run/src.tar"
tar -xf "$run/src.tar" -C "$run"
rm "$run/src.tar"
cp .dockerignore "$run"
mkdir "$run/selfhost"
cp selfhost/compose.yaml selfhost/Caddyfile selfhost/install.sh selfhost/setup.mjs selfhost/backup.sh "$run/selfhost"
cd "$run/selfhost"

cleanup() {
  result=$?
  # A failed first run may not have written .env yet.
  POSTGRES_PASSWORD=unused JELLYFIN_API_KEY=unused JELLYFIN_URL=http://jellyfin:8096 \
    docker compose --profile jellyfin down --volumes --rmi local
  # Only remove the private fixture created by mktemp above.
  test "$(pwd -P)" = "$run/selfhost"
  cd "$artifacts"
  case "$run" in
    "$artifacts"/selfhost-????????) rm -rf -- "$run" ;;
  esac
  exit "$result"
}
trap cleanup EXIT
password=$(od -An -N18 -tx1 /dev/urandom | tr -d ' \n')
printf '\n%s\n%s\n\n' "$password" "$password" | sh install.sh
docker compose run --rm --no-deps -T api node --input-type=module - check < setup.mjs
if docker compose run --rm --no-deps -T api node --input-type=module - init < setup.mjs; then
  echo "Unexpected second initialization" >&2
  exit 1
fi

sh backup.sh
test -s backups/*/database.dump
test -s backups/*/jellyfin.tar
before=$(cksum .env)
docker compose down
sh install.sh
test "$before" = "$(cksum .env)"
export HF_TEST_PASSWORD=$password
docker compose exec -T -e HF_TEST_PASSWORD api node --input-type=module <<'JS'
import assert from 'node:assert/strict'
const request = (path, init) => fetch('http://127.0.0.1:8080' + path, init)
for (const path of ['/', '/api/health', '/api/showcase', '/jellyfin/System/Info/Public']) {
  assert.equal((await request(path)).status, 200, path)
}
assert.equal((await request('/api/admin/registrations')).status, 401)
const auth = await request('/api/auth/password', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Origin: process.env.PUBLIC_ORIGIN },
  body: JSON.stringify({ username: 'HollyAdmin', password: process.env.HF_TEST_PASSWORD }),
})
assert.equal(auth.status, 200)
const { session } = await auth.json()
const headers = { Authorization: 'Bearer ' + session.accessToken, 'x-hollyfilms-device': session.deviceId }
assert.equal((await request('/api/admin/registrations', { headers })).status, 200)
const folders = await request('/jellyfin/Library/VirtualFolders', {
  headers: { Authorization: 'MediaBrowser Token="' + session.accessToken + '"' },
})
assert.equal(folders.status, 200)
assert.deepEqual((await folders.json()).map(folder => folder.Name).sort(), ['Movies', 'TV Shows'])
console.log('HollyFilms self-hosted installation verified.')
JS
