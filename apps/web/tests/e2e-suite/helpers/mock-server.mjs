import crypto from 'node:crypto'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import {
  LEGACY_OFFERS,
  createSeedState,
  createSvgImage,
  getSampleMp4Buffer,
  getTinyJpegBuffer,
  getTinyPngBuffer,
} from './fixtures.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const DEFAULT_DIST_DIR = path.resolve(HERE, '../../../dist')

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.vtt': 'text/vtt; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
}

const GZIP_EXTENSIONS = new Set([
  '.html',
  '.js',
  '.mjs',
  '.css',
  '.svg',
  '.json',
  '.webmanifest',
  '.map',
  '.vtt',
])

const SPA_ROUTE_PREFIXES = [
  '/',
  '/login',
  '/app',
  '/profile',
  '/requests',
  '/notifications',
  '/admin',
]

function normalizeId(id) {
  return String(id ?? '')
    .replaceAll('-', '')
    .toLowerCase()
}

function isHex32(id) {
  return /^[a-f0-9]{32}$/i.test(String(id ?? ''))
}

function isSpaRoute(pathname) {
  if (pathname === '/') return true
  if (
    SPA_ROUTE_PREFIXES.some(
      (prefix) =>
        prefix !== '/' &&
        (pathname === prefix || pathname.startsWith(`${prefix}/`)),
    )
  ) {
    return true
  }
  if (pathname.startsWith('/assets/') || pathname.startsWith('/pwa/')) {
    return false
  }
  // Fallback unknown extensionless paths to index.html for signed-in 404 tests
  const base = path.posix.basename(pathname)
  return !base.includes('.')
}

function safeResolveWithin(rootDir, pathname) {
  const cleanPath = decodeURIComponent(pathname).replace(/^\/+/, '')
  const resolved = path.resolve(rootDir, cleanPath)
  const rootWithSep = rootDir.endsWith(path.sep) ? rootDir : rootDir + path.sep
  if (resolved !== rootDir && !resolved.startsWith(rootWithSep)) {
    return null
  }
  return resolved
}

async function readRequestBody(req) {
  const chunks = []
  for await (const chunk of req) {
    chunks.push(chunk)
  }
  if (!chunks.length) return { raw: '', json: undefined }
  const raw = Buffer.concat(chunks).toString('utf8')
  const contentType = String(req.headers['content-type'] ?? '').toLowerCase()
  if (
    contentType.includes('application/json') ||
    raw.trim().startsWith('{') ||
    raw.trim().startsWith('[')
  ) {
    try {
      return { raw, json: JSON.parse(raw) }
    } catch {
      return { raw, json: undefined }
    }
  }
  return { raw, json: undefined }
}

function extractToken(req, url) {
  const queryKey = url.searchParams.get('api_key')
  if (queryKey) return queryKey.trim()

  const authHeader = String(
    req.headers.authorization ?? req.headers['x-emby-authorization'] ?? '',
  )
  const bearer = /^Bearer\s+([^\s]+)$/i.exec(authHeader)
  if (bearer) return bearer[1]

  const mediaBrowser = /Token="([^"]+)"/i.exec(authHeader)
  if (mediaBrowser) return mediaBrowser[1]

  const bareToken = /Token=([^,\s]+)/i.exec(authHeader)
  if (bareToken) return bareToken[1]

  return null
}

function encodeWsTextFrame(payloadText) {
  const payload = Buffer.from(payloadText, 'utf8')
  const len = payload.length
  let header
  if (len < 126) {
    header = Buffer.from([0x81, len])
  } else if (len < 65536) {
    header = Buffer.alloc(4)
    header[0] = 0x81
    header[1] = 126
    header.writeUInt16BE(len, 2)
  } else {
    header = Buffer.alloc(10)
    header[0] = 0x81
    header[1] = 127
    header.writeBigUInt64BE(BigInt(len), 2)
  }
  return Buffer.concat([header, payload])
}

function encodeWsPongFrame(payload) {
  const data = payload.subarray(0, 125)
  return Buffer.concat([Buffer.from([0x8a, data.length]), data])
}

function parseWsFrames(buffer) {
  const frames = []
  let offset = 0
  while (offset + 2 <= buffer.length) {
    const first = buffer[offset]
    const second = buffer[offset + 1]
    const opcode = first & 0x0f
    const masked = (second & 0x80) !== 0
    let payloadLen = second & 0x7f
    let pos = offset + 2
    if (payloadLen === 126) {
      if (pos + 2 > buffer.length) break
      payloadLen = buffer.readUInt16BE(pos)
      pos += 2
    } else if (payloadLen === 127) {
      if (pos + 8 > buffer.length) break
      payloadLen = Number(buffer.readBigUInt64BE(pos))
      pos += 8
    }
    const maskLen = masked ? 4 : 0
    if (pos + maskLen + payloadLen > buffer.length) break
    const mask = masked ? buffer.subarray(pos, pos + 4) : null
    pos += maskLen
    const rawPayload = Buffer.from(buffer.subarray(pos, pos + payloadLen))
    if (mask) {
      for (let i = 0; i < rawPayload.length; i++) {
        rawPayload[i] ^= mask[i % 4]
      }
    }
    frames.push({ opcode, payload: rawPayload })
    offset = pos + payloadLen
  }
  return { frames, remaining: buffer.subarray(offset) }
}

function vttToSrt(vtt) {
  const lines = vtt
    .replace(/^WEBVTT\s*/i, '')
    .trim()
    .split(/\r?\n\r?\n/)
  return lines
    .map((block, index) => {
      const parts = block.split(/\r?\n/)
      if (!parts.length) return ''
      const timing = parts[0].replaceAll('.', ',')
      return `${index + 1}\n${timing}\n${parts.slice(1).join('\n')}`
    })
    .filter(Boolean)
    .join('\n\n')
}

function toAssPayload(textLines = ['HollyFilms Subtitle']) {
  return [
    '[Script Info]',
    'ScriptType: v4.00+',
    'PlayResX: 1280',
    'PlayResY: 720',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    'Style: Default,Arial,36,&H00FFFFFF,&H000000FF,&H00000000,&H64000000,0,0,0,0,100,100,0,0,1,2,0,2,10,10,20,1',
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    `Dialogue: 0,0:00:01.00,0:00:08.00,Default,,0,0,0,,${textLines[0] ?? 'Subtitle'}`,
    '',
  ].join('\n')
}

export async function createStaticServer(dirPath, options = {}) {
  const resolvedDir = path.resolve(dirPath)
  const indexHtmlPath = path.join(resolvedDir, 'index.html')
  if (!fs.existsSync(resolvedDir)) {
    throw new Error(`Static directory does not exist: ${resolvedDir}`)
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      let target = safeResolveWithin(resolvedDir, url.pathname)
      if (!target) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
        res.end('Forbidden')
        return
      }
      let stat = await fsp.stat(target).catch(() => null)
      if (stat?.isDirectory()) {
        const nestedIndex = path.join(target, 'index.html')
        const nestedStat = await fsp.stat(nestedIndex).catch(() => null)
        if (nestedStat?.isFile()) {
          target = nestedIndex
          stat = nestedStat
        }
      }
      if (!stat?.isFile()) {
        if (options.spaFallback && fs.existsSync(indexHtmlPath)) {
          target = indexHtmlPath
          stat = await fsp.stat(target)
        } else {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
          res.end('Not found')
          return
        }
      }
      const ext = path.extname(target).toLowerCase()
      const mime = MIME_TYPES[ext] ?? 'application/octet-stream'
      const body = await fsp.readFile(target)
      const headers = {
        'Content-Type': mime,
        'Cache-Control':
          ext === '.html'
            ? 'no-store'
            : url.pathname.startsWith('/assets/')
              ? 'public, max-age=31536000, immutable'
              : 'no-cache',
      }
      const acceptEncoding = String(req.headers['accept-encoding'] ?? '')
      if (
        GZIP_EXTENSIONS.has(ext) &&
        body.length > 1024 &&
        acceptEncoding.includes('gzip')
      ) {
        const gz = gzipSync(body)
        res.writeHead(200, {
          ...headers,
          'Content-Encoding': 'gzip',
          'Content-Length': gz.length,
        })
        res.end(req.method === 'HEAD' ? undefined : gz)
        return
      }
      res.writeHead(200, { ...headers, 'Content-Length': body.length })
      res.end(req.method === 'HEAD' ? undefined : body)
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end(String(error))
    }
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(options.port ?? 0, '127.0.0.1', resolve)
  })
  const address = server.address()
  const baseUrl = `http://127.0.0.1:${address.port}`

  return {
    baseUrl,
    server,
    async close() {
      await new Promise((resolve) => server.close(resolve))
    },
  }
}

export async function createMockOrigin(options = {}) {
  const distDir = path.resolve(
    options.distDir || process.env.HOLLYFILMS_DIST_DIR || DEFAULT_DIST_DIR,
  )
  const indexHtmlPath = path.join(distDir, 'index.html')
  if (!fs.existsSync(indexHtmlPath)) {
    throw new Error(
      `Cannot start mock origin: dist/index.html not found at ${indexHtmlPath}. Run "corepack yarn build:web" first or set HOLLYFILMS_DIST_DIR.`,
    )
  }

  let state = options.state ?? createSeedState(options)
  let authMode = options.authMode ?? 'valid'
  let providerOfferMode =
    options.providerOfferMode === 'legacy'
      ? 'legacy'
      : state.providerOfferMode === 'legacy'
        ? 'legacy'
        : 'canonical'
  const requestsLog = []
  state.requests = requestsLog
  const wsClients = new Set()

  function setAuthMode(mode) {
    authMode = mode
  }

  function setProviderOffersMode(mode) {
    providerOfferMode = mode === 'legacy' ? 'legacy' : 'canonical'
    state.providerOfferMode = providerOfferMode
  }

  function getRequestCount(pathPrefix, method) {
    const upperMethod = method ? method.toUpperCase() : null
    return requestsLog.filter(
      (entry) =>
        entry.pathname.startsWith(pathPrefix) &&
        (!upperMethod || entry.method === upperMethod),
    ).length
  }

  function resetState(nextOptions = options) {
    state = createSeedState(nextOptions)
    authMode = 'valid'
    providerOfferMode =
      nextOptions.providerOfferMode === 'legacy'
        ? 'legacy'
        : state.providerOfferMode === 'legacy'
          ? 'legacy'
          : 'canonical'
    requestsLog.length = 0
    state.requests = requestsLog
  }

  function findAllItems() {
    const episodes = Object.values(state.episodesBySeries).flat()
    const trailers = Object.values(state.trailersByItem).flat()
    return [
      ...state.movies,
      ...state.series,
      ...episodes,
      ...state.collections,
      ...trailers,
    ]
  }

  function findItemById(id) {
    const norm = normalizeId(id)
    return findAllItems().find((entry) => normalizeId(entry.Id) === norm)
  }

  function findPersonById(id) {
    const norm = normalizeId(id)
    for (const item of [...state.movies, ...state.series]) {
      const person = (item.People ?? []).find(
        (entry) => normalizeId(entry.Id) === norm,
      )
      if (person) return person
    }
    return null
  }

  function toUserDto(user) {
    return {
      Id: user.id,
      Name: user.username,
      HasPassword: user.hasPassword,
      PrimaryImageTag: user.imageTag ?? null,
      LastActivityDate: user.lastActivityAt,
      Policy: {
        ...user.policy,
        IsAdministrator: user.isAdministrator,
        IsDisabled: user.disabled,
        IsHidden: user.hidden,
        EnableUserPreferenceAccess:
          user.policy?.EnableUserPreferenceAccess ?? true,
        EnableMediaPlayback: user.policy?.EnableMediaPlayback ?? true,
      },
    }
  }

  function toProfileDto(user) {
    return {
      id: user.id,
      name: user.displayName ?? user.username,
      isAdministrator: Boolean(user.isAdministrator),
      canEdit: Boolean(user.canEdit),
      hasPassword: Boolean(user.hasPassword),
      imageTag: user.imageTag ?? null,
      google: user.google ?? null,
    }
  }

  function toAdminUserDto(user) {
    return {
      id: user.id,
      username: user.username,
      displayName: user.displayName ?? user.username,
      administrator: Boolean(user.isAdministrator),
      disabled: Boolean(user.disabled),
      hidden: Boolean(user.hidden),
      lastActivityAt: user.lastActivityAt ?? null,
      registrationMethod: user.registrationMethod ?? null,
      setupPending: Boolean(user.setupPending),
      canChangeAccess: !user.isAdministrator && !user.setupPending,
    }
  }

  function computeRequestCounts() {
    const counts = {
      total: state.mediaRequests.length,
      pending: 0,
      approved: 0,
      processing: 0,
      available: 0,
      declined: 0,
      failed: 0,
    }
    for (const reqItem of state.mediaRequests) {
      if (reqItem.status === 1) counts.pending++
      else if (reqItem.status === 2) {
        counts.approved++
        counts.processing++
      } else if (reqItem.status === 3) counts.declined++
      else if (reqItem.status === 4) counts.failed++
      else if (reqItem.status === 5) counts.available++
    }
    return counts
  }

  function recordAndSend(
    req,
    res,
    url,
    parsedBody,
    status,
    payload,
    headers = {},
  ) {
    const isTracked =
      url.pathname.startsWith('/api/') || url.pathname.startsWith('/jellyfin/')
    if (isTracked) {
      requestsLog.push({
        method: req.method ?? 'GET',
        url: req.url ?? url.pathname,
        pathname: url.pathname,
        query: Object.fromEntries(url.searchParams.entries()),
        headers: { ...req.headers },
        body: parsedBody.json ?? (parsedBody.raw || undefined),
        status,
      })
    }

    if (status === 204 || req.method === 'HEAD') {
      const headHeaders = { ...headers }
      if (Buffer.isBuffer(payload) && !headHeaders['Content-Length']) {
        headHeaders['Content-Length'] = String(payload.length)
      }
      res.writeHead(status, headHeaders)
      res.end()
      return
    }

    if (Buffer.isBuffer(payload)) {
      res.writeHead(status, {
        'Content-Length': payload.length,
        ...headers,
      })
      res.end(payload)
      return
    }

    if (typeof payload === 'string') {
      const buf = Buffer.from(payload, 'utf8')
      res.writeHead(status, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Length': buf.length,
        ...headers,
      })
      res.end(buf)
      return
    }

    const jsonText = JSON.stringify(payload)
    const buf = Buffer.from(jsonText, 'utf8')
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': buf.length,
      ...headers,
    })
    res.end(buf)
  }

  function requireAuth(req, res, url, parsedBody, { admin = false } = {}) {
    if (authMode === 'expired') {
      recordAndSend(req, res, url, parsedBody, 401, {
        code: 'AUTH_REQUIRED',
        message: 'Reconnecte-toi pour continuer.',
      })
      return null
    }
    const token = extractToken(req, url)
    const session = token ? state.sessions[token] : null
    const user = session
      ? state.users.find((entry) => entry.id === session.userId)
      : null
    if (!user) {
      recordAndSend(req, res, url, parsedBody, 401, {
        code: 'AUTH_REQUIRED',
        message: 'Authentification requise.',
      })
      return null
    }
    if (user.disabled) {
      recordAndSend(req, res, url, parsedBody, 403, {
        code: 'ACCESS_DENIED',
        message: 'Ce compte est désactivé.',
      })
      return null
    }
    if (admin && !user.isAdministrator) {
      recordAndSend(req, res, url, parsedBody, 403, {
        code: 'ADMIN_REQUIRED',
        message: 'Droits administrateur requis.',
      })
      return null
    }
    return { token, session, user }
  }

  async function handleApi(req, res, url, parsedBody) {
    const method = (req.method ?? 'GET').toUpperCase()
    const pathname = url.pathname

    if (method === 'GET' && pathname === '/api/health') {
      return recordAndSend(req, res, url, parsedBody, 200, { status: 'ok' })
    }

    if (method === 'GET' && pathname === '/api/showcase') {
      return recordAndSend(req, res, url, parsedBody, 200, {
        items: state.showcase,
      })
    }

    const showcasePosterMatch =
      /^\/api\/showcase\/([a-f0-9-]{32,36})\/poster$/i.exec(pathname)
    if (method === 'GET' && showcasePosterMatch) {
      const item = findItemById(showcasePosterMatch[1])
      if (!item) {
        return recordAndSend(req, res, url, parsedBody, 404, {
          code: 'POSTER_NOT_FOUND',
          message: 'Affiche introuvable.',
        })
      }
      const width = Number(url.searchParams.get('width') ?? 320)
      const svg = createSvgImage(
        item.Name,
        item._color ?? '#132238',
        width,
        Math.round(width * 1.5),
      )
      return recordAndSend(
        req,
        res,
        url,
        parsedBody,
        200,
        Buffer.from(svg, 'utf8'),
        {
          'Content-Type': 'image/svg+xml; charset=utf-8',
          'Cache-Control': 'public, max-age=300',
        },
      )
    }

    if (method === 'GET' && pathname === '/api/auth/options') {
      return recordAndSend(req, res, url, parsedBody, 200, {
        googleStartUrl: options.googleStartUrl ?? null,
      })
    }

    if (method === 'POST' && pathname === '/api/auth/register') {
      const body = parsedBody.json ?? {}
      const username =
        typeof body.username === 'string' ? body.username.trim() : ''
      const password = typeof body.password === 'string' ? body.password : ''
      if (
        username.length < 1 ||
        username.length > 255 ||
        password.length < 8 ||
        password.length > 1024
      ) {
        return recordAndSend(req, res, url, parsedBody, 400, {
          code: 'INVALID_INPUT',
          message: 'Vérifie les informations saisies.',
        })
      }
      const exists =
        state.users.some(
          (u) => u.username.toLowerCase() === username.toLowerCase(),
        ) ||
        state.registrations.some(
          (r) =>
            r.username.toLowerCase() === username.toLowerCase() &&
            r.status !== 'REJECTED',
        )
      if (exists) {
        return recordAndSend(req, res, url, parsedBody, 409, {
          code: 'USERNAME_UNAVAILABLE',
          message: 'Ce nom d’utilisateur est indisponible.',
        })
      }
      state.registrations.unshift({
        id: crypto.randomUUID(),
        username,
        method: 'PASSWORD',
        status: 'PENDING',
        googleEmail: null,
        googleName: null,
        createdAt: new Date().toISOString(),
        decidedAt: null,
        decidedBy: null,
        lastError: null,
        _password: password,
      })
      return recordAndSend(req, res, url, parsedBody, 201, {
        status: 'pending',
      })
    }

    if (method === 'POST' && pathname === '/api/auth/password') {
      if (authMode === 'invalid-credentials') {
        return recordAndSend(req, res, url, parsedBody, 401, {
          code: 'INVALID_CREDENTIALS',
          message: 'Identifiants invalides.',
        })
      }
      if (authMode === 'pending') {
        return recordAndSend(req, res, url, parsedBody, 200, {
          status: 'pending',
        })
      }
      if (authMode === 'rejected') {
        return recordAndSend(req, res, url, parsedBody, 200, {
          status: 'rejected',
        })
      }
      const body = parsedBody.json ?? {}
      const username =
        typeof body.username === 'string' ? body.username.trim() : ''
      const password = typeof body.password === 'string' ? body.password : ''

      const reg = state.registrations.find(
        (r) => r.username.toLowerCase() === username.toLowerCase(),
      )
      if (reg && reg.status === 'PENDING') {
        return recordAndSend(req, res, url, parsedBody, 200, {
          status: 'pending',
        })
      }
      if (reg && reg.status === 'REJECTED') {
        return recordAndSend(req, res, url, parsedBody, 200, {
          status: 'rejected',
        })
      }

      const user = state.users.find(
        (u) => u.username.toLowerCase() === username.toLowerCase(),
      )
      if (!user || !user.password || user.password !== password) {
        return recordAndSend(req, res, url, parsedBody, 401, {
          code: 'INVALID_CREDENTIALS',
          message: 'Identifiants invalides.',
        })
      }
      if (user.disabled) {
        return recordAndSend(req, res, url, parsedBody, 403, {
          code: 'ACCESS_DENIED',
          message: 'Ce compte est désactivé.',
        })
      }

      let token = Object.keys(state.sessions).find(
        (key) => state.sessions[key].userId === user.id,
      )
      if (!token) {
        token = `token-${user.username}-${crypto.randomUUID().slice(0, 8)}`
        state.sessions[token] = {
          userId: user.id,
          deviceId: `device-${user.id.slice(-4)}`,
        }
      }
      return recordAndSend(req, res, url, parsedBody, 200, {
        status: 'authenticated',
        session: {
          accessToken: token,
          deviceId: state.sessions[token].deviceId,
        },
      })
    }

    if (method === 'GET' && pathname === '/api/auth/google/start') {
      const target =
        authMode === 'google-error' ? '/?google=error' : '/?google=complete'
      return recordAndSend(req, res, url, parsedBody, 303, Buffer.alloc(0), {
        Location: target,
        'Set-Cookie':
          'hollyfilms_google=e2e-google-flow; Path=/api/auth/google; HttpOnly; SameSite=Lax',
      })
    }

    if (method === 'GET' && pathname === '/api/auth/google/callback') {
      const target =
        authMode === 'google-error' ? '/?google=error' : '/?google=complete'
      return recordAndSend(req, res, url, parsedBody, 303, Buffer.alloc(0), {
        Location: target,
        'Set-Cookie':
          'hollyfilms_google=e2e-google-flow; Path=/api/auth/google; HttpOnly; SameSite=Lax',
      })
    }

    if (method === 'POST' && pathname === '/api/auth/google/complete') {
      if (authMode === 'pending') {
        return recordAndSend(req, res, url, parsedBody, 200, {
          status: 'pending',
        })
      }
      if (authMode === 'rejected') {
        return recordAndSend(req, res, url, parsedBody, 200, {
          status: 'rejected',
        })
      }
      const cookie = String(req.headers.cookie ?? '')
      if (!cookie.includes('hollyfilms_google=')) {
        return recordAndSend(req, res, url, parsedBody, 401, {
          code: 'GOOGLE_EXPIRED',
          message: 'La session Google a expiré.',
        })
      }
      return recordAndSend(req, res, url, parsedBody, 200, {
        status: 'authenticated',
        session: {
          accessToken: 'token-member-0001',
          deviceId: state.sessions['token-member-0001'].deviceId,
        },
      })
    }

    // Profile
    if (pathname === '/api/profile') {
      const auth = requireAuth(req, res, url, parsedBody)
      if (!auth) return
      if (method === 'GET') {
        return recordAndSend(
          req,
          res,
          url,
          parsedBody,
          200,
          toProfileDto(auth.user),
        )
      }
    }

    if (pathname === '/api/profile/image') {
      const auth = requireAuth(req, res, url, parsedBody)
      if (!auth) return
      if (method === 'GET') {
        if (!auth.user.imageTag) {
          return recordAndSend(req, res, url, parsedBody, 404, {
            code: 'NOT_FOUND',
            message: 'Aucune photo.',
          })
        }
        return recordAndSend(
          req,
          res,
          url,
          parsedBody,
          200,
          getTinyPngBuffer(),
          {
            'Content-Type': 'image/png',
            'X-Content-Type-Options': 'nosniff',
          },
        )
      }
      if (method === 'PUT') {
        if (!auth.user.canEdit) {
          return recordAndSend(req, res, url, parsedBody, 403, {
            code: 'PREFERENCES_DISABLED',
            message: 'Modification du profil désactivée.',
          })
        }
        const body = parsedBody.json ?? {}
        const allowedTypes = ['image/jpeg', 'image/png', 'image/webp']
        const bytes =
          typeof body.data === 'string'
            ? Buffer.from(body.data, 'base64')
            : Buffer.alloc(0)
        const validSignature =
          body.type === 'image/jpeg'
            ? bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
            : body.type === 'image/png'
              ? bytes
                  .subarray(0, 8)
                  .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
              : body.type === 'image/webp'
                ? bytes.toString('ascii', 0, 4) === 'RIFF' &&
                  bytes.toString('ascii', 8, 12) === 'WEBP'
                : false
        if (
          !allowedTypes.includes(body.type) ||
          !validSignature ||
          bytes.length > 2_097_152
        ) {
          return recordAndSend(req, res, url, parsedBody, 400, {
            code: 'INVALID_IMAGE',
            message: 'Image invalide.',
          })
        }
        auth.user.imageTag = `avatar-${Date.now()}`
        return recordAndSend(req, res, url, parsedBody, 204)
      }
      if (method === 'DELETE') {
        auth.user.imageTag = null
        return recordAndSend(req, res, url, parsedBody, 204)
      }
    }

    if (method === 'PUT' && pathname === '/api/profile/password') {
      const auth = requireAuth(req, res, url, parsedBody)
      if (!auth) return
      if (auth.user.registrationMethod === 'GOOGLE' && !auth.user.hasPassword) {
        return recordAndSend(req, res, url, parsedBody, 409, {
          code: 'GOOGLE_PASSWORD',
          message: 'Ce compte utilise Google.',
        })
      }
      const body = parsedBody.json ?? {}
      if (
        !body.currentPassword ||
        !body.newPassword ||
        body.newPassword.length < 8
      ) {
        return recordAndSend(req, res, url, parsedBody, 400, {
          code: 'PASSWORD_REQUIRED',
          message: 'Mot de passe requis.',
        })
      }
      if (auth.user.password && body.currentPassword !== auth.user.password) {
        return recordAndSend(req, res, url, parsedBody, 400, {
          code: 'INVALID_PROFILE',
          message: 'Mot de passe actuel incorrect.',
        })
      }
      auth.user.password = body.newPassword
      auth.user.hasPassword = true
      return recordAndSend(req, res, url, parsedBody, 204)
    }

    // Media localizations
    if (method === 'GET' && pathname === '/api/media/localizations') {
      const auth = requireAuth(req, res, url, parsedBody)
      if (!auth) return
      const rawIds = (url.searchParams.get('ids') ?? '')
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean)
      const locale = url.searchParams.get('locale') ?? 'en'
      if (
        !rawIds.length ||
        rawIds.length > 12 ||
        !rawIds.every((id) => isHex32(id))
      ) {
        return recordAndSend(req, res, url, parsedBody, 400, {
          code: 'INVALID_INPUT',
          message: 'Identifiants média invalides.',
        })
      }
      const dict = state.localizations[locale] ?? {}
      const items = {}
      for (const id of rawIds) {
        const norm = id.toLowerCase()
        if (dict[norm]) {
          items[norm] = dict[norm]
        }
      }
      return recordAndSend(req, res, url, parsedBody, 200, {
        items,
        retry: false,
      })
    }

    // Media providers
    const providersMatch =
      /^\/api\/media\/([a-f0-9-]{32,36})\/providers$/i.exec(pathname)
    if (method === 'GET' && providersMatch) {
      const auth = requireAuth(req, res, url, parsedBody)
      if (!auth) return
      const itemId = normalizeId(providersMatch[1])
      const region = (url.searchParams.get('region') ?? 'FR').toUpperCase()
      const item = findItemById(itemId)
      if (!item) {
        return recordAndSend(req, res, url, parsedBody, 404, {
          code: 'NOT_FOUND',
          message: 'Média introuvable.',
        })
      }
      const hasTmdb = Boolean(item.ProviderIds?.Tmdb)
      const entry =
        state.providersByItem[itemId] ??
        (hasTmdb
          ? state.providersByItem['1'.repeat(32)]
          : state.providersByItem['2'.repeat(32)])
      const rawProviders =
        entry.status === 'ready' ? (entry.byRegion[region] ?? []) : []
      const providers = rawProviders.map((provider) => ({
        ...provider,
        offers:
          providerOfferMode === 'legacy'
            ? (provider.offers ?? []).map(
                (offer) => LEGACY_OFFERS[offer] ?? offer,
              )
            : (provider.offers ?? []),
      }))
      return recordAndSend(req, res, url, parsedBody, 200, {
        status: entry.status,
        region,
        regions: entry.regions,
        url: entry.url,
        providers,
      })
    }

    // Media reviews
    const reviewsMatch = /^\/api\/media\/([a-f0-9-]{32,36})\/reviews$/i.exec(
      pathname,
    )
    if (method === 'GET' && reviewsMatch) {
      const auth = requireAuth(req, res, url, parsedBody)
      if (!auth) return
      const itemId = normalizeId(reviewsMatch[1])
      const page = Math.max(1, Number(url.searchParams.get('page') ?? 1) || 1)
      const bucket = state.reviewsByItem[itemId] ?? {
        own: null,
        items: [],
        external: 'unmatched',
      }
      const all = [
        ...(bucket.own ? [bucket.own] : []),
        ...bucket.items.filter((r) => !r.own),
      ]
      const pageSize = 10
      const start = (page - 1) * pageSize
      const paged = all.slice(start, start + pageSize)
      return recordAndSend(req, res, url, parsedBody, 200, {
        items: paged,
        own: bucket.own,
        total: all.length,
        hasMore: start + pageSize < all.length,
        external: bucket.external,
      })
    }

    const singleReviewMatch =
      /^\/api\/media\/([a-f0-9-]{32,36})\/reviews?$/i.exec(pathname)
    if (singleReviewMatch) {
      const auth = requireAuth(req, res, url, parsedBody)
      if (!auth) return
      const itemId = normalizeId(singleReviewMatch[1])
      if (!state.reviewsByItem[itemId]) {
        state.reviewsByItem[itemId] = {
          own: null,
          items: [],
          external: 'ready',
        }
      }
      const bucket = state.reviewsByItem[itemId]
      if (method === 'PUT') {
        const body = parsedBody.json ?? {}
        const content =
          typeof body.content === 'string' ? body.content.trim() : ''
        const rating =
          typeof body.rating === 'number' &&
          body.rating >= 0 &&
          body.rating <= 10
            ? body.rating
            : null
        if (!content && rating === null) {
          return recordAndSend(req, res, url, parsedBody, 400, {
            code: 'EMPTY_REVIEW',
            message: 'Saisis un avis ou une note.',
          })
        }
        const review = {
          id: bucket.own?.id ?? `rev-${crypto.randomUUID().slice(0, 8)}`,
          author: auth.user.username,
          content,
          rating,
          date: new Date().toISOString(),
          source: 'HollyFilms',
          own: true,
        }
        bucket.own = review
        return recordAndSend(req, res, url, parsedBody, 200, review)
      }
      if (method === 'DELETE') {
        bucket.own = null
        return recordAndSend(req, res, url, parsedBody, 204)
      }
    }

    // Subtitles API
    const subLibMatch = /^\/api\/media\/([a-f0-9-]{32,36})\/subtitles$/i.exec(
      pathname,
    )
    if (method === 'GET' && subLibMatch) {
      const auth = requireAuth(req, res, url, parsedBody)
      if (!auth) return
      const itemId = normalizeId(subLibMatch[1])
      const item = findItemById(itemId)
      if (!item) {
        return recordAndSend(req, res, url, parsedBody, 404, {
          code: 'NOT_FOUND',
          message: 'Média introuvable.',
        })
      }
      const versions = (item.MediaSources ?? []).map((src) => ({
        id: src.Id,
        name: src.Name ?? item.Name,
        tracks: (src.MediaStreams ?? [])
          .filter((s) => s.Type === 'Subtitle')
          .map((s) => ({
            index: s.Index,
            title: s.DisplayTitle ?? s.Title ?? s.Language ?? 'Sous-titres',
            language: s.Language,
            codec: s.Codec,
            external: Boolean(s.IsExternal),
          })),
      }))
      const requests = state.subtitleRequests.filter(
        (r) => normalizeId(r.itemId) === itemId,
      )
      return recordAndSend(req, res, url, parsedBody, 200, {
        administrator: auth.user.isAdministrator,
        languages: [
          { code: 'fra', name: 'Français', iso2: 'fr' },
          { code: 'eng', name: 'English', iso2: 'en' },
          { code: 'zho', name: '中文', iso2: 'zh' },
          { code: 'spa', name: 'Español', iso2: 'es' },
        ],
        versions,
        requests,
      })
    }

    const subReqCreateMatch =
      /^\/api\/media\/([a-f0-9-]{32,36})\/subtitle-requests$/i.exec(pathname)
    if (method === 'POST' && subReqCreateMatch) {
      const auth = requireAuth(req, res, url, parsedBody)
      if (!auth) return
      const itemId = normalizeId(subReqCreateMatch[1])
      const item = findItemById(itemId)
      const body = parsedBody.json ?? {}
      if (!item || !body.sourceId || !body.language) {
        return recordAndSend(req, res, url, parsedBody, 400, {
          code: 'INVALID_INPUT',
          message: 'Demande de sous-titres invalide.',
        })
      }
      const created = {
        id: crypto.randomUUID(),
        itemId,
        sourceId: body.sourceId,
        itemName: item.Name,
        sourceName:
          item.MediaSources?.find((s) => s.Id === body.sourceId)?.Name ??
          item.Name,
        language: body.language,
        status: 'PENDING',
        createdAt: new Date().toISOString(),
        requester: auth.user.username,
      }
      state.subtitleRequests.unshift(created)
      return recordAndSend(req, res, url, parsedBody, 200, created)
    }

    if (
      method === 'GET' &&
      (pathname === '/api/subtitle-requests' ||
        pathname === '/api/admin/subtitle-requests')
    ) {
      const isAdminRoute = pathname.startsWith('/api/admin/')
      const auth = requireAuth(req, res, url, parsedBody, {
        admin: isAdminRoute,
      })
      if (!auth) return
      const statusFilter = url.searchParams.get('status')
      const page = Math.max(1, Number(url.searchParams.get('page') ?? 1) || 1)
      const filtered = statusFilter
        ? state.subtitleRequests.filter((r) => r.status === statusFilter)
        : state.subtitleRequests
      const pageSize = 20
      const start = (page - 1) * pageSize
      return recordAndSend(req, res, url, parsedBody, 200, {
        items: filtered.slice(start, start + pageSize),
        page,
        pages: Math.max(1, Math.ceil(filtered.length / pageSize)),
        total: filtered.length,
      })
    }

    const adminSubSearchMatch =
      /^\/api\/admin\/media\/([a-f0-9-]{32,36})\/subtitles\/search$/i.exec(
        pathname,
      )
    if (method === 'GET' && adminSubSearchMatch) {
      const auth = requireAuth(req, res, url, parsedBody, { admin: true })
      if (!auth) return
      const lang = url.searchParams.get('language')
      const perfect = url.searchParams.get('perfect') === 'true'
      const items = state.subtitleCandidates.filter(
        (c) => (!lang || c.language === lang) && (!perfect || c.hashMatch),
      )
      return recordAndSend(req, res, url, parsedBody, 200, { items })
    }

    const adminSubDownloadMatch =
      /^\/api\/admin\/media\/([a-f0-9-]{32,36})\/subtitles\/download$/i.exec(
        pathname,
      )
    if (method === 'POST' && adminSubDownloadMatch) {
      const auth = requireAuth(req, res, url, parsedBody, { admin: true })
      if (!auth) return
      const itemId = normalizeId(adminSubDownloadMatch[1])
      const body = parsedBody.json ?? {}
      let reqItem = body.requestId
        ? state.subtitleRequests.find((r) => r.id === body.requestId)
        : null
      if (!reqItem) {
        const item = findItemById(itemId)
        reqItem = {
          id: crypto.randomUUID(),
          itemId,
          sourceId: body.sourceId ?? '',
          itemName: item?.Name ?? 'Signal',
          sourceName: item?.Name ?? 'Signal',
          language: body.language ?? 'fra',
          status: 'DOWNLOADED',
          createdAt: new Date().toISOString(),
          decidedAt: new Date().toISOString(),
          requester: auth.user.username,
          decidedBy: auth.user.username,
        }
        state.subtitleRequests.unshift(reqItem)
      } else {
        reqItem.status = 'DOWNLOADED'
        reqItem.decidedAt = new Date().toISOString()
        reqItem.decidedBy = auth.user.username
      }
      return recordAndSend(req, res, url, parsedBody, 200, reqItem)
    }

    const adminSubRejectMatch =
      /^\/api\/admin\/subtitle-requests\/([^/]+)\/reject$/i.exec(pathname)
    if (method === 'POST' && adminSubRejectMatch) {
      const auth = requireAuth(req, res, url, parsedBody, { admin: true })
      if (!auth) return
      const id = decodeURIComponent(adminSubRejectMatch[1])
      const reqItem = state.subtitleRequests.find((r) => r.id === id)
      if (!reqItem) {
        return recordAndSend(req, res, url, parsedBody, 404, {
          code: 'NOT_FOUND',
          message: 'Demande introuvable.',
        })
      }
      reqItem.status = 'REJECTED'
      reqItem.decidedAt = new Date().toISOString()
      reqItem.decidedBy = auth.user.username
      return recordAndSend(req, res, url, parsedBody, 200, { ok: true })
    }

    // Subtitle Sync
    const subSyncJobItemMatch =
      /^\/api\/subtitle-sync\/([^/]+)\/([^/]+)\/([^/]+)\/([^/]+)\/jobs\/([^/]+)$/i.exec(
        pathname,
      )
    if (subSyncJobItemMatch) {
      const auth = requireAuth(req, res, url, parsedBody)
      if (!auth) return
      const jobId = decodeURIComponent(subSyncJobItemMatch[5])
      const job = state.subtitleSyncJobs[jobId] ?? {
        id: jobId,
        stage: 'ready',
        alignment: { scale: 1, shiftMs: 0 },
      }
      if (method === 'DELETE') {
        job.stage = 'cancelled'
      }
      return recordAndSend(req, res, url, parsedBody, 200, job)
    }

    const subSyncJobsMatch =
      /^\/api\/subtitle-sync\/([^/]+)\/([^/]+)\/([^/]+)\/([^/]+)\/jobs$/i.exec(
        pathname,
      )
    if (method === 'POST' && subSyncJobsMatch) {
      const auth = requireAuth(req, res, url, parsedBody)
      if (!auth) return
      const body = parsedBody.json ?? {}
      const jobId = `job-${crypto.randomUUID().slice(0, 8)}`
      const job = {
        id: jobId,
        stage: 'ready',
        processedSeconds: 120,
        alignment: { scale: 1, shiftMs: 250 },
        requestId: body.requestId ?? crypto.randomUUID(),
        draftRevision: body.draftRevision ?? 1,
      }
      state.subtitleSyncJobs[jobId] = job
      return recordAndSend(req, res, url, parsedBody, 200, job)
    }

    const subSyncMatch =
      /^\/api\/subtitle-sync\/([^/]+)\/([^/]+)\/([^/]+)\/([^/]+)$/i.exec(
        pathname,
      )
    if (subSyncMatch) {
      const auth = requireAuth(req, res, url, parsedBody)
      if (!auth) return
      const key = subSyncMatch.slice(1, 5).join(':')
      if (!state.subtitleSync[key]) {
        state.subtitleSync[key] = {
          fingerprint: '0'.repeat(64),
          revision: 1,
          correction: { automatic: null, manualMs: 0 },
          canAnalyze: true,
          job: null,
        }
      }
      const snapshot = state.subtitleSync[key]
      if (method === 'GET') {
        return recordAndSend(req, res, url, parsedBody, 200, snapshot)
      }
      if (method === 'PUT') {
        const body = parsedBody.json ?? {}
        if (
          typeof body.revision === 'number' &&
          body.revision !== snapshot.revision
        ) {
          return recordAndSend(req, res, url, parsedBody, 409, {
            code: 'SYNC_CONFLICT',
            message: 'La synchronisation a été modifiée ailleurs.',
          })
        }
        snapshot.revision += 1
        if (body.correction) snapshot.correction = body.correction
        return recordAndSend(req, res, url, parsedBody, 200, {
          revision: snapshot.revision,
        })
      }
    }

    // Media Requests (Seerr)
    if (method === 'GET' && pathname === '/api/requests/options') {
      const auth = requireAuth(req, res, url, parsedBody)
      if (!auth) return
      return recordAndSend(req, res, url, parsedBody, 200, {
        enabled: true,
        movies: true,
        series: true,
        ...(auth.user.isAdministrator
          ? { seerrUrl: 'https://seerr.hollyfilms.test' }
          : {}),
        services: [
          {
            id: 1,
            name: 'Radarr HD',
            type: 'movie',
            isDefault: true,
            is4k: false,
          },
          {
            id: 2,
            name: 'Sonarr HD',
            type: 'tv',
            isDefault: true,
            is4k: false,
          },
        ],
        counts: computeRequestCounts(),
      })
    }

    if (method === 'GET' && pathname === '/api/requests/search') {
      const auth = requireAuth(req, res, url, parsedBody)
      if (!auth) return
      const q = (url.searchParams.get('q') ?? '').trim().toLowerCase()
      const type = url.searchParams.get('type')
      const page = Math.max(1, Number(url.searchParams.get('page') ?? 1) || 1)
      const items = state.discoveryCatalog.filter((entry) => {
        if (type && entry.type !== type) return false
        if (!q || q.length < 2) return false
        return (
          entry.title.toLowerCase().includes(q) ||
          entry.overview.toLowerCase().includes(q)
        )
      })
      return recordAndSend(req, res, url, parsedBody, 200, {
        items,
        page,
        pages: 1,
      })
    }

    if (
      method === 'GET' &&
      (pathname === '/api/requests' || pathname === '/api/admin/media-requests')
    ) {
      const isAdminRoute = pathname === '/api/admin/media-requests'
      const auth = requireAuth(req, res, url, parsedBody, {
        admin: isAdminRoute,
      })
      if (!auth) return
      const filter = url.searchParams.get('filter') ?? 'all'
      const page = Math.max(1, Number(url.searchParams.get('page') ?? 1) || 1)
      const filtered = state.mediaRequests.filter((r) => {
        if (filter === 'pending') return r.status === 1
        if (filter === 'approved') return r.status === 2
        if (filter === 'processing') return r.status === 2
        if (filter === 'available') return r.status === 5
        if (filter === 'failed') return r.status === 4
        return true
      })
      const items = isAdminRoute
        ? filtered
        : filtered.map(({ admin: _admin, ...rest }) => rest)
      return recordAndSend(req, res, url, parsedBody, 200, {
        items,
        page,
        pages: 1,
        total: items.length,
        serviceErrors: [],
      })
    }

    if (method === 'POST' && pathname === '/api/requests') {
      const auth = requireAuth(req, res, url, parsedBody)
      if (!auth) return
      const body = parsedBody.json ?? {}
      const title = state.discoveryCatalog.find(
        (entry) => entry.id === body.id && entry.type === body.type,
      )
      if (!title) {
        return recordAndSend(req, res, url, parsedBody, 404, {
          code: 'NOT_FOUND',
          message: 'Titre introuvable.',
        })
      }
      if (
        state.mediaRequests.some(
          (r) =>
            r.title.id === title.id &&
            r.title.type === title.type &&
            r.status !== 3,
        )
      ) {
        return recordAndSend(req, res, url, parsedBody, 409, {
          code: 'REQUEST_EXISTS',
          message: 'Une demande existe déjà pour ce titre.',
        })
      }
      const reqId = state.nextRequestId++
      const seasons =
        title.type === 'tv'
          ? Array.isArray(body.seasons) && body.seasons.length
            ? body.seasons
            : (title.seasons?.map((s) => s.seasonNumber) ?? [1])
          : []
      title.requested = true
      title.requestId = reqId
      title.mediaStatus = 2
      const created = {
        id: reqId,
        title: { ...title },
        status: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        is4k: false,
        seasons,
        downloads: [],
        admin: {
          requestedBy: auth.user.username,
        },
      }
      state.mediaRequests.unshift(created)
      return recordAndSend(req, res, url, parsedBody, 200, created)
    }

    const deleteRequestMatch = /^\/api\/requests\/(\d+)$/i.exec(pathname)
    if (method === 'DELETE' && deleteRequestMatch) {
      const auth = requireAuth(req, res, url, parsedBody)
      if (!auth) return
      const id = Number(deleteRequestMatch[1])
      const idx = state.mediaRequests.findIndex((r) => r.id === id)
      if (idx === -1) {
        return recordAndSend(req, res, url, parsedBody, 404, {
          code: 'REQUEST_NOT_FOUND',
          message: 'Demande introuvable.',
        })
      }
      const removed = state.mediaRequests[idx]
      state.mediaRequests.splice(idx, 1)
      const disc = state.discoveryCatalog.find(
        (entry) => entry.id === removed.title.id,
      )
      if (disc) {
        disc.requested = false
        disc.requestId = undefined
        disc.mediaStatus = 1
      }
      return recordAndSend(req, res, url, parsedBody, 204)
    }

    const adminMediaReqActionMatch =
      /^\/api\/admin\/media-requests\/(\d+)\/(approve|decline|retry)$/i.exec(
        pathname,
      )
    if (method === 'POST' && adminMediaReqActionMatch) {
      const auth = requireAuth(req, res, url, parsedBody, { admin: true })
      if (!auth) return
      const id = Number(adminMediaReqActionMatch[1])
      const action = adminMediaReqActionMatch[2]
      const reqItem = state.mediaRequests.find((r) => r.id === id)
      if (!reqItem) {
        return recordAndSend(req, res, url, parsedBody, 404, {
          code: 'REQUEST_NOT_FOUND',
          message: 'Demande introuvable.',
        })
      }
      if (action === 'approve') reqItem.status = 2
      else if (action === 'decline') reqItem.status = 3
      else if (action === 'retry') reqItem.status = 2
      reqItem.updatedAt = new Date().toISOString()
      if (reqItem.admin) reqItem.admin.modifiedBy = auth.user.username
      return recordAndSend(req, res, url, parsedBody, 200, { ok: true })
    }

    // Notifications & Push
    if (method === 'GET' && pathname === '/api/notifications') {
      const auth = requireAuth(req, res, url, parsedBody)
      if (!auth) return
      const before = url.searchParams.get('before')
      const pageSize = 20
      let startIndex = 0
      if (before) {
        const idx = state.notifications.findIndex((n) => n.id === before)
        startIndex = idx >= 0 ? idx + 1 : state.notifications.length
      }
      const items = state.notifications.slice(startIndex, startIndex + pageSize)
      const nextCursor =
        startIndex + pageSize < state.notifications.length
          ? (items[items.length - 1]?.id ?? null)
          : null
      const unread = state.notifications.filter((n) => !n.readAt).length
      return recordAndSend(req, res, url, parsedBody, 200, {
        items,
        unread,
        nextCursor,
      })
    }

    if (method === 'POST' && pathname === '/api/notifications/read') {
      const auth = requireAuth(req, res, url, parsedBody)
      if (!auth) return
      const body = parsedBody.json ?? {}
      const now = new Date().toISOString()
      if (body.id) {
        const item = state.notifications.find((n) => n.id === body.id)
        if (item && !item.readAt) item.readAt = now
      } else {
        for (const item of state.notifications) {
          if (!item.readAt) item.readAt = now
        }
      }
      return recordAndSend(req, res, url, parsedBody, 204)
    }

    if (method === 'GET' && pathname === '/api/notifications/push') {
      const auth = requireAuth(req, res, url, parsedBody)
      if (!auth) return
      return recordAndSend(req, res, url, parsedBody, 200, {
        publicKey: options.pushPublicKey ?? null,
      })
    }

    if (method === 'POST' && pathname === '/api/notifications/push/status') {
      const auth = requireAuth(req, res, url, parsedBody)
      if (!auth) return
      const body = parsedBody.json ?? {}
      return recordAndSend(req, res, url, parsedBody, 200, {
        subscribed: state.pushSubscriptions.has(body.endpoint),
      })
    }

    if (pathname === '/api/notifications/push') {
      const auth = requireAuth(req, res, url, parsedBody)
      if (!auth) return
      const body = parsedBody.json ?? {}
      if (method === 'PUT' && body.endpoint) {
        state.pushSubscriptions.add(body.endpoint)
        return recordAndSend(req, res, url, parsedBody, 204)
      }
      if (method === 'DELETE' && body.endpoint) {
        state.pushSubscriptions.delete(body.endpoint)
        return recordAndSend(req, res, url, parsedBody, 204)
      }
    }

    if (method === 'POST' && pathname === '/api/notifications/push/test') {
      const auth = requireAuth(req, res, url, parsedBody)
      if (!auth) return
      const body = parsedBody.json ?? {}
      if (!state.pushSubscriptions.has(body.endpoint)) {
        return recordAndSend(req, res, url, parsedBody, 404, {
          code: 'PUSH_NOT_FOUND',
          message: 'Abonnement introuvable.',
        })
      }
      return recordAndSend(req, res, url, parsedBody, 204)
    }

    // Admin Registrations
    if (method === 'GET' && pathname === '/api/admin/registrations') {
      const auth = requireAuth(req, res, url, parsedBody, { admin: true })
      if (!auth) return
      return recordAndSend(
        req,
        res,
        url,
        parsedBody,
        200,
        state.registrations.map(({ _password, ...rest }) => rest),
      )
    }

    const adminRegActionMatch =
      /^\/api\/admin\/registrations\/([^/]+)\/(approve|reject)$/i.exec(pathname)
    if (method === 'POST' && adminRegActionMatch) {
      const auth = requireAuth(req, res, url, parsedBody, { admin: true })
      if (!auth) return
      const id = decodeURIComponent(adminRegActionMatch[1])
      const action = adminRegActionMatch[2]
      const reg = state.registrations.find((r) => r.id === id)
      if (!reg) {
        return recordAndSend(req, res, url, parsedBody, 404, {
          code: 'NOT_FOUND',
          message: 'Inscription introuvable.',
        })
      }
      reg.status = action === 'approve' ? 'ACTIVE' : 'REJECTED'
      reg.decidedAt = new Date().toISOString()
      reg.decidedBy = auth.user.username
      if (
        action === 'approve' &&
        !state.users.some(
          (u) => u.username.toLowerCase() === reg.username.toLowerCase(),
        )
      ) {
        const newId = (state.users.length + 1).toString(16).padStart(32, '0')
        state.users.push({
          ...state.users[0],
          id: newId,
          username: reg.username,
          displayName: reg.googleName ?? reg.username,
          password: reg._password ?? '',
          hasPassword: Boolean(reg._password),
          imageTag: null,
          isAdministrator: false,
          disabled: false,
          hidden: false,
          registrationMethod: reg.method,
          setupPending: false,
          google:
            reg.method === 'GOOGLE'
              ? { email: reg.googleEmail, picture: null }
              : null,
          lastActivityAt: null,
          policy: { ...state.users[0].policy },
        })
      }
      return recordAndSend(req, res, url, parsedBody, 204)
    }

    // Admin Users
    if (method === 'GET' && pathname === '/api/admin/users') {
      const auth = requireAuth(req, res, url, parsedBody, { admin: true })
      if (!auth) return
      return recordAndSend(
        req,
        res,
        url,
        parsedBody,
        200,
        state.users.map(toAdminUserDto),
      )
    }

    if (method === 'GET' && pathname === '/api/admin/users/options') {
      const auth = requireAuth(req, res, url, parsedBody, { admin: true })
      if (!auth) return
      return recordAndSend(
        req,
        res,
        url,
        parsedBody,
        200,
        state.adminUserOptions ?? {
          libraries: state.views.map((v) => ({ id: v.Id, name: v.Name })),
          channels: [],
          devices: [{ id: 'e2e-device-1', name: 'Navigateur Chrome' }],
          authenticationProviders: [
            { id: 'default-auth', name: 'HollyFilms (Local)' },
          ],
          passwordResetProviders: [
            { id: 'default-reset', name: 'Réinitialisation standard' },
          ],
          ratings: [
            { id: '0:', name: 'Tout public (TP)', value: 0, subValue: null },
            { id: '12:', name: '12 ans et plus', value: 12, subValue: null },
            { id: '16:', name: '16 ans et plus', value: 16, subValue: null },
            { id: '18:', name: '18 ans et plus', value: 18, subValue: null },
          ],
        },
      )
    }

    if (method === 'POST' && pathname === '/api/admin/users') {
      const auth = requireAuth(req, res, url, parsedBody, { admin: true })
      if (!auth) return
      const body = parsedBody.json ?? {}
      const username =
        typeof body.username === 'string' ? body.username.trim() : ''
      const password = typeof body.password === 'string' ? body.password : ''
      if (!username || password.length < 8) {
        return recordAndSend(req, res, url, parsedBody, 400, {
          code: 'INVALID_INPUT',
          message: 'Vérifie les informations saisies.',
        })
      }
      if (
        state.users.some(
          (u) => u.username.toLowerCase() === username.toLowerCase(),
        )
      ) {
        return recordAndSend(req, res, url, parsedBody, 409, {
          code: 'USERNAME_UNAVAILABLE',
          message: 'Ce nom d’utilisateur est indisponible.',
        })
      }
      const newId = (state.users.length + 10).toString(16).padStart(32, '0')
      state.users.push({
        ...state.users[0],
        id: newId,
        username,
        displayName: username,
        password,
        isAdministrator: false,
        disabled: false,
        hidden: false,
        canEdit: true,
        hasPassword: true,
        imageTag: null,
        registrationMethod: 'PASSWORD',
        setupPending: false,
        google: null,
        lastActivityAt: null,
        policy: { ...state.users[0].policy },
      })
      return recordAndSend(req, res, url, parsedBody, 204)
    }

    const adminUserSubMatch =
      /^\/api\/admin\/users\/([a-f0-9-]{32,36})\/(access|policy|username|password)$/i.exec(
        pathname,
      )
    if (method === 'PUT' && adminUserSubMatch) {
      const auth = requireAuth(req, res, url, parsedBody, { admin: true })
      if (!auth) return
      const targetId = normalizeId(adminUserSubMatch[1])
      const action = adminUserSubMatch[2]
      const target = state.users.find((u) => normalizeId(u.id) === targetId)
      if (!target) {
        return recordAndSend(req, res, url, parsedBody, 404, {
          code: 'USER_NOT_FOUND',
          message: 'Compte introuvable.',
        })
      }
      if (target.setupPending) {
        return recordAndSend(req, res, url, parsedBody, 409, {
          code: 'USER_SETUP_PENDING',
          message: 'Ce compte attend la fin de son inscription.',
        })
      }
      const body = parsedBody.json ?? {}
      if (action === 'access') {
        if (target.isAdministrator) {
          return recordAndSend(req, res, url, parsedBody, 403, {
            code: 'USER_ACCESS_PROTECTED',
            message: 'L’accès de ce compte est protégé.',
          })
        }
        target.disabled = Boolean(body.disabled)
        target.policy.IsDisabled = target.disabled
        return recordAndSend(req, res, url, parsedBody, 204)
      }
      if (action === 'policy') {
        const nextPolicy = body.policy ?? {}
        target.policy = { ...target.policy, ...nextPolicy }
        if (typeof nextPolicy.IsAdministrator === 'boolean') {
          target.isAdministrator = nextPolicy.IsAdministrator
        }
        if (typeof nextPolicy.IsDisabled === 'boolean') {
          target.disabled = nextPolicy.IsDisabled
        }
        if (typeof nextPolicy.IsHidden === 'boolean') {
          target.hidden = nextPolicy.IsHidden
        }
        return recordAndSend(req, res, url, parsedBody, 204)
      }
      if (action === 'username') {
        const nextName =
          typeof body.username === 'string' ? body.username.trim() : ''
        if (!nextName) {
          return recordAndSend(req, res, url, parsedBody, 400, {
            code: 'INVALID_INPUT',
            message: 'Nom invalide.',
          })
        }
        target.username = nextName
        target.displayName = nextName
        return recordAndSend(req, res, url, parsedBody, 204)
      }
      if (action === 'password') {
        if (typeof body.password !== 'string' || body.password.length < 8) {
          return recordAndSend(req, res, url, parsedBody, 400, {
            code: 'INVALID_INPUT',
            message: 'Mot de passe trop court.',
          })
        }
        target.password = body.password
        target.hasPassword = true
        return recordAndSend(req, res, url, parsedBody, 204)
      }
    }

    const adminUserMatch = /^\/api\/admin\/users\/([a-f0-9-]{32,36})$/i.exec(
      pathname,
    )
    if (adminUserMatch) {
      const auth = requireAuth(req, res, url, parsedBody, { admin: true })
      if (!auth) return
      const targetId = normalizeId(adminUserMatch[1])
      const idx = state.users.findIndex((u) => normalizeId(u.id) === targetId)
      if (idx === -1) {
        return recordAndSend(req, res, url, parsedBody, 404, {
          code: 'USER_NOT_FOUND',
          message: 'Compte introuvable.',
        })
      }
      const target = state.users[idx]
      if (method === 'GET') {
        const isCurrentUser = normalizeId(auth.user.id) === targetId
        const canEdit = !target.setupPending
        const isGoogle = target.registrationMethod === 'GOOGLE'
        return recordAndSend(req, res, url, parsedBody, 200, {
          ...toAdminUserDto(target),
          policy: target.policy,
          isCurrentUser,
          canEdit,
          canRename: canEdit && !isGoogle,
          canChangePassword: canEdit && !isCurrentUser && !isGoogle,
          canChangeRole: canEdit && !isCurrentUser,
          canChangeProviders: canEdit && !isCurrentUser && !isGoogle,
          canDelete: canEdit && !isCurrentUser,
        })
      }
      if (method === 'DELETE') {
        if (normalizeId(auth.user.id) === targetId) {
          return recordAndSend(req, res, url, parsedBody, 403, {
            code: 'USER_ACCESS_PROTECTED',
            message: 'Impossible de supprimer votre propre compte.',
          })
        }
        state.users.splice(idx, 1)
        return recordAndSend(req, res, url, parsedBody, 204)
      }
    }

    return recordAndSend(req, res, url, parsedBody, 404, {
      code: 'NOT_FOUND',
      message: `API route not found: ${method} ${pathname}`,
    })
  }

  async function handleJellyfin(req, res, url, parsedBody) {
    const method = (req.method ?? 'GET').toUpperCase()
    const subPath = url.pathname.replace(/^\/jellyfin/, '') || '/'

    if (method === 'GET' && subPath === '/System/Info/Public') {
      return recordAndSend(req, res, url, parsedBody, 200, {
        Version: '12.4.0',
        ServerName: 'HollyFilms',
        Id: state.serverId,
        StartupWizardCompleted: true,
      })
    }

    if (
      method === 'GET' &&
      (subPath === '/GetUtcTime' || subPath === '/System/Time/Utc')
    ) {
      const now = new Date().toISOString()
      return recordAndSend(req, res, url, parsedBody, 200, {
        RequestReceptionTime: now,
        ResponseTransmissionTime: now,
      })
    }

    const auth = requireAuth(req, res, url, parsedBody)
    if (!auth) return

    if (method === 'GET' && subPath === '/Users/Me') {
      return recordAndSend(req, res, url, parsedBody, 200, toUserDto(auth.user))
    }

    if (method === 'POST' && subPath === '/Sessions/Logout') {
      if (authMode === 'error-logout') {
        return recordAndSend(req, res, url, parsedBody, 500, {
          code: 'LOGOUT_FAILED',
          message: 'Erreur lors de la déconnexion.',
        })
      }
      return recordAndSend(req, res, url, parsedBody, 204)
    }

    if (method === 'GET' && subPath === '/UserViews') {
      return recordAndSend(req, res, url, parsedBody, 200, {
        Items: state.views,
      })
    }

    if (
      method === 'GET' &&
      (subPath === '/Items' || /^\/Users\/[^/]+\/Items$/i.test(subPath))
    ) {
      const parentId = normalizeId(url.searchParams.get('parentId') ?? '')
      const isFavorite = url.searchParams.get('isFavorite') === 'true'
      const isPlayedParam = url.searchParams.get('isPlayed')
      const includeTypesRaw = url.searchParams.get('includeItemTypes') ?? ''
      const includeTypes = includeTypesRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
      const genresRaw = url.searchParams.get('genres') ?? ''
      const genresFilter = genresRaw
        .split('|')
        .flatMap((part) => part.split(','))
        .map((g) => g.trim().toLowerCase())
        .filter(Boolean)
      const yearsRaw = url.searchParams.get('years') ?? ''
      const yearsFilter = yearsRaw
        .split(',')
        .map((y) => Number(y.trim()))
        .filter((y) => Number.isFinite(y) && y > 0)
      const searchTerm = (url.searchParams.get('searchTerm') ?? '')
        .trim()
        .toLowerCase()
      const idsRaw = url.searchParams.get('ids') ?? ''
      const idsFilter = idsRaw
        .split(',')
        .map((id) => normalizeId(id))
        .filter(Boolean)
      const personIdsRaw = url.searchParams.get('personIds') ?? ''
      const personFilter = personIdsRaw
        .split(',')
        .map((id) => normalizeId(id))
        .filter(Boolean)
      const startIndex = Math.max(
        0,
        Number(url.searchParams.get('startIndex') ?? 0) || 0,
      )
      const limit = Math.max(
        1,
        Number(url.searchParams.get('limit') ?? 100) || 100,
      )
      const sortBy = (url.searchParams.get('sortBy') ?? 'DateCreated')
        .split(',')[0]
        .trim()
      const sortOrder = (url.searchParams.get('sortOrder') ?? 'Descending')
        .split(',')[0]
        .trim()

      let pool = [...state.movies, ...state.series]
      if (parentId) {
        const col = state.collections.find(
          (c) => normalizeId(c.Id) === parentId,
        )
        const view = state.views.find((v) => normalizeId(v.Id) === parentId)
        if (col) {
          pool = col._itemIds.map((id) => findItemById(id)).filter(Boolean)
        } else if (view?.CollectionType === 'boxsets') {
          pool = [...state.collections]
        } else if (view?.CollectionType === 'movies') {
          pool = [...state.movies]
        } else if (view?.CollectionType === 'tvshows') {
          pool = [...state.series]
        }
      } else if (includeTypes.includes('BoxSet')) {
        pool = [...state.collections]
      }

      if (includeTypes.length) {
        pool = pool.filter((item) => includeTypes.includes(item.Type))
      }
      if (idsFilter.length) {
        pool = findAllItems().filter((item) =>
          idsFilter.includes(normalizeId(item.Id)),
        )
      }
      if (isFavorite) {
        pool = pool.filter((item) => item.UserData?.IsFavorite === true)
      }
      if (isPlayedParam === 'true' || isPlayedParam === 'false') {
        const wantPlayed = isPlayedParam === 'true'
        pool = pool.filter(
          (item) => Boolean(item.UserData?.Played) === wantPlayed,
        )
      }
      if (genresFilter.length) {
        pool = pool.filter((item) =>
          (item.Genres ?? []).some((g) =>
            genresFilter.includes(String(g).toLowerCase()),
          ),
        )
      }
      if (yearsFilter.length) {
        pool = pool.filter((item) => yearsFilter.includes(item.ProductionYear))
      }
      if (personFilter.length) {
        pool = pool.filter((item) =>
          (item.People ?? []).some((p) =>
            personFilter.includes(normalizeId(p.Id)),
          ),
        )
      }
      if (searchTerm) {
        pool = pool.filter((item) => {
          const haystack = [
            item.Name,
            item.Overview,
            ...(item.Genres ?? []),
            ...(item.Tags ?? []),
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
          return haystack.includes(searchTerm)
        })
      }

      const dir = sortOrder === 'Ascending' ? 1 : -1
      pool.sort((a, b) => {
        if (sortBy === 'SortName') {
          return (
            String(a.SortName ?? a.Name).localeCompare(
              String(b.SortName ?? b.Name),
              'fr',
            ) * dir
          )
        }
        if (sortBy === 'CommunityRating') {
          return ((a.CommunityRating ?? 0) - (b.CommunityRating ?? 0)) * dir
        }
        if (sortBy === 'ProductionYear') {
          return ((a.ProductionYear ?? 0) - (b.ProductionYear ?? 0)) * dir
        }
        return (
          String(a.DateCreated ?? '').localeCompare(
            String(b.DateCreated ?? ''),
          ) * dir
        )
      })

      const paged = pool.slice(startIndex, startIndex + limit)
      return recordAndSend(req, res, url, parsedBody, 200, {
        Items: paged,
        TotalRecordCount: pool.length,
      })
    }

    if (
      method === 'GET' &&
      (subPath === '/UserItems/Resume' ||
        /^\/Users\/[^/]+\/Items\/Resume$/i.test(subPath))
    ) {
      const includeTypesRaw = url.searchParams.get('includeItemTypes') ?? ''
      const includeTypes = includeTypesRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
      const limit = Math.max(
        1,
        Number(url.searchParams.get('limit') ?? 12) || 12,
      )
      const episodes = Object.values(state.episodesBySeries).flat()
      let resumePool = [...episodes, ...state.movies].filter(
        (item) =>
          (item.UserData?.PlaybackPositionTicks ?? 0) > 0 &&
          !item.UserData?.Played,
      )
      if (includeTypes.length) {
        resumePool = resumePool.filter((item) =>
          includeTypes.includes(item.Type),
        )
      }
      return recordAndSend(req, res, url, parsedBody, 200, {
        Items: resumePool.slice(0, limit),
        TotalRecordCount: resumePool.length,
      })
    }

    const itemSimilarMatch = /^\/Items\/([a-f0-9-]{32,36})\/Similar$/i.exec(
      subPath,
    )
    if (method === 'GET' && itemSimilarMatch) {
      const id = normalizeId(itemSimilarMatch[1])
      const similar = state.similarByItem[id] ?? []
      return recordAndSend(req, res, url, parsedBody, 200, { Items: similar })
    }

    const itemCollectionsMatch =
      /^\/Items\/([a-f0-9-]{32,36})\/Collections$/i.exec(subPath)
    if (method === 'GET' && itemCollectionsMatch) {
      const id = normalizeId(itemCollectionsMatch[1])
      const cols = state.collections.filter((col) =>
        col._itemIds.some((entryId) => normalizeId(entryId) === id),
      )
      return recordAndSend(req, res, url, parsedBody, 200, { Items: cols })
    }

    const themeVideosMatch = /^\/Items\/([a-f0-9-]{32,36})\/ThemeVideos$/i.exec(
      subPath,
    )
    if (method === 'GET' && themeVideosMatch) {
      return recordAndSend(req, res, url, parsedBody, 200, { Items: [] })
    }

    const localTrailersMatch =
      /^\/Items\/([a-f0-9-]{32,36})\/LocalTrailers$/i.exec(subPath)
    if (method === 'GET' && localTrailersMatch) {
      const id = normalizeId(localTrailersMatch[1])
      // Jellyfin LocalTrailers returns a top-level BaseItemDto[] array
      return recordAndSend(
        req,
        res,
        url,
        parsedBody,
        200,
        state.trailersByItem[id] ?? [],
      )
    }

    const itemImageMatch =
      /^\/Items\/([a-f0-9-]{32,36})\/Images\/([^/]+)(?:\/(\d+))?$/i.exec(
        subPath,
      )
    if (method === 'GET' && itemImageMatch) {
      const id = normalizeId(itemImageMatch[1])
      const imageType = itemImageMatch[2]
      const item = findItemById(id)
      const person = item ? null : findPersonById(id)
      const label = item?.Name ?? person?.Name ?? 'HollyFilms'
      if (imageType.toLowerCase() === 'logo') {
        return recordAndSend(
          req,
          res,
          url,
          parsedBody,
          200,
          getTinyPngBuffer(),
          {
            'Content-Type': 'image/png',
            'Cache-Control': 'public, max-age=300',
          },
        )
      }
      const isLandscape = ['Backdrop', 'Thumb', 'Chapter'].includes(imageType)
      const maxWidth = Number(
        url.searchParams.get('maxWidth') ?? (isLandscape ? 640 : 320),
      )
      const height = isLandscape
        ? Math.round((maxWidth * 9) / 16)
        : Math.round(maxWidth * 1.5)
      const svg = createSvgImage(
        label,
        item?._color ?? '#164b68',
        maxWidth,
        height,
      )
      return recordAndSend(
        req,
        res,
        url,
        parsedBody,
        200,
        Buffer.from(svg, 'utf8'),
        {
          'Content-Type': 'image/svg+xml; charset=utf-8',
          'Cache-Control': 'public, max-age=300',
        },
      )
    }

    const userImageMatch = /^\/Users\/[^/]+\/Images\/([^/]+)$/i.exec(subPath)
    if (method === 'GET' && userImageMatch) {
      return recordAndSend(req, res, url, parsedBody, 200, getTinyPngBuffer(), {
        'Content-Type': 'image/png',
        'Cache-Control': 'public, max-age=300',
      })
    }

    const itemDetailMatch =
      /^\/(?:Users\/[^/]+\/)?Items\/([a-f0-9-]{32,36})$/i.exec(subPath)
    if (method === 'GET' && itemDetailMatch) {
      const item = findItemById(itemDetailMatch[1])
      if (!item) {
        return recordAndSend(req, res, url, parsedBody, 404, {
          code: 'NOT_FOUND',
          message: 'Élément introuvable.',
        })
      }
      return recordAndSend(req, res, url, parsedBody, 200, item)
    }

    const favoriteMatch =
      /^\/(?:UserFavoriteItems|Users\/[^/]+\/FavoriteItems)\/([a-f0-9-]{32,36})$/i.exec(
        subPath,
      )
    if (favoriteMatch && (method === 'POST' || method === 'DELETE')) {
      const item = findItemById(favoriteMatch[1])
      if (!item) {
        return recordAndSend(req, res, url, parsedBody, 404, {
          code: 'NOT_FOUND',
          message: 'Élément introuvable.',
        })
      }
      const nextFav = method === 'POST'
      item.UserData = { ...(item.UserData ?? {}), IsFavorite: nextFav }
      return recordAndSend(req, res, url, parsedBody, 200, {
        IsFavorite: nextFav,
      })
    }

    const playedMatch =
      /^\/(?:UserPlayedItems|Users\/[^/]+\/PlayedItems)\/([a-f0-9-]{32,36})$/i.exec(
        subPath,
      )
    if (playedMatch && (method === 'POST' || method === 'DELETE')) {
      const item = findItemById(playedMatch[1])
      if (!item) {
        return recordAndSend(req, res, url, parsedBody, 404, {
          code: 'NOT_FOUND',
          message: 'Élément introuvable.',
        })
      }
      const nextPlayed = method === 'POST'
      item.UserData = {
        ...(item.UserData ?? {}),
        Played: nextPlayed,
        PlaybackPositionTicks: nextPlayed
          ? 0
          : (item.UserData?.PlaybackPositionTicks ?? 0),
      }
      return recordAndSend(req, res, url, parsedBody, 200, {
        Played: nextPlayed,
      })
    }

    // Shows: Seasons, Episodes, NextUp
    const showSeasonsMatch = /^\/Shows\/([a-f0-9-]{32,36})\/Seasons$/i.exec(
      subPath,
    )
    if (method === 'GET' && showSeasonsMatch) {
      const seriesId = normalizeId(showSeasonsMatch[1])
      const seasons = state.seasonsBySeries[seriesId] ?? []
      return recordAndSend(req, res, url, parsedBody, 200, {
        Items: seasons,
        TotalRecordCount: seasons.length,
      })
    }

    const showEpisodesMatch = /^\/Shows\/([a-f0-9-]{32,36})\/Episodes$/i.exec(
      subPath,
    )
    if (method === 'GET' && showEpisodesMatch) {
      const seriesId = normalizeId(showEpisodesMatch[1])
      let episodes = state.episodesBySeries[seriesId] ?? []
      const seasonId = url.searchParams.get('seasonId')
      const seasonNum = url.searchParams.get('season')
      if (seasonId) {
        episodes = episodes.filter(
          (ep) => normalizeId(ep.SeasonId) === normalizeId(seasonId),
        )
      }
      if (seasonNum != null && seasonNum !== '') {
        episodes = episodes.filter(
          (ep) => ep.ParentIndexNumber === Number(seasonNum),
        )
      }
      const startIndex = Math.max(
        0,
        Number(url.searchParams.get('startIndex') ?? 0) || 0,
      )
      const limit = Math.max(
        1,
        Number(url.searchParams.get('limit') ?? 100) || 100,
      )
      return recordAndSend(req, res, url, parsedBody, 200, {
        Items: episodes.slice(startIndex, startIndex + limit),
        TotalRecordCount: episodes.length,
      })
    }

    if (method === 'GET' && subPath === '/Shows/NextUp') {
      const seriesId = normalizeId(url.searchParams.get('seriesId') ?? '')
      const episodes = seriesId
        ? (state.episodesBySeries[seriesId] ?? [])
        : Object.values(state.episodesBySeries).flat()
      const next =
        episodes.find(
          (ep) =>
            (ep.UserData?.PlaybackPositionTicks ?? 0) > 0 &&
            !ep.UserData?.Played,
        ) ??
        episodes.find((ep) => !ep.UserData?.Played) ??
        episodes[0]
      return recordAndSend(req, res, url, parsedBody, 200, {
        Items: next ? [next] : [],
      })
    }

    // PlaybackInfo
    const playbackInfoMatch =
      /^\/Items\/([a-f0-9-]{32,36})\/PlaybackInfo$/i.exec(subPath)
    if (method === 'POST' && playbackInfoMatch) {
      const item = findItemById(playbackInfoMatch[1])
      if (!item) {
        return recordAndSend(req, res, url, parsedBody, 404, {
          code: 'NOT_FOUND',
          message: 'Média introuvable.',
        })
      }
      const sources = item.MediaSources ?? [
        {
          Id: item.Id,
          Name: item.Name,
          Container: 'mp4',
          SupportsDirectPlay: true,
          SupportsDirectStream: true,
          SupportsTranscoding: true,
          RunTimeTicks: item.RunTimeTicks ?? 120 * 10_000_000,
          MediaStreams: item.MediaStreams ?? [],
        },
      ]
      return recordAndSend(req, res, url, parsedBody, 200, {
        MediaSources: sources,
        PlaySessionId: `play-${crypto.randomUUID().slice(0, 12)}`,
      })
    }

    // Video/Audio stream with HTTP Range 206 support
    const streamMatch =
      /^\/(?:Videos|Audio)\/([a-f0-9-]{32,36})\/stream(?:\.[a-z0-9]+)?$/i.exec(
        subPath,
      )
    if ((method === 'GET' || method === 'HEAD') && streamMatch) {
      const item = findItemById(streamMatch[1])
      if (!item) {
        return recordAndSend(req, res, url, parsedBody, 404, {
          code: 'NOT_FOUND',
          message: 'Média introuvable.',
        })
      }
      const mp4 = getSampleMp4Buffer()
      const total = mp4.length
      const rangeHeader = req.headers.range
      const baseHeaders = {
        'Accept-Ranges': 'bytes',
        'Content-Type': 'video/mp4',
        'Cache-Control': 'no-store',
      }
      if (rangeHeader) {
        const match = /^bytes=(\d+)-(\d*)$/i.exec(String(rangeHeader).trim())
        if (!match) {
          return recordAndSend(
            req,
            res,
            url,
            parsedBody,
            416,
            Buffer.alloc(0),
            { 'Content-Range': `bytes */${total}` },
          )
        }
        const start = Number(match[1])
        const requestedEnd = match[2] ? Number(match[2]) : total - 1
        const end = Math.min(total - 1, requestedEnd)
        if (start >= total || start > end) {
          return recordAndSend(
            req,
            res,
            url,
            parsedBody,
            416,
            Buffer.alloc(0),
            { 'Content-Range': `bytes */${total}` },
          )
        }
        const slice = mp4.subarray(start, end + 1)
        return recordAndSend(req, res, url, parsedBody, 206, slice, {
          ...baseHeaders,
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Content-Length': String(slice.length),
        })
      }
      return recordAndSend(req, res, url, parsedBody, 200, mp4, {
        ...baseHeaders,
        'Content-Length': String(total),
      })
    }

    const additionalPartsMatch =
      /^\/Videos\/([a-f0-9-]{32,36})\/AdditionalParts$/i.exec(subPath)
    if (method === 'GET' && additionalPartsMatch) {
      return recordAndSend(req, res, url, parsedBody, 200, { Items: [] })
    }

    const trickplayMatch =
      /^\/Videos\/([a-f0-9-]{32,36})\/Trickplay\/\d+\/\d+\.jpg$/i.exec(subPath)
    if (method === 'GET' && trickplayMatch) {
      return recordAndSend(
        req,
        res,
        url,
        parsedBody,
        200,
        getTinyJpegBuffer(),
        {
          'Content-Type': 'image/jpeg',
          'Cache-Control': 'public, max-age=300',
        },
      )
    }

    const mediaSegmentsMatch = /^\/MediaSegments\/([a-f0-9-]{32,36})$/i.exec(
      subPath,
    )
    if (method === 'GET' && mediaSegmentsMatch) {
      const id = normalizeId(mediaSegmentsMatch[1])
      return recordAndSend(req, res, url, parsedBody, 200, {
        Items: state.segmentsByItem[id] ?? [],
      })
    }

    const lyricsMatch = /^\/Audio\/([a-f0-9-]{32,36})\/Lyrics$/i.exec(subPath)
    if (method === 'GET' && lyricsMatch) {
      return recordAndSend(req, res, url, parsedBody, 200, {
        Lyrics: state.lyrics,
      })
    }

    const subtitleStreamMatch =
      /^\/Videos\/([a-f0-9-]{32,36})\/([a-f0-9-]{32,36})\/Subtitles\/(\d+)\/\d+\/Stream\.([a-z0-9]+)$/i.exec(
        subPath,
      )
    if (method === 'GET' && subtitleStreamMatch) {
      const item = findItemById(subtitleStreamMatch[1])
      const sourceId = normalizeId(subtitleStreamMatch[2])
      const streamIndex = Number(subtitleStreamMatch[3])
      const ext = subtitleStreamMatch[4].toLowerCase()
      const source = item?.MediaSources?.find(
        (s) => normalizeId(s.Id) === sourceId,
      )
      const stream = source?.MediaStreams?.find((s) => s.Index === streamIndex)
      const lang = stream?.Language ?? 'fra'
      const vtt = state.subtitlesVtt[lang] ?? state.subtitlesVtt.fra
      if (ext === 'ass' || ext === 'ssa') {
        const ass = toAssPayload([vtt.split('\n')[3] ?? 'Sous-titre'])
        return recordAndSend(
          req,
          res,
          url,
          parsedBody,
          200,
          Buffer.from(ass, 'utf8'),
          { 'Content-Type': 'text/plain; charset=utf-8' },
        )
      }
      if (ext === 'srt') {
        return recordAndSend(
          req,
          res,
          url,
          parsedBody,
          200,
          Buffer.from(vttToSrt(vtt), 'utf8'),
          { 'Content-Type': 'text/plain; charset=utf-8' },
        )
      }
      return recordAndSend(
        req,
        res,
        url,
        parsedBody,
        200,
        Buffer.from(vtt, 'utf8'),
        { 'Content-Type': 'text/vtt; charset=utf-8' },
      )
    }

    // Sessions & Playback reporting
    if (
      method === 'POST' &&
      (subPath === '/Sessions/Playing' ||
        subPath === '/Sessions/Playing/Progress' ||
        subPath === '/Sessions/Playing/Stopped' ||
        subPath === '/Sessions/Progress' ||
        subPath === '/Sessions/Stopped' ||
        subPath === '/Sessions/Capabilities/Full')
    ) {
      const body = parsedBody.json ?? {}
      if (subPath !== '/Sessions/Capabilities/Full') {
        state.playbackReports.push({
          type: subPath,
          itemId: body.ItemId,
          positionTicks: body.PositionTicks,
          audioStreamIndex: body.AudioStreamIndex,
          subtitleStreamIndex: body.SubtitleStreamIndex,
          isPaused: body.IsPaused,
        })
        if (body.ItemId && typeof body.PositionTicks === 'number') {
          const item = findItemById(body.ItemId)
          if (item) {
            item.UserData = {
              ...(item.UserData ?? {}),
              PlaybackPositionTicks: body.PositionTicks,
            }
          }
        }
      }
      return recordAndSend(req, res, url, parsedBody, 204)
    }

    if (method === 'GET' && subPath === '/Sessions') {
      return recordAndSend(req, res, url, parsedBody, 200, [
        {
          Id: 'sess-active-1',
          DeviceName: 'HollyFilms Web',
          Client: 'HollyFilms',
          UserName: auth.user.username,
          SupportsRemoteControl: true,
        },
      ])
    }

    if (
      method === 'POST' &&
      /^\/Sessions\/[^/]+\/(?:Playing|Command)\/[^/]+$/i.test(subPath)
    ) {
      return recordAndSend(req, res, url, parsedBody, 204)
    }

    if (
      (method === 'DELETE' && subPath === '/Videos/ActiveEncodings') ||
      (method === 'POST' && subPath === '/LiveStreams/Close')
    ) {
      return recordAndSend(req, res, url, parsedBody, 204)
    }

    // SyncPlay
    if (method === 'GET' && subPath === '/SyncPlay/List') {
      return recordAndSend(req, res, url, parsedBody, 200, state.syncPlayGroups)
    }

    if (method === 'POST' && subPath === '/SyncPlay/New') {
      const body = parsedBody.json ?? {}
      const group = {
        GroupId: crypto.randomUUID(),
        GroupName: body.GroupName || 'HollyFilms',
        State: 'Idle',
        Participants: [auth.user.username],
        LastUpdatedAt: new Date().toISOString(),
      }
      state.syncPlayGroups.push(group)
      return recordAndSend(req, res, url, parsedBody, 200, group)
    }

    if (method === 'POST' && subPath.startsWith('/SyncPlay/')) {
      return recordAndSend(req, res, url, parsedBody, 204)
    }

    return recordAndSend(req, res, url, parsedBody, 404, {
      code: 'NOT_FOUND',
      message: `Jellyfin route not found: ${method} ${subPath}`,
    })
  }

  async function handleStatic(req, res, url) {
    const pathname = url.pathname
    let filePath = safeResolveWithin(distDir, pathname)
    if (!filePath) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('Forbidden')
      return
    }
    let stat = await fsp.stat(filePath).catch(() => null)
    if (stat?.isDirectory()) {
      const indexInside = path.join(filePath, 'index.html')
      const idxStat = await fsp.stat(indexInside).catch(() => null)
      if (idxStat?.isFile()) {
        filePath = indexInside
        stat = idxStat
      }
    }

    if (!stat?.isFile()) {
      if (!pathname.startsWith('/assets/') && isSpaRoute(pathname)) {
        filePath = indexHtmlPath
        stat = await fsp.stat(filePath)
      } else {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
        res.end('Not found')
        return
      }
    }

    const ext = path.extname(filePath).toLowerCase()
    const mime = MIME_TYPES[ext] ?? 'application/octet-stream'
    const rawBuffer = await fsp.readFile(filePath)
    const headers = {
      'Content-Type': mime,
      'Cache-Control':
        ext === '.html'
          ? 'no-store'
          : pathname.startsWith('/assets/')
            ? 'public, max-age=31536000, immutable'
            : 'no-cache',
    }
    const acceptEncoding = String(req.headers['accept-encoding'] ?? '')
    if (
      GZIP_EXTENSIONS.has(ext) &&
      rawBuffer.length > 1024 &&
      acceptEncoding.includes('gzip')
    ) {
      const gz = gzipSync(rawBuffer)
      res.writeHead(200, {
        ...headers,
        'Content-Encoding': 'gzip',
        'Content-Length': gz.length,
      })
      res.end(req.method === 'HEAD' ? undefined : gz)
      return
    }
    res.writeHead(200, { ...headers, 'Content-Length': rawBuffer.length })
    res.end(req.method === 'HEAD' ? undefined : rawBuffer)
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      if (url.pathname.startsWith('/api/')) {
        const parsedBody = await readRequestBody(req)
        await handleApi(req, res, url, parsedBody)
        return
      }
      if (url.pathname.startsWith('/jellyfin/')) {
        const parsedBody = await readRequestBody(req)
        await handleJellyfin(req, res, url, parsedBody)
        return
      }
      await handleStatic(req, res, url)
    } catch (error) {
      if (!res.headersSent) {
        res.writeHead(500, {
          'Content-Type': 'application/json; charset=utf-8',
        })
      }
      res.end(
        JSON.stringify({
          code: 'INTERNAL_ERROR',
          message: error instanceof Error ? error.message : String(error),
        }),
      )
    }
  })

  server.on('upgrade', (req, socket) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (url.pathname !== '/jellyfin/socket') {
      socket.destroy()
      return
    }
    const key = req.headers['sec-websocket-key']
    if (typeof key !== 'string' || !key) {
      socket.destroy()
      return
    }
    const accept = crypto
      .createHash('sha1')
      .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest('base64')

    socket.write(
      [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${accept}`,
        '',
        '',
      ].join('\r\n'),
    )

    wsClients.add(socket)
    socket.write(
      encodeWsTextFrame(
        JSON.stringify({ MessageType: 'ForceKeepAlive', Data: 60 }),
      ),
    )

    let pending = Buffer.alloc(0)
    socket.on('data', (chunk) => {
      pending = Buffer.concat([pending, chunk])
      const { frames, remaining } = parseWsFrames(pending)
      pending = remaining
      for (const frame of frames) {
        if (frame.opcode === 0x8) {
          socket.end(Buffer.from([0x88, 0x00]))
          wsClients.delete(socket)
          return
        }
        if (frame.opcode === 0x9) {
          socket.write(encodeWsPongFrame(frame.payload))
          continue
        }
        if (frame.opcode === 0x1) {
          const text = frame.payload.toString('utf8')
          try {
            const msg = JSON.parse(text)
            if (msg?.MessageType === 'KeepAlive') {
              socket.write(
                encodeWsTextFrame(JSON.stringify({ MessageType: 'KeepAlive' })),
              )
            }
          } catch {
            // Ignore malformed client messages
          }
        }
      }
    })
    socket.on('error', () => {
      wsClients.delete(socket)
    })
    socket.on('close', () => {
      wsClients.delete(socket)
    })
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(options.port ?? 0, '127.0.0.1', resolve)
  })
  const address = server.address()
  const baseUrl = `http://127.0.0.1:${address.port}`

  return {
    baseUrl,
    get state() {
      return state
    },
    requestsLog,
    getRequestCount,
    setAuthMode,
    setProviderOffersMode,
    resetState,
    broadcastWs(message) {
      const frame = encodeWsTextFrame(JSON.stringify(message))
      for (const socket of wsClients) {
        if (!socket.destroyed) socket.write(frame)
      }
    },
    async close() {
      for (const socket of wsClients) {
        socket.destroy()
      }
      wsClients.clear()
      await new Promise((resolve) => server.close(resolve))
    },
  }
}
