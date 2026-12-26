<h1 align="center">
  <img src="apps/web/src/assets/logos/logo-full.png" width="360" alt="HollyFilms">
</h1>

<p align="center">
  <strong>A self-hosted streaming app for your Jellyfin library</strong><br>
  Browse your movies and TV shows, watch together, and pick up where you left off on another device.
</p>

<p align="center">
  <a href="https://jellyfin.org/"><img height="18" src="https://img.shields.io/badge/Jellyfin-12-132335?style=flat-square&amp;logo=jellyfin&amp;logoColor=BA8DF1" alt="Jellyfin 12"></a>
  <a href="https://docs.docker.com/compose/"><img height="18" src="https://img.shields.io/badge/Docker-Compose-132335?style=flat-square&amp;logo=docker&amp;logoColor=52B7FA" alt="Docker Compose"></a>
  <a href="https://www.postgresql.org/"><img height="18" src="https://img.shields.io/badge/PostgreSQL-18-132335?style=flat-square&amp;logo=postgresql&amp;logoColor=88C7EE" alt="PostgreSQL 18"></a>
</p>

<p align="center">
  <a href="#quick-start"><strong>Quick start</strong></a> ·
  <a href="#features">Features</a> ·
  <a href="docs/self-hosting.md">Server guide</a> ·
  <a href="#updates-and-backups">Updates</a>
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
      Pick a chapter by its thumbnail, or resume on another device from the position Jellyfin saved.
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
      Browse related movies and member reviews. If a title is missing, request it through Seerr.
    </td>
  </tr>
</table>

- **Watch in two languages.** Display two subtitle tracks at once. Set the color, size, and timing for each. The player remembers your languages and styles for each account in that browser.
- **Watch together.** Start a SyncPlay session with other members, cast to a compatible receiver, or switch to picture-in-picture.
- **Manage access.** Review sign-up requests, choose which libraries each person can open, and manage playback and download permissions.
- **Take it with you.** Install HollyFilms on your home screen, choose English, French, or Simplified Chinese, and opt into notifications.

_Screenshots from a running HollyFilms instance. Posters, titles, and chapter images come from its library. Bring your own media._

## Features

[Jump to installation](#quick-start) · [Configure optional integrations](docs/self-hosting.md#optional-integrations)

Expand any section for details. The standard installation includes HollyFilms, PostgreSQL and a choice of a new or existing Jellyfin server. Google sign-in, TMDB, Seerr and Web Push are optional.

### Functional features

<details>
<summary><strong>Library and discovery</strong> · Home, search, filters and collections</summary>

- **Public preview.** Visitors see a rotating gallery drawn from up to 18 recent movies and shows, including their titles and posters. They can pause the animation before signing in.
- **Featured titles.** Browse up to 20 highlights with backdrops, logos, age ratings, genres and estimated finish times. Preview a theme video, local trailer or muted 15-second clip without changing watch progress. Hover over a supported card to preview it in place.
- **Personal shelves.** Resume unfinished titles, find recent additions and top-rated picks, or explore series, genres, decades, 4K titles, movies up to 90 minutes and features lasting at least two and a half hours. Themed rows include suspense, adventure and fantasy.
- **Search and filters.** Search across accessible libraries, browse movies or shows, filter by genre, decade, unwatched status or 4K, and sort by date added, title, rating or year.
- **Series and collections.** Browse seasons and episodes, find the next episode, explore a movie collection and play its titles in sequence.
- **Watch history.** Add or remove favorites, mark titles watched or unwatched and resume from the position Jellyfin saved on another device.

</details>

<details>
<summary><strong>Title pages</strong> · Editions, cast, chapters, reviews and availability</summary>

- **At a glance.** Compare release year, runtime, synopsis, genres, tags, age classification, audience and critic scores, including Rotten Tomatoes when supplied.
- **Before playback.** Check video resolution, editions, audio languages and subtitles. Open trailers and external references such as IMDb and TMDB when available.
- **Explore further.** Browse cast portraits, directors, writers and studios. Select a person to find other titles in your library, follow collection links or browse related recommendations.
- **Chapters.** Jump to a scene using its name, timestamp and preview image when the library provides them.
- **Member reviews.** Read paginated reviews, expand long comments, and publish, edit or delete your own review per title. Add an optional score out of 10 in half-point increments.
- **With TMDB.** For titles with a TMDB ID, get localized metadata and artwork, read public reviews and check JustWatch availability by country. Compare subscriptions, free and ad-supported options, rentals and purchases. HollyFilms remembers the selected country and links to the offers on TMDB.

</details>

<details>
<summary><strong>Video player</strong> · Controls, previews, quality and resume</summary>

- **Viewing controls.** Play, pause, adjust speed, switch between fit, crop and stretch, enter fullscreen or use picture-in-picture in supported browsers. The controls and pointer hide together during playback.
- **Sound.** Mute, drag the volume bar or use the mouse wheel over it. Hover feedback shows the level before you select it.
- **Seeking.** Jump back 10 seconds or forward 30, double-tap on touchscreens or scrub the timeline. See buffered progress and Jellyfin Trickplay thumbnails, with chapter images or timestamps as fallbacks.
- **Keyboard and media keys.** Press `?` for shortcuts. Use Space or K to play or pause, J and L to skip, arrows to seek or adjust volume, M to mute, F for fullscreen, C for captions and Page Up or Down for chapters. Disable single-key shortcuts if preferred. Supported devices also expose system media controls.
- **Streams.** Switch editions, audio tracks or bitrate during playback. Recover from stream failures with automatic fallback or retry at a lower bitrate.
- **Diagnostics.** Inspect the playback method, resolution, source bitrate, buffer and dropped frames.
- **Resume links.** Reload the player with the same position, pause state, source, audio and both subtitle selections. Back and Forward navigate between the library, search, title details and player. Each viewer needs access to the linked title.
- **Saved preferences.** Volume, mute, speed, picture fit, bitrate, autoplay, episode prompts, shortcut settings and subtitle choices persist per account in the current browser.

</details>

<details>
<summary><strong>Continuous playback</strong> · Queues, autoplay and segment skipping</summary>

- **Queue.** Pick an item, move to the previous or next title, shuffle, repeat one or repeat all. Custom queues stay out of shared playback links.
- **Autoplay.** Start the next episode immediately, wait for the countdown or cancel. Optionally ask whether to continue after three episodes.
- **Skip segments.** Skip intros, recaps, credits, previews and commercials when Jellyfin provides the corresponding markers.
- **Lyrics.** Follow synchronized lyrics on supported audio items when timed lyrics are available.

</details>

<details>
<summary><strong>Subtitles</strong> · Two languages, styling and timing correction</summary>

- **Bilingual viewing.** Select primary and secondary tracks independently, turn either off, and adjust each track’s color and size or restore its defaults where client rendering is available.
- **Language matching.** Reuse preferred languages across titles even when track numbers change. If a language is missing, the player falls back to Jellyfin’s primary default or leaves the secondary slot empty. Explicit links override the selection for that session.
- **Manual sync.** Move captions earlier or later in 200 ms steps or fine-tune by 100 ms. Search dialogue, align a line with speech, replay the passage, preview the result and save, reset or cancel.
- **Automatic sync.** Compare speech with text cues (including external SRT), ASS/SSA dialogue times or PGS display intervals without OCR. Preview and save a separate offset and drift correction for each language. Retry a failed track lookup, cancel an analysis or review warnings about weak matches and different cuts.
- **Across devices.** Saved timing corrections follow the member, media version, audio and subtitle track revision. Colors and sizes stay in the browser. Burned-in captions and remote playback limit local adjustments, and personal replay is unavailable during SyncPlay.

</details>

<details>
<summary><strong>Watch together</strong> · SyncPlay, casting and remote control</summary>

- **SyncPlay.** Create a named group, browse or join existing groups, copy an invitation link, see participants and leave the session. Coordinate play, pause, seeking and queue changes while accounting for buffering and clock differences.
- **Cast and AirPlay.** Send playback to a compatible receiver that can reach the server over HTTPS. Availability depends on the browser and device.
- **Jellyfin sessions.** Find controllable devices, transfer playback at the current position, play, pause, seek and adjust volume remotely. Disconnect and resume locally. Compatible sessions can receive transport, track, sound and fullscreen commands.

</details>

<details>
<summary><strong>Requests</strong> · Missing movies, seasons and subtitles</summary>

- **Movies and TV with Seerr.** Search beyond the library, request a movie or selected seasons and see what is already available or requested. Members can track their own requests and cancel pending ones.
- **Progress.** Follow approval, processing, rejection, failure and partial or full availability. The visible list refreshes automatically and shows download progress, byte counts and estimated time remaining when the service reports them.
- **Seerr administration.** Review the requester, service status, quality profile and destination folder. Approve, decline or retry eligible requests. Matching by Jellyfin ID preserves individual quotas and approval rules.
- **Subtitle requests.** Request a missing language for a movie, episode or specific version from its details or the player. Follow the decision and load newly indexed tracks without restarting the video.
- **Subtitle administration.** Search configured Jellyfin providers by language, compare author, rating, format, download count, match quality and flags for forced, hearing-impaired or machine-translated subtitles. Decline the request or download a result and verify that Jellyfin indexed it. The bundled media folders are read-only, so configure a writable subtitle destination in Jellyfin.

</details>

<details>
<summary><strong>Profiles and notifications</strong> · Sign-in, account settings and inbox</summary>

- **Access.** Sign in with an existing Jellyfin account or request an account with a password or Google when enabled. Sessions are checked on return and signing out clears other tabs on the same origin.
- **Profile.** View your account details, upload a JPEG or PNG avatar up to 2 MB, or remove it to restore the default photo. Change your password or remove it if permitted. Google manages passwords for Google accounts.
- **Inbox.** See unread counts, browse earlier messages, mark notifications as read and follow links to media and subtitle request decisions.
- **Web Push.** On supported devices, opt in, send a test notification or unsubscribe independently. The inbox works without push delivery.

</details>

<details>
<summary><strong>Accessibility and devices</strong> · Languages, touch, motion and installation</summary>

- **Languages.** Use browser language detection or choose English, French or Simplified Chinese. Localized titles, descriptions, posters, logos, backdrops and thumbnails fall back to library data.
- **Navigation.** Use responsive layouts, touch controls, keyboard navigation, skip links, labeled controls and dialogs that restore focus on close.
- **Motion and data use.** Choose cinema or lightweight mode for each account in the browser. Pause previews, replay the opening animation or use reduced motion. Data saver suppresses video previews.
- **Installable web app.** Launch HollyFilms from your desktop or home screen. An offline page lets you retry after an interruption. Library access and streaming require a connection.

</details>

<details>
<summary><strong>Administrator controls</strong> · Approvals, accounts and Jellyfin permissions</summary>

- **Dashboard.** Check the Jellyfin connection, server version and setup status. See pending counts for registrations, media and subtitle requests.
- **Registration queue.** Review pending requests, approve or decline them, retry failed setup and reconsider a declined request. Set a new password when reversing a password rejection because the original hash was deleted. Google requests only need approval.
- **User management.** Search and filter accounts, create or rename users, manage administrator roles, reset eligible passwords, suspend, restore or delete accounts. Hiding a user from the Jellyfin picker leaves sign-in enabled.
- **Access policies.** Choose libraries, devices, channels, allowed hours, remote access, concurrent sessions, failed sign-in limits, authentication and password reset providers, and access to user preferences.
- **Parental controls.** Set age limits, restrict unrated content and allow or block tags.
- **Playback policies.** Control playback, remote bitrate, remuxing, audio and video transcoding, forced remote transcoding, remote control and SyncPlay participation.
- **Content permissions.** Manage download rights, deletion by folder, collection management, subtitle and lyrics management, public sharing and Jellyfin Live TV access and recording rights. These settings govern permissions on the Jellyfin server.

</details>

### Technical features

<details>
<summary><strong>Web application</strong> · Rendering, caching and performance</summary>

- **Frontend.** React 19 and TypeScript run as a Vite-built single-page app. Tailwind CSS, shadcn/ui, Base UI and Lucide provide styling, controls and icons. Motion for React and React Bits handle transitions and projector effects.
- **Large libraries.** TanStack Query scopes cached data to the session. Debounced search, request cancellation, server pagination, progressive loading and TanStack Virtual limit work on large grids.
- **Artwork.** Authenticated image requests use headers and temporary Blob URLs. Cached images appear while higher resolutions load, with shared transitions between cards, details and the player. The public showcase caches a limited selection separately.
- **Resource use.** Previews stop when offscreen, behind the player or in a hidden tab. The landing page has a static fallback without WebGL. Performance diagnostics expose frame rate, frame times, blocking and slow interactions.
- **Progressive web app.** A manifest and service worker support installation, versioned static assets, Web Push and offline recovery. Private catalogue responses and video streams stay outside the offline cache.

</details>

<details>
<summary><strong>Streaming engine</strong> · Jellyfin SDK, HLS, WebSockets and subtitles</summary>

- **Playback negotiation.** The Jellyfin SDK reports device capabilities and requests direct play, remuxing or server transcoding. HTML video uses native playback or loads hls.js with a web worker as needed.
- **Session lifecycle.** The player reports playback start, progress and stop, preserves position through stream changes and releases old streams. WebSockets carry session commands and SyncPlay events. The Media Session API connects browser and system controls.
- **Timeline images.** The player fetches authenticated Trickplay sheets on demand and caches up to three while open. Generation must be enabled in the Jellyfin library.
- **Subtitle formats.** Text tracks use WebVTT, including SRT converted by Jellyfin. The player downloads WebVTT separately so playback and seeking can continue while Jellyfin extracts captions. JASSUB renders styled ASS/SSA and libbitsub handles supported bitmap tracks. Bilingual or customized text can use WebVTT. Browser support and server capabilities determine whether a track needs burn-in.
- **Audio analysis.** The API image includes the analysis engine, which operators can disable with `SUBTITLE_SYNC_ENABLED=false`. FFmpeg, Python, ffsubsync and WebRTC voice detection estimate timing offsets and drift through a temporary local relay for authorized byte ranges. Jobs have concurrency limits, timeouts and cancellation. Accepted corrections leave the original files untouched.

</details>

<details>
<summary><strong>API and storage</strong> · Identity, permissions and data ownership</summary>

- **Backend.** Node.js 24 and Fastify 5 provide the HTTP API, configuration checks, request validation, rate limiting and health checks. Shared TypeScript contracts and Jellyfin SDK helpers connect the web and API workspaces.
- **Authorization.** The API verifies Jellyfin sessions, administrator status, media access and ownership for protected operations. Navigation links omit session tokens. Playback URLs can carry credentials and should be kept private.
- **Identity.** Pending password registrations use Argon2 hashes. Optional Google sign-in uses OpenID Connect, PKCE, expiring single-use flows and encrypted credentials for linked Jellyfin accounts. Service keys stay on the server.
- **Persistence.** Prisma 7 manages PostgreSQL migrations. HollyFilms stores registrations, identity links, reviews, subtitle requests and corrections, notifications and push subscriptions. Jellyfin owns users, media, playback progress, watch status and favorites.
- **Concurrent operations.** Database constraints, advisory locks and revision checks guard against duplicate operations and conflicting changes. Push workers claim deliveries across replicas, retry temporary failures and prune expired subscriptions.

</details>

<details>
<summary><strong>Hosting and operations</strong> · Docker, HTTPS, updates and recovery</summary>

- **Installer.** Docker Compose builds from source, creates PostgreSQL 18, runs migrations and checks service health. Connect an existing Jellyfin 12 server or initialize a new one with an administrator and movie and TV libraries.
- **Containers.** Named volumes persist data. The API and web containers run without root privileges, with read-only filesystems and temporary writable mounts. Restart policies and health checks support unattended operation.
- **Networking.** NGINX serves the frontend and routes `/api` and `/jellyfin` on one origin. It supports browser history fallback, HTTP byte ranges and WebSocket upgrades. Choose loopback access, an SSH tunnel, Caddy with automatic HTTPS or an existing reverse proxy.
- **External services.** Configure Google, TMDB, Web Push and Seerr independently. Seerr can use separately configured services such as Radarr and Sonarr. Operators configure download services and subtitle providers separately.
- **Maintenance.** Reuse configuration and data during updates. The backup script captures the installation revision, secrets, database and bundled Jellyfin configuration. Back up media and any external Jellyfin server separately. See the [restore instructions](docs/self-hosting.md#restore-a-backup).

</details>

<details>
<summary><strong>Development and delivery</strong> · Workspaces, tests and cluster deployment</summary>

- **Local development.** Corepack and Yarn 4 manage the web, API, shared and infrastructure workspaces with one lockfile. Local Compose runs Jellyfin and PostgreSQL 17 alongside Vite and Fastify with automatic reloads.
- **Verification.** TypeScript builds, Oxlint, Prettier, Node tests and Storybook cover code and UI states. Integration tests use Playwright, Chrome and isolated Docker fixtures to exercise account setup, playback with synthetic media, migrations, proxying, byte ranges and WebSockets.
- **NVIDIA transcoding on Kubernetes.** Jellyfin can reserve one GPU for HEVC Main 10 decoding, HDR-to-SDR tone mapping and H.264 encoding. Follow the [driver setup and video test](apps/infrastructure/NVIDIA.md) before enabling `jellyfin_nvidia_enabled`. CPU mode remains the default.
- **Cluster email.** The API can read the [shared SMTP settings](apps/infrastructure/README.md#shared-smtp-relay). The web client receives no mail settings.
- **Maintainer deployment.** The separate cluster setup uses Docker Buildx, GitHub Container Registry, Terraform, Kubernetes, NGINX and cert-manager. It supports pinned image digests, database migrations, readiness checks and rolling updates. Home installations only need the Compose setup.

[Architecture and data flows](docs/architecture.md) · [Development and testing](docs/development.md) · [Cluster infrastructure](apps/infrastructure/README.md)

</details>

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

- **New Jellyfin.** Sign in as `HollyAdmin` with the password you chose. Put movies in `HollyFilmsV3/media/films` and shows in `HollyFilmsV3/media/series`, or [mount existing folders](docs/self-hosting.md#mount-existing-media-folders).
- **Existing Jellyfin.** Sign in with your usual account and keep adding media on your existing server.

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
