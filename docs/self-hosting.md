# Self-hosting HollyFilms

For a first installation, follow the [quick start](../README.md#quick-start). Run all commands in this guide from `HollyFilmsV3/selfhost`. Use Docker Compose v2.20 or newer. The installer has been tested with Linux containers on x86-64.

[Storage](#where-your-data-lives) · [Manual setup](#manual-setup-with-an-existing-jellyfin-server) · [HTTPS](#enable-https) · [Integrations](#optional-integrations) · [Backups](#back-up-your-instance) · [Diagnostics](#diagnostics)

## Where your data lives

| Location                                | Contents                                                                                                                              |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `selfhost/.env`                         | Private file created by the installer. Holds Jellyfin credentials, the PostgreSQL password, the public URL, and integration settings. |
| `database` volume                       | PostgreSQL 18, including registrations, reviews, and notifications.                                                                   |
| `jellyfin_config` volume                | Bundled Jellyfin accounts, library definitions, watch history, and metadata. The cache uses a separate volume.                        |
| `../media/films` and `../media/series`  | Movies and TV shows mounted read-only in the bundled Jellyfin container.                                                              |
| `caddy_data` and `caddy_config` volumes | Certificates and Caddy state when automatic HTTPS is enabled.                                                                         |
| Browser                                 | Session and playback preferences, scoped to the site and user.                                                                        |

Keep `.env` with its matching database backup. Changing `POSTGRES_PASSWORD` in the file does not change the password of an existing database. To validate the configuration, use `docker compose config --quiet`. The full output of `docker compose config` contains secrets.

The default Compose project name is `hollyfilms`. For multiple instances, use separate directories, ports, and `COMPOSE_PROJECT_NAME` values from the first launch. Keep the same project name for subsequent commands so Docker finds the same volumes. Only one proxy can listen on the same address and ports 80 and 443.

## Mount existing media folders

For the bundled Jellyfin server, set the absolute paths on the Docker host in `.env`. If these folders are on a NAS, mount the share on the server before starting the containers.

```dotenv
MOVIES_DIR=/srv/media/movies
SERIES_DIR=/srv/media/shows
```

Run `docker compose up -d --wait` and scan the libraries in the Jellyfin dashboard. Jellyfin still sees `/media/films` and `/media/series` inside the container. Your files stay on the original storage. Because both mounts are read-only, features that write alongside a video, such as some subtitle downloads, need a separate writable location configured in Jellyfin.

If you connected an existing Jellyfin server, manage its media folders and backups there.

## Manual setup with an existing Jellyfin server

Use this option if you want to prepare the configuration yourself. Start in a fresh checkout without a `selfhost/.env` file.

```sh
umask 077
cp .env.example .env
openssl rand -hex 32
```

Copy the generated value into `POSTGRES_PASSWORD`. Set `JELLYFIN_URL` and `JELLYFIN_API_KEY` in `.env`. Finish the initial Jellyfin setup wizard and create a dedicated API key under **Dashboard → API Keys**. See the [complete configuration example](../selfhost/.env.example).

- Use an HTTP or HTTPS origin without a path or embedded credentials, such as `http://192.168.1.20:8096`. The containers must be able to reach it without an intermediate sign-in page.
- On the same host, try `http://host.docker.internal:8096` if Jellyfin listens on an interface Docker can reach. If Jellyfin only listens on Linux loopback, use a private interface reachable from Docker and restrict access to the required network.
- For HTTPS connections to Jellyfin, use a certificate trusted by the containers. The proxy validates the certificate.

```sh
docker compose build api web
docker compose run --rm --no-deps -T api node --input-type=module - check < setup.mjs
docker compose up -d --wait
```

The check verifies the Jellyfin version and API key. The API waits for PostgreSQL, applies pending migrations, and starts Fastify. The web and API containers share a network namespace. NGINX forwards `/api` to `127.0.0.1:3000` and `/jellyfin` to the media server. PostgreSQL and port 3000 stay internal.

## Enable HTTPS

Point a public DNS name at the server, make TCP ports 80 and 443 available, and update the following values in `.env`. If you have an IPv6 DNS record, check that it routes to the same server.

```dotenv
DOMAIN=films.example.org
PUBLIC_ORIGIN=https://films.example.org
COMPOSE_PROFILES=jellyfin,https
```

For an external Jellyfin server, use `COMPOSE_PROFILES=https`. Run `docker compose up -d --wait` and check `docker compose logs --tail=50 caddy`. Certificate issuance can take a few moments. The bundled Jellyfin dashboard remains available locally or via an [SSH tunnel](../README.md#remote-access-without-a-domain).

The public landing page displays recent titles and artwork before sign-in. Use a private network or local access if these should remain private.

## Use an existing reverse proxy

Choose local access during installation. Set `PUBLIC_ORIGIN` in `.env` to the exact HTTPS origin without a path. Keep the `jellyfin` profile if you use the bundled server. Leave `https` disabled. When switching away from bundled Caddy, stop it first with `docker compose --profile https stop caddy`.

On the same host, forward the whole domain to `127.0.0.1:8080`. Here is a Caddyfile example. Match the port to `WEB_PORT`.

```caddy
films.example.org {
    reverse_proxy 127.0.0.1:8080
}
```

If the proxy runs in Docker, connect it to the HollyFilms Compose network and target `api:8080`. The web server shares the API container’s network interface. Keep internal service ports off the public network.

Use a dedicated domain at the site root. Have your proxy replace client-supplied forwarding headers, forward the HTTPS scheme, support WebSockets and HTTP Range requests, and stream video without buffering. Avoid logging video query strings because they may contain session tokens. The API accepts HTTP on loopback and requires HTTPS for other origins.

Apply changes with `docker compose up -d --wait`. Test sign-in, video resume, and seeking. After an origin change, sign in again and re-enable notifications in each browser.

## Optional integrations

Set these variables in `selfhost/.env`. Leave unused groups blank. Apply changes with `docker compose up -d --wait`.

| Feature              | Configuration                                                                                                                                                                                                                                                                                                               |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Google sign-in       | Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_PASSWORD_KEY`. Generate the encryption key once with `openssl rand -base64 32`. Register the exact callback, such as `https://films.example.org/api/auth/google/callback`. Back up the key with the database. [Account behavior](development.md#google-sign-in) |
| Web Push             | Set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT`, such as `mailto:admin@example.org`. Keep the same pair across updates. [Install on a phone](development.md#install-the-web-app-and-enable-notifications)                                                                                                  |
| Movie and TV details | Set `TMDB_API_TOKEN` to the TMDB API Read Access Token. [Metadata and reviews](development.md#media-details-and-reviews)                                                                                                                                                                                                    |
| Media requests       | Set `SEERR_URL` and `SEERR_API_KEY` for your Seerr instance. [Request workflow](development.md#requests-and-subtitle-tools)                                                                                                                                                                                                 |
| Subtitle alignment   | The API image includes the analysis engine. Set `SUBTITLE_SYNC_ENABLED=false` to disable it.                                                                                                                                                                                                                                |

To generate VAPID keys in the running API container, use a private terminal.

```sh
docker compose exec -T api node --input-type=module -e "import {generateVAPIDKeys} from 'web-push'; console.log(generateVAPIDKeys())"
```

## Back up your instance

Run `sh backup.sh` while the services are running. The script creates a dated folder under `selfhost/backups/`. It checks the table of contents of the PostgreSQL dump and briefly stops bundled Jellyfin to archive its configuration.

Copy the entire directory, **including the hidden `.env` file**, to private storage off the host. Back up video files and external Jellyfin servers separately. Caddy can issue fresh certificates on a new host.

## Restore a backup

Use a **fresh clone and empty volumes**. Skip the installer. Put the backup on the new host, restore the media mounts, and check the domain settings before starting the services. From the new clone’s `selfhost` directory, replace the example backup path and run the following commands. Stop if any command fails.

```sh
BACKUP=/path/to/your/backup
git checkout "$(cat "$BACKUP/revision")"
install -m 600 "$BACKUP/.env" .env
docker compose up -d --wait db
docker compose exec -T db pg_restore -U hollyfilms -d hollyfilms --no-owner --exit-on-error < "$BACKUP/database.dump"
if [ -f "$BACKUP/jellyfin.tar" ]; then
  docker compose run --rm --no-deps -T --entrypoint tar jellyfin -C /config -xf - < "$BACKUP/jellyfin.tar"
fi
docker compose up -d --build --wait
```

Check sign-in, library access, and playback. Return to the `master` branch with `git switch master` before the next update. To roll back a migration, restore the matching revision, configuration, and database from the same pre-update backup.

## Diagnostics

```sh
docker compose ps
docker compose logs --tail=80 api web db
curl -fsS http://127.0.0.1:8080/api/health
curl -fsS http://127.0.0.1:8080/jellyfin/System/Info/Public
curl -fsS http://127.0.0.1:8080/api/showcase
```

Adjust the port if you changed `WEB_PORT`. These requests check the API and PostgreSQL, connectivity to Jellyfin, and catalogue access with the server key. An empty list is normal on a new server.

- **Revoked key.** Create a new key in Jellyfin, replace `JELLYFIN_API_KEY` in `.env`, and run `docker compose up -d --wait`.
- **Interrupted installation.** If `.env` exists, rerun `sh install.sh`. If Jellyfin has already been initialized and the file is missing, retrieve its API key from the local dashboard. Use [manual setup](#manual-setup-with-an-existing-jellyfin-server) with `COMPOSE_PROFILES=jellyfin` and `JELLYFIN_URL=http://jellyfin:8096`. Recover the original database password from your backup if the database already exists.
- **Failed migration.** Check the API and database logs, free space, and original credentials. Keep the volumes intact.
- **Stopping safely.** `docker compose down` preserves named volumes. Restart with `docker compose up -d --wait`.
