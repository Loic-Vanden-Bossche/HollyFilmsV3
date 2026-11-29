# HollyFilms architecture

HollyFilms is a React web app for a Jellyfin library. The browser uses Jellyfin for catalogue data, media playback and watch progress. It uses the HollyFilms API for account workflows, reviews, requests, subtitle tools and notifications. PostgreSQL stores HollyFilms-owned records. Seerr coordinates media requests and Radarr imports completed downloads into the library Jellyfin scans.

[System map](#system-map) · [Technology](#technology) · [Accounts](#accounts-and-sessions) · [Playback](#library-and-playback) · [Media requests](#media-requests-and-acquisition) · [Subtitles](#subtitles) · [Notifications](#notifications-and-pwa) · [Data](#data-ownership) · [Deployment](#local-and-production)

## System map

[Open the system map as an SVG](architecture-overview.svg)

```mermaid
---
config:
  htmlLabels: false
  theme: base
  fontFamily: "Arial, sans-serif"
  themeVariables:
    fontFamily: "Arial, sans-serif"
    fontSize: "16px"
    lineColor: "#475569"
    edgeLabelBackground: "#ffffff"
  flowchart:
    curve: linear
---
flowchart TB
    accTitle: HollyFilms production architecture
    accDescr: The browser enters through the CHBRX ingress. NGINX sends app requests to Fastify and streams to Jellyfin. Fastify uses PostgreSQL and communicates with Jellyfin, Seerr and optional external providers.
    browser["Browser · React web app"]
    edge["CHBRX NGINX Ingress"]

    web["HollyFilms web · NGINX"]
    api["HollyFilms API · Fastify"]
    jellyfin["Jellyfin · 8096"]
    db[("PostgreSQL · 5432")]
    seerr["Seerr · 5055"]
    providers["Google OIDC · TMDB · Web Push"]

    browser -->|"HTTPS · hollyfilms.chbrx.com"| edge
    edge -->|"App ClusterIP · 8080"| web
    web -->|"/jellyfin · HTTP and WebSocket"| jellyfin
    web -->|"/api · loopback:3000"| api
    api -->|"REST · identity and management"| jellyfin
    api -->|"SQL · Prisma"| db
    api -->|"REST · discovery and requests"| seerr
    api -.->|"Optional integrations"| providers

    classDef client fill:#eef2ff,stroke:#6366f1,color:#1e1b4b
    classDef application fill:#e0f2fe,stroke:#0284c7,color:#0c4a6e
    classDef storage fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef mediaService fill:#ffedd5,stroke:#ea580c,color:#7c2d12
    classDef externalService fill:#f3e8ff,stroke:#9333ea,color:#581c87
    class browser,edge client
    class web,api application
    class db storage
    class jellyfin,seerr mediaService
    class providers externalService
```

Arrows show who initiates a network call. The dashed arrow groups optional external integrations. NGINX and Fastify share a pod. That pod and PostgreSQL run in the `hollyfilms-v3` namespace, and media services keep their own namespaces. The Seerr integration is configurable. In production the app uses Jellyfin’s internal Kubernetes Service. Jellyfin’s native interface has a separate ingress at `jellyfin.chbrx.com`, and Seerr has its own interface at `seerr.chbrx.com`. [Infrastructure guide](../apps/infrastructure/README.md) · [Application deployment](../apps/infrastructure/app/application.tf) · [Proxy configuration](../apps/infrastructure/docker/nginx.conf.template)

| Browser entry point                                                        | Destination                          | What flows through it                                                                                                                                                                                    |
| -------------------------------------------------------------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`, `/login`, `/app`, `/profile`, `/requests`, `/notifications`, `/admin` | React single-page app                | NGINX serves the Vite build and its SPA fallback. The browser routes between public and private screens.                                                                                                 |
| `/api/*`                                                                   | Fastify on port 3000 in the same pod | Public showcase, sign-in and registration, profile, media enrichment, reviews, requests, subtitles, notifications, administration and health. The proxy preserves the prefix.                            |
| `/jellyfin/*`                                                              | Jellyfin on port 8096                | SDK requests, authenticated images, byte ranges, stream manifests and segments, and WebSocket messages. The proxy strips `/jellyfin`. The native `/web` interface is blocked on this path in production. |

[Browser route definitions](../apps/web/src/app-route.ts) · [Fastify route registration](../apps/api/src/app.ts) · [Proxy rules](../apps/infrastructure/docker/nginx.conf.template)

## Technology

| Layer             | Technology used                                                                                                                                                               | Role                                                                                                                                                                    |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`        | React 19, TypeScript, Vite, Tailwind CSS, shadcn/ui and Base UI, Motion for React and React Bits                                                                              | UI, routing, responsive design, animations and the public showcase. TanStack Query caches server data per session. TanStack Virtual supports virtualized library views. |
| Player and PWA    | Jellyfin SDK, HTML video, hls.js, JASSUB, libbitsub, Web Workers and WASM, Web App Manifest and Service Worker APIs                                                           | Playback negotiation and streaming, text and bitmap subtitle rendering, device controls, installability, offline fallback and user notifications.                       |
| `apps/api`        | Node.js 24, Fastify 5, TypeScript, Jellyfin SDK, Prisma 7, `pg`, `openid-client`, Argon2 and `web-push`                                                                       | Request validation and rate limits, Jellyfin authorization, database operations, account provisioning, OIDC and Web Push.                                               |
| Subtitle analysis | FFmpeg, Python, ffsubsync and WebRTC voice activity detection                                                                                                                 | A subprocess of the API analyses the audio and returns a timing proposal. Jellyfin independently handles playback transcoding.                                          |
| `apps/shared`     | TypeScript workspace exports, Jellyfin SDK and Axios                                                                                                                          | Shared HTTP contracts, media and account types, and SDK helpers. Vite bundles the web imports, and Node resolves the API imports from the workspace at runtime.         |
| Storage and media | PostgreSQL 17 in local Compose and 18 in production, Jellyfin 12.4, Seerr, Radarr, Prowlarr and SABnzbd                                                                       | Application persistence, media serving, request tracking, imports, indexers and downloads.                                                                              |
| Delivery and QA   | Corepack, Yarn 4 workspaces, Docker Compose, Docker/Buildx, GHCR, Terraform, Kubernetes, NGINX and cert-manager, Storybook, Playwright, Node test runner, Oxlint and Prettier | Local development, image builds, cluster delivery, UI verification and source checks.                                                                                   |

[Root manifest](../package.json) · [Web manifest](../apps/web/package.json) · [API manifest](../apps/api/package.json) · [Shared exports](../apps/shared/package.json) · [Production Dockerfile](../apps/infrastructure/docker/Dockerfile)

## Accounts and sessions

```mermaid
sequenceDiagram
    actor user as Browser
    participant api as Fastify API
    participant db as PostgreSQL
    participant google as Google
    participant jf as Jellyfin

    alt Password sign-in
        user->>api: POST /api/auth/password
        api->>db: Look up HollyFilms registration
        api->>jf: Authenticate an active or native account
        jf-->>api: Jellyfin user token
        api-->>user: Token and device ID
    else Google sign-in when enabled
        user->>api: GET /api/auth/google/start
        api->>db: Store expiring OIDC flow
        api-->>user: Flow cookie and redirect
        user->>google: Authenticate and consent
        google-->>user: Redirect with authorization code
        user->>api: GET /api/auth/google/callback
        api->>db: Claim the flow once
        api->>google: Exchange code and verify identity
        api->>db: Create or update identity link
        api-->>user: Redirect to the app
        user->>api: POST /api/auth/google/complete
        api->>db: Consume flow and load account
        alt Linked account is active
            api->>jf: Authenticate the linked account
            jf-->>api: Jellyfin user token
            api-->>user: Token and device ID
        else Approval is pending or rejected
            api-->>user: Registration status
        end
    end
```

- **Registration and approval.** Password signup stores an Argon2 hash while approval is pending. An administrator’s approval provisions a Jellyfin account. A password account enters `AWAITING_PASSWORD`, then activates on the first successful password sign-in and clears the pending hash. A Google registration is identified by issuer and subject. Approval activates its linked Jellyfin account with a generated technical password encrypted using AES-256-GCM. [Account workflows](../apps/api/src/accounts.ts) · [Password encryption](../apps/api/src/passwords.ts)
- **Session in the browser.** A Jellyfin token and device ID are persisted per origin. The app restores the session by checking it with Jellyfin. Logout propagates through browser storage events. A session change recreates the TanStack Query client and clears the previous cache. [Browser session storage](../apps/web/src/session.ts) · [App session lifecycle](../apps/web/src/App.tsx)
- **Authorization on the server.** Private API calls present the Jellyfin token as a bearer token. Fastify checks the current Jellyfin user and its policy. Privileged routes also verify the Jellyfin administrator role. The Google cookie is an expiring, HttpOnly flow cookie and the exchange uses state, nonce and PKCE. [Request authorization](../apps/api/src/authorize-request.ts) · [Admin registration routes](../apps/api/src/app.ts) · [OIDC flow](../apps/api/src/google.ts)
- **Native Jellyfin administration.** Its public ingress can use a separate Google allow-list through oauth2-proxy. The operator then signs into Jellyfin itself to access its dashboard. HollyFilms reaches the internal Service independently. [Jellyfin admin ingress](../apps/infrastructure/jellyfin/admin-auth.tf) · [Production configuration](../apps/infrastructure/README.md#protéger-linterface-dadministration-jellyfin-avec-google)

## Library and playback

```mermaid
sequenceDiagram
    actor viewer as React app and player
    participant proxy as /jellyfin proxy
    participant jf as Jellyfin
    participant disk as Media volume

    viewer->>proxy: Browse, search or load media details
    proxy->>jf: Authenticated SDK requests
    jf-->>viewer: Catalogue, artwork references and user state via proxy
    opt Remote control or SyncPlay
        viewer->>proxy: Connect to WebSocket
        proxy->>jf: Upgrade WebSocket
    end
    viewer->>proxy: PlaybackInfo with device profile, tracks and resume point
    proxy->>jf: Forward playback negotiation
    jf-->>viewer: Compatible sources and playback session ID via proxy
    viewer->>proxy: Request byte ranges or an HLS playlist and segments
    proxy->>jf: Forward media requests
    jf->>disk: Read original file
    jf-->>viewer: Direct stream, remux or transcode via proxy
    viewer->>proxy: Report playback start
    proxy->>jf: Start playback reporting
    loop While playback is active
        viewer->>proxy: Report playback progress
        proxy->>jf: Update session and resume point
    end
    viewer->>proxy: Report playback stop
    proxy->>jf: Finalize watch progress
```

- **Browse and enrich.** The signed-in catalogue, collections, favorites and watched state come from Jellyfin. On the public landing page, Fastify fetches a bounded showcase and proxies only its selected posters. Media detail pages combine Jellyfin metadata with optional TMDB translations and region-specific TMDB/JustWatch provider data, plus HollyFilms reviews. The browser can fetch TMDB artwork directly from its image CDN. [Catalogue SDK functions](../apps/shared/src/library.ts) · [Showcase](../apps/api/src/showcase.ts) · [Media enrichment and reviews](../apps/api/src/media.ts)
- **Play and control.** The player uses native media playback and loads hls.js when needed. Trickplay tiles or chapter images provide timeline previews. WebSocket events drive remote session commands and SyncPlay. Google Cast and AirPlay require a receiver-reachable HTTPS stream URL. Fastify participates in subtitle management or enrichment as needed. The main video data path runs from Jellyfin through the web proxy to the player. [Playback client](../apps/web/src/playback/playback-api.ts) · [Player](../apps/web/src/PlaybackPlayer.tsx) · [Remote commands](../apps/web/src/playback/remote-commands.ts) · [Cast support](../apps/web/src/playback/cast-client.ts)

## Media requests and acquisition

```mermaid
flowchart TB
    app["HollyFilms API"]
    seerr["Seerr · requests and status"]
    radarr["Radarr · movie acquisition"]
    prowlarr["Prowlarr · indexer proxy"]
    sabnzbd["SABnzbd · download and unpack"]
    jf["Jellyfin · library scan"]
    tmdb["TMDB"]
    indexers["Usenet indexers"]
    usenet["Usenet provider"]
    downloads[("Shared downloads")]
    library[("Shared media library")]

    app -->|"REST · search, create, decide and read status"| seerr
    seerr -->|"Discovery metadata"| tmdb
    seerr -->|"Availability and account sync"| jf
    seerr -->|"Approved movies and status checks"| radarr
    radarr -->|"Search via configured indexers"| prowlarr
    prowlarr -->|"Indexer API"| indexers
    radarr -->|"Submit NZB and poll queue"| sabnzbd
    sabnzbd -->|"NNTP over TLS"| usenet
    sabnzbd -.->|"Write completed files"| downloads
    radarr -.->|"Read completed files"| downloads
    radarr -.->|"Import and organize"| library
    jf -.->|"Scan and read"| library
```

Dashed arrows show reads and writes to shared storage.

1. The browser calls the HollyFilms request routes and Fastify verifies the Jellyfin session. Fastify talks to Seerr with a server API key. It matches users by Jellyfin ID and sends creation requests in the Seerr user’s context with `X-Api-User`, preserving attribution and quotas.
2. Seerr owns requests, decisions and progress. Standard submissions can await approval. Administrator submissions can be approved automatically. When an administrator acts through HollyFilms, Fastify serializes competing decisions with a PostgreSQL advisory lock and records an inbox notification where the requester is linked.
3. Seerr sends approved movies to Radarr. Radarr searches through Prowlarr, queues the selected NZB in SABnzbd, and imports the finished files from the shared downloads mount into the shared library. Jellyfin scans the library and makes the movie available to eligible accounts. Seerr supplies status and download data to HollyFilms, which refreshes visible request pages.

The documented CHBRX topology provisions Radarr for movies. Series acquisition requires a default Sonarr instance configured in Seerr. Radarr, Prowlarr and SABnzbd have private Kubernetes Services and their public ingresses default to disabled. Integration URLs and credentials belong to each service’s persisted configuration. [Request implementation](../apps/api/src/requests.ts) · [Seerr adapter](../apps/api/src/seerr.ts) · [Request guide](media-requests.md) · [Media modules](../apps/infrastructure/media.tf) · [Migration inventory](../apps/infrastructure/MEDIA-MIGRATION.md#comptes-et-abonnements-fournisseurs)

## Subtitles

```mermaid
flowchart TB
    viewer["Player or media details"]
    api["Fastify subtitle routes"]
    db[("PostgreSQL")]
    jf["Jellyfin"]
    provider["OpenSubtitles provider"]
    relay["Temporary loopback relay"]
    worker["FFmpeg and Python / ffsubsync"]

    viewer -->|"Request, manage tracks or adjust timing"| api
    api -->|"Persist request, analysis and personal timing"| db
    api -->|"Verify file access, search and download tracks"| jf
    jf -->|"Provider plugin"| provider
    api -->|"Start or cancel analysis"| worker
    worker -->|"Read source audio via HTTP Range"| relay
    relay -->|"Forward authorized source ranges"| jf
    worker -.->|"Progress and proposed shift / scale"| api
```

- **Shared tracks.** Jellyfin performs provider searches and downloads after administrator action. Fastify records the request and compares the external tracks before and after the download. Its periodic reconciliation can complete an in-flight request after a restart. A verified track can satisfy multiple requests. The player refreshes subtitle metadata without restarting the video. [Subtitle requests](subtitles.md) · [Reconciliation code](../apps/api/src/subtitles.ts)
- **Personal timing.** Fastify verifies the account, source, audio and selected track, then runs FFmpeg and ffsubsync against authorized byte ranges with a temporary loopback relay. It stores the analysis and the user’s accepted per-track correction. The player applies the correction on that account and the library file stays intact. [Subtitle synchronization](subtitle-sync.md) · [Analysis implementation](../apps/api/src/subtitle-analysis.ts)

## Notifications and PWA

```mermaid
sequenceDiagram
    participant api as Fastify API
    participant db as PostgreSQL
    participant push as Browser push service
    participant sw as Service worker
    actor viewer as HollyFilms user

    api->>db: Record a media or subtitle decision notification
    api->>db: Queue delivery for subscribed devices
    opt Web Push is configured
        api->>db: Poll and lease due deliveries
        api->>push: Send with web-push and VAPID
        push-->>sw: Deliver push event
        sw-->>viewer: Display a system notification
        viewer->>sw: Open notification
        sw-->>viewer: Open or focus the relevant page
    end
    viewer->>api: Read inbox or mark an entry read
    api->>db: Query or update inbox for this Jellyfin user
```

The in-app inbox is stored in PostgreSQL and works independently of system notifications. The delivery loop runs inside Fastify. It leases rows across replicas, retries transient failures and prunes expired subscriptions. Browser permission, a user/device subscription and server VAPID configuration are required for push. The service worker caches versioned static assets and provides an offline fallback. Private catalogue, API responses and streams remain network resources. [Notification routes and delivery](../apps/api/src/notifications.ts) · [Service worker](../apps/web/pwa/service-worker.js)

## Data ownership

```mermaid
erDiagram
    Registration o|--o{ GoogleFlow : links
    Notification ||--o{ PushDelivery : queues
    PushSubscription ||--o{ PushDelivery : targets

    Registration {
        uuid id PK
        string jellyfinId UK
        string usernameKey UK
        enum status
    }
    GoogleFlow {
        string id PK
        uuid registrationId FK
        datetime expiresAt
    }
    Notification {
        uuid id PK
        string userId
        datetime readAt
    }
    PushSubscription {
        uuid id PK
        string userId
        string endpoint UK
    }
    PushDelivery {
        uuid notificationId PK, FK
        uuid subscriptionId PK, FK
        datetime nextAttemptAt
    }
```

The diagram shows the models joined by Prisma foreign keys. The remaining models use their own PostgreSQL keys. User, item and source IDs reference Jellyfin records across an API boundary. [Prisma schema](../apps/api/prisma/schema.prisma)

| Model              | Key and scope                                                                                         |
| ------------------ | ----------------------------------------------------------------------------------------------------- |
| `MediaReview`      | UUID primary key. At most one review per item and user.                                               |
| `SubtitleRequest`  | UUID primary key. A unique active key deduplicates open requests for an account, source and language. |
| `SubtitleTiming`   | Composite primary key of user and track fingerprint. A revision detects competing edits.              |
| `SubtitleAnalysis` | String primary key. At most one row per user, track fingerprint and engine.                           |

| Owner                               | Durable data and runtime state                                                                                                                                                                                                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HollyFilms PostgreSQL               | Registration status and identity links, short-lived Google flows, reviews, subtitle requests and timing, notifications and delivery records. The database also supplies cross-replica advisory locks.                                                                                 |
| Jellyfin                            | Media users and policies, libraries, metadata, favorite and watched flags, resume points and media sessions. Its configuration lives on a dedicated volume. Media files and installed external subtitles live on the media volume.                                                    |
| Seerr / Radarr / Prowlarr / SABnzbd | Seerr keeps requests and its integration settings. Radarr keeps movie and import state, Prowlarr keeps indexer settings and SABnzbd keeps its download queue and settings. The services keep independent config volumes. Downloads and imported media use shared host-backed storage. |
| Browser                             | Jellyfin session per origin, per-account preferences, session-scoped query cache and service worker static cache.                                                                                                                                                                     |

[Database deployment](../apps/infrastructure/database/database.tf) · [Jellyfin storage](../apps/infrastructure/jellyfin/persistence.tf) · [Media storage inventory](../apps/infrastructure/MEDIA-MIGRATION.md#stockage-et-sauvegardes)

## Local and production

| Concern                | Local development                                                                                                                                                      | CHBRX production                                                                                                                                                                                                                   |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browser origin         | Vite at `http://localhost:5173` with autoreload                                                                                                                        | `https://hollyfilms.chbrx.com` through the shared ingress. The app Service exposes the web container on 8080.                                                                                                                      |
| API and playback proxy | Vite sends `/api` to Fastify on port 3000 and `/jellyfin` to the Compose service on port 8096 by default.                                                              | NGINX sends `/api` to Fastify over loopback in the same pod and `/jellyfin` to the configured Jellyfin upstream. Byte ranges and WebSocket upgrades pass through, with stream buffering and caching disabled.                      |
| Database and files     | Compose runs PostgreSQL 17 and Jellyfin 12.4. PostgreSQL data, Jellyfin config and Jellyfin cache use named volumes. Local films are mounted from `./media` read-only. | PostgreSQL 18 has a private Service and dedicated PVC. Migrated installations retain the PostgreSQL 17 PVC. Media services preserve their historical namespaces and mounts.                                                        |
| Configuration          | Root `.env` for Fastify and Vite proxy upstreams. `DATABASE_URL` and `JELLYFIN_API_KEY` are required by Fastify.                                                       | Kubernetes Secrets supply the API and migration container. The web container receives a Jellyfin upstream URL without a server credential. Database, Jellyfin, Google, TMDB, Seerr and private VAPID credentials stay server-side. |
| Startup and health     | `corepack yarn dev` starts Compose and launches Vite and Fastify. API startup validates configuration, applies existing migrations and generates the Prisma client.    | A Prisma migration Job gates the app rollout. `/healthz` checks NGINX, `/api/health` probes PostgreSQL for API readiness, and API liveness checks the TCP listener.                                                                |

[Compose services](../compose.yaml) · [Vite proxy](../apps/web/vite.config.ts) · [Server config](../apps/api/src/config.ts) · [Production secrets](../apps/infrastructure/app/secret.tf)

```mermaid
flowchart TB
    commit["Versioned Git commit"]
    build["Docker Buildx · web and API"]
    ghcr["GHCR · immutable image digests"]
    plan["Terraform plan · CHBRX"]
    release["GitHub release · version and digests"]
    apply["Explicit Terraform apply"]
    job["Kubernetes Job · Prisma migrate deploy"]
    db[("PostgreSQL")]
    rollout["Rolling update · web and API pod"]

    commit --> build --> ghcr --> plan
    plan --> release --> apply --> job
    job -->|"Apply migrations"| db
    job -->|"Gate on success"| rollout
```

`corepack yarn deploy <version>` builds and publishes the two images, resolves their digests, prepares a Terraform plan and creates the release. An explicit apply runs the migration Job before updating the Deployment. The previous app remains live if the Job fails. Terraform uses the dedicated Scaleway S3 state key `hollyfilms-v3.tfstate`. CHBRX manages the shared ingress controller, cert-manager, ClusterIssuer and dynamic storage provisioner. [Deployment script](../apps/infrastructure/scripts/deploy.mjs) · [Migration Job](../apps/infrastructure/app/migration.tf) · [Terraform state](../apps/infrastructure/terraform.tf)

Jellyfin has its own deployment lifecycle. Its init container installs File Transformation, Jellyfin Enhanced and Jellyfin Tweaks into the configuration volume. Jellyfin’s Abyss startup script and optional `home-defaults` sidecar customize the native client. The sidecar talks to Jellyfin over loopback with a dedicated key. [Jellyfin deployment](../apps/infrastructure/jellyfin/server.tf) · [Plugin installer](../apps/infrastructure/jellyfin/enhanced.tf) · [Home defaults](../apps/infrastructure/jellyfin/home-defaults.tf)

### What a service outage affects

| Dependency                   | Affected paths                                                                                                                                                       |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Jellyfin                     | Session verification and protected API calls, private library browsing, playback, and provider subtitle operations.                                                  |
| PostgreSQL                   | API readiness and database-backed workflows. The web proxy has a separate route to Jellyfin, though an unready production pod is removed from app Service endpoints. |
| Seerr / acquisition services | Discovery, request submission, status or import progression, depending on the service. Existing Jellyfin media remains independently served.                         |
| Google / TMDB / Web Push     | Their corresponding optional features. Native account sign-in, Jellyfin catalogue and in-app notification storage have separate dependencies.                        |

[Health and routing probes](../apps/infrastructure/app/application.tf) · [Jellyfin authorization](../apps/api/src/authorize-request.ts) · [Optional server integrations](../apps/api/src/config.ts)
