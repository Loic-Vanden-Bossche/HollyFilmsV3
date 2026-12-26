import assert from 'node:assert/strict'
import test, { after, before, beforeEach, describe } from 'node:test'
import { createMockOrigin } from './helpers/mock-server.mjs'
import {
  getWebGLSpyState,
  launchBrowser,
  openAppContext,
} from './helpers/browser.mjs'
import {
  checkContrastRatios,
  checkLandmarksAndHeadings,
  checkLightModeAnimations,
  checkTouchTargets,
  measureIntroMountState,
  measureTimelineLayoutCount,
} from './helpers/probes.mjs'
import { createLocators } from './helpers/locators.mjs'

const MEMBER_ID = '00000000000000000000000000000001'
const SIGNAL_ID = '1'.repeat(32)

const MEMBER_SESSION = {
  accessToken: 'token-member-0001',
  deviceId: 'e2e-device-1',
}

const ADMIN_SESSION = {
  accessToken: 'token-admin-0002',
  deviceId: 'e2e-device-2',
}

async function waitForHomeReady(page, loc) {
  await loc.home.page.waitFor({ state: 'visible', timeout: 15000 })
  await loc.home.carousel.waitFor({ state: 'visible', timeout: 15000 })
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

describe('Tier 1 — R3 Motion Craft, Runtime Performance & Keyboard Accessibility (M3)', () => {
  let origin
  let browser

  before(async () => {
    origin = await createMockOrigin()
    browser = await launchBrowser()
  })

  beforeEach(() => {
    origin.resetState()
    origin.setAuthMode('valid')
  })

  after(async () => {
    await browser?.close()
    await origin?.close()
  })

  test('[M3][P0-05] T1-19a: LightRays uses low-power GPU, pauses on AuthDialog without unmount, loses context on unmount', async () => {
    const ctx = await openContextWithDrawSpy(browser, {
      preset: 'desktop',
      locale: 'fr',
      spyWebGL: true,
    })
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')

      await page.goto(`${origin.baseUrl}/`, { waitUntil: 'networkidle' })
      await loc.landing.root.waitFor({ state: 'visible' })
      const canvas = page.locator('.light-rays__canvas')
      await canvas.waitFor({ state: 'visible' })

      const initialSpy = await getWebGLSpyState(page)
      assert.equal(initialSpy.contexts.length, 1)
      assert.equal(initialSpy.contexts[0].contextType, 'webgl2')
      assert.equal(
        initialSpy.contexts[0].powerPreference,
        'low-power',
        'LightRays must request powerPreference: "low-power"',
      )
      assert.equal(initialSpy.activeCount, 1)
      assert.equal(initialSpy.loseContextCalls, 0)

      await page.evaluate(() => {
        window.__e2eCanvasNode = document.querySelector('.light-rays__canvas')
      })

      await loc.landing.signInButton.click()
      await loc.landing.authDialog.waitFor({ state: 'visible' })
      await page.waitForTimeout(180)

      const sameCanvasWhileOpen = await page.evaluate(
        () =>
          document.querySelector('.light-rays__canvas') ===
          window.__e2eCanvasNode,
      )
      assert.equal(
        sameCanvasWhileOpen,
        true,
        'LightRays canvas must stay mounted (paused) while AuthDialog is open',
      )

      const drawsStart = await page.evaluate(() => window.__e2eDrawCalls)
      await page.waitForTimeout(260)
      const drawsEnd = await page.evaluate(() => window.__e2eDrawCalls)
      assert.equal(
        drawsEnd - drawsStart,
        0,
        'LightRays draw loop must pause while AuthDialog is open',
      )

      const modalSpy = await getWebGLSpyState(page)
      assert.equal(modalSpy.contexts.length, 1)
      assert.equal(modalSpy.activeCount, 1)
      assert.equal(modalSpy.loseContextCalls, 0)

      await loc.login.usernameInput.fill('membre')
      await loc.login.passwordInput.fill('Password123!')
      await loc.login.submitButton.click()

      await waitForHomeReady(page, loc)
      await page.waitForTimeout(200)

      const unmountSpy = await getWebGLSpyState(page)
      assert.ok(
        unmountSpy.loseContextCalls >= 1,
        `Expected WEBGL_lose_context.loseContext() on true unmount, got ${unmountSpy.loseContextCalls}`,
      )
      assert.equal(unmountSpy.activeCount, 0)
    } finally {
      await ctx.close()
    }
  })

  test('[M3][P0-06] T1-20a: HomeCarousel reveal waits for introElapsed and sessionStorage gates .home-intro to first session', async () => {
    const ctx = await openAppContext(browser, {
      preset: 'desktop',
      locale: 'fr',
      session: MEMBER_SESSION,
      skipIntro: false,
      reducedMotion: 'no-preference',
    })
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')

      await page.addInitScript(() => {
        const timeline = (window.__e2eIntroTimeline = {
          sawIntro: false,
          revealedBeforeIntroEnded: false,
          introEndTime: null,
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
          if (!intro && timeline.sawIntro && timeline.introEndTime === null) {
            timeline.introEndTime = performance.now()
          }
        })
        observer.observe(document, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['data-opening', 'style', 'class'],
        })
      })

      await page.goto(`${origin.baseUrl}/app`, { waitUntil: 'networkidle' })
      await waitForHomeReady(page, loc)
      await page.waitForTimeout(1000)

      const firstLoad = await page.evaluate(() => window.__e2eIntroTimeline)
      assert.equal(
        firstLoad.sawIntro,
        true,
        'Fresh session arrival on /app must play .home-intro once',
      )
      assert.equal(
        firstLoad.revealedBeforeIntroEnded,
        false,
        'HomeCarousel [data-hero-stage] must not reveal while .home-aperture is still covering the stage',
      )

      const hasSessionGate = await page.evaluate(() =>
        Object.keys(window.sessionStorage).some((k) =>
          k.toLowerCase().includes('intro'),
        ),
      )
      assert.equal(
        hasSessionGate,
        true,
        'sessionStorage must record that the first-session .home-intro has played',
      )

      await page.goto(`${origin.baseUrl}/profile`, { waitUntil: 'networkidle' })
      await loc.profile.root.waitFor({ state: 'visible' })

      await page.goto(`${origin.baseUrl}/app`, { waitUntil: 'networkidle' })
      await waitForHomeReady(page, loc)
      await page.waitForTimeout(300)

      const returnLoad = await page.evaluate(() => ({
        sawIntro: window.__e2eIntroTimeline?.sawIntro ?? false,
        dataOpening:
          document.querySelector('.home-page')?.getAttribute('data-opening') ??
          null,
      }))
      assert.equal(
        returnLoad.sawIntro,
        false,
        'Returning to /app in the same session must skip .home-intro',
      )
      assert.notEqual(returnLoad.dataOpening, 'true')
    } finally {
      await ctx.close()
    }
  })

  test('[M3][P0-07] T1-21a: data-performance="light" disables all animations (incl. pseudo-elements), WebGL, and blur fallbacks', async () => {
    const ctx = await openAppContext(browser, {
      preset: 'desktop',
      locale: 'fr',
      session: MEMBER_SESSION,
      performanceProfile: {
        userId: MEMBER_ID,
        baseUrl: origin.baseUrl,
        profile: 'light',
      },
      skipIntro: true,
      spyWebGL: true,
    })
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')

      await page.goto(`${origin.baseUrl}/`, { waitUntil: 'networkidle' })
      await loc.landing.root.waitFor({ state: 'visible' })
      const landingPerf = await page.evaluate(
        () => document.documentElement.dataset.performance,
      )
      assert.equal(landingPerf, 'light')

      const landingLight = await checkLightModeAnimations(page)
      assert.equal(
        landingLight.ok,
        true,
        `Landing light mode failed: ${JSON.stringify(landingLight)}`,
      )

      await page.goto(`${origin.baseUrl}/app`, { waitUntil: 'networkidle' })
      await waitForHomeReady(page, loc)

      await page.evaluate(() => window.scrollTo(0, 320))
      await page.waitForTimeout(200)
      await loc.memberShell.accountMenuTrigger.click()
      await loc.memberShell.accountMenuPanel.waitFor({ state: 'visible' })
      await page.waitForTimeout(200)

      const homeLight = await checkLightModeAnimations(page)
      assert.equal(
        homeLight.ok,
        true,
        `Home light mode failed (animations/pseudo/blur/webgl): ${JSON.stringify(homeLight)}`,
      )

      await page.keyboard.press('Escape')
      await page.evaluate(() => window.scrollTo(0, 0))
      await loc.home.carouselOpenDetails.click()
      await loc.mediaDetails.dialog.waitFor({ state: 'visible' })
      await page.waitForTimeout(250)

      const detailsLight = await checkLightModeAnimations(page)
      assert.equal(
        detailsLight.ok,
        true,
        `MediaDetails light mode failed (backdrop/toolbar/badges): ${JSON.stringify(detailsLight)}`,
      )
    } finally {
      await ctx.close()
    }
  })

  test('[M3][P0-08] T1-22a: Deferred Home shelf mounting keeps mountedCards <= 10 at opening and long tasks < 100 ms', async () => {
    const ctx = await openAppContext(browser, {
      preset: 'desktop',
      locale: 'fr',
      session: MEMBER_SESSION,
      skipIntro: true,
      trackLongTasks: true,
    })
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')

      await page.goto(`${origin.baseUrl}/app`, { waitUntil: 'networkidle' })
      await waitForHomeReady(page, loc)
      await loc.home.shelves.first().waitFor({ state: 'visible' })
      await page.waitForTimeout(300)

      const shelfCount = await loc.home.shelves.count()
      assert.ok(
        shelfCount >= 6,
        `Expected >= 6 Home shelves to test deferred mounting, found ${shelfCount}`,
      )

      const openingState = await measureIntroMountState(page)
      assert.ok(
        openingState.mountedCards <= 10,
        `Expected mountedCards <= 10 at opening (deferred shelves), got ${openingState.mountedCards}`,
      )
      assert.ok(
        openingState.longestTaskMs < 100,
        `Expected opening longest task < 100 ms, got ${openingState.longestTaskMs} ms`,
      )

      await page.evaluate(() =>
        window.scrollTo(0, document.body.scrollHeight * 0.75),
      )
      await page.waitForTimeout(450)
      const afterScroll = await measureIntroMountState(page)
      assert.ok(
        afterScroll.mountedCards > openingState.mountedCards,
        `Expected deferred shelves to hydrate cards on scroll (${openingState.mountedCards} -> ${afterScroll.mountedCards})`,
      )
    } finally {
      await ctx.close()
    }
  })

  test('[M3][P0-09] T1-23a: Searchable Select (Combobox) Escape closes only Combobox and restores trigger focus without closing MediaDetails', async () => {
    const ctx = await openAppContext(browser, {
      preset: 'desktop',
      locale: 'fr',
      session: MEMBER_SESSION,
      skipIntro: true,
    })
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')

      await page.goto(`${origin.baseUrl}/app?media=${SIGNAL_ID}`, {
        waitUntil: 'networkidle',
      })
      await loc.mediaDetails.dialog.waitFor({ state: 'visible' })

      await loc.mediaDetails.providersSection.scrollIntoViewIfNeeded()
      const providerSettingsBtn = loc.mediaDetails.providersSection.getByRole(
        'button',
        { name: /Paramètres des disponibilités|Provider settings/i },
      )
      await providerSettingsBtn.click()
      await loc.mediaDetails.providerRegionSelect.waitFor({ state: 'visible' })
      await loc.mediaDetails.providerRegionSelect.click()

      await loc.select.popup.waitFor({ state: 'visible' })
      assert.ok(
        (await page.locator('.holly-select-searchable').count()) > 0,
        'MediaDetails region select must be a searchable Combobox (.holly-select-searchable)',
      )
      await loc.select.searchInput.waitFor({ state: 'visible' })

      await page.keyboard.press('Escape')
      await page.waitForTimeout(200)

      assert.equal(
        await loc.select.popup.count(),
        0,
        'Combobox popup must close on Escape from Combobox.Input',
      )
      assert.equal(
        await loc.mediaDetails.dialog.isVisible(),
        true,
        'MediaDetails dialog must remain open when Escape closes an open Combobox',
      )

      const focusOnTriggerFromInput = await page.evaluate(() => {
        const active = document.activeElement
        return Boolean(
          active?.closest('#detail-providers') &&
          active.classList.contains('holly-select-trigger'),
        )
      })
      assert.equal(
        focusOnTriggerFromInput,
        true,
        'Focus must return to the Combobox trigger after Escape from Combobox.Input',
      )

      await loc.mediaDetails.providerRegionSelect.click()
      await loc.select.popup.waitFor({ state: 'visible' })
      assert.ok(
        (await page.locator('.holly-select-searchable').count()) > 0,
        'MediaDetails region select must remain a searchable Combobox (.holly-select-searchable)',
      )
      await loc.mediaDetails.providerRegionSelect.focus()
      const triggerFocusedBeforeEscape =
        await loc.mediaDetails.providerRegionSelect.evaluate(
          (el) => document.activeElement === el,
        )
      assert.equal(
        triggerFocusedBeforeEscape,
        true,
        'Combobox.Trigger must be focused before testing trigger Escape propagation',
      )

      await page.keyboard.press('Escape')
      await page.waitForTimeout(200)

      assert.equal(
        await loc.select.popup.count(),
        0,
        'Combobox popup must close on Escape when focus is on Combobox.Trigger',
      )
      assert.equal(
        await loc.mediaDetails.dialog.isVisible(),
        true,
        'MediaDetails dialog must remain open when Escape closes Combobox from Combobox.Trigger focus',
      )

      const focusOnTriggerAfterTriggerEscape = await page.evaluate(() => {
        const active = document.activeElement
        return Boolean(
          active?.closest('#detail-providers') &&
          active.classList.contains('holly-select-trigger'),
        )
      })
      assert.equal(
        focusOnTriggerAfterTriggerEscape,
        true,
        'Focus must remain on the Combobox trigger after Escape from Combobox.Trigger',
      )

      await page.goto(`${origin.baseUrl}/app?play=${SIGNAL_ID}&paused=1`, {
        waitUntil: 'networkidle',
      })
      await loc.player.dialog.waitFor({ state: 'visible' })
      await loc.player.settingsTrigger.click()
      await loc.player.settingsPanel.waitFor({ state: 'visible' })

      const qualityTrigger = loc.player.settingsPanel
        .locator('.holly-select-trigger[aria-label="Qualité"]')
        .or(loc.player.settingsPanel.locator('.holly-select-trigger').first())
        .first()
      await qualityTrigger.click()
      await loc.select.popup.waitFor({ state: 'visible' })
      assert.ok(
        (await page.locator('.holly-select-searchable').count()) > 0,
        'PlaybackPlayer Quality Select must open as a searchable .holly-select-searchable Combobox (>= 8 options)',
      )

      await page.keyboard.press('Escape')
      await page.waitForTimeout(200)

      assert.equal(
        await loc.select.popup.count(),
        0,
        'Player Settings searchable Combobox popup must close on Escape from Combobox.Input',
      )
      assert.equal(
        await loc.player.settingsPanel.isVisible(),
        true,
        'Player Settings panel must remain open when Escape closes an open Combobox',
      )
      assert.equal(
        await loc.player.dialog.isVisible(),
        true,
        'PlaybackPlayer dialog must remain open when Escape closes an open Combobox',
      )
      assert.equal(
        await qualityTrigger.evaluate((el) => document.activeElement === el),
        true,
        'Focus must return to PlaybackPlayer Combobox trigger after Escape from Combobox.Input',
      )

      await qualityTrigger.click()
      await loc.select.popup.waitFor({ state: 'visible' })
      assert.ok(
        (await page.locator('.holly-select-searchable').count()) > 0,
        'PlaybackPlayer Quality Select must remain .holly-select-searchable on reopen',
      )
      await qualityTrigger.focus()
      await page.keyboard.press('Escape')
      await page.waitForTimeout(200)

      assert.equal(
        await loc.select.popup.count(),
        0,
        'Player Settings searchable Combobox popup must close on Escape from Combobox.Trigger',
      )
      assert.equal(
        await loc.player.settingsPanel.isVisible(),
        true,
        'Player Settings panel must remain open when Escape closes Combobox from Combobox.Trigger',
      )
      assert.equal(
        await loc.player.dialog.isVisible(),
        true,
        'PlaybackPlayer dialog must remain open when Escape closes Combobox from Combobox.Trigger',
      )
      assert.equal(
        await qualityTrigger.evaluate((el) => document.activeElement === el),
        true,
        'Focus must stay on PlaybackPlayer Combobox trigger after Escape from Combobox.Trigger',
      )
    } finally {
      await ctx.close()
    }
  })

  test('[M3][P0-10] T1-24a: ArtworkPreview does not auto-expand on keyboard focus, Tab traversal is compact, Enter opens MediaDetails', async () => {
    const ctx = await openAppContext(browser, {
      preset: 'desktop',
      locale: 'fr',
      session: MEMBER_SESSION,
      skipIntro: true,
    })
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')

      await page.goto(`${origin.baseUrl}/app`, { waitUntil: 'networkidle' })
      await waitForHomeReady(page, loc)
      await loc.home.mediaTiles.first().waitFor({ state: 'visible' })

      await page.mouse.move(0, 0)

      const firstCardTrigger = loc.home.mediaTileTriggers.first()
      await firstCardTrigger.scrollIntoViewIfNeeded()
      await firstCardTrigger.focus()
      await page.waitForTimeout(350)

      const expandedOnFocus = await loc.home.artworkPreviewPanel.count()
      assert.equal(
        expandedOnFocus,
        0,
        'ArtworkPreview must NOT auto-expand when a card receives keyboard focus',
      )

      let tabCount = 0
      let cardsVisited = 1
      const initialCardId = await firstCardTrigger.evaluate(
        (el) =>
          el.closest('[data-media-id]')?.getAttribute('data-media-id') ?? '',
      )
      const visitedIds = new Set([initialCardId])

      while (tabCount < 14 && cardsVisited < 5) {
        await page.keyboard.press('Tab')
        tabCount += 1
        await page.waitForTimeout(80)
        assert.equal(
          await loc.home.artworkPreviewPanel.count(),
          0,
          'ArtworkPreview must stay closed during keyboard Tab traversal',
        )
        const currentCardId = await page.evaluate(
          () =>
            document.activeElement
              ?.closest(
                '.media-tile[data-media-id], .artwork-preview[data-media-id]',
              )
              ?.getAttribute('data-media-id') ?? null,
        )
        if (currentCardId && !visitedIds.has(currentCardId)) {
          visitedIds.add(currentCardId)
          cardsVisited = visitedIds.size
        }
      }

      assert.ok(
        cardsVisited >= 4,
        `Expected compact Tab traversal across cards (visited ${cardsVisited} cards in ${tabCount} Tabs)`,
      )

      const previewOpenBtns = await page.evaluate(() =>
        Array.from(document.querySelectorAll('.artwork-preview-open')).map(
          (el) => el.getAttribute('aria-hidden'),
        ),
      )
      for (const hiddenAttr of previewOpenBtns) {
        assert.equal(
          hiddenAttr,
          'true',
          '.artwork-preview-open must have aria-hidden="true"',
        )
      }

      await page.keyboard.press('Enter')
      await loc.mediaDetails.dialog.waitFor({ state: 'visible', timeout: 5000 })
      assert.equal(await loc.mediaDetails.dialog.isVisible(), true)
    } finally {
      await ctx.close()
    }
  })

  test('[M3][P1-11] T1-25a: Timeline hover pointermove sweep keeps CDP LayoutCount < 10', async () => {
    const ctx = await openAppContext(browser, {
      preset: 'desktop',
      locale: 'fr',
      session: MEMBER_SESSION,
      skipIntro: true,
    })
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')

      await page.goto(`${origin.baseUrl}/app?play=${SIGNAL_ID}&paused=1`, {
        waitUntil: 'networkidle',
      })
      await loc.player.dialog.waitFor({ state: 'visible' })
      await loc.player.timeline.waitFor({ state: 'visible' })

      const metrics = await measureTimelineLayoutCount(
        page,
        loc.player.timeline,
        2500,
      )
      assert.ok(
        metrics.frames >= 20,
        `Expected >= 20 rAF sweep frames, got ${metrics.frames}`,
      )
      assert.ok(
        metrics.layoutCount < 10,
        `Timeline hover thrash: LayoutCount=${metrics.layoutCount} (expected < 10)`,
      )
    } finally {
      await ctx.close()
    }
  })

  test('[M3][P1-12] T1-26a: Compositor-only motion (no Top-10 background-position loop, no clipPath on <video>, calm CatalogueBackdrop, compositor dots)', async () => {
    const ctx = await openAppContext(browser, {
      preset: 'desktop',
      locale: 'fr',
      session: MEMBER_SESSION,
      skipIntro: true,
    })
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')

      await page.goto(`${origin.baseUrl}/app`, { waitUntil: 'networkidle' })
      await waitForHomeReady(page, loc)
      await page.waitForTimeout(300)

      const homeMotionAudit = await page.evaluate(() => {
        const bgPosAnims = []
        for (const anim of document.getAnimations({ subtree: true })) {
          const effect = anim.effect
          const frames =
            effect && typeof effect.getKeyframes === 'function'
              ? effect.getKeyframes()
              : []
          if (frames.some((kf) => 'backgroundPosition' in kf)) {
            bgPosAnims.push(anim.animationName || anim.id || 'unnamed')
          }
        }
        const stardust = Array.from(
          document.querySelectorAll('.catalogue-stardust, .catalogue-ribbon'),
        ).filter((el) => {
          const st = getComputedStyle(el)
          return st.display !== 'none' && st.visibility !== 'hidden'
        }).length

        const dotStyles = Array.from(
          document.querySelectorAll(
            '.hero-dots button, .hero-dots button span',
          ),
        ).map((el) => getComputedStyle(el).transitionProperty)

        return { bgPosAnims, stardust, dotStyles }
      })

      assert.equal(
        homeMotionAudit.bgPosAnims.length,
        0,
        `Found non-composited backgroundPosition animations: ${homeMotionAudit.bgPosAnims.join(', ')}`,
      )
      assert.equal(
        homeMotionAudit.stardust,
        0,
        'CatalogueBackdrop must not render active .catalogue-stardust / .catalogue-ribbon layers',
      )

      await page.goto(`${origin.baseUrl}/app?play=${SIGNAL_ID}&paused=1`, {
        waitUntil: 'networkidle',
      })
      await loc.player.dialog.waitFor({ state: 'visible' })
      await page.waitForTimeout(250)

      const videoClipPath = await page.evaluate(() => {
        const video = document.querySelector('video.player-video')
        if (!video) return null
        const computed = getComputedStyle(video).clipPath
        const animHasClipPath = document
          .getAnimations({ subtree: true })
          .some((anim) => {
            const target =
              anim.effect && 'target' in anim.effect ? anim.effect.target : null
            if (target !== video) return false
            const kfs =
              typeof anim.effect.getKeyframes === 'function'
                ? anim.effect.getKeyframes()
                : []
            return kfs.some((kf) => 'clipPath' in kf)
          })
        return { computed, animHasClipPath }
      })
      assert.ok(videoClipPath, 'Expected video.player-video to be present')
      assert.equal(videoClipPath.computed, 'none')
      assert.equal(videoClipPath.animHasClipPath, false)
    } finally {
      await ctx.close()
    }
  })

  test('[M3][P1-13] T1-27a: PerformanceDebug pauses shaders, Home pause decouples MediaDetails/GooeyNav, reduced-motion is reactive', async () => {
    const ctx = await openContextWithDrawSpy(browser, {
      preset: 'desktop',
      locale: 'fr',
      session: ADMIN_SESSION,
      skipIntro: true,
      spyWebGL: true,
    })
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')

      await page.goto(`${origin.baseUrl}/`, { waitUntil: 'networkidle' })
      await loc.landing.root.waitFor({ state: 'visible' })
      await loc.performance.launchButton.waitFor({ state: 'visible' })
      await loc.performance.launchButton.click()
      await loc.performance.dialog.waitFor({ state: 'visible' })
      await page.waitForTimeout(180)

      const drawsA = await page.evaluate(() => window.__e2eDrawCalls)
      await page.waitForTimeout(260)
      const drawsB = await page.evaluate(() => window.__e2eDrawCalls)
      assert.equal(
        drawsB - drawsA,
        0,
        'Opening PerformanceDebug must pause background WebGL shaders',
      )

      await loc.performance.closeButton.click()
      await loc.performance.dialog.waitFor({ state: 'hidden' })

      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.waitForTimeout(180)
      const stillAfterReduced =
        await loc.landing.root.getAttribute('data-still')
      assert.equal(
        stillAfterReduced,
        'true',
        'Landing must react dynamically to prefers-reduced-motion: reduce without page reload',
      )

      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await page.goto(`${origin.baseUrl}/app`, { waitUntil: 'networkidle' })
      await waitForHomeReady(page, loc)

      const pauseBgButton = loc.home.page
        .locator('footer.home-footer button')
        .filter({ hasText: /Mettre le fond en pause|Pause background/i })
      await pauseBgButton.click()
      await page.waitForTimeout(150)

      const firstCardTrigger = loc.home.mediaTileTriggers.first()
      const box = await firstCardTrigger.boundingBox()
      assert.ok(box)
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await page.waitForTimeout(650)

      const hoverPlayingVideo = await page.evaluate(() => {
        const video = document.querySelector('.artwork-preview-panel video')
        return Boolean(video && !video.paused)
      })
      assert.equal(
        hoverPlayingVideo,
        false,
        'ArtworkPreview must not start hover video while Home background is paused',
      )

      await page.mouse.move(0, 0)
      await loc.home.carouselOpenDetails.click()
      await loc.mediaDetails.dialog.waitFor({ state: 'visible' })
      const detailsTransition = await page.evaluate(() => {
        const dialog = document.querySelector('dialog.media-dialog')
        return dialog?.getAttribute('data-motion') ?? null
      })
      assert.notEqual(
        detailsTransition,
        'reduced',
        'Home background pause must not force MediaDetails into reduced/paused motion',
      )
    } finally {
      await ctx.close()
    }
  })

  test('[M3][P1-14] T1-28a: AccountMenu Escape & ARIA, single <main> on PlaybackRouteStatus, scoped player shortcuts & disable toggle, PlayerSettingsPanel/SubtitleOffset focus traps, Subtitles/SessionActions ARIA, no role-less span[aria-label]', async () => {
    const ctx = await openAppContext(browser, {
      preset: 'desktop',
      locale: 'fr',
      session: MEMBER_SESSION,
      skipIntro: true,
    })
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')

      await page.goto(`${origin.baseUrl}/app`, { waitUntil: 'networkidle' })
      await waitForHomeReady(page, loc)

      const ariaDesc =
        await loc.memberShell.accountMenuTrigger.getAttribute(
          'aria-description',
        )
      assert.equal(
        ariaDesc,
        null,
        'AccountMenu trigger must not use invalid/unsupported aria-description',
      )

      await loc.memberShell.accountMenuTrigger.click()
      await loc.memberShell.accountMenuPanel.waitFor({ state: 'visible' })
      await loc.memberShell.profileLink.focus()
      await page.keyboard.press('Escape')
      await page.waitForTimeout(220)

      assert.equal(await loc.memberShell.accountMenuPanel.count(), 0)
      const returnedToTrigger = await page.evaluate(() =>
        document.activeElement?.classList.contains('account-menu-trigger'),
      )
      assert.equal(
        returnedToTrigger,
        true,
        'AccountMenu Escape must return focus to .account-menu-trigger',
      )

      const rolelessSpanLabels = await page.evaluate(() =>
        Array.from(document.querySelectorAll('span[aria-label]:not([role])'))
          .filter((el) => getComputedStyle(el).display !== 'none')
          .map((el) => el.getAttribute('aria-label')),
      )
      assert.equal(
        rolelessSpanLabels.length,
        0,
        `Found role-less span[aria-label] elements: ${rolelessSpanLabels.join(', ')}`,
      )

      let releasePlaybackInfo
      const playbackBlocked = new Promise((resolve) => {
        releasePlaybackInfo = resolve
      })
      await page.route('**/jellyfin/Items/*/PlaybackInfo*', async (route) => {
        await playbackBlocked
        await route.continue()
      })

      await page.goto(`${origin.baseUrl}/app?play=${SIGNAL_ID}&paused=1`, {
        waitUntil: 'domcontentloaded',
      })
      const statusOverlay = page.locator('.playback-route-status')
      await statusOverlay.waitFor({ state: 'visible', timeout: 10000 })
      const mainCountDuringStatus = await page.evaluate(
        () => document.querySelectorAll('main, [role="main"]').length,
      )
      releasePlaybackInfo()
      await page.unroute('**/jellyfin/Items/*/PlaybackInfo*')

      assert.equal(
        mainCountDuringStatus,
        1,
        `PlaybackRouteStatus must not create a duplicate <main> landmark (found ${mainCountDuringStatus})`,
      )

      await loc.player.dialog.waitFor({ state: 'visible', timeout: 15000 })
      await loc.player.subtitlesTrigger.waitFor({
        state: 'visible',
        timeout: 15000,
      })

      const subtitlesAttrs = await page.evaluate(() => {
        const btn = document.querySelector('[data-subtitles-trigger]')
        if (!btn) return null
        return {
          pressed: btn.getAttribute('aria-pressed'),
          expanded: btn.getAttribute('aria-expanded'),
        }
      })
      assert.ok(subtitlesAttrs)
      assert.equal(
        Boolean(
          subtitlesAttrs.pressed !== null && subtitlesAttrs.expanded !== null,
        ),
        false,
        'Subtitles trigger must not combine conflicting aria-pressed and aria-expanded',
      )

      const invalidSessionWrappers = await page.evaluate(
        () =>
          Array.from(
            document.querySelectorAll('.player-session-actions span[tabindex]'),
          ).filter((el) => !el.getAttribute('role')).length,
      )
      assert.equal(
        invalidSessionWrappers,
        0,
        'PlayerSessionActions must not wrap buttons in role-less <span tabIndex={0}>',
      )

      const capturePlayerState = () =>
        page.evaluate(() => {
          const video = document.querySelector('video.player-video')
          return {
            paused: video?.paused ?? null,
            muted: video?.muted ?? null,
            currentTime: video?.currentTime ?? 0,
            fullscreen: Boolean(document.fullscreenElement),
            captionsCount: document.querySelectorAll('.player-captions > *')
              .length,
          }
        })

      await loc.player.video.waitFor({ state: 'visible', timeout: 10000 })
      await page.waitForTimeout(250)

      await loc.player.muteButton.focus()
      const buttonFocused = await page.evaluate(
        () => document.activeElement?.tagName === 'BUTTON',
      )
      assert.equal(
        buttonFocused,
        true,
        'Expected a player control <button> to be focused before testing single-key shortcut scoping',
      )

      const beforeButtonShortcuts = await capturePlayerState()
      for (const key of ['k', 'j', 'l', 'm', 'f', 'c']) {
        await page.keyboard.press(key)
        await page.waitForTimeout(80)
        const snap = await capturePlayerState()
        assert.equal(
          snap.paused,
          beforeButtonShortcuts.paused,
          `Single-key shortcut "${key}" must not toggle playback while a <button> is focused`,
        )
        assert.equal(
          snap.muted,
          beforeButtonShortcuts.muted,
          `Single-key shortcut "${key}" must not toggle mute while a <button> is focused`,
        )
        assert.ok(
          Math.abs(snap.currentTime - beforeButtonShortcuts.currentTime) < 0.5,
          `Single-key shortcut "${key}" must not seek while a <button> is focused`,
        )
        assert.equal(
          snap.fullscreen,
          beforeButtonShortcuts.fullscreen,
          `Single-key shortcut "${key}" must not toggle fullscreen while a <button> is focused`,
        )
        assert.equal(
          snap.captionsCount,
          beforeButtonShortcuts.captionsCount,
          `Single-key shortcut "${key}" must not toggle captions while a <button> is focused`,
        )
      }

      await loc.player.settingsTrigger.click()
      await loc.player.settingsPanel.waitFor({ state: 'visible' })
      for (let i = 0; i < 20; i += 1) {
        await page.keyboard.press('Tab')
        const focusInsideSettings = await page.evaluate(() =>
          Boolean(document.activeElement?.closest('.player-menu')),
        )
        assert.equal(
          focusInsideSettings,
          true,
          `Tab navigation inside PlayerSettingsPanel escaped .player-menu on step ${i + 1}`,
        )
      }

      const shortcutToggle = loc.player.settingsPanel
        .getByRole('switch', {
          name: /raccourci|single[- ]key|shortcut|快捷键/i,
        })
        .or(
          loc.player.settingsPanel.getByRole('checkbox', {
            name: /raccourci|single[- ]key|shortcut|快捷键/i,
          }),
        )
        .first()
      await assert.doesNotReject(
        () => shortcutToggle.waitFor({ state: 'visible', timeout: 3000 }),
        'Player Settings must expose a toggle to disable single-key player shortcuts (WCAG 2.1.4)',
      )

      const toggleMeta = await shortcutToggle.evaluate((el) => {
        const label =
          el.getAttribute('aria-label') ||
          el
            .getAttribute('aria-labelledby')
            ?.split(/\s+/)
            .map((id) => document.getElementById(id)?.textContent ?? '')
            .join(' ') ||
          el.closest('label')?.textContent ||
          ''
        const checked =
          el.getAttribute('aria-checked') != null
            ? el.getAttribute('aria-checked') === 'true'
            : Boolean(/** @type {HTMLInputElement} */ (el).checked)
        return { label, checked }
      })
      const isDisableModeLabel = /désactiver|disable|关闭|禁用/i.test(
        toggleMeta.label,
      )
      const targetChecked = isDisableModeLabel
      if (toggleMeta.checked !== targetChecked) {
        await shortcutToggle.click()
        await page.waitForTimeout(100)
      }
      const checkedAfterToggle = await shortcutToggle.evaluate((el) =>
        el.getAttribute('aria-checked') != null
          ? el.getAttribute('aria-checked') === 'true'
          : Boolean(/** @type {HTMLInputElement} */ (el).checked),
      )
      assert.equal(
        checkedAfterToggle,
        targetChecked,
        'Single-key shortcuts toggle in Player Settings must reflect disabled state',
      )

      await page.keyboard.press('Escape')
      await page.waitForTimeout(200)
      const restoredToSettingsTrigger = await page.evaluate(() =>
        Boolean(
          document.activeElement?.matches(
            '[data-player-menu-trigger="settings"]',
          ),
        ),
      )
      assert.equal(
        restoredToSettingsTrigger,
        true,
        'Closing PlayerSettingsPanel must restore focus to settings trigger',
      )

      await loc.player.video.focus()
      const beforeDisabledShortcuts = await capturePlayerState()
      for (const key of ['k', 'j', 'l', 'm', 'f', 'c']) {
        await page.keyboard.press(key)
        await page.waitForTimeout(80)
        const snap = await capturePlayerState()
        assert.equal(
          snap.paused,
          beforeDisabledShortcuts.paused,
          `Disabled single-key shortcut "${key}" must not toggle playback`,
        )
        assert.equal(
          snap.muted,
          beforeDisabledShortcuts.muted,
          `Disabled single-key shortcut "${key}" must not toggle mute`,
        )
        assert.ok(
          Math.abs(snap.currentTime - beforeDisabledShortcuts.currentTime) <
            0.5,
          `Disabled single-key shortcut "${key}" must not seek`,
        )
        assert.equal(
          snap.fullscreen,
          beforeDisabledShortcuts.fullscreen,
          `Disabled single-key shortcut "${key}" must not toggle fullscreen`,
        )
        assert.equal(
          snap.captionsCount,
          beforeDisabledShortcuts.captionsCount,
          `Disabled single-key shortcut "${key}" must not toggle captions`,
        )
      }

      await loc.player.subtitlesTrigger.click()
      await loc.player.settingsPanel.waitFor({ state: 'visible' })
      const syncActionButton = loc.player.settingsPanel
        .locator('.player-sync-action')
        .first()
      await syncActionButton.waitFor({ state: 'visible', timeout: 5000 })
      await syncActionButton.click()
      await loc.player.subtitleOffsetPanel.waitFor({
        state: 'visible',
        timeout: 5000,
      })

      const initialFocusInOffset = await page.evaluate(() =>
        Boolean(document.activeElement?.closest('.subtitle-sync')),
      )
      assert.equal(
        initialFocusInOffset,
        true,
        'SubtitleOffset must move initial focus inside .subtitle-sync on open',
      )

      const visitedOffsetTargets = new Set()
      for (let i = 0; i < 20; i += 1) {
        await page.keyboard.press('Tab')
        const stepState = await page.evaluate(() => {
          const el = document.activeElement
          return {
            inSync: Boolean(el?.closest('.subtitle-sync')),
            desc: `${el?.tagName ?? ''}:${el?.getAttribute('aria-label') ?? el?.textContent?.trim().slice(0, 24) ?? ''}`,
          }
        })
        assert.equal(
          stepState.inSync,
          true,
          `Tab navigation inside SubtitleOffset escaped .subtitle-sync on step ${i + 1} (landed on ${stepState.desc})`,
        )
        visitedOffsetTargets.add(stepState.desc)
      }
      assert.ok(
        visitedOffsetTargets.size >= 2,
        `Expected Tab to cycle across multiple controls inside SubtitleOffset, saw: ${[...visitedOffsetTargets].join(', ')}`,
      )

      await page.keyboard.press('Escape')
      await loc.player.subtitleOffsetPanel.waitFor({
        state: 'hidden',
        timeout: 5000,
      })
      const restoredAfterOffset = await page.evaluate(() =>
        Boolean(
          document.activeElement?.matches(
            '[data-subtitles-trigger], .player-sync-action',
          ),
        ),
      )
      assert.equal(
        restoredAfterOffset,
        true,
        'Closing SubtitleOffset must restore focus back to its trigger',
      )
    } finally {
      await ctx.close()
    }
  })

  test('[M3][P2-01] T1-29a: Strips Magnet/StarBorder/↗ from Landing & Home CTAs, guards ClickSpark on un-favorite, calms LoginForm & CatalogueBackdrop', async () => {
    const ctx = await openAppContext(browser, {
      preset: 'desktop',
      locale: 'fr',
      skipIntro: true,
    })
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')

      await page.goto(`${origin.baseUrl}/`, { waitUntil: 'networkidle' })
      await loc.landing.root.waitFor({ state: 'visible' })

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
          hasArrowSvg: Boolean(cta.querySelector('svg.lucide-arrow-up-right')),
        }
      })
      assert.ok(ctaCheck)
      assert.equal(ctaCheck.inStarBorder, false)
      assert.equal(ctaCheck.hasMagnet, false)
      assert.equal(ctaCheck.hasArrowSvg, false)

      const ctaBox = await loc.landing.createAccountButton.boundingBox()
      assert.ok(ctaBox)
      await page.mouse.move(ctaBox.x + ctaBox.width / 2 + 12, ctaBox.y + 8)
      await page.waitForTimeout(100)
      const ctaTransform = await loc.landing.createAccountButton.evaluate(
        (el) => getComputedStyle(el).transform,
      )
      assert.equal(
        ctaTransform,
        'none',
        'Landing CTA must not drift with Magnet transform on pointermove',
      )

      await loc.landing.signInButton.click()
      await loc.landing.authDialog.waitFor({ state: 'visible' })
      const authClutter = await page.evaluate(() => ({
        starBorder: document.querySelectorAll('.auth-dialog .rb-star-border')
          .length,
        spotlight: document.querySelectorAll('.auth-dialog .rb-spotlight-card')
          .length,
      }))
      assert.equal(authClutter.starBorder, 0)
      assert.equal(authClutter.spotlight, 0)

      await loc.login.usernameInput.fill('membre')
      await loc.login.passwordInput.fill('Password123!')
      await loc.login.submitButton.click()
      await waitForHomeReady(page, loc)

      const homeEffectsCheck = await page.evaluate(() => ({
        carouselMagnet: document.querySelectorAll('.home-carousel .rb-magnet')
          .length,
        carouselStarBorder: document.querySelectorAll(
          '.home-carousel .rb-star-border',
        ).length,
        stardustCount: document.querySelectorAll('.catalogue-stardust').length,
      }))
      assert.equal(homeEffectsCheck.carouselMagnet, 0)
      assert.equal(homeEffectsCheck.carouselStarBorder, 0)
      assert.equal(homeEffectsCheck.stardustCount, 0)

      await page.evaluate(() => {
        window.__e2eSawClickSparkCanvas = false
        const observer = new MutationObserver(() => {
          if (
            document.querySelector('.rb-click-spark canvas, canvas.rb-spark')
          ) {
            window.__e2eSawClickSparkCanvas = true
          }
        })
        observer.observe(document.body, { childList: true, subtree: true })
      })

      const unfavBtn = loc.home.carousel
        .getByRole('button', { name: /Retirer des favoris/i })
        .first()
      if ((await unfavBtn.count()) === 0) {
        const favBtn = loc.home.carousel
          .getByRole('button', { name: /Ajouter aux favoris/i })
          .first()
        await favBtn.waitFor({ state: 'visible', timeout: 4000 })
        await favBtn.click()
        await unfavBtn.waitFor({ state: 'visible', timeout: 4000 })
        await page.evaluate(() => {
          window.__e2eSawClickSparkCanvas = false
        })
      }
      await unfavBtn.waitFor({ state: 'visible', timeout: 4000 })
      await unfavBtn.click()
      await page.waitForTimeout(250)
      const sparkedOnUnfavorite = await page.evaluate(
        () => window.__e2eSawClickSparkCanvas,
      )
      assert.equal(
        sparkedOnUnfavorite,
        false,
        'ClickSpark must not fire when removing a favorite',
      )
    } finally {
      await ctx.close()
    }
  })

  test('[M3][P2-02] T1-30a: ArtworkPreview ~450ms dwell & immediate video stop on retraction, aligned MediaDetails radius', async () => {
    const ctx = await openAppContext(browser, {
      preset: 'desktop',
      locale: 'fr',
      session: MEMBER_SESSION,
      skipIntro: true,
    })
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')

      await page.goto(`${origin.baseUrl}/`, { waitUntil: 'networkidle' })
      await loc.landing.root.waitFor({ state: 'visible' })
      const featureProgressAnimations = await page.evaluate(() =>
        document.querySelectorAll('.feature-progress *').length > 0
          ? document.getAnimations({ subtree: true }).filter((anim) => {
              const t =
                anim.effect && 'target' in anim.effect
                  ? anim.effect.target
                  : null
              return Boolean(
                t && 'closest' in t && t.closest('.feature-progress'),
              )
            }).length
          : 0,
      )
      assert.ok(
        featureProgressAnimations >= 1,
        'Landing FeatureProgress must animate via WAAPI/CSS rather than a 60fps JS MotionValue clock',
      )

      await page.goto(`${origin.baseUrl}/app`, { waitUntil: 'networkidle' })
      await waitForHomeReady(page, loc)
      await loc.home.mediaTiles.first().waitFor({ state: 'visible' })

      const firstCard = loc.home.mediaTileTriggers.first()
      await firstCard.scrollIntoViewIfNeeded()
      const box = await firstCard.boundingBox()
      assert.ok(box)

      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await page.waitForTimeout(260)
      assert.equal(
        await loc.home.artworkPreviewPanel.count(),
        0,
        'ArtworkPreview must not expand before ~450ms hover dwell',
      )

      await page.waitForTimeout(350)
      await loc.home.artworkPreviewPanel.waitFor({
        state: 'visible',
        timeout: 3000,
      })

      await page.mouse.move(0, 0)
      await page.waitForTimeout(60)
      const lingeringPlayingVideo = await page.evaluate(() => {
        const video = document.querySelector('.artwork-preview-panel video')
        return Boolean(video && !video.paused)
      })
      assert.equal(
        lingeringPlayingVideo,
        false,
        'ArtworkPreview hover video must stop immediately upon pointer retraction',
      )

      await loc.home.carouselOpenDetails.click()
      await loc.mediaDetails.dialog.waitFor({ state: 'visible' })
      const radii = []
      for (let i = 0; i < 4; i += 1) {
        radii.push(
          await page.evaluate(() =>
            parseFloat(
              getComputedStyle(document.querySelector('dialog.media-dialog'))
                .borderTopLeftRadius,
            ),
          ),
        )
        await page.waitForTimeout(80)
      }
      for (const radius of radii) {
        assert.ok(
          radius >= 16,
          `MediaDetails border-radius jumped below 16px (${radii.join(', ')})`,
        )
      }
    } finally {
      await ctx.close()
    }
  })

  test('[M3][P2-06] T1-31a: Landmarks outside <main>, .skip-link focus transfer, single <h1> & heading hierarchy, unclipped focus rings, mobile >=44px touch targets', async () => {
    const desktopCtx = await openAppContext(browser, {
      preset: 'desktop',
      locale: 'fr',
      session: ADMIN_SESSION,
      skipIntro: true,
    })
    try {
      const { page } = desktopCtx
      const loc = createLocators(page, 'fr')

      for (const route of [
        '/app',
        '/profile',
        '/requests',
        '/notifications',
        '/admin',
      ]) {
        await page.goto(`${origin.baseUrl}${route}`, {
          waitUntil: 'networkidle',
        })
        await page.waitForTimeout(250)
        const landmarks = await checkLandmarksAndHeadings(page)
        assert.equal(
          landmarks.ok,
          true,
          `Landmarks/headings failed on ${route}: ${JSON.stringify(landmarks)}`,
        )
        assert.equal(
          landmarks.hasSkipLink,
          true,
          `Expected .skip-link on ${route}`,
        )
      }

      await page.goto(`${origin.baseUrl}/profile`, { waitUntil: 'networkidle' })
      await loc.profile.root.waitFor({ state: 'visible' })
      await loc.memberShell.skipLink.focus()
      await page.keyboard.press('Enter')
      const movedInsideMain = await page.evaluate(() =>
        Boolean(
          document.activeElement?.tagName === 'MAIN' ||
          document.activeElement?.closest('main'),
        ),
      )
      assert.equal(
        movedInsideMain,
        true,
        '.skip-link activation must move focus to or inside <main>',
      )
    } finally {
      await desktopCtx.close()
    }

    const mobileCtx = await openAppContext(browser, {
      preset: 'mobile',
      locale: 'fr',
      session: MEMBER_SESSION,
      skipIntro: true,
    })
    try {
      const { page } = mobileCtx
      const loc = createLocators(page, 'fr')

      await page.goto(`${origin.baseUrl}/app`, { waitUntil: 'networkidle' })
      await waitForHomeReady(page, loc)
      const homeTouch = await checkTouchTargets(page, {
        minSize: 44,
        scopeSelector: '.home-topbar',
      })
      assert.equal(
        homeTouch.ok,
        true,
        `Mobile topbar touch targets < 44px: ${JSON.stringify(homeTouch.violations)}`,
      )

      await page.goto(`${origin.baseUrl}/app?play=${SIGNAL_ID}&paused=1`, {
        waitUntil: 'networkidle',
      })
      await loc.player.dialog.waitFor({ state: 'visible' })
      await loc.player.controls.waitFor({ state: 'visible', timeout: 15000 })
      const playerTouch = await checkTouchTargets(page, {
        minSize: 44,
        scopeSelector: '.player-controls',
      })
      assert.equal(
        playerTouch.ok,
        true,
        `Mobile player touch targets < 44px: ${JSON.stringify(playerTouch.violations)}`,
      )
    } finally {
      await mobileCtx.close()
    }
  })

  test('[M3][P3-01] T1-32a: --hf-ease-in CSS custom property exists on :root and motion tokens resolve', async () => {
    const ctx = await openAppContext(browser, {
      preset: 'desktop',
      locale: 'fr',
      session: MEMBER_SESSION,
      skipIntro: true,
    })
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')

      await page.goto(`${origin.baseUrl}/app`, { waitUntil: 'networkidle' })
      await waitForHomeReady(page, loc)

      const tokens = await page.evaluate(() => {
        const rootStyle = getComputedStyle(document.documentElement)
        return {
          easeIn: rootStyle.getPropertyValue('--hf-ease-in').trim(),
          easeOut: rootStyle.getPropertyValue('--hf-ease-out').trim(),
          easeInOut: rootStyle.getPropertyValue('--hf-ease-in-out').trim(),
          micro: rootStyle.getPropertyValue('--hf-micro').trim(),
          panel: rootStyle.getPropertyValue('--hf-panel').trim(),
          scene: rootStyle.getPropertyValue('--hf-scene').trim(),
        }
      })

      assert.ok(
        tokens.easeIn.startsWith('cubic-bezier('),
        `Expected --hf-ease-in on :root, got "${tokens.easeIn}"`,
      )
      assert.ok(tokens.easeOut.startsWith('cubic-bezier('))
      assert.ok(tokens.easeInOut.startsWith('cubic-bezier('))
      assert.ok(tokens.micro.endsWith('s'))
      assert.ok(tokens.panel.endsWith('s'))
      assert.ok(tokens.scene.endsWith('s'))
    } finally {
      await ctx.close()
    }
  })

  test('[M3][P3-03] T1-33a: Canonical #a4b6cb AAA muted contrast, 0 decorative <i> tags in DOM, sr-only FPS summary in PerformancePanel SVG', async () => {
    const ctx = await openAppContext(browser, {
      preset: 'desktop',
      locale: 'fr',
      session: ADMIN_SESSION,
      skipIntro: true,
    })
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')

      for (const route of ['/app', '/profile', `/app?media=${SIGNAL_ID}`]) {
        await page.goto(`${origin.baseUrl}${route}`, {
          waitUntil: 'networkidle',
        })
        await page.waitForTimeout(250)

        const italicTags = await page.evaluate(
          () => document.querySelectorAll('i').length,
        )
        assert.equal(
          italicTags,
          0,
          `Expected 0 decorative <i> elements on ${route}, found ${italicTags}`,
        )
      }

      await page.goto(`${origin.baseUrl}/profile`, { waitUntil: 'networkidle' })
      await loc.profile.root.waitFor({ state: 'visible' })
      const profileContrast = await checkContrastRatios(page, {
        minNormal: 4.5,
        minLarge: 3.0,
      })
      assert.equal(
        profileContrast.ok,
        true,
        `Profile contrast violations: ${JSON.stringify(profileContrast.violations)}`,
      )

      const mutedHex = await page.evaluate(() =>
        getComputedStyle(document.documentElement)
          .getPropertyValue('--hf-text-muted')
          .trim()
          .toLowerCase(),
      )
      assert.equal(mutedHex, '#a4b6cb')

      await loc.performance.launchButton.waitFor({ state: 'visible' })
      await loc.performance.launchButton.click()
      await loc.performance.panel.waitFor({ state: 'visible' })

      const summaryCount = await loc.performance.graphSummary.count()
      assert.ok(
        summaryCount >= 1,
        'PerformancePanel SVG figure must expose an .sr-only FPS summary',
      )
      const summaryText = (
        await loc.performance.graphSummary.first().textContent()
      )?.trim()
      assert.ok(
        summaryText && /fps/i.test(summaryText),
        `Expected FPS summary in .performance-graph .sr-only, got "${summaryText}"`,
      )
    } finally {
      await ctx.close()
    }
  })
})
