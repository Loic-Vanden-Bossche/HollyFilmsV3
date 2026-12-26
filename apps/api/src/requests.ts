import type { FastifyInstance, FastifyRequest } from 'fastify'
import { authorizeRequest } from './authorize-request.ts'
import { recordNotification } from './notifications.ts'
import type {
  DiscoveryPage,
  RequestFilter,
  RequestMediaType,
  RequestsPageData,
  RequestServices,
} from '@hollyfilms/shared/requests'
import type { ServerConfig } from './config.ts'
import { ApiError } from './errors.ts'
import type { PrismaClient } from './generated/prisma/client.ts'
import {
  seerrClient,
  type SeerrTitle,
  type SeerrRequest,
  type SeerrService,
} from './seerr.ts'

const languageSchema = { type: 'string', enum: ['fr', 'en', 'zh-CN'] }
const filters = [
  'all',
  'pending',
  'approved',
  'processing',
  'available',
  'failed',
]
const idSchema = { type: 'string', pattern: '^[1-9][0-9]{0,9}$' }
const querySchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    page: idSchema,
    filter: { type: 'string', enum: filters },
    language: languageSchema,
  },
}
const limited = { rateLimit: { max: 60, timeWindow: '1 minute' } }

export function addRequestRoutes(
  app: FastifyInstance,
  config: ServerConfig,
  db: PrismaClient,
) {
  const seerr = seerrClient(config)
  const operations = new Map<string, Promise<unknown>>()
  async function services(admin: boolean): Promise<RequestServices> {
    if (!config.seerr) return { enabled: false, movies: false, series: false }
    const [radarr, sonarr] = await Promise.all([
      seerr.call<SeerrService[]>('service/radarr'),
      seerr.call<SeerrService[]>('service/sonarr'),
    ])
    return {
      enabled: true,
      movies: radarr.some((entry) => entry.isDefault && !entry.is4k),
      series: sonarr.some((entry) => entry.isDefault && !entry.is4k),
      ...(admin
        ? {
            seerrUrl: config.seerr.url,
            services: [
              ...radarr.map((entry) => ({
                id: entry.id,
                name: entry.name,
                isDefault: entry.isDefault,
                is4k: entry.is4k,
                type: 'movie' as const,
              })),
              ...sonarr.map((entry) => ({
                id: entry.id,
                name: entry.name,
                isDefault: entry.isDefault,
                is4k: entry.is4k,
                type: 'tv' as const,
              })),
            ],
            counts: Object.fromEntries(
              Object.entries(
                await seerr.call<Record<string, unknown>>('request/count'),
              ).filter(([, value]) => typeof value === 'number'),
            ) as Record<string, number>,
          }
        : {}),
    }
  }
  app.get('/api/requests/options', { config: limited }, async (request) => {
    const user = await authorizeRequest(config, request)
    return services(user.admin)
  })
  app.get<{
    Querystring: {
      q: string
      page?: string
      language?: string
      type?: RequestMediaType
    }
  }>(
    '/api/requests/search',
    {
      config: limited,
      schema: {
        querystring: {
          type: 'object',
          additionalProperties: false,
          required: ['q'],
          properties: {
            q: { type: 'string', minLength: 2, maxLength: 200 },
            page: idSchema,
            language: languageSchema,
            type: { type: 'string', enum: ['movie', 'tv'] },
          },
        },
      },
    },
    async (request): Promise<DiscoveryPage> => {
      const identity = await authorizeRequest(config, request)
      const user = await seerr.user(identity.id)
      // Seerr's search validator rejects the form-encoded spellings for spaces and asterisks.
      const query = new URLSearchParams({
        query: request.query.q,
        page: request.query.page ?? '1',
        language: request.query.language ?? 'fr',
      })
        .toString()
        .replaceAll('+', '%20')
        .replaceAll('*', '%2A')
      const data = await seerr.call<{
        results: SeerrTitle[]
        page: number
        totalPages: number
      }>('search?' + query, {}, user?.id)
      return {
        page: data.page,
        pages: data.totalPages,
        items: data.results
          .filter(
            (item) =>
              ['movie', 'tv'].includes(item.mediaType ?? '') &&
              !item.adult &&
              (!request.query.type || item.mediaType === request.query.type) &&
              item.mediaInfo?.status !== 5,
          )
          .map((item) =>
            seerr.discovery(item, item.mediaType as RequestMediaType, user),
          ),
      }
    },
  )
  async function listing(
    request: FastifyRequest<{
      Querystring: { page?: string; filter?: RequestFilter; language?: string }
    }>,
    admin: boolean,
  ): Promise<RequestsPageData> {
    const identity = await authorizeRequest(config, request, admin)
    const user = admin ? undefined : await seerr.user(identity.id)
    const page = Number(request.query.page ?? 1)
    if (!admin && !user)
      return { items: [], page, pages: 0, total: 0, serviceErrors: [] }
    const query = new URLSearchParams({
      take: '20',
      skip: String((page - 1) * 20),
      filter: request.query.filter ?? 'all',
      sort: 'added',
      ...(user ? { requestedBy: String(user.id) } : {}),
    })
    const data = await seerr.call<{
      results: SeerrRequest[]
      pageInfo: { pages: number; results: number }
      serviceErrors?: {
        radarr?: { name: string }[]
        sonarr?: { name: string }[]
      }
    }>('request?' + query, {}, user?.id)
    const rows = data.results.filter(
      (row) => admin || row.requestedBy.id === user!.id,
    )
    // Bound concurrent metadata lookups while keeping current request/download state uncached.
    const items: RequestsPageData['items'] = []
    for (let start = 0; start < rows.length; start += 4)
      items.push(
        ...(await Promise.all(
          rows
            .slice(start, start + 4)
            .map((row) =>
              seerr.requestView(row, request.query.language ?? 'fr', admin),
            ),
        )),
      )
    return {
      items,
      page,
      pages: data.pageInfo.pages,
      total: data.pageInfo.results,
      serviceErrors: admin
        ? [
            ...(data.serviceErrors?.radarr ?? []),
            ...(data.serviceErrors?.sonarr ?? []),
          ].map((service) => service.name)
        : [],
    }
  }
  app.get<{
    Querystring: { page?: string; filter?: RequestFilter; language?: string }
  }>(
    '/api/requests',
    { config: limited, schema: { querystring: querySchema } },
    (request) => listing(request, false),
  )
  app.get<{
    Querystring: { page?: string; filter?: RequestFilter; language?: string }
  }>(
    '/api/admin/media-requests',
    { config: limited, schema: { querystring: querySchema } },
    (request) => listing(request, true),
  )
  app.get<{
    Params: { id: string }
    Querystring: { language?: string }
  }>(
    '/api/requests/tv/:id',
    {
      config: limited,
      schema: {
        params: {
          type: 'object',
          required: ['id'],
          properties: { id: idSchema },
        },
        querystring: {
          type: 'object',
          additionalProperties: false,
          properties: { language: languageSchema },
        },
      },
    },
    async (request) => {
      await authorizeRequest(config, request)
      const data = await seerr.detail(
        'tv',
        Number(request.params.id),
        request.query.language ?? 'fr',
      )
      return {
        numberOfSeasons: data.numberOfSeasons,
        seasons: (data.seasons ?? [])
          .filter((season) => season.seasonNumber >= 1)
          .map((season) => ({
            ...(season.id != null ? { id: season.id } : {}),
            seasonNumber: season.seasonNumber,
            ...(season.name ? { name: season.name } : {}),
            ...(season.episodeCount != null
              ? { episodeCount: season.episodeCount }
              : {}),
          })),
      }
    },
  )
  app.post<{
    Body: {
      type: RequestMediaType
      id: number
      language?: string
      seasons?: number[]
    }
  }>(
    '/api/requests',
    {
      config: { rateLimit: { max: 12, timeWindow: '1 minute' } },
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['type', 'id'],
          properties: {
            type: { type: 'string', enum: ['movie', 'tv'] },
            id: { type: 'integer', minimum: 1, maximum: 2147483647 },
            language: languageSchema,
            seasons: {
              type: 'array',
              items: { type: 'integer', minimum: 1, maximum: 500 },
              maxItems: 100,
              uniqueItems: true,
            },
          },
        },
      },
    },
    async (request) => {
      const identity = await authorizeRequest(config, request)
      const key = `${identity.id}:${request.body.type}:${request.body.id}`
      const pending = operations.get(key)
      if (pending) return pending
      const operation = (async () => {
        const user = await seerr.user(identity.id, true)
        if (!user)
          throw new ApiError(
            503,
            'SEERR_IDENTITY',
            'Impossible de lier le compte au service de demandes.',
          )
        // Normal requests must never execute with the global key owner's privileges.
        // If an existing Seerr account grants auto-approval, fail before making a request.
        const autoApproval = 2 | 16 | 128 | 256 | 512 | 32768 | 65536 | 131072
        if (!identity.admin && (user.permissions & autoApproval) !== 0)
          throw new ApiError(
            403,
            'REQUEST_APPROVAL_POLICY',
            'Les permissions Seerr de ce compte doivent être vérifiées par un administrateur.',
          )
        const media = await seerr.detail(
          request.body.type,
          request.body.id,
          request.body.language ?? 'fr',
        )
        if (media.adult || media.mediaInfo?.status === 5)
          throw new ApiError(
            409,
            'REQUEST_EXISTS',
            'Ce titre est déjà disponible ou ne peut pas être demandé.',
          )
        let result = media.mediaInfo?.requests?.find(
          (row) => row.requestedBy?.id === user.id && row.status !== 3,
        )
        if (!result) {
          const available = await services(false)
          if (
            !(request.body.type === 'movie'
              ? available.movies
              : available.series)
          )
            throw new ApiError(
              503,
              'REQUEST_SERVICE_MISSING',
              'Aucun service de téléchargement par défaut n’est configuré pour ce type de média.',
            )
          try {
            result = await seerr.call<SeerrRequest>(
              'request',
              {
                method: 'POST',
                body: JSON.stringify({
                  mediaType: request.body.type,
                  mediaId: request.body.id,
                  ...(request.body.type === 'tv'
                    ? {
                        seasons: request.body.seasons?.length
                          ? request.body.seasons
                          : 'all',
                      }
                    : {}),
                }),
              },
              user.id,
            )
          } catch (error) {
            if (!(error instanceof ApiError) || error.statusCode !== 409)
              throw error
            const refreshed = await seerr.detail(
              request.body.type,
              request.body.id,
              request.body.language ?? 'fr',
            )
            result = refreshed.mediaInfo?.requests?.find(
              (row) => row.requestedBy?.id === user.id && row.status !== 3,
            )
            if (!result) throw error
          }
        }
        if (identity.admin && result.status === 1)
          result = await seerr.call<SeerrRequest>(
            `request/${result.id}/approve`,
            { method: 'POST' },
          )
        return seerr.requestView(
          result,
          request.body.language ?? 'fr',
          identity.admin,
        )
      })()
      operations.set(key, operation)
      try {
        return await operation
      } finally {
        if (operations.get(key) === operation) operations.delete(key)
      }
    },
  )
  app.delete<{ Params: { id: string } }>(
    '/api/requests/:id',
    {
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
      schema: {
        params: {
          type: 'object',
          required: ['id'],
          properties: { id: idSchema },
        },
      },
    },
    async (request, reply) => {
      const identity = await authorizeRequest(config, request)
      const user = identity.admin ? undefined : await seerr.user(identity.id)
      if (!identity.admin && !user)
        throw new ApiError(
          404,
          'REQUEST_NOT_FOUND',
          'Cette demande est introuvable.',
        )
      const current = await seerr.call<SeerrRequest>(
        'request/' + request.params.id,
      )
      if (!identity.admin && current.requestedBy?.id !== user?.id)
        throw new ApiError(
          403,
          'REQUEST_FORBIDDEN',
          'Vous ne pouvez annuler que vos propres demandes.',
        )
      if (current.status !== 1)
        throw new ApiError(
          409,
          'REQUEST_CHANGED',
          'Seules les demandes en attente peuvent être annulées.',
        )
      await seerr.call('request/' + request.params.id, { method: 'DELETE' })
      return reply.code(204).send()
    },
  )
  app.post<{ Params: { id: string; action: 'approve' | 'decline' | 'retry' } }>(
    '/api/admin/media-requests/:id/:action',
    {
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
      schema: {
        params: {
          type: 'object',
          required: ['id', 'action'],
          properties: {
            id: idSchema,
            action: { type: 'string', enum: ['approve', 'decline', 'retry'] },
          },
        },
      },
    },
    async (request) => {
      await authorizeRequest(config, request, true)
      return db.$transaction(
        async (transaction) => {
          // Shared across API replicas; re-read after the lock so competing decisions cannot both win.
          await transaction.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${`seerr:request:${request.params.id}`}, 0))`
          const current = await seerr.call<SeerrRequest>(
            'request/' + request.params.id,
          )
          if (
            (request.params.action === 'approve' ||
              request.params.action === 'decline') &&
            current.status !== 1
          )
            throw new ApiError(
              409,
              'REQUEST_CHANGED',
              'Cette demande a déjà été traitée. Actualisez la page.',
            )
          if (request.params.action === 'retry' && current.status !== 4)
            throw new ApiError(
              409,
              'REQUEST_CHANGED',
              'Seules les demandes en échec peuvent être relancées.',
            )
          if (current.requestedBy.jellyfinUserId) {
            const titles = {
              approve: 'Demande de média approuvée',
              decline: 'Demande de média refusée',
              retry: 'Demande de média relancée',
            }
            await recordNotification(transaction, {
              userId: current.requestedBy.jellyfinUserId,
              title: titles[request.params.action],
              body: seerr.cachedRequestTitle(current),
              url: '/requests',
            })
          }
          await seerr.call(
            `request/${request.params.id}/${request.params.action}`,
            { method: 'POST' },
          )
          return { ok: true }
        },
        { maxWait: 5000, timeout: 30000 },
      )
    },
  )
}
