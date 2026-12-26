import { StrictMode, useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { expect, fn, mocked, within } from 'storybook/test'
import {
  getLibraryPage,
  getCollection,
  getCollectionsPage,
  getResumeItems,
  getHeroPreview,
  setMediaFavorite,
  setMediaWatched,
} from '@hollyfilms/shared/library'
import { HomeScreen } from './HomeScreen.tsx'
import { homeItems, homeResume, homeShelfItems } from './home-fixtures.ts'
import {
  getMediaDetails,
  getMediaRelations,
  mediaRequest,
} from '@hollyfilms/shared/media-details'
import { createJellyfinApi } from '@hollyfilms/shared/jellyfin'
import { createPlaybackApi, type PlaybackApi } from './playback/playback-api.ts'
import {
  detailedMovie,
  detailedRelations,
  detailedProviders,
  detailedReviews,
} from './ui/media-detail-fixtures.ts'
import { navigateApp } from './use-app-route.ts'
import { getProfile } from './account-api.ts'
import { collectionFixtures } from './library-fixtures.ts'
import { profileFixture } from './profile-fixtures.ts'
import { I18nProvider, useI18n } from './i18n/I18nProvider.tsx'

function waitForCondition(
  check: () => boolean,
  { timeout = 6000, root }: { timeout?: number; root?: ParentNode } = {},
): Promise<void> {
  if (check()) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const target = root ?? document.body
    let settled = false
    let raf = 0
    const finish = (ok: boolean) => {
      if (settled) return
      settled = true
      observer.disconnect()
      clearInterval(interval)
      clearTimeout(timer)
      cancelAnimationFrame(raf)
      if (ok) resolve()
      else
        reject(new Error(`Timed out after ${timeout}ms waiting for condition`))
    }
    const poll = () => {
      if (!settled && check()) finish(true)
    }
    const observer = new MutationObserver(poll)
    observer.observe(target, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
    })
    const interval = setInterval(poll, 30)
    const timer = setTimeout(() => {
      poll()
      finish(false)
    }, timeout)
    raf = requestAnimationFrame(poll)
  })
}

function isElementVisible(element: Element | null): element is HTMLElement {
  if (!(element instanceof HTMLElement) || !element.isConnected) return false
  if (element.getClientRects().length === 0) return false
  for (
    let node: HTMLElement | null = element;
    node;
    node = node.parentElement
  ) {
    if (node.hidden) return false
    const style = getComputedStyle(node)
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      style.visibility === 'collapse' ||
      parseFloat(style.opacity) === 0
    )
      return false
  }
  return true
}

function waitForHistoryBack(): Promise<void> {
  return new Promise((resolve) => {
    let settled = false
    const done = () => {
      if (settled) return
      settled = true
      window.removeEventListener('popstate', onPop)
      clearTimeout(timer)
      requestAnimationFrame(() => resolve())
    }
    const onPop = () => done()
    window.addEventListener('popstate', onPop)
    const timer = setTimeout(done, 150)
    history.back()
  })
}

const meta = {
  title: 'HollyFilms/Accueil connecté',
  component: HomeScreen,
  args: {
    user: { id: 'test-user', name: 'Alex', isAdministrator: false },
    session: { deviceId: 'story-device', accessToken: 'story-token' },
    signingOut: false,
    onSignOut: fn(),
  },
  decorators: [
    (Story) => {
      const [client] = useState(
        () =>
          new QueryClient({ defaultOptions: { queries: { retry: false } } }),
      )
      return (
        <QueryClientProvider client={client}>
          <Story />
        </QueryClientProvider>
      )
    },
  ],
  parameters: { layout: 'fullscreen' },
  beforeEach: () => {
    mocked(getProfile).mockResolvedValue({
      id: 'test-user',
      name: 'Alex',
      isAdministrator: false,
      canEdit: true,
      hasPassword: true,
      imageTag: null,
      google: null,
    })
    navigateApp(
      {
        filter: 'all',
        search: '',
        media: undefined,
        play: undefined,
        collection: undefined,
        sort: undefined,
      },
      'replace',
    )
    mocked(getMediaDetails)
      .mockReset()
      .mockImplementation(async (_base, _session, _user, id) => ({
        ...detailedMovie,
        item: homeItems.find((item) => item.id === id) ?? {
          ...detailedMovie.item,
          id,
        },
      }))
    mocked(getMediaRelations).mockReset().mockResolvedValue(detailedRelations)
    mocked(mediaRequest)
      .mockReset()
      .mockImplementation(
        async (_session, path) =>
          (path.includes('/providers')
            ? detailedProviders
            : detailedReviews) as never,
      )
    let libraryItems = homeItems.map((item) => ({
      ...item,
      previewSource: null,
    }))
    let resumeItems = homeResume.map((item) => ({
      ...item,
      previewSource: null,
    }))
    mocked(getCollection)
      .mockReset()
      .mockImplementation(async (_url, _session, _user, id) => {
        const collection = collectionFixtures.find((item) => item.id === id)
        if (!collection) throw new Error('Collection indisponible')
        return collection
      })
    mocked(getCollectionsPage)
      .mockReset()
      .mockImplementation(
        async (_url, _session, _user, _start, search = '') => {
          const items = collectionFixtures.filter((item) =>
            item.title.toLowerCase().includes(search.toLowerCase()),
          )
          return { items, total: items.length }
        },
      )
    mocked(setMediaWatched)
      .mockReset()
      .mockImplementation(async (_url, _session, _user, id, watched) => {
        libraryItems = libraryItems.map((item) =>
          item.id === id ? { ...item, watched } : item,
        )
        resumeItems = resumeItems.filter((item) => item.id !== id)
        return watched
      })
    mocked(getHeroPreview).mockReset().mockResolvedValue(null)
    mocked(setMediaFavorite)
      .mockReset()
      .mockImplementation(async (_url, _session, _user, id, favorite) => {
        libraryItems = libraryItems.map((item) =>
          item.id === id ? { ...item, favorite } : item,
        )
        resumeItems = resumeItems.map((item) =>
          item.id === id ? { ...item, favorite } : item,
        )
        return favorite
      })
    mocked(getLibraryPage)
      .mockReset()
      .mockImplementation(async (_url, _session, _user, filter, search) => {
        const items = libraryItems.filter(
          (item) =>
            (filter === 'all' ||
              filter === 'collections' ||
              (filter === 'favorites'
                ? item.favorite
                : filter === 'movies'
                  ? item.kind === 'Film'
                  : item.kind === 'Série')) &&
            item.title.toLowerCase().includes(search.toLowerCase()),
        )
        return { items, total: items.length }
      })
    mocked(getResumeItems)
      .mockReset()
      .mockImplementation(async () => resumeItems)
  },
} satisfies Meta<typeof HomeScreen>
export default meta
type Story = StoryObj<typeof meta>
export const FiniteHome: Story = {
  name: 'Accueil — sélections finies jusqu’au pied de page',
  beforeEach: () => {
    mocked(getLibraryPage).mockImplementation(
      async (
        _url,
        _session,
        _user,
        filter,
        _search,
        start,
        _signal,
        options,
      ) => {
        if (start)
          throw new Error('Une rangée de l’accueil a demandé une deuxième page')
        const items = homeShelfItems.filter(
          (item) =>
            filter === 'all' ||
            (filter === 'movies'
              ? item.kind === 'Film'
              : item.kind === 'Série'),
        )
        if (options?.sort === 'rating') {
          // An older film on the ratings page also belongs in the home ranking.
          items.push({
            ...homeShelfItems[0],
            id: 'library-classic',
            title: 'Le Classique',
            rating: 9.8,
          })
          items.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))
        }
        return {
          items: items.map((item) => ({ ...item, previewSource: null })),
          total: 2000,
        }
      },
    )
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await waitForCondition(
      () =>
        Array.from(canvasElement.querySelectorAll('h2')).some(
          (h) =>
            h.textContent?.trim() === 'Tout juste arrivés' &&
            isElementVisible(h),
        ),
      { root: canvasElement },
    )
    await canvas.findByRole('heading', { name: 'Tout juste arrivés' })
    await waitForCondition(() => {
      const calls = mocked(getLibraryPage).mock.calls
      return (
        calls.some(
          (call) => call[3] === 'movies' && call[7]?.sort === 'rating',
        ) && calls.some((call) => call[3] === 'series')
      )
    })
    await expect(
      mocked(getLibraryPage).mock.calls.some(
        (call) => call[3] === 'movies' && call[7]?.sort === 'rating',
      ),
    ).toBe(true)
    await expect(
      mocked(getLibraryPage).mock.calls.some((call) => call[3] === 'series'),
    ).toBe(true)
    await waitForCondition(
      () =>
        canvasElement.querySelector(
          '[aria-labelledby="home-shelf-acclaimed"]',
        ) !== null,
      { root: canvasElement },
    )
    const ranking = await canvas.findByRole('region', {
      name: 'Les films les mieux notés',
    })
    await expect(within(ranking).getAllByRole('group')).toHaveLength(10)
    await expect(
      within(ranking).getByRole('group', { name: 'Rang 1 sur 10' }),
    ).toContainElement(
      within(ranking).getByRole('article', { name: 'Le Classique' }),
    )
    const count = canvasElement.querySelectorAll('[data-home-shelf]').length
    const footer = canvasElement.querySelector<HTMLElement>('.home-footer')!
    footer.scrollIntoView({ block: 'end', behavior: 'instant' })
    await waitForCondition(
      () => footer.getBoundingClientRect().bottom <= window.innerHeight + 1,
      { root: canvasElement },
    )
    await expect(footer.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      window.innerHeight + 1,
    )
    await expect(
      canvasElement.querySelector('.virtual-media-grid, .home-more'),
    ).toBeNull()
    await expect(
      canvasElement.querySelectorAll('[data-home-shelf]'),
    ).toHaveLength(count)
    await expect(
      mocked(getLibraryPage).mock.calls.every((call) => !call[5]),
    ).toBe(true)
    await userEvent.click(
      within(ranking).getByRole('link', { name: /Voir tout/ }),
    )
    await waitForCondition(
      () =>
        Array.from(canvasElement.querySelectorAll('h1')).some(
          (h) => h.textContent?.trim() === 'Les films.' && isElementVisible(h),
        ),
      { root: canvasElement },
    )
    await expect(
      canvas.getByRole('heading', { name: 'Les films' }),
    ).toBeVisible()
    await expect(new URLSearchParams(location.search).get('sort')).toBe(
      'rating',
    )
    await waitForHistoryBack()
    await waitForCondition(
      () =>
        Array.from(canvasElement.querySelectorAll('h2')).some(
          (h) =>
            h.textContent?.trim() === 'Tout juste arrivés' &&
            isElementVisible(h),
        ),
      { root: canvasElement },
    )
    await expect(
      canvas.getByRole('heading', { name: 'Tout juste arrivés' }),
    ).toBeVisible()
  },
}
export const SharedShelfLink: Story = {
  name: 'Lien vers une sélection pendant le chargement',
  play: async ({ mount, canvas, canvasElement }) => {
    const previousUrl = location.href
    let revealRecent!: () => void
    let revealRanking!: () => void
    const recent = new Promise<void>((resolve) => (revealRecent = resolve))
    const ranking = new Promise<void>((resolve) => (revealRanking = resolve))
    mocked(getLibraryPage).mockImplementation(
      async (
        _url,
        _session,
        _user,
        filter,
        _search,
        _start,
        _signal,
        options,
      ) => {
        await (options?.sort === 'rating' ? ranking : recent)
        return {
          items: homeShelfItems
            .filter((item) =>
              filter === 'series'
                ? item.kind === 'Série'
                : item.kind === 'Film',
            )
            .map((item) => ({ ...item, previewSource: null })),
          total: 2000,
        }
      },
    )
    history.replaceState(history.state, '', '#home-shelf-suspense')
    try {
      await mount()
      await expect(
        canvas.queryByRole('heading', { name: 'Sous tension' }),
      ).toBeNull()
      revealRecent()
      await waitForCondition(
        () =>
          Array.from(canvasElement.querySelectorAll('h2')).some(
            (h) => h.textContent?.trim() === 'Sous tension',
          ),
        { root: canvasElement },
      )
      const heading = canvas.getByRole('heading', {
        name: 'Sous tension',
      })
      const isAligned = () => {
        const margin = parseFloat(getComputedStyle(heading).scrollMarginTop)
        return (
          document.activeElement === heading &&
          Math.abs(heading.getBoundingClientRect().top - margin) < 1
        )
      }
      const aligned = () => {
        expect(heading).toHaveFocus()
        const margin = parseFloat(getComputedStyle(heading).scrollMarginTop)
        expect(
          Math.abs(heading.getBoundingClientRect().top - margin),
        ).toBeLessThan(1)
      }
      await waitForCondition(isAligned, { timeout: 3000, root: canvasElement })
      aligned()
      revealRanking()
      await waitForCondition(
        () =>
          canvasElement.querySelector(
            '[role="group"][aria-label="Rang 1 sur 10"]',
          ) !== null,
        { root: canvasElement },
      )
      await expect(
        canvas.getByRole('group', { name: 'Rang 1 sur 10' }),
      ).toBeInTheDocument()
      await waitForCondition(isAligned, { timeout: 3000, root: canvasElement })
      aligned()
    } finally {
      revealRecent()
      revealRanking()
      history.replaceState(history.state, '', previousUrl)
    }
  },
}
export const MoviesPagination: Story = {
  name: 'Films — pagination automatique et reprise après erreur',
  beforeEach: () => {
    navigateApp({ filter: 'movies' }, 'replace')
    const items = Array.from({ length: 108 }, (_, index) => ({
      ...homeItems[index % homeItems.length],
      kind: 'Film' as const,
      id: 'page-' + index,
      title: 'Catalogue ' + (index + 1),
    }))
    let fail = true
    mocked(getResumeItems).mockResolvedValue([])
    mocked(getLibraryPage).mockImplementation(
      async (_url, _session, _user, _filter, _search, start = 0) => {
        if (start === 72 && fail) {
          fail = false
          throw new Error('Page temporairement indisponible')
        }
        return { items: items.slice(start, start + 36), total: items.length }
      },
    )
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await waitForCondition(
      () =>
        (canvasElement.querySelector<HTMLElement>('.virtual-media-grid')
          ?.offsetHeight ?? 0) > 100,
      { root: canvasElement },
    )
    await expect(
      canvasElement.querySelector<HTMLElement>('.virtual-media-grid')
        ?.offsetHeight,
    ).toBeGreaterThan(100)
    const next = () =>
      window.scrollTo({
        top: document.documentElement.scrollHeight,
        behavior: 'instant',
      })
    await waitForCondition(
      () => {
        next()
        return mocked(getLibraryPage).mock.calls.some((call) => call[5] === 36)
      },
      { root: canvasElement },
    )
    await expect(
      mocked(getLibraryPage).mock.calls.some((call) => call[5] === 36),
    ).toBe(true)
    await waitForCondition(
      () => {
        next()
        return isElementVisible(canvasElement.querySelector('[role="alert"]'))
      },
      { root: canvasElement },
    )
    await expect(canvas.getByRole('alert')).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Réessayer' }))
    await waitForCondition(
      () => canvasElement.querySelector('.home-more') === null,
      { root: canvasElement },
    )
    await expect(
      canvasElement.querySelector('.home-more'),
    ).not.toBeInTheDocument()
    next()
    await waitForCondition(
      () => {
        next()
        return isElementVisible(
          canvasElement.querySelector(
            'button[aria-label="Voir la fiche de Catalogue 108"]',
          ),
        )
      },
      { root: canvasElement },
    )
    await expect(
      canvas.getByRole('button', { name: 'Voir la fiche de Catalogue 108' }),
    ).toBeVisible()
    await expect(
      canvasElement.querySelectorAll('.virtual-media-grid [role="listitem"]')
        .length,
    ).toBeLessThan(60)
    await expect(
      mocked(getLibraryPage).mock.calls.filter((call) => call[5] === 36),
    ).toHaveLength(1)
  },
}
export const Connected: Story = {
  args: {
    user: { id: 'test-user', name: 'Google-example', isAdministrator: false },
  },
  beforeEach: () => {
    mocked(getProfile).mockResolvedValue({
      ...profileFixture,
      id: 'test-user',
      name: 'Jo Martin',
      google: { email: 'jo@example.com', picture: null },
    })
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await waitForCondition(
      () =>
        isElementVisible(
          canvasElement.querySelector(
            'button[aria-label="Menu du compte\u00A0: Jo Martin"]',
          ),
        ),
      { root: canvasElement },
    )
    await expect(
      canvas.getByRole('button', { name: 'Menu du compte\u00A0: Jo Martin' }),
    ).toBeVisible()
    await userEvent.type(canvas.getByRole('searchbox'), 'Signal')
    await waitForCondition(
      () => {
        const calls = mocked(getLibraryPage).mock.calls
        const last = calls[calls.length - 1]
        return Boolean(
          last &&
          last[2] === 'test-user' &&
          last[3] === 'all' &&
          last[4] === 'Signal' &&
          last[5] === 0,
        )
      },
      { root: canvasElement },
    )
    await expect(mocked(getLibraryPage)).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({ deviceId: 'story-device' }),
      'test-user',
      'all',
      'Signal',
      0,
      expect.any(AbortSignal),
      { sort: 'recent', collectionId: undefined },
    )
    await waitForCondition(
      () =>
        isElementVisible(
          canvasElement.querySelector(
            'button[aria-label="Voir la fiche de Signal"]',
          ),
        ),
      { root: canvasElement },
    )
    await expect(
      canvas.getByRole('button', { name: 'Voir la fiche de Signal' }),
    ).toBeVisible()
  },
}

function SwitchCatalogueLanguage() {
  const { setPreference } = useI18n()
  return (
    <div>
      <button type="button" onClick={() => setPreference('en')}>
        English
      </button>
      <button type="button" onClick={() => setPreference('fr')}>
        Français
      </button>
    </div>
  )
}

export const LocalizedCatalogue: Story = {
  name: 'Catalogue et fiche selon la langue',
  decorators: [
    (Story) => (
      <I18nProvider initialPreference="zh-Hans">
        <SwitchCatalogueLanguage />
        <Story />
      </I18nProvider>
    ),
  ],
  beforeEach: () => {
    const item = {
      ...homeItems[0],
      id: 'a'.repeat(32),
      title: 'Projet Dernière Chance',
      overview: 'Un résumé québécois.',
      genres: ['Horreur', 'Thriller'],
      hasTmdb: true,
      thumb: homeResume[0].thumb,
      previewSource: null,
    }
    const original = {
      ...homeItems[1],
      title: 'Titre sans traduction',
      previewSource: null,
    }
    mocked(getLibraryPage).mockResolvedValue({
      items: [item, original],
      total: 2,
    })
    mocked(getResumeItems).mockResolvedValue([item])
    mocked(getMediaDetails).mockResolvedValue({ ...detailedMovie, item })
    const translations = {
      fr: {
        title: 'Projet Dernière Chance',
        overview: 'Un résumé français.',
        poster: homeItems[2].poster,
        thumb: homeResume[2].thumb,
        backdrop: homeItems[1].backdrop,
      },
      en: {
        title: 'Project Hail Mary',
        overview: 'A science teacher wakes on a spaceship.',
        poster: homeItems[1].poster,
        thumb: homeResume[1].thumb,
        backdrop: homeItems[1].backdrop,
      },
      'zh-Hans': {
        title: '挽救计划',
        overview: '一位科学教师在宇宙飞船上醒来。',
        backdrop: homeItems[1].backdrop,
      },
    }
    mocked(mediaRequest).mockImplementation(async (_session, path) => {
      if (path.startsWith('localizations?')) {
        const locale = new URLSearchParams(path.split('?')[1]).get('locale')
        if (locale !== 'fr' && locale !== 'en' && locale !== 'zh-Hans')
          throw new Error('Unsupported catalogue locale')
        return {
          items: { [item.id]: translations[locale] },
          retry: false,
        } as never
      }
      return (
        path.endsWith('/providers?region=FR')
          ? detailedProviders
          : detailedReviews
      ) as never
    })
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await waitForCondition(
      () =>
        canvasElement.querySelector(
          'section[aria-labelledby="home-shelf-resume"]',
        ) !== null &&
        canvasElement.querySelector(
          'section[aria-labelledby="home-shelf-resume"] button[aria-label="查看《挽救计划》详情"]',
        ) !== null &&
        canvasElement.querySelector(
          'button[aria-label="查看《Titre sans traduction》详情"]',
        ) !== null,
      { root: canvasElement },
    )
    const resume = canvas.getByRole('region', { name: '继续观看' })
    const card = within(resume).getByRole('button', {
      name: '查看《挽救计划》详情',
    })
    await expect(
      canvas.getAllByRole('button', {
        name: '查看《Titre sans traduction》详情',
      })[0],
    ).toBeInTheDocument()
    card.focus()
    await userEvent.keyboard('{Enter}')
    await waitForCondition(
      () =>
        Array.from(
          canvasElement.querySelectorAll('dialog[open] h1, dialog[open] h2'),
        ).some((h) => h.textContent?.trim() === '挽救计划'),
      { root: canvasElement },
    )
    const dialog = canvas.getByRole('dialog')
    const title = within(dialog).getByRole('heading', { name: '挽救计划' })
    title.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    await waitForCondition(() => isElementVisible(title), { root: dialog })
    await expect(title).toBeVisible()
    await expect(
      within(dialog).getAllByText('一位科学教师在宇宙飞船上醒来。')[0],
    ).toBeInTheDocument()
    await expect(within(dialog).getAllByText('恐怖').length).toBeGreaterThan(0)
    await userEvent.keyboard('{Escape}')
    await userEvent.click(canvas.getByRole('button', { name: 'English' }))
    await waitForCondition(
      () =>
        resume
          .querySelector(
            'button[aria-label="View details for Project Hail Mary"] img',
          )
          ?.getAttribute('src') === homeResume[1].thumb,
      { root: resume },
    )
    const englishCard = within(resume).getByRole('button', {
      name: 'View details for Project Hail Mary',
    })
    await expect(englishCard.querySelector('img')).toHaveAttribute(
      'src',
      homeResume[1].thumb,
    )
    englishCard.focus()
    await userEvent.keyboard('{Enter}')
    await waitForCondition(
      () => {
        const dlg = canvasElement.querySelector('dialog[open]')
        return Boolean(
          dlg &&
          Array.from(dlg.querySelectorAll('h1, h2')).some(
            (h) => h.textContent?.trim() === 'Project Hail Mary',
          ) &&
          dlg.querySelector('.media-detail-poster img')?.getAttribute('src') ===
            homeItems[1].poster,
        )
      },
      { root: canvasElement },
    )
    const englishDialog = canvas.getByRole('dialog')
    await expect(
      within(englishDialog).getByRole('heading', { name: 'Project Hail Mary' }),
    ).toBeInTheDocument()
    await expect(
      englishDialog.querySelector('.media-detail-poster img'),
    ).toHaveAttribute('src', homeItems[1].poster)
    await userEvent.keyboard('{Escape}')
    await userEvent.click(canvas.getByRole('button', { name: 'Français' }))
    await waitForCondition(
      () =>
        resume
          .querySelector(
            'button[aria-label="Voir la fiche de Projet Dernière Chance"] img',
          )
          ?.getAttribute('src') === homeResume[2].thumb,
      { root: resume },
    )
    const frenchCard = within(resume).getByRole('button', {
      name: 'Voir la fiche de Projet Dernière Chance',
    })
    await expect(frenchCard.querySelector('img')).toHaveAttribute(
      'src',
      homeResume[2].thumb,
    )
    await expect(
      frenchCard.closest('article')?.querySelector('.media-card-cover-title'),
    ).toBeNull()
    frenchCard.focus()
    await userEvent.keyboard('{Enter}')
    const frenchDialog = await canvas.findByRole('dialog')
    await expect(
      await within(frenchDialog).findByRole('heading', {
        name: 'Projet Dernière Chance',
      }),
    ).toBeInTheDocument()
    await expect(
      within(frenchDialog).getAllByText('Un résumé français.')[0],
    ).toBeInTheDocument()
    await expect(
      within(frenchDialog).queryByText('Un résumé québécois.'),
    ).not.toBeInTheDocument()
    await expect(
      frenchDialog.querySelector('.media-detail-poster img'),
    ).toHaveAttribute('src', homeItems[2].poster)
  },
}

export const LibraryPages: Story = {
  name: 'Pages — favoris, collections, tri et historique',
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Favoris' }))
    await waitForCondition(
      () =>
        Array.from(canvasElement.querySelectorAll('h1')).some(
          (h) =>
            h.textContent?.trim() === 'Vos favoris.' && isElementVisible(h),
        ) &&
        mocked(getLibraryPage).mock.calls.some(
          (call) => call[3] === 'favorites',
        ),
      { root: canvasElement },
    )
    await expect(
      canvas.getByRole('heading', { name: 'Vos favoris' }),
    ).toBeVisible()
    await expect(
      mocked(getLibraryPage).mock.calls.some((call) => call[3] === 'favorites'),
    ).toBe(true)
    await userEvent.click(canvas.getByRole('button', { name: 'Films' }))
    await waitForCondition(
      () =>
        Array.from(canvasElement.querySelectorAll('h1')).some(
          (h) => h.textContent?.trim() === 'Les films.' && isElementVisible(h),
        ),
      { root: canvasElement },
    )
    await expect(
      canvas.getByRole('heading', { name: 'Les films' }),
    ).toBeVisible()
    await userEvent.click(
      canvas.getByRole('combobox', { name: 'Trier les titres' }),
    )
    await waitForCondition(
      () =>
        Array.from(
          document.body.querySelectorAll(
            '.holly-select-popup[data-open] [role="option"]',
          ),
        ).some(
          (opt) =>
            opt.textContent?.trim() === 'Année de sortie' &&
            isElementVisible(opt) &&
            !opt.closest('[inert], [aria-hidden="true"]'),
        ),
      { root: document.body },
    )
    await userEvent.click(
      await within(document.body).findByRole('option', {
        name: 'Année de sortie',
      }),
    )
    await waitForCondition(
      () =>
        mocked(getLibraryPage).mock.calls.some(
          (call) => call[3] === 'movies' && call[7]?.sort === 'year',
        ),
      { root: canvasElement },
    )
    await expect(
      mocked(getLibraryPage).mock.calls.some(
        (call) => call[3] === 'movies' && call[7]?.sort === 'year',
      ),
    ).toBe(true)
    await expect(new URLSearchParams(location.search).get('sort')).toBe('year')
    await userEvent.click(canvas.getByRole('button', { name: 'Collections' }))
    await waitForCondition(
      () =>
        Array.from(canvasElement.querySelectorAll('button')).some(
          (b) =>
            (b.getAttribute('aria-label') ?? b.textContent ?? '').trim() ===
            collectionFixtures[0].title,
        ),
      { root: canvasElement },
    )
    const collection = canvas.getByRole('button', {
      name: collectionFixtures[0].title,
    })
    await userEvent.click(collection)
    await waitForCondition(
      () =>
        Array.from(canvasElement.querySelectorAll('h1')).some(
          (h) =>
            h.textContent?.trim() === collectionFixtures[0].title + '.' &&
            isElementVisible(h),
        ) &&
        mocked(getLibraryPage).mock.calls.some(
          (call) => call[7]?.collectionId === collectionFixtures[0].id,
        ),
      { root: canvasElement },
    )
    await expect(
      canvas.getByRole('heading', {
        name: collectionFixtures[0].title,
      }),
    ).toBeVisible()
    await expect(
      mocked(getLibraryPage).mock.calls.some(
        (call) => call[7]?.collectionId === collectionFixtures[0].id,
      ),
    ).toBe(true)
    await expect(new URLSearchParams(location.search).get('collection')).toBe(
      collectionFixtures[0].id,
    )
    history.back()
    await waitForCondition(
      () =>
        Array.from(canvasElement.querySelectorAll('h1')).some(
          (h) =>
            h.textContent?.trim() === 'Les collections.' && isElementVisible(h),
        ),
      { root: canvasElement },
    )
    await expect(
      canvas.getByRole('heading', { name: 'Les collections' }),
    ).toBeVisible()
    history.forward()
    await waitForCondition(
      () =>
        Array.from(canvasElement.querySelectorAll('h1')).some(
          (h) =>
            h.textContent?.trim() === collectionFixtures[0].title + '.' &&
            isElementVisible(h),
        ),
      { root: canvasElement },
    )
    await expect(
      canvas.getByRole('heading', {
        name: collectionFixtures[0].title,
      }),
    ).toBeVisible()
  },
}
export const SearchExperience: Story = {
  name: 'Recherche déployée — clavier, fiche et retour à l’accueil',
  play: async ({ canvas, canvasElement, userEvent }) => {
    const input = canvas.getByRole('searchbox')
    await waitForCondition(
      () =>
        canvasElement.querySelector('.home-hero:not(.home-hero-pending)') !==
        null,
      { root: canvasElement },
    )
    await expect(
      canvasElement.querySelector('.home-hero:not(.home-hero-pending)'),
    ).toBeInTheDocument()
    const initialCalls = mocked(getLibraryPage).mock.calls.filter(
      (call) => !call[4],
    ).length
    await userEvent.click(input)
    await expect(canvasElement.querySelector('.home-topbar')).toHaveAttribute(
      'data-search',
      'true',
    )
    await waitForCondition(
      () =>
        Array.from(canvasElement.querySelectorAll('h2, h1, h3')).some(
          (h) =>
            h.textContent?.trim() === 'Les ajouts récents' &&
            isElementVisible(h),
        ),
      { root: canvasElement },
    )
    await expect(
      canvas.getByRole('heading', { name: 'Les ajouts récents' }),
    ).toBeVisible()
    await userEvent.type(input, 'Signal')
    await waitForCondition(
      () =>
        canvasElement.querySelector(
          'button.media-tile-select[aria-label="Voir la fiche de Signal"]',
        ) !== null,
      { root: canvasElement },
    )
    await expect(
      canvas.getByRole('button', { name: 'Voir la fiche de Signal' }),
    ).toHaveClass('media-tile-select')
    await userEvent.keyboard('{ArrowDown}')
    await expect(
      canvas.getByRole('button', { name: 'Voir la fiche de Signal' }),
    ).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    await waitForCondition(
      () =>
        isElementVisible(
          canvasElement.querySelector('dialog[open]:not([aria-hidden="true"])'),
        ),
      { root: canvasElement },
    )
    await expect(canvas.getByRole('dialog')).toBeVisible()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Fermer la fiche' }),
    )
    await waitForCondition(
      () => canvasElement.querySelector('dialog[open]') === null,
      { root: canvasElement },
    )
    await expect(canvas.queryByRole('dialog')).not.toBeInTheDocument()
    await expect(
      canvas.getByRole('button', { name: 'Voir la fiche de Signal' }),
    ).toHaveFocus()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Fermer la recherche' }),
    )
    await expect(input).toHaveFocus()
    await expect(input).toHaveValue('')
    await expect(new URLSearchParams(location.search).has('q')).toBe(false)
    await expect(
      mocked(getLibraryPage).mock.calls.filter((call) => !call[4]),
    ).toHaveLength(initialCalls)
    // Closing while the input keeps focus must still allow a fresh click to open it.
    await userEvent.click(input)
    await expect(canvasElement.querySelector('.home-topbar')).toHaveAttribute(
      'data-search',
      'true',
    )
    await userEvent.type(input, 'Titre absent')
    await waitForCondition(
      () =>
        Array.from(canvasElement.querySelectorAll('h1, h2, h3')).some(
          (h) =>
            h.textContent?.trim() === 'Aucun titre trouvé.' &&
            isElementVisible(h),
        ),
      { root: canvasElement },
    )
    await expect(
      canvas.getByRole('heading', { name: 'Aucun titre trouvé.' }),
    ).toBeVisible()
    await userEvent.keyboard('{Escape}')
    await expect(canvasElement.querySelector('.home-topbar')).toHaveAttribute(
      'data-search',
      'false',
    )
  },
}
export const SearchPagination: Story = {
  name: 'Recherche — erreur, reprise et pagination',
  beforeEach: () => {
    let fail = true
    const items = Array.from({ length: 72 }, (_, i) => ({
      ...homeItems[i % homeItems.length],
      id: 'search-' + i,
      title: 'Signal ' + (i + 1),
    }))
    mocked(getLibraryPage).mockImplementation(
      async (_base, _session, _user, _filter, search, start) => {
        if (!search) return { items: homeItems, total: homeItems.length }
        if (fail) {
          fail = false
          throw new Error('Recherche indisponible')
        }
        return { items: items.slice(start, start + 36), total: items.length }
      },
    )
  },
  play: async ({ canvas, userEvent, canvasElement }) => {
    await userEvent.type(canvas.getByRole('searchbox'), 'Signal')
    await waitForCondition(
      () =>
        Boolean(
          canvasElement
            .querySelector('[role="alert"]')
            ?.textContent?.includes('La recherche est indisponible.'),
        ),
      { root: canvasElement },
    )
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'La recherche est indisponible.',
    )
    await userEvent.click(canvas.getByRole('button', { name: 'Réessayer' }))
    await waitForCondition(
      () =>
        isElementVisible(
          canvasElement.querySelector(
            'button[aria-label="Voir la fiche de Signal 1"]',
          ),
        ),
      { root: canvasElement },
    )
    await expect(
      canvas.getByRole('button', { name: 'Voir la fiche de Signal 1' }),
    ).toBeVisible()
    await waitForCondition(
      () => {
        canvasElement.querySelector('.catalogue-load-trigger')?.scrollIntoView({
          behavior: 'instant',
          block: 'center',
        })
        return mocked(getLibraryPage).mock.calls.some(
          (call) => call[4] === 'Signal' && call[5] === 36,
        )
      },
      { root: canvasElement },
    )
    await expect(
      mocked(getLibraryPage).mock.calls.some(
        (call) => call[4] === 'Signal' && call[5] === 36,
      ),
    ).toBe(true)
    await waitForCondition(
      () => canvasElement.querySelector('.home-more') === null,
      { root: canvasElement },
    )
    await expect(
      canvasElement.querySelector('.home-more'),
    ).not.toBeInTheDocument()
    await waitForCondition(
      () => {
        window.scrollTo({
          top: document.documentElement.scrollHeight,
          behavior: 'instant',
        })
        return isElementVisible(
          canvasElement.querySelector(
            'button[aria-label="Voir la fiche de Signal 72"]',
          ),
        )
      },
      { root: canvasElement },
    )
    await expect(
      canvas.getByRole('button', { name: 'Voir la fiche de Signal 72' }),
    ).toBeVisible()
    await expect(
      mocked(getLibraryPage).mock.calls.filter(
        (call) => call[4] === 'Signal' && call[5] === 36,
      ),
    ).toHaveLength(1)
  },
}
export const SearchLatestQuery: Story = {
  name: 'Recherche — dernière saisie prioritaire',
  beforeEach: () => {
    mocked(getLibraryPage).mockImplementation(
      async (_base, _session, _user, _filter, search) => {
        if (search)
          await new Promise((resolve) =>
            setTimeout(resolve, search === 'Signal' ? 900 : 20),
          )
        const items = homeItems.filter((item) =>
          item.title.toLowerCase().includes(search.toLowerCase()),
        )
        return { items, total: items.length }
      },
    )
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const input = canvas.getByRole('searchbox')
    await userEvent.type(input, 'Signal')
    await waitForCondition(
      () =>
        mocked(getLibraryPage).mock.calls.some((call) => call[4] === 'Signal'),
      { root: canvasElement },
    )
    await expect(
      mocked(getLibraryPage).mock.calls.some((call) => call[4] === 'Signal'),
    ).toBe(true)
    await userEvent.clear(input)
    await userEvent.type(input, 'Orbital')
    await waitForCondition(
      () =>
        isElementVisible(
          canvasElement.querySelector(
            'button[aria-label="Voir la fiche de Orbital"]',
          ),
        ),
      { root: canvasElement },
    )
    await expect(
      canvas.getByRole('button', { name: 'Voir la fiche de Orbital' }),
    ).toBeVisible()
    await expect(new URLSearchParams(location.search).get('q')).toBe('Orbital')
    await expect(
      mocked(getLibraryPage).mock.calls.find(
        (call) => call[4] === 'Signal',
      )?.[6]?.aborted,
    ).toBe(true)
    await expect(
      canvas.queryByRole('button', { name: 'Voir la fiche de Signal' }),
    ).not.toBeInTheDocument()
  },
}
export const UrlNavigation: Story = {
  beforeEach: () => {
    navigateApp(
      { filter: 'movies', search: 'Signal', media: undefined },
      'replace',
    )
    mocked(createPlaybackApi).mockReturnValue({
      sdk: createJellyfinApi(
        new URL('/jellyfin', location.origin).href,
        'story-device',
        'story-token',
      ),
      resolve: fn(() => new Promise(() => {})),
      details: async () => ({}),
      segments: async () => [],
    } as unknown as PlaybackApi)
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(canvas.getByRole('searchbox')).toHaveValue('Signal')
    await waitForCondition(
      () =>
        canvasElement.querySelector(
          'button.media-tile-select[aria-label="Voir la fiche de Signal"]',
        ) !== null,
      { root: canvasElement },
    )
    await expect(
      canvas.getByRole('button', { name: 'Voir la fiche de Signal' }),
    ).toHaveClass('media-tile-select')
    await userEvent.click(
      canvas.getByRole('button', { name: 'Voir la fiche de Signal' }),
    )
    await waitForCondition(
      () =>
        isElementVisible(
          canvasElement.querySelector('button[aria-label="Fermer la fiche"]'),
        ),
      { root: canvasElement },
    )
    const close = canvas.getByRole('button', { name: 'Fermer la fiche' })
    await expect(close).toBeVisible()
    await userEvent.click(close)
    await waitForCondition(
      () =>
        canvasElement.querySelector('button[aria-label="Fermer la fiche"]') ===
        null,
      { root: canvasElement },
    )
    await expect(
      canvas.queryByRole('button', { name: 'Fermer la fiche' }),
    ).not.toBeInTheDocument()
    await expect(new URLSearchParams(location.search).has('media')).toBe(false)
    await waitForHistoryBack()
    await expect(
      canvas.queryByRole('button', { name: 'Fermer la fiche' }),
    ).not.toBeInTheDocument()

    // MediaDetails -> Lire -> Close Player -> Close MediaDetails -> history.back() must not reopen either overlay.
    await userEvent.click(
      canvas.getByRole('button', { name: 'Voir la fiche de Signal' }),
    )
    await waitForCondition(
      () =>
        isElementVisible(
          canvasElement.querySelector('dialog[open]:not([aria-hidden="true"])'),
        ),
      { root: canvasElement },
    )
    const detailsDialog = canvas.getByRole('dialog')
    const detailsDepth = history.length
    await userEvent.click(
      within(detailsDialog).getByRole('button', { name: /^Lire$/ }),
    )
    await waitForCondition(
      () =>
        isElementVisible(
          canvasElement.querySelector(
            'button[aria-label="Retour à la bibliothèque"]',
          ),
        ),
      { root: canvasElement },
    )
    const backToCatalogue = canvas.getByRole('button', {
      name: 'Retour à la bibliothèque',
    })
    await expect(backToCatalogue).toBeVisible()
    await expect(history.length).toBe(detailsDepth)
    await userEvent.click(backToCatalogue)
    await waitForCondition(
      () =>
        isElementVisible(
          canvasElement.querySelector('button[aria-label="Fermer la fiche"]'),
        ),
      { root: canvasElement },
    )
    const closeAfterPlayer = canvas.getByRole('button', {
      name: 'Fermer la fiche',
    })
    await expect(closeAfterPlayer).toBeVisible()
    await userEvent.click(closeAfterPlayer)
    await waitForCondition(
      () =>
        canvasElement.querySelector('button[aria-label="Fermer la fiche"]') ===
        null,
      { root: canvasElement },
    )
    await expect(
      canvas.queryByRole('button', { name: 'Fermer la fiche' }),
    ).not.toBeInTheDocument()
    await expect(new URLSearchParams(location.search).has('media')).toBe(false)
    await expect(new URLSearchParams(location.search).has('play')).toBe(false)
    await waitForHistoryBack()
    await expect(
      canvas.queryByRole('button', { name: 'Fermer la fiche' }),
    ).not.toBeInTheDocument()
    await expect(
      canvas.queryByRole('button', { name: 'Retour à la bibliothèque' }),
    ).not.toBeInTheDocument()
    await expect(new URLSearchParams(location.search).has('media')).toBe(false)
    await expect(new URLSearchParams(location.search).has('play')).toBe(false)
  },
}

export const RestoredPlayback: Story = {
  beforeEach: () => {
    navigateApp(
      {
        filter: 'movies',
        media: homeItems[1].id,
        play: homeItems[1].id,
        time: 83,
        paused: true,
      },
      'replace',
    )
    mocked(createPlaybackApi).mockReturnValue({
      sdk: createJellyfinApi(
        new URL('/jellyfin', location.origin).href,
        'story-device',
        'story-token',
      ),
      resolve: fn(() => new Promise(() => {})),
      details: async () => ({}),
      segments: async () => [],
    } as unknown as PlaybackApi)
  },
  play: async ({ canvas, canvasElement, args }) => {
    await waitForCondition(
      () =>
        isElementVisible(
          canvasElement.querySelector(
            'button[aria-label="Retour à la bibliothèque"]',
          ),
        ),
      { root: canvasElement },
    )
    await expect(
      canvas.getByRole('button', { name: 'Retour à la bibliothèque' }),
    ).toBeVisible()
    await expect(
      createPlaybackApi(args.session, args.user.id).resolve,
    ).toHaveBeenCalledWith(
      expect.objectContaining({ id: homeItems[1].id, start: 83 }),
      expect.any(AbortSignal),
    )
    await expect(mocked(getLibraryPage)).not.toHaveBeenCalled()
    await expect(mocked(getResumeItems)).not.toHaveBeenCalled()
    await expect(
      canvas.queryByRole('button', { name: 'Fermer la fiche' }),
    ).not.toBeInTheDocument()
    await expect(new URLSearchParams(location.search).get('t')).toBe('83')
  },
}

export const PlayerReturnScroll: Story = {
  beforeEach: RestoredPlayback.beforeEach,
  render: (args) => (
    <StrictMode>
      <HomeScreen {...args} />
    </StrictMode>
  ),
  play: async ({ canvas, canvasElement, userEvent }) => {
    for (let cycle = 0; cycle < 3; cycle++) {
      if (cycle)
        navigateApp({ media: homeItems[1].id, play: homeItems[1].id, time: 83 })
      await waitForCondition(
        () =>
          isElementVisible(
            canvasElement.querySelector(
              'button[aria-label="Retour à la bibliothèque"]',
            ),
          ),
        { root: canvasElement },
      )
      await expect(
        canvas.getByRole('button', { name: 'Retour à la bibliothèque' }),
      ).toBeVisible()
      await userEvent.click(
        canvas.getByRole('button', { name: 'Retour à la bibliothèque' }),
      )
      await waitForCondition(
        () =>
          isElementVisible(
            canvasElement.querySelector('button[aria-label="Fermer la fiche"]'),
          ),
        { root: canvasElement },
      )
      await expect(
        canvas.getByRole('button', { name: 'Fermer la fiche' }),
      ).toBeVisible()
      await expect(getComputedStyle(document.body).overflowY).toBe('hidden')
      await userEvent.click(
        canvas.getByRole('button', { name: 'Fermer la fiche' }),
      )
      await waitForCondition(
        () => canvasElement.querySelector('dialog[open]') === null,
        { root: canvasElement },
      )
      await expect(canvas.queryByRole('dialog')).not.toBeInTheDocument()
      await expect(getComputedStyle(document.body).overflowY).not.toBe('hidden')
    }
  },
}

export const UnavailableRoute: Story = {
  beforeEach: () => {
    navigateApp({ play: 'removed-movie', time: 120 }, 'replace')
    mocked(getMediaDetails).mockRejectedValue(new Error('Unavailable'))
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await waitForCondition(
      () =>
        Boolean(
          canvasElement
            .querySelector('[role="alert"]')
            ?.textContent?.includes('Ce média est indisponible'),
        ),
      { root: canvasElement },
    )
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'Ce média est indisponible',
    )
    await expect(canvas.queryByRole('searchbox')).not.toBeInTheDocument()
    await expect(mocked(getLibraryPage)).not.toHaveBeenCalled()
    await userEvent.click(canvas.getByRole('button', { name: /^Fermer$/ }))
    await waitForCondition(
      () => canvasElement.querySelector('[role="alert"]') === null,
      { root: canvasElement },
    )
    await expect(canvas.queryByRole('alert')).not.toBeInTheDocument()
    await expect(new URLSearchParams(location.search).has('play')).toBe(false)
    await waitForCondition(
      () => canvasElement.querySelector('input[type="search"]') !== null,
      { root: canvasElement },
    )
    await expect(canvas.getByRole('searchbox')).toBeInTheDocument()
  },
}
export const CardActions: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await waitForCondition(
      () =>
        canvasElement.querySelector(
          'section[aria-labelledby="home-shelf-recent"]',
        ) !== null,
      { root: canvasElement },
    )
    const recentRegion = canvas.getByRole('region', {
      name: 'Tout juste arrivés',
    })
    const recent = within(recentRegion)
    const tile = recent.getByRole('button', {
      name: 'Voir la fiche de ' + homeItems[0].title,
    })
    tile.scrollIntoView({ block: 'center', behavior: 'instant' })
    await waitForCondition(
      () =>
        recentRegion.querySelector(
          `article.artwork-preview[data-media-id="${homeItems[0].id}"]`,
        ) !== null &&
        recentRegion.querySelector(
          `article.artwork-preview[data-media-id="${homeResume[0].id}"]`,
        ) !== null,
      { root: recentRegion },
    )
    const first = recent.getByRole('article', {
      name: homeItems[0].title,
    })
    await userEvent.hover(first)
    await waitForCondition(
      () =>
        first.getAttribute('data-active') === 'true' &&
        isElementVisible(
          first.querySelector('button[aria-label="Ajouter aux favoris"]'),
        ),
      { root: first },
    )
    await expect(first).toHaveAttribute('data-active', 'true')
    await userEvent.click(
      within(first).getByRole('button', { name: 'Ajouter aux favoris' }),
    )
    await waitForCondition(
      () =>
        first
          .querySelector('button[aria-label="Retirer des favoris"]')
          ?.getAttribute('aria-pressed') === 'true',
      { root: first },
    )
    await expect(
      within(first).getByRole('button', { name: 'Retirer des favoris' }),
    ).toHaveAttribute('aria-pressed', 'true')
    const hero = within(canvas.getByRole('region', { name: 'À l’affiche' }))
    await expect(
      hero.getByRole('button', { name: 'Retirer des favoris' }),
    ).toHaveAttribute('aria-pressed', 'true')
    const continueRegion = canvas.getByRole('region', {
      name: 'En cours de lecture',
    })
    const continueWatching = within(continueRegion)
    const resume = continueWatching.getByRole('article', {
      name: homeResume[0].title,
    })
    resume.scrollIntoView({ block: 'center', behavior: 'instant' })
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    await userEvent.hover(resume)
    await waitForCondition(
      () =>
        resume.getAttribute('data-active') === 'true' &&
        isElementVisible(
          resume.querySelector('button[aria-label="Marquer comme vu"]'),
        ),
      { root: resume },
    )
    await expect(resume).toHaveAttribute('data-active', 'true')
    await userEvent.click(
      within(resume).getByRole('button', { name: 'Marquer comme vu' }),
    )
    await waitForCondition(
      () =>
        continueRegion.querySelector(
          `article[aria-label="${homeResume[0].title}"]`,
        ) === null,
      { root: continueRegion },
    )
    await expect(
      continueWatching.queryByRole('article', {
        name: homeResume[0].title,
      }),
    ).not.toBeInTheDocument()
    const watched = recent.getByRole('article', { name: homeResume[0].title })
    watched.scrollIntoView({ block: 'center', behavior: 'instant' })
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    await userEvent.hover(watched)
    await waitForCondition(
      () => isElementVisible(watched.querySelector('.media-card-watched')),
      { root: watched },
    )
    await expect(within(watched).getByText('Déjà vu')).toBeInTheDocument()
    await expect(within(watched).getByText('Vu')).toBeVisible()
    await expect(
      watched.querySelector('[data-media-badge="watched"]'),
    ).toBeVisible()
  },
}
