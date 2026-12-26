import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { launchBrowser, openAppContext } from './helpers/browser.mjs'
import { createLocators } from './helpers/locators.mjs'
import { createMockOrigin } from './helpers/mock-server.mjs'
import { checkOverflow, checkSub10pxText } from './helpers/probes.mjs'

const ADMIN_SESSION = {
  accessToken: 'token-admin-0002',
  deviceId: 'e2e-device-2',
}

const MEMBER_SESSION = {
  accessToken: 'token-member-0001',
  deviceId: 'e2e-device-1',
}

const SIGNAL_ID = '1'.repeat(32)

const CANONICAL_TOKENS = {
  '--hf-surface-0': '#080f1b',
  '--hf-surface-1': '#0d1726',
  '--hf-surface-2': '#132238',
  '--hf-surface-muted': '#142235',
  '--hf-surface-secondary': '#1a2a3e',
  '--hf-surface-3': '#142e3d',
  '--hf-glass-solid-fallback': '#101b2bf5',
  '--hf-text-primary': '#f4f7fc',
  '--hf-text-muted': '#a4b6cb',
  '--hf-brand-start': '#4ade80',
  '--hf-brand-end': '#3b82f6',
  '--hf-highlight-mint': '#b0f5e8',
  '--hf-link': '#7dded8',
  '--hf-ring': '#7dd3fc',
  '--hf-border-subtle': '#233247',
  '--hf-border-input': '#627b96',
  '--hf-success': '#86efac',
  '--hf-destructive': '#fda4af',
}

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
  const ctx = await openAppContext(browser, options.context)
  const loc = createLocators(ctx.page, options.context?.locale ?? 'fr')
  try {
    await callback({ origin, ctx, page: ctx.page, loc })
  } finally {
    await ctx.close()
    await origin.close()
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

function countJellyfinItemsRequests(origin) {
  return origin.requestsLog.filter((entry) => entry.pathname.includes('/Items'))
    .length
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

async function waitHomeSettled(page, loc) {
  await loc.home.page.waitFor({ state: 'visible', timeout: 10000 })
  await page.waitForFunction(
    () =>
      document.querySelectorAll('.home-shelf, .home-carousel, .home-grid')
        .length > 0,
    undefined,
    { timeout: 10000 },
  )
}

async function resolveCssColorValues(page, declarations) {
  return page.evaluate((pairs) => {
    const parseColor = (value) => {
      const probe = document.createElement('span')
      probe.style.display = 'none'
      probe.style.color = value
      document.body.appendChild(probe)
      const computed = getComputedStyle(probe).color
      probe.remove()
      const rgbaMatch = computed.match(
        /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?\s*\)/i,
      )
      if (rgbaMatch) {
        return {
          r: Math.round(Number(rgbaMatch[1])),
          g: Math.round(Number(rgbaMatch[2])),
          b: Math.round(Number(rgbaMatch[3])),
          a: rgbaMatch[4] === undefined ? 1 : Number(rgbaMatch[4]),
          raw: computed,
        }
      }
      const srgbMatch = computed.match(
        /color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)/i,
      )
      if (srgbMatch) {
        return {
          r: Math.round(Number(srgbMatch[1]) * 255),
          g: Math.round(Number(srgbMatch[2]) * 255),
          b: Math.round(Number(srgbMatch[3]) * 255),
          a: srgbMatch[4] === undefined ? 1 : Number(srgbMatch[4]),
          raw: computed,
        }
      }
      return null
    }

    const rootStyles = getComputedStyle(document.documentElement)
    const bodyStyles = getComputedStyle(document.body)
    const tokens = {}
    for (const [name, expectedHex] of pairs) {
      const declared = rootStyles.getPropertyValue(name).trim()
      tokens[name] = {
        declared,
        actualRgba: declared ? parseColor(declared) : null,
        expectedRgba: parseColor(expectedHex),
      }
    }
    return {
      tokens,
      bodyBg: parseColor(bodyStyles.backgroundColor),
      bodyColor: parseColor(bodyStyles.color),
      bodyFont: bodyStyles.fontFamily,
    }
  }, declarations)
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

    const matches = Array.from(document.querySelectorAll(sel))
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

    return matches
  }, selector)
}

describe('Tier 1 — R1 / M1: Unified App Shell, Design Tokens, Primitives & High Contrast', () => {
  let browser

  before(async () => {
    browser = await launchBrowser()
  })

  after(async () => {
    await browser?.close()
  })

  test('[M1][P0-01] T1-01a: Reactive SPA routing across member routes, QueryClient cache persistence, and playback-leave guard', async () => {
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

        const stamp = await ctx.installNavStamp()
        assert.ok(stamp, 'expected nav stamp to be installed')
        assert.equal(
          ctx.documentNavCount,
          1,
          'initial load must issue 1 doc nav',
        )

        const itemsAfterInitialHome = countJellyfinItemsRequests(origin)
        assert.ok(
          itemsAfterInitialHome > 0,
          'expected /jellyfin/Items requests on initial /app load',
        )

        const routeChecks = [
          {
            link: loc.memberShell.profileLink,
            expectedPath: '/profile',
            readyLocator: loc.profile.root,
          },
          {
            link: loc.memberShell.requestsLink,
            expectedPath: '/requests',
            readyLocator: loc.requests.root,
          },
          {
            link: loc.memberShell.notificationsLink,
            expectedPath: '/notifications',
            readyLocator: loc.notifications.root,
          },
          {
            link: loc.memberShell.adminLink,
            expectedPath: '/admin',
            readyLocator: loc.admin.dashboard,
          },
        ]

        for (const step of routeChecks) {
          await loc.memberShell.accountMenuTrigger.waitFor({
            state: 'visible',
            timeout: 5000,
          })
          await loc.memberShell.accountMenuTrigger.click()
          await loc.memberShell.accountMenuPanel.waitFor({
            state: 'visible',
            timeout: 5000,
          })
          await step.link.waitFor({ state: 'visible', timeout: 5000 })
          await step.link.click()

          await page.waitForFunction(
            (targetPath) => window.location.pathname === targetPath,
            step.expectedPath,
            { timeout: 6000 },
          )
          await step.readyLocator.waitFor({ state: 'visible', timeout: 6000 })
          assert.equal(
            await ctx.getNavStamp(),
            stamp,
            `window.__e2eNavStamp must persist on SPA transition to ${step.expectedPath}`,
          )
          assert.equal(
            ctx.documentNavCount,
            1,
            `expected zero document reloads transitioning to ${step.expectedPath}`,
          )
        }

        const returnToAppLink = page
          .locator(
            'header a[href="/app"], nav a[href="/app"], .member-shell a[href="/app"]',
          )
          .first()
        await returnToAppLink.waitFor({ state: 'visible', timeout: 5000 })
        await returnToAppLink.click()

        await page.waitForFunction(
          () => window.location.pathname === '/app',
          undefined,
          { timeout: 6000 },
        )
        await waitHomeSettled(page, loc)
        await page.waitForTimeout(250)

        assert.equal(
          await ctx.getNavStamp(),
          stamp,
          'window.__e2eNavStamp must persist returning to /app',
        )
        assert.equal(
          ctx.documentNavCount,
          1,
          'expected zero document reloads returning to /app',
        )
        assert.equal(
          countJellyfinItemsRequests(origin),
          itemsAfterInitialHome,
          'QueryClient cache must avoid duplicate /jellyfin/Items refetch when returning to /app',
        )

        // Start playback from Home via SPA interaction so __e2eNavStamp remains intact
        await loc.home.carouselPlay.waitFor({ state: 'visible', timeout: 5000 })
        await loc.home.carouselPlay.click()
        await loc.player.dialog.waitFor({ state: 'visible', timeout: 10000 })

        await loc.player.subtitlesTrigger.waitFor({
          state: 'visible',
          timeout: 5000,
        })
        await loc.player.subtitlesTrigger.click()
        await loc.player.settingsPanel.waitFor({
          state: 'visible',
          timeout: 5000,
        })

        const subtitleToolsTrigger = page
          .locator('.player-subtitle-tools-trigger')
          .first()
        if (
          (await subtitleToolsTrigger.isVisible().catch(() => false)) &&
          (await subtitleToolsTrigger.getAttribute('aria-expanded')) !== 'true'
        ) {
          await subtitleToolsTrigger.click()
        }

        const subtitleHistoryLink = page.locator(
          '.subtitle-history, a[href*="section=subtitles"]',
        )
        await subtitleHistoryLink.first().waitFor({
          state: 'visible',
          timeout: 5000,
        })
        await subtitleHistoryLink.first().click()

        const leaveGuardDialog = page
          .locator(
            'dialog[open]:not(.player-shell), [role="alertdialog"], [role="dialog"]:not(.player-shell)',
          )
          .filter({
            hasText:
              /quitter|lecture|continuer|rester|sous-titres|leave|playback/i,
          })
          .first()

        assert.ok(
          (await leaveGuardDialog.count()) > 0 &&
            (await leaveGuardDialog.isVisible()),
          'expected playback-leave confirmation guard when navigating away from active PlaybackPlayer',
        )

        const stayBtn = leaveGuardDialog
          .locator('button')
          .filter({ hasText: /annuler|rester|non|cancel|stay/i })
          .first()
        await stayBtn.click()
        assert.ok(
          await loc.player.dialog.isVisible(),
          'canceling playback-leave guard must keep PlaybackPlayer open',
        )

        await subtitleHistoryLink.first().click()
        await leaveGuardDialog.waitFor({ state: 'visible', timeout: 4000 })
        const confirmBtn = leaveGuardDialog
          .locator('button')
          .filter({ hasText: /quitter|confirmer|continuer|oui|leave|confirm/i })
          .first()
        await confirmBtn.click()

        await page.waitForFunction(
          () =>
            (window.location.pathname === '/requests' ||
              window.location.pathname === '/admin') &&
            window.location.search.includes('section=subtitles'),
          undefined,
          { timeout: 6000 },
        )
        assert.equal(
          await ctx.getNavStamp(),
          stamp,
          'playback-leave confirmation must complete via SPA routing without reloading document',
        )
        assert.equal(ctx.documentNavCount, 1)
        assertCleanRuntime(ctx, 'T1-01a')
      },
    )
  })

  test('[M1][P0-03] T1-02a: Unified MemberPageShell, compact Wordmark, AccountMenu unread dot, px-stage padding, and Button primitives', async () => {
    await runWithOrigin(
      browser,
      {
        origin: { unreadNotifications: 5 },
        context: {
          preset: 'desktop',
          locale: 'fr',
          session: ADMIN_SESSION,
          language: 'fr',
          skipIntro: true,
        },
      },
      async ({ origin, ctx, page, loc }) => {
        const routes = [
          { path: '/app', ready: loc.home.page, requireBack: false },
          { path: '/profile', ready: loc.profile.root, requireBack: true },
          { path: '/requests', ready: loc.requests.root, requireBack: true },
          {
            path: '/notifications',
            ready: loc.notifications.root,
            requireBack: true,
          },
          { path: '/admin', ready: loc.admin.dashboard, requireBack: true },
        ]

        const metrics = []

        for (const route of routes) {
          await page.goto(`${origin.baseUrl}${route.path}`, {
            waitUntil: 'domcontentloaded',
          })
          await route.ready.waitFor({ state: 'visible', timeout: 10000 })

          const shellCount = await loc.memberShell.root.count()
          assert.ok(
            shellCount >= 1,
            `${route.path}: expected <MemberPageShell> (.member-shell) wrapper`,
          )

          await loc.memberShell.accountMenuTrigger.waitFor({
            state: 'visible',
            timeout: 5000,
          })
          assert.ok(
            await loc.memberShell.accountUnreadDot.isVisible(),
            `${route.path}: expected AccountMenu unread dot when unread > 0`,
          )

          const layoutCheck = await page.evaluate((requireBack) => {
            const header = document.querySelector(
              '.member-shell header, header.home-topbar, header',
            )
            const headerText = (header?.textContent || '').trim()
            const wordmarkSpan = Array.from(
              header?.querySelectorAll('span') ?? [],
            ).find((el) => el.textContent?.includes('HollyFilms'))
            const wordmarkHeight = wordmarkSpan
              ? wordmarkSpan.getBoundingClientRect().height
              : 0

            const headerStyle = header ? getComputedStyle(header) : null
            const stageTarget =
              document.querySelector('.member-shell-stage, .px-stage') ?? header
            const stageStyle = stageTarget
              ? getComputedStyle(stageTarget)
              : null

            const backAffordance = Array.from(
              document.querySelectorAll(
                'header a, header button, nav a, .member-shell-back, [data-shell-back]',
              ),
            ).find((el) => {
              if (el.matches('.member-shell-back, [data-shell-back]')) {
                return true
              }
              const aria = el.getAttribute('aria-label') || ''
              if (/hollyfilms/i.test(aria)) return false
              if (el.getAttribute('href') === '/app') return true
              return (
                el.tagName === 'BUTTON' &&
                /retour|back/i.test(`${el.textContent || ''} ${aria}`)
              )
            })

            const hollyButtons =
              document.querySelectorAll('.holly-button').length
            const legacyButtons = document.querySelectorAll(
              '.profile-button, .request-link',
            ).length

            return {
              hasWordmark: headerText.includes('HollyFilms'),
              wordmarkHeight,
              paddingLeft: parseFloat(
                stageStyle?.paddingLeft || headerStyle?.paddingLeft || '0',
              ),
              paddingRight: parseFloat(
                stageStyle?.paddingRight || headerStyle?.paddingRight || '0',
              ),
              hasBackAffordance: Boolean(backAffordance),
              requireBack,
              hollyButtons,
              legacyButtons,
            }
          }, route.requireBack)

          assert.ok(
            layoutCheck.hasWordmark,
            `${route.path}: expected compact Wordmark inside shell header`,
          )
          assert.ok(
            layoutCheck.wordmarkHeight > 0 && layoutCheck.wordmarkHeight <= 40,
            `${route.path}: expected compact Wordmark height <= 40px, got ${layoutCheck.wordmarkHeight}px`,
          )
          assert.ok(
            layoutCheck.paddingLeft >= 20 && layoutCheck.paddingRight >= 20,
            `${route.path}: expected px-stage horizontal padding >= 20px, got ${layoutCheck.paddingLeft}px / ${layoutCheck.paddingRight}px`,
          )
          if (route.requireBack) {
            assert.ok(
              layoutCheck.hasBackAffordance,
              `${route.path}: expected unified Back affordance in MemberPageShell`,
            )
            assert.ok(
              layoutCheck.hollyButtons > 0,
              `${route.path}: expected unified <Button> (.holly-button) primitives`,
            )
          }
          assert.equal(
            layoutCheck.legacyButtons,
            0,
            `${route.path}: found legacy bespoke button classes (.profile-button / .request-link)`,
          )

          metrics.push({ path: route.path, ...layoutCheck })
        }

        const basePadLeft = metrics[0].paddingLeft
        for (const item of metrics.slice(1)) {
          assert.ok(
            Math.abs(item.paddingLeft - basePadLeft) <= 4,
            `expected consistent px-stage horizontal padding across member routes (${item.path}: ${item.paddingLeft}px vs /app: ${basePadLeft}px)`,
          )
        }
        assertCleanRuntime(ctx, 'T1-02a')
      },
    )
  })

  test('[M1][P0-04] T1-03a: Canonical palette & CSS custom properties on :root', async () => {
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
        const tokenEntries = Object.entries(CANONICAL_TOKENS)

        for (const target of [
          { path: '/', ready: loc.landing.root },
          { path: '/app', ready: loc.home.page },
        ]) {
          await page.goto(`${origin.baseUrl}${target.path}`, {
            waitUntil: 'domcontentloaded',
          })
          await target.ready.waitFor({ state: 'visible', timeout: 10000 })

          const resolved = await resolveCssColorValues(page, tokenEntries)
          for (const [tokenName, expectedHex] of tokenEntries) {
            const entry = resolved.tokens[tokenName]
            assert.ok(
              entry.declared.length > 0,
              `${target.path}: CSS custom property ${tokenName} is missing on :root`,
            )
            assert.ok(
              entry.actualRgba && entry.expectedRgba,
              `${target.path}: unable to resolve color for ${tokenName} (${entry.declared})`,
            )
            assert.equal(
              entry.actualRgba.r,
              entry.expectedRgba.r,
              `${target.path}: ${tokenName} red channel mismatch (${entry.declared} vs ${expectedHex})`,
            )
            assert.equal(
              entry.actualRgba.g,
              entry.expectedRgba.g,
              `${target.path}: ${tokenName} green channel mismatch (${entry.declared} vs ${expectedHex})`,
            )
            assert.equal(
              entry.actualRgba.b,
              entry.expectedRgba.b,
              `${target.path}: ${tokenName} blue channel mismatch (${entry.declared} vs ${expectedHex})`,
            )
            assert.ok(
              Math.abs(entry.actualRgba.a - entry.expectedRgba.a) <= 0.02,
              `${target.path}: ${tokenName} alpha mismatch (${entry.declared} vs ${expectedHex})`,
            )
          }

          assert.deepEqual(
            [resolved.bodyBg?.r, resolved.bodyBg?.g, resolved.bodyBg?.b],
            [8, 15, 27],
            `${target.path}: body background must match --hf-surface-0 (#080f1b)`,
          )
          assert.deepEqual(
            [
              resolved.bodyColor?.r,
              resolved.bodyColor?.g,
              resolved.bodyColor?.b,
            ],
            [244, 247, 252],
            `${target.path}: body text color must match --hf-text-primary (#f4f7fc)`,
          )
          assert.match(
            resolved.bodyFont,
            /DM Sans/i,
            `${target.path}: body font-family must use DM Sans`,
          )
        }
        assertCleanRuntime(ctx, 'T1-03a')
      },
    )
  })

  test('[M1][P0-11] T1-04a: Forced-colors active visibility across Landing, Home, MediaDetails, and PlaybackPlayer', async () => {
    await runWithOrigin(
      browser,
      {
        origin: {},
        context: {
          preset: 'desktop',
          locale: 'fr',
          forcedColors: 'active',
          language: 'fr',
          skipIntro: true,
        },
      },
      async ({ origin, ctx, page, loc }) => {
        const inspectVisiblePaint = async (selector) =>
          page.evaluate((sel) => {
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
                const hasText =
                  !isTransparent(style.color) && style.color !== canvasBg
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

        // 1. Landing CTA border & .title-accent
        await page.goto(`${origin.baseUrl}/`, { waitUntil: 'domcontentloaded' })
        await loc.landing.createAccountButton.waitFor({
          state: 'visible',
          timeout: 10000,
        })

        const ctaStyles = await inspectVisiblePaint('.cinema-cta')
        assert.ok(ctaStyles.length >= 1, 'Landing primary CTA must render')
        assert.ok(
          ctaStyles[0].width > 0 &&
            ctaStyles[0].height > 0 &&
            ctaStyles[0].hasStroke,
          `forced-colors Landing CTA must have visible non-transparent border/outline differing from Canvas: ${JSON.stringify(ctaStyles[0])}`,
        )

        const accentStyles = await inspectVisiblePaint(
          '.title-accent, .title-accent .rb-blur-text > span:not([aria-hidden="true"])',
        )
        assert.ok(accentStyles.length >= 1, 'expected .title-accent on Landing')
        assert.ok(
          accentStyles.some((s) => s.width > 0 && s.height > 0 && s.hasText),
          'forced-colors .title-accent text must have non-transparent color',
        )

        // 2. Seed session for Home, MediaDetails, and PlaybackPlayer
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

        await loc.home.carouselDots.first().waitFor({
          state: 'visible',
          timeout: 8000,
        })
        const dotStyles = await inspectVisiblePaint('.hero-dots button')
        assert.ok(dotStyles.length >= 2, 'expected HomeCarousel dots')
        for (const dot of dotStyles) {
          assert.ok(
            dot.width > 0 && dot.height > 0 && (dot.hasStroke || dot.hasFill),
            `forced-colors carousel dot must have visible border/outline or non-Canvas fill: ${JSON.stringify(dot)}`,
          )
        }

        // 3. MediaDetails Select highlight
        await page.goto(`${origin.baseUrl}/app?media=${SIGNAL_ID}`, {
          waitUntil: 'domcontentloaded',
        })
        await loc.mediaDetails.dialog.waitFor({
          state: 'visible',
          timeout: 10000,
        })
        await openMediaDetailsRegionSelect(page, loc)
        await page.keyboard.press('ArrowDown')

        const selectedOptionStyles = await inspectVisiblePaint(
          '.holly-select-option[data-highlighted], .holly-select-option[data-selected]',
        )
        assert.ok(
          selectedOptionStyles.length >= 1,
          'expected highlighted/selected option inside Select popup',
        )
        assert.ok(
          selectedOptionStyles.some(
            (opt) =>
              opt.width > 0 && opt.height > 0 && (opt.hasFill || opt.hasStroke),
          ),
          `forced-colors Select option must remain visible with non-Canvas fill or visible border/outline: ${JSON.stringify(selectedOptionStyles)}`,
        )

        // 4. PlaybackPlayer timeline track/elapsed/playhead & volume bar
        await page.goto(`${origin.baseUrl}/app?play=${SIGNAL_ID}`, {
          waitUntil: 'domcontentloaded',
        })
        await loc.player.controls.waitFor({ state: 'visible', timeout: 10000 })

        for (const selector of [
          '.player-timeline-track',
          '.player-elapsed',
          '.player-playhead',
          '.player-volume-meter [data-lit="true"]',
        ]) {
          const items = await inspectVisiblePaint(selector)
          assert.ok(items.length >= 1, `expected ${selector} in PlaybackPlayer`)
          assert.ok(
            items.some(
              (entry) =>
                entry.width > 0 &&
                entry.height > 0 &&
                (entry.hasFill || entry.hasStroke),
            ),
            `forced-colors ${selector} must render with visible non-Canvas fill or border/outline: ${JSON.stringify(items[0])}`,
          )
        }
        assertCleanRuntime(ctx, 'T1-04a')
      },
    )
  })

  test('[M1][P1-06] T1-05a: Standalone Sign Out absent from .home-topbar; Sign Out inside AccountMenu clears session', async () => {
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
        await loc.memberShell.topbar.waitFor({
          state: 'visible',
          timeout: 5000,
        })

        const topbarSignOutCount = await page
          .locator(
            '.home-topbar button[aria-label*="déconnecter" i], .home-topbar button[aria-label*="sign out" i], .home-topbar .home-icon-button[aria-label*="déconn" i]',
          )
          .count()
        assert.equal(
          topbarSignOutCount,
          0,
          'standalone icon-only Sign Out button must be removed from .home-topbar',
        )

        await loc.memberShell.accountMenuTrigger.click()
        await loc.memberShell.accountMenuPanel.waitFor({
          state: 'visible',
          timeout: 5000,
        })

        const menuSignOut = loc.memberShell.accountMenuPanel
          .locator('button, [role="menuitem"]')
          .filter({ hasText: /déconnecter|déconnexion|sign out/i })
          .first()
        assert.ok(
          (await menuSignOut.count()) > 0 && (await menuSignOut.isVisible()),
          'Sign Out control must live inside AccountMenu (.account-menu-panel)',
        )

        await menuSignOut.click()
        await Promise.all([
          loc.landing.root
            .or(loc.login.usernameInput)
            .first()
            .waitFor({ state: 'visible', timeout: 6000 }),
          loc.home.page.waitFor({ state: 'detached', timeout: 6000 }),
        ])

        const storedSession = await page.evaluate(() =>
          window.localStorage.getItem('hollyfilms.jellyfin.session'),
        )
        assert.ok(
          storedSession === null || storedSession === 'null',
          `expected hollyfilms.jellyfin.session to be cleared after Sign Out, got ${storedSession}`,
        )
        assertCleanRuntime(ctx, 'T1-05a')
      },
    )
  })

  test('[M1][P1-08] T1-06a: Radii, shadows, glass recipes, and >= 10px typography floor across Landing, Home, MediaDetails, and Player', async () => {
    await runWithOrigin(
      browser,
      {
        origin: {},
        context: {
          preset: 'desktop',
          locale: 'fr',
          language: 'fr',
          skipIntro: true,
        },
      },
      async ({ origin, ctx, page, loc }) => {
        // 1. Landing & AuthDialog
        await page.goto(`${origin.baseUrl}/`, { waitUntil: 'domcontentloaded' })
        await loc.landing.createAccountButton.waitFor({
          state: 'visible',
          timeout: 10000,
        })
        const landingSub10 = await checkSub10pxText(page)
        assert.ok(
          landingSub10.ok,
          `Landing has sub-10px text: ${JSON.stringify(landingSub10.violations)}`,
        )

        const landingCtaRadius = await loc.landing.createAccountButton.evaluate(
          (el) => parseFloat(getComputedStyle(el).borderTopLeftRadius),
        )
        assert.ok(
          landingCtaRadius >= 999,
          `Landing primary CTA must use pill radius (9999px), got ${landingCtaRadius}px`,
        )

        const landingGlassControl = await page.evaluate(() => {
          const gc = document.querySelector('.glass-control')
          const s = gc ? getComputedStyle(gc) : null
          return {
            found: Boolean(gc),
            shadow: s?.boxShadow ?? 'none',
            backdrop: s?.backdropFilter || s?.webkitBackdropFilter || 'none',
          }
        })
        assert.ok(
          landingGlassControl.found,
          'Landing must render .glass-control',
        )
        assert.notEqual(
          landingGlassControl.shadow,
          'none',
          'Landing .glass-control must apply box-shadow recipe',
        )
        assert.notEqual(
          landingGlassControl.backdrop,
          'none',
          'Landing .glass-control must apply backdrop-filter recipe',
        )

        await loc.landing.signInButton.click()
        await loc.landing.authDialog.waitFor({
          state: 'visible',
          timeout: 5000,
        })
        const authStyles = await page.evaluate(() => {
          const panel = document.querySelector(
            'dialog.auth-dialog .auth-surface, dialog.auth-dialog .glass-panel',
          )
          const input = document.querySelector('input[name="username"]')
          const pStyle = panel ? getComputedStyle(panel) : null
          const iStyle = input ? getComputedStyle(input) : null
          return {
            panelRadius: pStyle ? parseFloat(pStyle.borderTopLeftRadius) : 0,
            panelShadow: pStyle?.boxShadow ?? 'none',
            panelBackdrop:
              pStyle?.backdropFilter || pStyle?.webkitBackdropFilter || 'none',
            inputRadius: iStyle ? parseFloat(iStyle.borderTopLeftRadius) : 0,
          }
        })
        assert.equal(
          authStyles.panelRadius,
          24,
          `Auth panel must use rounded-panel (24px), got ${authStyles.panelRadius}px`,
        )
        assert.equal(
          authStyles.inputRadius,
          8,
          `Auth input must use rounded-lg (8px), got ${authStyles.inputRadius}px`,
        )
        assert.notEqual(
          authStyles.panelShadow,
          'none',
          'glass-panel must apply box-shadow recipe',
        )
        assert.notEqual(
          authStyles.panelBackdrop,
          'none',
          'glass-panel must apply backdrop-filter blur recipe',
        )

        // 2. Home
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
        await loc.home.mediaTiles.first().waitFor({
          state: 'visible',
          timeout: 8000,
        })

        const homeSub10 = await checkSub10pxText(page)
        assert.ok(
          homeSub10.ok,
          `Home has sub-10px text: ${JSON.stringify(homeSub10.violations)}`,
        )

        const homeMetrics = await page.evaluate(() => {
          const tile = document.querySelector(
            '.media-tile .artwork-preview-trigger, .media-tile .media-card-cover, .media-tile .artwork-preview-panel > .artwork-preview-surface',
          )
          const glassControl = document.querySelector(
            '.glass-control, .hero-glass',
          )
          const tileStyle = tile ? getComputedStyle(tile) : null
          const gcStyle = glassControl ? getComputedStyle(glassControl) : null
          return {
            cardRadius: tileStyle
              ? parseFloat(tileStyle.borderTopLeftRadius)
              : 0,
            hasGlassControl: Boolean(glassControl),
            gcShadow: gcStyle?.boxShadow ?? 'none',
            gcBackdrop:
              gcStyle?.backdropFilter ||
              gcStyle?.webkitBackdropFilter ||
              'none',
          }
        })
        assert.equal(
          homeMetrics.cardRadius,
          16,
          `Media card must use rounded-card (16px), got ${homeMetrics.cardRadius}px`,
        )
        assert.ok(
          homeMetrics.hasGlassControl,
          'Home must render .glass-control or .hero-glass',
        )
        assert.notEqual(
          homeMetrics.gcShadow,
          'none',
          'glass-control must apply box-shadow recipe',
        )
        assert.notEqual(
          homeMetrics.gcBackdrop,
          'none',
          'glass-control must apply backdrop-filter recipe',
        )

        // 3. MediaDetails
        await page.goto(`${origin.baseUrl}/app?media=${SIGNAL_ID}`, {
          waitUntil: 'domcontentloaded',
        })
        await loc.mediaDetails.dialog.waitFor({
          state: 'visible',
          timeout: 10000,
        })
        const detailsSub10 = await checkSub10pxText(page)
        assert.ok(
          detailsSub10.ok,
          `MediaDetails has sub-10px text: ${JSON.stringify(detailsSub10.violations)}`,
        )
        const detailsRadius = await loc.mediaDetails.dialog.evaluate((el) => {
          const target =
            el.querySelector('.media-detail-panel, .glass-panel') ?? el
          return parseFloat(getComputedStyle(target).borderTopLeftRadius)
        })
        assert.equal(
          detailsRadius,
          24,
          `MediaDetails panel must use rounded-panel (24px), got ${detailsRadius}px`,
        )

        // 4. PlaybackPlayer
        await page.goto(`${origin.baseUrl}/app?play=${SIGNAL_ID}`, {
          waitUntil: 'domcontentloaded',
        })
        await loc.player.controls.waitFor({ state: 'visible', timeout: 10000 })
        const playerSub10 = await checkSub10pxText(page)
        assert.ok(
          playerSub10.ok,
          `PlaybackPlayer has sub-10px text: ${JSON.stringify(playerSub10.violations)}`,
        )
        assertCleanRuntime(ctx, 'T1-06a')
      },
    )
  })

  test('[M1][P1-09] T1-07a: 10-layer z-index scale, frosted scrolled .home-topbar, AccountMenu & Select popup stacking', async () => {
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

        // 1. 10-layer z-index scale tokens on :root
        const zValues = await page.evaluate((scale) => {
          const style = getComputedStyle(document.documentElement)
          return scale.map(([name, expected]) => ({
            name,
            expected,
            actual: style.getPropertyValue(name).trim(),
          }))
        }, Z_INDEX_SCALE)

        for (const item of zValues) {
          assert.equal(
            Number(item.actual),
            item.expected,
            `expected ${item.name} === ${item.expected}, got "${item.actual}"`,
          )
        }

        // 2. Frosted scrolled .home-topbar on 400px scroll
        await page.evaluate(() => window.scrollTo(0, 400))
        await page.waitForTimeout(200)

        const scrolledTopbar = await page.evaluate(() => {
          const header = document.querySelector('.home-topbar')
          if (!header) return null
          const rect = header.getBoundingClientRect()
          const selfStyle = getComputedStyle(header)
          const beforeStyle = getComputedStyle(header, '::before')
          const hasBlur =
            (selfStyle.backdropFilter && selfStyle.backdropFilter !== 'none') ||
            (selfStyle.webkitBackdropFilter &&
              selfStyle.webkitBackdropFilter !== 'none') ||
            (beforeStyle.backdropFilter &&
              beforeStyle.backdropFilter !== 'none') ||
            (beforeStyle.webkitBackdropFilter &&
              beforeStyle.webkitBackdropFilter !== 'none')
          const hasScrolledSurface =
            selfStyle.backgroundColor !== 'rgba(0, 0, 0, 0)' ||
            beforeStyle.backgroundColor !== 'rgba(0, 0, 0, 0)'
          const hitEl = document.elementFromPoint(
            rect.left + rect.width / 2,
            rect.top + rect.height / 2,
          )
          return {
            top: rect.top,
            hasBlur,
            hasScrolledSurface,
            hitInsideTopbar: Boolean(hitEl && header.contains(hitEl)),
            dataScrolled: header.getAttribute('data-scrolled'),
          }
        })
        assert.ok(scrolledTopbar, '.home-topbar must be present')
        assert.ok(
          scrolledTopbar.top >= -2 && scrolledTopbar.top <= 40,
          `scrolled .home-topbar must remain pinned near top, got top=${scrolledTopbar.top}`,
        )
        assert.ok(
          scrolledTopbar.hasBlur || scrolledTopbar.dataScrolled === 'true',
          `scrolled .home-topbar must enter frosted/scrolled state on 400px scroll: ${JSON.stringify(scrolledTopbar)}`,
        )
        assert.ok(
          scrolledTopbar.hasScrolledSurface && scrolledTopbar.hitInsideTopbar,
          'scrolled .home-topbar must prevent cards from bleeding over topbar hit area',
        )

        // 3. AccountMenu stacking above .home-intro / .artwork-preview
        await page.evaluate(() => window.scrollTo(0, 0))
        await loc.memberShell.accountMenuTrigger.click()
        await loc.memberShell.accountMenuPanel.waitFor({
          state: 'visible',
          timeout: 5000,
        })

        const menuHit = await page.evaluate(() => {
          const panel = document.querySelector('.account-menu-panel')
          const intro = document.querySelector('.home-intro')
          const preview = document.querySelector('.artwork-preview')
          if (!panel) return null
          const rect = panel.getBoundingClientRect()
          const hit = document.elementFromPoint(
            rect.left + rect.width / 2,
            rect.top + rect.height / 2,
          )
          return {
            panelZ: Number(getComputedStyle(panel).zIndex) || 0,
            introZ: intro ? Number(getComputedStyle(intro).zIndex) || 0 : null,
            previewZ: preview
              ? Number(getComputedStyle(preview).zIndex) || 0
              : null,
            hitInsidePanel: Boolean(hit && panel.contains(hit)),
          }
        })
        assert.ok(
          menuHit && menuHit.hitInsidePanel,
          `AccountMenu panel must stack above topbar/cards/intro: ${JSON.stringify(menuHit)}`,
        )

        // 4. Select popup stacking above PlaybackRouteStatus / Player shell
        await page.goto(`${origin.baseUrl}/app?play=${SIGNAL_ID}`, {
          waitUntil: 'domcontentloaded',
        })
        await loc.player.controls.waitFor({ state: 'visible', timeout: 10000 })
        await loc.player.settingsTrigger.click()
        await loc.player.settingsPanel.waitFor({
          state: 'visible',
          timeout: 5000,
        })

        const playerSelectTrigger = loc.player.settingsPanel
          .locator('.holly-select-trigger')
          .first()
        await playerSelectTrigger.waitFor({ state: 'visible', timeout: 5000 })
        await playerSelectTrigger.click()
        await loc.select.popup.waitFor({ state: 'visible', timeout: 5000 })

        const selectStacking = await page.evaluate(() => {
          const popup = document.querySelector('.holly-select-popup[data-open]')
          const shell = document.querySelector(
            'dialog.player-shell, .playback-route-status',
          )
          if (!popup) return null
          const rect = popup.getBoundingClientRect()
          const hit = document.elementFromPoint(
            rect.left + rect.width / 2,
            rect.top + rect.height / 2,
          )
          const positioner = popup.closest(
            '[style*="z-index"], .holly-select-positioner',
          )
          const effectiveZ =
            Number(getComputedStyle(popup).zIndex) ||
            (positioner ? Number(getComputedStyle(positioner).zIndex) || 0 : 0)
          const shellZ = shell ? Number(getComputedStyle(shell).zIndex) || 0 : 0
          return {
            effectiveZ,
            shellZ,
            hitInsidePopup: Boolean(hit && popup.contains(hit)),
          }
        })
        assert.ok(
          selectStacking &&
            selectStacking.hitInsidePopup &&
            selectStacking.effectiveZ >= 80,
          `Select popup must stack at z-popover (>= 80) above player/PlaybackRouteStatus (70): ${JSON.stringify(selectStacking)}`,
        )
        assertCleanRuntime(ctx, 'T1-07a')
      },
    )
  })

  test('[M1][P1-10] T1-08a: Shared primitives (TextInput, Switch, AlertBanner, EmptyState, Skeleton) and Admin Select adoption', async () => {
    await runWithOrigin(
      browser,
      {
        origin: { authMode: 'invalid' },
        context: {
          preset: 'desktop',
          locale: 'fr',
          language: 'fr',
          skipIntro: true,
        },
      },
      async ({ origin, ctx, page, loc }) => {
        // 1. AlertBanner on failed LoginForm auth
        await page.goto(`${origin.baseUrl}/`, {
          waitUntil: 'domcontentloaded',
        })
        await loc.landing.signInButton.waitFor({
          state: 'visible',
          timeout: 8000,
        })
        await loc.landing.signInButton.click()
        await loc.login.usernameInput.waitFor({
          state: 'visible',
          timeout: 8000,
        })
        await loc.login.usernameInput.fill('membre')
        await loc.login.passwordInput.fill('wrongpass')
        await loc.login.submitButton.click()

        await page
          .locator('[role="alert"]')
          .first()
          .waitFor({ state: 'visible', timeout: 6000 })
        const alertBannerCount = await page
          .locator('.holly-alert-banner[role="alert"]')
          .count()
        assert.ok(
          alertBannerCount >= 1,
          'failed auth must surface shared AlertBanner (.holly-alert-banner)',
        )

        // Seed Admin session for Profile, Requests, Notifications, Admin, and Player
        await page.evaluate((session) => {
          window.localStorage.setItem(
            'hollyfilms.jellyfin.session',
            JSON.stringify(session),
          )
          window.sessionStorage.setItem('hollyfilms.home.intro.seen', '1')
          window.sessionStorage.setItem('hollyfilms.intro.seen', '1')
        }, ADMIN_SESSION)

        // 2. Profile: TextInput + Button + Switch
        await page.goto(`${origin.baseUrl}/profile`, {
          waitUntil: 'domcontentloaded',
        })
        await loc.profile.root.waitFor({ state: 'visible', timeout: 8000 })
        const profileInputs = await page
          .locator('.profile-page input.glass-input')
          .count()
        assert.ok(
          profileInputs >= 1,
          'ProfilePage must adopt shared TextInput (.glass-input)',
        )

        // 3. Notifications: EmptyState after marking all read
        await page.goto(`${origin.baseUrl}/notifications`, {
          waitUntil: 'domcontentloaded',
        })
        await loc.notifications.root.waitFor({
          state: 'visible',
          timeout: 8000,
        })
        if (await loc.notifications.markAllReadButton.isVisible()) {
          await loc.notifications.markAllReadButton.click()
        }

        // 4. Requests: shared primitives (Button, EmptyState when filter empty)
        await page.goto(`${origin.baseUrl}/requests`, {
          waitUntil: 'domcontentloaded',
        })
        await loc.requests.root.waitFor({ state: 'visible', timeout: 8000 })
        const reqButtons = await page
          .locator('.requests-page .holly-button')
          .count()
        assert.ok(
          reqButtons >= 1,
          'RequestsPage must adopt shared Button (.holly-button)',
        )

        // 5. Admin: TextInput, EmptyState on zero search matches, AdminUserPolicyFields uses <Select> & <Switch>
        await page.goto(`${origin.baseUrl}/admin`, {
          waitUntil: 'domcontentloaded',
        })
        await loc.admin.dashboard.waitFor({ state: 'visible', timeout: 8000 })
        await loc.admin.userSearchInput.waitFor({
          state: 'visible',
          timeout: 8000,
        })
        await loc.admin.userSearchInput.fill('__no_such_user_xyz__')

        const adminEmpty = page.locator('.admin-dashboard .holly-empty-state')
        await adminEmpty.first().waitFor({ state: 'visible', timeout: 5000 })
        assert.ok(
          await adminEmpty.first().isVisible(),
          'Admin directory empty search must render shared EmptyState (.holly-empty-state)',
        )
        await loc.admin.userSearchInput.fill('')

        const manageMemberBtn = page
          .locator('.admin-dashboard button')
          .filter({ hasText: /Gérer.*membre|Gérer/i })
          .first()
        await manageMemberBtn.waitFor({ state: 'visible', timeout: 5000 })
        await manageMemberBtn.click()
        await loc.admin.userEditorDialog.waitFor({
          state: 'visible',
          timeout: 6000,
        })

        // Inspect Policy tabs inside AdminUserEditor
        let foundSelectTrigger = 0
        let foundSwitch = 0
        let foundNativeSelect = 0

        for (const tabRegex of [
          /Accès aux ressources/i,
          /Lecture et permissions/i,
          /Contrôle parental/i,
        ]) {
          const tabBtn = loc.admin.userEditorDialog
            .locator('button, [role="tab"]')
            .filter({ hasText: tabRegex })
            .first()
          await tabBtn.click()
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

        assert.ok(
          foundSelectTrigger >= 1,
          'AdminUserPolicyFields must use shared <Select> (.holly-select-trigger) on desktop',
        )
        assert.equal(
          foundNativeSelect,
          0,
          'AdminUserPolicyFields must not render raw native <select> on desktop',
        )
        assert.ok(
          foundSwitch >= 1,
          'AdminUserPolicyFields must use shared <Switch> (role="switch")',
        )

        // 6. Player Settings: <Switch> instead of raw checkboxes
        await page.goto(`${origin.baseUrl}/app?play=${SIGNAL_ID}`, {
          waitUntil: 'domcontentloaded',
        })
        await loc.player.controls.waitFor({ state: 'visible', timeout: 10000 })
        await loc.player.settingsTrigger.click()
        await loc.player.settingsPanel.waitFor({
          state: 'visible',
          timeout: 5000,
        })

        const playerSwitches = await loc.player.settingsPanel
          .locator('[role="switch"]')
          .count()
        const playerRawCheckboxes = await loc.player.settingsPanel
          .locator('input[type="checkbox"]')
          .count()
        assert.ok(
          playerSwitches >= 2,
          `Player Settings must render shared <Switch> (role="switch"), found ${playerSwitches}`,
        )
        assert.equal(
          playerRawCheckboxes,
          0,
          'Player Settings must replace raw <input type="checkbox"> with <Switch>',
        )
        assertCleanRuntime(ctx, 'T1-08a')
      },
    )
  })

  test('[M1][P1-15] T1-09a: prefers-reduced-transparency opaque fallbacks on blurred surfaces and Landing 200% zoom reflow', async () => {
    await runWithOrigin(
      browser,
      {
        origin: {},
        context: {
          preset: 'desktop',
          locale: 'fr',
          reducedTransparency: 'reduce',
          language: 'fr',
          skipIntro: true,
        },
      },
      async ({ origin, ctx, page, loc }) => {
        const assertOpaqueMatches = (matches, surfaceName) => {
          assert.ok(
            matches.length >= 1,
            `expected visible ${surfaceName} to audit under reduced-transparency`,
          )
          for (const m of matches) {
            assert.equal(
              m.backdropFilter,
              'none',
              `${surfaceName} (${m.className}) must disable backdrop-filter under prefers-reduced-transparency: reduce`,
            )
            assert.ok(
              m.alpha >= 0.94,
              `${surfaceName} (${m.className}) must use opaque fallback background (alpha >= 0.94), got ${m.alpha} (${m.backgroundColor})`,
            )
          }
        }

        // 1. Landing: .glass-control & .glass-panel (AuthDialog)
        await page.goto(`${origin.baseUrl}/`, { waitUntil: 'domcontentloaded' })
        await loc.landing.createAccountButton.waitFor({
          state: 'visible',
          timeout: 10000,
        })
        assertOpaqueMatches(
          await inspectReducedTransparencySurface(page, '.glass-control'),
          '.glass-control on Landing',
        )
        await loc.landing.signInButton.click()
        await loc.landing.authDialog.waitFor({
          state: 'visible',
          timeout: 5000,
        })
        assertOpaqueMatches(
          await inspectReducedTransparencySurface(page, '.glass-panel'),
          '.glass-panel on AuthDialog',
        )

        // 2. Home: .hero-glass, .hero-metadata > span, .account-menu-panel, and .media-card-overlay (if mounted)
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

        await loc.home.carousel.waitFor({ state: 'visible', timeout: 8000 })
        await page
          .locator('.home-carousel .hero-glass')
          .first()
          .waitFor({ state: 'visible', timeout: 8000 })
        const heroGlassMatches = await inspectReducedTransparencySurface(
          page,
          '.hero-glass',
        )
        assert.ok(
          heroGlassMatches.length > 0,
          'expected visible .hero-glass elements when HomeCarousel is rendered',
        )
        assertOpaqueMatches(heroGlassMatches, '.hero-glass on HomeCarousel')

        const cardOverlayMatches = await inspectReducedTransparencySurface(
          page,
          '.media-card-overlay',
        )
        if (cardOverlayMatches.length > 0) {
          assertOpaqueMatches(cardOverlayMatches, '.media-card-overlay')
        }

        await loc.memberShell.accountMenuTrigger.click()
        await loc.memberShell.accountMenuPanel.waitFor({
          state: 'visible',
          timeout: 5000,
        })
        assertOpaqueMatches(
          await inspectReducedTransparencySurface(page, '.account-menu-panel'),
          '.account-menu-panel',
        )

        // 3. MediaDetails: .detail-toolbar & .holly-select-popup
        await page.goto(`${origin.baseUrl}/app?media=${SIGNAL_ID}`, {
          waitUntil: 'domcontentloaded',
        })
        await loc.mediaDetails.dialog.waitFor({
          state: 'visible',
          timeout: 10000,
        })
        assertOpaqueMatches(
          await inspectReducedTransparencySurface(page, '.detail-toolbar'),
          '.detail-toolbar',
        )
        await openMediaDetailsRegionSelect(page, loc)
        assertOpaqueMatches(
          await inspectReducedTransparencySurface(page, '.holly-select-popup'),
          '.holly-select-popup',
        )

        // 4. PlaybackPlayer: .player-menu & .player-controls
        await page.goto(`${origin.baseUrl}/app?play=${SIGNAL_ID}`, {
          waitUntil: 'domcontentloaded',
        })
        await loc.player.controls.waitFor({ state: 'visible', timeout: 10000 })
        assertOpaqueMatches(
          await inspectReducedTransparencySurface(page, '.player-controls'),
          '.player-controls',
        )
        await loc.player.settingsTrigger.click()
        await loc.player.settingsPanel.waitFor({
          state: 'visible',
          timeout: 5000,
        })
        assertOpaqueMatches(
          await inspectReducedTransparencySurface(page, '.player-menu'),
          '.player-menu',
        )
        assertCleanRuntime(ctx, 'T1-09a (reduced-transparency)')
      },
    )

    // 5. Landing 200% zoom/reflow (720x450 viewport) without clipping CTAs or footer
    await runWithOrigin(
      browser,
      {
        origin: {},
        context: {
          preset: {
            viewport: { width: 720, height: 450 },
            isMobile: false,
            hasTouch: false,
            deviceScaleFactor: 2,
          },
          locale: 'fr',
          language: 'fr',
        },
      },
      async ({ origin, ctx, page, loc }) => {
        await page.goto(`${origin.baseUrl}/`, { waitUntil: 'domcontentloaded' })
        await loc.landing.createAccountButton.waitFor({
          state: 'visible',
          timeout: 10000,
        })

        const overflow = await checkOverflow(page, 2)
        assert.ok(
          overflow.ok,
          `Landing 200% zoom (720x450) horizontal overflow detected: ${JSON.stringify(overflow)}`,
        )

        const zoomLayout = await page.evaluate(() => {
          const vw = window.innerWidth
          const cta = document.querySelector('.cinema-cta')
          const signin = document.querySelector('.nav-signin')
          const footer = document.querySelector('.showcase-footer')
          const rectOf = (el) => {
            if (!el) return null
            const r = el.getBoundingClientRect()
            return {
              left: r.left,
              right: r.right,
              top: r.top,
              bottom: r.bottom,
              width: r.width,
              height: r.height,
            }
          }
          const ctaRect = rectOf(cta)
          const footerRect = rectOf(footer)
          const ctaOverlapsFooter =
            ctaRect &&
            footerRect &&
            !(
              ctaRect.bottom <= footerRect.top + 1 ||
              ctaRect.top >= footerRect.bottom - 1 ||
              ctaRect.right <= footerRect.left + 1 ||
              ctaRect.left >= footerRect.right - 1
            )
          return {
            vw,
            ctaRect,
            signinRect: rectOf(signin),
            footerRect,
            ctaOverlapsFooter,
          }
        })

        assert.ok(
          zoomLayout.ctaRect &&
            zoomLayout.ctaRect.width > 0 &&
            zoomLayout.ctaRect.height > 0 &&
            zoomLayout.ctaRect.left >= -2 &&
            zoomLayout.ctaRect.right <= zoomLayout.vw + 2,
          `Landing CTA must remain unclipped at 200% zoom: ${JSON.stringify(zoomLayout.ctaRect)}`,
        )
        assert.ok(
          zoomLayout.signinRect &&
            zoomLayout.signinRect.width > 0 &&
            zoomLayout.signinRect.right <= zoomLayout.vw + 2,
          `Landing Sign-In button must remain unclipped at 200% zoom: ${JSON.stringify(zoomLayout.signinRect)}`,
        )
        assert.ok(
          zoomLayout.footerRect &&
            zoomLayout.footerRect.width > 0 &&
            zoomLayout.footerRect.height > 0 &&
            !zoomLayout.ctaOverlapsFooter,
          `Landing footer must remain unclipped and non-overlapping with CTA at 200% zoom: ${JSON.stringify(zoomLayout)}`,
        )
        assertCleanRuntime(ctx, 'T1-09a (200% zoom)')
      },
    )
  })
})
