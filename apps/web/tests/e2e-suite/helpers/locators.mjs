import { isMessage, safeT } from './i18n-assertions.mjs'

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function anyTextRegex(locale, keys = [], extraPatterns = []) {
  const candidates = []
  for (const key of keys) {
    if (isMessage(key)) {
      const translated = safeT(locale, key, undefined, null)
      if (translated) candidates.push(escapeRegExp(translated))
    } else if (locale === 'fr') {
      candidates.push(escapeRegExp(key))
    }
  }
  for (const pattern of extraPatterns) {
    if (pattern) candidates.push(escapeRegExp(pattern))
  }
  if (!candidates.length) {
    return /.^/
  }
  return new RegExp(candidates.join('|'), 'i')
}

export function createLocators(page, locale = 'fr') {
  const txt = (keys, extra) => anyTextRegex(locale, keys, extra)

  const landing = {
    root: page.locator('.showcase'),
    topbar: page.locator('.showcase-nav'),
    logo: page.locator('.showcase-logo'),
    signInButton: page
      .locator('.nav-signin')
      .or(page.getByRole('button', { name: txt(['Se connecter']) }))
      .first(),
    createAccountButton: page.locator('.cinema-cta').first(),
    googleButton: page.locator('.google-entry').first(),
    animationToggle: page.locator('.animation-toggle'),
    gallery: page.locator('.catalogue-gallery'),
    galleryCards: page.locator('.catalogue-gallery .catalogue-card'),
    authDialog: page.locator('dialog.auth-dialog[open]'),
    closeAuthDialog: page.locator('.close-dialog'),
  }

  const login = {
    card: page.locator('.auth-card'),
    modeSwitch: page.locator('.auth-switch'),
    loginModeButton: page
      .locator('.auth-switch button')
      .filter({ hasText: txt(['Connexion']) }),
    registerModeButton: page
      .locator('.auth-switch button')
      .filter({ hasText: txt(['Inscription']) }),
    heading: page.locator('.auth-card h1, .auth-card h2').filter({
      hasText: txt(
        [
          'Bon retour.',
          'Ravi de vous revoir.',
          'Créer votre compte.',
          'Créez votre compte.',
        ],
        [
          'Welcome back.',
          'Create your account.',
          '欢迎回来',
          '创建账户',
          '创建你的账户',
        ],
      ),
    }),
    usernameInput: page.locator('input[name="username"]'),
    passwordInput: page.locator('input[name="password"]'),
    passwordToggle: page.locator('.auth-password-toggle'),
    submitButton: page
      .locator('.auth-submit, .auth-card button[type="submit"]')
      .first(),
    error: page.locator('.auth-error'),
    notice: page.locator('.auth-notice'),
    success: page.locator('.auth-success'),
    returnToLoginButton: page
      .locator('.auth-success button')
      .filter({ hasText: txt(['Revenir à la connexion']) }),
  }

  const memberShell = {
    root: page.locator('.member-shell').first(),
    skipLink: page.locator('.skip-link, .home-skip').first(),
    topbar: page.locator('.home-topbar').first(),
    gooeyNav: page.locator('.rb-gooey-nav'),
    navLink: (section) => {
      const paths = {
        home: '/app',
        favorites: '/app/favorites',
        movies: '/app/movies',
        series: '/app/series',
        collections: '/app/collections',
      }
      const labels = {
        home: ['Accueil', 'Home', '首页'],
        favorites: ['Favoris', 'Favorites', '收藏'],
        movies: ['Films', 'Movies', '电影'],
        series: ['Séries', 'Series', '剧集'],
        collections: ['Collections', '合集'],
      }
      const href = paths[section] ?? '/app'
      const sectionLabels = labels[section] ?? labels.home
      const labelRegex = new RegExp(`^(${sectionLabels.join('|')})$`, 'i')
      return page
        .locator(
          `.home-topbar a[href="${href}"], .rb-gooey-nav a[href="${href}"]`,
        )
        .or(
          page.locator('.rb-gooey-nav button').filter({ hasText: labelRegex }),
        )
        .first()
    },
    accountMenuTrigger: page.locator('.account-menu-trigger'),
    accountMenuPanel: page.locator('.account-menu-panel'),
    accountUnreadDot: page.locator('.account-unread-dot'),
    profileLink: page.locator('.account-menu-panel a[href="/profile"]'),
    adminLink: page.locator('.account-menu-panel a[href="/admin"]'),
    requestsLink: page.locator('.account-menu-panel a[href="/requests"]'),
    notificationsLink: page.locator(
      '.account-menu-panel a[href="/notifications"]',
    ),
    signOutButton: page
      .locator(
        '.account-menu-panel button, .account-menu-panel [role="menuitem"], .home-topbar button, .profile-page button',
      )
      .filter({
        hasText: txt([
          'Se déconnecter',
          'Déconnexion…',
          'Déconnexion en cours',
        ]),
      })
      .or(
        page.locator(
          `.home-topbar button[aria-label="${safeT(locale, 'Se déconnecter', undefined, 'Sign out')}"]`,
        ),
      )
      .first(),
  }

  const search = {
    container: page.locator('.cinema-search'),
    input: page.locator('.cinema-search input[type="search"]'),
    clearButton: page.locator('.cinema-search-clear'),
    closeButton: page.locator('.cinema-search-close'),
    resultsSection: page.locator('#home-search-results'),
    resultTiles: page.locator('#home-search-results .media-tile'),
    resultCountStatus: page.locator('#home-search-results .home-sort'),
    discoverySection: page.locator('.discovery-results'),
    discoveryCards: page.locator('.discovery-grid .artwork-preview'),
    discoveryRequestButtons: page
      .locator('.discovery-results button')
      .filter({ hasText: txt(['Demander']) }),
  }

  const home = {
    page: page.locator('.home-page'),
    intro: page.locator('.home-intro'),
    carousel: page.locator('.home-carousel'),
    carouselTitle: page.locator('.home-carousel h1, .home-carousel h2').first(),
    carouselDots: page.locator('.hero-dots button'),
    carouselNext: page
      .locator('.home-carousel button')
      .filter({ hasText: txt(['Titre suivant']) })
      .or(
        page.locator(
          `.home-carousel button[aria-label="${safeT(locale, 'Titre suivant', undefined, 'Next title')}"]`,
        ),
      )
      .first(),
    carouselPrev: page
      .locator('.home-carousel button')
      .filter({ hasText: txt(['Titre précédent']) })
      .or(
        page.locator(
          `.home-carousel button[aria-label="${safeT(locale, 'Titre précédent', undefined, 'Previous title')}"]`,
        ),
      )
      .first(),
    carouselOpenDetails: page
      .locator('.home-carousel a, .home-carousel button')
      .filter({ hasText: txt(['Voir la fiche']) })
      .first(),
    carouselPlay: page
      .locator('.home-carousel a, .home-carousel button')
      .filter({ hasText: txt(['Lire', 'Reprendre']) })
      .first(),
    shelves: page.locator('.home-shelf, [data-home-shelf]'),
    resumeShelf: page.locator('[data-home-shelf="resume"]'),
    mediaTiles: page.locator('.media-tile'),
    mediaTileTriggers: page.locator(
      '.media-tile-select, .artwork-preview-trigger',
    ),
    artworkPreviewPanel: page.locator('.artwork-preview-panel'),
    artworkPreviewOpen: page.locator('.artwork-preview-open'),
    artworkPreviewClose: page.locator('.artwork-preview-close'),
    libraryGrid: page.locator('.home-grid'),
    shelfSeeAllLinks: page.locator('.home-shelf a').filter({
      hasText: txt(
        ['Voir tout', 'Tous les films', 'Toutes les séries'],
        ['See all', 'View all', '查看全部'],
      ),
    }),
  }

  const mediaDetails = {
    dialog: page.locator('dialog.media-dialog[open]'),
    title: page.locator('#media-detail-title'),
    closeButton: page
      .locator('dialog.media-dialog button')
      .filter({
        hasText: txt(['Fermer la fiche', 'Fermer']),
      })
      .or(
        page.locator(
          `dialog.media-dialog button[aria-label="${safeT(locale, 'Fermer la fiche', undefined, 'Close details')}"]`,
        ),
      )
      .first(),
    sectionNav: page.locator('.detail-section-nav'),
    sectionTabs: page.locator(
      '.detail-section-nav a, .detail-section-nav button',
    ),
    overview: page.locator(
      '.detail-hero, .detail-overview, dialog.media-dialog',
    ),
    playButton: page
      .locator('dialog.media-dialog button, dialog.media-dialog a')
      .filter({
        hasText: txt(['Lire', 'Lire la série', 'Reprendre', 'Depuis le début']),
      })
      .first(),
    favoriteButton: page
      .locator('dialog.media-dialog button')
      .filter({
        hasText: txt(['Ajouter aux favoris', 'Retirer des favoris']),
      })
      .or(
        page.locator(
          `dialog.media-dialog button[aria-label="${safeT(locale, 'Ajouter aux favoris', undefined, 'Add to favorites')}"]`,
        ),
      )
      .first(),
    watchedButton: page
      .locator('dialog.media-dialog button')
      .filter({
        hasText: txt(['Marquer comme vu', 'Marquer comme non vu']),
      })
      .first(),
    trailerButton: page
      .locator('dialog.media-dialog button, dialog.media-dialog a')
      .filter({
        hasText: txt(['Bande-annonce', 'Bande-annonce locale'], ['Trailer']),
      })
      .first(),
    seasonsSection: page.locator(
      '#detail-episodes, #detail-seasons, [data-detail-section="episodes"], .detail-episodes',
    ),
    castSection: page.locator('#detail-cast'),
    scenesSection: page.locator('#detail-scenes'),
    relatedSection: page.locator('#detail-related'),
    reviewsSection: page.locator('#detail-reviews'),
    providersSection: page.locator('#detail-providers'),
    providerRegionSelect: page.locator(
      '#detail-providers .holly-select-trigger, #detail-providers select',
    ),
    providerSearchInput: page.locator(
      '#detail-providers input[type="search"], #detail-providers input[type="text"]',
    ),
    subtitlesDetails: page.locator('.subtitle-detail'),
    subtitlesSummary: page.locator('.subtitle-detail summary'),
    attribution: page.locator('.detail-attribution'),
  }

  const player = {
    dialog: page.locator('dialog.player-shell[open]'),
    viewport: page.locator('.player-viewport'),
    video: page.locator('video.player-video'),
    backButton: page.locator('.player-back'),
    controls: page.locator('.player-controls'),
    timeline: page.locator('.player-controls input[type="range"]').first(),
    playToggle: page.locator('.player-toggle'),
    seekBackButton: page
      .locator('.player-controls button')
      .filter({
        hasText: txt(
          ['Reculer de 10 secondes', 'Reculer de 10 s'],
          ['Rewind 10s', 'Back 10s'],
        ),
      })
      .or(
        page.locator(
          `.player-controls button[aria-label="${safeT(locale, 'Reculer de 10 secondes', undefined, 'Rewind 10 seconds')}"]`,
        ),
      )
      .first(),
    seekForwardButton: page
      .locator('.player-controls button')
      .filter({
        hasText: txt(
          [
            'Avancer de 30 secondes',
            'Avancer de 10 secondes',
            'Avancer de 10 s',
          ],
          ['Forward 30s', 'Forward 10s'],
        ),
      })
      .or(
        page.locator(
          `.player-controls button[aria-label="${safeT(locale, 'Avancer de 30 secondes', undefined, 'Forward 30 seconds')}"]`,
        ),
      )
      .first(),
    volumeControl: page.locator('.player-volume-control'),
    volumeSlider: page.locator('.player-volume-control input[type="range"]'),
    muteButton: page.locator('.player-volume-control button').first(),
    subtitlesTrigger: page.locator('[data-subtitles-trigger]'),
    settingsTrigger: page.locator('[data-player-menu-trigger="settings"]'),
    settingsPanel: page.locator('.player-menu'),
    settingsHeading: page.locator('.player-menu header h2'),
    settingsBackButton: page.locator('.player-menu header button').filter({
      hasText: txt(['Retour'], ['Back', '返回']),
    }),
    settingsCloseButton: page.locator('.player-menu-close'),
    subtitleOffsetPanel: page.locator('.subtitle-sync'),
    subtitleOffsetSaveButton: page
      .locator('.subtitle-sync button')
      .filter({
        hasText: txt(
          ['C’est bon', 'Enregistrer le réglage'],
          ['Save setting', 'Done', '保存设置'],
        ),
      })
      .first(),
    syncPlayGroupInput: page.locator('.player-menu input[type="text"]').first(),
    syncPlayCreateButton: page
      .locator('.player-menu button')
      .filter({ hasText: txt(['Créer un groupe']) })
      .first(),
    upNextOverlay: page.locator('.player-up-next, [data-player-up-next]'),
    shortcutOverlay: page.locator('.player-shortcuts, [data-player-shortcuts]'),
  }

  const profile = {
    root: page.locator('.profile-page'),
    heading: page.locator('.profile-heading h1'),
    languageSelect: page
      .locator('.profile-page .holly-select-trigger, .profile-page select')
      .first(),
    performanceRadio: (mode) =>
      page
        .locator(
          '.profile-page [role="radio"], .profile-page input[type="radio"], .profile-page button',
        )
        .filter({
          hasText: txt(
            mode === 'light' ? ['Léger'] : ['Cinéma'],
            mode === 'light' ? ['Light', '轻量'] : ['Cinema', '影院'],
          ),
        })
        .first(),
    signOutButton: page
      .locator('.profile-page button')
      .filter({ hasText: txt(['Se déconnecter', 'Déconnexion…']) })
      .first(),
  }

  const requests = {
    root: page.locator('.requests-page'),
    dialog: page.locator('.media-request-dialog'),
    confirmButton: page
      .locator('.media-request-dialog button')
      .filter({ hasText: txt(['Confirmer']) })
      .first(),
    cancelDialogButton: page
      .locator('.media-request-dialog button')
      .filter({ hasText: txt(['Annuler']) })
      .first(),
    watchButton: page
      .locator('.requests-page a, .requests-page button')
      .filter({
        hasText: txt(
          ['Voir / Lire', 'Voir la fiche'],
          ['Watch / Play', 'Watch'],
        ),
      }),
    cancelRequestButton: page.locator('.requests-page button').filter({
      hasText: txt(
        ['Annuler la demande', 'Annuler'],
        ['Cancel request', 'Cancel'],
      ),
    }),
    emptyState: page.locator(
      '.requests-page .request-empty, .requests-page [data-empty-state]',
    ),
  }

  const notifications = {
    root: page.locator('.notifications-page'),
    markAllReadButton: page
      .locator('.notifications-page button')
      .filter({ hasText: txt(['Tout marquer comme lu']) })
      .first(),
    items: page.locator('.notifications-page article, .notifications-page li'),
    emptyState: page
      .locator('.notifications-page')
      .filter({ hasText: txt(['Aucune notification pour le moment']) }),
  }

  const admin = {
    dashboard: page.locator('.admin-dashboard'),
    navigation: page.locator('.admin-navigation'),
    usersNavLink: page.locator('.admin-navigation a[href="/admin"]'),
    mediaRequestsNavLink: page.locator(
      '.admin-navigation a[href*="section=media"]',
    ),
    subtitleRequestsNavLink: page.locator(
      '.admin-navigation a[href*="section=subtitles"]',
    ),
    registrationsInbox: page.locator('.admin-registration-inbox'),
    userSearchInput: page.locator('.admin-user-search input[type="search"]'),
    addUserButton: page
      .locator('.admin-accounts-heading button')
      .filter({ hasText: txt(['Ajouter un utilisateur']) })
      .first(),
    userEditorDialog: page.locator('dialog.admin-user-editor[open]'),
    userEditorClose: page.locator('.admin-user-editor-close'),
    userPolicyFields: page.locator(
      'dialog.admin-user-editor .holly-select-trigger, dialog.admin-user-editor select',
    ),
  }

  const performance = {
    launchButton: page.locator('.performance-launch'),
    dialog: page.locator('dialog.performance-dialog[open]'),
    panel: page.locator('.performance-panel'),
    closeButton: page.locator('.performance-panel header button').first(),
    metrics: page.locator('.performance-metrics'),
    graphSummary: page.locator('.performance-graph .sr-only'),
  }

  const select = {
    trigger: (scope) => (scope ?? page).locator('.holly-select-trigger'),
    popup: page.locator('.holly-select-popup[data-open]'),
    searchInput: page.locator('.holly-select-searchable input'),
    options: page.locator('.holly-select-popup [role="option"]'),
    nativeSelect: (scope) =>
      (scope ?? page).locator('.holly-select-native select'),
  }

  return {
    locale,
    txt,
    landing,
    login,
    memberShell,
    search,
    home,
    mediaDetails,
    player,
    profile,
    requests,
    notifications,
    admin,
    performance,
    select,
  }
}
