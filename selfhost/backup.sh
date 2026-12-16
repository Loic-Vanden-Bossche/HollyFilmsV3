#!/bin/sh
set -eu
cd "$(dirname "$0")"
umask 077

test -s .env || { echo "Missing selfhost/.env. Run the installer first." >&2; exit 1; }
dest="backups/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p backups
mkdir "$dest"
cp .env "$dest/.env"
git rev-parse HEAD > "$dest/revision"
docker compose exec -T db pg_dump -U hollyfilms -d hollyfilms -Fc > "$dest/database.dump"
docker compose exec -T db pg_restore -l < "$dest/database.dump" > /dev/null

services=$(docker compose config --services)
if printf '%s\n' "$services" | grep -qx jellyfin; then
  # Stop writes to Jellyfin's SQLite databases during the copy.
  running=$(docker compose ps --status running --services)
  if printf '%s\n' "$running" | grep -qx jellyfin; then
    trap 'docker compose start jellyfin' EXIT
    docker compose stop jellyfin
  fi
  docker compose run --rm --no-deps -T --entrypoint tar jellyfin -C /config -cf - . > "$dest/jellyfin.tar"
fi
echo "Backup saved to selfhost/$dest. Store a private copy off the server and back up your media separately."
