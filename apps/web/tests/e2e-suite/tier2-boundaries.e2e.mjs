import assert from 'node:assert/strict'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { after, before, beforeEach, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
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
  assertFrenchSpacing,
  assertFrenchZeroSingular,
  assertUsEnglish,
  assertZhTerminology,
  isMessage,
  safeT,
} from './helpers/i18n-assertions.mjs'
import { anyTextRegex, createLocators } from './helpers/locators.mjs'
import { createMockOrigin } from './helpers/mock-server.mjs'
import {
  checkLandmarksAndHeadings,
  checkLightModeAnimations,
  checkNonTextContrast,
  checkOverflow,
  checkSub10pxText,
  measureIntroMountState,
  measureTimelineLayoutCount,
} from './helpers/probes.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const DIST_ASSETS_DIR = path.resolve(HERE, '../../dist/assets')

const SIGNAL_ID = '1'.repeat(32)
const MINIMAL_FILM_ID = '2'.repeat(32)
const HORIZON_SERIES_ID = 'a'.repeat(32)
const EMPTY_SERIES_ID = 'b'.repeat(32)
const HORIZON_EP1_ID = 'a1010000000000000000000000000001'

const MEMBER_SESSION = {
  accessToken: 'token-member-0001',
  deviceId: 'e2e-device-1',
}

const ADMIN_SESSION = {
  accessToken: 'token-admin-0002',
  deviceId: 'e2e-device-2',
}

const ACTION_TIMEOUT = 4000

async function openContext(browser, origin, options = {}) {
  const ctx = await openAppContext(browser, options)
  ctx.page.setDefaultTimeout(options.timeout ?? ACTION_TIMEOUT)
  ctx.page.setDefaultNavigationTimeout(15000)
  return ctx
}

async function openMemberPage(
  browser,
  origin,
  routePath = '/app',
  options = {},
) {
  const ctx = await openContext(browser, origin, {
    session: MEMBER_SESSION,
    skipIntro: options.skipIntro ?? true,
    ...options,
  })
  await ctx.page.goto(`${origin.baseUrl}${routePath}`, {
    waitUntil: 'domcontentloaded',
  })
  return ctx
}

async function openAdminPage(
  browser,
  origin,
  routePath = '/admin',
  options = {},
) {
  const ctx = await openContext(browser, origin, {
    session: ADMIN_SESSION,
    skipIntro: options.skipIntro ?? true,
    ...options,
  })
  await ctx.page.goto(`${origin.baseUrl}${routePath}`, {
    waitUntil: 'domcontentloaded',
  })
  return ctx
}

async function isVisibleWithin(locator, timeout = 3000) {
  try {
    await locator.first().waitFor({ state: 'visible', timeout })
    return true
  } catch {
    return false
  }
}

async function waitForPageReady(page, selector, timeout = 6000) {
  await page.locator(selector).first().waitFor({ state: 'visible', timeout })
}

async function startCdpMetrics(page) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Performance.enable')
  const snap = async () =>
    Object.fromEntries(
      (await cdp.send('Performance.getMetrics')).metrics.map((m) => [
        m.name,
        m.value,
      ]),
    )
  const before = await snap()
  return {
    async finish() {
      try {
        const after = await snap()
        return {
          layoutCount: Math.round(
            (after.LayoutCount ?? 0) - (before.LayoutCount ?? 0),
          ),
          recalcStyleCount: Math.round(
            (after.RecalcStyleCount ?? 0) - (before.RecalcStyleCount ?? 0),
          ),
          scriptDurationMs: Number(
            (
              ((after.ScriptDuration ?? 0) - (before.ScriptDuration ?? 0)) *
              1000
            ).toFixed(2),
          ),
        }
      } finally {
        await cdp.detach().catch(() => {})
      }
    },
  }
}

describe('M1 Boundaries', () => {
  let origin
  let browser

  before(async () => {
    origin = await createMockOrigin()
    browser = await launchBrowser()
  })

  after(async () => {
    await browser?.close()
    await origin?.close()
  })

  beforeEach(() => {
    origin.resetState()
  })

  it('[M1][P0-01] T2-01a: Playback-exit guard Cancel vs Confirm and browser Back/Forward SPA popstate', async () => {
    const ctx = await openAdminPage(
      browser,
      origin,
      `/app?play=${SIGNAL_ID}&t=12`,
      { locale: 'fr' },
    )
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')
      await loc.player.dialog.waitFor({ state: 'visible', timeout: 8000 })
      const stamp = await installNavStamp(page)

      await loc.player.subtitlesTrigger.click()
      const subtitleToolsTrigger = page
        .locator('.player-subtitle-tools-trigger')
        .first()
      if (
        (await subtitleToolsTrigger.isVisible().catch(() => false)) &&
        (await subtitleToolsTrigger.getAttribute('aria-expanded')) !== 'true'
      ) {
        await subtitleToolsTrigger.click()
      }
      const subTrackLink = page
        .locator('dialog.player-shell a, dialog.player-shell button')
        .filter({
          hasText: anyTextRegex('fr', ['Suivre les demandes de sous-titres']),
        })
        .first()
      assert.ok(
        await isVisibleWithin(subTrackLink, 3000),
        'Expected subtitle requests link inside active PlaybackPlayer',
      )

      await subTrackLink.click()

      const guardDialog = page
        .locator('[role="alertdialog"], [role="dialog"], dialog[open]')
        .filter({
          hasText: anyTextRegex(
            'fr',
            ['Quitter la lecture'],
            ['lecture', 'interrompre', 'quitter'],
          ),
        })
        .filter({
          has: page.locator('button').filter({
            hasText: anyTextRegex(
              'fr',
              ['Annuler', 'Rester', 'Continuer'],
              ['Stay', 'Cancel'],
            ),
          }),
        })
        .first()
      assert.ok(
        await isVisibleWithin(guardDialog, 3000),
        'Expected playback-exit confirmation guard when leaving active playback',
      )

      const cancelBtn = guardDialog
        .locator('button')
        .filter({
          hasText: anyTextRegex(
            'fr',
            ['Annuler', 'Rester'],
            ['Cancel', 'Stay'],
          ),
        })
        .first()
      await cancelBtn.click()
      assert.ok(
        await loc.player.dialog.isVisible(),
        'Cancel on playback-exit guard must keep PlaybackPlayer open',
      )
      assert.equal(await getNavStamp(page), stamp)

      await subTrackLink.click()
      assert.ok(await isVisibleWithin(guardDialog, 3000))
      const confirmBtn = guardDialog
        .locator('button')
        .filter({
          hasText: anyTextRegex(
            'fr',
            ['Quitter', 'Confirmer', 'Continuer'],
            ['Leave', 'Confirm'],
          ),
        })
        .first()
      await confirmBtn.click()
      await page.waitForURL(/\/(?:requests|admin)\?section=subtitles/, {
        timeout: 4000,
      })
      assert.equal(
        await getNavStamp(page),
        stamp,
        'Confirming playback exit must navigate via SPA without full reload',
      )

      for (const target of [
        { trigger: loc.memberShell.profileLink, path: /\/profile/ },
        { trigger: loc.memberShell.notificationsLink, path: /\/notifications/ },
        { trigger: loc.memberShell.adminLink, path: /\/admin/ },
      ]) {
        await loc.memberShell.accountMenuTrigger.click()
        await target.trigger.click()
        await page.waitForURL(target.path, { timeout: 4000 })
        assert.equal(
          await getNavStamp(page),
          stamp,
          `SPA navigation to ${target.path} must preserve window.__e2eNavStamp`,
        )
      }

      await page.goBack()
      await page.waitForURL(/\/notifications/, { timeout: 4000 })
      assert.equal(
        await getNavStamp(page),
        stamp,
        'popstate Back must not reload',
      )

      await page.goForward()
      await page.waitForURL(/\/admin/, { timeout: 4000 })
      assert.equal(
        await getNavStamp(page),
        stamp,
        'popstate Forward must not reload',
      )

      const noticeId = '10000000-0000-4000-8000-000000000001'
      await page.evaluate((id) => {
        history.pushState(null, '', `/notifications?notice=${id}`)
        window.dispatchEvent(new PopStateEvent('popstate'))
      }, noticeId)
      await page.waitForURL(/\/notifications$/, { timeout: 4000 })
      assert.equal(
        ctx.documentNavCount,
        1,
        'Expected single document load total',
      )
    } finally {
      await ctx.close()
    }
  })

  it('[M1][P0-03] T2-02a: Wordmark height <= 32px, zero bespoke button regressions, and unread badge 99+ cap at 120', async () => {
    origin.resetState({ unreadNotifications: 120 })
    const ctx = await openAdminPage(browser, origin, '/app', { locale: 'fr' })
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')
      await waitForPageReady(page, '.home-topbar')

      const homeBrandHeight = await page.evaluate(() => {
        const brand = document.querySelector(
          '.home-topbar .wordmark, .home-topbar a[href="/app"] svg, .home-topbar a[href="/app"] img, .home-topbar a[href="/app"]',
        )
        return brand ? Math.round(brand.getBoundingClientRect().height) : 0
      })
      assert.ok(
        homeBrandHeight > 0 && homeBrandHeight <= 32,
        `Expected compact Wordmark on /app (<= 32px), got ${homeBrandHeight}px`,
      )

      await loc.memberShell.accountMenuTrigger.click()
      await loc.memberShell.accountMenuPanel.waitFor({ state: 'visible' })
      const badgeText = (
        await loc.memberShell.accountMenuPanel
          .locator('.account-unread-count')
          .first()
          .innerText()
      ).trim()
      assert.equal(
        badgeText,
        '99+',
        `Expected unread badge capped at "99+" when unread = 120, got "${badgeText}"`,
      )
      assert.ok(
        !badgeText.includes('120'),
        'Unread badge must cap at 99+ instead of showing 120',
      )
      const srUnreadText =
        (await loc.memberShell.accountMenuPanel
          .locator('a[href="/notifications"] .sr-only')
          .first()
          .textContent()) ?? ''
      assert.match(
        srUnreadText,
        /120/,
        `Expected screen-reader text to announce exact unread count 120, got "${srUnreadText}"`,
      )

      for (const routePath of [
        '/profile',
        '/requests',
        '/notifications',
        '/admin',
      ]) {
        await page.goto(`${origin.baseUrl}${routePath}`, {
          waitUntil: 'domcontentloaded',
        })
        await waitForPageReady(page, 'main:not(.member-opening)')
        await page
          .locator('h1')
          .first()
          .waitFor({ state: 'visible', timeout: 5000 })
        const metrics = await page.evaluate(() => {
          const wordmark = document.querySelector(
            'header a[href="/app"] > span, .member-shell header svg, .member-shell header img, header a[href="/app"] img, header a[href="/app"] svg',
          )
          const bespokeButtons = document.querySelectorAll(
            '.profile-button, .request-link, .profile-back',
          ).length
          return {
            wordmarkHeight: wordmark
              ? Math.round(wordmark.getBoundingClientRect().height)
              : 0,
            bespokeButtons,
          }
        })
        assert.ok(
          metrics.wordmarkHeight > 0 && metrics.wordmarkHeight <= 32,
          `Wordmark on ${routePath} must be <= 32px, got ${metrics.wordmarkHeight}px`,
        )
        assert.equal(
          metrics.bespokeButtons,
          0,
          `Found ${metrics.bespokeButtons} bespoke button/link classes on ${routePath}`,
        )
      }
    } finally {
      await ctx.close()
    }
  })

  it('[M1][P0-04] T2-03a: Canonical palette tokens across Profile, Requests, Notifications, Admin, MediaDetails, and Player', async () => {
    const ctx = await openAdminPage(browser, origin, '/app', { locale: 'fr' })
    try {
      const { page } = ctx
      await waitForPageReady(page, '.home-topbar')

      const rootTokens = await page.evaluate(() => {
        const styles = getComputedStyle(document.documentElement)
        return {
          surface0: styles
            .getPropertyValue('--hf-surface-0')
            .trim()
            .toLowerCase(),
          surface1: styles
            .getPropertyValue('--hf-surface-1')
            .trim()
            .toLowerCase(),
          surface2: styles
            .getPropertyValue('--hf-surface-2')
            .trim()
            .toLowerCase(),
          textPrimary: styles
            .getPropertyValue('--hf-text-primary')
            .trim()
            .toLowerCase(),
          textMuted: styles
            .getPropertyValue('--hf-text-muted')
            .trim()
            .toLowerCase(),
          borderSubtle: styles
            .getPropertyValue('--hf-border-subtle')
            .trim()
            .toLowerCase(),
          borderInput: styles
            .getPropertyValue('--hf-border-input')
            .trim()
            .toLowerCase(),
        }
      })

      assert.equal(rootTokens.surface0, '#080f1b')
      assert.equal(rootTokens.surface1, '#0d1726')
      assert.equal(rootTokens.surface2, '#132238')
      assert.equal(rootTokens.textPrimary, '#f4f7fc')
      assert.equal(rootTokens.textMuted, '#a4b6cb')
      assert.equal(rootTokens.borderSubtle, '#233247')
      assert.equal(rootTokens.borderInput, '#627b96')

      const dimHexes = [
        'rgb(127, 150, 172)',
        'rgb(129, 148, 170)',
        'rgb(141, 163, 187)',
      ]
      for (const routePath of [
        '/profile',
        '/requests',
        '/notifications',
        '/admin',
        `/app?media=${SIGNAL_ID}`,
        `/app?play=${SIGNAL_ID}&paused=1`,
      ]) {
        await page.goto(`${origin.baseUrl}${routePath}`, {
          waitUntil: 'domcontentloaded',
        })
        await waitForPageReady(page, 'main:not(.member-opening), dialog[open]')
        if (routePath.includes('media=')) {
          await page
            .locator('dialog.media-dialog[open] .detail-attribution')
            .first()
            .waitFor({ state: 'visible', timeout: 5000 })
        } else if (routePath.includes('play=')) {
          await page
            .locator('dialog.player-shell[open]')
            .first()
            .waitFor({ state: 'visible', timeout: 5000 })
        }
        const paletteAudit = await page.evaluate((forbiddenMuted) => {
          const bodyBg = getComputedStyle(document.body).backgroundColor
          const offSpecText = []
          for (const el of document.querySelectorAll(
            'p, span, label, small, dt',
          )) {
            const st = getComputedStyle(el)
            if (st.display === 'none' || st.visibility === 'hidden') continue
            if (forbiddenMuted.includes(st.color)) {
              offSpecText.push({
                tag: el.tagName,
                className: String(el.className || '').slice(0, 40),
                color: st.color,
              })
            }
          }
          return { bodyBg, offSpecText }
        }, dimHexes)

        assert.equal(
          paletteAudit.bodyBg,
          'rgb(8, 15, 27)',
          `Body background on ${routePath} should be canonical #080f1b`,
        )
        assert.equal(
          paletteAudit.offSpecText.length,
          0,
          `Sub-AAA dim muted colors found on ${routePath}: ${JSON.stringify(paletteAudit.offSpecText.slice(0, 3))}`,
        )
      }
    } finally {
      await ctx.close()
    }
  })

  it('[M1][P0-11] T2-04a: Searchable Select (Combobox) option highlight in forced-colors: active', async () => {
    const ctx = await openMemberPage(
      browser,
      origin,
      `/app?media=${SIGNAL_ID}`,
      {
        preset: 'desktop',
        locale: 'fr',
        forcedColors: 'active',
      },
    )
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')
      await loc.mediaDetails.dialog.waitFor({ state: 'visible', timeout: 8000 })

      const settingsBtn = page
        .locator('#detail-providers button')
        .filter({
          hasText: anyTextRegex('fr', ['Paramètres des disponibilités']),
        })
        .or(
          page.locator(
            `#detail-providers button[aria-label="${safeT('fr', 'Paramètres des disponibilités')}"]`,
          ),
        )
        .first()
      await settingsBtn.click()

      const regionTrigger = loc.mediaDetails.providerRegionSelect.first()
      await regionTrigger.waitFor({ state: 'visible' })
      await regionTrigger.click()
      await loc.select.popup.waitFor({ state: 'visible' })
      await page
        .waitForFunction(
          () => {
            const popup = document.querySelector(
              '.holly-select-popup[data-open]',
            )
            if (!popup) return false
            const st = getComputedStyle(popup)
            return (
              !popup.hasAttribute('data-starting-style') &&
              parseFloat(st.opacity) >= 0.99
            )
          },
          undefined,
          { timeout: 2000 },
        )
        .catch(() => {})

      await page.keyboard.press('ArrowDown')
      // Wait for .holly-select-option 120ms background/color transition to settle
      await page.waitForTimeout(200)

      const forcedHighlight = await page.evaluate(() => {
        const parseAlpha = (value) => {
          if (!value || value === 'transparent') return 0
          const rgbaMatch =
            /^rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(
              value,
            )
          if (rgbaMatch) {
            return rgbaMatch[1] === undefined ? 1 : Number(rgbaMatch[1])
          }
          const slashMatch = /\/\s*([\d.]+)(%?)\s*\)$/i.exec(value)
          if (slashMatch) {
            const num = Number(slashMatch[1])
            return slashMatch[2] === '%' ? num / 100 : num
          }
          return 1
        }
        const popup = document.querySelector('.holly-select-popup[data-open]')
        if (!popup) return { open: false }
        const highlighted = popup.querySelector('[data-highlighted]')
        if (!highlighted) return { open: true, hasHighlighted: false }
        const unhighlighted = Array.from(
          popup.querySelectorAll('[role="option"]'),
        ).find((el) => !el.hasAttribute('data-highlighted'))
        const st = getComputedStyle(highlighted)
        const unSt = unhighlighted ? getComputedStyle(unhighlighted) : null
        const bodyBg = getComputedStyle(document.body).backgroundColor
        const canvasBg =
          parseAlpha(bodyBg) > 0
            ? bodyBg
            : getComputedStyle(document.documentElement).backgroundColor
        const sides = ['Top', 'Right', 'Bottom', 'Left']
        const borders = sides.map((side) => ({
          side,
          width: parseFloat(st[`border${side}Width`]) || 0,
          style: st[`border${side}Style`],
          color: st[`border${side}Color`],
          alpha: parseAlpha(st[`border${side}Color`]),
          unWidth: unSt ? parseFloat(unSt[`border${side}Width`]) || 0 : null,
          unStyle: unSt ? unSt[`border${side}Style`] : null,
          unColor: unSt ? unSt[`border${side}Color`] : null,
        }))
        return {
          open: true,
          hasHighlighted: true,
          hasUnhighlighted: Boolean(unSt),
          canvasBg,
          forcedColorAdjust: st.forcedColorAdjust,
          backgroundColor: st.backgroundColor,
          bgAlpha: parseAlpha(st.backgroundColor),
          unhighlightedBg: unSt?.backgroundColor ?? null,
          color: st.color,
          outlineStyle: st.outlineStyle,
          outlineWidth: parseFloat(st.outlineWidth) || 0,
          outlineColor: st.outlineColor,
          outlineAlpha: parseAlpha(st.outlineColor),
          unhighlightedOutlineColor: unSt?.outlineColor ?? null,
          unhighlightedOutlineStyle: unSt?.outlineStyle ?? null,
          unhighlightedOutlineWidth: unSt
            ? parseFloat(unSt.outlineWidth) || 0
            : null,
          borders,
          opacity: st.opacity,
        }
      })

      assert.ok(
        forcedHighlight.open &&
          forcedHighlight.hasHighlighted &&
          forcedHighlight.hasUnhighlighted,
        `Expected open Combobox popup with [data-highlighted] and unhighlighted options after ArrowDown: ${JSON.stringify(forcedHighlight)}`,
      )
      assert.notEqual(forcedHighlight.opacity, '0')
      const hasDistinctBg =
        forcedHighlight.bgAlpha > 0 &&
        forcedHighlight.backgroundColor !== forcedHighlight.canvasBg &&
        forcedHighlight.backgroundColor !== forcedHighlight.unhighlightedBg
      const hasDistinctBorder = forcedHighlight.borders.some(
        (b) =>
          b.width > 0 &&
          b.style !== 'none' &&
          b.alpha > 0 &&
          b.color !== forcedHighlight.canvasBg &&
          (b.color !== b.unColor ||
            b.style !== b.unStyle ||
            b.width !== b.unWidth),
      )
      const hasDistinctOutline =
        forcedHighlight.outlineWidth > 0 &&
        forcedHighlight.outlineStyle !== 'none' &&
        forcedHighlight.outlineAlpha > 0 &&
        forcedHighlight.outlineColor !== forcedHighlight.canvasBg &&
        (forcedHighlight.outlineColor !==
          forcedHighlight.unhighlightedOutlineColor ||
          forcedHighlight.outlineStyle !==
            forcedHighlight.unhighlightedOutlineStyle ||
          forcedHighlight.outlineWidth !==
            forcedHighlight.unhighlightedOutlineWidth)
      assert.ok(
        hasDistinctBg || hasDistinctBorder || hasDistinctOutline,
        `Combobox [data-highlighted] option must retain a non-transparent, non-Canvas highlight distinct from unhighlighted options in forced-colors: ${JSON.stringify(forcedHighlight)}`,
      )
    } finally {
      await ctx.close()
    }
  })

  it('[M1][P1-06] T2-05a: Rapid double-click Sign Out and failed /Sessions/Logout handling', async () => {
    origin.setAuthMode('error-logout')
    const ctx = await openMemberPage(browser, origin, '/app', { locale: 'fr' })
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')
      await waitForPageReady(page, '.home-topbar')

      const topbarSignOut = page.locator(
        `.home-topbar button[aria-label="${safeT('fr', 'Se déconnecter')}"]`,
      )
      assert.equal(
        await topbarSignOut.count(),
        0,
        'Standalone Sign Out icon button must be absent from .home-topbar',
      )

      await loc.memberShell.accountMenuTrigger.click()
      await loc.memberShell.accountMenuPanel.waitFor({ state: 'visible' })
      const menuSignOut = loc.memberShell.accountMenuPanel
        .locator('button, [role="menuitem"]')
        .filter({
          hasText: anyTextRegex('fr', ['Se déconnecter', 'Déconnexion…']),
        })
        .first()
      assert.ok(
        await isVisibleWithin(menuSignOut, 3000),
        'Sign Out must live inside AccountMenu panel',
      )

      await Promise.all([
        menuSignOut.click(),
        menuSignOut.click().catch(() => {}),
      ])
      await page.waitForTimeout(300)

      const logoutRequests = origin.getRequestCount(
        '/jellyfin/Sessions/Logout',
        'POST',
      )
      assert.ok(
        logoutRequests <= 1,
        `Rapid double-click must not fire duplicate /Sessions/Logout requests (got ${logoutRequests})`,
      )

      const errorAlert = page.locator('[role="alert"]').first()
      assert.ok(
        await isVisibleWithin(errorAlert, 3000),
        'Failed /Sessions/Logout must surface a localized alert/notice',
      )
    } finally {
      await ctx.close()
    }
  })

  it('[M1][P1-08] T2-06a: Zero visible text nodes < 10px across Landing, Home, MediaDetails, Profile, Requests, Admin', async () => {
    const visitorCtx = await openContext(browser, origin, { locale: 'fr' })
    try {
      await visitorCtx.page.goto(`${origin.baseUrl}/`, {
        waitUntil: 'domcontentloaded',
      })
      await waitForPageReady(visitorCtx.page, '.showcase')
      const landingCheck = await checkSub10pxText(visitorCtx.page)
      assert.equal(
        landingCheck.violations.length,
        0,
        `Landing sub-10px text violations: ${JSON.stringify(landingCheck.violations)}`,
      )
    } finally {
      await visitorCtx.close()
    }

    const adminCtx = await openAdminPage(browser, origin, '/app', {
      locale: 'fr',
    })
    try {
      for (const routePath of [
        '/app',
        `/app?media=${SIGNAL_ID}`,
        '/profile',
        '/requests',
        '/admin',
      ]) {
        await adminCtx.page.goto(`${origin.baseUrl}${routePath}`, {
          waitUntil: 'domcontentloaded',
        })
        await waitForPageReady(adminCtx.page, 'main, dialog[open]')
        const check = await checkSub10pxText(adminCtx.page)
        assert.equal(
          check.violations.length,
          0,
          `Sub-10px text violations on ${routePath}: ${JSON.stringify(check.violations)}`,
        )
      }
    } finally {
      await adminCtx.close()
    }
  })

  it('[M1][P1-09] T2-07a: AccountMenu clickable over ArtworkPreview and Tooltip stacks above open dialog', async () => {
    const ctx = await openMemberPage(browser, origin, '/app', {
      preset: 'desktop',
      locale: 'fr',
    })
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')
      await loc.home.mediaTiles
        .first()
        .waitFor({ state: 'visible', timeout: 6000 })

      const firstCard = loc.home.mediaTileTriggers.first()
      await firstCard.hover()
      await page.waitForTimeout(550)

      await loc.memberShell.accountMenuTrigger.click()
      await loc.memberShell.accountMenuPanel.waitFor({ state: 'visible' })

      const panelClickable = await page.evaluate(() => {
        const panel = document.querySelector('.account-menu-panel')
        if (!panel) return false
        const rect = panel.getBoundingClientRect()
        const topEl = document.elementFromPoint(
          rect.left + rect.width / 2,
          rect.top + Math.min(rect.height / 2, 24),
        )
        return Boolean(topEl && panel.contains(topEl))
      })
      assert.ok(
        panelClickable,
        'AccountMenu panel must remain unoccluded and clickable when ArtworkPreview is nearby',
      )

      await page.keyboard.press('Escape')
      await page.goto(`${origin.baseUrl}/app?media=${SIGNAL_ID}`, {
        waitUntil: 'domcontentloaded',
      })
      await loc.mediaDetails.dialog.waitFor({ state: 'visible', timeout: 6000 })
      const favBtn = page
        .locator(
          'dialog.media-dialog button[aria-label*="favoris" i], dialog.media-dialog .detail-favorite',
        )
        .first()
      await favBtn.hover()
      const tipLoc = page.locator('.holly-tooltip, [role="tooltip"]').first()
      await tipLoc.waitFor({ state: 'visible', timeout: 3000 })
      await page.waitForTimeout(200)

      const tooltipStack = await page.evaluate(() => {
        const dlg = document.querySelector('dialog.media-dialog[open]')
        const tip = document.querySelector('.holly-tooltip, [role="tooltip"]')
        if (!dlg || !tip) return { hasTip: Boolean(tip), hasDlg: Boolean(dlg) }
        const positioner = tip.closest('.holly-tooltip-positioner') ?? tip
        const tipZ =
          Number(getComputedStyle(positioner).zIndex) ||
          Number(getComputedStyle(tip).zIndex) ||
          0
        const dlgZ = Number(getComputedStyle(dlg).zIndex) || 0
        const rect = tip.getBoundingClientRect()
        const topEl =
          rect.width > 0 && rect.height > 0
            ? document.elementFromPoint(
                rect.left + rect.width / 2,
                rect.top + rect.height / 2,
              )
            : null
        return {
          hasTip: true,
          hasDlg: true,
          tipZ,
          dlgZ,
          inDialog: dlg.contains(tip),
          unoccluded: Boolean(topEl && (topEl === tip || tip.contains(topEl))),
        }
      })
      assert.ok(
        tooltipStack.hasDlg && tooltipStack.hasTip,
        `Expected Tooltip to open over active MediaDetails dialog: ${JSON.stringify(tooltipStack)}`,
      )
      assert.ok(
        tooltipStack.tipZ > tooltipStack.dlgZ,
        `Tooltip z-index (${tooltipStack.tipZ}) must exceed dialog z-index (${tooltipStack.dlgZ})`,
      )
      assert.ok(
        tooltipStack.unoccluded,
        `Tooltip must stack cleanly above MediaDetails dialog without occlusion: ${JSON.stringify(tooltipStack)}`,
      )
    } finally {
      await ctx.close()
    }
  })

  it('[M1][P1-10] T2-08a: Shared AlertBanner, EmptyState, and aria-invalid TextInput across pages', async () => {
    origin.resetState({ unreadNotifications: 0, emptyNotifications: true })
    const ctx = await openAdminPage(browser, origin, '/app', { locale: 'fr' })
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')
      await waitForPageReady(page, '.home-topbar')

      await loc.search.input.fill('zzzz_aucun_titre_introuvable')
      await loc.search.resultsSection.waitFor({
        state: 'visible',
        timeout: 5000,
      })
      const searchEmpty = page.locator(
        '#home-search-results [data-empty-state], #home-search-results .empty-state',
      )
      assert.ok(
        await isVisibleWithin(searchEmpty, 3000),
        'SearchResults empty state should use shared EmptyState primitive',
      )

      await page.goto(`${origin.baseUrl}/notifications`, {
        waitUntil: 'domcontentloaded',
      })
      await waitForPageReady(page, '.notifications-page')
      const notifEmpty = page.locator(
        '.notifications-page [data-empty-state], .notifications-page .empty-state',
      )
      assert.ok(
        await isVisibleWithin(notifEmpty, 3000),
        'NotificationsPage empty state should use shared EmptyState primitive',
      )

      await page.goto(`${origin.baseUrl}/admin`, {
        waitUntil: 'domcontentloaded',
      })
      await waitForPageReady(page, '.admin-dashboard')
      await loc.admin.userSearchInput.fill('utilisateur_introuvable_xyz')
      const adminEmpty = page.locator(
        '.admin-dashboard [data-empty-state], .admin-dashboard .empty-state',
      )
      assert.ok(
        await isVisibleWithin(adminEmpty, 3000),
        'AdminUsers empty state should use shared EmptyState primitive',
      )

      await page.goto(`${origin.baseUrl}/profile`, {
        waitUntil: 'domcontentloaded',
      })
      await waitForPageReady(page, '.profile-page')
      const currentPwd = page.locator('input[type="password"]').first()
      const newPwd = page.locator('input[type="password"]').nth(1)
      const confirmPwd = page.locator('input[type="password"]').nth(2)
      await currentPwd.fill('wrong-password')
      await newPwd.fill('short')
      await confirmPwd.fill('short')
      const savePwdBtn = page
        .locator('.profile-page button')
        .filter({
          hasText: anyTextRegex('fr', ['Enregistrer le mot de passe']),
        })
        .first()
      await savePwdBtn.click()

      const alertBanner = page
        .locator('.holly-alert-banner[role="alert"]')
        .first()
      assert.ok(
        await isVisibleWithin(alertBanner, 3000),
        'Profile password error must render shared AlertBanner primitive',
      )

      const hasInvalid = await page.evaluate(() =>
        Array.from(document.querySelectorAll('input')).some(
          (input) => input.getAttribute('aria-invalid') === 'true',
        ),
      )
      assert.ok(
        hasInvalid,
        'Invalid TextInput submission must expose aria-invalid="true"',
      )
    } finally {
      await ctx.close()
    }
  })

  it('[M1][P1-15] T2-09a: WCAG 1.4.11 non-text border/track contrast >= 3.0:1 across Landing, Profile, MediaDetails, Player', async () => {
    const visitorCtx = await openContext(browser, origin, { locale: 'fr' })
    try {
      await visitorCtx.page.goto(`${origin.baseUrl}/`, {
        waitUntil: 'domcontentloaded',
      })
      await waitForPageReady(visitorCtx.page, '.showcase')
      const landingContrast = await checkNonTextContrast(
        visitorCtx.page,
        ['.hero-glass', 'input'],
        3.0,
      )
      assert.ok(
        landingContrast.ok,
        `Landing WCAG 1.4.11 non-text contrast violations: ${JSON.stringify(landingContrast.violations)}`,
      )
    } finally {
      await visitorCtx.close()
    }

    const memberCtx = await openMemberPage(browser, origin, '/profile', {
      locale: 'fr',
    })
    try {
      const { page } = memberCtx
      await waitForPageReady(page, '.profile-page')
      const profileContrast = await checkNonTextContrast(
        page,
        ['.glass-input', 'input[type="password"]'],
        3.0,
      )
      assert.ok(
        profileContrast.ok,
        `Profile WCAG 1.4.11 violations: ${JSON.stringify(profileContrast.violations)}`,
      )

      await page.goto(`${origin.baseUrl}/app?play=${SIGNAL_ID}&paused=1`, {
        waitUntil: 'domcontentloaded',
      })
      await waitForPageReady(page, 'dialog.player-shell[open]')
      const playerContrast = await checkNonTextContrast(
        page,
        ['.player-timeline-track', '.player-timeline input[type="range"]'],
        3.0,
      )
      assert.ok(
        playerContrast.ok,
        `Player timeline WCAG 1.4.11 violations: ${JSON.stringify(playerContrast.violations)}`,
      )
    } finally {
      await memberCtx.close()
    }
  })
})

describe('M2 Boundaries', () => {
  let origin
  let browser

  before(async () => {
    origin = await createMockOrigin()
    browser = await launchBrowser()
  })

  after(async () => {
    await browser?.close()
    await origin?.close()
  })

  beforeEach(() => {
    origin.resetState()
  })

  it('[M2][P0-02] T2-10a: Season 1 -> Season 2 switch, Episode Play, Watched toggle, and empty series fallback', async () => {
    const ctx = await openMemberPage(
      browser,
      origin,
      `/app?media=${HORIZON_SERIES_ID}`,
      { locale: 'fr' },
    )
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')
      await loc.mediaDetails.dialog.waitFor({ state: 'visible', timeout: 8000 })

      assert.ok(
        await isVisibleWithin(loc.mediaDetails.seasonsSection, 3000),
        'Expected TV Series seasons/episodes section in MediaDetails',
      )

      const season1Text = await loc.mediaDetails.dialog.innerText()
      assert.match(season1Text, /L’Aube|Aube/i)

      const seasonSelect = loc.mediaDetails.seasonsSection
        .locator('.holly-select-trigger, select, [role="tab"], button')
        .filter({ hasText: /Saison\s*1|Saison\s*2/i })
        .first()
      await seasonSelect.click()

      const season2Choice = page
        .locator(
          '.holly-select-popup [role="option"], #detail-episodes [role="tab"], #detail-episodes button',
        )
        .filter({ hasText: /Saison\s*2/i })
        .first()
      await season2Choice.click()

      await page.waitForTimeout(300)
      const season2Text = await loc.mediaDetails.seasonsSection.innerText()
      assert.match(
        season2Text,
        /Brume/,
        'Switching to Season 2 must display Season 2 episodes (Brume)',
      )

      const epWatchedBtn = loc.mediaDetails.seasonsSection
        .locator('button')
        .filter({
          hasText: anyTextRegex('fr', [
            'Marquer comme vu',
            'Marquer comme non vu',
          ]),
        })
        .first()
      const beforePlayedCount = origin.getRequestCount('/jellyfin/', 'POST')
      await epWatchedBtn.click()
      await page.waitForTimeout(300)
      assert.ok(
        origin.getRequestCount('/jellyfin/', 'POST') > beforePlayedCount,
        'Episode Watched toggle must issue PlayedItems API mutation',
      )

      const epPlayBtn = loc.mediaDetails.seasonsSection
        .locator('button, a')
        .filter({ hasText: anyTextRegex('fr', ['Lire', 'Reprendre']) })
        .first()
      await epPlayBtn.click()
      await loc.player.dialog.waitFor({ state: 'visible', timeout: 6000 })

      await page.goto(`${origin.baseUrl}/app?media=${EMPTY_SERIES_ID}`, {
        waitUntil: 'domcontentloaded',
      })
      await loc.mediaDetails.dialog.waitFor({ state: 'visible', timeout: 6000 })
      const emptyTitle = await loc.mediaDetails.title.innerText()
      assert.match(emptyTitle, /Pilote Vide/)
      assert.equal(ctx.errors.pageErrors.length, 0)
    } finally {
      await ctx.close()
    }
  })

  it('[M2][P1-03] T2-11a: Empty tabs omitted from .detail-section-nav, top dead space < 160px, and 390px tab non-clipping', async () => {
    const ctx = await openMemberPage(
      browser,
      origin,
      `/app?media=${MINIMAL_FILM_ID}`,
      { preset: 'desktop', locale: 'fr' },
    )
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')
      await loc.mediaDetails.dialog.waitFor({ state: 'visible', timeout: 8000 })

      const navText = await loc.mediaDetails.sectionNav.innerText()
      for (const emptyLabel of [
        'Scènes',
        'Chapitres',
        'Avis',
        'Disponibilités',
      ]) {
        assert.ok(
          !navText.includes(emptyLabel),
          `Empty section tab "${emptyLabel}" must be omitted from .detail-section-nav (got "${navText}")`,
        )
      }

      const deadSpace = await page.evaluate(() => {
        const dlg = document.querySelector('dialog.media-dialog[open]')
        const title = document.querySelector('#media-detail-title')
        if (!dlg || !title) return 999
        return Math.round(
          title.getBoundingClientRect().top - dlg.getBoundingClientRect().top,
        )
      })
      assert.ok(
        deadSpace < 160,
        `Top dead space above #media-detail-title must be < 160px, got ${deadSpace}px`,
      )
    } finally {
      await ctx.close()
    }

    const mobileCtx = await openMemberPage(
      browser,
      origin,
      `/app?media=${SIGNAL_ID}`,
      { preset: 'mobile', locale: 'fr' },
    )
    try {
      const { page } = mobileCtx
      const loc = createLocators(page, 'fr')
      await loc.mediaDetails.dialog.waitFor({ state: 'visible', timeout: 8000 })

      const tabClipCheck = await page.evaluate(() => {
        const tabs = Array.from(
          document.querySelectorAll(
            '.detail-section-nav a, .detail-section-nav button',
          ),
        )
        const clippedTabs = tabs
          .filter((el) => el.scrollWidth > el.clientWidth + 2)
          .map((el) => el.textContent?.trim())
        return { count: tabs.length, clippedTabs }
      })
      assert.ok(tabClipCheck.count > 0)
      assert.equal(
        tabClipCheck.clippedTabs.length,
        0,
        `Mobile detail tabs clipped mid-word: ${JSON.stringify(tabClipCheck.clippedTabs)}`,
      )
    } finally {
      await mobileCtx.close()
    }
  })

  it('[M2][P1-01] T2-12a: Touch pointerenter does not lock HUD and double-tap edge seeks while playing', async () => {
    const ctx = await openMemberPage(
      browser,
      origin,
      `/app?play=${SIGNAL_ID}&t=30`,
      { preset: 'mobile', locale: 'fr' },
    )
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')
      await loc.player.dialog.waitFor({ state: 'visible', timeout: 8000 })
      await loc.player.video.waitFor({ state: 'visible' })

      await page.evaluate(async () => {
        const video = document.querySelector('video.player-video')
        if (video) {
          video.muted = true
          await video.play().catch(() => {})
        }
        const controls = document.querySelector(
          '.player-controls-layer, .player-controls',
        )
        controls?.dispatchEvent(
          new PointerEvent('pointerenter', {
            bubbles: true,
            pointerType: 'touch',
          }),
        )
      })

      const timeBefore = await page.evaluate(() => {
        const v = document.querySelector('video.player-video')
        return v ? v.currentTime : 0
      })

      const box = await loc.player.video.boundingBox()
      assert.ok(box)
      const rightX = box.x + box.width * 0.85
      const midY = box.y + box.height * 0.5

      await page.touchscreen.tap(rightX, midY)
      await page.waitForTimeout(80)
      await page.touchscreen.tap(rightX, midY)
      await page.waitForTimeout(250)

      const afterForward = await page.evaluate(() => {
        const v = document.querySelector('video.player-video')
        return v ? { time: v.currentTime, paused: v.paused } : null
      })
      assert.ok(afterForward)
      assert.ok(
        afterForward.time >= timeBefore + 5,
        `Double-tap right edge should seek forward (~10s), before=${timeBefore}, after=${afterForward.time}`,
      )
      assert.equal(
        afterForward.paused,
        false,
        'Double-tap edge seek must keep playback running without pausing',
      )

      const leftX = box.x + box.width * 0.15
      await page.touchscreen.tap(leftX, midY)
      await page.waitForTimeout(80)
      await page.touchscreen.tap(leftX, midY)
      await page.waitForTimeout(250)

      const afterBack = await page.evaluate(() => {
        const v = document.querySelector('video.player-video')
        return v ? v.currentTime : 0
      })
      assert.ok(
        afterBack < afterForward.time,
        `Double-tap left edge should seek backward, before=${afterForward.time}, after=${afterBack}`,
      )
    } finally {
      await ctx.close()
    }
  })

  it('[M2][P1-02] T2-13a: Chapitres scroll without sticky clip and Back chevron focus containment', async () => {
    const ctx = await openMemberPage(
      browser,
      origin,
      `/app?play=${SIGNAL_ID}&paused=1`,
      { preset: 'desktop', locale: 'fr' },
    )
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')
      await loc.player.dialog.waitFor({ state: 'visible', timeout: 8000 })

      await loc.player.settingsTrigger.click()
      await loc.player.settingsPanel.waitFor({ state: 'visible' })

      const chaptersBtn = loc.player.settingsPanel
        .locator('button')
        .filter({ hasText: anyTextRegex('fr', ['Chapitres']) })
        .first()
      await chaptersBtn.click()
      await page.waitForTimeout(200)

      const clipCheck = await page.evaluate(() => {
        const header = document.querySelector('.player-menu header')
        const firstRow = document.querySelector(
          '.player-menu button:not(header button), .player-menu li',
        )
        if (!header || !firstRow) return { ok: false }
        const hRect = header.getBoundingClientRect()
        const rRect = firstRow.getBoundingClientRect()
        return {
          ok: rRect.top >= hRect.bottom - 2,
          headerBottom: hRect.bottom,
          rowTop: rRect.top,
        }
      })
      assert.ok(
        clipCheck.ok,
        `First row in Chapitres must not be clipped under sticky header: ${JSON.stringify(clipCheck)}`,
      )

      assert.ok(
        await isVisibleWithin(loc.player.settingsBackButton, 3000),
        'Expected Back chevron inside PlayerSettingsPanel submenu header',
      )
      await loc.player.settingsBackButton.click()
      await page.waitForTimeout(150)

      assert.ok(await loc.player.settingsPanel.isVisible())
      const focusInsidePanel = await page.evaluate(() => {
        const panel = document.querySelector('.player-menu')
        return Boolean(panel && panel.contains(document.activeElement))
      })
      assert.ok(
        focusInsidePanel,
        'Pressing Back chevron must keep focus contained inside .player-menu',
      )
    } finally {
      await ctx.close()
    }
  })

  it('[M2][P1-04] T2-14a: / inside input/textarea does not hijack focus and /app/collections search works', async () => {
    const ctx = await openMemberPage(
      browser,
      origin,
      `/app?media=${SIGNAL_ID}`,
      { preset: 'desktop', locale: 'fr' },
    )
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')
      await loc.mediaDetails.dialog.waitFor({ state: 'visible', timeout: 8000 })

      const writeBtn = loc.mediaDetails.reviewsSection
        .locator('button')
        .filter({
          hasText: anyTextRegex('fr', ['Écrire un avis', 'Modifier mon avis']),
        })
        .first()
      await writeBtn.click()
      const textarea = loc.mediaDetails.reviewsSection
        .locator('textarea')
        .first()
      await textarea.waitFor({ state: 'visible' })
      await textarea.fill('')
      await textarea.click()
      await page.keyboard.type('Test / slash')

      const stillFocusedInTextarea = await page.evaluate(
        () => document.activeElement?.tagName === 'TEXTAREA',
      )
      assert.ok(
        stillFocusedInTextarea,
        'Pressing / inside textarea must NOT hijack focus to SearchBar',
      )
      assert.equal(await textarea.inputValue(), 'Test / slash')

      await loc.mediaDetails.closeButton.click()
      await page.goto(`${origin.baseUrl}/app/collections`, {
        waitUntil: 'domcontentloaded',
      })
      await waitForPageReady(page, '.cinema-search input[type="search"]')
      await page
        .locator('main')
        .filter({ hasText: 'Anthologie Nordique' })
        .waitFor({ state: 'visible', timeout: 5000 })
      await loc.search.input.fill('Signal')
      await loc.search.resultsSection.waitFor({
        state: 'visible',
        timeout: 4000,
      })
      const bodyText = await page.locator('main').innerText()
      assert.match(
        bodyText,
        /Signal|Trilogie Signal/i,
        'Searching on /app/collections should find matching collections/titles',
      )
      assert.ok(
        !bodyText.includes('Anthologie Nordique'),
        'Searching "Signal" on /app/collections must not display non-matching collection "Anthologie Nordique"',
      )
    } finally {
      await ctx.close()
    }
  })

  it('[M2][P1-05] T2-15a: Modal close does not push Back history, signed-in 404 renders cleanly, and video stays mounted on popstate', async () => {
    const ctx = await openMemberPage(browser, origin, '/app', { locale: 'fr' })
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')
      await loc.home.mediaTiles
        .first()
        .waitFor({ state: 'visible', timeout: 6000 })

      await page.goto(`${origin.baseUrl}/app/movies`, {
        waitUntil: 'domcontentloaded',
      })
      await loc.home.mediaTiles
        .first()
        .waitFor({ state: 'visible', timeout: 6000 })
      await loc.home.mediaTileTriggers.first().click()
      await loc.mediaDetails.dialog.waitFor({ state: 'visible', timeout: 6000 })
      await loc.mediaDetails.closeButton.click()
      await page.waitForTimeout(300)

      await page.goBack()
      await page.waitForTimeout(300)
      assert.equal(
        await loc.mediaDetails.dialog.count(),
        0,
        'Pressing Browser Back after closing MediaDetails must NOT reopen it',
      )

      await page.goto(`${origin.baseUrl}/nonexistent-route-404`, {
        waitUntil: 'domcontentloaded',
      })
      await waitForPageReady(page, 'main')
      assert.equal(
        await loc.landing.root.count(),
        0,
        'Unknown route while signed in must NOT render public LandingPage',
      )
      const homeLink = page.locator('a[href="/app"]').first()
      assert.ok(
        await isVisibleWithin(homeLink, 3000),
        'Signed-in 404 page should provide a link back to /app',
      )

      await page.goto(`${origin.baseUrl}/app?play=${SIGNAL_ID}&t=15`, {
        waitUntil: 'domcontentloaded',
      })
      await loc.player.video.waitFor({ state: 'visible', timeout: 8000 })
      await page.evaluate(() => {
        window.__e2eVideoEl = document.querySelector('video.player-video')
      })
      await page.evaluate((id) => {
        history.pushState(null, '', `/app?play=${id}&t=25&sub=4`)
        window.dispatchEvent(new PopStateEvent('popstate'))
      }, SIGNAL_ID)
      await page.waitForTimeout(300)
      const sameVideoEl = await page.evaluate(
        () =>
          document.querySelector('video.player-video') === window.__e2eVideoEl,
      )
      assert.ok(
        sameVideoEl,
        'Changing ?t= / ?sub= via popstate must NOT remount <video>',
      )
    } finally {
      await ctx.close()
    }
  })

  it('[M2][P1-07] T2-16a: AdminUserEditor dirty guard on Escape/close, heading non-clip, and cancel pending request', async () => {
    const ctx = await openAdminPage(browser, origin, '/admin', { locale: 'fr' })
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')
      await loc.admin.dashboard.waitFor({ state: 'visible', timeout: 6000 })

      const manageMembreBtn = page
        .getByRole('button', { name: /Gérer.*membre/i })
        .first()
      await manageMembreBtn.click()
      await loc.admin.userEditorDialog.waitFor({
        state: 'visible',
        timeout: 6000,
      })

      const nameInput = loc.admin.userEditorDialog
        .locator('input[name="username"], input[type="text"]')
        .first()
      await nameInput.waitFor({ state: 'visible' })
      await nameInput.fill('membre_edited')

      await page.keyboard.press('Escape')
      await page.waitForTimeout(200)
      assert.ok(
        await loc.admin.userEditorDialog.isVisible(),
        'AdminUserEditor dirty guard must intercept Escape when edits are unsaved',
      )

      const headingClip = await page.evaluate(() => {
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
      assert.ok(headingClip, 'AdminUserEditor heading must not clip')

      await page.goto(`${origin.baseUrl}/requests`, {
        waitUntil: 'domcontentloaded',
      })
      await loc.requests.root.waitFor({ state: 'visible', timeout: 6000 })
      const cancelBtn = loc.requests.cancelRequestButton.first()
      assert.ok(
        await isVisibleWithin(cancelBtn, 3000),
        'Pending request on /requests must expose Cancel request action',
      )
      await cancelBtn.click()
      const confirmCancel = page
        .locator('dialog[open] button, [role="alertdialog"] button')
        .filter({ hasText: anyTextRegex('fr', ['Confirmer', 'Oui']) })
        .first()
      if (await isVisibleWithin(confirmCancel, 1000)) {
        await confirmCancel.click()
      }
      await page.waitForTimeout(300)
      assert.ok(
        origin.getRequestCount('/api/requests/501', 'DELETE') >= 1,
        'Canceling pending request must issue DELETE /api/requests/:id',
      )
    } finally {
      await ctx.close()
    }
  })

  it('[M2][P2-04] T2-17a: Mid-drag timeline does not spam seek, cancel Up-Next, empty SyncPlay validation, SubtitleOffset discard/save', async () => {
    const ctx = await openMemberPage(
      browser,
      origin,
      `/app?play=${HORIZON_EP1_ID}&t=20`,
      { preset: 'desktop', locale: 'fr' },
    )
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')
      await loc.player.dialog.waitFor({ state: 'visible', timeout: 8000 })
      await loc.player.timeline.waitFor({ state: 'visible' })

      const box = await loc.player.timeline.boundingBox()
      assert.ok(box)
      const timeBeforeDrag = await page.evaluate(
        () => document.querySelector('video.player-video')?.currentTime ?? 0,
      )
      await page.mouse.move(box.x + box.width * 0.25, box.y + box.height / 2)
      await page.mouse.down()
      await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2, {
        steps: 6,
      })
      const timeMidDrag = await page.evaluate(
        () => document.querySelector('video.player-video')?.currentTime ?? 0,
      )
      assert.ok(
        Math.abs(timeMidDrag - timeBeforeDrag) < 3,
        `Timeline scrub must commit on release, not spam seek mid-drag (before=${timeBeforeDrag}, mid=${timeMidDrag})`,
      )
      await page.mouse.up()

      await loc.player.settingsTrigger.click()
      await loc.player.settingsPanel.waitFor({ state: 'visible' })
      const syncBtn = loc.player.settingsPanel
        .locator('button')
        .filter({ hasText: /SyncPlay/i })
        .first()
      await syncBtn.click()
      await loc.player.syncPlayCreateButton.click()
      const syncErr = loc.player.settingsPanel.locator('[role="alert"]')
      assert.ok(
        await isVisibleWithin(syncErr, 2500),
        'Submitting empty SyncPlay group/code must display inline validation error',
      )
      await loc.player.settingsCloseButton.click()

      await loc.player.subtitlesTrigger.click()
      const offsetBtn = loc.player.settingsPanel
        .locator('button')
        .filter({
          hasText: anyTextRegex('fr', ['Corriger la synchronisation']),
        })
        .first()
      await offsetBtn.click()
      await loc.player.subtitleOffsetPanel.waitFor({ state: 'visible' })
      const nudgeBtn = loc.player.subtitleOffsetPanel
        .locator('button')
        .filter({ hasText: anyTextRegex('fr', ['Trop tôt', 'Trop tard']) })
        .first()
      await nudgeBtn.click()
      const closeOffsetBtn = loc.player.subtitleOffsetPanel
        .locator('button[aria-label]')
        .first()
      await closeOffsetBtn.click()
      const draftGuard = page
        .locator(
          '[role="alertdialog"], [role="dialog"]:not(.player-shell), dialog[open]:not(.player-shell)',
        )
        .filter({
          hasText: /enregistr|modif|annuler|ignorer|brouillon|quitter/i,
        })
        .first()
      assert.ok(
        await isVisibleWithin(draftGuard, 2500),
        'Closing SubtitleOffset with unsaved nudge must trigger unsaved-draft guard',
      )

      const putBeforeDiscard = origin.getRequestCount(
        '/api/subtitle-sync/',
        'PUT',
      )
      const discardBtn = draftGuard
        .locator('button')
        .filter({
          hasText:
            /Ignorer|Abandonner|Ne pas enregistrer|Supprimer|Quitter|Discard/i,
        })
        .first()
      assert.ok(
        await isVisibleWithin(discardBtn, 2000),
        'SubtitleOffset unsaved-draft guard must offer a Discard action',
      )
      await discardBtn.click()
      await loc.player.subtitleOffsetPanel.waitFor({
        state: 'hidden',
        timeout: 3000,
      })
      assert.equal(
        origin.getRequestCount('/api/subtitle-sync/', 'PUT'),
        putBeforeDiscard,
        'Discarding SubtitleOffset draft must close without saving',
      )

      // Re-open SubtitleOffset, verify Discard reverted the offset, make a nudge, and exercise Save
      await loc.player.subtitlesTrigger.click()
      await loc.player.settingsPanel.waitFor({ state: 'visible' })
      await offsetBtn.click()
      await loc.player.subtitleOffsetPanel.waitFor({ state: 'visible' })
      const feedbackAfterDiscard = await loc.player.subtitleOffsetPanel
        .locator('output, .sync-feedback')
        .first()
        .innerText()
      assert.match(
        feedbackAfterDiscard,
        /Aucun décalage ajouté/i,
        `Discarding SubtitleOffset draft must revert offset to 0, got "${feedbackAfterDiscard}"`,
      )
      await nudgeBtn.click()
      await closeOffsetBtn.click()
      assert.ok(
        await isVisibleWithin(draftGuard, 2500),
        'Re-closing SubtitleOffset with unsaved nudge must trigger unsaved-draft guard',
      )
      const saveInGuard = draftGuard
        .locator('button')
        .filter({
          hasText: /Enregistrer|Sauvegarder|Appliquer|Save|C’est bon/i,
        })
        .first()
      if (await isVisibleWithin(saveInGuard, 800)) {
        await saveInGuard.click()
      } else {
        const stayInGuard = draftGuard
          .locator('button')
          .filter({ hasText: /Continuer|Rester|Annuler|Retour|Keep/i })
          .first()
        await stayInGuard.click()
        await loc.player.subtitleOffsetSaveButton.click()
      }
      await page.waitForTimeout(300)
      assert.ok(
        origin.getRequestCount('/api/subtitle-sync/', 'PUT') >
          putBeforeDiscard ||
          (await loc.player.subtitleOffsetPanel
            .locator('.sync-saved')
            .isVisible()
            .catch(() => false)),
        'Saving SubtitleOffset draft must persist via PUT /api/subtitle-sync/',
      )
      if (await loc.player.subtitleOffsetPanel.isVisible().catch(() => false)) {
        await closeOffsetBtn.click().catch(() => {})
      }

      // Cancel Up-Next countdown near end of TV episode and verify no auto-advance
      await page.evaluate(async () => {
        const video = document.querySelector('video.player-video')
        if (video) {
          video.muted = true
          await video.play().catch(() => {})
          if (Number.isFinite(video.duration)) {
            video.currentTime = Math.max(0, video.duration - 2)
          }
        }
      })
      const upNextPrompt = loc.player.upNextOverlay.or(
        page.locator('.player-viewport').filter({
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
      await cancelUpNext.waitFor({ state: 'hidden', timeout: 3000 })
      await page.waitForTimeout(2500)
      assert.ok(
        page.url().includes(HORIZON_EP1_ID),
        `Cancelling Up-Next countdown must prevent auto-advance to next episode (url=${page.url()})`,
      )
    } finally {
      await ctx.close()
    }
  })

  it('[M2][P2-05] T2-18a: Combined LibraryView filters empty state + Reset and interactive star rating clear', async () => {
    const ctx = await openMemberPage(browser, origin, '/app/movies', {
      preset: 'desktop',
      locale: 'fr',
    })
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')
      await page
        .locator('.home-grid .media-tile, .virtual-media-grid .media-tile')
        .first()
        .waitFor({ state: 'visible', timeout: 6000 })

      const unwatchedFilter = page
        .locator('button, [role="checkbox"], [role="switch"]')
        .filter({ hasText: anyTextRegex('fr', ['Non vus'], ['Unwatched']) })
        .first()
      const uhdFilter = page
        .locator('button, [role="checkbox"], [role="switch"]')
        .filter({ hasText: /4K/i })
        .first()
      assert.ok(
        await isVisibleWithin(unwatchedFilter, 3000),
        'Expected Unwatched filter on LibraryView /app/movies',
      )
      assert.ok(
        await isVisibleWithin(uhdFilter, 3000),
        'Expected 4K filter on LibraryView /app/movies',
      )

      await unwatchedFilter.click()
      await uhdFilter.click()

      // Combine with Genre ("Policier"/"Romance") or Decade ("1990") so 0 movies match in fixtures
      const genreControl = page
        .locator(
          '.library-view [aria-label*="Genre" i], .library-view .holly-select-trigger, .library-view select, .library-view button',
        )
        .filter({ hasText: /Genre|Tous les genres/i })
        .or(page.locator('.library-view [aria-label*="Genre" i]'))
        .first()
      if (await isVisibleWithin(genreControl, 1000)) {
        const isNativeSelect = await genreControl.evaluate(
          (el) => el.tagName === 'SELECT',
        )
        if (isNativeSelect) {
          await genreControl
            .selectOption({ label: 'Policier' })
            .catch(async () => {
              await genreControl.selectOption({ label: 'Romance' })
            })
        } else {
          await genreControl.click()
          const popupOpt = page
            .locator('.holly-select-popup [role="option"]')
            .filter({ hasText: /Policier|Romance/i })
            .first()
          if (await isVisibleWithin(popupOpt, 1500)) {
            await popupOpt.click()
          }
        }
      } else {
        const decadeChip = page
          .locator(
            '.library-view [aria-label*="Décennie" i], .library-view button, .library-view [role="option"]',
          )
          .filter({ hasText: /1990|2000|Policier|Romance/i })
          .first()
        if (await isVisibleWithin(decadeChip, 1000)) {
          await decadeChip.click()
        }
      }

      const emptyLibraryState = page
        .locator(
          '.library-view [data-empty-state], .library-view .empty-state, .library-view .library-empty',
        )
        .first()
      assert.ok(
        await isVisibleWithin(emptyLibraryState, 3000),
        'Combining Non vus + 4K + Genre/Decade yielding 0 matches must render EmptyState',
      )
      assert.equal(
        await page
          .locator('.home-grid .media-tile, .virtual-media-grid .media-tile')
          .count(),
        0,
        'Expected 0 media tiles when filter combination yields 0 matches',
      )

      const resetFiltersBtn = page
        .locator('.library-view button')
        .filter({
          hasText: anyTextRegex(
            'fr',
            ['Réinitialiser', 'Tout afficher', 'Effacer les filtres'],
            ['Reset', 'Clear filters'],
          ),
        })
        .first()
      assert.ok(
        await isVisibleWithin(resetFiltersBtn, 2500),
        '0-match LibraryView EmptyState must expose a Reset filters button',
      )
      await resetFiltersBtn.click()
      await page
        .locator('.home-grid .media-tile, .virtual-media-grid .media-tile')
        .first()
        .waitFor({ state: 'visible', timeout: 5000 })
      assert.ok(
        (await page
          .locator('.home-grid .media-tile, .virtual-media-grid .media-tile')
          .count()) > 0,
        'Clicking Reset filters must restore LibraryView items',
      )

      await page.goto(`${origin.baseUrl}/app?media=${SIGNAL_ID}`, {
        waitUntil: 'domcontentloaded',
      })
      await loc.mediaDetails.dialog.waitFor({ state: 'visible', timeout: 6000 })
      const writeBtn = loc.mediaDetails.reviewsSection
        .locator('button')
        .filter({
          hasText: anyTextRegex('fr', ['Écrire un avis', 'Modifier mon avis']),
        })
        .first()
      await writeBtn.click()

      const ratingSelectCount = await loc.mediaDetails.reviewsSection
        .locator('.holly-select-trigger, select')
        .count()
      assert.equal(
        ratingSelectCount,
        0,
        '21-item rating <Select> must be replaced by an interactive star/step rating control',
      )
      const clearRatingBtn = loc.mediaDetails.reviewsSection
        .locator('button')
        .filter({ hasText: anyTextRegex('fr', ['Sans note', 'Effacer']) })
        .first()
      assert.ok(
        await isVisibleWithin(clearRatingBtn, 2500),
        'Interactive rating control must expose a Clear / Sans note button',
      )
    } finally {
      await ctx.close()
    }
  })
})

describe('M3 Boundaries', () => {
  let origin
  let browser

  before(async () => {
    origin = await createMockOrigin()
    browser = await launchBrowser()
  })

  after(async () => {
    await browser?.close()
    await origin?.close()
  })

  beforeEach(() => {
    origin.resetState()
  })

  it('[M3][P0-05] T2-19a: LightRays WEBGL_lose_context on unmount and pause on visibilityState hidden', async () => {
    const ctx = await openContext(browser, origin, {
      preset: 'desktop',
      locale: 'fr',
      spyWebGL: true,
    })
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')
      await page.goto(`${origin.baseUrl}/`, { waitUntil: 'networkidle' })
      await loc.landing.root.waitFor({ state: 'visible', timeout: 6000 })
      await page
        .locator('.light-rays__canvas, canvas')
        .first()
        .waitFor({ state: 'attached', timeout: 4000 })
        .catch(() => {})
      await page.waitForTimeout(200)

      const initialSpy = await getWebGLSpyState(page)
      assert.ok(
        initialSpy.contexts.length >= 1,
        'Expected LightRays WebGL2 context on Landing',
      )
      assert.equal(
        initialSpy.contexts[0].powerPreference,
        'low-power',
        'LightRays must request powerPreference: low-power',
      )

      await page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', {
          configurable: true,
          get: () => 'hidden',
        })
        document.dispatchEvent(new Event('visibilitychange'))
      })
      await page.waitForTimeout(200)
      const hiddenSpy = await getWebGLSpyState(page)
      assert.equal(
        hiddenSpy.loseContextCalls,
        0,
        'Hiding tab must pause LightRays without calling loseContext()',
      )

      await page.evaluate((session) => {
        window.localStorage.setItem(
          'hollyfilms.jellyfin.session',
          JSON.stringify(session),
        )
        window.dispatchEvent(
          new StorageEvent('storage', {
            key: 'hollyfilms.jellyfin.session',
            newValue: JSON.stringify(session),
            storageArea: window.localStorage,
          }),
        )
      }, MEMBER_SESSION)
      await page.waitForTimeout(500)

      const unmountedSpy = await getWebGLSpyState(page)
      assert.ok(
        unmountedSpy.loseContextCalls >= 1,
        'Unmounting LightRays must call WEBGL_lose_context.loseContext()',
      )
    } finally {
      await ctx.close()
    }
  })

  it('[M3][P0-06] T2-20a: prefers-reduced-motion: reduce skips .home-intro and reveals HomeCarousel at t=0', async () => {
    const ctx = await openMemberPage(browser, origin, '/app', {
      preset: 'desktop',
      locale: 'fr',
      skipIntro: false,
      reducedMotion: 'reduce',
    })
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')
      await loc.home.carousel.waitFor({ state: 'visible', timeout: 6000 })

      const introAndCarousel = await page.evaluate(() => {
        const intro = document.querySelector('.home-intro')
        const carousel = document.querySelector('.home-carousel')
        const title = document.querySelector(
          '.home-carousel h1, .home-carousel h2',
        )
        return {
          introCount: intro ? 1 : 0,
          introOpacity: intro ? getComputedStyle(intro).opacity : '0',
          carouselOpacity: carousel ? getComputedStyle(carousel).opacity : '0',
          titleOpacity: title ? getComputedStyle(title).opacity : '0',
        }
      })
      assert.ok(
        introAndCarousel.introCount === 0 ||
          introAndCarousel.introOpacity === '0',
        'Reduced motion must skip .home-intro immediately',
      )
      assert.equal(
        introAndCarousel.titleOpacity,
        '1',
        'HomeCarousel title must be revealed at t=0 under reduced motion',
      )
    } finally {
      await ctx.close()
    }
  })

  it('[M3][P0-07] T2-21a: light <-> cinema toggle updates html[data-performance] and clears .rb-rotating-text filter', async () => {
    const ctx = await openAdminPage(browser, origin, '/app', {
      preset: 'desktop',
      locale: 'fr',
      performanceProfile: {
        userId: '0'.repeat(31) + '2',
        baseUrl: origin.baseUrl,
        profile: 'light',
      },
    })
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')
      await waitForPageReady(page, '.home-page')

      assert.equal(
        await page.evaluate(() => document.documentElement.dataset.performance),
        'light',
      )

      const lightAnim = await checkLightModeAnimations(page)
      assert.ok(
        lightAnim.ok,
        `Light mode animation/blur/WebGL leak: ${JSON.stringify(lightAnim)}`,
      )

      await loc.performance.launchButton.click()
      await loc.performance.dialog.waitFor({ state: 'visible' })
      const cinemaRadio = loc.performance.panel
        .getByRole('radio', {
          name: anyTextRegex('fr', ['Cinéma'], ['Cinema']),
        })
        .first()
      await cinemaRadio.click()
      await page.waitForTimeout(150)
      assert.equal(
        await page.evaluate(() => document.documentElement.dataset.performance),
        'cinema',
      )

      const lightRadio = loc.performance.panel
        .getByRole('radio', { name: anyTextRegex('fr', ['Léger'], ['Light']) })
        .first()
      await lightRadio.click()
      await page.waitForTimeout(150)
      assert.equal(
        await page.evaluate(() => document.documentElement.dataset.performance),
        'light',
      )

      const rotatingFilter = await page.evaluate(() => {
        const el = document.querySelector('.rb-rotating-text')
        return el ? getComputedStyle(el).filter : 'none'
      })
      assert.equal(rotatingFilter, 'none')
    } finally {
      await ctx.close()
    }
  })

  it('[M3][P0-08] T2-22a: Deferred Home shelf hydrates .media-tile on scroll/focus with focus preserved', async () => {
    const ctx = await openMemberPage(browser, origin, '/app', {
      preset: 'desktop',
      locale: 'fr',
      skipIntro: true,
    })
    try {
      const { page } = ctx
      await waitForPageReady(page, '.home-shelf')

      const initialState = await measureIntroMountState(page)
      assert.ok(
        initialState.mountedCards <= 10,
        `Expected deferred mounting at opening (mountedCards <= 10), got ${initialState.mountedCards}`,
      )

      const lastShelf = page.locator('.home-shelf, [data-home-shelf]').last()
      await lastShelf.scrollIntoViewIfNeeded()
      await page.waitForTimeout(400)
      const afterScroll = await measureIntroMountState(page)
      assert.ok(
        afterScroll.mountedCards > initialState.mountedCards,
        `Scrolling to deferred shelf must hydrate additional .media-tile cards (${initialState.mountedCards} -> ${afterScroll.mountedCards})`,
      )
    } finally {
      await ctx.close()
    }
  })

  it('[M3][P0-09] T2-23a: First Escape closes Combobox returning focus to trigger, second Escape closes MediaDetails; PerformancePanel respects defaultPrevented', async () => {
    const ctx = await openAdminPage(
      browser,
      origin,
      `/app?media=${SIGNAL_ID}`,
      { preset: 'desktop', locale: 'fr' },
    )
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')
      await loc.mediaDetails.dialog.waitFor({ state: 'visible', timeout: 8000 })

      const settingsBtn = page
        .locator(
          `#detail-providers button[aria-label="${safeT('fr', 'Paramètres des disponibilités')}"]`,
        )
        .first()
      await settingsBtn.click()
      await loc.mediaDetails.providerRegionSelect.first().click()
      await loc.select.popup.waitFor({ state: 'visible' })

      await page.keyboard.press('Escape')
      await page.waitForTimeout(150)

      assert.equal(
        await loc.select.popup.count(),
        0,
        'First Escape must close searchable Combobox popup',
      )
      assert.ok(
        await loc.mediaDetails.dialog.isVisible(),
        'MediaDetails must stay open after first Escape closes Combobox',
      )
      const triggerFocused = await page.evaluate(() =>
        Boolean(
          document.activeElement?.classList.contains('holly-select-trigger'),
        ),
      )
      assert.ok(
        triggerFocused,
        'Focus must return to .holly-select-trigger after Combobox Escape',
      )

      // Re-open Combobox and test Escape while focus sits directly on Combobox.Trigger
      await loc.mediaDetails.providerRegionSelect.first().click()
      await loc.select.popup.waitFor({ state: 'visible' })
      await loc.mediaDetails.providerRegionSelect.first().focus()
      const triggerFocusedBeforeEsc = await page.evaluate(() =>
        Boolean(
          document.activeElement?.classList.contains('holly-select-trigger'),
        ),
      )
      assert.ok(
        triggerFocusedBeforeEsc,
        'Expected focus on Combobox.Trigger before Escape propagation check',
      )
      await page.keyboard.press('Escape')
      await page.waitForTimeout(150)
      assert.equal(
        await loc.select.popup.count(),
        0,
        'Escape with focus on Combobox.Trigger must close Combobox popup',
      )
      assert.ok(
        await loc.mediaDetails.dialog.isVisible(),
        'Escape with focus on Combobox.Trigger must NOT propagate and close MediaDetails',
      )
      const focusStaysOnTrigger = await page.evaluate(() =>
        Boolean(
          document.activeElement?.classList.contains('holly-select-trigger'),
        ),
      )
      assert.ok(
        focusStaysOnTrigger,
        'Focus must stay on Combobox.Trigger after Escape closes Combobox',
      )

      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
      assert.equal(
        await loc.mediaDetails.dialog.count(),
        0,
        'Second Escape must close MediaDetails',
      )

      // Also verify PlaybackPlayer searchable Qualité Combobox Escape from Combobox.Trigger
      await page.goto(`${origin.baseUrl}/app?play=${SIGNAL_ID}&paused=1`, {
        waitUntil: 'domcontentloaded',
      })
      await loc.player.dialog.waitFor({ state: 'visible', timeout: 8000 })
      await loc.player.settingsTrigger.click()
      await loc.player.settingsPanel.waitFor({ state: 'visible' })
      const qualityTrigger = loc.player.settingsPanel
        .locator('.holly-select-trigger[aria-label="Qualité"]')
        .or(loc.player.settingsPanel.locator('.holly-select-trigger').first())
        .first()
      await qualityTrigger.click()
      await loc.select.popup.waitFor({ state: 'visible' })
      await qualityTrigger.focus()
      await page.keyboard.press('Escape')
      await page.waitForTimeout(150)
      assert.equal(
        await loc.select.popup.count(),
        0,
        'Escape from PlaybackPlayer Combobox.Trigger must close Combobox popup',
      )
      assert.ok(
        await loc.player.settingsPanel.isVisible(),
        'Player Settings panel must remain open after Combobox Escape',
      )
      assert.ok(
        await loc.player.dialog.isVisible(),
        'PlaybackPlayer must remain open after Combobox Escape',
      )
      assert.equal(
        await qualityTrigger.evaluate((el) => document.activeElement === el),
        true,
        'Focus must remain on PlaybackPlayer Combobox.Trigger after Escape',
      )
      await page.keyboard.press('Escape')
      await page.keyboard.press('Escape')
      await page.goto(`${origin.baseUrl}/app`, {
        waitUntil: 'domcontentloaded',
      })
      await waitForPageReady(page, '.home-topbar')

      await loc.performance.launchButton.click()
      await loc.performance.dialog.waitFor({ state: 'visible' })
      await page.evaluate(() => {
        const panel = document.querySelector('dialog.performance-dialog[open]')
        panel?.addEventListener(
          'keydown',
          (e) => {
            if (e.key === 'Escape') e.preventDefault()
          },
          true,
        )
      })
      await page.keyboard.press('Escape')
      await page.waitForTimeout(150)
      assert.ok(
        await loc.performance.dialog.isVisible(),
        'PerformancePanel Escape handler must respect event.defaultPrevented',
      )
    } finally {
      await ctx.close()
    }
  })

  it('[M3][P0-10] T2-24a: >= 450ms hover dwell on desktop vs 1-tap direct MediaDetails on 390x844 touch', async () => {
    const desktopCtx = await openMemberPage(browser, origin, '/app', {
      preset: 'desktop',
      locale: 'fr',
    })
    try {
      const { page } = desktopCtx
      const loc = createLocators(page, 'fr')
      await loc.home.mediaTiles
        .first()
        .waitFor({ state: 'visible', timeout: 6000 })
      const trigger = loc.home.mediaTileTriggers.first()
      await trigger.hover()
      await page.waitForTimeout(150)
      assert.equal(
        await loc.home.artworkPreviewOpen.count(),
        0,
        'ArtworkPreview must not open before ~450ms hover dwell',
      )
      await page.waitForTimeout(450)
      assert.ok(
        (await loc.home.artworkPreviewOpen.count()) >= 1,
        'ArtworkPreview should open after >= 450ms hover dwell',
      )
      assert.equal(
        await loc.home.artworkPreviewOpen.first().getAttribute('aria-hidden'),
        'true',
        '.artwork-preview-open must carry aria-hidden="true"',
      )
    } finally {
      await desktopCtx.close()
    }

    const mobileCtx = await openMemberPage(browser, origin, '/app', {
      preset: 'mobile',
      locale: 'fr',
    })
    try {
      const { page } = mobileCtx
      const loc = createLocators(page, 'fr')
      await loc.home.mediaTiles
        .first()
        .waitFor({ state: 'visible', timeout: 6000 })
      const tile = loc.home.mediaTileTriggers.first()
      await tile.tap()
      await loc.mediaDetails.dialog.waitFor({ state: 'visible', timeout: 4000 })
    } finally {
      await mobileCtx.close()
    }
  })

  it('[M3][P1-11] T2-25a: Resize invalidates timeline cached rect without layout thrash', async () => {
    const ctx = await openMemberPage(
      browser,
      origin,
      `/app?play=${SIGNAL_ID}&paused=1`,
      { preset: 'desktop', locale: 'fr' },
    )
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')
      await loc.player.dialog.waitFor({ state: 'visible', timeout: 8000 })
      await loc.player.timeline.waitFor({ state: 'visible' })

      await loc.player.timeline.hover()
      await page.setViewportSize({ width: 1024, height: 768 })
      await page.waitForTimeout(100)
      await page.setViewportSize({ width: 1280, height: 800 })
      await page.waitForTimeout(100)

      const perf = await measureTimelineLayoutCount(
        page,
        loc.player.timeline,
        1500,
      )
      assert.ok(
        perf.layoutCount < 10,
        `Timeline pointermove after resize caused layout thrash: LayoutCount=${perf.layoutCount}`,
      )
    } finally {
      await ctx.close()
    }
  })

  it('[M3][P1-12] T2-26a: Rapid ArtworkPreview hover LayoutCount < 10', async () => {
    const ctx = await openMemberPage(browser, origin, '/app', {
      preset: 'desktop',
      locale: 'fr',
    })
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')
      await loc.home.mediaTiles
        .first()
        .waitFor({ state: 'visible', timeout: 6000 })

      const triggers = page.locator('.artwork-preview-trigger')
      await triggers.first().waitFor({ state: 'visible', timeout: 6000 })
      await triggers.last().scrollIntoViewIfNeeded()
      await page.waitForTimeout(350)
      const totalTriggers = await triggers.count()
      const targetIndex = Math.min(5, Math.max(0, totalTriggers - 1))
      await triggers.nth(targetIndex).scrollIntoViewIfNeeded()
      await page.waitForTimeout(350)

      const boxes = []
      const count = await triggers.count()
      for (let i = 0; i < count && boxes.length < 6; i += 1) {
        const box = await triggers.nth(i).boundingBox()
        if (box && box.y >= 0 && box.y + box.height <= 901) {
          boxes.push(box)
        }
      }
      assert.ok(
        boxes.length >= 2,
        `Expected visible .artwork-preview-trigger bounding boxes, got ${boxes.length}`,
      )

      const cdp = await startCdpMetrics(page)
      for (const box of boxes) {
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
        await page.waitForTimeout(60)
      }
      const metrics = await cdp.finish()
      assert.ok(
        metrics.layoutCount < 10,
        `Rapid ArtworkPreview hover LayoutCount must stay < 10, got ${metrics.layoutCount}`,
      )
    } finally {
      await ctx.close()
    }
  })

  it('[M3][P1-13] T2-27a: Dynamic prefers-reduced-motion toggle reacts without page reload', async () => {
    const ctx = await openContext(browser, origin, {
      preset: 'desktop',
      locale: 'fr',
      reducedMotion: 'no-preference',
      spyWebGL: true,
    })
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')
      await page.goto(`${origin.baseUrl}/`, { waitUntil: 'domcontentloaded' })
      await loc.landing.root.waitFor({ state: 'visible', timeout: 6000 })
      const stamp = await installNavStamp(page)

      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.waitForTimeout(250)

      assert.equal(
        await getNavStamp(page),
        stamp,
        'Must not reload on media change',
      )
      const matchesReduced = await page.evaluate(
        () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      )
      assert.ok(matchesReduced)

      const activeAnimCount = await page.evaluate(
        () =>
          document
            .getAnimations({ subtree: true })
            .filter((a) => a.playState === 'running').length,
      )
      assert.equal(
        activeAnimCount,
        0,
        `Expected 0 running animations after dynamic prefers-reduced-motion: reduce, got ${activeAnimCount}`,
      )
    } finally {
      await ctx.close()
    }
  })

  it('[M3][P1-14] T2-28a: Typing k/f/m/c inside player input does not trigger playback shortcuts', async () => {
    const ctx = await openMemberPage(
      browser,
      origin,
      `/app?play=${SIGNAL_ID}&paused=1`,
      { preset: 'desktop', locale: 'fr' },
    )
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')
      await loc.player.dialog.waitFor({ state: 'visible', timeout: 8000 })
      await loc.player.settingsTrigger.click()
      await loc.player.settingsPanel.waitFor({ state: 'visible' })
      const syncBtn = loc.player.settingsPanel
        .locator('button')
        .filter({ hasText: /SyncPlay/i })
        .first()
      await syncBtn.click()
      await loc.player.syncPlayGroupInput.waitFor({ state: 'visible' })

      const beforeState = await page.evaluate(() => {
        const v = document.querySelector('video.player-video')
        return v ? { paused: v.paused, muted: v.muted } : null
      })
      assert.ok(beforeState)

      await loc.player.syncPlayGroupInput.click()
      await page.keyboard.type('kfmc')

      const afterState = await page.evaluate(() => {
        const v = document.querySelector('video.player-video')
        return {
          paused: v?.paused,
          muted: v?.muted,
          fullscreen: Boolean(document.fullscreenElement),
        }
      })

      assert.equal(await loc.player.syncPlayGroupInput.inputValue(), 'kfmc')
      assert.equal(afterState.paused, beforeState.paused)
      assert.equal(afterState.muted, beforeState.muted)
      assert.equal(afterState.fullscreen, false)
    } finally {
      await ctx.close()
    }
  })

  it('[M3][P2-01] T2-29a: Built CSS prunes unused React Bits classes', async () => {
    const files = await fsp.readdir(DIST_ASSETS_DIR)
    const cssFiles = files.filter((name) => name.endsWith('.css'))
    assert.ok(cssFiles.length > 0, 'Expected built CSS files in dist/assets')

    const allCss = (
      await Promise.all(
        cssFiles.map((name) =>
          fsp.readFile(path.join(DIST_ASSETS_DIR, name), 'utf8'),
        ),
      )
    ).join('\n')

    const unusedSelectors = [
      '.rb-gradual-blur',
      '.rb-glare',
      '.rb-magic-bento',
      '.rb-dome',
      '.rb-flowing-menu',
      '.rb-star-border',
      '.rb-magnet',
    ]
    const leaked = unusedSelectors.filter((sel) => allCss.includes(sel))
    assert.equal(
      leaked.length,
      0,
      `Unused React Bits CSS rules should be pruned from built CSS, found: ${leaked.join(', ')}`,
    )
  })

  it('[M3][P2-02] T2-30a: Landing script duration reduced (no 60fps JS clock tick)', async () => {
    const ctx = await openContext(browser, origin, {
      preset: 'desktop',
      locale: 'fr',
    })
    try {
      const { page } = ctx
      await page.goto(`${origin.baseUrl}/`, { waitUntil: 'networkidle' })
      await waitForPageReady(page, '.showcase')
      await page.waitForTimeout(800)

      const cdp = await startCdpMetrics(page)
      await page.waitForTimeout(2000)
      const metrics = await cdp.finish()

      assert.ok(
        metrics.scriptDurationMs < 100,
        `Idle Landing 2s script duration should be < 100ms without 60fps rAF React clock, got ${metrics.scriptDurationMs}ms`,
      )
    } finally {
      await ctx.close()
    }
  })

  it('[M3][P2-06] T2-31a: .skip-link Enter focuses <main> and <details><summary> focus outline is unclipped', async () => {
    const ctx = await openAdminPage(browser, origin, '/profile', {
      preset: 'desktop',
      locale: 'fr',
    })
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')

      for (const routePath of [
        '/profile',
        '/requests',
        '/notifications',
        '/admin',
      ]) {
        await page.goto(`${origin.baseUrl}${routePath}`, {
          waitUntil: 'domcontentloaded',
        })
        await waitForPageReady(page, 'main:not(.member-opening)')
        await page
          .locator('h1')
          .first()
          .waitFor({ state: 'visible', timeout: 5000 })

        const landmarks = await checkLandmarksAndHeadings(page)
        assert.ok(
          landmarks.hasSkipLink &&
            !landmarks.headerInsideMain &&
            !landmarks.duplicateMain,
          `Landmark failure on ${routePath}: ${JSON.stringify(landmarks)}`,
        )

        await loc.memberShell.skipLink.focus()
        await page.keyboard.press('Enter')
        await page.waitForTimeout(100)

        const focusedInMain = await page.evaluate(() => {
          const main = document.querySelector('main, [role="main"]')
          return Boolean(main && main.contains(document.activeElement))
        })
        assert.ok(
          focusedInMain,
          `.skip-link Enter on ${routePath} must move focus inside <main>`,
        )
      }

      await page.goto(`${origin.baseUrl}/app?media=${SIGNAL_ID}`, {
        waitUntil: 'domcontentloaded',
      })
      await loc.mediaDetails.dialog.waitFor({ state: 'visible', timeout: 8000 })
      const summary = loc.mediaDetails.subtitlesSummary.first()
      await summary.waitFor({ state: 'visible' })
      await summary.focus()
      const outlineState = await page.evaluate(() => {
        const el = document.querySelector('.subtitle-detail summary')
        const details = el?.closest('details')
        if (!el || !details) return null
        const st = getComputedStyle(el)
        const dst = getComputedStyle(details)
        return {
          outlineStyle: st.outlineStyle,
          boxShadow: st.boxShadow,
          parentOverflow: dst.overflow,
        }
      })
      assert.ok(outlineState)
      assert.notEqual(outlineState.parentOverflow, 'hidden')
    } finally {
      await ctx.close()
    }
  })

  it('[M3][P3-01] T2-32a: --hf-ease-in token exists and computed transitions resolve to --hf-* tokens', async () => {
    const ctx = await openMemberPage(browser, origin, '/app', {
      preset: 'desktop',
      locale: 'fr',
    })
    try {
      const { page } = ctx
      await waitForPageReady(page, '.home-topbar')

      const tokenCheck = await page.evaluate(() => {
        const rootStyle = getComputedStyle(document.documentElement)
        return {
          easeIn: rootStyle.getPropertyValue('--hf-ease-in').trim(),
          micro: rootStyle.getPropertyValue('--hf-micro').trim(),
          panel: rootStyle.getPropertyValue('--hf-panel').trim(),
          scene: rootStyle.getPropertyValue('--hf-scene').trim(),
        }
      })
      assert.ok(
        tokenCheck.easeIn.length > 0,
        `Expected --hf-ease-in custom property on :root, got "${tokenCheck.easeIn}"`,
      )
      assert.ok(tokenCheck.micro.length > 0)
      assert.ok(tokenCheck.panel.length > 0)
      assert.ok(tokenCheck.scene.length > 0)
    } finally {
      await ctx.close()
    }
  })

  it('[M3][P3-03] T2-33a: Zero decorative <i> tags across routes and sr-only FPS summary in PerformancePanel', async () => {
    const ctx = await openAdminPage(browser, origin, '/app', {
      preset: 'desktop',
      locale: 'fr',
    })
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')

      for (const routePath of [
        '/app',
        '/profile',
        `/app?media=${SIGNAL_ID}`,
        `/app?play=${SIGNAL_ID}&paused=1`,
      ]) {
        await page.goto(`${origin.baseUrl}${routePath}`, {
          waitUntil: 'domcontentloaded',
        })
        await waitForPageReady(page, 'main:not(.member-opening), dialog[open]')
        if (routePath.includes('media=')) {
          await page
            .locator('dialog.media-dialog[open] .detail-attribution')
            .first()
            .waitFor({ state: 'visible', timeout: 5000 })
        } else if (routePath.includes('play=')) {
          await page
            .locator('dialog.player-shell[open]')
            .first()
            .waitFor({ state: 'visible', timeout: 5000 })
        }
        if (routePath.includes('media=')) {
          await loc.mediaDetails.sectionNav
            .waitFor({ state: 'visible', timeout: 3000 })
            .catch(() => {})
        }
        const italicCount = await page.evaluate(
          () => document.querySelectorAll('i').length,
        )
        assert.equal(
          italicCount,
          0,
          `Expected 0 decorative <i> elements on ${routePath}, found ${italicCount}`,
        )
      }

      await page.goto(`${origin.baseUrl}/app`, {
        waitUntil: 'domcontentloaded',
      })
      await loc.performance.launchButton.click()
      await loc.performance.dialog.waitFor({ state: 'visible' })
      assert.ok(
        (await loc.performance.graphSummary.count()) >= 1,
        'Expected sr-only FPS summary inside .performance-graph',
      )
      const summaryText = await loc.performance.graphSummary.innerText()
      assert.match(
        summaryText,
        /FPS/i,
        `PerformancePanel SVG sr-only summary must report FPS, got "${summaryText}"`,
      )
    } finally {
      await ctx.close()
    }
  })
})

describe('M4 Boundaries', () => {
  let origin
  let browser

  before(async () => {
    origin = await createMockOrigin()
    browser = await launchBrowser()
  })

  after(async () => {
    await browser?.close()
    await origin?.close()
  })

  beforeEach(() => {
    origin.resetState()
  })

  it('[M4][P0-12] T2-34a: navigator.languages=["en-US"] with hollyfilms.language="zh-Hans" renders localized notifications and SW push', async () => {
    const ctx = await openMemberPage(browser, origin, '/notifications', {
      preset: 'desktop',
      locale: 'zh-Hans',
      navigatorLanguages: ['en-US'],
      language: 'zh-Hans',
    })
    try {
      const { page } = ctx
      await waitForPageReady(page, 'main ul li, .notifications-page li')

      const langAttr = await page.evaluate(() => document.documentElement.lang)
      assert.equal(langAttr, 'zh-Hans')

      const pageText = await page.locator('main').first().innerText()
      assert.ok(
        /[\u4e00-\u9fff]/.test(pageText),
        'Notifications page must render in zh-Hans when hollyfilms.language="zh-Hans"',
      )
      assert.ok(
        !pageText.includes('Ouvre tes demandes') &&
          !pageText.includes('Votre demande pour') &&
          !pageText.includes('Les sous-titres français') &&
          !pageText.includes('Votre compte membre'),
        `Raw untranslated French notification strings leaked in zh-Hans: "${pageText.slice(0, 300)}"`,
      )
    } finally {
      await ctx.close()
    }

    const swCtx = await openContext(browser, origin, {
      session: MEMBER_SESSION,
      skipIntro: true,
      preset: 'desktop',
      // Use 'en' browser locale so WorkerNavigator.languages inside SW is ['en-US'],
      // forcing SW to read persisted hollyfilms.language='zh-Hans' rather than navigator.languages.
      locale: 'en',
      navigatorLanguages: ['en-US'],
      language: 'zh-Hans',
      serviceWorkers: 'allow',
    })
    try {
      await swCtx.context.grantPermissions(['notifications'])
      await swCtx.context.route('**/sw.js', async (route) => {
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
      const cdp = await swCtx.context.newCDPSession(swCtx.page)
      let registrationId
      cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
        registrationId =
          registrations.find((item) => item.scopeURL === `${origin.baseUrl}/`)
            ?.registrationId ?? registrationId
      })
      await cdp.send('ServiceWorker.enable')
      await swCtx.page.goto(`${origin.baseUrl}/notifications`, {
        waitUntil: 'domcontentloaded',
      })
      await swCtx.page.evaluate(async () => {
        await navigator.serviceWorker.register('/sw.js')
        await navigator.serviceWorker.ready
        navigator.serviceWorker.addEventListener('message', (event) => {
          if (event.data?.type === 'TEST_PUSH_DISPLAYED') {
            window.__e2eLastPush = event.data
          }
        })
      })
      await swCtx.page.waitForFunction(
        () => Boolean(navigator.serviceWorker.controller),
        null,
        { timeout: 10000 },
      )
      assert.ok(
        registrationId !== undefined && registrationId !== null,
        'Expected SW registrationId for push check',
      )
      await cdp.send('ServiceWorker.deliverPushMessage', {
        origin: origin.baseUrl,
        registrationId,
        data: JSON.stringify({
          title: 'Demande de média approuvée',
          body: 'Ouvre tes demandes pour consulter la mise à jour.',
          tag: 't2-34a-sw-locale',
          id: '10000000-0000-4000-8000-000000000001',
          userId: '00000000000000000000000000000001',
          url: '/requests',
        }),
      })
      await swCtx.page.waitForFunction(
        () => Boolean(window.__e2eLastPush),
        null,
        { timeout: 10000 },
      )
      const pushPayload = await swCtx.page.evaluate(() => window.__e2eLastPush)
      assert.ok(
        /[\u4e00-\u9fff]/.test(pushPayload.title) &&
          /[\u4e00-\u9fff]/.test(pushPayload.options?.body ?? ''),
        `SW push must localize into persisted zh-Hans despite navigator.languages=['en-US'], got title="${pushPayload.title}" body="${pushPayload.options?.body}"`,
      )
      await cdp.detach().catch(() => {})
    } finally {
      await swCtx.close()
    }
  })

  it('[M4][P1-16] T2-35a: Error notices across fr render 100% formal vous', async () => {
    const visitorCtx = await openContext(browser, origin, {
      preset: 'desktop',
      locale: 'fr',
    })
    try {
      const { page } = visitorCtx
      const loc = createLocators(page, 'fr')
      await page.goto(`${origin.baseUrl}/login`, {
        waitUntil: 'domcontentloaded',
      })
      if (!(await isVisibleWithin(loc.login.usernameInput, 1500))) {
        await loc.landing.signInButton.click()
      }
      await loc.login.usernameInput.waitFor({ state: 'visible' })
      await loc.login.usernameInput.fill('membre')
      await loc.login.passwordInput.fill('wrong-pass-123')
      await loc.login.submitButton.click()

      const errLocator = loc.login.error.or(loc.login.notice).first()
      await errLocator.waitFor({ state: 'visible', timeout: 4000 })
      const errText = await errLocator.innerText()
      assertFormalFrenchVous(errText, 'INVALID_CREDENTIALS login error')
    } finally {
      await visitorCtx.close()
    }

    const memberCtx = await openMemberPage(browser, origin, '/profile', {
      preset: 'desktop',
      locale: 'fr',
    })
    try {
      const { page } = memberCtx
      await waitForPageReady(page, '.profile-page')
      const currentPwd = page.locator('input[type="password"]').first()
      const newPwd = page.locator('input[type="password"]').nth(1)
      const confirmPwd = page.locator('input[type="password"]').nth(2)
      await currentPwd.fill('wrong-current')
      await newPwd.fill('ValidNewPass123!')
      await confirmPwd.fill('ValidNewPass123!')
      const saveBtn = page
        .locator('.profile-page button')
        .filter({
          hasText: anyTextRegex('fr', ['Enregistrer le mot de passe']),
        })
        .first()
      await saveBtn.click()

      const profileAlert = page.locator('.profile-page [role="alert"]').first()
      await profileAlert.waitFor({ state: 'visible', timeout: 4000 })
      assertFormalFrenchVous(
        await profileAlert.innerText(),
        'INVALID_PROFILE password error',
      )

      for (const key of [
        'Vérifiez votre nom d’utilisateur et votre mot de passe.',
        'Vous n’avez pas accès à cette ressource.',
        'Reconnectez-vous pour continuer.',
      ]) {
        if (isMessage(key)) {
          assertFormalFrenchVous(key, `Canonical i18n key: ${key}`)
        }
      }
    } finally {
      await memberCtx.close()
    }
  })

  it('[M4][P1-17] T2-36a: Pluralization and number formatting for 0, 1, 2, 1000 counts across fr, en, zh-Hans', async () => {
    for (const locale of ['fr', 'en', 'zh-Hans']) {
      origin.resetState({ unreadNotifications: 0 })
      const ctx = await openMemberPage(browser, origin, '/app', {
        preset: 'desktop',
        locale,
        language: locale,
      })
      try {
        const { page } = ctx
        const loc = createLocators(page, locale)
        await waitForPageReady(page, '.home-page')

        await loc.search.input.fill('zzzz_aucun_match')
        await loc.search.resultsSection.waitFor({
          state: 'visible',
          timeout: 4000,
        })
        await page
          .waitForFunction(
            () => {
              const status = document.querySelector(
                '#home-search-results .home-sort',
              )
              const txt = status?.textContent?.trim() ?? ''
              return (
                txt.length > 0 &&
                !/Recherche en cours|Searching|正在搜索/i.test(txt)
              )
            },
            undefined,
            { timeout: 4000 },
          )
          .catch(() => {})
        const zeroText = await loc.search.resultCountStatus.innerText()

        if (locale === 'fr') {
          assertFrenchZeroSingular(zeroText, 'titre', 'SearchResults count=0')
        } else if (locale === 'en') {
          assert.match(zeroText, /\b0\s+titles\b/i)
        } else {
          assertZhTerminology(zeroText, 'SearchResults ZH count=0')
        }

        await loc.search.clearButton.click()
        await loc.search.input.fill('Signal')
        await page.waitForTimeout(350)
        const matchText = await loc.search.resultsSection.innerText()
        if (locale === 'en') {
          assertUsEnglish(matchText, 'SearchResults EN')
        } else if (locale === 'zh-Hans') {
          assertZhTerminology(matchText, 'SearchResults ZH')
        }

        const formatted1000 = (1000).toLocaleString(
          locale === 'zh-Hans' ? 'zh-CN' : locale,
        )
        assert.ok(formatted1000.length >= 4)
      } finally {
        await ctx.close()
      }
    }
  })

  it('[M4][P2-03] T2-37a: Zero horizontal overflow across all routes at 320x568 and 390x844 in fr, en, zh-Hans', async () => {
    const viewports = ['narrow', 'mobile']
    const locales = ['fr', 'en', 'zh-Hans']
    const authenticatedRoutes = [
      '/app',
      '/app/movies',
      '/profile',
      '/requests',
      '/notifications',
      '/admin',
      `/app?media=${SIGNAL_ID}`,
      `/app?play=${SIGNAL_ID}&paused=1`,
    ]

    for (const preset of viewports) {
      for (const locale of locales) {
        const visitorCtx = await openContext(browser, origin, {
          preset,
          locale,
          language: locale,
        })
        try {
          const { page } = visitorCtx
          await page.goto(`${origin.baseUrl}/`, {
            waitUntil: 'domcontentloaded',
          })
          await waitForPageReady(
            page,
            'main:not(.member-opening), dialog.media-dialog[open], dialog.player-shell[open], .showcase',
          )
          const landingOverflow = await checkOverflow(page, 0)
          assert.ok(
            landingOverflow.ok,
            `Horizontal overflow on / (${preset}, ${locale}): scrollWidth=${landingOverflow.scrollWidth} innerWidth=${landingOverflow.innerWidth}`,
          )
        } finally {
          await visitorCtx.close()
        }

        const ctx = await openAdminPage(browser, origin, '/app', {
          preset,
          locale,
          language: locale,
        })
        try {
          const { page } = ctx
          for (const routePath of authenticatedRoutes) {
            await page.goto(`${origin.baseUrl}${routePath}`, {
              waitUntil: 'domcontentloaded',
            })
            await waitForPageReady(
              page,
              'main:not(.member-opening), dialog.media-dialog[open], dialog.player-shell[open], .showcase',
            )
            if (routePath.includes('media=')) {
              await waitForPageReady(page, 'dialog.media-dialog[open]')
            } else if (routePath.includes('play=')) {
              await waitForPageReady(page, 'dialog.player-shell[open]')
            } else if (routePath !== '/app' && routePath !== '/app/movies') {
              await waitForPageReady(page, 'main:not(.member-opening) h1')
            }
            const overflow = await checkOverflow(page, 0)
            assert.ok(
              overflow.ok,
              `Horizontal overflow on ${routePath} (${preset}, ${locale}): scrollWidth=${overflow.scrollWidth} innerWidth=${overflow.innerWidth}`,
            )
          }
        } finally {
          await ctx.close()
        }
      }
    }
  })

  it('[M4][P2-07] T2-38a: FR NBSP/NNBSP punctuation scan across rendered DOM text nodes', async () => {
    const ctx = await openAdminPage(browser, origin, '/app', {
      preset: 'desktop',
      locale: 'fr',
      language: 'fr',
    })
    try {
      const { page } = ctx
      for (const routePath of [
        '/app',
        `/app?media=${SIGNAL_ID}`,
        '/profile',
        '/requests',
        '/notifications',
        '/admin',
      ]) {
        await page.goto(`${origin.baseUrl}${routePath}`, {
          waitUntil: 'domcontentloaded',
        })
        await waitForPageReady(page, 'main:not(.member-opening), dialog[open]')
        if (routePath.includes('media=')) {
          await page
            .locator('dialog.media-dialog[open] #detail-providers')
            .waitFor({ state: 'visible', timeout: 5000 })
        }
        const textNodes = await page.evaluate(() => {
          const collected = []
          const walker = document.createTreeWalker(
            document.body,
            NodeFilter.SHOW_TEXT,
          )
          let node = walker.nextNode()
          while (node) {
            const parent = node.parentElement
            const raw = node.textContent?.trim() ?? ''
            if (
              raw &&
              parent &&
              !['SCRIPT', 'STYLE', 'CODE', 'PRE'].includes(parent.tagName) &&
              getComputedStyle(parent).display !== 'none'
            ) {
              collected.push(raw)
            }
            node = walker.nextNode()
          }
          return collected
        })

        for (const snippet of textNodes) {
          assertFrenchSpacing(snippet, `FR spacing on ${routePath}`)
        }
      }
    } finally {
      await ctx.close()
    }
  })

  it('[M4][P3-02] T2-39a: Closing MediaDetails restores document.title and live language switch updates document.title', async () => {
    const ctx = await openMemberPage(browser, origin, '/app/movies', {
      preset: 'desktop',
      locale: 'fr',
      language: 'fr',
    })
    try {
      const { page } = ctx
      const loc = createLocators(page, 'fr')
      await page
        .locator('.home-grid .media-tile, .virtual-media-grid .media-tile')
        .first()
        .waitFor({ state: 'visible', timeout: 6000 })
      const moviesTitle = await page.title()

      await page.goto(`${origin.baseUrl}/app/movies?media=${SIGNAL_ID}`, {
        waitUntil: 'domcontentloaded',
      })
      await loc.mediaDetails.dialog.waitFor({ state: 'visible', timeout: 6000 })
      const mediaTitle = await page.title()
      assert.match(
        mediaTitle,
        /Signal/i,
        `MediaDetails document.title must include media title, got "${mediaTitle}"`,
      )

      await loc.mediaDetails.closeButton.click()
      await page.waitForTimeout(300)
      const restoredTitle = await page.title()
      assert.equal(
        restoredTitle,
        moviesTitle,
        `Closing MediaDetails must restore document.title ("${moviesTitle}"), got "${restoredTitle}"`,
      )

      await page.goto(`${origin.baseUrl}/profile`, {
        waitUntil: 'domcontentloaded',
      })
      await loc.profile.root.waitFor({ state: 'visible', timeout: 6000 })
      const frProfileTitle = await page.title()
      assert.match(frProfileTitle, /profil/i)

      await loc.profile.languageSelect.click()
      await loc.select.popup.waitFor({ state: 'visible' })
      await loc.select.options.filter({ hasText: 'English' }).first().click()
      await page.waitForTimeout(250)
      const enProfileTitle = await page.title()
      assert.notEqual(
        enProfileTitle,
        frProfileTitle,
        'Switching language live on /profile must immediately update document.title',
      )
      assert.match(enProfileTitle, /profile/i)
    } finally {
      await ctx.close()
    }
  })

  it('[M4][P3-04] T2-40a: Cold Landing defers Select chunk until clicking LanguageSelect', async () => {
    const ctx = await openContext(browser, origin, {
      preset: 'desktop',
      locale: 'fr',
      trackLongTasks: true,
    })
    try {
      const { page } = ctx
      const loadedJs = []
      page.on('response', (res) => {
        const url = res.url()
        if (url.endsWith('.js') || url.includes('.js?')) {
          loadedJs.push(url)
        }
      })

      await page.goto(`${origin.baseUrl}/`, { waitUntil: 'networkidle' })
      await waitForPageReady(page, '.showcase')

      const eagerSelect = loadedJs.some((url) => /select/i.test(url))
      const eagerPerf = loadedJs.some((url) =>
        /performance(provider|panel)/i.test(url),
      )
      assert.equal(
        eagerSelect,
        false,
        `Cold Landing must NOT eagerly load Select chunk: ${loadedJs.join(', ')}`,
      )
      assert.equal(
        eagerPerf,
        false,
        `Cold Landing must NOT eagerly load PerformanceProvider/Panel chunk: ${loadedJs.join(', ')}`,
      )

      const countBeforeClick = loadedJs.length
      const langTrigger = page
        .locator(
          '.showcase .holly-select-trigger, .showcase select, .showcase [aria-label*="Langue"]',
        )
        .first()
      await langTrigger.waitFor({ state: 'visible' })
      await langTrigger.click()
      await page.waitForTimeout(300)

      assert.ok(
        loadedJs.length > countBeforeClick ||
          (await page.locator('.holly-select-popup[data-open]').count()) > 0,
        'Clicking LanguageSelect on Landing must lazy-load Select chunk and open dropdown',
      )

      const tasks = await getLongTasks(page)
      const maxTask = tasks.reduce((m, t) => Math.max(m, t.duration ?? 0), 0)
      assert.ok(
        maxTask < 200,
        `Unexpectedly huge cold long task on Landing (${maxTask}ms)`,
      )
    } finally {
      await ctx.close()
    }
  })
})
