import { chromium } from 'playwright'

export const VIEWPORT_PRESETS = {
  desktop: {
    viewport: { width: 1440, height: 900 },
    isMobile: false,
    hasTouch: false,
    deviceScaleFactor: 1,
  },
  tablet: {
    viewport: { width: 768, height: 1024 },
    isMobile: false,
    hasTouch: false,
    deviceScaleFactor: 1,
  },
  mobile: {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  },
  narrow: {
    viewport: { width: 320, height: 568 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  },
}

const CONTEXT_LOCALES = {
  fr: 'fr-FR',
  en: 'en-US',
  'zh-Hans': 'zh-CN',
}

export function resolveViewportPreset(preset = 'desktop') {
  if (typeof preset === 'string') {
    return VIEWPORT_PRESETS[preset] ?? VIEWPORT_PRESETS.desktop
  }
  return preset
}

export function resolveContextLocale(locale = 'fr') {
  return CONTEXT_LOCALES[locale] ?? locale
}

export async function launchBrowser(options = {}) {
  const args = [
    '--disable-features=HardwareMediaKeyHandling',
    ...(options.args ?? []),
  ]
  return chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome',
    headless: options.headless ?? true,
    args,
  })
}

export async function installNavStamp(page) {
  return page.evaluate(() => {
    if (!window.__e2eNavStamp) {
      window.__e2eNavStamp = `${Math.random().toString(36).slice(2)}-${Date.now()}`
    }
    return window.__e2eNavStamp
  })
}

export async function getNavStamp(page) {
  return page.evaluate(() => window.__e2eNavStamp ?? null)
}

export async function getWebGLSpyState(page) {
  return page.evaluate(() => {
    const spy = window.__e2eWebGLSpy
    if (!spy) {
      return {
        installed: false,
        contexts: [],
        activeCount: 0,
        loseContextCalls: 0,
      }
    }
    const contexts = spy.contexts.map((entry) => {
      const lost =
        entry.lost ||
        (entry.gl && typeof entry.gl.isContextLost === 'function'
          ? entry.gl.isContextLost()
          : false)
      return {
        id: entry.id,
        contextType: entry.contextType,
        powerPreference: entry.powerPreference,
        canvasClass: entry.canvasClass,
        canvasConnected: Boolean(entry.canvas?.isConnected),
        lost,
        loseContextCalled: entry.loseContextCalled,
        createdAt: entry.createdAt,
      }
    })
    return {
      installed: true,
      contexts,
      activeCount: contexts.filter((c) => !c.lost).length,
      loseContextCalls: spy.loseContextCalls,
    }
  })
}

export async function getLongTasks(page) {
  return page.evaluate(() => window.__e2eLongTasks ?? [])
}

export async function openAppContext(browser, options = {}) {
  const presetConfig = resolveViewportPreset(options.preset)
  const contextOptions = {
    ...presetConfig,
    locale: resolveContextLocale(options.locale ?? 'fr'),
    serviceWorkers: options.serviceWorkers ?? 'block',
  }

  if (options.forcedColors) {
    contextOptions.forcedColors = options.forcedColors
  }
  if (options.reducedMotion) {
    contextOptions.reducedMotion = options.reducedMotion
  }

  const context = await browser.newContext(contextOptions)

  if (
    Array.isArray(options.navigatorLanguages) &&
    options.navigatorLanguages.length
  ) {
    const langs = options.navigatorLanguages
    await context.addInitScript((languages) => {
      Object.defineProperty(Navigator.prototype, 'languages', {
        configurable: true,
        get: () => Object.freeze([...languages]),
      })
      Object.defineProperty(Navigator.prototype, 'language', {
        configurable: true,
        get: () => languages[0],
      })
    }, langs)
  }

  if (
    options.session !== undefined ||
    options.language !== undefined ||
    options.performanceProfile !== undefined ||
    options.skipIntro
  ) {
    await context.addInitScript(
      ({ session, language, performanceProfile, skipIntro }) => {
        try {
          if (session !== undefined) {
            window.localStorage.setItem(
              'hollyfilms.jellyfin.session',
              JSON.stringify(session),
            )
          }
          if (language !== undefined) {
            window.localStorage.setItem('hollyfilms.language', language)
          }
          if (performanceProfile && performanceProfile.userId) {
            const rawBase = performanceProfile.baseUrl
              ? performanceProfile.baseUrl.endsWith('/jellyfin')
                ? performanceProfile.baseUrl
                : new URL('/jellyfin', performanceProfile.baseUrl).href
              : new URL('/jellyfin', window.location.origin).href
            const key = `hollyfilms:performance:v1:${encodeURIComponent(rawBase)}:${encodeURIComponent(performanceProfile.userId)}`
            window.localStorage.setItem(key, performanceProfile.profile)
          }
          if (skipIntro) {
            window.sessionStorage.setItem('hollyfilms.home.intro.seen', '1')
            window.sessionStorage.setItem('hollyfilms.intro.seen', '1')
          }
        } catch {
          // Storage is unavailable on opaque origins such as about:blank.
        }
      },
      {
        session: options.session,
        language: options.language,
        performanceProfile: options.performanceProfile,
        skipIntro: Boolean(options.skipIntro),
      },
    )
  }

  if (options.spyWebGL) {
    await context.addInitScript(() => {
      const spy = (window.__e2eWebGLSpy = {
        contexts: [],
        loseContextCalls: 0,
      })
      let nextId = 1
      const originalGetContext = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function getContextSpy(
        contextType,
        attributes,
      ) {
        const ctx = originalGetContext.call(this, contextType, attributes)
        if (contextType === 'webgl2' || contextType === 'webgl') {
          const entry = {
            id: nextId++,
            contextType,
            powerPreference: attributes?.powerPreference ?? null,
            canvasClass:
              typeof this.className === 'string' ? this.className : '',
            canvas: this,
            gl: ctx,
            lost: !ctx,
            loseContextCalled: false,
            createdAt: performance.now(),
          }
          spy.contexts.push(entry)
          this.addEventListener('webglcontextlost', () => {
            entry.lost = true
          })
          if (ctx && typeof ctx.getExtension === 'function') {
            const origGetExt = ctx.getExtension.bind(ctx)
            ctx.getExtension = function getExtensionSpy(name) {
              const ext = origGetExt(name)
              if (
                name === 'WEBGL_lose_context' &&
                ext &&
                typeof ext.loseContext === 'function' &&
                !ext.__e2eWrapped
              ) {
                const origLose = ext.loseContext.bind(ext)
                ext.loseContext = function loseContextSpy() {
                  entry.loseContextCalled = true
                  entry.lost = true
                  spy.loseContextCalls += 1
                  return origLose()
                }
                ext.__e2eWrapped = true
              }
              return ext
            }
          }
        }
        return ctx
      }
    })
  }

  if (options.trackLongTasks) {
    await context.addInitScript(() => {
      const tasks = (window.__e2eLongTasks = [])
      if (typeof PerformanceObserver === 'function') {
        try {
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              tasks.push({
                name: entry.name,
                startTime: entry.startTime,
                duration: entry.duration,
              })
            }
          }).observe({ type: 'longtask', buffered: true })
        } catch {
          // Ignore if longtask observer is unsupported.
        }
      }
    })
  }

  const page = await context.newPage()

  let mediaCdp = null
  if (options.reducedTransparency) {
    mediaCdp = await context.newCDPSession(page)
    await mediaCdp.send('Emulation.setEmulatedMedia', {
      features: [
        {
          name: 'prefers-reduced-transparency',
          value: options.reducedTransparency,
        },
      ],
    })
  }

  const errors = {
    pageErrors: [],
    consoleErrors: [],
    serverErrors: [],
    requestFailures: [],
  }
  let navCount = 0

  page.on('pageerror', (error) => {
    errors.pageErrors.push(error.message)
  })
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.consoleErrors.push(message.text())
    }
  })
  page.on('response', (response) => {
    if (response.status() >= 500) {
      errors.serverErrors.push({
        url: response.url(),
        status: response.status(),
      })
    }
  })
  page.on('requestfailed', (request) => {
    errors.requestFailures.push({
      url: request.url(),
      error: request.failure()?.errorText ?? 'failed',
    })
  })
  page.on('request', (request) => {
    if (request.resourceType() === 'document') {
      navCount += 1
    }
  })

  return {
    browser,
    context,
    page,
    errors,
    get documentNavCount() {
      return navCount
    },
    resetCounters() {
      errors.pageErrors.length = 0
      errors.consoleErrors.length = 0
      errors.serverErrors.length = 0
      errors.requestFailures.length = 0
      navCount = 0
    },
    installNavStamp: () => installNavStamp(page),
    getNavStamp: () => getNavStamp(page),
    getWebGLSpyState: () => getWebGLSpyState(page),
    getLongTasks: () => getLongTasks(page),
    async close() {
      if (mediaCdp) {
        await mediaCdp.detach().catch(() => {})
      }
      await context.close()
    },
  }
}
