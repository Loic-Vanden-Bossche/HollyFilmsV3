import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { after, before, describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  getLongTasks,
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
} from './helpers/i18n-assertions.mjs'
import { anyTextRegex, createLocators } from './helpers/locators.mjs'
import { createMockOrigin } from './helpers/mock-server.mjs'
import { checkOverflow } from './helpers/probes.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const WEB_SRC_DIR = path.resolve(HERE, '../../src')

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

async function openMemberPage(browser, origin, routePath, options = {}) {
  const ctx = await openAppContext(browser, {
    preset: options.preset ?? 'desktop',
    locale: options.locale ?? 'fr',
    language: options.language ?? options.locale ?? 'fr',
    navigatorLanguages: options.navigatorLanguages,
    session: options.admin ? ADMIN_SESSION : MEMBER_SESSION,
    skipIntro: options.skipIntro ?? true,
    serviceWorkers: options.serviceWorkers ?? 'block',
    trackLongTasks: options.trackLongTasks ?? false,
  })
  await ctx.page.goto(`${origin.baseUrl}${routePath}`, {
    waitUntil: 'domcontentloaded',
  })
  return ctx
}

async function openPublicPage(browser, origin, routePath = '/', options = {}) {
  const ctx = await openAppContext(browser, {
    preset: options.preset ?? 'desktop',
    locale: options.locale ?? 'fr',
    language: options.language ?? options.locale ?? 'fr',
    navigatorLanguages: options.navigatorLanguages,
    serviceWorkers: options.serviceWorkers ?? 'block',
    trackLongTasks: options.trackLongTasks ?? false,
  })
  await ctx.page.goto(`${origin.baseUrl}${routePath}`, {
    waitUntil: 'domcontentloaded',
  })
  return ctx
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

describe('Tier 1 — R4 / M4 Localization, Editorial Voice & Responsive Polish', () => {
  let origin
  let browser

  before(async () => {
    origin = await createMockOrigin({ providerOfferMode: 'canonical' })
    browser = await launchBrowser()
  })

  after(async () => {
    if (browser) await browser.close()
    if (origin) await origin.close()
  })

  test('[M4][P0-12] T1-34a: 5 P0 localization leaks across fr, en, and zh-Hans', async () => {
    origin.setProviderOffersMode('canonical')

    // 1) Watch-provider offers, country sort, and TMDB legal notice across fr / en / zh-Hans
    const rawFrenchOffers =
      /\b(Abonnement|Location|Achat|Gratuit|Avec publicité)\b/i
    const rawCanonicalOffers = /\b(flatrate|free|ads|rent|buy)\b/i

    for (const locale of ['fr', 'en', 'zh-Hans']) {
      const ctx = await openMemberPage(
        browser,
        origin,
        `/app?media=${SIGNAL_ID}`,
        { locale },
      )
      try {
        const loc = createLocators(ctx.page, locale)
        await loc.mediaDetails.dialog.waitFor({ state: 'visible' })
        await loc.mediaDetails.providersSection.waitFor({ state: 'visible' })

        const offerItems = loc.mediaDetails.providersSection.locator(
          '.detail-provider small',
        )
        await offerItems.first().waitFor({ state: 'visible' })
        const offerTexts = await offerItems.allTextContents()
        assert.ok(
          offerTexts.length > 0,
          `${locale}: expected visible watch-provider offer labels`,
        )

        for (const offerText of offerTexts) {
          assert.equal(
            rawCanonicalOffers.test(offerText),
            false,
            `${locale}: untranslated canonical provider offer "${offerText}"`,
          )
          if (locale !== 'fr') {
            assert.equal(
              rawFrenchOffers.test(offerText),
              false,
              `${locale}: raw French provider offer leak "${offerText}"`,
            )
          }
        }

        // 2) Watch-provider country list sorted via active locale
        const providerSettingsBtn = loc.mediaDetails.providersSection
          .locator('button[aria-expanded]')
          .last()
        await providerSettingsBtn.click()
        await loc.mediaDetails.providerRegionSelect.waitFor({
          state: 'visible',
        })
        await loc.mediaDetails.providerRegionSelect.click()
        await loc.select.popup.waitFor({ state: 'visible' })

        const optionLabels = await loc.select.options.allTextContents()
        const trimmedLabels = optionLabels
          .map((label) => label.trim())
          .filter(Boolean)
        assert.ok(
          trimmedLabels.length >= 6,
          `${locale}: expected at least 6 watch-provider countries, got ${trimmedLabels.length}`,
        )
        const expectedSorted = [...trimmedLabels].sort((a, b) =>
          a.localeCompare(b, locale),
        )
        assert.deepEqual(
          trimmedLabels,
          expectedSorted,
          `${locale}: watch-provider country list is not sorted with localeCompare(..., '${locale}')`,
        )
        await ctx.page.keyboard.press('Escape')

        // 5) MediaDetails TMDB legal notice translated in fr (not raw English)
        const attributionSummary =
          loc.mediaDetails.attribution.locator('summary')
        if ((await attributionSummary.count()) > 0) {
          await attributionSummary.first().click()
        }
        const attributionText =
          (await loc.mediaDetails.attribution.textContent()) ?? ''
        assert.ok(
          attributionText.trim().length > 0,
          `${locale}: expected TMDB attribution text`,
        )
        if (locale === 'fr') {
          assert.equal(
            /This product uses the TMDB API but is not endorsed or certified by TMDB\./i.test(
              attributionText,
            ),
            false,
            `fr: TMDB legal notice still appears in raw English: "${attributionText.trim()}"`,
          )
        }
      } finally {
        await ctx.close()
      }
    }

    // 3) NotificationsPage bodies localized + persisted hollyfilms.language honored + SW locale
    for (const locale of ['en', 'zh-Hans']) {
      const ctx = await openMemberPage(browser, origin, '/notifications', {
        locale,
        navigatorLanguages: ['fr-FR'],
      })
      try {
        const loc = createLocators(ctx.page, locale)
        await loc.notifications.root.waitFor({ state: 'visible' })
        await loc.notifications.items.first().waitFor({ state: 'visible' })

        const storedLanguage = await ctx.page.evaluate(() =>
          window.localStorage.getItem('hollyfilms.language'),
        )
        assert.equal(
          storedLanguage,
          locale,
          `Expected persisted hollyfilms.language to equal "${locale}"`,
        )

        const notificationTexts =
          await loc.notifications.items.allTextContents()
        assert.ok(
          notificationTexts.length > 0,
          `${locale}: expected seeded notifications`,
        )
        for (const itemText of notificationTexts) {
          assert.equal(
            /Votre demande pour|Les sous-titres français|Votre compte membre a été approuvé/i.test(
              itemText,
            ),
            false,
            `${locale}: unlocalized French notification body leaked: "${itemText.trim()}"`,
          )
        }
      } finally {
        await ctx.close()
      }
    }

    // Verify SW honors persisted language preference rather than only navigator.languages
    const swCtx = await openAppContext(browser, {
      preset: 'desktop',
      // Use 'en' browser locale so WorkerNavigator.languages inside SW is ['en-US'],
      // forcing SW to read persisted hollyfilms.language='zh-Hans' rather than navigator.languages.
      locale: 'en',
      language: 'zh-Hans',
      navigatorLanguages: ['en-US'],
      session: MEMBER_SESSION,
      skipIntro: true,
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
      await swCtx.page.goto(`${origin.baseUrl}/profile`, {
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
      assert.ok(registrationId, 'Expected SW registrationId for push check')
      await cdp.send('ServiceWorker.deliverPushMessage', {
        origin: origin.baseUrl,
        registrationId,
        data: JSON.stringify({
          title: 'Demande de média approuvée',
          body: 'Ouvre tes demandes pour consulter la mise à jour.',
          tag: 'r4-sw-locale',
          id: '10000000-0000-4000-8000-000000000001',
          userId: '00000000000000000000000000000001',
          url: '/requests',
        }),
      })
      await swCtx.page.waitForFunction(
        () => Boolean(window.__e2eLastPush),
        null,
        {
          timeout: 10000,
        },
      )
      const pushPayload = await swCtx.page.evaluate(() => window.__e2eLastPush)
      assert.equal(
        /[\u4e00-\u9fff]/.test(pushPayload.title) &&
          /[\u4e00-\u9fff]/.test(pushPayload.options?.body ?? ''),
        true,
        `SW push should localize into persisted zh-Hans despite navigator.languages=['en-US'], got title="${pushPayload.title}" body="${pushPayload.options?.body}"`,
      )
      await cdp.detach().catch(() => {})
    } finally {
      await swCtx.close()
    }

    // 4) zh-Hans headings have no trailing ASCII '.'
    for (const routePath of [
      '/app',
      '/app/movies',
      '/app/favorites',
      '/profile',
      '/requests',
      '/notifications',
      '/admin',
    ]) {
      const ctx = await openMemberPage(browser, origin, routePath, {
        locale: 'zh-Hans',
        admin: routePath.startsWith('/admin'),
      })
      try {
        await ctx.page.waitForLoadState('networkidle')
        const headings = await collectVisibleHeadings(ctx.page)
        assert.ok(
          headings.length > 0,
          `zh-Hans ${routePath}: expected visible headings`,
        )
        for (const heading of headings) {
          assert.equal(
            /[\u4e00-\u9fff]\.\s*$/.test(heading.text),
            false,
            `zh-Hans ${routePath} <${heading.tag}> has trailing ASCII ".": "${heading.text}"`,
          )
        }
      } finally {
        await ctx.close()
      }
    }
  })

  test('[M4][P1-16] T1-35a: 100% formal FR vous, ZH terminology, FR Catalogue/Bibliotheque & Critiques/Avis, distinct empty requests', async () => {
    // 1) Formal FR vous across Landing, LoginForm (including auth error), Home, MediaDetails (reviews), Profile, Requests, Notifications, Admin
    const landingCtx = await openPublicPage(browser, origin, '/', {
      locale: 'fr',
    })
    try {
      const loc = createLocators(landingCtx.page, 'fr')
      await loc.landing.root.waitFor({ state: 'visible' })
      for (const line of await collectVisibleTextLines(landingCtx.page)) {
        assertFormalFrenchVous(line, 'Landing FR')
      }

      await loc.landing.signInButton.click()
      await loc.landing.authDialog.waitFor({ state: 'visible' })
      for (const line of await collectVisibleTextLines(
        landingCtx.page,
        'dialog.auth-dialog',
      )) {
        assertFormalFrenchVous(line, 'AuthDialog SignIn FR')
      }

      // Trigger failed authentication notice and verify vous
      await loc.login.usernameInput.fill('membre')
      await loc.login.passwordInput.fill('wrong-password-123')
      await loc.login.submitButton.click()
      await loc.login.error.waitFor({ state: 'visible' })
      const authErrorText = (await loc.login.error.textContent()) ?? ''
      assertFormalFrenchVous(authErrorText, 'Auth error FR')

      await loc.login.registerModeButton.click()
      for (const line of await collectVisibleTextLines(
        landingCtx.page,
        'dialog.auth-dialog',
      )) {
        assertFormalFrenchVous(line, 'AuthDialog Register FR')
      }
    } finally {
      await landingCtx.close()
    }

    const frRoutes = [
      { path: '/app', admin: false },
      { path: `/app?media=${SIGNAL_ID}`, admin: false },
      { path: '/profile', admin: false },
      { path: '/requests', admin: false },
      { path: '/requests?section=subtitles', admin: false },
      { path: '/notifications', admin: false },
      { path: '/admin', admin: true },
      { path: '/admin/requests', admin: true },
    ]

    for (const entry of frRoutes) {
      const ctx = await openMemberPage(browser, origin, entry.path, {
        locale: 'fr',
        admin: entry.admin,
      })
      try {
        await ctx.page.waitForLoadState('networkidle')
        if (entry.path.includes('media=')) {
          const loc = createLocators(ctx.page, 'fr')
          await loc.mediaDetails.dialog.waitFor({ state: 'visible' })
          await loc.mediaDetails.reviewsSection.waitFor({ state: 'visible' })

          // Open review editor to inspect review form labels/placeholders
          const writeBtn = loc.mediaDetails.reviewsSection
            .locator('button')
            .filter({
              hasText: anyTextRegex(
                'fr',
                [
                  'Écrire une critique',
                  'Modifier ma critique',
                  'Écrire un avis',
                  'Modifier mon avis',
                ],
                ['Écrire', 'Modifier'],
              ),
            })
            .first()
          if ((await writeBtn.count()) > 0) {
            await writeBtn.click()
          }

          // FR Critiques vs Avis distinction on MediaDetails
          const reviewsText =
            (await loc.mediaDetails.reviewsSection.textContent()) ?? ''
          assert.equal(
            /Écrire une critique|Modifier ma critique|Ta critique|Ton avis/i.test(
              reviewsText,
            ),
            false,
            `MediaDetails FR member reviews should use formal "Votre avis" / "avis" terminology rather than "critique" or "ton": "${reviewsText.slice(0, 200)}"`,
          )
        }
        for (const line of await collectVisibleTextLines(ctx.page)) {
          assertFormalFrenchVous(line, `FR ${entry.path}`)
        }
      } finally {
        await ctx.close()
      }
    }

    // 2) ZH terminology across Landing, Home, MediaDetails, Profile, Requests, Admin
    const zhPublicCtx = await openPublicPage(browser, origin, '/', {
      locale: 'zh-Hans',
    })
    try {
      const loc = createLocators(zhPublicCtx.page, 'zh-Hans')
      await loc.landing.root.waitFor({ state: 'visible' })
      for (const line of await collectVisibleTextLines(zhPublicCtx.page)) {
        assertZhTerminology(line, 'Landing ZH')
      }
    } finally {
      await zhPublicCtx.close()
    }

    for (const entry of [
      { path: '/app', admin: false },
      { path: `/app?media=${SIGNAL_ID}`, admin: false },
      { path: '/profile', admin: false },
      { path: '/requests', admin: false },
      { path: '/admin', admin: true },
    ]) {
      const ctx = await openMemberPage(browser, origin, entry.path, {
        locale: 'zh-Hans',
        admin: entry.admin,
      })
      try {
        await ctx.page.waitForLoadState('networkidle')
        for (const line of await collectVisibleTextLines(ctx.page)) {
          assertZhTerminology(line, `ZH ${entry.path}`)
        }
      } finally {
        await ctx.close()
      }
    }

    // 3) Distinct empty-request messaging between RequestsPage and AdminPage (fr and zh-Hans)
    const savedMediaRequests = [...origin.state.mediaRequests]
    const savedRegistrations = [...origin.state.registrations]
    origin.state.mediaRequests.length = 0
    origin.state.registrations.length = 0
    try {
      for (const locale of ['fr', 'zh-Hans']) {
        const reqCtx = await openMemberPage(browser, origin, '/requests', {
          locale,
        })
        let requestsEmptyText = ''
        try {
          const loc = createLocators(reqCtx.page, locale)
          await loc.requests.root.waitFor({ state: 'visible' })
          await loc.requests.emptyState.waitFor({ state: 'visible' })
          requestsEmptyText =
            (await loc.requests.emptyState.textContent())?.trim() ?? ''
        } finally {
          await reqCtx.close()
        }

        const adminCtx = await openMemberPage(browser, origin, '/admin', {
          locale,
          admin: true,
        })
        let adminEmptyText = ''
        try {
          const loc = createLocators(adminCtx.page, locale)
          await loc.admin.registrationsInbox.waitFor({ state: 'visible' })
          const adminEmpty =
            loc.admin.registrationsInbox.locator('.admin-empty')
          await adminEmpty.waitFor({ state: 'visible' })
          adminEmptyText = (await adminEmpty.textContent())?.trim() ?? ''
        } finally {
          await adminCtx.close()
        }

        assert.ok(
          requestsEmptyText.length > 0 && adminEmptyText.length > 0,
          `${locale}: expected non-empty empty-state messages on /requests and /admin`,
        )
        assert.notEqual(
          requestsEmptyText,
          adminEmptyText,
          `${locale}: RequestsPage empty state and AdminPage empty state must have distinct messaging ("${requestsEmptyText}")`,
        )
        if (locale === 'zh-Hans') {
          assert.equal(
            adminEmptyText.includes('申请'),
            true,
            `zh-Hans AdminPage empty registration message should use "申请", got "${adminEmptyText}"`,
          )
          assert.equal(
            requestsEmptyText.includes('请求'),
            true,
            `zh-Hans RequestsPage empty media request message should use "请求", got "${requestsEmptyText}"`,
          )
        }
      }
    } finally {
      origin.state.mediaRequests.push(...savedMediaRequests)
      origin.state.registrations.push(...savedRegistrations)
    }
  })

  test('[M4][P1-17] T1-36a: Intl.NumberFormat & Intl.PluralRules, zero singular, duration, Escape kbd, and bitrate units', async () => {
    // 1) FR comma decimals, NNBSP/NBSP %, 0 singular, duration, Escape kbd, and Mbit/s
    const frCtx = await openMemberPage(
      browser,
      origin,
      `/app?media=${SIGNAL_ID}`,
      { locale: 'fr' },
    )
    try {
      const loc = createLocators(frCtx.page, 'fr')
      await loc.mediaDetails.dialog.waitFor({ state: 'visible' })

      const dialogText = (await loc.mediaDetails.dialog.textContent()) ?? ''
      // Signal has CommunityRating 8.6, CriticRating 91%, progress 25%
      assert.equal(
        /8,6/.test(dialogText),
        true,
        `fr MediaDetails should format rating with comma decimal (8,6), got snippet: "${dialogText.slice(0, 300)}"`,
      )
      assert.equal(
        /\b8\.6\b/.test(dialogText),
        false,
        'fr MediaDetails must not display ASCII dot decimal "8.6"',
      )
      assert.equal(
        /[\u00A0\u202F]%/.test(dialogText),
        true,
        'fr MediaDetails percentage must use NBSP/NNBSP before "%"',
      )
      assert.equal(
        /\d%|\d %/.test(dialogText),
        false,
        'fr MediaDetails percentage must not omit spacing or use ASCII space before "%"',
      )

      await loc.mediaDetails.closeButton.click()
      await loc.mediaDetails.dialog.waitFor({ state: 'hidden' })

      // L'Odyssée d'Hiver has 165m runtime -> "2 h 45" in fr
      await frCtx.page.goto(`${origin.baseUrl}/app?media=${ODYSSEY_ID}`, {
        waitUntil: 'domcontentloaded',
      })
      await loc.mediaDetails.dialog.waitFor({ state: 'visible' })
      const odysseyText = (await loc.mediaDetails.dialog.textContent()) ?? ''
      assert.equal(
        /2\s*h\s*45/.test(odysseyText),
        true,
        `fr MediaDetails should format 165m duration as "2 h 45", got "${odysseyText.slice(0, 300)}"`,
      )

      await loc.mediaDetails.closeButton.click()
      await loc.mediaDetails.dialog.waitFor({ state: 'hidden' })

      // FR 0 singular in SearchResults
      await loc.search.input.click()
      await loc.search.input.fill('zzzznotfoundzzzz')
      await loc.search.resultsSection.waitFor({ state: 'visible' })
      await frCtx.page.waitForFunction(() => {
        const el = document.querySelector('#home-search-results .home-sort')
        return Boolean(el && /\d/.test(el.textContent || ''))
      })
      const searchCountText =
        (await loc.search.resultCountStatus.textContent()) ?? ''
      assertFrenchZeroSingular(
        searchCountText,
        'titre',
        'FR SearchResults 0 count',
      )
    } finally {
      await frCtx.close()
    }

    // FR PlaybackPlayer: localized <kbd> Escape keycap and unified Mbit/s
    const frPlayerCtx = await openMemberPage(
      browser,
      origin,
      `/app?play=${SIGNAL_ID}`,
      { locale: 'fr' },
    )
    try {
      const loc = createLocators(frPlayerCtx.page, 'fr')
      await loc.player.dialog.waitFor({ state: 'visible' })
      await loc.player.video.waitFor({ state: 'visible' })

      // Open shortcut help overlay via '?'
      await frPlayerCtx.page.keyboard.press('?')
      const kbdTexts = await frPlayerCtx.page
        .locator('dialog.player-shell kbd')
        .allTextContents()
      assert.ok(
        kbdTexts.length > 0,
        'fr player shortcut overlay (?) should render <kbd> keycaps',
      )
      const joined = kbdTexts.join(' ')
      assert.equal(
        /\bEsc\b/.test(joined),
        false,
        `fr player <kbd> keycaps should localize Escape as "Échap", got: ${JSON.stringify(kbdTexts)}`,
      )
      await frPlayerCtx.page.keyboard.press('Escape')

      // Open Settings -> Statistiques and verify Mbit/s + comma decimal
      await loc.player.settingsTrigger.click()
      await loc.player.settingsPanel.waitFor({ state: 'visible' })
      const statsButton = loc.player.settingsPanel
        .locator('button')
        .filter({ hasText: anyTextRegex('fr', ['Statistiques']) })
        .first()
      await statsButton.click()
      const statsText =
        (await loc.player.settingsPanel
          .locator('.player-stats')
          .textContent()) ?? ''
      assert.equal(
        /Mbit\/s/.test(statsText),
        true,
        `fr player stats bitrate should use "Mbit/s", got "${statsText}"`,
      )
      assert.equal(
        /\bMb\/s\b/.test(statsText),
        false,
        `fr player stats must not use raw "Mb/s", got "${statsText}"`,
      )
      assert.equal(
        /\d+,\d+/.test(statsText),
        true,
        `fr player stats numbers should use comma decimals, got "${statsText}"`,
      )
    } finally {
      await frPlayerCtx.close()
    }

    // 2) EN & zh-Hans duration & Mbps check
    for (const locale of ['en', 'zh-Hans']) {
      const ctx = await openMemberPage(
        browser,
        origin,
        `/app?media=${ODYSSEY_ID}`,
        { locale },
      )
      try {
        const loc = createLocators(ctx.page, locale)
        await loc.mediaDetails.dialog.waitFor({ state: 'visible' })
        const detailsText = (await loc.mediaDetails.dialog.textContent()) ?? ''
        if (locale === 'en') {
          assert.equal(
            /9\.1/.test(detailsText),
            true,
            `en MediaDetails should use dot decimal "9.1"`,
          )
          assert.equal(
            /2h\s*45m|2\s*h\s*45\s*m/i.test(detailsText),
            true,
            `en MediaDetails should format 165m duration cleanly ("2h 45m"), got "${detailsText.slice(0, 300)}"`,
          )
        } else {
          assert.equal(
            /2\s*小时\s*45/.test(detailsText),
            true,
            `zh-Hans MediaDetails should format 165m duration in Chinese ("2小时45分钟"), got "${detailsText.slice(0, 300)}"`,
          )
        }
      } finally {
        await ctx.close()
      }

      const playerCtx = await openMemberPage(
        browser,
        origin,
        `/app?play=${SIGNAL_ID}`,
        { locale },
      )
      try {
        const loc = createLocators(playerCtx.page, locale)
        await loc.player.dialog.waitFor({ state: 'visible' })
        await loc.player.settingsTrigger.click()
        await loc.player.settingsPanel.waitFor({ state: 'visible' })
        const statsButton = loc.player.settingsPanel
          .locator('button')
          .filter({
            hasText: anyTextRegex(locale, ['Statistiques'], ['Stats']),
          })
          .first()
        await statsButton.click()
        const statsText =
          (await loc.player.settingsPanel
            .locator('.player-stats')
            .textContent()) ?? ''
        assert.equal(
          /\bMbps\b/.test(statsText),
          true,
          `${locale} player stats bitrate should use "Mbps", got "${statsText}"`,
        )
        assert.equal(
          /\bMb\/s\b/.test(statsText),
          false,
          `${locale} player stats must not use "Mb/s", got "${statsText}"`,
        )
      } finally {
        await playerCtx.close()
      }
    }
  })

  test('[M4][P2-03] T1-37a: Responsive polish on 320x568 Landing, 390x844 Home header, carousel cap & dots, ProfilePage, RequestsPage', async () => {
    // 1) 320x568 Landing header collision + CTA pill wrapping + zero horizontal overflow
    for (const locale of ['fr', 'en']) {
      const landingCtx = await openPublicPage(browser, origin, '/', {
        preset: 'narrow',
        locale,
      })
      try {
        const loc = createLocators(landingCtx.page, locale)
        await loc.landing.root.waitFor({ state: 'visible' })

        const overflow = await checkOverflow(landingCtx.page, 0)
        assert.equal(
          overflow.ok,
          true,
          `320x568 Landing (${locale}) horizontal overflow: ${JSON.stringify(overflow)}`,
        )

        const logoBox = await loc.landing.logo.boundingBox()
        const langSelect = loc.landing.topbar
          .locator('.holly-select-trigger, select')
          .first()
        const langBox = await langSelect.boundingBox()
        const signInBox = await loc.landing.signInButton.boundingBox()

        assert.ok(logoBox && langBox && signInBox, 'Missing Landing nav boxes')
        assert.equal(
          rectsOverlap(logoBox, langBox),
          false,
          `320x568 Landing (${locale}) logo overlaps LanguageSelect: logo=${JSON.stringify(logoBox)} lang=${JSON.stringify(langBox)}`,
        )
        assert.equal(
          rectsOverlap(logoBox, signInBox),
          false,
          `320x568 Landing (${locale}) logo overlaps SignIn button`,
        )

        // Check CTA pills fit cleanly without awkward clipping
        const ctaBox = await loc.landing.createAccountButton.boundingBox()
        assert.ok(ctaBox, 'Missing Landing CTA button bounding box')
        assert.ok(
          ctaBox.x >= 0 && ctaBox.x + ctaBox.width <= 320,
          `320x568 Landing (${locale}) CTA exceeds viewport width: ${JSON.stringify(ctaBox)}`,
        )
      } finally {
        await landingCtx.close()
      }
    }

    // 2) 390x844 Home collapsed header (<= 140px) & HomeCarousel cap (<= 8 slides, >= 24px dots)
    const mobileHomeCtx = await openMemberPage(browser, origin, '/app', {
      preset: 'mobile',
      locale: 'fr',
    })
    try {
      const loc = createLocators(mobileHomeCtx.page, 'fr')
      await loc.home.carousel.waitFor({ state: 'visible' })

      const overflow = await checkOverflow(mobileHomeCtx.page, 0)
      assert.equal(
        overflow.ok,
        true,
        `390x844 Home overflow: ${JSON.stringify(overflow)}`,
      )

      const topbarBox = await loc.memberShell.topbar.boundingBox()
      assert.ok(topbarBox, 'Missing .home-topbar bounding box')
      assert.ok(
        topbarBox.height <= 140,
        `390x844 Home topbar height should collapse cleanly <= 140px, got ${topbarBox.height}px`,
      )

      const dotCount = await loc.home.carouselDots.count()
      assert.ok(
        dotCount > 1 && dotCount <= 8,
        `HomeCarousel should cap slides to <= 8 (got ${dotCount})`,
      )
      for (let i = 0; i < dotCount; i += 1) {
        const dotBox = await loc.home.carouselDots.nth(i).boundingBox()
        assert.ok(dotBox, `Missing dot ${i} bounding box`)
        assert.ok(
          dotBox.width >= 24 && dotBox.height >= 24,
          `HomeCarousel dot ${i} hit target must be >= 24x24px, got ${Math.round(dotBox.width)}x${Math.round(dotBox.height)}`,
        )
      }
    } finally {
      await mobileHomeCtx.close()
    }

    // 3) ProfilePage language row layout on 390x844 and 320x568
    for (const preset of ['mobile', 'narrow']) {
      const profileCtx = await openMemberPage(browser, origin, '/profile', {
        preset,
        locale: 'fr',
      })
      try {
        const loc = createLocators(profileCtx.page, 'fr')
        await loc.profile.root.waitFor({ state: 'visible' })
        await loc.profile.languageSelect.waitFor({ state: 'visible' })

        const overflow = await checkOverflow(profileCtx.page, 0)
        assert.equal(
          overflow.ok,
          true,
          `${preset} ProfilePage overflow: ${JSON.stringify(overflow)}`,
        )

        const selectBox = await loc.profile.languageSelect.boundingBox()
        assert.ok(selectBox, 'Missing ProfilePage language select box')
        const vw = preset === 'narrow' ? 320 : 390
        assert.ok(
          selectBox.x >= 0 && selectBox.x + selectBox.width <= vw,
          `${preset} ProfilePage language select overflows viewport: ${JSON.stringify(selectBox)}`,
        )
      } finally {
        await profileCtx.close()
      }
    }

    // 4) RequestsPage card max-width <= 1120px on desktop
    const reqCtx = await openMemberPage(browser, origin, '/requests', {
      preset: 'desktop',
      locale: 'fr',
    })
    try {
      const loc = createLocators(reqCtx.page, 'fr')
      await loc.requests.root.waitFor({ state: 'visible' })
      const firstRow = loc.requests.root.locator('.request-row').first()
      await firstRow.waitFor({ state: 'visible' })
      const rowBox = await firstRow.boundingBox()
      assert.ok(rowBox, 'Missing .request-row bounding box')
      assert.ok(
        rowBox.width <= 1120,
        `RequestsPage card width must be <= 1120px, got ${Math.round(rowBox.width)}px`,
      )
    } finally {
      await reqCtx.close()
    }
  })

  test('[M4][P2-07] T1-38a: Editorial voice (US English, FR NBSP/NNBSP, copy renames, concise FR buttons) and i18n/Storybook hygiene', async () => {
    // 1) US English sweep across Landing, Home, MediaDetails, Profile, Requests, Admin
    const enLanding = await openPublicPage(browser, origin, '/', {
      locale: 'en',
    })
    try {
      const loc = createLocators(enLanding.page, 'en')
      await loc.landing.root.waitFor({ state: 'visible' })
      for (const line of await collectVisibleTextLines(enLanding.page)) {
        assertUsEnglish(line, 'Landing EN')
      }
    } finally {
      await enLanding.close()
    }

    for (const entry of [
      { path: '/app', admin: false },
      { path: `/app?media=${SIGNAL_ID}`, admin: false },
      { path: '/profile', admin: false },
      { path: '/requests', admin: false },
      { path: '/admin', admin: true },
    ]) {
      const ctx = await openMemberPage(browser, origin, entry.path, {
        locale: 'en',
        admin: entry.admin,
      })
      try {
        await ctx.page.waitForLoadState('networkidle')
        for (const line of await collectVisibleTextLines(ctx.page)) {
          assertUsEnglish(line, `EN ${entry.path}`)
        }
      } finally {
        await ctx.close()
      }
    }

    // 2) FR Editorial copy renames ("Créez votre compte.", "Ravi de vous revoir.", "Enregistrer le réglage") + FR NBSP/NNBSP + concise FR buttons
    const frLanding = await openPublicPage(browser, origin, '/', {
      locale: 'fr',
    })
    try {
      const loc = createLocators(frLanding.page, 'fr')
      await loc.landing.root.waitFor({ state: 'visible' })
      for (const line of await collectVisibleTextLines(frLanding.page)) {
        assertFrenchSpacing(line, 'Landing FR spacing')
      }

      await loc.landing.signInButton.click()
      await loc.landing.authDialog.waitFor({ state: 'visible' })
      const loginDialogText = (await loc.landing.authDialog.textContent()) ?? ''
      assert.equal(
        loginDialogText.includes('Ravi de vous revoir.'),
        true,
        `Expected "Ravi de vous revoir." in FR LoginForm, got "${loginDialogText.slice(0, 200)}"`,
      )

      await loc.login.registerModeButton.click()
      const registerDialogText =
        (await loc.landing.authDialog.textContent()) ?? ''
      assert.equal(
        registerDialogText.includes('Créez votre compte.'),
        true,
        `Expected "Créez votre compte." in FR Register form, got "${registerDialogText.slice(0, 200)}"`,
      )
    } finally {
      await frLanding.close()
    }

    // SubtitleOffset save button copy rename ("Enregistrer le réglage")
    const frPlayer = await openMemberPage(
      browser,
      origin,
      `/app?play=${SIGNAL_ID}`,
      { locale: 'fr' },
    )
    try {
      const loc = createLocators(frPlayer.page, 'fr')
      await loc.player.dialog.waitFor({ state: 'visible' })
      await loc.player.subtitlesTrigger.click()
      await loc.player.settingsPanel.waitFor({ state: 'visible' })
      const syncBtn = loc.player.settingsPanel
        .locator('button')
        .filter({
          hasText: anyTextRegex('fr', ['Corriger la synchronisation']),
        })
        .first()
      await syncBtn.click()
      await loc.player.subtitleOffsetPanel.waitFor({ state: 'visible' })
      const offsetFooterText =
        (await loc.player.subtitleOffsetPanel
          .locator('footer')
          .textContent()) ?? ''
      assert.equal(
        offsetFooterText.includes('Enregistrer le réglage'),
        true,
        `Expected SubtitleOffset save button "Enregistrer le réglage", got "${offsetFooterText.trim()}"`,
      )
    } finally {
      await frPlayer.close()
    }

    // Concise FR action buttons + FR spacing across member pages
    for (const entry of [
      { path: '/profile', admin: false },
      { path: '/requests', admin: false },
      { path: '/admin', admin: true },
    ]) {
      const ctx = await openMemberPage(browser, origin, entry.path, {
        locale: 'fr',
        admin: entry.admin,
      })
      try {
        await ctx.page.waitForLoadState('networkidle')
        for (const line of await collectVisibleTextLines(ctx.page)) {
          assertFrenchSpacing(line, `FR ${entry.path} spacing`)
        }
        const verboseButtons = await ctx.page.evaluate(() => {
          const longLabels = []
          for (const btn of document.querySelectorAll(
            'button, a.request-link',
          )) {
            if (btn.closest('[aria-hidden="true"], .sr-only')) continue
            const style = getComputedStyle(btn)
            if (style.display === 'none' || style.visibility === 'hidden') {
              continue
            }
            const label = (btn.textContent || '').replace(/\s+/g, ' ').trim()
            if (label.length > 32) {
              longLabels.push(label)
            }
          }
          return longLabels
        })
        assert.deepEqual(
          verboseButtons,
          [],
          `FR ${entry.path} has overly verbose button labels (> 32 chars): ${JSON.stringify(verboseButtons)}`,
        )
      } finally {
        await ctx.close()
      }
    }

    // 3) i18n dictionary hygiene & Storybook missing-story check
    const enMod = await import('../../src/i18n/en.ts')
    const zhMod = await import('../../src/i18n/zh-Hans.ts')
    const enKeys = Object.keys(enMod.default)
    const zhKeys = Object.keys(zhMod.default)
    assert.deepEqual(
      enKeys.filter((k) => !Object.hasOwn(zhMod.default, k)),
      [],
      'en.ts and zh-Hans.ts must have exact key parity (missing in zh-Hans.ts)',
    )
    assert.deepEqual(
      zhKeys.filter((k) => !Object.hasOwn(enMod.default, k)),
      [],
      'en.ts and zh-Hans.ts must have exact key parity (extra in zh-Hans.ts)',
    )

    // Verify all 5 previously uncovered Storybook stories exist
    const expectedStories = [
      path.join(WEB_SRC_DIR, 'AdminUsers.stories.tsx'),
      path.join(WEB_SRC_DIR, 'AdminUserPolicyFields.stories.tsx'),
      path.join(WEB_SRC_DIR, 'ui', 'RequestRow.stories.tsx'),
      path.join(WEB_SRC_DIR, 'NotificationsPage.stories.tsx'),
      path.join(WEB_SRC_DIR, 'ui', 'TextInput.stories.tsx'),
    ]
    for (const storyPath of expectedStories) {
      const exists = await fs
        .access(storyPath)
        .then(() => true)
        .catch(() => false)
      assert.equal(
        exists,
        true,
        `Missing required Storybook coverage file: ${path.relative(WEB_SRC_DIR, storyPath)}`,
      )
    }
    assert.equal(
      isMessage('Bon retour.'),
      false,
      'Legacy key "Bon retour." should be replaced by "Ravi de vous revoir."',
    )
  })

  test('[M4][P3-02] T1-39a: Dynamic document.title per route across fr, en, zh-Hans & localized PWA manifest', async () => {
    const localizedSignalTitle = {
      fr: 'Signal',
      en: 'The Signal',
      'zh-Hans': '信号',
    }

    for (const locale of ['fr', 'en', 'zh-Hans']) {
      // Public Landing
      const pubCtx = await openPublicPage(browser, origin, '/', { locale })
      let landingTitle = ''
      try {
        await pubCtx.page.waitForLoadState('networkidle')
        landingTitle = await pubCtx.page.title()
        assert.ok(
          landingTitle.includes('HollyFilms'),
          `${locale} Landing title must include HollyFilms, got "${landingTitle}"`,
        )
      } finally {
        await pubCtx.close()
      }

      // Member routes
      const ctx = await openMemberPage(browser, origin, '/app', {
        locale,
        admin: true,
      })
      try {
        await ctx.page.waitForLoadState('networkidle')
        const homeTitle = await ctx.page.title()
        assert.ok(
          homeTitle.includes('HollyFilms') && homeTitle !== landingTitle,
          `${locale} /app title should differ dynamically from Landing ("${landingTitle}"), got "${homeTitle}"`,
        )

        // /app/movies
        await ctx.page.goto(`${origin.baseUrl}/app/movies`, {
          waitUntil: 'domcontentloaded',
        })
        await ctx.page.waitForLoadState('networkidle')
        const moviesTitle = await ctx.page.title()
        assert.ok(
          moviesTitle.includes('HollyFilms') && moviesTitle !== homeTitle,
          `${locale} /app/movies title should update dynamically from /app ("${homeTitle}"), got "${moviesTitle}"`,
        )

        // MediaDetails (Signal)
        await ctx.page.goto(`${origin.baseUrl}/app?media=${SIGNAL_ID}`, {
          waitUntil: 'domcontentloaded',
        })
        const loc = createLocators(ctx.page, locale)
        await loc.mediaDetails.dialog.waitFor({ state: 'visible' })
        await ctx.page.waitForFunction(
          (expected) => document.title.includes(expected),
          localizedSignalTitle[locale],
        )
        const detailsTitle = await ctx.page.title()
        assert.ok(
          detailsTitle.includes(localizedSignalTitle[locale]) &&
            detailsTitle.includes('HollyFilms'),
          `${locale} MediaDetails title must include "${localizedSignalTitle[locale]}" and "HollyFilms", got "${detailsTitle}"`,
        )

        // Close MediaDetails -> restores catalogue title
        await loc.mediaDetails.closeButton.click()
        await loc.mediaDetails.dialog.waitFor({ state: 'hidden' })
        const restoredTitle = await ctx.page.title()
        assert.equal(
          restoredTitle.includes(localizedSignalTitle[locale]),
          false,
          `${locale} closing MediaDetails must restore title without "${localizedSignalTitle[locale]}", got "${restoredTitle}"`,
        )

        // /profile, /requests, /notifications, /admin
        const routeTitles = new Set()
        for (const routePath of [
          '/profile',
          '/requests',
          '/notifications',
          '/admin',
        ]) {
          await ctx.page.goto(`${origin.baseUrl}${routePath}`, {
            waitUntil: 'domcontentloaded',
          })
          await ctx.page.waitForLoadState('networkidle')
          const routeTitle = await ctx.page.title()
          assert.ok(
            routeTitle.includes('HollyFilms'),
            `${locale} ${routePath} title must include HollyFilms, got "${routeTitle}"`,
          )
          assert.equal(
            routeTitles.has(routeTitle),
            false,
            `${locale} ${routePath} title "${routeTitle}" is not distinct from sibling member routes`,
          )
          routeTitles.add(routeTitle)
        }

        // Localized PWA manifest metadata
        const manifestHref = await ctx.page
          .locator('link[rel="manifest"]')
          .getAttribute('href')
        assert.ok(manifestHref, `${locale}: missing <link rel="manifest">`)
        const manifestRes = await ctx.page.request.get(
          new URL(manifestHref, origin.baseUrl).href,
        )
        assert.equal(manifestRes.status(), 200)
        const manifest = await manifestRes.json()
        assert.equal(
          manifest.lang,
          locale,
          `Expected PWA manifest.lang to match active locale "${locale}", got "${manifest.lang}"`,
        )
      } finally {
        await ctx.close()
      }
    }
  })

  test('[M4][P3-04] T1-40a: Cold Landing / JS network audit avoids eager Select & PerformanceProvider chunks and long task < 100 ms', async () => {
    const ctx = await openAppContext(browser, {
      preset: 'desktop',
      locale: 'fr',
      language: 'fr',
      trackLongTasks: true,
    })
    const fetchedJsUrls = []
    ctx.page.on('response', (response) => {
      const url = response.url()
      if (url.endsWith('.js') || url.includes('/assets/')) {
        if (/\.js(?:$|\?)/i.test(url)) {
          fetchedJsUrls.push(url)
        }
      }
    })

    try {
      await ctx.page.goto(`${origin.baseUrl}/`, {
        waitUntil: 'networkidle',
      })
      const loc = createLocators(ctx.page, 'fr')
      await loc.landing.root.waitFor({ state: 'visible' })
      await ctx.page.waitForTimeout(300)

      assert.ok(
        fetchedJsUrls.length > 0,
        'Expected at least 1 JS asset request on cold Landing load',
      )

      const eagerSelectChunk = fetchedJsUrls.find((url) =>
        /\/Select-[^/]+\.js/i.test(url),
      )
      assert.equal(
        Boolean(eagerSelectChunk),
        false,
        `Cold Landing must NOT eagerly fetch Select chunk: ${eagerSelectChunk ?? ''}`,
      )

      const eagerPerfChunk = fetchedJsUrls.find((url) =>
        /\/Performance(?:Provider|Panel)-[^/]+\.js/i.test(url),
      )
      assert.equal(
        Boolean(eagerPerfChunk),
        false,
        `Cold Landing must NOT eagerly fetch PerformanceProvider/PerformancePanel chunk: ${eagerPerfChunk ?? ''}`,
      )

      const longTasks = await getLongTasks(ctx.page)
      const longestMs = longTasks.reduce(
        (max, task) => Math.max(max, task.duration ?? 0),
        0,
      )
      assert.ok(
        longestMs < 100,
        `Cold Landing opening longest task must be < 100 ms, got ${longestMs.toFixed(1)} ms`,
      )

      // Clicking LanguageSelect on Landing still opens cleanly on demand
      const langTrigger = loc.landing.topbar
        .locator('.holly-select-trigger, button[aria-label]')
        .first()
      await langTrigger.click()
      await loc.select.popup.waitFor({ state: 'visible' })
    } finally {
      await ctx.close()
    }
  })
})
