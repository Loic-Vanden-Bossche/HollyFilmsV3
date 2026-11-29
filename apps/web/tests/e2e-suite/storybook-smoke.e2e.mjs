import assert from 'node:assert/strict'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'
import { after, before, describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { VIEWPORT_PRESETS, launchBrowser } from './helpers/browser.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const STORYBOOK_DIR = path.resolve(
  process.env.HOLLYFILMS_STORYBOOK_STATIC_DIR ||
    path.resolve(HERE, '../../storybook-static'),
)
const INDEX_PATH = path.join(STORYBOOK_DIR, 'index.json')

const TARGET_STORY_IDS = [
  'ui-commandes-de-lecture--playing',
  'ui-recherche-résultats--results',
]

// Stories whose component intentionally returns null for their empty-props fixture.
const ALLOW_EMPTY_ROOT_STORIES = new Set(['ui-langues-audio--missing'])

const STORY_TIMEOUT_MS = 20_000
const SUITE_SWEEP_TIMEOUT_MS = 300_000
const CONCURRENCY = Math.max(
  1,
  Math.min(8, Number(process.env.STORYBOOK_SMOKE_CONCURRENCY || 4) || 4),
)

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
  '.webm': 'video/webm',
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

const RANGE_EXTENSIONS = new Set(['.webm'])

function safeResolveWithin(rootDir, pathname) {
  let decoded
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    return null
  }
  const cleanPath = decoded.replace(/^\/+/, '')
  const resolved = path.resolve(rootDir, cleanPath)
  const rootWithSep = rootDir.endsWith(path.sep) ? rootDir : rootDir + path.sep
  if (resolved !== rootDir && !resolved.startsWith(rootWithSep)) {
    return null
  }
  return resolved
}

function parseByteRange(rangeHeader, totalBytes) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(String(rangeHeader ?? '').trim())
  if (!match) return null
  const [, rawStart, rawEnd] = match
  if (!rawStart && !rawEnd) return null

  let start
  let end
  if (!rawStart) {
    const suffixLength = Number(rawEnd)
    if (!Number.isFinite(suffixLength) || suffixLength <= 0) return null
    start = Math.max(0, totalBytes - suffixLength)
    end = totalBytes - 1
  } else {
    start = Number(rawStart)
    end = rawEnd ? Number(rawEnd) : totalBytes - 1
  }

  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start < 0 ||
    start >= totalBytes ||
    end < start
  ) {
    return 'unsatisfiable'
  }
  return { start, end: Math.min(end, totalBytes - 1) }
}

async function createStorybookStaticServer(rootDir) {
  const resolvedDir = path.resolve(rootDir)
  if (!fs.existsSync(resolvedDir)) {
    throw new Error(`Storybook static directory does not exist: ${resolvedDir}`)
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
        if (url.pathname === '/favicon.ico') {
          res.writeHead(204)
          res.end()
          return
        }
        // spaFallback: false — static Storybook assets/pages must exist on disk
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
        res.end('Not found')
        return
      }

      const ext = path.extname(target).toLowerCase()
      const mime = MIME_TYPES[ext] ?? 'application/octet-stream'
      const body = await fsp.readFile(target)
      const isHead = req.method === 'HEAD'
      const baseHeaders = {
        'Content-Type': mime,
        'Cache-Control':
          ext === '.html' || ext === '.json'
            ? 'no-store'
            : url.pathname.startsWith('/assets/')
              ? 'public, max-age=31536000, immutable'
              : 'no-cache',
      }

      if (RANGE_EXTENSIONS.has(ext)) {
        baseHeaders['Accept-Ranges'] = 'bytes'
      }

      const rangeHeader = req.headers.range
      if (rangeHeader) {
        const parsed = parseByteRange(rangeHeader, body.length)
        if (parsed === 'unsatisfiable') {
          res.writeHead(416, {
            ...baseHeaders,
            'Content-Range': `bytes */${body.length}`,
          })
          res.end()
          return
        }
        if (parsed) {
          const chunk = body.subarray(parsed.start, parsed.end + 1)
          res.writeHead(206, {
            ...baseHeaders,
            'Accept-Ranges': 'bytes',
            'Content-Range': `bytes ${parsed.start}-${parsed.end}/${body.length}`,
            'Content-Length': chunk.length,
          })
          res.end(isHead ? undefined : chunk)
          return
        }
      }

      const acceptEncoding = String(req.headers['accept-encoding'] ?? '')
      if (
        GZIP_EXTENSIONS.has(ext) &&
        body.length > 1024 &&
        acceptEncoding.includes('gzip')
      ) {
        const gz = gzipSync(body)
        res.writeHead(200, {
          ...baseHeaders,
          'Content-Encoding': 'gzip',
          'Content-Length': gz.length,
        })
        res.end(isHead ? undefined : gz)
        return
      }

      res.writeHead(200, { ...baseHeaders, 'Content-Length': body.length })
      res.end(isHead ? undefined : body)
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end(String(error))
    }
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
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

async function installStorybookChannelTrap(context) {
  await context.addInitScript(() => {
    try {
      window.localStorage.clear()
      window.sessionStorage.clear()
    } catch {
      // Ignore storage failures on opaque origins.
    }

    const serializeErr = (err) => {
      if (err === null || err === undefined) return 'Unknown Storybook error'
      if (typeof err === 'string') return err
      if (typeof err === 'object') {
        const headline = [err.name, err.message, err.title, err.description]
          .filter((part) => typeof part === 'string' && part.trim().length > 0)
          .join(': ')
        if (headline) return headline
        try {
          return JSON.stringify(err)
        } catch {
          return String(err)
        }
      }
      return String(err)
    }

    const smoke = (window.__sbSmoke = {
      installed: true,
      rendered: false,
      finished: null,
      missing: false,
      playErrors: [],
      renderErrors: [],
    })

    const attachChannel = (channel) => {
      if (
        !channel ||
        typeof channel.on !== 'function' ||
        channel.__sbSmokeAttached
      ) {
        return
      }
      channel.__sbSmokeAttached = true
      channel.on('storyRendered', () => {
        smoke.rendered = true
      })
      channel.on('storyFinished', (payload) => {
        smoke.finished = payload ?? { status: 'unknown', reporters: [] }
      })
      channel.on('playFunctionThrewException', (err) => {
        smoke.playErrors.push(serializeErr(err))
      })
      channel.on('unhandledErrorsWhilePlaying', (errs) => {
        const list = Array.isArray(errs) ? errs : [errs]
        for (const item of list) {
          smoke.playErrors.push(serializeErr(item))
        }
      })
      channel.on('storyErrored', (err) => {
        smoke.renderErrors.push(serializeErr(err))
      })
      channel.on('storyThrewException', (err) => {
        smoke.renderErrors.push(serializeErr(err))
      })
      channel.on('storyMissing', (storyId) => {
        smoke.missing = true
        smoke.renderErrors.push(
          `storyMissing${storyId ? `: ${String(storyId)}` : ''}`,
        )
      })
    }

    let currentChannel = globalThis.__STORYBOOK_ADDONS_CHANNEL__
    if (currentChannel) {
      attachChannel(currentChannel)
    }

    try {
      Object.defineProperty(globalThis, '__STORYBOOK_ADDONS_CHANNEL__', {
        configurable: true,
        enumerable: true,
        get() {
          return currentChannel
        },
        set(nextChannel) {
          currentChannel = nextChannel
          attachChannel(nextChannel)
        },
      })
    } catch {
      // Fallback if global property is non-configurable.
    }
  })
}

async function runStorySmoke(page, baseUrl, entry) {
  const hasPlay = Array.isArray(entry.tags) && entry.tags.includes('play-fn')
  const pageErrors = []
  const consoleErrors = []
  const httpErrors = []
  const requestFailures = []

  const onPageError = (error) => {
    pageErrors.push(error?.message || String(error))
  }
  const onConsole = (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(message.text())
    }
  }
  const onResponse = (response) => {
    const status = response.status()
    if (status < 400) return
    try {
      const reqPath = new URL(response.url()).pathname
      if (reqPath === '/favicon.ico' && status === 404) return
    } catch {
      // Keep non-URL entries.
    }
    httpErrors.push({ status, url: response.url() })
  }
  const onRequestFailed = (request) => {
    requestFailures.push({
      url: request.url(),
      error: request.failure()?.errorText ?? 'failed',
    })
  }

  if (page.url() !== 'about:blank') {
    await page.goto('about:blank', {
      waitUntil: 'load',
      timeout: STORY_TIMEOUT_MS,
    })
  }

  page.on('pageerror', onPageError)
  page.on('console', onConsole)
  page.on('response', onResponse)
  page.on('requestfailed', onRequestFailed)

  const reasons = []
  try {
    const storyUrl = `${baseUrl}/iframe.html?id=${encodeURIComponent(entry.id)}&viewMode=story`
    await page.goto(storyUrl, {
      waitUntil: 'domcontentloaded',
      timeout: STORY_TIMEOUT_MS,
    })

    await page.waitForFunction(
      () => {
        const smoke = window.__sbSmoke
        const body = document.body
        return Boolean(
          smoke?.finished ||
          smoke?.missing ||
          (smoke?.renderErrors?.length ?? 0) > 0 ||
          body?.classList.contains('sb-show-errordisplay') ||
          body?.classList.contains('sb-show-nopreview'),
        )
      },
      null,
      { timeout: STORY_TIMEOUT_MS },
    )

    // Allow one animation frame + macrotask tick for trailing play/console errors to flush.
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => setTimeout(resolve, 0)),
        ),
    )

    const snapshot = await page.evaluate(() => {
      const body = document.body
      const root = document.querySelector('#storybook-root')
      const errorMessage =
        document.querySelector('#error-message')?.textContent?.trim() ?? ''
      const rootHasContent =
        (root?.childElementCount ?? 0) > 0 ||
        (root?.textContent?.trim().length ?? 0) > 0
      const hasBodyPortal =
        document.querySelector(
          'body > dialog[open], body > [role="dialog"], body > [data-base-ui-portal], body > [data-floating-ui-portal]',
        ) !== null

      return {
        smoke: window.__sbSmoke ?? null,
        hasErrorDisplay: Boolean(
          body?.classList.contains('sb-show-errordisplay'),
        ),
        hasNoPreview: Boolean(body?.classList.contains('sb-show-nopreview')),
        hasMain: Boolean(body?.classList.contains('sb-show-main')),
        errorMessage,
        rootHasContent,
        hasBodyPortal,
      }
    })

    const smoke = snapshot.smoke
    if (!smoke?.installed) {
      reasons.push('__sbSmoke channel trap did not install')
    }
    if (smoke?.missing) {
      reasons.push('Storybook emitted storyMissing')
    }
    if (!smoke?.finished) {
      reasons.push('Storybook did not emit storyFinished')
    } else {
      if (smoke.finished.status !== 'success') {
        reasons.push(
          `storyFinished status=${JSON.stringify(smoke.finished.status)}`,
        )
      }
      const failedReporters = Array.isArray(smoke.finished.reporters)
        ? smoke.finished.reporters.filter((r) => r?.status === 'failed')
        : []
      if (failedReporters.length > 0) {
        reasons.push(
          `storyFinished failed reporters: ${JSON.stringify(failedReporters)}`,
        )
      }
    }
    if ((smoke?.playErrors?.length ?? 0) > 0) {
      reasons.push(`playErrors: ${smoke.playErrors.join(' | ')}`)
    }
    if ((smoke?.renderErrors?.length ?? 0) > 0) {
      reasons.push(`renderErrors: ${smoke.renderErrors.join(' | ')}`)
    }
    if (snapshot.hasErrorDisplay) {
      reasons.push(
        `body has sb-show-errordisplay${snapshot.errorMessage ? ` (${snapshot.errorMessage})` : ''}`,
      )
    }
    if (snapshot.hasNoPreview) {
      reasons.push('body has sb-show-nopreview')
    }
    if (snapshot.errorMessage && !snapshot.hasErrorDisplay) {
      reasons.push(`#error-message non-empty: ${snapshot.errorMessage}`)
    }
    if (!snapshot.hasMain) {
      reasons.push('body missing sb-show-main')
    }
    const allowEmptyRoot =
      ALLOW_EMPTY_ROOT_STORIES.has(entry.id) &&
      Boolean(smoke?.rendered) &&
      smoke?.finished?.status === 'success' &&
      !snapshot.hasErrorDisplay &&
      !snapshot.hasNoPreview
    if (
      !snapshot.rootHasContent &&
      !snapshot.hasBodyPortal &&
      !allowEmptyRoot
    ) {
      reasons.push('#storybook-root is empty and no body portal/dialog is open')
    }
  } catch (error) {
    reasons.push(
      `navigation/wait failure: ${error instanceof Error ? error.message : String(error)}`,
    )
  } finally {
    page.off('pageerror', onPageError)
    page.off('console', onConsole)
    page.off('response', onResponse)
    page.off('requestfailed', onRequestFailed)
    await page
      .goto('about:blank', {
        waitUntil: 'load',
        timeout: STORY_TIMEOUT_MS,
      })
      .catch(() => {})
  }

  if (pageErrors.length > 0) {
    reasons.push(`pageErrors: ${pageErrors.join(' | ')}`)
  }
  if (consoleErrors.length > 0) {
    reasons.push(`consoleErrors: ${consoleErrors.join(' | ')}`)
  }
  if (httpErrors.length > 0) {
    reasons.push(
      `httpErrors: ${httpErrors.map((e) => `${e.status} ${e.url}`).join(' | ')}`,
    )
  }
  if (requestFailures.length > 0) {
    reasons.push(
      `requestFailures: ${requestFailures.map((e) => `${e.error} ${e.url}`).join(' | ')}`,
    )
  }

  return {
    ok: reasons.length === 0,
    id: entry.id,
    title: entry.title,
    importPath: entry.importPath,
    hasPlay,
    reasons,
  }
}

function formatFailures(failures) {
  return failures
    .map(
      (f, index) =>
        `${index + 1}. ${f.id} (${f.title} @ ${f.importPath}${f.hasPlay ? ', play-fn' : ''}):\n   - ${f.reasons.join('\n   - ')}`,
    )
    .join('\n')
}

describe('Storybook Static & Play Smoke Sweep', () => {
  let manifest = null
  let storyEntries = []
  let groups = new Set()
  let staticServer = null
  let browser = null

  async function openIsolatedStoryContext() {
    const ctx = await browser.newContext({
      ...VIEWPORT_PRESETS.desktop,
      locale: 'fr-FR',
      serviceWorkers: 'block',
    })
    await installStorybookChannelTrap(ctx)
    return ctx
  }

  before(async () => {
    assert.equal(
      fs.existsSync(INDEX_PATH),
      true,
      `Storybook index.json not found at ${INDEX_PATH}. Run "corepack yarn build-storybook" first or set HOLLYFILMS_STORYBOOK_STATIC_DIR.`,
    )
    const raw = await fsp.readFile(INDEX_PATH, 'utf8')
    manifest = JSON.parse(raw)
    assert.ok(
      typeof manifest?.v === 'number' && manifest.v >= 5,
      `Expected Storybook index.json v >= 5, got ${manifest?.v}`,
    )
    assert.ok(
      manifest.entries && typeof manifest.entries === 'object',
      'Expected Storybook index.json entries map',
    )

    storyEntries = Object.values(manifest.entries).filter(
      (entry) => entry && entry.type === 'story',
    )
    groups = new Set(storyEntries.map((entry) => entry.importPath))

    staticServer = await createStorybookStaticServer(STORYBOOK_DIR)
    browser = await launchBrowser()
  })

  after(async () => {
    await browser?.close().catch(() => {})
    await staticServer?.close().catch(() => {})
  })

  test('[M4][P2-07] Manifest covers >= 77 story groups & includes target play stories', () => {
    assert.ok(
      groups.size >= 77,
      `Expected >= 77 Storybook story groups (importPath), found ${groups.size}`,
    )
    assert.ok(
      storyEntries.length >= 77,
      `Expected >= 77 story entries, found ${storyEntries.length}`,
    )

    for (const targetId of TARGET_STORY_IDS) {
      const entry = manifest.entries[targetId]
      assert.equal(
        entry?.type,
        'story',
        `Expected target story ${targetId} to exist with type === 'story'`,
      )
      assert.equal(
        Array.isArray(entry.tags) && entry.tags.includes('play-fn'),
        true,
        `Expected target story ${targetId} to declare 'play-fn' tag`,
      )
    }
  })

  test(
    '[M4][P2-07] Targeted verification of previously failing play stories',
    { timeout: 60_000 },
    async () => {
      const targetEntries = TARGET_STORY_IDS.map((id) => manifest.entries[id])
      const ctx = await openIsolatedStoryContext()
      const page = await ctx.newPage()
      const failures = []
      try {
        for (const entry of targetEntries) {
          const result = await runStorySmoke(page, staticServer.baseUrl, entry)
          if (!result.ok) {
            failures.push(result)
          }
        }
      } finally {
        await page.close().catch(() => {})
        await ctx.close().catch(() => {})
      }

      assert.equal(
        failures.length,
        0,
        `Previously failing target stories failed smoke check (${failures.length}/${targetEntries.length}):\n${formatFailures(failures)}`,
      )
    },
  )

  test(
    '[M4][P2-07] All remaining storybook-static stories render and execute play functions cleanly',
    { timeout: SUITE_SWEEP_TIMEOUT_MS },
    async () => {
      const targetSet = new Set(TARGET_STORY_IDS)
      const remainingStories = storyEntries.filter(
        (entry) => !targetSet.has(entry.id),
      )
      assert.ok(
        remainingStories.length > 0,
        'Expected remaining stories beyond the two target stories',
      )

      const workerCount = Math.min(CONCURRENCY, remainingStories.length)
      const workers = await Promise.all(
        Array.from({ length: workerCount }, async () => {
          const ctx = await openIsolatedStoryContext()
          const page = await ctx.newPage()
          return { ctx, page }
        }),
      )
      const candidateFailures = []
      let nextIndex = 0

      try {
        await Promise.all(
          workers.map(async (worker) => {
            while (nextIndex < remainingStories.length) {
              const currentIndex = nextIndex
              nextIndex += 1
              const entry = remainingStories[currentIndex]
              if (worker.page.isClosed()) {
                worker.page = await worker.ctx.newPage()
              }
              const result = await runStorySmoke(
                worker.page,
                staticServer.baseUrl,
                entry,
              )
              if (!result.ok) {
                candidateFailures.push({ entry, result })
              }
            }
          }),
        )
      } finally {
        await Promise.all(
          workers.map(async (worker) => {
            await worker.page.close().catch(() => {})
            await worker.ctx.close().catch(() => {})
          }),
        )
      }

      // Re-verify any failures from multi-worker execution sequentially in an
      // isolated context so CPU contention does not produce false-positive play timeouts.
      let failures = candidateFailures.map((item) => item.result)
      if (workerCount > 1 && candidateFailures.length > 0) {
        failures = []
        const verifyCtx = await openIsolatedStoryContext()
        let verifyPage = await verifyCtx.newPage()
        try {
          for (const { entry } of candidateFailures) {
            if (verifyPage.isClosed()) {
              verifyPage = await verifyCtx.newPage()
            }
            const verified = await runStorySmoke(
              verifyPage,
              staticServer.baseUrl,
              entry,
            )
            if (!verified.ok) {
              failures.push(verified)
            }
          }
        } finally {
          await verifyPage.close().catch(() => {})
          await verifyCtx.close().catch(() => {})
        }
      }

      assert.equal(
        failures.length,
        0,
        `${failures.length}/${remainingStories.length} Storybook stories failed smoke check:\n${formatFailures(failures)}`,
      )
    },
  )
})
