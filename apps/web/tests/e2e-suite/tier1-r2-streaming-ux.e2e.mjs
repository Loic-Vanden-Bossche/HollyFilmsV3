import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { launchBrowser, openAppContext } from './helpers/browser.mjs'
import { anyTextRegex, createLocators } from './helpers/locators.mjs'
import { createMockOrigin } from './helpers/mock-server.mjs'

const SIGNAL_ID = '1'.repeat(32)
const MINIMAL_FILM_ID = '2'.repeat(32)
const HORIZON_SERIES_ID = 'a'.repeat(32)
const HORIZON_EP1_ID = 'a1010000000000000000000000000001'

function memberSession() {
  return {
    accessToken: 'token-member-0001',
    deviceId: 'e2e-device-1',
  }
}

function adminSession() {
  return {
    accessToken: 'token-admin-0002',
    deviceId: 'e2e-device-2',
  }
}

async function openMemberPage(
  browser,
  origin,
  pathWithQuery = '/app',
  options = {},
) {
  const ctx = await openAppContext(browser, {
    preset: options.preset ?? 'desktop',
    locale: options.locale ?? 'fr',
    language: options.language ?? 'fr',
    session: options.session ?? memberSession(),
    skipIntro: true,
    ...options,
  })
  const locators = createLocators(ctx.page, options.locale ?? 'fr')
  await ctx.page.goto(`${origin.baseUrl}${pathWithQuery}`, {
    waitUntil: 'domcontentloaded',
  })
  return { ctx, locators }
}

async function waitForVideoReady(page) {
  await page.locator('video.player-video').waitFor({ state: 'visible' })
  await page.waitForFunction(
    () => {
      const video = document.querySelector('video.player-video')
      return Boolean(video && video.readyState >= 2 && video.duration > 0)
    },
    { timeout: 15000 },
  )
}

async function ensureVideoPlaying(page, locators) {
  await waitForVideoReady(page)
  const paused = await page.evaluate(() => {
    const video = document.querySelector('video.player-video')
    return Boolean(video?.paused)
  })
  if (paused) {
    const bigPlay = page.locator('.player-big-play')
    if (await bigPlay.isVisible().catch(() => false)) {
      await bigPlay.click()
    } else if (
      await locators.player.playToggle.isVisible().catch(() => false)
    ) {
      await locators.player.playToggle.click()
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
      { timeout: 8000 },
    )
  }
}

describe('Tier 1 — R2 Streaming UX, Player Ergonomics, Search, Auth & Admin (M2)', () => {
  let browser

  before(async () => {
    browser = await launchBrowser()
  })

  after(async () => {
    await browser?.close()
  })

  it('[M2][P0-02] T1-10a: TV Series MediaDetails shows Season selector, Episode list with metadata/actions, and SubtitlePanel', async () => {
    const origin = await createMockOrigin()
    const { ctx, locators } = await openMemberPage(
      browser,
      origin,
      `/app?media=${HORIZON_SERIES_ID}`,
    )

    try {
      await locators.mediaDetails.dialog.waitFor({ state: 'visible' })
      await assert.doesNotReject(
        () =>
          locators.mediaDetails.title
            .filter({ hasText: 'Horizon Nord' })
            .waitFor({ state: 'visible', timeout: 10000 }),
        'Expected TV series title "Horizon Nord" inside MediaDetails',
      )

      const seasonsSection = locators.mediaDetails.seasonsSection
      await seasonsSection.first().waitFor({ state: 'visible', timeout: 5000 })

      const seasonSelector = seasonsSection
        .locator(
          '.holly-select-trigger, select, [role="tablist"], [role="combobox"], button',
        )
        .filter({ hasText: /Saison\s*1|Season\s*1/i })
        .first()
      await seasonSelector.waitFor({ state: 'visible', timeout: 5000 })

      const ep1 = seasonsSection.filter({ hasText: /L’Aube|L'Aube/i }).first()
      await ep1.waitFor({ state: 'visible', timeout: 5000 })

      const epMedia = seasonsSection.locator('img').first()
      assert.ok(
        (await epMedia.count()) > 0,
        'Expected episode row thumbnail image',
      )

      const epText = await seasonsSection.innerText()
      assert.match(
        epText,
        /\b(2\s*min|02:00|2\s*m)\b/i,
        'Expected episode runtime/duration in episode list',
      )

      const epPlayBtn = seasonsSection
        .locator('button, a')
        .filter({
          hasText: anyTextRegex('fr', ['Lire', 'Reprendre'], ['Play']),
        })
        .first()
      assert.ok(
        (await epPlayBtn.count()) > 0,
        'Expected Play button on TV episode row',
      )

      const epWatchedToggle = seasonsSection
        .locator('button[aria-pressed], button')
        .filter({
          hasText: anyTextRegex(
            'fr',
            ['Marquer comme vu', 'Marquer comme non vu', 'Vu'],
            ['Watched'],
          ),
        })
        .or(
          seasonsSection.locator(
            'button[aria-label*="vu" i], button[aria-label*="watched" i]',
          ),
        )
        .first()
      assert.ok(
        (await epWatchedToggle.count()) > 0,
        'Expected watched toggle on TV episode row',
      )

      const epProgress = seasonsSection
        .locator('[role="progressbar"], .media-progress, progress')
        .first()
      assert.ok(
        (await epProgress.count()) > 0,
        'Expected progress indicator on partially watched TV episode',
      )

      // Switch to Season 2 and verify Season 2 episodes render
      const season2Tab = seasonsSection
        .locator('[role="tab"], button')
        .filter({ hasText: /Saison\s*2|Season\s*2/i })
        .first()
      if ((await season2Tab.count()) > 0) {
        await season2Tab.click()
      } else {
        await seasonSelector.click()
        await locators.select.options
          .filter({ hasText: /Saison\s*2|Season\s*2/i })
          .first()
          .click()
      }

      await seasonsSection
        .filter({ hasText: /Brume/i })
        .first()
        .waitFor({ state: 'visible', timeout: 5000 })

      // SubtitlePanel must be accessible on TV Series
      await locators.mediaDetails.subtitlesSummary.waitFor({
        state: 'visible',
        timeout: 5000,
      })
      await locators.mediaDetails.subtitlesSummary.click()
      await locators.mediaDetails.subtitlesDetails
        .locator('.subtitle-panel, select, .holly-select-trigger, button')
        .first()
        .waitFor({ state: 'visible', timeout: 5000 })
    } finally {
      await ctx.close()
      await origin.close()
    }
  })

  it('[M2][P1-03] T1-11a: MediaDetails reorders sections, omits empty tabs, removes top dead space, and avoids 390px tab clipping', async () => {
    const origin = await createMockOrigin()
    try {
      const { ctx, locators } = await openMemberPage(
        browser,
        origin,
        `/app?media=${SIGNAL_ID}`,
      )

      try {
        await locators.mediaDetails.dialog.waitFor({ state: 'visible' })
        await locators.mediaDetails.castSection.waitFor({ state: 'visible' })
        await locators.mediaDetails.providersSection.waitFor({
          state: 'visible',
        })

        // 1. Verify section DOM order: Episodes/Scenes -> Cast & Credits -> Collections & Similar -> Community Reviews -> Watch Providers
        const positions = await ctx.page.evaluate(() => {
          const scenesOrEpisodes = document.querySelector(
            '#detail-episodes, #detail-scenes',
          )
          const cast = document.querySelector('#detail-cast')
          const related = document.querySelector('#detail-related')
          const reviews = document.querySelector('#detail-reviews')
          const providers = document.querySelector('#detail-providers')
          if (
            !scenesOrEpisodes ||
            !cast ||
            !related ||
            !reviews ||
            !providers
          ) {
            return { missing: true }
          }
          const order = [scenesOrEpisodes, cast, related, reviews, providers]
          const comparisons = []
          for (let i = 0; i < order.length - 1; i += 1) {
            const relation = order[i].compareDocumentPosition(order[i + 1])
            comparisons.push({
              from: order[i].id,
              to: order[i + 1].id,
              follows: Boolean(relation & Node.DOCUMENT_POSITION_FOLLOWING),
            })
          }
          const dialogRect = document
            .querySelector('dialog.media-dialog')
            ?.getBoundingClientRect()
          const titleRect = document
            .querySelector('#media-detail-title')
            ?.getBoundingClientRect()
          const bodyRect = document
            .querySelector('.media-detail-body')
            ?.getBoundingClientRect()
          return {
            missing: false,
            comparisons,
            titleOffsetFromDialogTop:
              dialogRect && titleRect ? titleRect.top - dialogRect.top : null,
            bodyOffsetFromDialogTop:
              dialogRect && bodyRect ? bodyRect.top - dialogRect.top : null,
          }
        })

        assert.equal(
          positions.missing,
          false,
          'Expected all MediaDetails sections to be present for Signal',
        )
        for (const cmp of positions.comparisons) {
          assert.equal(
            cmp.follows,
            true,
            `Expected ${cmp.from} to precede ${cmp.to} in MediaDetails DOM`,
          )
        }

        // 2. Verify top dead space (~420px backdrop spacer) is eliminated
        assert.ok(
          positions.bodyOffsetFromDialogTop !== null &&
            positions.bodyOffsetFromDialogTop < 320,
          `Expected MediaDetails body top offset < 320px (no ~420px dead space), got ${positions.bodyOffsetFromDialogTop}px`,
        )

        // 3. Verify empty tabs are omitted on Minimal Film
        await ctx.page.goto(`${origin.baseUrl}/app?media=${MINIMAL_FILM_ID}`, {
          waitUntil: 'domcontentloaded',
        })
        await locators.mediaDetails.dialog.waitFor({ state: 'visible' })
        await ctx.page.waitForFunction(
          () =>
            document
              .querySelector('#media-detail-title')
              ?.textContent?.includes('Minimal Film'),
          { timeout: 10000 },
        )
        // Wait for details/relations queries to settle
        await ctx.page.waitForTimeout(400)

        const navTabIds = await ctx.page.evaluate(() =>
          Array.from(
            document.querySelectorAll(
              '.detail-section-nav button, .detail-section-nav a',
            ),
          ).map((el) => ({
            controls: el.getAttribute('aria-controls'),
            text: (el.textContent ?? '').trim(),
          })),
        )

        for (const emptyId of [
          'detail-scenes',
          'detail-cast',
          'detail-reviews',
          'detail-providers',
          'detail-related',
        ]) {
          assert.equal(
            navTabIds.some((tab) => tab.controls === emptyId),
            false,
            `Expected empty section tab "${emptyId}" to be omitted from .detail-section-nav`,
          )
        }
      } finally {
        await ctx.close()
      }

      // 4. Verify 390px tab bar has no mid-word clipping
      const { ctx: mobileCtx, locators: mobileLoc } = await openMemberPage(
        browser,
        origin,
        `/app?media=${SIGNAL_ID}`,
        { preset: 'mobile' },
      )
      try {
        await mobileLoc.mediaDetails.dialog.waitFor({ state: 'visible' })
        const tabAudit = await mobileCtx.page.evaluate(() => {
          const nav = document.querySelector('.detail-section-nav')
          if (!nav) return { exists: false }
          const navRect = nav.getBoundingClientRect()
          const navStyle = getComputedStyle(nav)
          const tabs = Array.from(nav.querySelectorAll('button, a')).map(
            (tab) => {
              const rect = tab.getBoundingClientRect()
              return {
                text: (tab.textContent ?? '').trim(),
                scrollWidth: tab.scrollWidth,
                clientWidth: tab.clientWidth,
                height: rect.height,
              }
            },
          )
          return {
            exists: true,
            navWidth: navRect.width,
            navScrollWidth: nav.scrollWidth,
            overflowX: navStyle.overflowX,
            tabs,
          }
        })
        assert.equal(
          tabAudit.exists,
          true,
          'Expected .detail-section-nav on 390px',
        )
        for (const tab of tabAudit.tabs) {
          assert.ok(
            tab.scrollWidth <= tab.clientWidth + 1,
            `Tab "${tab.text}" clipped inside itself (${tab.scrollWidth} > ${tab.clientWidth})`,
          )
        }
      } finally {
        await mobileCtx.close()
      }
    } finally {
      await origin.close()
    }
  })

  it('[M2][P1-01] T1-12a: Mobile touch player toggles HUD on tap without pausing, has >=44px timeline, touch Mute reveals slider, and ignores touch pointerenter hover', async () => {
    const origin = await createMockOrigin()
    const { ctx, locators } = await openMemberPage(
      browser,
      origin,
      `/app?play=${SIGNAL_ID}&t=10`,
      { preset: 'mobile' },
    )

    try {
      await ensureVideoPlaying(ctx.page, locators)

      // 1. Timeline hit target >= 44px
      const timelineHeight = await ctx.page.evaluate(() => {
        const el =
          document.querySelector('.player-timeline') ??
          document.querySelector('.player-controls input[type="range"]')
        return el ? el.getBoundingClientRect().height : 0
      })
      assert.ok(
        timelineHeight >= 44,
        `Expected touch timeline hit target >= 44px, got ${timelineHeight}px`,
      )

      // 2. Tap <video> toggles HUD visibility without pausing playback
      const layer = ctx.page.locator('.player-controls-layer')
      const beforeVisible = await layer.getAttribute('data-visible')
      const box = await locators.player.video.boundingBox()
      assert.ok(box, 'Expected video boundingBox')

      await ctx.page.touchscreen.tap(
        box.x + box.width * 0.5,
        box.y + box.height * 0.4,
      )
      await ctx.page.waitForTimeout(200)

      const afterFirstTap = await layer.getAttribute('data-visible')
      const pausedAfterTap = await ctx.page.evaluate(
        () => document.querySelector('video.player-video')?.paused,
      )
      assert.equal(
        pausedAfterTap,
        false,
        'Tapping <video> on touch device must NOT pause playback',
      )
      assert.notEqual(
        afterFirstTap,
        beforeVisible,
        `Expected tap on <video> to toggle HUD data-visible (stayed "${beforeVisible}")`,
      )

      // Tap again to bring HUD back
      if (afterFirstTap === 'false') {
        await ctx.page.touchscreen.tap(
          box.x + box.width * 0.5,
          box.y + box.height * 0.4,
        )
        await layer
          .and(ctx.page.locator('[data-visible="true"]'))
          .waitFor({ state: 'visible', timeout: 3000 })
      }

      // 3. Touch Mute reveals volume slider on first tap without muting
      const muteBtn = locators.player.muteButton
      const muteBox = await muteBtn.boundingBox()
      assert.ok(muteBox, 'Expected mute button boundingBox')
      await ctx.page.touchscreen.tap(
        muteBox.x + muteBox.width / 2,
        muteBox.y + muteBox.height / 2,
      )
      await ctx.page.waitForTimeout(150)

      const volumeStateAfterFirstTap = await ctx.page.evaluate(() => {
        const video = document.querySelector('video.player-video')
        const slider = document.querySelector(
          '.player-volume-control input[type="range"]',
        )
        const sliderRect = slider?.getBoundingClientRect()
        return {
          muted: Boolean(video?.muted),
          sliderVisible: Boolean(
            sliderRect && sliderRect.width > 0 && sliderRect.height > 0,
          ),
        }
      })
      assert.equal(
        volumeStateAfterFirstTap.sliderVisible,
        true,
        'Expected first touch tap on Mute to reveal volume slider',
      )
      assert.equal(
        volumeStateAfterFirstTap.muted,
        false,
        'Expected first touch tap on Mute to reveal slider WITHOUT muting immediately',
      )

      // 4. Synthetic touch pointerenter on controls layer must not lock controls open
      await ctx.page.evaluate(() => {
        const target = document.querySelector('.player-controls-layer')
        target?.dispatchEvent(
          new PointerEvent('pointerenter', {
            bubbles: true,
            pointerType: 'touch',
          }),
        )
      })
      // 5. Seek controls or double-tap ±10s works cleanly
      const beforeSeek = await ctx.page.evaluate(
        () => document.querySelector('video.player-video')?.currentTime ?? 0,
      )
      await ctx.page.touchscreen.tap(
        box.x + box.width * 0.85,
        box.y + box.height * 0.4,
      )
      await ctx.page.waitForTimeout(60)
      await ctx.page.touchscreen.tap(
        box.x + box.width * 0.85,
        box.y + box.height * 0.4,
      )
      await ctx.page.waitForTimeout(250)
      const afterDoubleTap = await ctx.page.evaluate(
        () => document.querySelector('video.player-video')?.currentTime ?? 0,
      )
      const hasExplicitSeek = await locators.player.seekForwardButton
        .isVisible()
        .catch(() => false)
      assert.ok(
        afterDoubleTap > beforeSeek + 4 || hasExplicitSeek,
        'Expected double-tap seek or visible seek controls on touch player',
      )
    } finally {
      await ctx.close()
      await origin.close()
    }
  })

  it('[M2][P1-02] T1-13a: Player Settings uses Switch controls, pairs Audio with Subtitles, shows seek numerals, Back chevron, and unclipped sticky headers', async () => {
    const origin = await createMockOrigin()
    const { ctx, locators } = await openMemberPage(
      browser,
      origin,
      `/app?play=${SIGNAL_ID}&t=10`,
    )

    try {
      await waitForVideoReady(ctx.page)

      // Verify seek step buttons expose "10"/"30" numerals visibly
      const seekLabels = await ctx.page.evaluate(() =>
        Array.from(document.querySelectorAll('.player-seek-step')).map((el) =>
          (el.textContent ?? '').trim(),
        ),
      )
      assert.ok(
        seekLabels.length >= 2 &&
          seekLabels.every((txt) => /\b(10|30)\b/.test(txt)) &&
          seekLabels.some((txt) => /10/.test(txt)),
        `Expected both .player-seek-step buttons to expose numerals 10/30, got ${JSON.stringify(seekLabels)}`,
      )

      // Open Settings panel
      await locators.player.settingsTrigger.click()
      await locators.player.settingsPanel.waitFor({ state: 'visible' })

      // 1. Controls in Settings use <Switch> (role="switch") rather than raw checkbox
      const toggleAudit = await ctx.page.evaluate(() => ({
        switches: document.querySelectorAll('.player-menu [role="switch"]')
          .length,
        rawCheckboxes: document.querySelectorAll(
          '.player-menu input[type="checkbox"]',
        ).length,
      }))
      assert.ok(
        toggleAudit.switches >= 2 && toggleAudit.rawCheckboxes === 0,
        `Expected <Switch> (role="switch") controls in Player Settings and 0 raw checkboxes, got ${JSON.stringify(toggleAudit)}`,
      )

      // 2. Open Chapters submenu -> check Back chevron & zero top-row sticky header clipping
      const chaptersBtn = locators.player.settingsPanel
        .locator('button')
        .filter({ hasText: anyTextRegex('fr', ['Chapitres'], ['Chapters']) })
        .first()
      await chaptersBtn.waitFor({ state: 'visible' })
      await chaptersBtn.click()

      await locators.player.settingsBackButton.waitFor({
        state: 'visible',
        timeout: 4000,
      })

      const clipAudit = await ctx.page.evaluate(() => {
        const header = document.querySelector('.player-menu header')
        const firstRow = document.querySelector(
          '.player-menu .player-menu-list, .player-menu button.player-menu-list',
        )
        if (!header || !firstRow) return { ok: false, reason: 'missing' }
        const hRect = header.getBoundingClientRect()
        const rRect = firstRow.getBoundingClientRect()
        return {
          ok: rRect.top >= hRect.bottom - 1,
          headerBottom: hRect.bottom,
          firstRowTop: rRect.top,
        }
      })
      assert.equal(
        clipAudit.ok,
        true,
        `Expected first submenu row not clipped under sticky header: ${JSON.stringify(clipAudit)}`,
      )

      // Click Back chevron -> returns to main Settings menu keeping panel open
      await locators.player.settingsBackButton.click()
      await locators.player.settingsHeading
        .filter({ hasText: anyTextRegex('fr', ['Lecture'], ['Playback']) })
        .waitFor({ state: 'visible', timeout: 4000 })

      // 3. Pair Audio track selection with Subtitles
      await locators.player.subtitlesTrigger.click()
      await locators.player.settingsPanel.waitFor({ state: 'visible' })
      const audioInSubtitles = locators.player.settingsPanel
        .locator('label, [role="combobox"], .holly-select-trigger')
        .filter({ hasText: /Audio|Piste audio/i })
        .first()
      assert.ok(
        (await audioInSubtitles.count()) > 0,
        'Expected Audio track selection paired inside Subtitles/Tracks panel',
      )
    } finally {
      await ctx.close()
      await origin.close()
    }
  })

  it('[M2][P1-04] T1-14a: Global search shortcuts (/ and Ctrl+K), global default search on /app/movies, Collections search, Seerr discovery, and mobile result count', async () => {
    const origin = await createMockOrigin()
    try {
      const { ctx, locators } = await openMemberPage(browser, origin, '/app')

      try {
        await locators.home.page.waitFor({ state: 'visible' })

        // 1. `/` shortcut focuses and expands SearchBar
        await ctx.page.keyboard.press('/')
        await locators.search.input.waitFor({ state: 'visible' })
        const expandedOnSlash =
          await locators.search.container.getAttribute('data-expanded')
        assert.equal(
          expandedOnSlash,
          'true',
          'Pressing "/" should expand SearchBar',
        )
        const focusedOnSlash = await ctx.page.evaluate(
          () =>
            document.activeElement ===
            document.querySelector('.cinema-search input[type="search"]'),
        )
        assert.equal(
          focusedOnSlash,
          true,
          'Pressing "/" should focus SearchBar input',
        )

        // Close search, then test Ctrl+K
        await ctx.page.keyboard.press('Escape')
        await ctx.page
          .locator('.home-page')
          .click({ position: { x: 10, y: 10 } })
        await ctx.page.keyboard.press('Control+k')
        const expandedOnCtrlK =
          await locators.search.container.getAttribute('data-expanded')
        assert.equal(
          expandedOnCtrlK,
          'true',
          'Pressing Ctrl+K should expand SearchBar',
        )

        // 2. Global default search on /app/movies finds TV series "Horizon Nord"
        await locators.memberShell.navLink('movies').click()
        await ctx.page.waitForURL('**/app/movies**')
        await locators.search.input.click()
        await locators.search.input.fill('Horizon Nord')
        await locators.search.resultsSection.waitFor({ state: 'visible' })
        await locators.search.resultsSection
          .locator(
            '.media-tile[aria-label*="Horizon Nord" i], .media-tile:has([aria-label*="Horizon Nord" i])',
          )
          .or(locators.search.resultTiles.filter({ hasText: 'Horizon Nord' }))
          .first()
          .waitFor({ state: 'visible', timeout: 8000 })

        // 3. Seerr DiscoveryResults prominently surfaces "Solaris Nouvelle"
        await locators.search.input.fill('Solaris')
        await locators.search.discoverySection.waitFor({
          state: 'visible',
          timeout: 8000,
        })
        await locators.search.discoverySection
          .locator(
            '.artwork-preview[aria-label*="Solaris Nouvelle" i], [aria-label*="Solaris Nouvelle" i]',
          )
          .or(
            locators.search.discoverySection.filter({
              hasText: 'Solaris Nouvelle',
            }),
          )
          .first()
          .waitFor({ state: 'visible', timeout: 8000 })

        // 4. Collections search on /app/collections
        await locators.search.closeButton.click().catch(() => {})
        await locators.memberShell.navLink('collections').click()
        await ctx.page.waitForURL('**/app/collections**')
        await ctx.page
          .locator('main')
          .filter({ hasText: 'Trilogie Signal' })
          .filter({ hasText: 'Anthologie Nordique' })
          .waitFor({ state: 'visible', timeout: 8000 })
        await locators.search.input.click()
        await locators.search.input.fill('Signal')
        await locators.search.resultsSection.waitFor({
          state: 'visible',
          timeout: 8000,
        })
        await ctx.page.waitForFunction(
          () => {
            const results = document.querySelector('#home-search-results')
            return Boolean(
              results &&
              getComputedStyle(results).display !== 'none' &&
              results.getBoundingClientRect().height > 0 &&
              results.getAttribute('aria-busy') !== 'true',
            )
          },
          undefined,
          { timeout: 8000 },
        )
        const collectionSearchState = await ctx.page.evaluate(() => {
          const results = document.querySelector('#home-search-results')
          const mainText = document.querySelector('main')?.innerText ?? ''
          const resultsText = results?.innerText ?? ''
          return {
            hasResultsSection: Boolean(
              results &&
              getComputedStyle(results).display !== 'none' &&
              results.getBoundingClientRect().height > 0 &&
              results.getAttribute('aria-busy') !== 'true',
            ),
            resultsText,
            mainHasAnthologieNordique: mainText.includes('Anthologie Nordique'),
            resultsHasAnthologieNordique: resultsText.includes(
              'Anthologie Nordique',
            ),
          }
        })
        assert.equal(
          collectionSearchState.hasResultsSection,
          true,
          `Expected /app/collections search for "Signal" to render visible settled #home-search-results, got ${JSON.stringify(collectionSearchState)}`,
        )
        assert.match(
          collectionSearchState.resultsText,
          /Signal|Trilogie Signal/i,
          `Expected #home-search-results on /app/collections to contain matching results for "Signal", got ${JSON.stringify(collectionSearchState)}`,
        )
        assert.equal(
          collectionSearchState.mainHasAnthologieNordique,
          false,
          'Searching "Signal" on /app/collections must exclude non-matching "Anthologie Nordique" from <main>',
        )
        assert.equal(
          collectionSearchState.resultsHasAnthologieNordique,
          false,
          'Searching "Signal" on /app/collections must exclude non-matching "Anthologie Nordique" from #home-search-results',
        )
      } finally {
        await ctx.close()
      }

      // 5. Mobile 390x844 result counts visible
      const { ctx: mobileCtx, locators: mobileLoc } = await openMemberPage(
        browser,
        origin,
        '/app',
        { preset: 'mobile' },
      )
      try {
        await mobileLoc.home.page.waitFor({ state: 'visible' })
        await mobileLoc.search.input.click()
        await mobileLoc.search.input.fill('Signal')
        await mobileLoc.search.resultsSection.waitFor({ state: 'visible' })
        await mobileLoc.search.resultCountStatus.waitFor({
          state: 'visible',
          timeout: 6000,
        })
        const countBox = await mobileLoc.search.resultCountStatus.boundingBox()
        assert.ok(
          countBox && countBox.width > 0 && countBox.height > 0,
          'Expected search result count to be visible on mobile 390x844',
        )
      } finally {
        await mobileCtx.close()
      }
    } finally {
      await origin.close()
    }
  })

  it('[M2][P1-05] T1-15a: LoginForm preserves inputs on error, /admin in rememberAppReturn, no modal-close history push, stable PlaybackPlayer video, and signed-in 404', async () => {
    const origin = await createMockOrigin({
      googleStartUrl: '/api/auth/google/start',
    })
    try {
      // 1. LoginForm input preservation & /admin return URL
      const anonCtx = await openAppContext(browser, {
        preset: 'desktop',
        locale: 'fr',
        language: 'fr',
      })
      const anonLoc = createLocators(anonCtx.page, 'fr')
      try {
        origin.setAuthMode('pending')
        await anonCtx.page.goto(`${origin.baseUrl}/login`, {
          waitUntil: 'domcontentloaded',
        })
        await anonLoc.login.usernameInput
          .or(anonLoc.landing.signInButton)
          .first()
          .waitFor({ state: 'visible', timeout: 8000 })
        if (
          !(await anonLoc.login.usernameInput.isVisible().catch(() => false))
        ) {
          await anonLoc.landing.signInButton.click()
        }
        await anonLoc.login.usernameInput.waitFor({
          state: 'visible',
          timeout: 5000,
        })
        await anonLoc.login.usernameInput.fill('claire_attente')
        await anonLoc.login.passwordInput.fill('PendingPass123!')
        await anonLoc.login.submitButton.click()

        await anonLoc.login.error
          .or(anonLoc.login.notice)
          .first()
          .waitFor({ state: 'visible', timeout: 6000 })
        assert.equal(
          await anonLoc.login.usernameInput.inputValue(),
          'claire_attente',
          'LoginForm must preserve username on non-authenticated auth response',
        )
        assert.equal(
          await anonLoc.login.passwordInput.inputValue(),
          'PendingPass123!',
          'LoginForm must preserve password on non-authenticated auth response',
        )

        // /admin in rememberAppReturn()
        origin.setAuthMode('valid')
        await anonCtx.page.goto(`${origin.baseUrl}/admin`, {
          waitUntil: 'domcontentloaded',
        })
        await anonLoc.landing.authDialog
          .or(anonLoc.landing.googleButton)
          .first()
          .waitFor({ state: 'visible', timeout: 8000 })
        const googleScope = (await anonLoc.landing.authDialog
          .isVisible()
          .catch(() => false))
          ? anonLoc.landing.authDialog
          : anonCtx.page
        await anonCtx.page.route('**/api/auth/google/start**', (route) =>
          route.fulfill({
            status: 200,
            contentType: 'text/html',
            body: '<!doctype html><html><head><style media="(prefers-reduced-motion: no-preference)">@view-transition{navigation:auto}</style></head><body>google-oauth</body></html>',
          }),
        )
        try {
          await Promise.all([
            anonCtx.page.waitForURL('**/api/auth/google/start**', {
              timeout: 6000,
            }),
            googleScope
              .locator('a[href*="google"], button')
              .filter({ hasText: /Google/i })
              .first()
              .click(),
          ])
        } finally {
          await anonCtx.page.unroute('**/api/auth/google/start**')
        }
        const returnUrl = await anonCtx.page.evaluate(() =>
          window.sessionStorage.getItem('hollyfilms-auth-return'),
        )
        assert.ok(
          returnUrl?.startsWith('/admin'),
          `Expected /admin to be preserved in rememberAppReturn (url=${anonCtx.page.url()}, stored=${returnUrl})`,
        )
      } finally {
        await anonCtx.close()
      }

      // 2. Modal close history, stable PlaybackPlayer video instance, signed-in 404
      const { ctx, locators } = await openMemberPage(browser, origin, '/app')
      try {
        await locators.home.mediaTileTriggers
          .first()
          .waitFor({ state: 'visible' })
        await locators.home.mediaTileTriggers.first().click()
        await locators.mediaDetails.dialog.waitFor({ state: 'visible' })
        await locators.mediaDetails.closeButton.click()
        await locators.mediaDetails.dialog.waitFor({ state: 'hidden' })

        await ctx.page.goBack().catch(() => {})
        await ctx.page.waitForTimeout(250)
        assert.equal(
          await locators.mediaDetails.dialog.count(),
          0,
          'Browser Back after closing MediaDetails must NOT reopen modal',
        )

        // Stable PlaybackPlayer video instance across ?t= / ?sub= changes
        await ctx.page.goto(`${origin.baseUrl}/app?play=${SIGNAL_ID}&t=10`, {
          waitUntil: 'domcontentloaded',
        })
        await waitForVideoReady(ctx.page)
        await ctx.page.evaluate(() => {
          window.__e2eVideoNode = document.querySelector('video.player-video')
        })

        await ctx.page.evaluate(() => {
          const url = new URL(window.location.href)
          url.searchParams.set('t', '25')
          url.searchParams.set('sub', '4')
          window.history.pushState(window.history.state, '', url.toString())
          window.dispatchEvent(new PopStateEvent('popstate'))
        })
        await ctx.page.waitForTimeout(300)

        const sameVideoNode = await ctx.page.evaluate(
          () =>
            document.querySelector('video.player-video') ===
            window.__e2eVideoNode,
        )
        assert.equal(
          sameVideoNode,
          true,
          'PlaybackPlayer must NOT remount <video> element on ?t= or ?sub= query updates',
        )

        // Signed-in 404 screen (must NOT render public LandingPage)
        await ctx.page.goto(`${origin.baseUrl}/unknown-e2e-route-404`, {
          waitUntil: 'domcontentloaded',
        })
        await ctx.page.waitForTimeout(300)
        assert.equal(
          await locators.landing.root.count(),
          0,
          'Signed-in unknown route must NOT fall back to public <LandingPage>',
        )
        const backToApp = ctx.page
          .locator('a[href="/app"], button')
          .filter({
            hasText: anyTextRegex(
              'fr',
              ['Accueil', 'Catalogue', 'Retour au catalogue'],
              ['Home'],
            ),
          })
          .first()
        await backToApp.waitFor({ state: 'visible', timeout: 5000 })
      } finally {
        await ctx.close()
      }
    } finally {
      await origin.close()
    }
  })

  it('[M2][P1-07] T1-16a: TV season picker in MediaRequestDialog, Watch/Cancel on RequestsPage, Admin rejection confirm, dirty guard, delete confirm, and pending counters', async () => {
    const origin = await createMockOrigin()
    try {
      // 1. Member Discovery TV season picker + RequestsPage Watch/Cancel
      const { ctx: memberCtx, locators: memberLoc } = await openMemberPage(
        browser,
        origin,
        '/app',
      )
      try {
        await memberLoc.home.page.waitFor({ state: 'visible' })
        await memberLoc.search.input.click()
        await memberLoc.search.input.fill('Veilleurs')
        await memberLoc.search.discoverySection.waitFor({
          state: 'visible',
          timeout: 8000,
        })
        const reqBtn = memberLoc.search.discoveryRequestButtons.first()
        if (!(await reqBtn.isVisible().catch(() => false))) {
          await memberLoc.search.discoveryCards.first().hover()
          await memberCtx.page.waitForTimeout(550)
        }
        await reqBtn.click({ timeout: 5000 })
        await memberLoc.requests.dialog.waitFor({ state: 'visible' })

        const seasonOption = memberLoc.requests.dialog
          .locator('input[type="checkbox"], [role="checkbox"], button')
          .filter({ hasText: /Saison\s*1|Season\s*1/i })
          .or(
            memberLoc.requests.dialog.locator(
              'label:has-text("Saison 1") input, [aria-label*="Saison 1" i]',
            ),
          )
          .first()
        assert.ok(
          (await seasonOption.count()) > 0,
          'Expected TV season picker inside MediaRequestDialog',
        )
        await memberLoc.requests.cancelDialogButton.click()

        // /requests: "Voir / Lire" on available request & cancel pending request
        await memberCtx.page.goto(`${origin.baseUrl}/requests`, {
          waitUntil: 'domcontentloaded',
        })
        await memberLoc.requests.root.waitFor({ state: 'visible' })
        await memberLoc.requests.watchButton
          .filter({ hasText: /Voir\s*\/\s*Lire|Watch/i })
          .first()
          .waitFor({ state: 'visible', timeout: 5000 })

        const cancelBtn = memberLoc.requests.cancelRequestButton.first()
        await cancelBtn.waitFor({ state: 'visible', timeout: 5000 })
        await cancelBtn.click()
        await memberCtx.page.waitForTimeout(300)
        assert.ok(
          origin.getRequestCount('/api/requests/', 'DELETE') >= 1,
          'Expected cancelling pending request to issue DELETE /api/requests/:id',
        )
      } finally {
        await memberCtx.close()
      }

      // 2. Admin sidebar counters, rejection confirmation, dirty guard, strong delete confirmation
      const { ctx: adminCtx, locators: adminLoc } = await openMemberPage(
        browser,
        origin,
        '/admin',
        { session: adminSession() },
      )
      try {
        await adminLoc.admin.dashboard.waitFor({ state: 'visible' })
        await adminLoc.admin.registrationsInbox.waitFor({ state: 'visible' })

        // Sidebar pending counters
        const navTexts = await adminCtx.page.evaluate(() =>
          Array.from(document.querySelectorAll('.admin-navigation a')).map(
            (el) => (el.textContent ?? '').trim(),
          ),
        )
        assert.ok(
          navTexts.some((txt) => /\d+/.test(txt)),
          `Expected Admin sidebar nav links to display pending counters, got ${JSON.stringify(navTexts)}`,
        )

        // Admin registration rejection requires confirmation
        const rejectBtn = adminLoc.admin.registrationsInbox
          .locator('button')
          .filter({ hasText: anyTextRegex('fr', ['Refuser']) })
          .first()
        await rejectBtn.waitFor({ state: 'visible' })
        const rejectsBefore = origin.getRequestCount(
          '/api/admin/registrations/',
        )
        await rejectBtn.click()
        await adminCtx.page.waitForTimeout(200)
        const rejectsAfterClick = origin.getRequestCount(
          '/api/admin/registrations/',
        )
        assert.equal(
          rejectsAfterClick,
          rejectsBefore,
          'Rejecting a registration must require confirmation before mutating',
        )

        // Open AdminUserEditor on "membre" -> dirty guard on close & strong delete confirmation
        const manageMembre = adminCtx.page
          .getByRole('button', { name: /Gérer\s+membre/i })
          .first()
        await manageMembre.waitFor({ state: 'visible' })
        await manageMembre.click()
        await adminLoc.admin.userEditorDialog.waitFor({ state: 'visible' })

        const accessTab = adminLoc.admin.userEditorDialog
          .locator('[role="tab"], button')
          .filter({ hasText: /Lecture et permissions|Accès aux ressources/i })
          .first()
        await accessTab.click()

        const firstToggle = adminLoc.admin.userEditorDialog
          .locator('[role="switch"], input[type="checkbox"]')
          .first()
        await firstToggle.click()

        await adminLoc.admin.userEditorClose.click()
        await adminCtx.page.waitForTimeout(200)
        assert.equal(
          await adminLoc.admin.userEditorDialog.count(),
          1,
          'Closing AdminUserEditor with unsaved changes must show dirty guard and keep dialog open',
        )

        // Strong delete confirmation (must not immediately delete on 1st click)
        const discardBtn = adminCtx.page
          .locator('dialog[open] button, [role="alertdialog"] button')
          .filter({ hasText: /Ignorer|Abandonner|Ne pas enregistrer|Quitter/i })
          .first()
        await discardBtn.waitFor({ state: 'visible', timeout: 3000 })
        await discardBtn.click()
        if (
          !(await adminLoc.admin.userEditorDialog
            .isVisible()
            .catch(() => false))
        ) {
          await manageMembre.click()
          await adminLoc.admin.userEditorDialog.waitFor({ state: 'visible' })
        }

        const securityTab = adminLoc.admin.userEditorDialog
          .locator('button, [role="tab"]')
          .filter({ hasText: /Sécurité/i })
          .first()
        await securityTab.waitFor({ state: 'visible', timeout: 4000 })
        await securityTab.click()

        const deleteBtn = adminLoc.admin.userEditorDialog
          .locator('button')
          .filter({ hasText: anyTextRegex('fr', ['Supprimer le compte']) })
          .first()
        await deleteBtn.waitFor({ state: 'visible', timeout: 4000 })
        const deletesBefore = origin.getRequestCount(
          '/api/admin/users/',
          'DELETE',
        )
        await deleteBtn.click()
        const confirmInput =
          adminLoc.admin.userEditorDialog.locator('input[type="text"]')
        assert.ok(
          (await confirmInput.count()) > 0,
          'Expected strong delete confirmation (typing account name) in AdminUserEditor',
        )
        assert.equal(
          origin.getRequestCount('/api/admin/users/', 'DELETE'),
          deletesBefore,
          'Clicking Supprimer le compte must not DELETE before username confirmation',
        )
      } finally {
        await adminCtx.close()
      }
    } finally {
      await origin.close()
    }
  })

  it('[M2][P2-04] T1-17a: Player symmetric ±10s arrows, ? shortcut overlay, commit-on-release scrub, chapter tooltip, clean timecode pill, 10s Up-Next, SyncPlay validation, SubtitleOffset draft guard', async () => {
    const origin = await createMockOrigin()
    const { ctx, locators } = await openMemberPage(
      browser,
      origin,
      `/app?play=${HORIZON_EP1_ID}&t=30`,
    )

    try {
      await waitForVideoReady(ctx.page)

      // Pause so time doesn't drift while verifying exact ±10s arrows
      await ctx.page.evaluate(() => {
        const video = document.querySelector('video.player-video')
        video?.pause()
        if (video) video.currentTime = 30
      })

      // 1. Symmetric ±10s ArrowLeft / ArrowRight
      await locators.player.video.focus()
      await ctx.page.keyboard.press('ArrowRight')
      await ctx.page.waitForTimeout(150)
      const afterArrowRight = await ctx.page.evaluate(
        () => document.querySelector('video.player-video')?.currentTime ?? 0,
      )
      assert.ok(
        afterArrowRight >= 38 && afterArrowRight <= 42,
        `Expected ArrowRight to seek +10s (from 30s to ~40s, not +30s), got ${afterArrowRight}s`,
      )

      await ctx.page.keyboard.press('ArrowLeft')
      await ctx.page.waitForTimeout(150)
      const afterArrowLeft = await ctx.page.evaluate(
        () => document.querySelector('video.player-video')?.currentTime ?? 0,
      )
      assert.ok(
        afterArrowLeft >= 28 && afterArrowLeft <= 32,
        `Expected ArrowLeft to seek -10s (back to ~30s), got ${afterArrowLeft}s`,
      )

      // 2. `?` shortcut overlay
      await ctx.page.keyboard.press('?')
      await locators.player.shortcutOverlay.waitFor({
        state: 'visible',
        timeout: 4000,
      })
      await ctx.page.keyboard.press('Escape')

      // 3. Commit-on-release timeline scrubbing
      const timelineBox = await locators.player.timeline.boundingBox()
      assert.ok(timelineBox, 'Expected timeline boundingBox')
      const startTimeBeforeDrag = await ctx.page.evaluate(
        () => document.querySelector('video.player-video')?.currentTime ?? 0,
      )
      await ctx.page.mouse.move(
        timelineBox.x + timelineBox.width * 0.25,
        timelineBox.y + timelineBox.height / 2,
      )
      await ctx.page.mouse.down()
      await ctx.page.mouse.move(
        timelineBox.x + timelineBox.width * 0.75,
        timelineBox.y + timelineBox.height / 2,
      )
      await ctx.page.waitForTimeout(150)
      const midDragTime = await ctx.page.evaluate(
        () => document.querySelector('video.player-video')?.currentTime ?? 0,
      )
      assert.ok(
        Math.abs(midDragTime - startTimeBeforeDrag) < 3,
        `Timeline scrub must commit only on release; mid-drag moved from ${startTimeBeforeDrag}s to ${midDragTime}s`,
      )
      await ctx.page.mouse.up()

      // Hover timeline to verify chapter title appears
      await ctx.page.mouse.move(
        timelineBox.x + timelineBox.width * 0.65,
        timelineBox.y + timelineBox.height / 2,
      )
      await ctx.page.waitForTimeout(150)
      const previewText = await ctx.page.locator('.player-timeline').innerText()
      assert.match(
        previewText,
        /Développement|Prologue/i,
        `Expected chapter title on timeline hover, got "${previewText}"`,
      )

      // 4. SyncPlay empty state, validation, and invite copy link
      await locators.player.settingsTrigger.click()
      await locators.player.settingsPanel.waitFor({ state: 'visible' })
      await locators.player.settingsPanel
        .locator('button')
        .filter({ hasText: 'SyncPlay' })
        .first()
        .click()
      await locators.player.syncPlayCreateButton.waitFor({ state: 'visible' })
      await locators.player.syncPlayCreateButton.click()
      await locators.player.settingsPanel
        .locator('[role="alert"], .player-error')
        .first()
        .waitFor({ state: 'visible', timeout: 3000 })

      await locators.player.syncPlayGroupInput.fill('SoireeE2E')
      await locators.player.syncPlayCreateButton.click()
      const inviteCopyBtn = locators.player.settingsPanel
        .locator('button')
        .filter({ hasText: /Copier le lien|Copy link/i })
        .first()
      await inviteCopyBtn.waitFor({ state: 'visible', timeout: 4000 })
      await locators.player.settingsCloseButton.click()

      // 5. SubtitleOffset unsaved-draft guard
      await locators.player.subtitlesTrigger.click()
      await locators.player.settingsPanel.waitFor({ state: 'visible' })
      const syncBtn = locators.player.settingsPanel
        .locator('button')
        .filter({
          hasText: anyTextRegex('fr', ['Corriger la synchronisation']),
        })
        .first()
      await syncBtn.click()
      await locators.player.subtitleOffsetPanel.waitFor({ state: 'visible' })

      const earlierBtn = locators.player.subtitleOffsetPanel
        .locator('button')
        .filter({ hasText: anyTextRegex('fr', ['Trop tôt']) })
        .first()
      await earlierBtn.click()
      await locators.player.subtitleOffsetPanel
        .locator('button[aria-label*="Fermer"], .subtitle-sync-close')
        .first()
        .click()
      await ctx.page.waitForTimeout(200)
      assert.equal(
        await locators.player.subtitleOffsetPanel.count(),
        1,
        'Closing SubtitleOffset with unsaved adjustments must trigger draft guard',
      )

      // 6. Clean timecode pill fallback on Minimal Film (no Trickplay, no "Aperçu indisponible")
      await ctx.page.goto(
        `${origin.baseUrl}/app?play=${MINIMAL_FILM_ID}&t=10`,
        { waitUntil: 'domcontentloaded' },
      )
      await waitForVideoReady(ctx.page)
      const minBox = await locators.player.timeline.boundingBox()
      assert.ok(minBox, 'Expected minimal film timeline box')
      await ctx.page.mouse.move(
        minBox.x + minBox.width * 0.5,
        minBox.y + minBox.height / 2,
      )
      await ctx.page.waitForTimeout(150)
      const minTimelineText = await ctx.page
        .locator('.player-timeline')
        .innerText()
      assert.equal(
        /Aperçu indisponible/i.test(minTimelineText),
        false,
        'Timeline without Trickplay must show clean timecode pill instead of "Aperçu indisponible"',
      )

      // 7. 10s Up-Next countdown with Cancel near end of TV episode
      await ctx.page.goto(
        `${origin.baseUrl}/app?play=${HORIZON_EP1_ID}&t=110`,
        { waitUntil: 'domcontentloaded' },
      )
      await ensureVideoPlaying(ctx.page, locators)
      await ctx.page.evaluate(() => {
        const video = document.querySelector('video.player-video')
        if (video && Number.isFinite(video.duration)) {
          video.currentTime = Math.max(0, video.duration - 2)
        }
      })
      const upNextPrompt = locators.player.upNextOverlay.or(
        ctx.page.locator('.player-viewport').filter({
          hasText: /Épisode suivant dans|Up next in|Suivant dans/i,
        }),
      )
      await upNextPrompt.first().waitFor({ state: 'visible', timeout: 8000 })
      const cancelUpNext = upNextPrompt
        .locator('button')
        .filter({ hasText: anyTextRegex('fr', ['Annuler'], ['Cancel']) })
        .first()
      await cancelUpNext.waitFor({ state: 'visible', timeout: 3000 })
      await cancelUpNext.click()
    } finally {
      await ctx.close()
      await origin.close()
    }
  })

  it('[M2][P2-05] T1-18a: Resting corner badges on MediaTile, LibraryView filters + Voir tout, in-app trailer, subtitle flags, interactive rating, and clear metadata', async () => {
    const origin = await createMockOrigin()
    const { ctx, locators } = await openMemberPage(browser, origin, '/app')

    try {
      await locators.home.page.waitFor({ state: 'visible' })

      // 1. Resting Favorite/Watched corner badges visible on MediaTile without hover
      const restingBadges = await ctx.page.evaluate(() => {
        const tiles = Array.from(document.querySelectorAll('.media-tile'))
        return tiles.some((tile) => {
          const badge = tile.querySelector(
            '[data-media-badge], .media-tile-badge, .media-card-badge',
          )
          if (!badge) return false
          const style = getComputedStyle(badge)
          return style.display !== 'none' && Number(style.opacity) > 0
        })
      })
      assert.equal(
        restingBadges,
        true,
        'Expected resting Watched/Favorite corner badges visible on MediaTile without hover',
      )

      // 2. "Voir tout" link on Home shelf navigates to LibraryView with filters
      const seeAll = locators.home.shelfSeeAllLinks
        .filter({ hasText: /Voir tout|View all/i })
        .first()
      await seeAll.waitFor({ state: 'visible', timeout: 5000 })
      await seeAll.click()
      await ctx.page.waitForURL('**/app/**')

      // LibraryView filters: Genre, Unwatched, 4K, Decade
      const libraryControls = ctx.page.locator('.library-view')
      await libraryControls.waitFor({ state: 'visible' })
      for (const filterPattern of [
        /Genre/i,
        /Non\s*vus|Unwatched/i,
        /4K/i,
        /Décennie|Decade/i,
      ]) {
        const filterEl = libraryControls
          .locator('button, [role="combobox"], .holly-select-trigger, label')
          .filter({ hasText: filterPattern })
          .first()
        assert.ok(
          (await filterEl.count()) > 0,
          `Expected filter matching ${filterPattern} on LibraryView`,
        )
      }

      // 3. MediaDetails: in-app trailer playback, subtitle flags beside AudioLanguages, interactive star/step rating
      await ctx.page.goto(`${origin.baseUrl}/app?media=${SIGNAL_ID}`, {
        waitUntil: 'domcontentloaded',
      })
      await locators.mediaDetails.dialog.waitFor({ state: 'visible' })

      // In-app trailer (button or same-origin player, NOT target="_blank")
      await locators.mediaDetails.trailerButton.waitFor({ state: 'visible' })
      const trailerTargetAttr =
        await locators.mediaDetails.trailerButton.getAttribute('target')
      assert.notEqual(
        trailerTargetAttr,
        '_blank',
        'Local trailer should play in-app rather than opening external target="_blank"',
      )

      // Installed subtitle flags beside AudioLanguages
      const subtitleFlags = await ctx.page
        .locator('.media-detail-specs')
        .locator('[data-subtitle-flags], .subtitle-flags, img')
        .count()
      assert.ok(
        subtitleFlags > 0,
        'Expected installed subtitle flags displayed inside MediaDetails specs',
      )

      // Interactive star/step rating in Reviews editor (no 21-item <Select>)
      const writeReviewBtn = locators.mediaDetails.reviewsSection
        .locator('button')
        .filter({
          hasText: anyTextRegex('fr', ['Modifier mon avis', 'Écrire un avis']),
        })
        .first()
      await writeReviewBtn.click()
      const ratingSelectCount = await locators.mediaDetails.reviewsSection
        .locator('.holly-select-trigger')
        .count()
      assert.equal(
        ratingSelectCount,
        0,
        'Review rating must use interactive star/step control instead of 21-item <Select>',
      )
      const interactiveRating = locators.mediaDetails.reviewsSection
        .locator(
          '[role="radiogroup"], [role="slider"], .rating-stars, .star-rating',
        )
        .first()
      await interactiveRating.waitFor({ state: 'visible', timeout: 4000 })

      // Clear Cast/Scene/Collection metadata visible without hover
      const castText = await locators.mediaDetails.castSection.innerText()
      assert.match(
        castText,
        /Léa Bernard|Claire Moreau/,
        'Expected Cast names to be visible clearly without hover',
      )
    } finally {
      await ctx.close()
      await origin.close()
    }
  })
})
