import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import {
  getNavStamp,
  getWebGLSpyState,
  installNavStamp,
  launchBrowser,
  openAppContext,
} from './helpers/browser.mjs'
import {
  assertFormalFrenchVous,
  assertFrenchSpacing,
  assertFrenchZeroSingular,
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
  checkTouchTargets,
  measureIntroMountState,
} from './helpers/probes.mjs'

const MEMBER_ID = '00000000000000000000000000000001'
const ADMIN_ID = '00000000000000000000000000000002'

const MEMBER_SESSION = {
  accessToken: 'token-member-0001',
  deviceId: 'e2e-device-1',
}

const ADMIN_SESSION = {
  accessToken: 'token-admin-0002',
  deviceId: 'e2e-device-2',
}

const SIGNAL_ID = '1'.repeat(32)
const ODYSSEY_ID = '3'.repeat(32)

const Z_INDEX_SCALE = [
  ['--hf-z-backdrop', -1],
  ['--hf-z-base', 0],
  ['--hf-z-card-overlay', 10],
  ['--hf-z-topbar', 20],
  ['--hf-z-dropdown', 30],
  ['--hf-z-preview', 40],
  ['--hf-z-intro', 50],
  ['--hf-z-dialog', 60],
  ['--hf-z-player', 70],
  ['--hf-z-popover', 80],
  ['--hf-z-tooltip', 90],
  ['--hf-z-skip-link', 100],
]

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

async function runWithOrigin(browser, options, callback) {
  const origin = await waitForDistReady(options.origin)
  const contextOptions =
    typeof options.context === 'function'
      ? options.context(origin)
      : options.context
  const ctx = options.drawSpy
    ? await openContextWithDrawSpy(browser, contextOptions)
    : await openAppContext(browser, contextOptions)
  const loc = createLocators(ctx.page, contextOptions?.locale ?? 'fr')
  try {
    await callback({ origin, ctx, page: ctx.page, loc })
  } finally {
    await ctx.close()
    await origin.close()
  }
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

function assertCleanRuntime(ctx, label, { checkConsole = false } = {}) {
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
  if (checkConsole) {
    assert.deepEqual(
      ctx.errors.consoleErrors,
      [],
      `${label}: unexpected console errors`,
    )
  }
}

async function waitHomeSettled(page, loc) {
  await loc.home.page.waitFor({ state: 'visible', timeout: 12000 })
  await page.waitForFunction(
    () =>
      document.querySelectorAll('.home-shelf, .home-carousel, .home-grid')
        .length > 0,
    undefined,
    { timeout: 12000 },
  )
}

async function waitForVideoReady(page) {
  await page
    .locator('video.player-video')
    .waitFor({ state: 'visible', timeout: 12000 })
  await page.waitForFunction(
    () => {
      const video = document.querySelector('video.player-video')
      return Boolean(video && video.readyState >= 2 && video.duration > 0)
    },
    undefined,
    { timeout: 15000 },
  )
}

async function openMediaDetailsRegionSelect(page, loc) {
  await loc.mediaDetails.providersSection.scrollIntoViewIfNeeded()
  const regionTrigger = loc.mediaDetails.providerRegionSelect.first()
  if ((await regionTrigger.count()) === 0) {
    const settingsBtn = loc.mediaDetails.providersSection
      .locator('button[aria-expanded]')
      .or(
        loc.mediaDetails.providersSection.getByRole('button', {
          name: /Paramètres des disponibilités|Provider settings|Watch provider settings|可用性设置/i,
        }),
      )
      .last()
    await settingsBtn.waitFor({ state: 'visible', timeout: 8000 })
    await settingsBtn.click()
  }
  await regionTrigger.waitFor({ state: 'visible', timeout: 8000 })
  await regionTrigger.click()
  await loc.select.popup.waitFor({ state: 'visible', timeout: 5000 })
  await page
    .waitForFunction(
      () => {
        const popup = document.querySelector('.holly-select-popup[data-open]')
        if (!popup) return false
        const style = getComputedStyle(popup)
        return (
          style.display !== 'none' &&
          style.visibility !== 'hidden' &&
          !popup.hasAttribute('data-starting-style') &&
          parseFloat(style.opacity) >= 0.99
        )
      },
      undefined,
      { timeout: 5000 },
    )
    .catch(() => {})
}

async function inspectVisiblePaint(page, selector) {
  return page.evaluate((sel) => {
    const parseAlpha = (value) => {
      if (!value || value === 'transparent') return 0
      const rgbaMatch =
        /^rgba?\(\s*[\d.]+[,\s]+[\d.]+[,\s]+[\d.]+(?:[,/\s]+([\d.]+%?))?\s*\)$/i.exec(
          value,
        )
      if (rgbaMatch) {
        if (rgbaMatch[1] === undefined) return 1
        return rgbaMatch[1].endsWith('%')
          ? parseFloat(rgbaMatch[1]) / 100
          : parseFloat(rgbaMatch[1])
      }
      const srgbMatch =
        /^color\(srgb\s+[\d.]+\s+[\d.]+\s+[\d.]+(?:\s*\/\s*([\d.]+%?))?\s*\)$/i.exec(
          value,
        )
      if (srgbMatch) {
        if (srgbMatch[1] === undefined) return 1
        return srgbMatch[1].endsWith('%')
          ? parseFloat(srgbMatch[1]) / 100
          : parseFloat(srgbMatch[1])
      }
      return 1
    }
    const isTransparent = (value) => parseAlpha(value) <= 0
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
          backdropFilter:
            style.backdropFilter || style.webkitBackdropFilter || 'none',
          canvasBg,
          backgroundColor: style.backgroundColor,
          color: style.color,
        }
      })
  }, selector)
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
        return {
          className: String(el.className || '').slice(0, 60),
          backdropFilter:
            style.backdropFilter || style.webkitBackdropFilter || 'none',
          backgroundColor: style.backgroundColor,
          alpha: parseAlpha(style.backgroundColor),
        }
      })
  }, selector)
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

async function collectVisibleHeadings(page) {
  return page.evaluate(() => {
    const out = []
    for (const h of document.querySelectorAll('h1, h2, h3')) {
      const style = getComputedStyle(h)
      if (style.display === 'none' || style.visibility === 'hidden') continue
      if (h.closest('[aria-hidden="true"], [inert], .sr-only')) continue
      const rect = h.getBoundingClientRect()
      if (rect.width === 0 && rect.height === 0) continue
      const text = (h.textContent || '').trim()
      if (text) out.push({ tag: h.tagName, text })
    }
    return out
  })
}

describe('Tier 3 — Pairwise Cross-Feature Combinations', () => {
  let browser

  before(async () => {
    browser = await launchBrowser()
  })

  after(async () => {
    await browser?.close()
  })

  test('[M1][P0-01][P0-03][P1-06][P1-09] T3-01: MemberPageShell + SPA routing + QueryClient cache + AccountMenu Sign Out + z-index stacking', async () => {
    await runWithOrigin(
      browser,
      {
        origin: { unreadNotifications: 3 },
        context: {
          preset: 'desktop',
          locale: 'fr',
          session: ADMIN_SESSION,
          language: 'fr',
          skipIntro: true,
        },
      },
      async ({ origin, ctx, page, loc }) => {
        await page.goto(`${origin.baseUrl}/app`, {
          waitUntil: 'domcontentloaded',
        })
        await waitHomeSettled(page, loc)
        await page.waitForTimeout(250)

        const stamp = await installNavStamp(page)
        assert.ok(stamp, 'expected nav stamp to be installed')
        assert.equal(ctx.documentNavCount, 1)

        const initialItemsCount = origin.requestsLog.filter((entry) =>
          entry.pathname.includes('/Items'),
        ).length
        assert.ok(
          initialItemsCount > 0,
          'expected /jellyfin/Items request on initial /app load',
        )

        // 2. No standalone Sign Out in .home-topbar, 10-layer z-index scale, px-stage >= 20px
        const topbarSignOutCount = await page
          .locator(
            '.home-topbar button[aria-label="Se déconnecter"], .home-topbar button[aria-label*="déconnecter" i]',
          )
          .count()
        assert.equal(
          topbarSignOutCount,
          0,
          'standalone Sign Out button must not appear in .home-topbar',
        )

        const shellMetrics = await page.evaluate((scale) => {
          const rootStyle = getComputedStyle(document.documentElement)
          const zValues = scale.map(([name, expected]) => ({
            name,
            expected,
            actual: Number(rootStyle.getPropertyValue(name).trim()),
          }))
          const stage = document.querySelector(
            '.member-shell-stage, .px-stage, .home-topbar',
          )
          const stageStyle = stage ? getComputedStyle(stage) : null
          return {
            zValues,
            padLeft: parseFloat(stageStyle?.paddingLeft || '0'),
            padRight: parseFloat(stageStyle?.paddingRight || '0'),
          }
        }, Z_INDEX_SCALE)

        for (const z of shellMetrics.zValues) {
          assert.equal(
            z.actual,
            z.expected,
            `${z.name} must equal ${z.expected}, got ${z.actual}`,
          )
        }
        assert.ok(
          shellMetrics.padLeft >= 20 && shellMetrics.padRight >= 20,
          `expected px-stage padding >= 20px, got ${shellMetrics.padLeft}/${shellMetrics.padRight}`,
        )

        // 3. Scroll 400px -> frosted scrolled .home-topbar blocks card bleed
        await page.evaluate(() => window.scrollTo(0, 400))
        await page.waitForTimeout(200)
        const scrolledTopbar = await page.evaluate(() => {
          const header = document.querySelector('.home-topbar')
          if (!header) return null
          const rect = header.getBoundingClientRect()
          const st = getComputedStyle(header)
          const beforeSt = getComputedStyle(header, '::before')
          const blur =
            (st.backdropFilter && st.backdropFilter !== 'none') ||
            (st.webkitBackdropFilter && st.webkitBackdropFilter !== 'none') ||
            (beforeSt.backdropFilter && beforeSt.backdropFilter !== 'none') ||
            (beforeSt.webkitBackdropFilter &&
              beforeSt.webkitBackdropFilter !== 'none')
          const hit = document.elementFromPoint(
            rect.left + rect.width / 2,
            rect.top + rect.height / 2,
          )
          return {
            dataScrolled: header.getAttribute('data-scrolled'),
            blur,
            hitInsideTopbar: Boolean(hit && header.contains(hit)),
          }
        })
        assert.ok(scrolledTopbar)
        assert.ok(
          scrolledTopbar.dataScrolled === 'true' || scrolledTopbar.blur,
          `expected frosted scrolled .home-topbar: ${JSON.stringify(scrolledTopbar)}`,
        )
        assert.equal(
          scrolledTopbar.hitInsideTopbar,
          true,
          'cards must not bleed above scrolled .home-topbar',
        )

        // 4. AccountMenu unread dot + stacking above scrolled topbar
        await loc.memberShell.accountMenuTrigger.click()
        await loc.memberShell.accountMenuPanel.waitFor({ state: 'visible' })
        assert.equal(
          await loc.memberShell.accountUnreadDot.isVisible(),
          true,
          'expected .account-unread-dot when unreadNotifications === 3',
        )
        const menuHit = await page.evaluate(() => {
          const panel = document.querySelector('.account-menu-panel')
          if (!panel) return false
          const rect = panel.getBoundingClientRect()
          const hit = document.elementFromPoint(
            rect.left + rect.width / 2,
            rect.top + rect.height / 2,
          )
          return Boolean(hit && panel.contains(hit))
        })
        assert.equal(
          menuHit,
          true,
          'AccountMenu panel must stack above scrolled topbar',
        )
        await page.keyboard.press('Escape')
        await loc.memberShell.accountMenuPanel.waitFor({ state: 'hidden' })

        // 5. Navigate via AccountMenu links: /profile -> /requests -> /notifications -> /admin -> Shell Back to /app
        const steps = [
          {
            link: loc.memberShell.profileLink,
            path: '/profile',
            ready: loc.profile.root,
          },
          {
            link: loc.memberShell.requestsLink,
            path: '/requests',
            ready: loc.requests.root,
          },
          {
            link: loc.memberShell.notificationsLink,
            path: '/notifications',
            ready: loc.notifications.root,
          },
          {
            link: loc.memberShell.adminLink,
            path: '/admin',
            ready: loc.admin.dashboard,
          },
        ]

        for (const step of steps) {
          await loc.memberShell.accountMenuTrigger.click()
          await loc.memberShell.accountMenuPanel.waitFor({ state: 'visible' })
          await step.link.click()
          await page.waitForFunction(
            (target) => window.location.pathname === target,
            step.path,
            { timeout: 6000 },
          )
          await step.ready.waitFor({ state: 'visible', timeout: 8000 })
          assert.ok(
            (await loc.memberShell.root.count()) >= 1,
            `${step.path}: expected <MemberPageShell> (.member-shell)`,
          )
          const wordmarkHeight = await page.evaluate(() => {
            const wordmark = document.querySelector(
              'header a[href="/app"] > span, .member-shell header svg, .member-shell header img, header a[href="/app"]',
            )
            return wordmark ? wordmark.getBoundingClientRect().height : 0
          })
          assert.ok(
            wordmarkHeight > 0 && wordmarkHeight <= 40,
            `${step.path}: expected compact Wordmark <= 40px, got ${wordmarkHeight}px`,
          )
          assert.equal(await getNavStamp(page), stamp)
          assert.equal(ctx.documentNavCount, 1)
        }

        const backToAppLink = page
          .locator(
            '.member-shell-back, [data-shell-back], header a[href="/app"], nav a[href="/app"]',
          )
          .first()
        await backToAppLink.waitFor({ state: 'visible', timeout: 5000 })
        await backToAppLink.click()
        await page.waitForFunction(
          () => window.location.pathname === '/app',
          undefined,
          { timeout: 6000 },
        )
        await waitHomeSettled(page, loc)
        await page.waitForTimeout(200)

        assert.equal(await getNavStamp(page), stamp)
        assert.equal(ctx.documentNavCount, 1)
        const itemsAfterReturn = origin.requestsLog.filter((entry) =>
          entry.pathname.includes('/Items'),
        ).length
        assert.equal(
          itemsAfterReturn,
          initialItemsCount,
          'QueryClient cache must avoid duplicate /jellyfin/Items refetch when returning to /app',
        )

        // 6. Sign Out via AccountMenu -> POST /jellyfin/Sessions/Logout, clears localStorage, SPA to Landing
        await loc.memberShell.accountMenuTrigger.click()
        await loc.memberShell.accountMenuPanel.waitFor({ state: 'visible' })
        const menuSignOut = loc.memberShell.accountMenuPanel
          .locator('button, [role="menuitem"]')
          .filter({ hasText: /déconnecter|déconnexion|sign out/i })
          .first()
        await menuSignOut.click()

        await loc.landing.root.waitFor({ state: 'visible', timeout: 8000 })
        assert.ok(
          origin.getRequestCount('/jellyfin/Sessions/Logout', 'POST') >= 1,
          'Sign Out must issue POST /jellyfin/Sessions/Logout',
        )
        const storedSession = await page.evaluate(() =>
          window.localStorage.getItem('hollyfilms.jellyfin.session'),
        )
        assert.ok(
          storedSession === null || storedSession === 'null',
          `expected session cleared from localStorage, got ${storedSession}`,
        )
        assert.equal(await getNavStamp(page), stamp)
        assert.equal(ctx.documentNavCount, 1)
        assertCleanRuntime(ctx, 'T3-01', { checkConsole: true })
      },
    )
  })

  test('[M2][P0-02][P1-02][P1-03][P1-04][P2-04][P2-05] T3-02: Global Search + Library Filters + TV Series MediaDetails + Player Settings + Scrubbing', async () => {
    await runWithOrigin(
      browser,
      {
        origin: {},
        context: {
          preset: 'desktop',
          locale: 'fr',
          session: MEMBER_SESSION,
          language: 'fr',
          skipIntro: true,
        },
      },
      async ({ origin, ctx, page, loc }) => {
        await page.goto(`${origin.baseUrl}/app`, {
          waitUntil: 'domcontentloaded',
        })
        await waitHomeSettled(page, loc)

        // 1. Resting Favorite/Watched corner badges on .media-tile without hover
        const hasRestingBadges = await page.evaluate(() =>
          Array.from(document.querySelectorAll('.media-tile')).some((tile) => {
            const badge = tile.querySelector(
              '[data-media-badge], .media-tile-badge, .media-card-badge',
            )
            if (!badge) return false
            const st = getComputedStyle(badge)
            return st.display !== 'none' && Number(st.opacity) > 0
          }),
        )
        assert.equal(
          hasRestingBadges,
          true,
          'expected resting Favorite/Watched corner badges on .media-tile without hover',
        )

        // 2. Click "Voir tout" on Home shelf -> /app/movies LibraryView filters
        const seeAllLink = loc.home.shelfSeeAllLinks.first()
        await seeAllLink.waitFor({ state: 'visible', timeout: 6000 })
        await seeAllLink.click()
        await page.waitForURL('**/app/**')
        const libraryView = page.locator('.library-view')
        await libraryView.waitFor({ state: 'visible', timeout: 8000 })
        for (const filterRegex of [
          /Genre/i,
          /Non\s*vus|Unwatched/i,
          /4K/i,
          /Décennie|Decade/i,
        ]) {
          const control = libraryView
            .locator('button, [role="combobox"], .holly-select-trigger, label')
            .filter({ hasText: filterRegex })
            .first()
          assert.ok(
            (await control.count()) > 0,
            `expected ${filterRegex} filter on LibraryView`,
          )
        }

        // 3. `/` shortcut on /app/movies -> global search returns TV series Horizon Nord; Escape + Ctrl+K -> open Horizon Nord
        await page.keyboard.press('/')
        await loc.search.input.waitFor({ state: 'visible', timeout: 5000 })
        assert.equal(
          await loc.search.container.getAttribute('data-expanded'),
          'true',
        )
        await loc.search.input.fill('Horizon Nord')
        await loc.search.resultsSection.waitFor({ state: 'visible' })
        await loc.search.resultTiles
          .filter({ hasText: 'Horizon Nord' })
          .first()
          .waitFor({ state: 'visible', timeout: 8000 })

        await page.keyboard.press('Escape')
        await page.evaluate(() => {
          if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur()
          }
        })
        await page.keyboard.press('Control+k')
        assert.equal(
          await loc.search.container.getAttribute('data-expanded'),
          'true',
        )
        await loc.search.input.fill('Signal')
        await loc.search.resultTiles
          .filter({ hasText: 'Signal' })
          .first()
          .waitFor({ state: 'visible', timeout: 8000 })
        await loc.search.input.fill('Horizon Nord')
        const horizonTile = loc.search.resultTiles
          .filter({ hasText: 'Horizon Nord' })
          .first()
        await horizonTile.waitFor({ state: 'visible', timeout: 8000 })
        await horizonTile
          .locator('.media-tile-select, .artwork-preview-trigger, button, a')
          .first()
          .click()

        // 4. Inside MediaDetails for Horizon Nord: section DOM order, top dead space < 160px, SubtitlePanel
        await loc.mediaDetails.dialog.waitFor({
          state: 'visible',
          timeout: 8000,
        })
        await loc.mediaDetails.seasonsSection
          .first()
          .waitFor({ state: 'visible', timeout: 6000 })
        await loc.mediaDetails.providersSection.waitFor({
          state: 'visible',
          timeout: 6000,
        })

        const detailsAudit = await page.evaluate(() => {
          const episodes = document.querySelector('#detail-episodes')
          const cast = document.querySelector('#detail-cast')
          const related = document.querySelector('#detail-related')
          const reviews = document.querySelector('#detail-reviews')
          const providers = document.querySelector('#detail-providers')
          const dlg = document.querySelector('dialog.media-dialog[open]')
          const title = document.querySelector('#media-detail-title')
          if (
            !episodes ||
            !cast ||
            !related ||
            !reviews ||
            !providers ||
            !dlg ||
            !title
          ) {
            return { ok: false, reason: 'missing sections' }
          }
          const order = [episodes, cast, related, reviews, providers]
          for (let i = 0; i < order.length - 1; i += 1) {
            if (
              !(
                order[i].compareDocumentPosition(order[i + 1]) &
                Node.DOCUMENT_POSITION_FOLLOWING
              )
            ) {
              return {
                ok: false,
                reason: `${order[i].id} does not precede ${order[i + 1].id}`,
              }
            }
          }
          const deadSpace = Math.round(
            title.getBoundingClientRect().top - dlg.getBoundingClientRect().top,
          )
          return { ok: true, deadSpace }
        })
        assert.equal(
          detailsAudit.ok,
          true,
          `MediaDetails section DOM order failed: ${JSON.stringify(detailsAudit)}`,
        )
        assert.ok(
          detailsAudit.deadSpace < 160,
          `expected top dead space above #media-detail-title < 160px, got ${detailsAudit.deadSpace}px`,
        )

        await loc.mediaDetails.subtitlesSummary.waitFor({ state: 'visible' })
        await loc.mediaDetails.subtitlesSummary.click()
        await loc.mediaDetails.subtitlesDetails
          .locator('.subtitle-panel, select, .holly-select-trigger, button')
          .first()
          .waitFor({ state: 'visible', timeout: 5000 })

        // 5. Switch Saison 1 -> Saison 2 -> back to Saison 1, check Ep 1 metadata, toggle watched, play Ep 1
        const seasonsSection = loc.mediaDetails.seasonsSection.first()
        const selectSeason = async (seasonRegex) => {
          const tab = seasonsSection
            .locator('[role="tab"], button')
            .filter({ hasText: seasonRegex })
            .first()
          if ((await tab.count()) > 0) {
            await tab.click()
          } else {
            const trigger = seasonsSection
              .locator('.holly-select-trigger, select, [role="combobox"]')
              .first()
            await trigger.click()
            await loc.select.options
              .filter({ hasText: seasonRegex })
              .first()
              .click()
          }
        }

        await selectSeason(/Saison\s*2/i)
        await seasonsSection
          .filter({ hasText: /Brume/i })
          .first()
          .waitFor({ state: 'visible', timeout: 5000 })

        await selectSeason(/Saison\s*1/i)
        await seasonsSection
          .filter({ hasText: /L’Aube|L'Aube/i })
          .first()
          .waitFor({ state: 'visible', timeout: 5000 })
        assert.ok((await seasonsSection.locator('img').count()) > 0)
        assert.match(
          await seasonsSection.innerText(),
          /\b(2\s*min|02:00|2\s*m)\b/i,
        )
        assert.ok(
          (await seasonsSection
            .locator('[role="progressbar"], .media-progress, progress')
            .count()) > 0,
        )

        const epWatchedBtn = seasonsSection
          .locator('button')
          .filter({
            hasText: anyTextRegex('fr', [
              'Marquer comme vu',
              'Marquer comme non vu',
            ]),
          })
          .first()
        const playedPostsBefore = origin.getRequestCount('/jellyfin/', 'POST')
        await epWatchedBtn.click()
        await page.waitForTimeout(250)
        assert.ok(
          origin.getRequestCount('/jellyfin/', 'POST') > playedPostsBefore,
          'expected Ep 1 Watched toggle to issue PlayedItems POST',
        )

        const epPlayBtn = seasonsSection
          .locator('button, a')
          .filter({ hasText: anyTextRegex('fr', ['Lire', 'Reprendre']) })
          .first()
        await epPlayBtn.click()
        await loc.player.dialog.waitFor({ state: 'visible', timeout: 10000 })
        await waitForVideoReady(page)

        // 6. Player ergonomics: seek step numerals, Audio paired with Subtitles, Switch controls, Chapitres clip & Back chevron, ? shortcuts, ±10s, commit-on-release scrub
        const seekNumerals = await page.evaluate(() =>
          Array.from(document.querySelectorAll('.player-seek-step')).map((el) =>
            (el.textContent ?? '').trim(),
          ),
        )
        assert.ok(
          seekNumerals.length >= 2 &&
            seekNumerals.every((n) => /\b(10|30)\b/.test(n)) &&
            seekNumerals.some((n) => /10/.test(n)),
          `expected both .player-seek-step buttons to expose numerals 10/30, got ${JSON.stringify(seekNumerals)}`,
        )

        await loc.player.subtitlesTrigger.click()
        await loc.player.settingsPanel.waitFor({ state: 'visible' })
        const audioControl = loc.player.settingsPanel
          .locator('label, [role="combobox"], .holly-select-trigger')
          .filter({ hasText: /Audio|Piste audio/i })
          .first()
        assert.ok(
          (await audioControl.count()) > 0,
          'expected Audio track selection paired inside Subtitles panel',
        )
        const primarySubTrigger = loc.player.settingsPanel
          .locator(
            '.holly-select-trigger[aria-label="Langue"], select[aria-label="Langue"]',
          )
          .first()
        await primarySubTrigger.waitFor({ state: 'visible', timeout: 4000 })
        const isNativeSubSelect = await primarySubTrigger.evaluate(
          (el) => el.tagName === 'SELECT',
        )
        if (isNativeSubSelect) {
          const val = await primarySubTrigger.evaluate((el) => {
            const opt = Array.from(el.options).find((o) =>
              /English/i.test(o.textContent || ''),
            )
            return opt ? opt.value : ''
          })
          assert.ok(val, 'expected English option in native Langue <select>')
          await primarySubTrigger.selectOption(val)
        } else {
          await primarySubTrigger.click()
          await loc.select.popup.waitFor({ state: 'visible', timeout: 4000 })
          const englishOpt = loc.select.options
            .filter({ hasText: /English/i })
            .first()
          await englishOpt.waitFor({ state: 'visible', timeout: 4000 })
          await englishOpt.click()
        }

        await loc.player.settingsTrigger.click()
        await loc.player.settingsPanel.waitFor({ state: 'visible' })
        const switchesCount = await loc.player.settingsPanel
          .locator('[role="switch"]')
          .count()
        const rawCheckboxesCount = await loc.player.settingsPanel
          .locator('input[type="checkbox"]')
          .count()
        assert.ok(switchesCount >= 2 && rawCheckboxesCount === 0)

        const chaptersBtn = loc.player.settingsPanel
          .locator('button')
          .filter({ hasText: anyTextRegex('fr', ['Chapitres']) })
          .first()
        await chaptersBtn.click()
        await loc.player.settingsBackButton.waitFor({ state: 'visible' })
        const chapterClip = await page.evaluate(() => {
          const header = document.querySelector('.player-menu header')
          const firstRow = document.querySelector(
            '.player-menu button:not(header button), .player-menu li',
          )
          if (!header || !firstRow) return { ok: false }
          return {
            ok:
              firstRow.getBoundingClientRect().top >=
              header.getBoundingClientRect().bottom - 1,
          }
        })
        assert.equal(chapterClip.ok, true)
        await loc.player.settingsBackButton.click()
        await loc.player.settingsCloseButton.click()

        await page.evaluate(() => {
          const video = document.querySelector('video.player-video')
          video?.pause()
          if (video) video.currentTime = 30
        })

        await loc.player.video.focus()
        await page.keyboard.press('?')
        await loc.player.shortcutOverlay.waitFor({
          state: 'visible',
          timeout: 4000,
        })
        await page.keyboard.press('Escape')

        await loc.player.video.focus()
        await page.keyboard.press('ArrowRight')
        await page.waitForTimeout(150)
        const afterRight = await page.evaluate(
          () => document.querySelector('video.player-video')?.currentTime ?? 0,
        )
        assert.ok(afterRight >= 38 && afterRight <= 42)

        await page.keyboard.press('ArrowLeft')
        await page.waitForTimeout(150)
        const afterLeft = await page.evaluate(
          () => document.querySelector('video.player-video')?.currentTime ?? 0,
        )
        assert.ok(afterLeft >= 28 && afterLeft <= 32)

        const tBox = await loc.player.timeline.boundingBox()
        assert.ok(tBox)
        const timeBeforeDrag = await page.evaluate(
          () => document.querySelector('video.player-video')?.currentTime ?? 0,
        )
        await page.mouse.move(
          tBox.x + tBox.width * 0.25,
          tBox.y + tBox.height / 2,
        )
        await page.mouse.down()
        await page.mouse.move(
          tBox.x + tBox.width * 0.75,
          tBox.y + tBox.height / 2,
          { steps: 5 },
        )
        await page.waitForTimeout(120)
        const midDragTime = await page.evaluate(
          () => document.querySelector('video.player-video')?.currentTime ?? 0,
        )
        assert.ok(
          Math.abs(midDragTime - timeBeforeDrag) < 3,
          `commit-on-release scrub drifted mid-drag: ${timeBeforeDrag} -> ${midDragTime}`,
        )
        await page.mouse.up()

        assertCleanRuntime(ctx, 'T3-02', { checkConsole: true })
      },
    )
  })

  test('[M3][P0-09][P1-03][P1-14] T3-03: Combobox Escape Propagation + Focus Containment + Player Shortcuts Scoping', async () => {
    await runWithOrigin(
      browser,
      {
        origin: {},
        context: {
          preset: 'desktop',
          locale: 'fr',
          session: MEMBER_SESSION,
          language: 'fr',
          skipIntro: true,
        },
      },
      async ({ origin, ctx, page, loc }) => {
        // 1 & 2. MediaDetails searchable Combobox Escape propagation
        await page.goto(`${origin.baseUrl}/app?media=${SIGNAL_ID}`, {
          waitUntil: 'domcontentloaded',
        })
        await loc.mediaDetails.dialog.waitFor({
          state: 'visible',
          timeout: 8000,
        })

        await openMediaDetailsRegionSelect(page, loc)
        assert.ok(
          (await page.locator('.holly-select-searchable').count()) > 0,
          'expected region selector to open as .holly-select-searchable Combobox',
        )
        await loc.select.searchInput.waitFor({ state: 'visible' })
        await page.keyboard.press('Escape')
        await page.waitForTimeout(180)

        assert.equal(await loc.select.popup.count(), 0)
        assert.equal(await loc.mediaDetails.dialog.isVisible(), true)
        const focusedRegionTriggerFromInput = await page.evaluate(() =>
          Boolean(
            document.activeElement?.closest('#detail-providers') &&
            document.activeElement?.classList.contains('holly-select-trigger'),
          ),
        )
        assert.equal(focusedRegionTriggerFromInput, true)

        await openMediaDetailsRegionSelect(page, loc)
        await loc.mediaDetails.providerRegionSelect.first().focus()
        await page.keyboard.press('Escape')
        await page.waitForTimeout(180)

        assert.equal(await loc.select.popup.count(), 0)
        assert.equal(await loc.mediaDetails.dialog.isVisible(), true)

        await page.keyboard.press('Escape')
        await loc.mediaDetails.dialog.waitFor({
          state: 'hidden',
          timeout: 4000,
        })

        // 3–6. PlaybackPlayer shortcuts, ARIA, focus traps, Quality Combobox Escape, SubtitleOffset trap
        await page.goto(`${origin.baseUrl}/app?play=${SIGNAL_ID}&paused=1`, {
          waitUntil: 'domcontentloaded',
        })
        await loc.player.dialog.waitFor({ state: 'visible', timeout: 10000 })
        await waitForVideoReady(page)

        const ariaCheck = await page.evaluate(() => {
          const btn = document.querySelector('[data-subtitles-trigger]')
          const rolelessSpans = Array.from(
            document.querySelectorAll('span[aria-label]:not([role])'),
          ).filter((el) => getComputedStyle(el).display !== 'none').length
          return {
            pressed: btn?.getAttribute('aria-pressed') ?? null,
            expanded: btn?.getAttribute('aria-expanded') ?? null,
            rolelessSpans,
          }
        })
        assert.equal(
          Boolean(ariaCheck.pressed !== null && ariaCheck.expanded !== null),
          false,
          'subtitlesTrigger must not combine aria-pressed and aria-expanded',
        )
        assert.equal(
          ariaCheck.rolelessSpans,
          0,
          'expected 0 role-less span[aria-label] elements',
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

        await loc.player.muteButton.focus()
        const beforeFocusedKeys = await capturePlayerState()
        for (const key of ['k', 'j', 'l', 'm', 'f', 'c']) {
          await page.keyboard.press(key)
          await page.waitForTimeout(60)
          const snap = await capturePlayerState()
          assert.equal(snap.paused, beforeFocusedKeys.paused)
          assert.equal(snap.muted, beforeFocusedKeys.muted)
          assert.ok(
            Math.abs(snap.currentTime - beforeFocusedKeys.currentTime) < 0.5,
          )
          assert.equal(snap.fullscreen, beforeFocusedKeys.fullscreen)
          assert.equal(snap.captionsCount, beforeFocusedKeys.captionsCount)
        }

        // 4. Settings Tab trap + Quality Combobox Escape
        await loc.player.settingsTrigger.click()
        await loc.player.settingsPanel.waitFor({ state: 'visible' })
        for (let i = 0; i < 20; i += 1) {
          await page.keyboard.press('Tab')
          const insideMenu = await page.evaluate(() =>
            Boolean(document.activeElement?.closest('.player-menu')),
          )
          assert.equal(
            insideMenu,
            true,
            `Tab escaped .player-menu on step ${i + 1}`,
          )
        }

        const qualityTrigger = loc.player.settingsPanel
          .locator('.holly-select-trigger[aria-label="Qualité"]')
          .or(loc.player.settingsPanel.locator('.holly-select-trigger').first())
          .first()
        await qualityTrigger.click()
        await loc.select.popup.waitFor({ state: 'visible' })
        assert.ok(
          (await page.locator('.holly-select-searchable').count()) > 0,
          'Quality selector must open as .holly-select-searchable',
        )
        await page.keyboard.press('Escape')
        await page.waitForTimeout(180)
        assert.equal(await loc.select.popup.count(), 0)
        assert.equal(await loc.player.settingsPanel.isVisible(), true)
        assert.equal(await loc.player.dialog.isVisible(), true)
        assert.equal(
          await qualityTrigger.evaluate((el) => document.activeElement === el),
          true,
        )

        // 5. Disable single-key shortcuts switch -> Escape returns focus to settingsTrigger -> shortcuts stay disabled on <video>
        const shortcutToggle = loc.player.settingsPanel
          .getByRole('switch', {
            name: /raccourci|single[- ]key|shortcut|快捷键/i,
          })
          .first()
        await shortcutToggle.waitFor({ state: 'visible', timeout: 4000 })
        const toggleInfo = await shortcutToggle.evaluate((el) => ({
          label:
            el.getAttribute('aria-label') ||
            el.closest('label')?.textContent ||
            '',
          checked: el.getAttribute('aria-checked') === 'true',
        }))
        const wantChecked = /désactiver|disable|关闭|禁用/i.test(
          toggleInfo.label,
        )
        if (toggleInfo.checked !== wantChecked) {
          await shortcutToggle.click()
        }

        await page.keyboard.press('Escape')
        await page.waitForTimeout(180)
        assert.equal(
          await page.evaluate(() =>
            Boolean(
              document.activeElement?.matches(
                '[data-player-menu-trigger="settings"]',
              ),
            ),
          ),
          true,
        )

        await loc.player.video.focus()
        const beforeDisabledKeys = await capturePlayerState()
        for (const key of ['k', 'j', 'l', 'm', 'f', 'c']) {
          await page.keyboard.press(key)
          await page.waitForTimeout(60)
          const snap = await capturePlayerState()
          assert.equal(snap.paused, beforeDisabledKeys.paused)
          assert.equal(snap.muted, beforeDisabledKeys.muted)
          assert.ok(
            Math.abs(snap.currentTime - beforeDisabledKeys.currentTime) < 0.5,
          )
          assert.equal(snap.fullscreen, beforeDisabledKeys.fullscreen)
          assert.equal(snap.captionsCount, beforeDisabledKeys.captionsCount)
        }

        // 6. SubtitleOffset focus trap & Escape focus restoration
        await loc.player.subtitlesTrigger.click()
        await loc.player.settingsPanel.waitFor({ state: 'visible' })
        const syncAction = loc.player.settingsPanel
          .locator('.player-sync-action')
          .first()
        await syncAction.waitFor({ state: 'visible', timeout: 4000 })
        await syncAction.click()
        await loc.player.subtitleOffsetPanel.waitFor({ state: 'visible' })

        assert.equal(
          await page.evaluate(() =>
            Boolean(document.activeElement?.closest('.subtitle-sync')),
          ),
          true,
        )
        for (let i = 0; i < 20; i += 1) {
          await page.keyboard.press('Tab')
          const inOffset = await page.evaluate(() =>
            Boolean(document.activeElement?.closest('.subtitle-sync')),
          )
          assert.equal(
            inOffset,
            true,
            `Tab escaped .subtitle-sync on step ${i + 1}`,
          )
        }
        await page.keyboard.press('Escape')
        await loc.player.subtitleOffsetPanel.waitFor({ state: 'hidden' })
        assert.equal(
          await page.evaluate(() =>
            Boolean(
              document.activeElement?.matches(
                '[data-subtitles-trigger], .player-sync-action',
              ),
            ),
          ),
          true,
        )
        assertCleanRuntime(ctx, 'T3-03', { checkConsole: true })
      },
    )
  })

  test('[M3][P0-05][P1-05][P2-01] T3-04: Landing LightRays Lifecycle + Auth Error Input Preservation + /admin Return URL + Clean CTA', async () => {
    await runWithOrigin(
      browser,
      {
        origin: { googleStartUrl: '/api/auth/google/start' },
        drawSpy: true,
        context: {
          preset: 'desktop',
          locale: 'fr',
          spyWebGL: true,
          language: 'fr',
        },
      },
      async ({ origin, ctx, page, loc }) => {
        await page.goto(`${origin.baseUrl}/`, { waitUntil: 'networkidle' })
        await loc.landing.root.waitFor({ state: 'visible', timeout: 8000 })
        await page.locator('.light-rays__canvas').waitFor({ state: 'visible' })

        const initialSpy = await getWebGLSpyState(page)
        assert.equal(initialSpy.contexts.length, 1)
        assert.equal(initialSpy.contexts[0].contextType, 'webgl2')
        assert.equal(initialSpy.contexts[0].powerPreference, 'low-power')

        const ctaClean = await page.evaluate(() => {
          const cta = document.querySelector('.cinema-cta')
          return {
            inStarBorder: Boolean(
              cta?.closest('.landing-action-border, .rb-star-border'),
            ),
            hasMagnet: Boolean(
              cta?.closest('.rb-magnet') || cta?.querySelector('.rb-magnet'),
            ),
            hasArrowSvg: Boolean(
              cta?.querySelector('svg.lucide-arrow-up-right'),
            ),
          }
        })
        assert.deepEqual(ctaClean, {
          inStarBorder: false,
          hasMagnet: false,
          hasArrowSvg: false,
        })

        await page.evaluate(() => {
          window.__e2eCanvasNode = document.querySelector('.light-rays__canvas')
        })

        // 2. Open AuthDialog -> LightRays paused without unmount, no StarBorder/SpotlightCard
        await loc.landing.signInButton.click()
        await loc.landing.authDialog.waitFor({ state: 'visible' })
        await page.waitForTimeout(180)

        const authClutter = await page.evaluate(() => ({
          starBorder: document.querySelectorAll('.auth-dialog .rb-star-border')
            .length,
          spotlight: document.querySelectorAll(
            '.auth-dialog .rb-spotlight-card',
          ).length,
          sameCanvas:
            document.querySelector('.light-rays__canvas') ===
            window.__e2eCanvasNode,
        }))
        assert.equal(authClutter.starBorder, 0)
        assert.equal(authClutter.spotlight, 0)
        assert.equal(authClutter.sameCanvas, true)

        const modalSpy = await getWebGLSpyState(page)
        assert.equal(modalSpy.loseContextCalls, 0)
        assert.equal(modalSpy.activeCount, 1)

        const drawsStart = await page.evaluate(() => window.__e2eDrawCalls)
        await page.waitForTimeout(260)
        const drawsEnd = await page.evaluate(() => window.__e2eDrawCalls)
        assert.equal(
          drawsEnd - drawsStart,
          0,
          'LightRays must pause drawing while AuthDialog is open',
        )

        // 3. Submit pending credentials -> notice appears, inputs preserved
        origin.setAuthMode('pending')
        await loc.login.usernameInput.fill('claire_attente')
        await loc.login.passwordInput.fill('WrongPass123!')
        await loc.login.submitButton.click()
        await loc.login.error
          .or(loc.login.notice)
          .first()
          .waitFor({ state: 'visible', timeout: 6000 })
        assert.equal(
          await loc.login.usernameInput.inputValue(),
          'claire_attente',
        )
        assert.equal(
          await loc.login.passwordInput.inputValue(),
          'WrongPass123!',
        )

        // 4. Close AuthDialog -> LightRays resumes drawing on same canvas
        await loc.landing.closeAuthDialog.click()
        await loc.landing.authDialog.waitFor({ state: 'hidden', timeout: 4000 })
        const drawsAfterCloseStart = await page.evaluate(
          () => window.__e2eDrawCalls,
        )
        await page.waitForTimeout(260)
        const drawsAfterCloseEnd = await page.evaluate(
          () => window.__e2eDrawCalls,
        )
        assert.ok(
          drawsAfterCloseEnd > drawsAfterCloseStart,
          'LightRays must resume drawing after AuthDialog closes',
        )
        assert.equal(
          await page.evaluate(
            () =>
              document.querySelector('.light-rays__canvas') ===
              window.__e2eCanvasNode,
          ),
          true,
        )

        // 5. Unauthenticated /admin -> Google entry -> rememberAppReturn preserves /admin
        origin.setAuthMode('valid')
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
        const preservedReturn = await page.evaluate(() =>
          window.sessionStorage.getItem('hollyfilms-auth-return'),
        )
        assert.ok(
          preservedReturn?.startsWith('/admin'),
          `expected /admin return URL preserved, got url=${page.url()} stored=${preservedReturn}`,
        )

        // 6. Log in as membre on / -> transitions to /app -> LightRays calls loseContext, clean Home CTAs
        await page.goto(`${origin.baseUrl}/`, { waitUntil: 'networkidle' })
        await loc.landing.signInButton.click()
        await loc.landing.authDialog.waitFor({ state: 'visible' })
        await loc.login.usernameInput.fill('membre')
        await loc.login.passwordInput.fill('Password123!')
        await loc.login.submitButton.click()

        await waitHomeSettled(page, loc)
        await page.waitForTimeout(200)

        const unmountSpy = await getWebGLSpyState(page)
        assert.ok(
          unmountSpy.loseContextCalls >= 1,
          `expected WEBGL_lose_context.loseContext() on unmount, got ${unmountSpy.loseContextCalls}`,
        )
        assert.equal(unmountSpy.activeCount, 0)

        const homeClean = await page.evaluate(() => ({
          carouselMagnet: document.querySelectorAll('.home-carousel .rb-magnet')
            .length,
          carouselStarBorder: document.querySelectorAll(
            '.home-carousel .rb-star-border',
          ).length,
          stardust: document.querySelectorAll('.catalogue-stardust').length,
        }))
        assert.deepEqual(homeClean, {
          carouselMagnet: 0,
          carouselStarBorder: 0,
          stardust: 0,
        })
        assertCleanRuntime(ctx, 'T3-04')
      },
    )
  })

  test('[M3][P0-06][P0-08][P0-10][P1-12][P2-02] T3-05: First-Session Intro + Deferred Shelves + ArtworkPreview Hover/Focus Separation', async () => {
    await runWithOrigin(
      browser,
      {
        origin: {},
        context: {
          preset: 'desktop',
          locale: 'fr',
          session: MEMBER_SESSION,
          skipIntro: false,
          reducedMotion: 'no-preference',
          trackLongTasks: true,
        },
      },
      async ({ origin, ctx, page, loc }) => {
        await page.addInitScript(() => {
          const timeline = (window.__e2eIntroTimeline = {
            sawIntro: false,
            revealedBeforeIntroEnded: false,
          })
          const observer = new MutationObserver(() => {
            const intro = document.querySelector('.home-intro')
            const aperture = document.querySelector('.home-aperture')
            if (intro) timeline.sawIntro = true
            const heroStage = document.querySelector('[data-hero-stage]')
            if (
              heroStage &&
              getComputedStyle(heroStage).opacity === '1' &&
              intro &&
              aperture &&
              parseFloat(getComputedStyle(aperture).opacity) > 0.2
            ) {
              timeline.revealedBeforeIntroEnded = true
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
        await waitHomeSettled(page, loc)

        // 3. Deferred mounting & opening long task budget
        const openingState = await measureIntroMountState(page)
        assert.ok(
          openingState.mountedCards <= 10,
          `expected mountedCards <= 10 at opening, got ${openingState.mountedCards}`,
        )
        assert.ok(
          openingState.longestTaskMs < 100,
          `expected opening longest task < 100ms, got ${openingState.longestTaskMs}ms`,
        )

        await page.waitForTimeout(1000)

        // 2. First-session intro choreography & sessionStorage gate
        const introTimeline = await page.evaluate(
          () => window.__e2eIntroTimeline,
        )
        assert.equal(introTimeline.sawIntro, true)
        assert.equal(introTimeline.revealedBeforeIntroEnded, false)
        assert.equal(
          await page.evaluate(() =>
            Object.keys(window.sessionStorage).some((k) =>
              k.toLowerCase().includes('intro'),
            ),
          ),
          true,
        )

        // 4. Zero backgroundPosition animations & zero active .catalogue-stardust
        const motionAudit = await page.evaluate(() => {
          const bgPosAnims = document
            .getAnimations({ subtree: true })
            .filter((anim) => {
              const kfs =
                anim.effect && typeof anim.effect.getKeyframes === 'function'
                  ? anim.effect.getKeyframes()
                  : []
              return kfs.some((kf) => 'backgroundPosition' in kf)
            }).length
          const stardust = Array.from(
            document.querySelectorAll('.catalogue-stardust, .catalogue-ribbon'),
          ).filter((el) => {
            const st = getComputedStyle(el)
            return st.display !== 'none' && st.visibility !== 'hidden'
          }).length
          return { bgPosAnims, stardust }
        })
        assert.equal(motionAudit.bgPosAnims, 0)
        assert.equal(motionAudit.stardust, 0)

        // 5. Tab across 5 Home cards -> no auto-expand on :focus-visible, compact Tab traversal, aria-hidden="true" on .artwork-preview-open
        await page.mouse.move(0, 0)
        const firstCard = loc.home.mediaTileTriggers.first()
        await firstCard.scrollIntoViewIfNeeded()
        await firstCard.focus()
        await page.waitForTimeout(200)
        assert.equal(await loc.home.artworkPreviewPanel.count(), 0)

        const visitedIds = new Set()
        const initialId = await firstCard.evaluate(
          (el) =>
            el.closest('[data-media-id]')?.getAttribute('data-media-id') ?? '',
        )
        if (initialId) visitedIds.add(initialId)

        let tabCount = 0
        while (tabCount < 14 && visitedIds.size < 5) {
          await page.keyboard.press('Tab')
          tabCount += 1
          await page.waitForTimeout(60)
          assert.equal(await loc.home.artworkPreviewPanel.count(), 0)
          const id = await page.evaluate(
            () =>
              document.activeElement
                ?.closest('[data-media-id]')
                ?.getAttribute('data-media-id') ?? null,
          )
          if (id) visitedIds.add(id)
        }
        assert.ok(
          visitedIds.size >= 4,
          `expected compact Tab traversal across >= 4 cards in <= 14 Tabs, visited ${visitedIds.size}`,
        )
        const previewOpenAttrs = await page.evaluate(() =>
          Array.from(document.querySelectorAll('.artwork-preview-open')).map(
            (el) => el.getAttribute('aria-hidden'),
          ),
        )
        for (const attr of previewOpenAttrs) {
          assert.equal(attr, 'true')
        }

        // 6. Mouse hover dwell (~450ms) and immediate video stop on retraction
        await firstCard.scrollIntoViewIfNeeded()
        const box = await firstCard.boundingBox()
        assert.ok(box)
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
        await page.waitForTimeout(250)
        assert.equal(
          await loc.home.artworkPreviewPanel.count(),
          0,
          'ArtworkPreview must not open before ~450ms hover dwell',
        )
        await page.waitForTimeout(350)
        await loc.home.artworkPreviewPanel.waitFor({
          state: 'visible',
          timeout: 3000,
        })
        await page.mouse.move(0, 0)
        await page.waitForTimeout(60)
        const playingAfterRetract = await page.evaluate(() => {
          const video = document.querySelector('.artwork-preview-panel video')
          return Boolean(video && !video.paused)
        })
        assert.equal(
          playingAfterRetract,
          false,
          'ArtworkPreview video must pause immediately on retraction',
        )

        // 7. Scroll 75% -> deferred shelves hydrate; SPA to /profile & back -> .home-intro does NOT replay
        await page.evaluate(() =>
          window.scrollTo(0, document.body.scrollHeight * 0.75),
        )
        await page.waitForTimeout(450)
        const afterScroll = await measureIntroMountState(page)
        assert.ok(
          afterScroll.mountedCards > openingState.mountedCards,
          `expected deferred shelves to mount cards on scroll (${openingState.mountedCards} -> ${afterScroll.mountedCards})`,
        )

        await page.evaluate(() => {
          window.__e2eIntroTimeline.sawIntro = false
        })
        await loc.memberShell.accountMenuTrigger.click()
        await loc.memberShell.accountMenuPanel.waitFor({ state: 'visible' })
        await loc.memberShell.profileLink.click()
        await loc.profile.root.waitFor({ state: 'visible', timeout: 6000 })

        const backToApp = page
          .locator(
            '.member-shell-back, [data-shell-back], header a[href="/app"]',
          )
          .first()
        await backToApp.click()
        await waitHomeSettled(page, loc)
        await page.waitForTimeout(300)
        assert.equal(
          await page.evaluate(() => window.__e2eIntroTimeline.sawIntro),
          false,
          'returning to /app via SPA in same session must not replay .home-intro',
        )
        assertCleanRuntime(ctx, 'T3-05', { checkConsole: true })
      },
    )
  })

  test('[M3][P0-07][P1-13][P3-03] T3-06: Light Profile + Reduced Motion + AAA Contrast + PerformanceDebug Scope', async () => {
    await runWithOrigin(
      browser,
      {
        origin: {},
        context: (origin) => ({
          preset: 'desktop',
          locale: 'fr',
          session: ADMIN_SESSION,
          language: 'fr',
          performanceProfile: {
            userId: ADMIN_ID,
            baseUrl: origin.baseUrl,
            profile: 'light',
          },
          reducedMotion: 'reduce',
          skipIntro: true,
          spyWebGL: true,
        }),
      },
      async ({ origin, ctx, page, loc }) => {
        // 1. Landing in light + reduced-motion
        await page.goto(`${origin.baseUrl}/`, { waitUntil: 'networkidle' })
        await loc.landing.root.waitFor({ state: 'visible', timeout: 8000 })
        assert.equal(
          await page.evaluate(
            () => document.documentElement.dataset.performance,
          ),
          'light',
        )
        assert.equal(await loc.landing.root.getAttribute('data-still'), 'true')
        const landingLight = await checkLightModeAnimations(page)
        assert.equal(
          landingLight.ok,
          true,
          `Landing light mode failed: ${JSON.stringify(landingLight)}`,
        )

        // 2. Home + AccountMenu + MediaDetails in light mode
        await page.goto(`${origin.baseUrl}/app`, { waitUntil: 'networkidle' })
        await waitHomeSettled(page, loc)
        await page.evaluate(() => window.scrollTo(0, 320))
        await page.waitForTimeout(150)
        await loc.memberShell.accountMenuTrigger.click()
        await loc.memberShell.accountMenuPanel.waitFor({ state: 'visible' })
        const homeLight = await checkLightModeAnimations(page)
        assert.equal(
          homeLight.ok,
          true,
          `Home light mode failed: ${JSON.stringify(homeLight)}`,
        )
        await page.keyboard.press('Escape')

        await page.evaluate(() => window.scrollTo(0, 0))
        await loc.home.carouselOpenDetails.click()
        await loc.mediaDetails.dialog.waitFor({ state: 'visible' })
        await page.waitForTimeout(200)
        const detailsLight = await checkLightModeAnimations(page)
        assert.equal(
          detailsLight.ok,
          true,
          `MediaDetails light mode failed: ${JSON.stringify(detailsLight)}`,
        )
        assert.equal(
          await page.evaluate(() => document.querySelectorAll('i').length),
          0,
          'expected 0 decorative <i> tags in MediaDetails',
        )
        await loc.mediaDetails.closeButton.click()

        // 3. /profile AAA contrast & 0 <i> tags
        await page.goto(`${origin.baseUrl}/profile`, {
          waitUntil: 'networkidle',
        })
        await loc.profile.root.waitFor({ state: 'visible', timeout: 8000 })
        const mutedHex = await page.evaluate(() =>
          getComputedStyle(document.documentElement)
            .getPropertyValue('--hf-text-muted')
            .trim()
            .toLowerCase(),
        )
        assert.equal(mutedHex, '#a4b6cb')
        const contrast = await checkContrastRatios(page, {
          minNormal: 4.5,
          minLarge: 3.0,
        })
        assert.equal(
          contrast.ok,
          true,
          `Profile AAA contrast failed: ${JSON.stringify(contrast.violations)}`,
        )
        assert.equal(
          await page.evaluate(() => document.querySelectorAll('i').length),
          0,
        )

        // 4. Open PerformanceDebug -> .sr-only FPS summary & honors light mode
        await loc.performance.launchButton.waitFor({ state: 'visible' })
        await loc.performance.launchButton.click()
        await loc.performance.dialog.waitFor({ state: 'visible' })
        const fpsSummary = (
          await loc.performance.graphSummary.first().textContent()
        )?.trim()
        assert.ok(
          fpsSummary && /fps/i.test(fpsSummary),
          `expected .performance-graph .sr-only FPS summary, got "${fpsSummary}"`,
        )
        const perfPanelLight = await checkLightModeAnimations(page)
        assert.equal(
          perfPanelLight.ok,
          true,
          `PerformanceDebug light mode failed: ${JSON.stringify(perfPanelLight)}`,
        )
        await loc.performance.closeButton.click()
        await loc.performance.dialog.waitFor({ state: 'hidden' })

        // 5. Switch to Cinema + dynamic reducedMotion toggling without reload
        const stamp = await installNavStamp(page)
        await loc.profile.performanceRadio('cinema').click()
        await page.emulateMedia({ reducedMotion: 'no-preference' })
        await page.waitForTimeout(150)
        assert.equal(
          await page.evaluate(
            () => document.documentElement.dataset.performance,
          ),
          'cinema',
        )
        assert.equal(await getNavStamp(page), stamp)

        await page.emulateMedia({ reducedMotion: 'reduce' })
        await page.waitForTimeout(200)
        assert.equal(await getNavStamp(page), stamp)
        assert.equal(
          await page.evaluate(
            () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
          ),
          true,
        )
        const runningAnimsInReduced = await page.evaluate(
          () =>
            document
              .getAnimations({ subtree: true })
              .filter((a) => a.playState === 'running').length,
        )
        assert.equal(
          runningAnimsInReduced,
          0,
          `expected 0 running animations when reducedMotion switches to reduce dynamically, got ${runningAnimsInReduced}`,
        )
        assertCleanRuntime(ctx, 'T3-06', { checkConsole: true })
      },
    )
  })

  test('[M4][P0-11][P1-01][P1-15][P2-03][P2-06] T3-07: Mobile 390px/320px + Forced-Colors + Reduced-Transparency + Touch Player', async () => {
    // Pass A: 390x844 mobile touch + forcedColors: 'active' + reducedTransparency: 'reduce'
    await runWithOrigin(
      browser,
      {
        origin: {},
        context: {
          preset: 'mobile',
          locale: 'fr',
          forcedColors: 'active',
          reducedTransparency: 'reduce',
          language: 'fr',
          skipIntro: true,
        },
      },
      async ({ origin, ctx, page, loc }) => {
        await page.goto(`${origin.baseUrl}/`, { waitUntil: 'domcontentloaded' })
        await loc.landing.createAccountButton.waitFor({
          state: 'visible',
          timeout: 10000,
        })
        assert.equal((await checkOverflow(page, 0)).ok, true)

        const ctaPaint = await inspectVisiblePaint(page, '.cinema-cta')
        assert.ok(ctaPaint.length >= 1 && ctaPaint[0].hasStroke)
        const glassControlPaint = await inspectVisiblePaint(
          page,
          '.glass-control',
        )
        assert.ok(glassControlPaint.length >= 1)
        for (const item of glassControlPaint) {
          assert.equal(item.backdropFilter, 'none')
        }

        // Seed session and check mobile Home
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
        await loc.home.carouselDots
          .first()
          .waitFor({ state: 'visible', timeout: 8000 })

        const topbarBox = await loc.memberShell.topbar.boundingBox()
        assert.ok(topbarBox && topbarBox.height <= 140)
        const dotCount = await loc.home.carouselDots.count()
        assert.ok(dotCount >= 2 && dotCount <= 8)
        for (let i = 0; i < dotCount; i += 1) {
          const dBox = await loc.home.carouselDots.nth(i).boundingBox()
          assert.ok(dBox && dBox.width >= 24 && dBox.height >= 24)
        }
        const dotPaint = await inspectVisiblePaint(page, '.hero-dots button')
        assert.ok(dotPaint.length >= 2)
        for (const dot of dotPaint) {
          assert.ok(dot.hasStroke || dot.hasFill)
        }
        const homeTouch = await checkTouchTargets(page, {
          scopeSelector: '.home-topbar',
          minSize: 44,
        })
        assert.equal(
          homeTouch.ok,
          true,
          `Mobile .home-topbar touch violations: ${JSON.stringify(homeTouch.violations)}`,
        )
        const landmarks = await checkLandmarksAndHeadings(page)
        assert.equal(
          landmarks.ok,
          true,
          `Mobile Home landmarks failed: ${JSON.stringify(landmarks)}`,
        )

        // Open mobile touch PlaybackPlayer under forced-colors + reduced-transparency
        await page.goto(`${origin.baseUrl}/app?play=${SIGNAL_ID}&t=10`, {
          waitUntil: 'domcontentloaded',
        })
        await loc.player.controls.waitFor({ state: 'visible', timeout: 10000 })
        await waitForVideoReady(page)

        for (const selector of [
          '.player-timeline-track',
          '.player-elapsed',
          '.player-playhead',
        ]) {
          const items = await inspectVisiblePaint(page, selector)
          assert.ok(items.length >= 1, `expected ${selector}`)
          assert.ok(items.some((entry) => entry.hasFill || entry.hasStroke))
        }

        const controlsPaint = await inspectVisiblePaint(
          page,
          '.player-controls',
        )
        assert.ok(controlsPaint.length >= 1)
        assert.equal(controlsPaint[0].backdropFilter, 'none')

        const playerTouch = await checkTouchTargets(page, {
          scopeSelector: '.player-controls',
          minSize: 44,
        })
        assert.equal(
          playerTouch.ok,
          true,
          `Mobile player touch violations: ${JSON.stringify(playerTouch.violations)}`,
        )

        // Mobile touch ergonomics: start video, tap toggles HUD without pause, touch Mute reveals slider, timeline >= 44px, double-tap right edge seeks
        const bigPlay = page.locator('.player-big-play')
        if (await bigPlay.isVisible().catch(() => false)) {
          await bigPlay.click()
        } else {
          await loc.player.playToggle.click()
        }
        await page.waitForFunction(
          () => document.querySelector('video.player-video')?.paused === false,
          undefined,
          { timeout: 6000 },
        )

        const timelineHeight = await page.evaluate(() => {
          const el =
            document.querySelector('.player-timeline') ??
            document.querySelector('.player-controls input[type="range"]')
          return el ? el.getBoundingClientRect().height : 0
        })
        assert.ok(timelineHeight >= 44)

        const layer = page.locator('.player-controls-layer')
        const beforeVisible = await layer.getAttribute('data-visible')
        const videoBox = await loc.player.video.boundingBox()
        assert.ok(videoBox)
        await page.touchscreen.tap(
          videoBox.x + videoBox.width * 0.5,
          videoBox.y + videoBox.height * 0.4,
        )
        await page.waitForTimeout(180)
        assert.equal(
          await page.evaluate(
            () => document.querySelector('video.player-video')?.paused,
          ),
          false,
        )
        assert.notEqual(await layer.getAttribute('data-visible'), beforeVisible)
        if ((await layer.getAttribute('data-visible')) === 'false') {
          await page.touchscreen.tap(
            videoBox.x + videoBox.width * 0.5,
            videoBox.y + videoBox.height * 0.4,
          )
          await page.waitForTimeout(180)
        }

        const muteBox = await loc.player.muteButton.boundingBox()
        assert.ok(muteBox)
        await page.touchscreen.tap(
          muteBox.x + muteBox.width / 2,
          muteBox.y + muteBox.height / 2,
        )
        await page.waitForTimeout(150)
        const volState = await page.evaluate(() => {
          const v = document.querySelector('video.player-video')
          const s = document.querySelector(
            '.player-volume-control input[type="range"]',
          )
          const r = s?.getBoundingClientRect()
          return {
            muted: Boolean(v?.muted),
            sliderVisible: Boolean(r && r.width > 0 && r.height > 0),
          }
        })
        assert.equal(volState.sliderVisible, true)
        assert.equal(volState.muted, false)

        const volumeMeterPaint = await inspectVisiblePaint(
          page,
          '.player-volume-meter [data-lit="true"]',
        )
        assert.ok(
          volumeMeterPaint.length >= 1,
          'expected .player-volume-meter [data-lit="true"] after touch Mute reveals slider',
        )
        assert.ok(
          volumeMeterPaint.some((entry) => entry.hasFill || entry.hasStroke),
          'forced-colors volume meter must render visible fill or stroke',
        )

        const timeBeforeTap = await page.evaluate(
          () => document.querySelector('video.player-video')?.currentTime ?? 0,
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
        const timeAfterTap = await page.evaluate(
          () => document.querySelector('video.player-video')?.currentTime ?? 0,
        )
        assert.ok(
          timeAfterTap > timeBeforeTap + 4,
          `double-tap right edge should seek forward (${timeBeforeTap} -> ${timeAfterTap})`,
        )

        assertCleanRuntime(ctx, 'T3-07-PassA', { checkConsole: true })
      },
    )

    // Pass B: 320x568 narrow + reducedTransparency: 'reduce' (without forcedColors) -> alpha >= 0.94 & non-text contrast
    await runWithOrigin(
      browser,
      {
        origin: {},
        context: {
          preset: 'narrow',
          locale: 'fr',
          reducedTransparency: 'reduce',
          language: 'fr',
          skipIntro: true,
        },
      },
      async ({ origin, ctx, page, loc }) => {
        const assertOpaqueSurface = async (selector, label) => {
          const matches = await inspectReducedTransparencySurface(
            page,
            selector,
          )
          assert.ok(matches.length >= 1, `expected ${label} (${selector})`)
          for (const m of matches) {
            assert.equal(m.backdropFilter, 'none', `${label} blur must be none`)
            assert.ok(
              m.alpha >= 0.94,
              `${label} alpha must be >= 0.94, got ${m.alpha} (${m.backgroundColor})`,
            )
          }
        }

        await page.goto(`${origin.baseUrl}/`, { waitUntil: 'domcontentloaded' })
        await loc.landing.createAccountButton.waitFor({
          state: 'visible',
          timeout: 10000,
        })
        assert.equal((await checkOverflow(page, 0)).ok, true)
        await assertOpaqueSurface('.glass-control', 'Landing .glass-control')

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
        await page
          .locator('.home-carousel .hero-glass')
          .first()
          .waitFor({ state: 'visible', timeout: 8000 })
        assert.equal((await checkOverflow(page, 0)).ok, true)
        await assertOpaqueSurface('.hero-glass', 'Home .hero-glass')
        const homeNtc = await checkNonTextContrast(page)
        assert.equal(
          homeNtc.ok,
          true,
          `Home non-text contrast failed: ${JSON.stringify(homeNtc.violations)}`,
        )

        await page.goto(`${origin.baseUrl}/app?media=${SIGNAL_ID}`, {
          waitUntil: 'domcontentloaded',
        })
        await loc.mediaDetails.dialog.waitFor({
          state: 'visible',
          timeout: 8000,
        })
        assert.equal((await checkOverflow(page, 0)).ok, true)
        await assertOpaqueSurface(
          '.detail-toolbar',
          'MediaDetails .detail-toolbar',
        )

        await page.goto(`${origin.baseUrl}/app?play=${SIGNAL_ID}&paused=1`, {
          waitUntil: 'domcontentloaded',
        })
        await loc.player.controls.waitFor({ state: 'visible', timeout: 10000 })
        assert.equal((await checkOverflow(page, 0)).ok, true)
        await assertOpaqueSurface('.player-controls', 'Player .player-controls')
        const playerNtc = await checkNonTextContrast(page)
        assert.equal(
          playerNtc.ok,
          true,
          `Player non-text contrast failed: ${JSON.stringify(playerNtc.violations)}`,
        )

        assertCleanRuntime(ctx, 'T3-07-PassB', { checkConsole: true })
      },
    )
  })

  test('[M4][P0-03][P0-12][P1-16][P1-17][P2-07][P3-02] T3-08: Multi-Locale (fr/en/zh-Hans) Editorial Voice + Formatting + SW Push Localization', async () => {
    const localizedTitles = {
      fr: 'Signal',
      en: 'The Signal',
      'zh-Hans': '信号',
    }

    for (const locale of ['fr', 'en', 'zh-Hans']) {
      await runWithOrigin(
        browser,
        {
          origin: { providerOfferMode: 'canonical' },
          context: {
            preset: 'desktop',
            locale,
            language: locale,
            skipIntro: true,
          },
        },
        async ({ origin, ctx, page, loc }) => {
          // 1. Landing + Auth voice & document.title
          await page.goto(`${origin.baseUrl}/`, { waitUntil: 'networkidle' })
          await loc.landing.root.waitFor({ state: 'visible', timeout: 8000 })
          const landingTitle = await page.title()
          assert.ok(landingTitle.includes('HollyFilms'))

          for (const line of await collectVisibleTextLines(page)) {
            if (locale === 'fr') {
              assertFormalFrenchVous(line, 'Landing FR')
              assertFrenchSpacing(line, 'Landing FR spacing')
            } else if (locale === 'en') {
              assertUsEnglish(line, 'Landing EN')
            } else {
              assertZhTerminology(line, 'Landing ZH')
            }
          }

          await loc.landing.signInButton.click()
          await loc.landing.authDialog.waitFor({ state: 'visible' })
          if (locale === 'fr') {
            const signInText =
              (await loc.landing.authDialog.textContent()) ?? ''
            assert.equal(signInText.includes('Ravi de vous revoir.'), true)
            await loc.login.registerModeButton.click()
            const regText = (await loc.landing.authDialog.textContent()) ?? ''
            assert.equal(regText.includes('Créez votre compte.'), true)
          }

          // Seed member session for authenticated checks
          await page.evaluate((session) => {
            window.localStorage.setItem(
              'hollyfilms.jellyfin.session',
              JSON.stringify(session),
            )
            window.sessionStorage.setItem('hollyfilms.home.intro.seen', '1')
            window.sessionStorage.setItem('hollyfilms.intro.seen', '1')
          }, MEMBER_SESSION)

          // 2. MediaDetails (SIGNAL_ID + ODYSSEY_ID): dynamic document.title, offers, country sort, TMDB notice, decimals/units
          await page.goto(`${origin.baseUrl}/app?media=${SIGNAL_ID}`, {
            waitUntil: 'domcontentloaded',
          })
          await loc.mediaDetails.dialog.waitFor({
            state: 'visible',
            timeout: 10000,
          })
          await page.waitForFunction(
            (expected) => document.title.includes(expected),
            localizedTitles[locale],
          )
          const detailTitle = await page.title()
          assert.ok(
            detailTitle.includes(localizedTitles[locale]) &&
              detailTitle.includes('HollyFilms'),
          )

          await loc.mediaDetails.providersSection.waitFor({ state: 'visible' })
          const offerItems = loc.mediaDetails.providersSection.locator(
            '.detail-provider small',
          )
          await offerItems.first().waitFor({ state: 'visible', timeout: 6000 })
          const offerTexts = await offerItems.allTextContents()
          assert.ok(offerTexts.length > 0)
          for (const offerText of offerTexts) {
            assert.equal(
              /\b(flatrate|free|ads|rent|buy)\b/i.test(offerText),
              false,
              `${locale}: raw canonical offer key leaked: "${offerText}"`,
            )
            if (locale !== 'fr') {
              assert.equal(
                /\b(Abonnement|Location|Achat|Gratuit|Avec publicité)\b/i.test(
                  offerText,
                ),
                false,
                `${locale}: French offer leaked: "${offerText}"`,
              )
            }
          }

          await openMediaDetailsRegionSelect(page, loc)
          const countryLabels = (await loc.select.options.allTextContents())
            .map((label) => label.trim())
            .filter(Boolean)
          assert.ok(countryLabels.length >= 6)
          assert.deepEqual(
            countryLabels,
            [...countryLabels].sort((a, b) => a.localeCompare(b, locale)),
          )
          await page.keyboard.press('Escape')

          const attributionSummary =
            loc.mediaDetails.attribution.locator('summary')
          if ((await attributionSummary.count()) > 0) {
            await attributionSummary.first().click()
          }
          const attrText =
            (await loc.mediaDetails.attribution.textContent()) ?? ''
          assert.ok(attrText.trim().length > 0)
          if (locale === 'fr') {
            assert.equal(
              /This product uses the TMDB API/i.test(attrText),
              false,
              'FR TMDB legal notice must be translated',
            )
            const reviewsText =
              (await loc.mediaDetails.reviewsSection.textContent()) ?? ''
            assert.equal(
              /Écrire une critique|Modifier ma critique|Ta critique|Ton avis/i.test(
                reviewsText,
              ),
              false,
              `FR member reviews must use formal "Votre avis" / "avis" terminology: "${reviewsText.slice(0, 200)}"`,
            )
            const signalDialogText =
              (await loc.mediaDetails.dialog.textContent()) ?? ''
            assert.equal(/8,6/.test(signalDialogText), true)
            assert.equal(/[\u00A0\u202F]%/.test(signalDialogText), true)
          }

          // Close MediaDetails -> restores catalogue title
          await loc.mediaDetails.closeButton.click()
          await loc.mediaDetails.dialog.waitFor({ state: 'hidden' })
          assert.equal(
            (await page.title()).includes(localizedTitles[locale]),
            false,
          )

          // ODYSSEY_ID duration & rating formatting
          await page.goto(`${origin.baseUrl}/app?media=${ODYSSEY_ID}`, {
            waitUntil: 'domcontentloaded',
          })
          await loc.mediaDetails.dialog.waitFor({
            state: 'visible',
            timeout: 8000,
          })
          const odysseyText =
            (await loc.mediaDetails.dialog.textContent()) ?? ''
          if (locale === 'fr') {
            assert.equal(/2\s*h\s*45/.test(odysseyText), true)
          } else if (locale === 'en') {
            assert.equal(/9\.1/.test(odysseyText), true)
            assert.equal(/2h\s*45m|2\s*h\s*45\s*m/i.test(odysseyText), true)
          } else {
            assert.equal(/2\s*小时\s*45/.test(odysseyText), true)
            for (const heading of await collectVisibleHeadings(page)) {
              assert.equal(
                /[\u4e00-\u9fff]\.\s*$/.test(heading.text),
                false,
                `zh-Hans heading has trailing ASCII ".": "${heading.text}"`,
              )
            }
          }
          await loc.mediaDetails.closeButton.click()
          await loc.mediaDetails.dialog.waitFor({ state: 'hidden' })

          // 3. Search 0 results + PlaybackPlayer <kbd> & bitrate units
          if (locale === 'fr') {
            await loc.search.input.click()
            await loc.search.input.fill('zzzznotfoundzzzz')
            await loc.search.resultsSection.waitFor({ state: 'visible' })
            await page.waitForFunction(() => {
              const el = document.querySelector(
                '#home-search-results .home-sort',
              )
              return Boolean(el && /\d/.test(el.textContent || ''))
            })
            assertFrenchZeroSingular(
              (await loc.search.resultCountStatus.textContent()) ?? '',
              'titre',
              'FR SearchResults 0 count',
            )
          }

          await page.goto(`${origin.baseUrl}/app?play=${SIGNAL_ID}&paused=1`, {
            waitUntil: 'domcontentloaded',
          })
          await loc.player.dialog.waitFor({ state: 'visible', timeout: 8000 })
          if (locale === 'fr') {
            await page.keyboard.press('?')
            const kbdTexts = await page
              .locator('dialog.player-shell kbd')
              .allTextContents()
            assert.ok(kbdTexts.length > 0)
            assert.equal(/\bEsc\b/.test(kbdTexts.join(' ')), false)
            await page.keyboard.press('Escape')
          }

          await loc.player.settingsTrigger.click()
          await loc.player.settingsPanel.waitFor({ state: 'visible' })
          await loc.player.settingsPanel
            .locator('button')
            .filter({
              hasText: anyTextRegex(
                locale,
                ['Statistiques'],
                ['Stats', '统计'],
              ),
            })
            .first()
            .click()
          const statsText =
            (await loc.player.settingsPanel
              .locator('.player-stats')
              .textContent()) ?? ''
          if (locale === 'fr') {
            assert.equal(/Mbit\/s/.test(statsText), true)
            assert.equal(/\d+,\d+/.test(statsText), true)
          } else {
            assert.equal(/\bMbps\b/.test(statsText), true)
          }

          assertCleanRuntime(ctx, `T3-08-${locale}`, { checkConsole: true })
        },
      )
    }

    // 4. Notifications + SW Push with navigatorLanguages=['en-US'] and persisted language='zh-Hans'
    await runWithOrigin(
      browser,
      {
        origin: { unreadNotifications: 3 },
        context: {
          preset: 'desktop',
          locale: 'en',
          navigatorLanguages: ['en-US'],
          language: 'zh-Hans',
          session: MEMBER_SESSION,
          skipIntro: true,
          serviceWorkers: 'allow',
        },
      },
      async ({ origin, ctx, page, loc }) => {
        await ctx.context.grantPermissions(['notifications'])
        await ctx.context.route('**/sw.js', async (route) => {
          const res = await route.fetch()
          const body = await res.text()
          const wrapped = `${body}\nconst _origShowNotification = self.registration.showNotification.bind(self.registration)\nself.registration.showNotification = async (title, options) => {\n  await _origShowNotification(title, options)\n  for (const client of await self.clients.matchAll({ type: 'window' })) {\n    client.postMessage({ type: 'TEST_PUSH_DISPLAYED', title, options })\n  }\n}\n`
          await route.fulfill({
            status: res.status(),
            headers: {
              'Content-Type': 'text/javascript; charset=utf-8',
              'Cache-Control': 'no-cache',
            },
            body: wrapped,
          })
        })

        const cdp = await ctx.context.newCDPSession(page)
        let registrationId
        cdp.on(
          'ServiceWorker.workerRegistrationUpdated',
          ({ registrations }) => {
            registrationId =
              registrations.find(
                (item) => item.scopeURL === `${origin.baseUrl}/`,
              )?.registrationId ?? registrationId
          },
        )
        await cdp.send('ServiceWorker.enable')

        await page.goto(`${origin.baseUrl}/notifications`, {
          waitUntil: 'domcontentloaded',
        })
        await loc.notifications.root.waitFor({
          state: 'visible',
          timeout: 8000,
        })
        await loc.notifications.items
          .first()
          .waitFor({ state: 'visible', timeout: 8000 })
        const itemsText = await loc.notifications.items.allTextContents()
        assert.ok(itemsText.length > 0)
        for (const text of itemsText) {
          assert.equal(/[\u4e00-\u9fff]/.test(text), true)
          assert.equal(
            /Votre demande pour|Les sous-titres français|Votre compte membre/i.test(
              text,
            ),
            false,
          )
        }

        await page.evaluate(async () => {
          await navigator.serviceWorker.register('/sw.js')
          await navigator.serviceWorker.ready
          navigator.serviceWorker.addEventListener('message', (event) => {
            if (event.data?.type === 'TEST_PUSH_DISPLAYED') {
              window.__e2eLastPush = event.data
            }
          })
        })
        await page.waitForFunction(
          () => Boolean(navigator.serviceWorker.controller),
          undefined,
          { timeout: 10000 },
        )
        assert.ok(registrationId, 'expected SW registrationId for push test')

        await cdp.send('ServiceWorker.deliverPushMessage', {
          origin: origin.baseUrl,
          registrationId,
          data: JSON.stringify({
            title: 'Demande de média approuvée',
            body: 'Ouvre tes demandes pour consulter la mise à jour.',
            tag: 't3-08-sw-locale',
            id: '10000000-0000-4000-8000-000000000001',
            userId: MEMBER_ID,
            url: '/requests',
          }),
        })
        await page.waitForFunction(
          () => Boolean(window.__e2eLastPush),
          undefined,
          { timeout: 10000 },
        )
        const pushPayload = await page.evaluate(() => window.__e2eLastPush)
        assert.equal(
          /[\u4e00-\u9fff]/.test(pushPayload.title) &&
            /[\u4e00-\u9fff]/.test(pushPayload.options?.body ?? ''),
          true,
          `SW push must localize to zh-Hans, got title="${pushPayload.title}" body="${pushPayload.options?.body}"`,
        )
        await cdp.detach().catch(() => {})
        assertCleanRuntime(ctx, 'T3-08-SW', { checkConsole: true })
      },
    )
  })

  test('[M2][P1-07][P1-10] T3-09: Seerr TV Season Picker + RequestsPage + Admin Safety Guards & Shared Primitives', async () => {
    const origin = await waitForDistReady({})
    try {
      // 1. Member Seerr TV season request + /requests
      const memberCtx = await openAppContext(browser, {
        preset: 'desktop',
        locale: 'fr',
        session: MEMBER_SESSION,
        language: 'fr',
        skipIntro: true,
      })
      try {
        const { page } = memberCtx
        const loc = createLocators(page, 'fr')

        await page.goto(`${origin.baseUrl}/app`, {
          waitUntil: 'domcontentloaded',
        })
        await waitHomeSettled(page, loc)

        await loc.search.input.click()
        await loc.search.input.fill('Veilleurs')
        await loc.search.discoverySection.waitFor({
          state: 'visible',
          timeout: 8000,
        })
        const reqBtn = loc.search.discoveryRequestButtons.first()
        if (!(await reqBtn.isVisible().catch(() => false))) {
          await loc.search.discoveryCards.first().hover()
          await page.waitForTimeout(550)
        }
        await reqBtn.click({ timeout: 5000 })
        await loc.requests.dialog.waitFor({ state: 'visible', timeout: 6000 })

        for (const s of [1, 2, 3, 4]) {
          const cb = loc.requests.dialog
            .locator('label, [role="checkbox"], input[type="checkbox"]')
            .filter({ hasText: new RegExp(`Saison\\s*${s}`, 'i') })
            .first()
          assert.ok(
            (await cb.count()) > 0,
            `expected Saison ${s} picker control in MediaRequestDialog`,
          )
        }
        for (const s of [3, 4]) {
          const labelMatch = loc.requests.dialog
            .locator('label')
            .filter({ hasText: new RegExp(`Saison\\s*${s}`, 'i') })
            .first()
          const control =
            (await labelMatch.count()) > 0
              ? labelMatch
                  .locator('input[type="checkbox"], [role="checkbox"]')
                  .first()
                  .or(labelMatch)
              : loc.requests.dialog
                  .locator('button[role="checkbox"], [role="checkbox"]')
                  .filter({ hasText: new RegExp(`Saison\\s*${s}`, 'i') })
                  .or(
                    loc.requests.dialog.locator(
                      `input[type="checkbox"][aria-label*="Saison ${s}" i], [role="checkbox"][aria-label*="Saison ${s}" i]`,
                    ),
                  )
                  .first()
          await control.uncheck().catch(async () => {
            await control.click()
          })
        }
        await loc.requests.confirmButton.click()
        await loc.requests.dialog.waitFor({ state: 'hidden', timeout: 6000 })

        const postReqEntry = origin.requestsLog.find(
          (entry) =>
            entry.pathname === '/api/requests' && entry.method === 'POST',
        )
        assert.ok(postReqEntry, 'expected POST /api/requests')
        assert.deepEqual(postReqEntry.body?.seasons, [1, 2])

        // /requests: shared .holly-button primitives, "Voir / Lire", Cancel pending -> EmptyState on En attente
        await page.goto(`${origin.baseUrl}/requests`, {
          waitUntil: 'domcontentloaded',
        })
        await loc.requests.root.waitFor({ state: 'visible', timeout: 8000 })
        assert.ok(
          (await page.locator('.requests-page .holly-button').count()) >= 1,
        )
        await loc.requests.watchButton
          .filter({ hasText: /Voir\s*\/\s*Lire/i })
          .first()
          .waitFor({ state: 'visible', timeout: 5000 })

        while ((await loc.requests.cancelRequestButton.count()) > 0) {
          const prevCount = await loc.requests.cancelRequestButton.count()
          const beforeDeletes = origin.getRequestCount(
            '/api/requests/',
            'DELETE',
          )
          await loc.requests.cancelRequestButton.first().click()
          const confirmCancel = page
            .locator('dialog[open] button, [role="alertdialog"] button')
            .filter({ hasText: anyTextRegex('fr', ['Confirmer', 'Oui']) })
            .first()
          if (await confirmCancel.isVisible().catch(() => false)) {
            await confirmCancel.click()
          }
          await page.waitForFunction(
            (expectedMax) =>
              document.querySelectorAll('.requests-page button').length > 0 &&
              Array.from(
                document.querySelectorAll('.requests-page button'),
              ).filter((b) =>
                /Annuler la demande|Annuler/i.test(b.textContent || ''),
              ).length < expectedMax,
            prevCount,
            { timeout: 5000 },
          )
          assert.ok(
            origin.getRequestCount('/api/requests/', 'DELETE') > beforeDeletes,
            'canceling pending request must issue DELETE /api/requests/:id',
          )
        }

        // Filter to En attente (now empty) -> <EmptyState>
        const filterTrigger = page
          .locator('.requests-toolbar .holly-select-trigger')
          .first()
        await filterTrigger.waitFor({ state: 'visible', timeout: 5000 })
        await filterTrigger.click()
        await loc.select.options
          .filter({ hasText: /En attente/i })
          .first()
          .click()
        await page
          .locator(
            '.requests-page .holly-empty-state, .requests-page [data-empty-state]',
          )
          .first()
          .waitFor({ state: 'visible', timeout: 5000 })
        assertCleanRuntime(memberCtx, 'T3-09-Member', { checkConsole: true })
      } finally {
        await memberCtx.close()
      }

      // 2. Admin safety guards & shared primitives
      const adminCtx = await openAppContext(browser, {
        preset: 'desktop',
        locale: 'fr',
        session: ADMIN_SESSION,
        language: 'fr',
        skipIntro: true,
      })
      try {
        const { page } = adminCtx
        const loc = createLocators(page, 'fr')

        await page.goto(`${origin.baseUrl}/admin`, {
          waitUntil: 'domcontentloaded',
        })
        await loc.admin.dashboard.waitFor({ state: 'visible', timeout: 8000 })
        await loc.admin.registrationsInbox.waitFor({ state: 'visible' })

        const navTexts = await page.evaluate(() =>
          Array.from(document.querySelectorAll('.admin-navigation a')).map(
            (el) => (el.textContent ?? '').trim(),
          ),
        )
        assert.ok(
          navTexts.some((txt) => /\d+/.test(txt)),
          `expected Admin sidebar pending counters, got ${JSON.stringify(navTexts)}`,
        )

        await loc.admin.userSearchInput.fill('__missing__')
        await page
          .locator('.admin-dashboard .holly-empty-state')
          .first()
          .waitFor({ state: 'visible', timeout: 5000 })
        await loc.admin.userSearchInput.fill('')

        // Reject registration requires confirmation dialog before mutating
        const claireRow = loc.admin.registrationsInbox
          .locator('li, article, .request-row')
          .filter({ hasText: 'claire_attente' })
          .first()
        const rejectBtn = claireRow
          .locator('button')
          .filter({ hasText: anyTextRegex('fr', ['Refuser']) })
          .first()
        await rejectBtn.waitFor({ state: 'visible', timeout: 5000 })
        const regPostsBefore = origin.getRequestCount(
          '/api/admin/registrations/',
          'POST',
        )
        await rejectBtn.click()
        await page.waitForTimeout(200)
        assert.equal(
          origin.getRequestCount('/api/admin/registrations/', 'POST'),
          regPostsBefore,
          'Refuser must require confirmation dialog before POST /api/admin/registrations/.../reject',
        )
        const rejectConfirmDialog = page
          .locator('dialog[open], [role="alertdialog"]')
          .filter({ hasText: /refus|confirmer|claire_attente/i })
          .first()
        await rejectConfirmDialog.waitFor({ state: 'visible', timeout: 3000 })
        const cancelReject = rejectConfirmDialog
          .locator('button')
          .filter({ hasText: /Annuler/i })
          .first()
        await cancelReject.click()

        // AdminUserEditor on membre: unclipped heading, <Select> & <Switch> in policy tabs, dirty guard, strong delete confirm
        const manageMembre = page
          .locator('.admin-dashboard button')
          .filter({ hasText: /Gérer.*membre|Gérer/i })
          .first()
        await manageMembre.waitFor({ state: 'visible', timeout: 5000 })
        await manageMembre.click()
        await loc.admin.userEditorDialog.waitFor({ state: 'visible' })

        const headingUnclipped = await page.evaluate(() => {
          const heading = document.querySelector(
            'dialog.admin-user-editor[open] .admin-user-editor-heading',
          )
          const title = document.querySelector(
            'dialog.admin-user-editor[open] h3',
          )
          if (!heading || !title) return false
          return (
            title.getBoundingClientRect().top >=
            heading.getBoundingClientRect().top - 1
          )
        })
        assert.equal(headingUnclipped, true)

        let selectTriggers = 0
        let switchCount = 0
        let nativeSelects = 0
        for (const tabRegex of [
          /Accès aux ressources/i,
          /Lecture et permissions/i,
          /Contrôle parental/i,
        ]) {
          await loc.admin.userEditorDialog
            .locator('button, [role="tab"]')
            .filter({ hasText: tabRegex })
            .first()
            .click()
          await page.waitForTimeout(80)
          selectTriggers += await loc.admin.userEditorDialog
            .locator('.holly-select-trigger')
            .count()
          switchCount += await loc.admin.userEditorDialog
            .locator('[role="switch"].holly-switch')
            .count()
          nativeSelects += await loc.admin.userEditorDialog
            .locator('select')
            .count()
        }
        assert.ok(selectTriggers >= 1 && switchCount >= 1)
        assert.equal(nativeSelects, 0)

        // Toggle a policy switch -> Escape/Close -> dirty guard keeps dialog open
        await loc.admin.userEditorDialog
          .locator('[role="switch"].holly-switch')
          .first()
          .click()
        await loc.admin.userEditorClose.click()
        await page.waitForTimeout(200)
        assert.equal(
          await loc.admin.userEditorDialog.isVisible(),
          true,
          'dirty guard must keep AdminUserEditor open when policy changes are unsaved',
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

        // Strong typed-username delete confirmation on Sécurité tab
        const securityTab = loc.admin.userEditorDialog
          .locator('button, [role="tab"]')
          .filter({ hasText: /Sécurité/i })
          .first()
        await securityTab.waitFor({ state: 'visible', timeout: 4000 })
        await securityTab.click()
        const deleteBtn = loc.admin.userEditorDialog
          .locator('button')
          .filter({ hasText: anyTextRegex('fr', ['Supprimer le compte']) })
          .first()
        await deleteBtn.waitFor({ state: 'visible', timeout: 4000 })
        const deletesBefore = origin.getRequestCount(
          '/api/admin/users/',
          'DELETE',
        )
        await deleteBtn.click()
        const typedConfirmInput =
          loc.admin.userEditorDialog.locator('input[type="text"]')
        assert.ok(
          (await typedConfirmInput.count()) > 0,
          'strong delete confirm must require typing username before DELETE',
        )
        assert.equal(
          origin.getRequestCount('/api/admin/users/', 'DELETE'),
          deletesBefore,
        )
        assertCleanRuntime(adminCtx, 'T3-09-Admin', { checkConsole: true })
      } finally {
        await adminCtx.close()
      }
    } finally {
      await origin.close()
    }
  })
})
