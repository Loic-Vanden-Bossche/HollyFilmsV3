<h1 align="center">
  <img src="apps/web/src/assets/logos/logo-full.png" width="360" alt="HollyFilms">
</h1>

<p align="center">
  <strong>A self-hosted streaming app for your Jellyfin library</strong><br>
  Browse your movies and TV shows, watch together, and pick up where you left off on another device.
</p>

<p align="center">
  <a href="https://jellyfin.org/"><img src="https://img.shields.io/badge/Jellyfin-12-132335?style=flat-square&amp;logo=jellyfin&amp;logoColor=BA8DF1" alt="Jellyfin 12"></a>
  <a href="https://docs.docker.com/compose/"><img src="https://img.shields.io/badge/Docker-Compose-132335?style=flat-square&amp;logo=docker&amp;logoColor=52B7FA" alt="Docker Compose"></a>
  <a href="https://www.postgresql.org/"><img src="https://img.shields.io/badge/PostgreSQL-18-132335?style=flat-square&amp;logo=postgresql&amp;logoColor=88C7EE" alt="PostgreSQL 18"></a>
</p>

<p align="center">
  <a href="#quick-start"><strong>Install HollyFilms</strong></a> &nbsp;·&nbsp;
  <a href="#product-tour">Product tour</a> &nbsp;·&nbsp;
  <a href="docs/self-hosting.md">Server guide</a> &nbsp;·&nbsp;
  <a href="#updates-and-backups">Updates and backups</a>
</p>

![HollyFilms welcome screen with a preview of recent additions to the library](docs/screenshots/landing.jpg)

## Product tour

HollyFilms runs on your server and plays in a browser. Connect an existing Jellyfin 12 server to keep your libraries, users, and watch history, or let the installer set up a new one.

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/movie.jpg"><img src="docs/screenshots/movie.jpg" width="100%" alt="Avatar with 4K quality, audio tracks, subtitles, and a trailer"></a>
      <h3>Choose what to watch</h3>
      Check the runtime, ratings, available editions, audio languages, and subtitles before you press play.
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/chapters.jpg"><img src="docs/screenshots/chapters.jpg" width="100%" alt="Chapter thumbnails and timestamps from Howl’s Moving Castle"></a>
      <h3>Jump back into a scene</h3>
      Recognize a moment from a chapter preview and jump straight to it. Jellyfin saves your position so you can resume on another device.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/cast.jpg"><img src="docs/screenshots/cast.jpg" width="100%" alt="Cast portraits and production credits for Return of the Jedi"></a>
      <h3>Follow the cast</h3>
      Recognize a familiar face? Open a cast member’s profile to find more of their work in your library.
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/discover.jpg"><img src="docs/screenshots/discover.jpg" width="100%" alt="More like this recommendations showing related Star Wars movies"></a>
      <h3>Plan the next movie night</h3>
      Explore collections and related titles, save favorites, or read reviews from other members. Connect Seerr to request a missing movie or show.
    </td>
  </tr>
</table>

- **Watch in two languages.** Display two subtitle tracks at once. Set the color, size, and timing for each. The player remembers your languages and styles for each account in that browser.
- **Watch together.** Start a SyncPlay session with other members, cast to a compatible receiver, or switch to picture-in-picture.
- **Manage access.** Review sign-up requests, choose which libraries each person can open, and manage playback and download permissions.
- **Take it with you.** Install HollyFilms on your home screen, choose English, French, or Simplified Chinese, and opt into notifications.

_Screenshots from a running HollyFilms instance. Posters, titles, and chapter images come from its library. Bring your own media._

## Quick start

On a Linux server with **Git** and **[Docker with Compose v2.20 or newer](https://docs.docker.com/engine/install/)**, run these commands as a user who can run `docker info`.

```sh
git clone https://github.com/Loic-Vanden-Bossche/HollyFilmsV3.git
cd HollyFilmsV3/selfhost
sh install.sh
```

**1. Choose your Jellyfin server.**

- **Starting fresh?** Press **Enter** at the Jellyfin URL prompt. Choose and confirm a password of at least 12 characters for `HollyAdmin`.
- **Already using Jellyfin 12?** Enter a URL that Docker can reach, such as `http://192.168.1.20:8096`. In Jellyfin, open **Dashboard → API Keys**, create a key named `HollyFilms`, and paste it into the terminal. The installer checks the key and leaves your accounts and libraries in place.

**2. Choose where to open HollyFilms.**

- **Local access.** Press **Enter** at the domain prompt. Open [localhost:8080](http://localhost:8080) on the Docker host. For a remote server, use the [SSH tunnel below](#remote-access-without-a-domain).
- **Public HTTPS.** Point your domain at the server and make TCP ports 80 and 443 available. Enter the domain name alone, for example `films.example.org`. Caddy handles certificates and renewals. [Already running a reverse proxy?](docs/self-hosting.md#use-an-existing-reverse-proxy)

> [!IMPORTANT]
> On a public site, visitors can see the titles and posters of up to 18 recent additions before signing in. The site also proxies the Jellyfin API at `/jellyfin`. Keep the site local or restrict access to your private network if your catalogue is private.

**3. Sign in and add your media.**

The first build can take several minutes. Docker builds the web app and API from source, creates PostgreSQL, and runs migrations. You don’t need Node.js or a GitHub account.

| Setup             | First sign-in                           | Where to add videos                                                                                                                                                        |
| ----------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New Jellyfin      | `HollyAdmin` and the password you chose | `HollyFilmsV3/media/films` for movies and `HollyFilmsV3/media/series` for shows. You can also [mount existing folders](docs/self-hosting.md#mount-existing-media-folders). |
| Existing Jellyfin | Your usual Jellyfin account             | Keep managing media on your existing server.                                                                                                                               |

To invite someone, ask them to select **Create an account**. As an administrator, open `/admin` → **Users → Sign-up requests**. Newly approved accounts have access to all libraries by default. Review permissions before sharing access.

### Remote access without a domain

Run this on **your computer**, replacing `user@server` with your SSH destination. Keep the terminal open while you browse.

```sh
ssh -N -L 8080:127.0.0.1:8080 -L 8096:127.0.0.1:8096 user@server
```

Open [HollyFilms](http://localhost:8080) or the [bundled Jellyfin dashboard](http://localhost:8096). If you already run Jellyfin elsewhere, omit the second `-L` option and its address.

## Updates and backups

Run these commands from **`HollyFilmsV3/selfhost`**. The Compose file in the repository root is for development.

```sh
sh backup.sh && git pull --ff-only && sh install.sh
```

The installer reuses `selfhost/.env` and your existing volumes. Backups include secrets, PostgreSQL, and the bundled Jellyfin configuration. The backup briefly stops the bundled Jellyfin server. Keep a private copy off the server and **back up your videos separately**. Avoid `docker compose down -v` because it deletes data volumes.

| Task                             | Command                                    |
| -------------------------------- | ------------------------------------------ |
| Check services                   | `docker compose ps`                        |
| Read recent logs                 | `docker compose logs --tail=80 api web db` |
| Stop the instance                | `docker compose stop`                      |
| Start or apply changes to `.env` | `docker compose up -d --wait`              |
| Back up without updating         | `sh backup.sh`                             |

## Troubleshooting

| Symptom                             | First thing to check                                                                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Docker cannot reach Jellyfin        | Use the server’s LAN address or DNS name without `/web`. Inside a container, `localhost` points to that container.                          |
| The site only opens on the server   | Local mode listens on loopback. Use the [SSH tunnel](#remote-access-without-a-domain) or [enable HTTPS](docs/self-hosting.md#enable-https). |
| A port is busy                      | On a fresh install, try `WEB_PORT=8081 JELLYFIN_PORT=8097 sh install.sh`.                                                                   |
| Sign-in fails after a domain change | Match `PUBLIC_ORIGIN` in `selfhost/.env` to the browser’s exact origin and apply the configuration.                                         |
| The library is empty                | Check the media paths and permissions, then scan your libraries in Jellyfin.                                                                |

## Documentation

[Self-hosting guide](docs/self-hosting.md) · [Restore a backup](docs/self-hosting.md#restore-a-backup) · [Google, Web Push, TMDB and Seerr](docs/self-hosting.md#optional-integrations) · [Development and testing](docs/development.md) · [Architecture](docs/architecture.md)
