# HollyFilms development guide

For a personal server, use the [three-command installer](../README.md#quick-start). This guide covers the development environment, application behavior, and tests. The [architecture guide](architecture.md) maps the services, user journeys, and data ownership.

## Workspaces

| Directory             | Package                      | Responsibilities                                               |
| --------------------- | ---------------------------- | -------------------------------------------------------------- |
| `apps/web`            | `@hollyfilms/web`            | React, Vite, TypeScript, Storybook, and shadcn/ui              |
| `apps/api`            | `@hollyfilms/api`            | Fastify, the Prisma schema, and migrations                     |
| `apps/shared`         | `@hollyfilms/shared`         | Shared contracts and Jellyfin SDK helpers                      |
| `apps/infrastructure` | `@hollyfilms/infrastructure` | Terraform, production containers, and CHBRX deployment scripts |

Use Node.js 24 and the Yarn version pinned in `package.json`. Run commands from the repository root through Corepack. Each workspace declares its own dependencies, for example `corepack yarn workspace @hollyfilms/web add <package>`. Commit changes to the single root `yarn.lock`.

## Local development

1. Install Node.js 24, Corepack, and Docker Compose.
2. For a new local Jellyfin server, run `docker compose up -d --wait jellyfin`. Complete the [Jellyfin setup wizard](http://127.0.0.1:8096) and create an API key in the dashboard.
3. Copy [`.env.example`](../.env.example) to `.env` in the repository root. Set `JELLYFIN_API_KEY` and check `DATABASE_URL`. Both are required at API startup.

```sh
corepack enable
corepack yarn install --immutable
corepack yarn dev
```

Open [HollyFilms](http://localhost:5173) and sign in with a Jellyfin account. The browser remembers the session and verifies the token on the next visit. Signing out clears the stored session across tabs on the same origin.

The root Compose file starts Jellyfin and PostgreSQL. Vite and Fastify run locally with automatic reloads and separate log prefixes. The API applies migrations and generates the Prisma client before starting. Use `corepack yarn dev:web` or `corepack yarn dev:api` to run one process when its dependencies are already available.

Put local test videos in `media` at the repository root and select `/media` in Jellyfin. Named volumes hold configuration and cache. If you previously ran the development API inside Compose, change the database host from `postgres` to `127.0.0.1` in `DATABASE_URL`. Check for obsolete `api` and `migrate` containers before using `docker compose up -d --wait --remove-orphans` on that development project.

## Networking and migrations

- The browser talks to `/api` and `/jellyfin` on the same origin. Vite proxies these paths to `HOLLYFILMS_API_URL` and `JELLYFIN_URL`. Fastify defaults to `127.0.0.1:3000` and also uses `JELLYFIN_URL`. If you change the API port, update both `PORT` and `HOLLYFILMS_API_URL`.
- To use a remote library, set `JELLYFIN_URL` to an accessible Jellyfin API endpoint and supply the matching server key. Authorized CHBRX developers can use `https://hollyfilms.chbrx.com/jellyfin` locally. The separate `jellyfin.chbrx.com` administration site requires Google sign-in.
- Serve `apps/web/dist` with an `index.html` fallback for routes such as `/app` and `/admin`. Preserve the `/api` prefix when proxying to Fastify and remove `/jellyfin` when forwarding to Jellyfin. Configure `TRUST_PROXY` with the trusted proxy address or subnet to apply per-client rate limits.
- Development PostgreSQL listens on `127.0.0.1:5432`. Keep `POSTGRES_PORT` and `DATABASE_URL` in sync. Set a strong database password before initializing a new deployment and URL-encode it in the connection string. Changing an existing password also requires updating the PostgreSQL role.
- After editing the schema, run `corepack yarn db:migrate --name describe_the_change` on a development database, then `corepack yarn db:generate`. Commit the schema and generated SQL migration. Apply existing migrations with `corepack yarn db:deploy` before starting a deployed API.

## Install the web app and enable notifications

Open HollyFilms over HTTPS or on localhost. Install the app from your profile. On iPhone or iPad, use Safari’s **Share → Add to Home Screen**, then open the installed app to enable notifications. [Web Push on iOS and iPadOS](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)

The account menu shows unread messages. Media and subtitle request decisions remain available in the inbox even when system notifications are disabled. Each device can subscribe, send a test notification, or unsubscribe from the profile page. An offline page lets you retry after a network interruption. The private library and video streams require a connection.

Generate one VAPID key pair per installation on a trusted machine.

```sh
corepack yarn workspace @hollyfilms/api exec web-push generate-vapid-keys --json
```

Set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and a `VAPID_SUBJECT` contact such as `mailto:admin@example.org` in the API environment. Restart the API. Keep the same pair across updates to preserve subscriptions. The Terraform deployment uses `web_push`. The private key stays on the server.

## Library and navigation

`HomePage` renders the library. `HomeScreen` fetches data through TanStack Query. After session verification, `/app` shows up to 20 featured titles, continue watching, recent additions, and paginated server-side search. The SDK uses the signed-in user’s ID and token. Artwork requests authenticate via headers, and components revoke their Blob URLs when unmounted.

The carousel supports transparent logos up to 1,600 pixels wide and backdrops up to 3,840 pixels wide. Text titles stand in for missing logos. Metadata includes ratings, age classifications, genres, and estimated finish times.

- Featured titles prefer Jellyfin theme videos and local trailers. A compatible movie or episode can fall back to a muted 15-second clip, starting at the resume point when available. Previews keep subtitles off and leave watch progress intact. Titles without playable previews retain their backdrop and logo. The trailer button on the detail page opens external trailers, including YouTube.
- Profile performance preferences are local to the account and browser. The default cinema mode enables motion and previews. Lightweight mode uses still images and reduces motion.
- Rotation lasts 10 seconds for a still, 15 for a clip, and 30 for a trailer. Hover and focus suspend rotation. Pause also stops playback. Data saver blocks previews. The preview unmounts when the carousel leaves the viewport, the tab becomes hidden, details open, or playback starts. Reduced motion disables previews and automatic rotation.
- The opening animation takes about 1.2 seconds. It introduces the HollyFilms mark and projector beam, then reveals the title and shelves without blocking scroll. Replay it from the footer. Searching does not restart it.
- Library routes are `/app`, `/app/favorites`, `/app/movies`, `/app/series`, and `/app/collections`. Jellyfin sorts by `title`, `rating`, or `year`. The `collection` parameter identifies the open collection. Media grids are virtualized and paginated. Collections load 24 items at a time.
- `LibraryTransition` coordinates transitions and `LibraryView` reveals content in stages. Rapid navigation lands on the last selected destination. Reduced motion uses short fades.

The URL path selects the page. Legacy `?view=movies` and `?view=series` links still work. Search, details, and playback use `q`, `media`, and `play`. The player replaces the current history entry with time in seconds (`t`), pause state (`paused=1`), source, audio, and subtitle choices (`source`, `audio`, `sub`, `sub2`).

Reload restores playback. Back and Forward move between pages, details, and playback without one entry per second. Closing the player restores the originating detail page. The current Jellyfin session checks access to each ID. Navigation URLs contain no session token. Missing titles offer a retry or a return to the catalogue. When autoplay is blocked, the play button stays available. Custom queues and scroll positions stay out of the URL.

## Video player

Media cards display the best available video resolution, including cropped films, plus critic scores, audio languages, editions, and watch status when available. Local SVG flags have text labels, with language codes as a fallback. Subtitle languages are separate. Edition names come from recognized labels or a `{edition-…}` marker without exposing the filename.

Favorite and watched controls appear on hover and keyboard focus. Touch devices show them continuously. The SDK saves changes for the current member and updates cards and the carousel together. Changing watched status refreshes continue watching.

`MediaArtwork` and `ArtworkHeroProvider` identify the same server image by its tag across resolutions. Shared transitions run from home or a detail view into the player. A Motion layer crosses native dialogs without changing focus, and the first video frame can appear before the transition ends. Cached artwork provides a preview during high-resolution loading. Normal playback remains available with reduced motion, no visible source, or no Popover support.

The React player lives in `apps/web/src/PlaybackPlayer.tsx` and `apps/web/src/playback`. The Jellyfin SDK negotiates direct play, remuxing, or transcoding. The player loads HLS and subtitle engines as needed. Vite bundles the workers and WebAssembly modules. Controls include track selection, chapters, media segments, and the play queue.

Subtitle languages, disabled state, and each track’s color and size persist per account in the browser. The player matches languages across titles independently of stream numbers. It uses Jellyfin’s default if the primary language is unavailable and omits an unavailable secondary track. Explicit playback links take precedence without overwriting saved preferences.

The `/jellyfin` proxy must forward HTTP Range requests and WebSockets. Stream URLs can contain the user token. Cast and AirPlay receivers need an HTTPS URL they can reach.

For timeline previews, enable Trickplay extraction in each video library, including extraction during scans for future additions. Run Jellyfin’s Trickplay generation task for existing media. The initial job may take time. Chapter images provide a fallback. Otherwise the player shows the timestamp and an unavailable-preview message. It fetches images with the user authorization header and caches up to three sheets until the player closes. Closing saves progress in the background.

## Registrations and administration

The public page lives at `/` and the member library at `/app`. The landing page uses Motion, `use-landing-motion.ts`, and the lazy-loaded React Bits Light Rays effect in `ProjectorBackdrop`. Pause, open forms, and hidden tabs suspend animation. The non-interactive poster gallery uses server titles. Resources are released on unmount.

`GET /api/showcase` returns up to 18 recent Jellyfin movies and series with title, year, and poster. Results are cached for one minute. The poster proxy serves only items from that selection. Empty libraries display a preparation message. Run `corepack yarn workspace @hollyfilms/api node --test tests/showcase.test.ts` to check filtering.

A Jellyfin administrator can review requests at [local administration](http://localhost:5173/admin). Approved accounts initially have access to all libraries. Password accounts activate on first sign-in with the chosen password.

To reconsider a declined request, open **Users → Sign-up requests → Declined** and choose **Approve**. Declining a password registration removes its password hash, so set a new password and share it securely. Google registrations only need approval. Deleted Google accounts cannot be restored from this list.

Use **Users** to add accounts or manage roles, libraries, devices, channels, playback, downloads, and parental controls. **Security** offers password changes or deletion according to the sign-in method. Hiding an account only removes it from the Jellyfin account picker. Suspend the account to block access.

## Google sign-in

The `/profile` page manages photos and passwords, respecting `EnableUserPreferenceAccess` and administrator rights. Jellyfin stores JPEG and PNG profile pictures up to 2 MB. Only non-administrators can remove a password, and they must supply the current one. Google manages passwords for Google accounts.

Google sign-in requests `openid email profile`. PostgreSQL stores the verified profile name and picture URL. HollyFilms uses this identity for administration and profile displays. Returning users refresh their data at the next Google sign-in. Removing a custom photo restores the Google default.

On approval, HollyFilms chooses the Google profile name for Jellyfin when available, adding a number if necessary. Accounts with generated names receive a usable profile name at the next eligible Google sign-in while retaining their ID, permissions, and progress.

Create a **Web application** client in Google Cloud. Register `http://localhost:5173/api/auth/google/callback` for development. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_PASSWORD_KEY` in the root `.env` and restart development. Generate the encryption key once with `openssl rand -base64 32`. Preserve it securely with the database to recover Google accounts after a restore. [Google OAuth configuration](https://developers.google.com/identity/protocols/oauth2/web-server)

Use the exact `PUBLIC_ORIGIN` and matching callback on every deployment. Use HTTPS in production. Add test accounts to the Google test audience when required. Check sign-up, approval, and sign-in before enabling access.

## Storybook and design tools

Run `corepack yarn storybook` and open [Storybook](http://127.0.0.1:6006). **UI** contains reusable components. **HollyFilms** contains full screens with simulated data. Stories run independently of Jellyfin, PostgreSQL, and Fastify. Add `*.stories.tsx` files beside components. `corepack yarn build-storybook` writes a static site to `apps/web/storybook-static`.

Home, library, preview, and transition stories cover opening, navigation, loading, failures, and empty states with local fixtures. The web tests also check the library adapter, pagination, and token handling.

Project MCP servers are configured in `.codex/config.toml`. After installation, restart Codex at the repository root.

- **Figma** uses the official server. Run `codex mcp login figma` or connect the Figma plugin. [Setup](https://help.figma.com/hc/en-us/articles/39888629089175-Codex-and-Figma-Set-up-the-MCP-server)
- **shadcn/ui** uses the official registry and the HollyFilms dark theme. Run `corepack yarn workspace @hollyfilms/web shadcn add <component>`. [Registry documentation](https://ui.shadcn.com/docs/mcp)
- **React Bits** uses the `@react-bits` registry configured in `apps/web/components.json`. Install components with `corepack yarn workspace @hollyfilms/web shadcn add @react-bits/<Name>-TS-CSS`. Restart stale sessions or use full registry URLs. `TiltedCard.tsx` adapts Tilted Card and Spotlight Card for Motion, authenticated images, and card controls. Preserve the adjacent license and touch, keyboard, and reduced-motion behavior. [Registry setup](https://reactbits.dev/get-started/mcp)
- **Playwright** uses an isolated headless browser for Vite on port 5173 and Storybook on port 6006. [Playwright MCP](https://github.com/microsoft/playwright-mcp)
- **Motion** supplies documentation for `motion/react`. [Motion documentation](https://motion.dev/docs/ai-kit)
- **Storybook** exposes its MCP server at `http://127.0.0.1:6006/mcp` while running.

## Media details and reviews

Detail pages bring together cast, chapters, collections, recommendations, and reviews independently of Jellyfin web plugins. See the [feature inventory](media-details.md).

For country-specific streaming availability and TMDB reviews, obtain an **API Read Access Token** from [TMDB settings](https://www.themoviedb.org/settings/api). Set `TMDB_API_TOKEN` in the root `.env` and restart `corepack yarn dev:api`. Use the bearer token and keep it in Fastify. Never prefix it with `VITE_`. Titles must have a TMDB provider ID.

Member reviews use PostgreSQL independently of TMDB. Normal API startup or `corepack yarn db:deploy` applies `20261112214000_media_reviews`. Without a TMDB token, member reviews and library metadata still work.

## Requests and subtitle tools

Members can search for missing titles and track their requests. Administrators review them through the existing Seerr, Radarr, and Sonarr services. See [media requests](media-requests.md).

The player lets viewers adjust timing independently for each language, align a subtitle with a line of dialogue, or try automatic audio analysis. See [subtitle synchronization](subtitle-sync.md).

Administrators can search for and download subtitles from the player or a detail page. Members can submit language requests for approval. See [external subtitles](subtitles.md).

## Testing

```sh
corepack yarn test
corepack yarn lint
corepack yarn format:check
corepack yarn build
corepack yarn build-storybook
```

- `corepack yarn test` checks the web app and public Jellyfin endpoint. Jellyfin 12 must be reachable at `JELLYFIN_URL`. The initial wizard may still be open.
- `sh selfhost/test.sh` tests the installer on an isolated Docker project using the latest committed app sources and working-tree installer scripts. It checks initial setup, protection against a second initialization, backups, restart, administrator sign-in, and library creation. Change ports 58080 and 58096 with `TEST_WEB_PORT` and `TEST_JELLYFIN_PORT`.
- `corepack yarn test:player` runs an isolated Jellyfin 12.4 instance, generated media, and headless Chrome to verify decoding, tracks, stream changes, and progress.
- `corepack yarn test:accounts` requires a fresh isolated Jellyfin 12.4 and a PostgreSQL 17 test database. Set `DATABASE_URL` to the test database, run `corepack yarn db:deploy`, and set `HOLLYFILMS_TEST_DATABASE_URL` and `HOLLYFILMS_TEST_JELLYFIN_URL`. The test initializes that Jellyfin server and simulates Google.
- `corepack yarn test:media` requires a migrated isolated database at `HOLLYFILMS_TEST_DATABASE_URL`. It tests permissions, concurrent writes, and review isolation with simulated Jellyfin and TMDB services.
- `corepack yarn test:pwa` checks installation and offline recovery in Chrome. `corepack yarn test:notifications` covers inbox, subscriptions, and delivery attempts with isolated PostgreSQL.
- `corepack yarn format` applies Prettier. `docker compose down` stops development services and retains their volumes.

## CHBRX deployment

For the maintainer’s installation at `hollyfilms.chbrx.com`, follow the [infrastructure guide](../apps/infrastructure/README.md). The release command `corepack yarn deploy <version>` publishes GHCR images, prepares a Terraform plan, and creates a GitHub release. The [self-hosted installation](self-hosting.md) uses its own Compose project and builds locally.
