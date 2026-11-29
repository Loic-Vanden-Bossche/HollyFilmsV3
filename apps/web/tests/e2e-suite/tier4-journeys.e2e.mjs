import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import {
  getLongTasks,
  getNavStamp,
  getWebGLSpyState,
  installNavStamp,
  launchBrowser,
  openAppContext,
} from './helpers/browser.mjs'
import {
  assertFormalFrenchVous,
  assertUsEnglish,
  assertZhTerminology,
} from './helpers/i18n-assertions.mjs'
import { anyTextRegex, createLocators } from './helpers/locators.mjs'
import { createMockOrigin } from './helpers/mock-server.mjs'
import {
  checkContrastRatios,
  checkLandmarksAndHeadings,
  checkLightModeAnimations,
  checkNonTextContrast,
  checkOverflow,
  checkSub10pxText,
  checkTouchTargets,
  measureIntroMountState,
} from './helpers/probes.mjs'

const SIGNAL_ID = '1'.repeat(32)
const ODYSSEY_ID = '3'.repeat(32)
const HORIZON_SERIES_ID = 'a'.repeat(32)
const HORIZON_EP1_ID = 'a1010000000000000000000000000001'
const ADMIN_ID = '00000000000000000000000000000002'

const MEMBER_SESSION = {
  accessToken: 'token-member-0001',
  deviceId: 'e2e-device-1',
}

const ADMIN_SESSION = {
  accessToken: 'token-admin-0002',
  deviceId: 'e2e-device-2',
}

const JOURNEY_TIMEOUT = 120_000

async function waitForDistReady(options) {
  for (let attempt = 0; attempt < 15; attempt += 1) {
    try {
      return await createMockOrigin(options)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (!message.includes('dist/index.html not found') || attempt === 14) {
        throw error
      }
      await new Promise((resolve) => setTimeout(resolve, 400))
    }
  }
}

function assertCleanRuntime(ctx, label) {
  assert.deepEqual(
    ctx.errors.pageErrors,
    [],
    `${label}: unexpected uncaught page errors`,
  )
  assert.deepEqual(
    ctx.errors.serverErrors,
    [],
    `${label}: unexpected 5xx server responses`,
  )
}

async function openContextWithDrawSpy(browser, options = {}) {
  const ctx = await openAppContext(browser, options)
  await ctx.context.addInitScript(() => {
    window.__e2eDrawCalls = 0
    if (typeof WebGL2RenderingContext !== 'undefined') {
      const origDrawArrays = WebGL2RenderingContext.prototype.drawArrays
      WebGL2RenderingContext.prototype.drawArrays = function drawArraysSpy(
        ...args
      ) {
        window.__e2eDrawCalls += 1
        return origDrawArrays.apply(this, args)
      }
    }
  })
  return ctx
}

async function waitHomeSettled(page, loc) {
  await loc.home.page.waitFor({ state: 'visible', timeout: 10_000 })
  await loc.home.carousel.waitFor({ state: 'visible', timeout: 10_000 })
  await page.waitForFunction(
    () =>
      document.querySelectorAll('.home-shelf, .home-carousel, .home-grid')
        .length > 0,
    undefined,
    { timeout: 10_000 },
  )
}

async function waitForVideoReady(page) {
  await page.locator('video.player-video').waitFor({
    state: 'visible',
    timeout: 12_000,
  })
  await page.waitForFunction(
    () => {
      const video = document.querySelector('video.player-video')
      return Boolean(video && video.readyState >= 2 && video.duration > 0)
    },
    undefined,
    { timeout: 15_000 },
  )
}

async function ensureVideoPlaying(page, loc) {
  await waitForVideoReady(page)
  const paused = await page.evaluate(() => {
    const video = document.querySelector('video.player-video')
    return Boolean(video?.paused)
  })
  if (paused) {
    const bigPlay = page.locator('.player-big-play')
    if (await bigPlay.isVisible().catch(() => false)) {
      await bigPlay.click()
    } else if (await loc.player.playToggle.isVisible().catch(() => false)) {
      await loc.player.playToggle.click()
    } else {
      await page.evaluate(() => {
        const video = document.querySelector('video.player-video')
        return video?.play().catch(() => {})
      })
    }
    await page.waitForFunction(
      () => {
        const video = document.querySelector('video.player-video')
        return Boolean(video && !video.paused)
      },
      undefined,
      { timeout: 8000 },
    )
  }
}

async function collectVisibleTextLines(page, scopeSelector = 'body') {
  return page.evaluate((selector) => {
    const root = document.querySelector(selector)
    if (!root) return []
    const lines = []
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    let node
    while ((node = walker.nextNode())) {
      const raw = node.textContent || ''
      const text = raw.replace(/\s+/g, ' ').trim()
      if (!text) continue
      const el = node.parentElement
      if (!el) continue
      if (
        el.closest('[aria-hidden="true"], [inert], .sr-only, script, style')
      ) {
        continue
      }
      const style = getComputedStyle(el)
      if (
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        style.opacity === '0'
      ) {
        continue
      }
      const rect = el.getBoundingClientRect()
      if (rect.width === 0 && rect.height === 0) continue
      lines.push(raw.trim())
    }
    return lines
  }, scopeSelector)
}

function rectsOverlap(a, b, tolerance = 1) {
  return !(
    a.x + a.width <= b.x + tolerance ||
    b.x + b.width <= a.x + tolerance ||
    a.y + a.height <= b.y + tolerance ||
    b.y + b.height <= a.y + tolerance
  )
}

async function selectCustomOrNativeOption(
  page,
  loc,
  triggerLocator,
  optionPattern,
  nativeValue,
) {
  await triggerLocator.waitFor({ state: 'visible', timeout: 8000 })
  const isNative = await triggerLocator.evaluate(
    (el) => el.tagName === 'SELECT',
  )
  if (isNative) {
    if (nativeValue) {
      await triggerLocator.selectOption(nativeValue)
    } else {
      const val = await triggerLocator.evaluate((el, patternSrc) => {
        const re = new RegExp(patternSrc, 'i')
        const opt = Array.from(el.options).find((o) =>
          re.test(o.textContent || ''),
        )
        return opt ? opt.value : ''
      }, optionPattern.source)
      assert.ok(
        val,
        `Expected native <select> option matching ${optionPattern}`,
      )
      await triggerLocator.selectOption(val)
    }
    return
  }

  await triggerLocator.click()
  await loc.select.popup.waitFor({ state: 'visible', timeout: 5000 })
  const option = loc.select.options.filter({ hasText: optionPattern }).first()
  await option.waitFor({ state: 'visible', timeout: 5000 })
  await option.click()
}

async function openMediaDetailsRegionSelect(page, loc) {
  const settingsBtn = page
    .locator('#detail-providers button')
    .filter({ hasText: /^$/ })
    .or(
      page.getByRole('button', {
        name: /Paramètres des disponibilités|Provider settings|Watch provider settings/i,
      }),
    )
    .last()
  const regionTrigger = loc.mediaDetails.providerRegionSelect.first()
  if ((await regionTrigger.count()) === 0) {
    await settingsBtn.waitFor({ state: 'visible', timeout: 8000 })
    await settingsBtn.click()
  }
  await regionTrigger.waitFor({ state: 'visible', timeout: 8000 })
  await regionTrigger.click()
  await loc.select.popup.waitFor({ state: 'visible', timeout: 5000 })
  await page.waitForFunction(
    () => {
      const popup = document.querySelector('.holly-select-popup[data-open]')
      if (!popup) return false
      const style = getComputedStyle(popup)
      return (
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        style.opacity !== '0' &&
        !popup.hasAttribute('data-starting-style') &&
        parseFloat(style.opacity) >= 0.99
      )
    },
    undefined,
    { timeout: 5000 },
  )
}

async function inspectReducedTransparencySurface(page, selector) {
  return page.evaluate((sel) => {
    const parseAlpha = (colorStr) => {
      if (!colorStr || colorStr === 'transparent') return 0
      const rgba = colorStr.match(
        /rgba?\(\s*[\d.]+[,\s]+[\d.]+[,\s]+[\d.]+(?:[,/\s]+([\d.]+%?))?\s*\)/i,
      )
      if (rgba) {
        if (rgba[1] === undefined) return 1
        return rgba[1].endsWith('%')
          ? parseFloat(rgba[1]) / 100
          : parseFloat(rgba[1])
      }
      const srgb = colorStr.match(
        /color\(srgb\s+[\d.]+\s+[\d.]+\s+[\d.]+(?:\s*\/\s*([\d.]+%?))?\s*\)/i,
      )
      if (srgb) {
        if (srgb[1] === undefined) return 1
        return srgb[1].endsWith('%')
          ? parseFloat(srgb[1]) / 100
          : parseFloat(srgb[1])
      }
      return 0
    }

    return Array.from(document.querySelectorAll(sel))
      .filter((el) => {
        const style = getComputedStyle(el)
        if (
          style.display === 'none' ||
          style.visibility === 'hidden' ||
          style.opacity === '0'
        ) {
          return false
        }
        const rect = el.getBoundingClientRect()
        return rect.width > 0 && rect.height > 0
      })
      .map((el) => {
        const style = getComputedStyle(el)
        const backdropFilter =
          style.backdropFilter || style.webkitBackdropFilter || 'none'
        const alpha = parseAlpha(style.backgroundColor)
        return {
          className: String(el.className || '').slice(0, 60),
          backdropFilter,
          backgroundColor: style.backgroundColor,
          alpha,
        }
      })
  }, selector)
}

async function inspectForcedColorsPaint(page, selector) {
  return page.evaluate((sel) => {
    const isTransparent = (value) =>
      !value ||
      value === 'transparent' ||
      /^rgba\([^)]*,\s*0(\.0+)?\s*\)$/i.test(value) ||
      /^color\([^)]*\/\s*0(\.0+)?%?\s*\)$/i.test(value)
    const bodyBg = getComputedStyle(document.body).backgroundColor
    const canvasBg = isTransparent(bodyBg)
      ? getComputedStyle(document.documentElement).backgroundColor
      : bodyBg
    const hasVisibleStroke = (width, style, color) =>
      parseFloat(width) > 0 &&
      style !== 'none' &&
      !isTransparent(color) &&
      color !== canvasBg

    return Array.from(document.querySelectorAll(sel))
      .filter((el) => {
        const style = getComputedStyle(el)
        return style.display !== 'none' && style.visibility !== 'hidden'
      })
      .map((el) => {
        const rect = el.getBoundingClientRect()
        const style = getComputedStyle(el)
        const hasBorder =
          hasVisibleStroke(
            style.borderTopWidth,
            style.borderTopStyle,
            style.borderTopColor,
          ) ||
          hasVisibleStroke(
            style.borderRightWidth,
            style.borderRightStyle,
            style.borderRightColor,
          ) ||
          hasVisibleStroke(
            style.borderBottomWidth,
            style.borderBottomStyle,
            style.borderBottomColor,
          ) ||
          hasVisibleStroke(
            style.borderLeftWidth,
            style.borderLeftStyle,
            style.borderLeftColor,
          )
        const hasOutline = hasVisibleStroke(
          style.outlineWidth,
          style.outlineStyle,
          style.outlineColor,
        )
        const hasFill =
          !isTransparent(style.backgroundColor) &&
          style.backgroundColor !== canvasBg
        const hasText = !isTransparent(style.color) && style.color !== canvasBg
        return {
          width: rect.width,
          height: rect.height,
          hasBorder,
          hasOutline,
          hasStroke: hasBorder || hasOutline,
          hasFill,
          hasText,
          canvasBg,
          borderColor: style.borderTopColor,
          outlineColor: style.outlineColor,
          backgroundColor: style.backgroundColor,
          color: style.color,
        }
      })
  }, selector)
}

describe('Tier 4 — Real-World User Journeys (T4-01..T4-04)', () => {
  let browser

  before(async () => {
    browser = await launchBrowser()
  })

  after(async () => {
    await browser?.close()
  })

  test(
    '[M4][P0-05][P0-06][P0-08][P1-05][P1-08][P1-16][P2-01][P2-03][P3-04] T4-01: Public Visitor -> Registration -> Failed Auth -> Login -> First-Session Home',
    { timeout: JOURNEY_TIMEOUT },
    async () => {
      const origin = await waitForDistReady({})
      try {
        // 1. Cold Landing audit + Locale switch + Registration + Failed Auth + Login -> First-Session Home
        const ctx = await openContextWithDrawSpy(browser, {
          preset: 'desktop',
          locale: 'fr',
          language: 'fr',
          skipIntro: false,
          spyWebGL: true,
          trackLongTasks: true,
        })
        try {
          const { page } = ctx
          const loc = createLocators(page, 'fr')

          const fetchedJsUrls = []
          page.on('response', (response) => {
            const url = response.url()
            if (/\.js(?:$|\?)/i.test(url)) {
              fetchedJsUrls.push(url)
            }
          })

          await page.goto(`${origin.baseUrl}/`, { waitUntil: 'networkidle' })
          await loc.landing.root.waitFor({ state: 'visible', timeout: 10_000 })
          await page
            .locator('.light-rays__canvas')
            .waitFor({ state: 'visible', timeout: 10_000 })
          await page.waitForTimeout(250)

          // P3-04: Cold Landing JS bundle avoids eager Select & PerformanceProvider/Panel chunks
          assert.ok(
            fetchedJsUrls.length > 0,
            'Expected JS asset responses on cold Landing load',
          )
          const eagerSelect = fetchedJsUrls.find((u) =>
            /\/Select-[^/]+\.js/i.test(u),
          )
          assert.equal(
            Boolean(eagerSelect),
            false,
            `Cold Landing must NOT eagerly load Select chunk: ${eagerSelect ?? ''}`,
          )
          const eagerPerf = fetchedJsUrls.find((u) =>
            /\/Performance(?:Provider|Panel)-[^/]+\.js/i.test(u),
          )
          assert.equal(
            Boolean(eagerPerf),
            false,
            `Cold Landing must NOT eagerly load PerformanceProvider/Panel chunk: ${eagerPerf ?? ''}`,
          )

          const coldLongTasks = await getLongTasks(page)
          const coldLongestMs = coldLongTasks.reduce(
            (max, item) => Math.max(max, item.duration ?? 0),
            0,
          )
          assert.ok(
            coldLongestMs < 100,
            `Cold Landing longest task must be < 100ms, got ${coldLongestMs.toFixed(1)}ms`,
          )

          // P0-05: LightRays low-power WebGL2
          const webglCold = await getWebGLSpyState(page)
          assert.equal(webglCold.contexts.length, 1)
          assert.equal(webglCold.contexts[0].contextType, 'webgl2')
          assert.equal(
            webglCold.contexts[0].powerPreference,
            'low-power',
            'LightRays must request powerPreference: "low-power"',
          )

          // P2-01 & P1-08: Landing CTA stripped of Magnet/StarBorder/↗, pill radius, >= 10px floor
          const ctaCheck = await page.evaluate(() => {
            const cta = document.querySelector('.cinema-cta')
            if (!cta) return null
            return {
              inStarBorder: Boolean(
                cta.closest('.landing-action-border, .rb-star-border'),
              ),
              hasMagnet: Boolean(
                cta.closest('.rb-magnet') || cta.querySelector('.rb-magnet'),
              ),
              hasArrowSvg: Boolean(
                cta.querySelector('svg.lucide-arrow-up-right'),
              ),
              radius: parseFloat(getComputedStyle(cta).borderTopLeftRadius),
            }
          })
          assert.ok(ctaCheck, 'Expected .cinema-cta on Landing')
          assert.equal(ctaCheck.inStarBorder, false)
          assert.equal(ctaCheck.hasMagnet, false)
          assert.equal(ctaCheck.hasArrowSvg, false)
          assert.ok(
            ctaCheck.radius >= 999,
            `Landing primary CTA must use pill radius (9999px), got ${ctaCheck.radius}px`,
          )
          const sub10Landing = await checkSub10pxText(page)
          assert.ok(
            sub10Landing.ok,
            `Landing has sub-10px text: ${JSON.stringify(sub10Landing.violations)}`,
          )

          // P1-16: Formal French vous on Landing
          for (const line of await collectVisibleTextLines(page)) {
            assertFormalFrenchVous(line, 'T4-01 Landing FR')
          }

          // 2. Locale switch on Landing (fr -> en -> zh-Hans -> fr)
          const langTrigger = loc.landing.topbar
            .locator('.holly-select-trigger, select')
            .first()
          await selectCustomOrNativeOption(
            page,
            loc,
            langTrigger,
            /English/i,
            'en',
          )
          await page.waitForFunction(
            () => document.documentElement.lang === 'en',
            undefined,
            { timeout: 6000 },
          )
          for (const line of await collectVisibleTextLines(page)) {
            assertUsEnglish(line, 'T4-01 Landing EN')
          }

          await selectCustomOrNativeOption(
            page,
            loc,
            langTrigger,
            /简体中文/,
            'zh-Hans',
          )
          await page.waitForFunction(
            () => document.documentElement.lang === 'zh-Hans',
            undefined,
            { timeout: 6000 },
          )
          for (const line of await collectVisibleTextLines(page)) {
            assertZhTerminology(line, 'T4-01 Landing ZH')
          }

          await selectCustomOrNativeOption(
            page,
            loc,
            langTrigger,
            /Français/i,
            'fr',
          )
          await page.waitForFunction(
            () => document.documentElement.lang === 'fr',
            undefined,
            { timeout: 6000 },
          )

          // 3. Open AuthDialog: LightRays stays mounted & paused; check radii & glass tokens
          await page.evaluate(() => {
            window.__e2eCanvasNode = document.querySelector(
              '.light-rays__canvas',
            )
          })
          await loc.landing.signInButton.click()
          await loc.landing.authDialog.waitFor({
            state: 'visible',
            timeout: 6000,
          })
          await page.waitForTimeout(180)

          const authAudit = await page.evaluate(() => {
            const panel = document.querySelector(
              'dialog.auth-dialog .auth-surface, dialog.auth-dialog .glass-panel',
            )
            const input = document.querySelector('input[name="username"]')
            const pStyle = panel ? getComputedStyle(panel) : null
            const iStyle = input ? getComputedStyle(input) : null
            return {
              sameCanvas:
                document.querySelector('.light-rays__canvas') ===
                window.__e2eCanvasNode,
              starBorder: document.querySelectorAll(
                '.auth-dialog .rb-star-border',
              ).length,
              spotlight: document.querySelectorAll(
                '.auth-dialog .rb-spotlight-card',
              ).length,
              panelRadius: pStyle ? parseFloat(pStyle.borderTopLeftRadius) : 0,
              inputRadius: iStyle ? parseFloat(iStyle.borderTopLeftRadius) : 0,
            }
          })
          assert.equal(
            authAudit.sameCanvas,
            true,
            'LightRays canvas must stay mounted (paused) while AuthDialog is open',
          )
          assert.equal(authAudit.starBorder, 0)
          assert.equal(authAudit.spotlight, 0)
          assert.equal(authAudit.panelRadius, 24)
          assert.equal(authAudit.inputRadius, 8)

          const drawsBefore = await page.evaluate(() => window.__e2eDrawCalls)
          await page.waitForTimeout(260)
          const drawsAfter = await page.evaluate(() => window.__e2eDrawCalls)
          assert.equal(
            drawsAfter - drawsBefore,
            0,
            'LightRays draw loop must pause while AuthDialog is open',
          )

          // Registration -> Pending confirmation
          await loc.login.registerModeButton.click()
          await loc.login.usernameInput.fill('voyageur_e2e')
          await loc.login.passwordInput.fill('VoyageurPass123!')
          await loc.login.submitButton.click()
          await loc.login.success.waitFor({ state: 'visible', timeout: 6000 })
          assert.ok(
            origin.getRequestCount('/api/auth/register', 'POST') >= 1,
            'Registration must submit POST /api/auth/register',
          )
          const regSuccessText = (await loc.login.success.textContent()) ?? ''
          assertFormalFrenchVous(regSuccessText, 'T4-01 Register pending FR')

          // Switch back to Login -> Failed Auth preserves username + password & uses formal vous
          if (
            await loc.login.returnToLoginButton.isVisible().catch(() => false)
          ) {
            await loc.login.returnToLoginButton.click()
          } else {
            await loc.login.loginModeButton.click()
          }
          await loc.login.usernameInput.waitFor({ state: 'visible' })
          await loc.login.usernameInput.fill('membre')
          await loc.login.passwordInput.fill('WrongPass999!')
          await loc.login.submitButton.click()

          const alertBanner = page
            .locator('.holly-alert-banner[role="alert"], .auth-error')
            .first()
          await alertBanner.waitFor({ state: 'visible', timeout: 6000 })
          const authErrorText = (await alertBanner.textContent()) ?? ''
          assertFormalFrenchVous(authErrorText, 'T4-01 Auth error FR')
          assert.equal(
            await loc.login.usernameInput.inputValue(),
            'membre',
            'LoginForm must preserve username after failed auth',
          )
          assert.equal(
            await loc.login.passwordInput.inputValue(),
            'WrongPass999!',
            'LoginForm must preserve password after failed auth',
          )

          // 4. Valid Login -> SPA transition to First-Session Home
          const stamp = await installNavStamp(page)
          await page.evaluate(() => {
            const timeline = (window.__e2eIntroTimeline = {
              sawIntro: false,
              revealedBeforeIntroEnded: false,
              stageVisibleTime: null,
            })
            const observer = new MutationObserver(() => {
              const intro = document.querySelector('.home-intro')
              const aperture = document.querySelector('.home-aperture')
              if (intro) timeline.sawIntro = true
              const heroStage = document.querySelector('[data-hero-stage]')
              if (
                heroStage &&
                getComputedStyle(heroStage).opacity === '1' &&
                timeline.stageVisibleTime === null
              ) {
                timeline.stageVisibleTime = performance.now()
                if (
                  intro &&
                  aperture &&
                  parseFloat(getComputedStyle(aperture).opacity) > 0.2
                ) {
                  timeline.revealedBeforeIntroEnded = true
                }
              }
            })
            observer.observe(document, {
              childList: true,
              subtree: true,
              attributes: true,
              attributeFilter: ['data-opening', 'style', 'class'],
            })
            if (Array.isArray(window.__e2eLongTasks)) {
              window.__e2eLongTasks.length = 0
            }
          })

          await loc.login.passwordInput.fill('Password123!')
          await loc.login.submitButton.click()

          await waitHomeSettled(page, loc)
          await page.waitForTimeout(800)

          assert.equal(
            await getNavStamp(page),
            stamp,
            'Login must transition to /app via SPA without full reload',
          )
          assert.equal(ctx.documentNavCount, 1)

          const introResult = await page.evaluate(() => ({
            timeline: window.__e2eIntroTimeline,
            hasSessionGate: Object.keys(window.sessionStorage).some((k) =>
              k.toLowerCase().includes('intro'),
            ),
            carouselMagnet: document.querySelectorAll(
              '.home-carousel .rb-magnet',
            ).length,
            carouselStarBorder: document.querySelectorAll(
              '.home-carousel .rb-star-border',
            ).length,
            stardust: document.querySelectorAll('.catalogue-stardust').length,
          }))
          assert.equal(
            introResult.timeline?.sawIntro,
            true,
            'First-session arrival on /app after login must play .home-intro once',
          )
          assert.equal(
            introResult.timeline?.revealedBeforeIntroEnded,
            false,
            'HomeCarousel [data-hero-stage] must wait for .home-aperture before revealing',
          )
          assert.equal(
            introResult.hasSessionGate,
            true,
            'sessionStorage must record first-session intro seen',
          )
          assert.equal(introResult.carouselMagnet, 0)
          assert.equal(introResult.carouselStarBorder, 0)
          assert.equal(introResult.stardust, 0)

          const mountState = await measureIntroMountState(page)
          assert.ok(
            mountState.mountedCards <= 10,
            `Expected deferred shelf mounting (mountedCards <= 10), got ${mountState.mountedCards}`,
          )
          assert.ok(
            mountState.longestTaskMs < 100,
            `Expected Home opening longest task < 100ms, got ${mountState.longestTaskMs}ms`,
          )

          const webglUnmounted = await getWebGLSpyState(page)
          assert.ok(
            webglUnmounted.loseContextCalls >= 1,
            `Expected WEBGL_lose_context.loseContext() on Leaving Landing, got ${webglUnmounted.loseContextCalls}`,
          )
          assert.equal(webglUnmounted.activeCount, 0)

          assertCleanRuntime(ctx, 'T4-01 desktop')
        } finally {
          await ctx.close()
        }

        // 5. Narrow 320x568 Visitor Check across fr / en / zh-Hans
        for (const locale of ['fr', 'en', 'zh-Hans']) {
          const narrowCtx = await openAppContext(browser, {
            preset: 'narrow',
            locale,
            language: locale,
          })
          try {
            const { page } = narrowCtx
            const loc = createLocators(page, locale)
            await page.goto(`${origin.baseUrl}/`, {
              waitUntil: 'domcontentloaded',
            })
            await loc.landing.createAccountButton.waitFor({
              state: 'visible',
              timeout: 10_000,
            })

            const overflow = await checkOverflow(page, 0)
            assert.equal(
              overflow.ok,
              true,
              `320x568 Landing (${locale}) horizontal overflow: ${JSON.stringify(overflow)}`,
            )

            const logoBox = await loc.landing.logo.boundingBox()
            const langEl = loc.landing.topbar
              .locator('.holly-select-trigger, select')
              .first()
            const langBox = await langEl.boundingBox()
            const signInBox = await loc.landing.signInButton.boundingBox()
            const ctaBox = await loc.landing.createAccountButton.boundingBox()

            assert.ok(
              logoBox && langBox && signInBox && ctaBox,
              `${locale}: missing 320x568 Landing header/CTA boxes`,
            )
            assert.equal(
              rectsOverlap(logoBox, langBox),
              false,
              `320x568 Landing (${locale}) logo overlaps LanguageSelect`,
            )
            assert.equal(
              rectsOverlap(logoBox, signInBox),
              false,
              `320x568 Landing (${locale}) logo overlaps SignIn`,
            )
            assert.ok(
              ctaBox.x >= 0 && ctaBox.x + ctaBox.width <= 320,
              `320x568 Landing (${locale}) CTA exceeds 320px: ${JSON.stringify(ctaBox)}`,
            )
            assertCleanRuntime(narrowCtx, `T4-01 narrow ${locale}`)
          } finally {
            await narrowCtx.close()
          }
        }
      } finally {
        await origin.close()
      }
    },
  )

  test(
    '[M4][P0-01][P0-02][P0-09][P0-12][P1-02][P1-03][P1-04][P1-07][P1-17][P2-04][P2-05][P3-02] T4-02: Member Discovery, Seerr Season Request, TV Series Binge & Bilingual Subtitles',
    { timeout: JOURNEY_TIMEOUT },
    async () => {
      const origin = await waitForDistReady({ providerOfferMode: 'canonical' })
      try {
        // 1-3. Desktop FR member journey
        const ctx = await openAppContext(browser, {
          preset: 'desktop',
          locale: 'fr',
          language: 'fr',
          session: MEMBER_SESSION,
          skipIntro: true,
        })
        try {
          const { page } = ctx
          const loc = createLocators(page, 'fr')
          await page.goto(`${origin.baseUrl}/app`, {
            waitUntil: 'domcontentloaded',
          })
          await waitHomeSettled(page, loc)
          const stamp = await installNavStamp(page)

          // P2-05: Resting badges on MediaTile without hover
          const hasRestingBadge = await page.evaluate(() =>
            Array.from(document.querySelectorAll('.media-tile')).some(
              (tile) => {
                const badge = tile.querySelector(
                  '[data-media-badge], .media-tile-badge, .media-card-badge',
                )
                if (!badge) return false
                const st = getComputedStyle(badge)
                return st.display !== 'none' && Number(st.opacity) > 0
              },
            ),
          )
          assert.equal(
            hasRestingBadge,
            true,
            'Expected resting Favorite/Watched corner badges on .media-tile',
          )

          // P0-01 & P2-05: Navigate via SPA to /app/movies and verify LibraryView filters
          await loc.memberShell.navLink('movies').click()
          await page.waitForURL('**/app/movies**', { timeout: 6000 })
          assert.equal(await getNavStamp(page), stamp)
          const libraryView = page.locator('.library-view')
          await libraryView.waitFor({ state: 'visible', timeout: 8000 })
          for (const pat of [/Genre/i, /Non\s*vus/i, /4K/i, /Décennie/i]) {
            const filterEl = libraryView
              .locator(
                'button, [role="combobox"], .holly-select-trigger, label',
              )
              .filter({ hasText: pat })
              .first()
            assert.ok(
              (await filterEl.count()) > 0,
              `Expected LibraryView filter matching ${pat}`,
            )
          }

          // P1-04 & P1-07: Press '/' -> Search "Veilleurs" -> Seerr TV season request [1, 2]
          await page.keyboard.press('/')
          await loc.search.input.waitFor({ state: 'visible', timeout: 5000 })
          assert.equal(
            await loc.search.container.getAttribute('data-expanded'),
            'true',
          )
          await loc.search.input.fill('Veilleurs')
          await loc.search.discoverySection
            .filter({ hasText: 'Les Veilleurs du Fjord' })
            .waitFor({ state: 'visible', timeout: 8000 })

          const reqBtn = loc.search.discoveryRequestButtons.first()
          if (!(await reqBtn.isVisible().catch(() => false))) {
            await loc.search.discoveryCards.first().hover()
            await page.waitForTimeout(550)
          }
          await reqBtn.click({ timeout: 5000 })
          await loc.requests.dialog.waitFor({ state: 'visible', timeout: 5000 })

          // Uncheck Season 3 and Season 4 so only [1, 2] are requested
          for (const seasonNum of [3, 4]) {
            const seasonCheckbox = loc.requests.dialog
              .locator('label')
              .filter({ hasText: new RegExp(`Saison\\s*${seasonNum}\\b`, 'i') })
              .locator(
                'input[type="checkbox"], [role="checkbox"], [role="switch"]',
              )
              .or(
                loc.requests.dialog
                  .locator(
                    'button[aria-pressed], [role="checkbox"], [role="switch"]',
                  )
                  .filter({
                    hasText: new RegExp(`Saison\\s*${seasonNum}\\b`, 'i'),
                  }),
              )
              .or(
                loc.requests.dialog.locator(
                  `[aria-label*="Saison ${seasonNum}" i]`,
                ),
              )
              .first()
            assert.ok(
              (await seasonCheckbox.count()) > 0,
              `Expected Saison ${seasonNum} checkbox in MediaRequestDialog`,
            )
            const checked = await seasonCheckbox.evaluate((el) => {
              if (el.getAttribute('aria-checked') != null) {
                return el.getAttribute('aria-checked') === 'true'
              }
              if (el.getAttribute('aria-pressed') != null) {
                return el.getAttribute('aria-pressed') === 'true'
              }
              return Boolean(/** @type {HTMLInputElement} */ (el).checked)
            })
            if (checked) {
              await seasonCheckbox.click()
            }
          }
          await loc.requests.confirmButton.click()
          await loc.requests.dialog.waitFor({ state: 'hidden', timeout: 6000 })

          const createReqLog = origin.requestsLog.find(
            (entry) =>
              entry.method === 'POST' && entry.pathname === '/api/requests',
          )
          assert.ok(createReqLog, 'Expected POST /api/requests on confirm')
          assert.deepEqual(
            createReqLog.body?.seasons,
            [1, 2],
            `Expected Seerr season request payload seasons=[1, 2], got ${JSON.stringify(createReqLog.body)}`,
          )

          // Navigate via AccountMenu to /requests -> verify listed, cancel 501, Watch Signal 505
          await loc.memberShell.accountMenuTrigger.click()
          await loc.memberShell.accountMenuPanel.waitFor({ state: 'visible' })
          await loc.memberShell.requestsLink.click()
          await loc.requests.root.waitFor({ state: 'visible', timeout: 6000 })
          assert.equal(await getNavStamp(page), stamp)

          const requestsText = await loc.requests.root.innerText()
          assert.match(
            requestsText,
            /Les Veilleurs du Fjord/,
            'Created TV request must appear on /requests',
          )

          const cancelPendingBtn = loc.requests.cancelRequestButton.first()
          await cancelPendingBtn.waitFor({ state: 'visible', timeout: 5000 })
          await cancelPendingBtn.click()
          const confirmCancel = page
            .locator('dialog[open] button, [role="alertdialog"] button')
            .filter({ hasText: anyTextRegex('fr', ['Confirmer', 'Oui']) })
            .first()
          if (await confirmCancel.isVisible().catch(() => false)) {
            await confirmCancel.click()
          }
          await page.waitForTimeout(300)
          assert.ok(
            origin.getRequestCount('/api/requests/', 'DELETE') >= 1,
            'Expected DELETE /api/requests/:id when cancelling pending request',
          )

          const watchSignalBtn = loc.requests.watchButton
            .filter({ hasText: /Voir\s*\/\s*Lire|Watch/i })
            .first()
          await watchSignalBtn.waitFor({ state: 'visible', timeout: 5000 })
          await watchSignalBtn.click()
          await loc.mediaDetails.dialog.waitFor({
            state: 'visible',
            timeout: 8000,
          })
          assert.equal(await getNavStamp(page), stamp)
          await loc.mediaDetails.closeButton.click()
          await loc.mediaDetails.dialog.waitFor({ state: 'hidden' })

          // 2. TV Series MediaDetails: Horizon Nord
          await loc.memberShell.navLink('home').click()
          await waitHomeSettled(page, loc)
          await page.keyboard.press('/')
          await loc.search.input.fill('Horizon Nord')
          const horizonTile = loc.search.resultTiles
            .filter({ hasText: 'Horizon Nord' })
            .first()
          await horizonTile.waitFor({ state: 'visible', timeout: 8000 })
          await horizonTile
            .locator('.media-tile-select, .artwork-preview-trigger, button, a')
            .first()
            .click()

          await loc.mediaDetails.dialog.waitFor({
            state: 'visible',
            timeout: 8000,
          })
          await loc.mediaDetails.title
            .filter({ hasText: 'Horizon Nord' })
            .waitFor({ state: 'visible', timeout: 8000 })

          // P3-02: Dynamic document.title
          await page.waitForFunction(
            () =>
              document.title.includes('Horizon Nord') &&
              document.title.includes('HollyFilms'),
            undefined,
            { timeout: 5000 },
          )

          // P1-03: Reordered section hierarchy
          const sectionOrder = await page.evaluate(() => {
            const ids = [
              '#detail-episodes',
              '#detail-cast',
              '#detail-related',
              '#detail-reviews',
              '#detail-providers',
            ]
            const els = ids.map((sel) => document.querySelector(sel))
            if (els.some((el) => !el)) return { missing: true }
            for (let i = 0; i < els.length - 1; i += 1) {
              if (
                !(
                  els[i].compareDocumentPosition(els[i + 1]) &
                  Node.DOCUMENT_POSITION_FOLLOWING
                )
              ) {
                return {
                  missing: false,
                  outOfOrder: `${ids[i]} -> ${ids[i + 1]}`,
                }
              }
            }
            return { missing: false, outOfOrder: null }
          })
          assert.equal(sectionOrder.missing, false)
          assert.equal(
            sectionOrder.outOfOrder,
            null,
            `MediaDetails sections out of order: ${sectionOrder.outOfOrder}`,
          )

          // P1-17: FR comma decimal (8,9) & NBSP/NNBSP %
          const horizonText =
            (await loc.mediaDetails.dialog.textContent()) ?? ''
          assert.match(horizonText, /8,9/)
          assert.equal(/\b8\.9\b/.test(horizonText), false)
          assert.match(horizonText, /[\u00A0\u202F]%/)

          // P0-12 & P0-09: Translated watch-provider offers, localeCompare countries, FR TMDB notice, Combobox Escape
          await loc.mediaDetails.providersSection.scrollIntoViewIfNeeded()
          const offerTexts = await loc.mediaDetails.providersSection
            .locator('.detail-provider small')
            .allTextContents()
          assert.ok(offerTexts.length > 0, 'Expected watch-provider offers')
          for (const offer of offerTexts) {
            assert.equal(
              /\b(flatrate|free|ads|rent|buy)\b/i.test(offer),
              false,
              `Untranslated canonical offer "${offer}"`,
            )
          }
          const attrSummary = loc.mediaDetails.attribution.locator('summary')
          if ((await attrSummary.count()) > 0) {
            await attrSummary.first().click()
          }
          const attrText =
            (await loc.mediaDetails.attribution.textContent()) ?? ''
          assert.equal(
            /This product uses the TMDB API/i.test(attrText),
            false,
            `FR TMDB notice must be translated, got "${attrText}"`,
          )

          await openMediaDetailsRegionSelect(page, loc)
          const countryLabels = (await loc.select.options.allTextContents())
            .map((label) => label.trim())
            .filter(Boolean)
          assert.ok(countryLabels.length >= 6)
          assert.deepEqual(
            countryLabels,
            [...countryLabels].sort((a, b) => a.localeCompare(b, 'fr')),
            'FR watch-provider countries must be sorted with localeCompare(..., "fr")',
          )

          await page.keyboard.press('Escape')
          await page.waitForTimeout(200)
          assert.equal(
            await loc.select.popup.count(),
            0,
            'Escape must close Combobox popup',
          )
          assert.equal(
            await loc.mediaDetails.dialog.isVisible(),
            true,
            'MediaDetails must remain open when Escape closes Combobox',
          )
          const focusReturnedToRegion = await page.evaluate(() =>
            Boolean(
              document.activeElement?.closest('#detail-providers') &&
              document.activeElement.classList.contains('holly-select-trigger'),
            ),
          )
          assert.equal(
            focusReturnedToRegion,
            true,
            'Focus must return to region Combobox trigger after Escape',
          )

          // P0-02: Season 1 -> Season 2 ("Brume") -> Season 1 ("L'Aube" thumbnail, duration, progress, watched toggle)
          await loc.mediaDetails.seasonsSection.first().scrollIntoViewIfNeeded()
          const season2Tab = loc.mediaDetails.seasonsSection
            .locator('[role="tab"], button')
            .filter({ hasText: /Saison\s*2/i })
            .first()
          if ((await season2Tab.count()) > 0) {
            await season2Tab.click()
          } else {
            const seasonSelect = loc.mediaDetails.seasonsSection
              .locator('.holly-select-trigger')
              .first()
            await seasonSelect.click()
            await loc.select.options
              .filter({ hasText: /Saison\s*2/i })
              .first()
              .click()
          }
          await loc.mediaDetails.seasonsSection
            .filter({ hasText: /Brume/i })
            .first()
            .waitFor({ state: 'visible', timeout: 5000 })

          const season1Tab = loc.mediaDetails.seasonsSection
            .locator('[role="tab"], button')
            .filter({ hasText: /Saison\s*1/i })
            .first()
          if ((await season1Tab.count()) > 0) {
            await season1Tab.click()
          } else {
            const seasonSelect = loc.mediaDetails.seasonsSection
              .locator('.holly-select-trigger')
              .first()
            await seasonSelect.click()
            await loc.select.options
              .filter({ hasText: /Saison\s*1/i })
              .first()
              .click()
          }
          await loc.mediaDetails.seasonsSection
            .filter({ hasText: /L’Aube|L'Aube/i })
            .first()
            .waitFor({ state: 'visible', timeout: 5000 })

          assert.ok(
            (await loc.mediaDetails.seasonsSection.locator('img').count()) > 0,
            'Expected episode thumbnail',
          )
          assert.match(
            await loc.mediaDetails.seasonsSection.innerText(),
            /\b(2\s*min|02:00|2\s*m)\b/i,
          )
          assert.ok(
            (await loc.mediaDetails.seasonsSection
              .locator('[role="progressbar"], .media-progress, progress')
              .count()) > 0,
            'Expected episode progress indicator',
          )
          assert.ok(
            (await loc.mediaDetails.seasonsSection
              .locator(
                'button[aria-pressed], button[aria-label*="vu" i], button:has-text("Marquer")',
              )
              .count()) > 0,
            'Expected episode watched toggle',
          )

          // 3. Play Ep 1 (a101...0001) -> Bilingual Subtitles + SubtitleOffset + Seek/Scrub + Up-Next
          const ep1PlayBtn = loc.mediaDetails.seasonsSection
            .locator('button, a')
            .filter({ hasText: anyTextRegex('fr', ['Lire', 'Reprendre']) })
            .first()
          await ep1PlayBtn.click()
          await loc.player.dialog.waitFor({
            state: 'visible',
            timeout: 12_000,
          })
          await waitForVideoReady(page)

          // P1-02: Seek numerals "10" / "30"
          const seekLabels = await page.evaluate(() =>
            Array.from(document.querySelectorAll('.player-seek-step')).map(
              (el) => (el.textContent ?? '').trim(),
            ),
          )
          assert.ok(
            seekLabels.length >= 2 &&
              seekLabels.every((s) => /\b(10|30)\b/.test(s)) &&
              seekLabels.some((s) => /10/.test(s)),
            `Expected both .player-seek-step buttons to expose numerals 10/30, got ${JSON.stringify(seekLabels)}`,
          )

          // P1-02: Audio paired inside Subtitles panel + switch primary to English & secondary to 中文 (简体)
          await loc.player.subtitlesTrigger.click()
          await loc.player.settingsPanel.waitFor({ state: 'visible' })
          const audioInSubtitles = loc.player.settingsPanel
            .locator('label, [role="combobox"], .holly-select-trigger')
            .filter({ hasText: /Audio|Piste audio/i })
            .first()
          assert.ok(
            (await audioInSubtitles.count()) > 0,
            'Expected Audio track selection paired inside Subtitles panel',
          )

          const vttCountBefore = origin.requestsLog.filter((r) =>
            /\/Subtitles\/\d+\/\d+\/Stream\.vtt/i.test(r.pathname),
          ).length
          const primarySubTrigger = loc.player.settingsPanel
            .locator(
              '.holly-select-trigger[aria-label="Langue"], select[aria-label="Langue"]',
            )
            .first()
          await selectCustomOrNativeOption(
            page,
            loc,
            primarySubTrigger,
            /English/i,
          )
          const secondarySubTrigger = loc.player.settingsPanel
            .locator(
              '.holly-select-trigger[aria-label="Deuxième piste"], select[aria-label="Deuxième piste"]',
            )
            .first()
          await selectCustomOrNativeOption(
            page,
            loc,
            secondarySubTrigger,
            /中文/,
          )
          await page.waitForTimeout(350)
          const vttCountAfter = origin.requestsLog.filter((r) =>
            /\/Subtitles\/\d+\/\d+\/Stream\.vtt/i.test(r.pathname),
          ).length
          assert.ok(
            vttCountAfter > vttCountBefore,
            'Switching bilingual subtitles must fetch /Subtitles/.../Stream.vtt tracks',
          )

          // P2-04: SubtitleOffset nudge -> draft guard -> Save ("Enregistrer le réglage")
          const syncBtn = loc.player.settingsPanel
            .locator('.player-sync-action')
            .first()
          await syncBtn.click()
          await loc.player.subtitleOffsetPanel.waitFor({ state: 'visible' })
          await loc.player.subtitleOffsetPanel
            .locator('button')
            .filter({ hasText: anyTextRegex('fr', ['Trop tôt']) })
            .first()
            .click()
          await loc.player.subtitleOffsetPanel
            .locator('button[aria-label*="Fermer"], .subtitle-sync-close')
            .first()
            .click()
          const draftGuard = page
            .locator(
              '[role="alertdialog"], [role="dialog"]:not(.player-shell), dialog[open]:not(.player-shell)',
            )
            .filter({
              hasText: /enregistr|modif|annuler|ignorer|brouillon|quitter/i,
            })
            .first()
          await draftGuard.waitFor({ state: 'visible', timeout: 3000 })
          const saveInGuard = draftGuard
            .locator('button')
            .filter({
              hasText: /Enregistrer|Sauvegarder|Appliquer|Save|C’est bon/i,
            })
            .first()
          if (await saveInGuard.isVisible().catch(() => false)) {
            await saveInGuard.click()
          } else {
            await draftGuard
              .locator('button')
              .filter({ hasText: /Continuer|Rester|Annuler|Retour/i })
              .first()
              .click()
            await loc.player.subtitleOffsetSaveButton.click()
          }
          await page.waitForTimeout(300)
          assert.ok(
            origin.getRequestCount('/api/subtitle-sync/', 'PUT') >= 1,
            'Saving SubtitleOffset must persist via PUT /api/subtitle-sync/',
          )
          if (
            await loc.player.subtitleOffsetPanel.isVisible().catch(() => false)
          ) {
            await page.keyboard.press('Escape')
          }

          // P2-04: ±10s ArrowRight/ArrowLeft, commit-on-release scrub, chapter title, Up-Next countdown
          await page.evaluate(() => {
            const video = document.querySelector('video.player-video')
            video?.pause()
            if (video) video.currentTime = 30
          })
          await loc.player.video.focus()
          await page.keyboard.press('ArrowRight')
          await page.waitForTimeout(150)
          const afterRight = await page.evaluate(
            () =>
              document.querySelector('video.player-video')?.currentTime ?? 0,
          )
          assert.ok(afterRight >= 38 && afterRight <= 42)
          await page.keyboard.press('ArrowLeft')
          await page.waitForTimeout(150)
          const afterLeft = await page.evaluate(
            () =>
              document.querySelector('video.player-video')?.currentTime ?? 0,
          )
          assert.ok(afterLeft >= 28 && afterLeft <= 32)

          const timelineBox = await loc.player.timeline.boundingBox()
          assert.ok(timelineBox)
          const beforeDrag = await page.evaluate(
            () =>
              document.querySelector('video.player-video')?.currentTime ?? 0,
          )
          await page.mouse.move(
            timelineBox.x + timelineBox.width * 0.25,
            timelineBox.y + timelineBox.height / 2,
          )
          await page.mouse.down()
          await page.mouse.move(
            timelineBox.x + timelineBox.width * 0.75,
            timelineBox.y + timelineBox.height / 2,
          )
          await page.waitForTimeout(150)
          const midDrag = await page.evaluate(
            () =>
              document.querySelector('video.player-video')?.currentTime ?? 0,
          )
          assert.ok(
            Math.abs(midDrag - beforeDrag) < 3,
            `Commit-on-release violated mid-drag (${beforeDrag}s -> ${midDrag}s)`,
          )
          await page.mouse.up()

          await page.mouse.move(
            timelineBox.x + timelineBox.width * 0.65,
            timelineBox.y + timelineBox.height / 2,
          )
          await page.waitForTimeout(150)
          const chapterPreview = await page
            .locator('.player-timeline')
            .innerText()
          assert.match(chapterPreview, /Prologue|Développement/i)

          await ensureVideoPlaying(page, loc)
          await page.evaluate(() => {
            const video = document.querySelector('video.player-video')
            if (video && Number.isFinite(video.duration)) {
              video.currentTime = Math.max(0, video.duration - 2)
            }
          })
          const upNextPrompt = loc.player.upNextOverlay.or(
            page.locator('.player-viewport').filter({
              hasText: /Épisode suivant dans|Up next in|Suivant dans/i,
            }),
          )
          await upNextPrompt
            .first()
            .waitFor({ state: 'visible', timeout: 8000 })
          const cancelUpNext = upNextPrompt
            .locator('button')
            .filter({ hasText: anyTextRegex('fr', ['Annuler'], ['Cancel']) })
            .first()
          await cancelUpNext.click()
          assert.ok(page.url().includes(HORIZON_EP1_ID))
          assertCleanRuntime(ctx, 'T4-02 desktop')
        } finally {
          await ctx.close()
        }

        // 4. Tablet 768x1024 Multi-Locale Check (en, zh-Hans)
        const expectedLocalized = {
          en: {
            horizon: 'North Horizon',
            signal: 'The Signal',
            durationRe: /2h\s*45m|2\s*h\s*45\s*m/i,
            ratingRe: /9\.1/,
          },
          'zh-Hans': {
            horizon: '北方地平线',
            signal: '信号',
            durationRe: /2\s*小时\s*45/,
            ratingRe: /9\.1/,
          },
        }
        for (const locale of ['en', 'zh-Hans']) {
          const tabletCtx = await openAppContext(browser, {
            preset: 'tablet',
            locale,
            language: locale,
            session: MEMBER_SESSION,
            skipIntro: true,
          })
          try {
            const { page } = tabletCtx
            const loc = createLocators(page, locale)
            const exp = expectedLocalized[locale]

            await page.goto(
              `${origin.baseUrl}/app?media=${HORIZON_SERIES_ID}`,
              { waitUntil: 'domcontentloaded' },
            )
            await loc.mediaDetails.dialog.waitFor({
              state: 'visible',
              timeout: 10_000,
            })
            await page.waitForFunction(
              (title) => document.title.includes(title),
              exp.horizon,
              { timeout: 6000 },
            )
            assert.equal((await checkOverflow(page, 0)).ok, true)

            await page.goto(`${origin.baseUrl}/app?media=${SIGNAL_ID}`, {
              waitUntil: 'domcontentloaded',
            })
            await loc.mediaDetails.dialog.waitFor({
              state: 'visible',
              timeout: 10_000,
            })
            await page.waitForFunction(
              (title) => document.title.includes(title),
              exp.signal,
              { timeout: 6000 },
            )

            const offers = await loc.mediaDetails.providersSection
              .locator('.detail-provider small')
              .allTextContents()
            assert.ok(offers.length > 0)
            for (const offer of offers) {
              assert.equal(
                /\b(flatrate|free|ads|rent|buy|Abonnement|Location|Achat|Gratuit|Avec publicité)\b/i.test(
                  offer,
                ),
                false,
                `${locale}: leaked untranslated/FR offer "${offer}"`,
              )
            }
            await openMediaDetailsRegionSelect(page, loc)
            const countries = (await loc.select.options.allTextContents())
              .map((s) => s.trim())
              .filter(Boolean)
            assert.deepEqual(
              countries,
              [...countries].sort((a, b) => a.localeCompare(b, locale)),
            )
            await page.keyboard.press('Escape')

            await page.goto(`${origin.baseUrl}/app?media=${ODYSSEY_ID}`, {
              waitUntil: 'domcontentloaded',
            })
            await loc.mediaDetails.dialog.waitFor({
              state: 'visible',
              timeout: 10_000,
            })
            const odysseyText =
              (await loc.mediaDetails.dialog.textContent()) ?? ''
            assert.match(odysseyText, exp.durationRe)
            assert.match(odysseyText, exp.ratingRe)
            assert.equal((await checkOverflow(page, 0)).ok, true)
            assertCleanRuntime(tabletCtx, `T4-02 tablet ${locale}`)
          } finally {
            await tabletCtx.close()
          }
        }
      } finally {
        await origin.close()
      }
    },
  )

  test(
    '[M4][P0-01][P0-03][P0-10][P0-12][P1-01][P1-06][P2-03][P2-06] T4-03: Mobile Touch Member Journey',
    { timeout: JOURNEY_TIMEOUT },
    async () => {
      const origin = await waitForDistReady({ unreadNotifications: 3 })
      try {
        const ctx = await openAppContext(browser, {
          preset: 'mobile',
          locale: 'fr',
          language: 'fr',
          session: MEMBER_SESSION,
          skipIntro: true,
        })
        try {
          const { page } = ctx
          const loc = createLocators(page, 'fr')

          // 1. Mobile Home & Shell (390x844, fr)
          await page.goto(`${origin.baseUrl}/app`, {
            waitUntil: 'domcontentloaded',
          })
          await waitHomeSettled(page, loc)
          const stamp = await installNavStamp(page)

          assert.ok((await loc.memberShell.root.count()) >= 1)
          const topbarBox = await loc.memberShell.topbar.boundingBox()
          assert.ok(topbarBox && topbarBox.height <= 140)

          const dotCount = await loc.home.carouselDots.count()
          assert.ok(dotCount > 1 && dotCount <= 8)
          for (let i = 0; i < dotCount; i += 1) {
            const dotBox = await loc.home.carouselDots.nth(i).boundingBox()
            assert.ok(
              dotBox && dotBox.width >= 24 && dotBox.height >= 24,
              `Dot ${i} hit target must be >= 24x24px`,
            )
          }

          const standaloneSignOut = await page
            .locator(
              '.home-topbar button[aria-label*="déconnecter" i], .home-topbar button[aria-label*="sign out" i]',
            )
            .count()
          assert.equal(standaloneSignOut, 0)
          assert.equal(await loc.memberShell.accountUnreadDot.isVisible(), true)
          assert.equal((await checkOverflow(page, 0)).ok, true)

          const topbarTouch = await checkTouchTargets(page, {
            scopeSelector: '.home-topbar',
            minSize: 44,
          })
          assert.equal(
            topbarTouch.ok,
            true,
            `Mobile topbar touch targets < 44px: ${JSON.stringify(topbarTouch.violations)}`,
          )

          // 2. 1-Tap Touch Card -> Mobile MediaDetails (no hover preview trap, 390px tabs unclipped)
          const firstTileTrigger = loc.home.mediaTileTriggers.first()
          await firstTileTrigger.waitFor({ state: 'visible', timeout: 8000 })
          await firstTileTrigger.tap()
          await loc.mediaDetails.dialog.waitFor({
            state: 'visible',
            timeout: 5000,
          })
          assert.equal(await loc.home.artworkPreviewPanel.count(), 0)

          const tabAudit = await page.evaluate(() => {
            const nav = document.querySelector('.detail-section-nav')
            if (!nav) return { exists: false, tabs: [] }
            return {
              exists: true,
              tabs: Array.from(nav.querySelectorAll('button, a')).map((t) => ({
                text: (t.textContent ?? '').trim(),
                scrollWidth: t.scrollWidth,
                clientWidth: t.clientWidth,
              })),
            }
          })
          assert.equal(tabAudit.exists, true)
          for (const tab of tabAudit.tabs) {
            assert.ok(
              tab.scrollWidth <= tab.clientWidth + 1,
              `Mobile 390px MediaDetails tab "${tab.text}" clipped (${tab.scrollWidth} > ${tab.clientWidth})`,
            )
          }

          // 3. Mobile Touch Player
          await loc.mediaDetails.playButton.click()
          await loc.player.dialog.waitFor({
            state: 'visible',
            timeout: 12_000,
          })
          await ensureVideoPlaying(page, loc)

          const timelineHeight = await page.evaluate(() => {
            const el =
              document.querySelector('.player-timeline') ??
              document.querySelector('.player-controls input[type="range"]')
            return el ? el.getBoundingClientRect().height : 0
          })
          assert.ok(
            timelineHeight >= 44,
            `Expected touch timeline >= 44px, got ${timelineHeight}px`,
          )

          const layer = page.locator('.player-controls-layer')
          const hudBefore = await layer.getAttribute('data-visible')
          const videoBox = await loc.player.video.boundingBox()
          assert.ok(videoBox)
          await page.touchscreen.tap(
            videoBox.x + videoBox.width * 0.5,
            videoBox.y + videoBox.height * 0.4,
          )
          await page.waitForTimeout(200)
          const hudAfter = await layer.getAttribute('data-visible')
          assert.notEqual(hudAfter, hudBefore)
          assert.equal(
            await page.evaluate(
              () => document.querySelector('video.player-video')?.paused,
            ),
            false,
            'Tapping <video> on touch must not pause playback',
          )
          if (hudAfter === 'false') {
            await page.touchscreen.tap(
              videoBox.x + videoBox.width * 0.5,
              videoBox.y + videoBox.height * 0.4,
            )
            await layer
              .and(page.locator('[data-visible="true"]'))
              .waitFor({ state: 'visible', timeout: 3000 })
          }

          const muteBox = await loc.player.muteButton.boundingBox()
          assert.ok(muteBox)
          await page.touchscreen.tap(
            muteBox.x + muteBox.width / 2,
            muteBox.y + muteBox.height / 2,
          )
          await page.waitForTimeout(150)
          const muteResult = await page.evaluate(() => {
            const video = document.querySelector('video.player-video')
            const slider = document.querySelector(
              '.player-volume-control input[type="range"]',
            )
            const rect = slider?.getBoundingClientRect()
            return {
              muted: Boolean(video?.muted),
              sliderVisible: Boolean(rect && rect.width > 0 && rect.height > 0),
            }
          })
          assert.equal(muteResult.sliderVisible, true)
          assert.equal(muteResult.muted, false)

          const beforeSeek = await page.evaluate(
            () =>
              document.querySelector('video.player-video')?.currentTime ?? 0,
          )
          await page.touchscreen.tap(
            videoBox.x + videoBox.width * 0.85,
            videoBox.y + videoBox.height * 0.4,
          )
          await page.waitForTimeout(60)
          await page.touchscreen.tap(
            videoBox.x + videoBox.width * 0.85,
            videoBox.y + videoBox.height * 0.4,
          )
          await page.waitForTimeout(250)
          const afterDoubleTap = await page.evaluate(
            () =>
              document.querySelector('video.player-video')?.currentTime ?? 0,
          )
          assert.ok(
            afterDoubleTap > beforeSeek + 4,
            `Double-tap right edge must seek forward (${beforeSeek} -> ${afterDoubleTap})`,
          )

          const playerTouch = await checkTouchTargets(page, {
            scopeSelector: '.player-controls',
            minSize: 44,
          })
          assert.equal(
            playerTouch.ok,
            true,
            `Mobile player touch targets < 44px: ${JSON.stringify(playerTouch.violations)}`,
          )

          await loc.player.backButton.tap()
          await loc.player.dialog.waitFor({ state: 'hidden', timeout: 6000 })
          if (await loc.mediaDetails.dialog.isVisible().catch(() => false)) {
            await loc.mediaDetails.closeButton.tap()
            await loc.mediaDetails.dialog.waitFor({ state: 'hidden' })
          }

          // 4. Language switch fr -> zh-Hans on /profile -> /notifications -> 320px check -> Sign Out
          await loc.memberShell.accountMenuTrigger.tap()
          await loc.memberShell.accountMenuPanel.waitFor({ state: 'visible' })
          await loc.memberShell.profileLink.tap()
          await loc.profile.root.waitFor({ state: 'visible', timeout: 8000 })
          assert.equal(await getNavStamp(page), stamp)

          await selectCustomOrNativeOption(
            page,
            loc,
            loc.profile.languageSelect,
            /简体中文/,
            'zh-Hans',
          )
          await page.waitForFunction(
            () => document.documentElement.lang === 'zh-Hans',
            undefined,
            { timeout: 6000 },
          )
          assert.equal(
            await page.evaluate(() =>
              window.localStorage.getItem('hollyfilms.language'),
            ),
            'zh-Hans',
          )
          assert.equal((await checkOverflow(page, 0)).ok, true)

          // Navigate SPA to /notifications in zh-Hans
          const zhLoc = createLocators(page, 'zh-Hans')
          await zhLoc.memberShell.accountMenuTrigger.tap()
          await zhLoc.memberShell.accountMenuPanel.waitFor({ state: 'visible' })
          await zhLoc.memberShell.notificationsLink.tap()
          await zhLoc.notifications.root.waitFor({
            state: 'visible',
            timeout: 8000,
          })
          assert.equal(await getNavStamp(page), stamp)
          await zhLoc.notifications.items.first().waitFor({ state: 'visible' })
          const notifTexts = await zhLoc.notifications.items.allTextContents()
          for (const itemText of notifTexts) {
            assert.equal(
              /Votre demande pour|Les sous-titres français|Votre compte membre|Ouvre tes demandes/i.test(
                itemText,
              ),
              false,
              `Leaked French notification body in zh-Hans: "${itemText}"`,
            )
            assertZhTerminology(itemText, 'T4-03 zh-Hans notification')
          }

          // Check 320x568 zero overflow on /profile & /notifications in zh-Hans
          await page.setViewportSize({ width: 320, height: 568 })
          await page.waitForTimeout(150)
          assert.equal((await checkOverflow(page, 0)).ok, true)
          await zhLoc.memberShell.accountMenuTrigger.tap()
          await zhLoc.memberShell.accountMenuPanel.waitFor({ state: 'visible' })
          await zhLoc.memberShell.profileLink.tap()
          await zhLoc.profile.root.waitFor({ state: 'visible', timeout: 8000 })
          assert.equal(await getNavStamp(page), stamp)
          assert.equal((await checkOverflow(page, 0)).ok, true)

          // Sign out cleanly via AccountMenu
          await page.setViewportSize({ width: 390, height: 844 })
          await zhLoc.memberShell.accountMenuTrigger.tap()
          await zhLoc.memberShell.accountMenuPanel.waitFor({ state: 'visible' })
          await zhLoc.memberShell.signOutButton.tap()
          await page.waitForFunction(
            () =>
              window.location.pathname === '/' ||
              window.location.pathname === '/login',
            undefined,
            { timeout: 6000 },
          )
          assert.equal(
            await page.evaluate(() =>
              window.localStorage.getItem('hollyfilms.jellyfin.session'),
            ),
            null,
          )
          assertCleanRuntime(ctx, 'T4-03 mobile')
        } finally {
          await ctx.close()
        }
      } finally {
        await origin.close()
      }
    },
  )

  test(
    '[M3][P0-01][P0-04][P0-07][P0-11][P1-05][P1-07][P1-10][P1-13][P1-14][P1-15][P2-06][P3-03] T4-04: Admin Operations & Accessibility / Light Mode Resilience',
    { timeout: JOURNEY_TIMEOUT },
    async () => {
      const origin = await waitForDistReady({
        googleStartUrl: '/api/auth/google/start',
      })
      try {
        // 1. Unauthenticated /admin return URL (P1-05)
        const anonCtx = await openAppContext(browser, {
          preset: 'desktop',
          locale: 'fr',
          language: 'fr',
        })
        try {
          const { page } = anonCtx
          const loc = createLocators(page, 'fr')
          await page.goto(`${origin.baseUrl}/admin`, {
            waitUntil: 'domcontentloaded',
          })
          await loc.landing.authDialog
            .waitFor({ state: 'visible', timeout: 6000 })
            .catch(() => {})
          const googleScope = (await loc.landing.authDialog
            .isVisible()
            .catch(() => false))
            ? loc.landing.authDialog
            : page
          const googleLink = googleScope
            .locator('a[href*="google"], button')
            .filter({ hasText: /Google/i })
            .first()
          await googleLink.waitFor({ state: 'visible', timeout: 6000 })
          await page.route('**/api/auth/google/start**', (route) =>
            route.fulfill({
              status: 200,
              contentType: 'text/html',
              body: '<!doctype html><html><head><style media="(prefers-reduced-motion: no-preference)">@view-transition{navigation:auto}</style></head><body>google-oauth</body></html>',
            }),
          )
          try {
            await Promise.all([
              page.waitForURL('**/api/auth/google/start**', { timeout: 6000 }),
              googleLink.click(),
            ])
          } finally {
            await page.unroute('**/api/auth/google/start**')
          }
          const returnUrl = await page.evaluate(() =>
            window.sessionStorage.getItem('hollyfilms-auth-return'),
          )
          assert.ok(
            returnUrl?.startsWith('/admin'),
            `Expected /admin preserved in rememberAppReturn (url=${page.url()}, stored=${returnUrl})`,
          )
          assertCleanRuntime(anonCtx, 'T4-04 anon return URL')
        } finally {
          await anonCtx.close()
        }

        // 2. Pass A: Admin Operations under data-performance="light" + reducedMotion="reduce"
        const passACtx = await openAppContext(browser, {
          preset: 'desktop',
          locale: 'fr',
          language: 'fr',
          session: ADMIN_SESSION,
          performanceProfile: {
            userId: ADMIN_ID,
            baseUrl: origin.baseUrl,
            profile: 'light',
          },
          reducedMotion: 'reduce',
          skipIntro: true,
          spyWebGL: true,
        })
        try {
          const { page } = passACtx
          const loc = createLocators(page, 'fr')
          await page.goto(`${origin.baseUrl}/admin`, {
            waitUntil: 'domcontentloaded',
          })
          await loc.admin.dashboard.waitFor({
            state: 'visible',
            timeout: 10_000,
          })
          const stamp = await installNavStamp(page)

          assert.equal(
            await page.evaluate(
              () => document.documentElement.dataset.performance,
            ),
            'light',
          )
          const adminLight = await checkLightModeAnimations(page)
          assert.equal(
            adminLight.ok,
            true,
            `Admin light mode failed: ${JSON.stringify(adminLight)}`,
          )

          const tokenCheck = await page.evaluate(() => {
            const st = getComputedStyle(document.documentElement)
            return {
              surface0: st
                .getPropertyValue('--hf-surface-0')
                .trim()
                .toLowerCase(),
              textMuted: st
                .getPropertyValue('--hf-text-muted')
                .trim()
                .toLowerCase(),
              italicCount: document.querySelectorAll('i').length,
            }
          })
          assert.equal(tokenCheck.surface0, '#080f1b')
          assert.equal(tokenCheck.textMuted, '#a4b6cb')
          assert.equal(tokenCheck.italicCount, 0)

          const contrast = await checkContrastRatios(page, {
            minNormal: 4.5,
            minLarge: 3.0,
          })
          assert.equal(
            contrast.ok,
            true,
            `Admin contrast violations: ${JSON.stringify(contrast.violations)}`,
          )

          const landmarks = await checkLandmarksAndHeadings(page)
          assert.equal(
            landmarks.ok,
            true,
            `Admin landmarks/headings failed: ${JSON.stringify(landmarks)}`,
          )
          assert.equal(landmarks.hasSkipLink, true)
          await loc.memberShell.skipLink.focus()
          await page.keyboard.press('Enter')
          assert.equal(
            await page.evaluate(() =>
              Boolean(
                document.activeElement?.tagName === 'MAIN' ||
                document.activeElement?.closest('main'),
              ),
            ),
            true,
            '.skip-link Enter must move focus inside <main>',
          )

          // Admin sidebar pending counters & registration reject confirm + approve
          const navTexts = await page.evaluate(() =>
            Array.from(document.querySelectorAll('.admin-navigation a')).map(
              (el) => (el.textContent ?? '').trim(),
            ),
          )
          assert.ok(navTexts.some((t) => /\d+/.test(t)))

          await loc.admin.registrationsInbox.waitFor({ state: 'visible' })
          const rejectBtn = loc.admin.registrationsInbox
            .locator('button')
            .filter({ hasText: anyTextRegex('fr', ['Refuser']) })
            .first()
          await rejectBtn.waitFor({ state: 'visible' })
          const regMutBefore = origin.getRequestCount(
            '/api/admin/registrations/',
          )
          await rejectBtn.click()
          await page.waitForTimeout(200)
          assert.equal(
            origin.getRequestCount('/api/admin/registrations/'),
            regMutBefore,
            'Rejecting registration must require confirmation before mutating',
          )
          const rejectConfirmDialog = page
            .locator('dialog[open], [role="alertdialog"]')
            .filter({ hasText: /refus|confirmer|claire_attente/i })
            .first()
          await rejectConfirmDialog.waitFor({ state: 'visible', timeout: 3000 })
          const cancelRejectBtn = rejectConfirmDialog
            .locator('button')
            .filter({ hasText: anyTextRegex('fr', ['Annuler']) })
            .first()
          await cancelRejectBtn.waitFor({ state: 'visible', timeout: 3000 })
          await cancelRejectBtn.click()
          await rejectConfirmDialog.waitFor({ state: 'hidden', timeout: 3000 })

          const approveBtn = loc.admin.registrationsInbox
            .locator('button')
            .filter({ hasText: anyTextRegex('fr', ['Approuver']) })
            .first()
          await approveBtn.click()
          await page.waitForTimeout(250)
          assert.ok(
            origin.getRequestCount('/api/admin/registrations/', 'POST') >= 1,
            'Approving registration must POST /api/admin/registrations/:id/approve',
          )

          // AdminUserEditor: heading unclipped, <Select> & <Switch>, dirty guard, strong delete confirm
          const manageMembre = page
            .locator('.admin-dashboard button')
            .filter({ hasText: /Gérer.*membre|Gérer/i })
            .first()
          await manageMembre.click()
          await loc.admin.userEditorDialog.waitFor({ state: 'visible' })

          const headingOk = await page.evaluate(() => {
            const h = document.querySelector(
              'dialog.admin-user-editor[open] .admin-user-editor-heading',
            )
            const t = document.querySelector(
              'dialog.admin-user-editor[open] h3',
            )
            return Boolean(
              h &&
              t &&
              t.getBoundingClientRect().top >=
                h.getBoundingClientRect().top - 1,
            )
          })
          assert.equal(headingOk, true, 'AdminUserEditor heading must not clip')

          let foundSelectTrigger = 0
          let foundSwitch = 0
          let foundNativeSelect = 0
          for (const tabRe of [
            /Accès aux ressources/i,
            /Lecture et permissions/i,
            /Contrôle parental/i,
          ]) {
            await loc.admin.userEditorDialog
              .locator('button, [role="tab"]')
              .filter({ hasText: tabRe })
              .first()
              .click()
            await page.waitForTimeout(100)
            foundSelectTrigger += await loc.admin.userEditorDialog
              .locator('.holly-select-trigger')
              .count()
            foundSwitch += await loc.admin.userEditorDialog
              .locator('[role="switch"].holly-switch')
              .count()
            foundNativeSelect += await loc.admin.userEditorDialog
              .locator('select')
              .count()
          }
          assert.ok(foundSelectTrigger >= 1)
          assert.equal(foundNativeSelect, 0)
          assert.ok(foundSwitch >= 1)

          await loc.admin.userEditorDialog
            .locator('[role="switch"]')
            .first()
            .click()
          await loc.admin.userEditorClose.click()
          await page.waitForTimeout(200)
          assert.equal(
            await loc.admin.userEditorDialog.count(),
            1,
            'AdminUserEditor dirty guard must keep dialog open with unsaved changes',
          )
          const discardBtn = page
            .locator('dialog[open] button, [role="alertdialog"] button')
            .filter({
              hasText: /Ignorer|Abandonner|Ne pas enregistrer|Quitter/i,
            })
            .first()
          await discardBtn.waitFor({ state: 'visible', timeout: 3000 })
          await discardBtn.click()
          if (
            !(await loc.admin.userEditorDialog.isVisible().catch(() => false))
          ) {
            await manageMembre.click()
            await loc.admin.userEditorDialog.waitFor({ state: 'visible' })
          }

          const securityTab = loc.admin.userEditorDialog
            .locator('button, [role="tab"]')
            .filter({ hasText: /Sécurité/i })
            .first()
          await securityTab.waitFor({ state: 'visible', timeout: 4000 })
          await securityTab.click()

          const deleteAccountBtn = loc.admin.userEditorDialog
            .locator('button')
            .filter({ hasText: anyTextRegex('fr', ['Supprimer le compte']) })
            .first()
          await deleteAccountBtn.waitFor({ state: 'visible', timeout: 4000 })
          const deletesBefore = origin.getRequestCount(
            '/api/admin/users/',
            'DELETE',
          )
          await deleteAccountBtn.click()
          assert.ok(
            (await loc.admin.userEditorDialog
              .locator('input[type="text"]')
              .count()) > 0,
            'Deleting user must require typed-username strong confirmation',
          )
          assert.equal(
            origin.getRequestCount('/api/admin/users/', 'DELETE'),
            deletesBefore,
            'Clicking Supprimer le compte must not DELETE before username confirmation',
          )
          await loc.admin.userEditorClose.click()
          await loc.admin.userEditorDialog.waitFor({
            state: 'hidden',
            timeout: 4000,
          })

          // Navigate SPA /admin -> /admin/requests -> /app
          await loc.admin.mediaRequestsNavLink.click()
          await page.waitForURL('**/admin/requests**', { timeout: 6000 })
          assert.equal(await getNavStamp(page), stamp)

          const backToApp = page
            .locator(
              'header a[href="/app"], nav a[href="/app"], .member-shell a[href="/app"]',
            )
            .first()
          await backToApp.click()
          await waitHomeSettled(page, loc)
          assert.equal(await getNavStamp(page), stamp)

          // PerformancePanel sr-only FPS summary & light mode invariant
          await loc.performance.launchButton.click()
          await loc.performance.panel.waitFor({ state: 'visible' })
          const fpsSummary = (
            await loc.performance.graphSummary.first().textContent()
          )?.trim()
          assert.ok(fpsSummary && /fps/i.test(fpsSummary))
          assert.equal((await checkLightModeAnimations(page)).ok, true)
          await loc.performance.closeButton.click()
          await loc.performance.dialog.waitFor({ state: 'hidden' })

          // AccountMenu Escape focus return
          await loc.memberShell.accountMenuTrigger.click()
          await loc.memberShell.accountMenuPanel.waitFor({ state: 'visible' })
          await loc.memberShell.profileLink.focus()
          await page.keyboard.press('Escape')
          await page.waitForTimeout(200)
          assert.equal(
            await page.evaluate(() =>
              document.activeElement?.classList.contains(
                'account-menu-trigger',
              ),
            ),
            true,
          )

          // PlaybackRouteStatus single <main> + PlayerSettingsPanel Tab trap
          let releasePlaybackInfo
          const playbackBlocked = new Promise((resolve) => {
            releasePlaybackInfo = resolve
          })
          await page.route('**/jellyfin/Items/*/PlaybackInfo*', async (r) => {
            await playbackBlocked
            await r.continue()
          })
          await loc.home.carouselPlay.click()
          const statusOverlay = page.locator('.playback-route-status')
          await statusOverlay.waitFor({ state: 'visible', timeout: 8000 })
          const mainCount = await page.evaluate(
            () => document.querySelectorAll('main, [role="main"]').length,
          )
          releasePlaybackInfo()
          await page.unroute('**/jellyfin/Items/*/PlaybackInfo*')
          assert.equal(
            mainCount,
            1,
            `PlaybackRouteStatus must not create duplicate <main> (found ${mainCount})`,
          )

          await loc.player.dialog.waitFor({
            state: 'visible',
            timeout: 12_000,
          })
          await loc.player.settingsTrigger.click()
          await loc.player.settingsPanel.waitFor({ state: 'visible' })
          for (let i = 0; i < 20; i += 1) {
            await page.keyboard.press('Tab')
            assert.equal(
              await page.evaluate(() =>
                Boolean(document.activeElement?.closest('.player-menu')),
              ),
              true,
              `Tab inside PlayerSettingsPanel escaped .player-menu on step ${i + 1}`,
            )
          }
          await loc.player.settingsCloseButton.click()
          await loc.player.backButton.click()
          await loc.player.dialog.waitFor({ state: 'hidden', timeout: 6000 })
          assertCleanRuntime(passACtx, 'T4-04 Pass A')
        } finally {
          await passACtx.close()
        }

        // 3. Pass B1: forced-colors: active + prefers-reduced-transparency: reduce
        const forcedCtx = await openAppContext(browser, {
          preset: 'desktop',
          locale: 'fr',
          language: 'fr',
          forcedColors: 'active',
          reducedTransparency: 'reduce',
          skipIntro: true,
        })
        try {
          const { page } = forcedCtx
          const loc = createLocators(page, 'fr')

          await page.goto(`${origin.baseUrl}/`, {
            waitUntil: 'domcontentloaded',
          })
          await loc.landing.createAccountButton.waitFor({
            state: 'visible',
            timeout: 10_000,
          })
          const ctaPaint = await inspectForcedColorsPaint(page, '.cinema-cta')
          assert.ok(ctaPaint.length >= 1 && ctaPaint[0].hasStroke)
          const landingGlass = await inspectReducedTransparencySurface(
            page,
            '.glass-control',
          )
          assert.ok(
            landingGlass.length >= 1,
            'Expected at least one visible .glass-control surface on Landing',
          )
          for (const item of landingGlass) {
            assert.equal(item.backdropFilter, 'none')
          }

          await page.evaluate((session) => {
            window.localStorage.setItem(
              'hollyfilms.jellyfin.session',
              JSON.stringify(session),
            )
            window.sessionStorage.setItem('hollyfilms.home.intro.seen', '1')
            window.sessionStorage.setItem('hollyfilms.intro.seen', '1')
          }, MEMBER_SESSION)

          await page.goto(`${origin.baseUrl}/app`, {
            waitUntil: 'domcontentloaded',
          })
          await waitHomeSettled(page, loc)
          await loc.home.carouselDots.first().waitFor({ state: 'visible' })
          const dotPaint = await inspectForcedColorsPaint(
            page,
            '.hero-dots button',
          )
          assert.ok(dotPaint.length >= 2)
          for (const d of dotPaint) {
            assert.ok(d.hasStroke || d.hasFill)
          }

          await page.goto(`${origin.baseUrl}/app?media=${SIGNAL_ID}`, {
            waitUntil: 'domcontentloaded',
          })
          await loc.mediaDetails.dialog.waitFor({
            state: 'visible',
            timeout: 10_000,
          })
          await openMediaDetailsRegionSelect(page, loc)
          await page.keyboard.press('ArrowDown')
          const selectPaint = await inspectForcedColorsPaint(
            page,
            '.holly-select-option[data-highlighted], .holly-select-option[data-selected]',
          )
          assert.ok(
            selectPaint.some((s) => s.hasFill || s.hasStroke),
            'forced-colors Select highlight must remain visible',
          )

          await page.goto(`${origin.baseUrl}/app?play=${SIGNAL_ID}`, {
            waitUntil: 'domcontentloaded',
          })
          await loc.player.controls.waitFor({
            state: 'visible',
            timeout: 10_000,
          })
          for (const sel of [
            '.player-timeline-track',
            '.player-elapsed',
            '.player-playhead',
            '.player-volume-meter [data-lit="true"]',
          ]) {
            const items = await inspectForcedColorsPaint(page, sel)
            assert.ok(
              items.some((e) => e.hasFill || e.hasStroke),
              `forced-colors ${sel} must remain visible`,
            )
          }
          const playerControlsGlass = await inspectReducedTransparencySurface(
            page,
            '.player-controls',
          )
          assert.ok(
            playerControlsGlass.length >= 1,
            'Expected visible .player-controls surface in PlaybackPlayer',
          )
          for (const ctrl of playerControlsGlass) {
            assert.equal(ctrl.backdropFilter, 'none')
          }
          assertCleanRuntime(forcedCtx, 'T4-04 Pass B1 forced-colors')
        } finally {
          await forcedCtx.close()
        }

        // 4. Pass B2: standalone prefers-reduced-transparency: reduce (alpha >= 0.94 + non-text contrast)
        const opaqueCtx = await openAppContext(browser, {
          preset: 'desktop',
          locale: 'fr',
          language: 'fr',
          session: MEMBER_SESSION,
          reducedTransparency: 'reduce',
          skipIntro: true,
        })
        try {
          const { page } = opaqueCtx
          const loc = createLocators(page, 'fr')

          const assertOpaque = (matches, label) => {
            assert.ok(matches.length >= 1, `Expected visible ${label}`)
            for (const m of matches) {
              assert.equal(m.backdropFilter, 'none')
              assert.ok(
                m.alpha >= 0.94,
                `${label} alpha must be >= 0.94, got ${m.alpha} (${m.backgroundColor})`,
              )
            }
          }

          await page.goto(`${origin.baseUrl}/app`, {
            waitUntil: 'domcontentloaded',
          })
          await waitHomeSettled(page, loc)
          await page
            .locator('.home-carousel .hero-glass')
            .first()
            .waitFor({ state: 'visible' })
          assertOpaque(
            await inspectReducedTransparencySurface(page, '.hero-glass'),
            '.hero-glass',
          )
          await loc.memberShell.accountMenuTrigger.click()
          await loc.memberShell.accountMenuPanel.waitFor({ state: 'visible' })
          assertOpaque(
            await inspectReducedTransparencySurface(
              page,
              '.account-menu-panel',
            ),
            '.account-menu-panel',
          )

          await page.goto(`${origin.baseUrl}/app?media=${SIGNAL_ID}`, {
            waitUntil: 'domcontentloaded',
          })
          await loc.mediaDetails.dialog.waitFor({
            state: 'visible',
            timeout: 10_000,
          })
          assertOpaque(
            await inspectReducedTransparencySurface(page, '.detail-toolbar'),
            '.detail-toolbar',
          )
          await openMediaDetailsRegionSelect(page, loc)
          assertOpaque(
            await inspectReducedTransparencySurface(
              page,
              '.holly-select-popup',
            ),
            '.holly-select-popup',
          )
          await page.keyboard.press('Escape')

          await page.goto(`${origin.baseUrl}/app?play=${SIGNAL_ID}`, {
            waitUntil: 'domcontentloaded',
          })
          await loc.player.controls.waitFor({
            state: 'visible',
            timeout: 10_000,
          })
          assertOpaque(
            await inspectReducedTransparencySurface(page, '.player-controls'),
            '.player-controls',
          )
          await loc.player.settingsTrigger.click()
          await loc.player.settingsPanel.waitFor({ state: 'visible' })
          assertOpaque(
            await inspectReducedTransparencySurface(page, '.player-menu'),
            '.player-menu',
          )

          const nonText = await checkNonTextContrast(
            page,
            ['.player-timeline-track', '.player-timeline input[type="range"]'],
            3.0,
          )
          assert.equal(
            nonText.ok,
            true,
            `Reduced-transparency non-text contrast violations: ${JSON.stringify(nonText.violations)}`,
          )
          assertCleanRuntime(opaqueCtx, 'T4-04 Pass B2 reduced-transparency')
        } finally {
          await opaqueCtx.close()
        }
      } finally {
        await origin.close()
      }
    },
  )
})
