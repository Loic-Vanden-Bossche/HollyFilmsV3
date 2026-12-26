import { usePerformanceReducedMotion as useReducedMotion } from './performance/PerformanceProvider.tsx'
import { useI18n } from './i18n/I18nProvider.tsx'
import { appRouteUrl } from './app-route.ts'
import { homeShelfTitle } from './home-shelf-title.ts'
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { AnimatePresence, useAnimate } from 'motion/react'
import { Film, Pause, Play, RotateCcw, Search } from 'lucide-react'
import type {
  CollectionItem,
  LibraryFilter,
  LibrarySort,
  MediaItem,
} from '@hollyfilms/shared/library'
import type { JellyfinSession } from '@hollyfilms/shared/accounts'
import { AlertBanner } from './ui/AlertBanner.tsx'
import { Button } from './ui/Button.tsx'
import { EmptyState } from './ui/EmptyState.tsx'
import { MemberPageShell } from './ui/MemberPageShell.tsx'
import { Skeleton } from './ui/Skeleton.tsx'
import { HomeMediaShelf } from './ui/HomeMediaShelf.tsx'
import { HomeExploreRow } from './ui/HomeExploreRow.tsx'
import {
  buildHomeShelves,
  type HomeShelf,
  type HomeShelfBrowse,
} from './home-shelves.ts'
import { MediaDetails } from './ui/MediaDetails.tsx'
import { HomeCarousel } from './ui/HomeCarousel.tsx'
import { CatalogueBackdrop } from './ui/CatalogueBackdrop.tsx'
import { SearchBar } from './ui/SearchBar.tsx'
import { SearchResults, type SearchPageData } from './ui/SearchResults.tsx'
import { useCatalogueReturn } from './ui/use-catalogue-return.ts'
import {
  artworkActivated,
  restoringArtworkFocus,
} from './ui/artwork-hero-context.ts'
import { useHomeShelfLocation } from './ui/use-home-shelf-location.ts'
import { allowPageScrollInterruption, scrollPageTo } from './ui/page-scroll.ts'
import { LibraryTransition } from './ui/LibraryTransition.tsx'
import { LibraryFooter, LibraryView } from './ui/LibraryView.tsx'
import { GooeyNav, ShinyText } from './components/reactbits/Effects.tsx'
import { MotionEnvironment } from './components/reactbits/MotionEnvironment.tsx'
import { duration, ease as curves } from './motion/tokens.ts'
import './home.css'

const ease = curves.out

export type HomePageProps = {
  username: string
  unreadNotifications?: number
  avatarUrl?: string
  isAdmin?: boolean
  session?: JellyfinSession
  userId?: string
  playbackOpen?: boolean
  selectedItem?: MediaItem | null
  onSelectItem?: (item: MediaItem | null) => void
  onFavorite?: (item: MediaItem, favorite: boolean) => Promise<boolean>
  onWatched?: (item: MediaItem, watched: boolean) => Promise<boolean>
  items: MediaItem[]
  ratedMovies?: MediaItem[]
  loadingRatings?: boolean
  recentSeries?: MediaItem[]
  loadingSeries?: boolean
  resumeItems: MediaItem[]
  loadingResume?: boolean
  state: 'loading' | 'ready' | 'error'
  resumeError?: boolean
  total: number
  filter: LibraryFilter
  search: string
  searchScope?: 'all' | 'current'
  onSearchScopeChange?: (scope: 'all' | 'current') => void
  searchResults?: SearchPageData
  discovery?: React.ReactNode
  collections?: CollectionItem[]
  collectionId?: string
  collection?: CollectionItem
  sort?: LibrarySort
  genre?: string
  unwatched?: boolean
  uhd?: boolean
  decade?: number
  availableGenres?: string[]
  availableDecades?: number[]
  updatingOrder?: boolean
  onSort?: (sort: LibrarySort) => void
  onGenre?: (genre?: string) => void
  onUnwatched?: (unwatched: boolean) => void
  onUhd?: (uhd: boolean) => void
  onDecade?: (decade?: number) => void
  onResetFilters?: () => void
  onCollection?: (id?: string) => void
  hasMore?: boolean
  loadingMore?: boolean
  loadMoreError?: boolean
  signingOut?: boolean
  skipInitialIntro?: boolean
  onIntroSeen?: () => void
  onFilter: (filter: LibraryFilter, sort?: LibrarySort) => void
  onSearch: (query: string) => void
  onLoadMore: () => void
  onRetry: () => void
  onPlay?: (item: MediaItem, resume: boolean, queue?: MediaItem[]) => void
  onSignOut: () => void
}

export function HomePage({
  username,
  unreadNotifications,
  avatarUrl,
  isAdmin,
  session,
  userId,
  playbackOpen,
  selectedItem,
  onSelectItem,
  onFavorite,
  onWatched,
  items,
  ratedMovies,
  loadingRatings,
  recentSeries,
  loadingSeries,
  resumeItems,
  loadingResume = false,
  state,
  resumeError,
  total,
  filter,
  search,
  searchScope = 'all',
  onSearchScopeChange,
  searchResults,
  discovery,
  collections,
  collectionId,
  collection,
  sort,
  genre,
  unwatched,
  uhd,
  decade,
  availableGenres,
  availableDecades,
  updatingOrder,
  onSort,
  onGenre,
  onUnwatched,
  onUhd,
  onDecade,
  onResetFilters,
  onCollection,
  hasMore,
  loadingMore,
  loadMoreError,
  signingOut,
  skipInitialIntro = false,
  onIntroSeen,
  onFilter,
  onSearch,
  onLoadMore,
  onRetry,
  onSignOut,
  onPlay,
}: HomePageProps) {
  const { t } = useI18n()
  const reduced = useReducedMotion()
  const [scope, animate] = useAnimate<HTMLDivElement>()
  const [opening, setOpening] = useState(
    !skipInitialIntro && filter === 'all' && !reduced,
  )
  const [introElapsed, setIntroElapsed] = useState(false)
  const [entranceKey, setEntranceKey] = useState(0)
  const [skipEntrance, setSkipEntrance] = useState(false)
  const animation = useRef<ReturnType<typeof animate> | null>(null)
  const [localSelected, setLocalSelected] = useState<MediaItem | null>(null)
  const selected = selectedItem === undefined ? localSelected : selectedItem
  const catalogueInvoker = useRef<HTMLElement | null>(null)
  const setSelected = useCallback(
    (item: MediaItem | null) => {
      const control = document.activeElement
      if (
        item &&
        !catalogueInvoker.current &&
        control instanceof HTMLElement &&
        control.matches('button, a[href]') &&
        !control.closest('dialog')
      )
        catalogueInvoker.current =
          control
            .closest('.artwork-preview')
            ?.querySelector<HTMLElement>('.artwork-preview-trigger') ?? control
      const select = onSelectItem ?? setLocalSelected
      select(item)
    },
    [onSelectItem],
  )
  // Starting playback may unmount and later reopen the detail dialog. Keep
  // the original grid/rail control until that entire round trip has ended.
  useLayoutEffect(() => {
    if (selected || playbackOpen || !catalogueInvoker.current) return
    const control = catalogueInvoker.current
    catalogueInvoker.current = null
    if (control.isConnected && !document.querySelector('dialog[open]')) {
      restoringArtworkFocus.add(control)
      control.focus({ preventScroll: true })
      restoringArtworkFocus.delete(control)
    }
  }, [selected, playbackOpen])
  const [backgroundPaused, setBackgroundPaused] = useState(false)
  const [searchFocused, setSearchFocused] = useState(false)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const searchActive = searchFocused || Boolean(search.trim())
  const closeSearch = () => {
    setSearchFocused(false)
    onSearch('')
    scrollPageTo(0)
  }
  const content = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const catalogue = content.current
    if (!catalogue) return
    // A pointer click need not focus a button. Remember the actual invoker
    // before its hover controls fold away or the player takes focus.
    const remember = (event: Event) => {
      if (event.target instanceof HTMLElement)
        catalogueInvoker.current =
          event.target
            .closest('.artwork-preview')
            ?.querySelector<HTMLElement>('.artwork-preview-trigger') ??
          event.target
    }
    catalogue.addEventListener(artworkActivated, remember, true)
    return () => catalogue.removeEventListener(artworkActivated, remember, true)
  }, [])
  const rememberPlace = useCatalogueReturn(
    content,
    filter + '/' + (collectionId ?? ''),
  )
  const featured = items[0]
  const browsing = filter !== 'all'
  const finishOpening = useCallback(() => {
    animation.current?.complete()
    setSkipEntrance(true)
    setOpening(false)
  }, [])
  useEffect(() => {
    const onGlobalKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return
      if (selected || playbackOpen || document.querySelector('dialog[open]'))
        return
      const target = event.target instanceof Element ? event.target : null
      if (
        target?.closest(
          'input, textarea, select, [contenteditable="true"], [contenteditable=""], [role="textbox"], [role="combobox"], [role="searchbox"], [role="slider"]',
        )
      )
        return
      const isSlash =
        event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey
      const isCmdK =
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        event.key.toLowerCase() === 'k'
      if (!isSlash && !isCmdK) return
      event.preventDefault()
      finishOpening()
      setSearchFocused(true)
      searchInputRef.current?.focus({ preventScroll: true })
    }
    window.addEventListener('keydown', onGlobalKeyDown)
    return () => window.removeEventListener('keydown', onGlobalKeyDown)
  }, [selected, playbackOpen, finishOpening])
  const playItem = useCallback(
    (item: MediaItem, resume: boolean) => {
      finishOpening()
      onPlay?.(item, resume)
    },
    [finishOpening, onPlay],
  )

  const notifyIntroSeen = useEffectEvent(() => onIntroSeen?.())

  useLayoutEffect(() => {
    if (!opening) return
    notifyIntroSeen()
    if (reduced) {
      // The OS preference can change during the running entrance.
      // oxlint-disable-next-line react/set-state-in-effect
      setOpening(false)
      return
    }
    let active = true
    const controls = animate([
      [
        '.home-intro-frame',
        {
          opacity: [0, 0.7],
          transform: ['scale(.94)', 'scale(1.015)'],
        },
        { duration: duration.scene, at: 0, ease },
      ],
      [
        '.home-aperture',
        {
          transform: ['rotate(-12deg) scaleX(.08)', 'rotate(5deg) scaleX(1)'],
          opacity: [0, 0.85],
        },
        { duration: duration.scene, at: 0, ease },
      ],
      [
        '.home-intro-bloom',
        { opacity: [0, 0.65], transform: ['scale(.65)', 'scale(1.2)'] },
        { duration: duration.scene, at: 0, ease },
      ],
      [
        '.home-topbar',
        {
          transform: ['translateY(-12px)', 'translateY(0px)'],
          opacity: [0.35, 1],
        },
        { duration: duration.scene, at: 0, ease },
      ],
    ])
    animation.current = controls
    void controls.then(() => {
      if (active) setIntroElapsed(true)
    })
    const onHidden = () => {
      if (document.hidden) controls.complete()
    }
    document.addEventListener('visibilitychange', onHidden)
    return () => {
      active = false
      controls.stop()
      document.removeEventListener('visibilitychange', onHidden)
    }
  }, [opening, reduced, animate])

  useLayoutEffect(() => {
    if (!opening || !introElapsed) return
    let active = true
    // The hero starts on this same render, while the light finishes its sweep.
    const exit = animate([
      [
        '.home-aperture',
        { opacity: 0, transform: 'rotate(5deg) scaleX(1.2)' },
        { duration: duration.micro, at: 0, ease },
      ],
      [
        '.home-intro-frame',
        { opacity: 0, transform: 'scale(1.04)' },
        { duration: duration.micro, at: 0, ease },
      ],
      [
        '.home-intro-bloom',
        { opacity: 0, transform: 'scale(1.4)' },
        { duration: duration.micro, at: 0, ease },
      ],
    ])
    void exit.then(() => {
      if (active) setOpening(false)
    })
    return () => {
      active = false
      exit.stop()
    }
  }, [opening, introElapsed, animate])

  const changeFilter = useCallback(
    (next: LibraryFilter, nextSort?: LibrarySort) => {
      if (next === filter && !searchActive && !collectionId) return
      finishOpening()
      setSearchFocused(false)
      rememberPlace()
      if (nextSort) onFilter(next, nextSort)
      else onFilter(next)
      onSearch('')
    },
    [
      filter,
      searchActive,
      collectionId,
      finishOpening,
      rememberPlace,
      onFilter,
      onSearch,
    ],
  )

  const previousPage = useRef({ filter, collectionId })
  useLayoutEffect(() => {
    const previous = previousPage.current
    previousPage.current = { filter, collectionId }
    // Mount already has the browser's scroll position. An unconditional
    // scrollTo(0) here forced layout of the whole page during the intro.
    if (previous.filter === filter && previous.collectionId === collectionId)
      return
    // Browser Back/Forward must also leave the previous page's expanded search.
    // oxlint-disable-next-line react/set-state-in-effect
    setSearchFocused(false)
  }, [filter, collectionId])

  const selections = useMemo(() => {
    if (browsing || searchActive || state !== 'ready' || loadingResume)
      return []
    // An incomplete recent page cannot establish a library-wide ranking.
    const ratings = ratedMovies ?? (items.length >= total ? items : [])
    return buildHomeShelves(items, ratings, recentSeries)
  }, [
    browsing,
    searchActive,
    state,
    loadingResume,
    items,
    ratedMovies,
    recentSeries,
    total,
  ])
  const entryShelf = useRef(window.location.hash)
  const shelves = useRef<HTMLDivElement>(null)
  useHomeShelfLocation(
    shelves,
    !browsing && !searchActive && !selected && !playbackOpen,
    entryShelf,
  )
  const entryShelfY = useRef<number>(undefined)
  useLayoutEffect(() => {
    // The browser's initial fragment lookup can precede Jellyfin's response.
    const hash = entryShelf.current
    if (!hash.startsWith('#home-shelf-')) return
    const cancel = () => {
      entryShelf.current = ''
    }
    if (
      hash !== window.location.hash ||
      browsing ||
      searchActive ||
      selected ||
      playbackOpen
    ) {
      cancel()
      return
    }
    // Older bookmarks pointed to the first library genre under one shared ID.
    const heading =
      hash === '#home-shelf-genre'
        ? content.current?.querySelector<HTMLElement>(
            'h2[id^="home-shelf-genre-"]',
          )
        : document.getElementById(hash.slice(1))
    if (heading && content.current?.contains(heading)) {
      const y = heading.getBoundingClientRect().top + window.scrollY
      // Re-align if more shelves arrive above the target. A data refresh at
      // the same position must not restart a scroll that is already moving.
      if (
        entryShelfY.current == null ||
        Math.abs(y - entryShelfY.current) > 1
      ) {
        entryShelfY.current = y
        allowPageScrollInterruption()
        heading.scrollIntoView({ block: 'start' })
      }
      if (document.activeElement !== heading)
        heading.focus({ preventScroll: true })
      if (!loadingRatings && !loadingSeries) {
        cancel()
        return
      }
    }
    // A slow library response must never pull someone back after they've moved on.
    const listeners = new AbortController()
    for (const event of [
      'wheel',
      'pointerdown',
      'touchmove',
      'keydown',
      'hashchange',
    ])
      window.addEventListener(event, cancel, {
        passive: true,
        signal: listeners.signal,
      })
    return () => listeners.abort()
  }, [
    selections,
    resumeItems,
    loadingResume,
    loadingRatings,
    loadingSeries,
    browsing,
    searchActive,
    selected,
    playbackOpen,
  ])
  const themes = useMemo(
    () => selections.filter(({ id }) => id !== 'recent' && id !== 'acclaimed'),
    [selections],
  )
  const pendingReplay = useRef<AbortController | null>(null)
  useLayoutEffect(
    () => () => pendingReplay.current?.abort(),
    [filter, searchActive, selected, playbackOpen],
  )

  function replayOpening() {
    pendingReplay.current?.abort()
    const controller = new AbortController()
    pendingReplay.current = controller
    const cancel = () => controller.abort()
    const atTop = () => {
      if (window.scrollY > 1) return
      cancel()
      content.current?.focus({ preventScroll: true })
      setSkipEntrance(false)
      setIntroElapsed(false)
      setEntranceKey((value) => value + 1)
      setOpening(true)
    }
    const options = { signal: controller.signal, passive: true }
    window.addEventListener('scroll', atTop, options)
    for (const event of ['wheel', 'pointerdown', 'touchmove', 'keydown'])
      window.addEventListener(event, cancel, options)
    scrollPageTo(0)
    // An already visible hero or a reduced-motion scroll needs no scroll event.
    atTop()
  }
  const tileActions = useMemo(
    () => ({
      session,
      userId,
      onSelect: setSelected,
      onPlay: onPlay ? playItem : undefined,
      onFavorite,
      onWatched,
    }),
    [session, userId, setSelected, onPlay, playItem, onFavorite, onWatched],
  )

  const handleShelfBrowse = useCallback(
    (browseFilter: HomeShelfBrowse = 'movies', nextSort?: LibrarySort) => {
      finishOpening()
      setSearchFocused(false)
      rememberPlace()
      if (!session) changeFilter(browseFilter, nextSort)
    },
    [finishOpening, rememberPlace, session, changeFilter],
  )

  const selectFeatured = useCallback(
    (item: MediaItem) => {
      finishOpening()
      setSelected(item)
    },
    [finishOpening, setSelected],
  )

  function renderShelf(shelf: HomeShelf) {
    const { id, items, browse } = shelf
    const browseFilter = browse ?? 'movies'
    const origin =
      typeof window !== 'undefined'
        ? window.location.origin
        : 'http://localhost'
    const browseHref = appRouteUrl(origin + '/app', {
      filter: browseFilter,
      sort: id === 'acclaimed' ? 'rating' : undefined,
      collection: undefined,
      search: '',
      media: undefined,
      play: undefined,
      genre: shelf.genre,
      decade: shelf.decade,
      uhd: shelf.uhd,
      unwatched: undefined,
    })
    return (
      <HomeMediaShelf
        key={id}
        id={id}
        title={homeShelfTitle(t, shelf)}
        items={items}
        browse={browseFilter}
        browseHref={browseHref}
        defer="in-view"
        onBrowse={handleShelfBrowse}
        {...tileActions}
      />
    )
  }

  const pageOrder = [
    'all',
    'favorites',
    'movies',
    'series',
    'collections',
  ].indexOf(filter)
  const browseView =
    filter !== 'all' ? (
      <LibraryView
        page={filter}
        hideFooter
        items={items}
        collections={collections}
        collectionId={collectionId}
        collection={collection}
        resumeItems={resumeItems}
        state={state}
        total={total}
        sort={sort}
        genre={genre}
        unwatched={unwatched}
        uhd={uhd}
        decade={decade}
        availableGenres={availableGenres}
        availableDecades={availableDecades}
        updatingOrder={updatingOrder}
        search={search}
        session={session}
        userId={userId}
        hasMore={hasMore}
        loadingMore={loadingMore}
        loadMoreError={loadMoreError}
        paused={!!selected || !!playbackOpen}
        onSort={onSort}
        onGenre={onGenre}
        onUnwatched={onUnwatched}
        onUhd={onUhd}
        onDecade={onDecade}
        onResetFilters={onResetFilters}
        onCollection={(id) => {
          setSearchFocused(false)
          rememberPlace(!id)
          onCollection?.(id)
        }}
        onNavigate={changeFilter}
        onSelect={setSelected}
        onPlay={onPlay ? playItem : undefined}
        onFavorite={onFavorite}
        onWatched={onWatched}
        onLoadMore={onLoadMore}
        onRetry={onRetry}
      />
    ) : null

  const currentScopeLabel =
    filter === 'favorites'
      ? t('Favoris')
      : filter === 'movies'
        ? t('Films')
        : filter === 'series'
          ? t('Séries')
          : filter === 'collections'
            ? collectionId
              ? t('Dans cette collection')
              : t('Collections')
            : undefined

  return (
    <MotionEnvironment paused={!!playbackOpen}>
      <MemberPageShell
        variant="catalogue"
        shellRef={scope}
        shellClassName="home-page"
        shellOpening={opening}
        shellInert={playbackOpen}
        onShellKeyDown={(event) => {
          if (
            event.key === 'Escape' &&
            searchActive &&
            !selected &&
            !playbackOpen
          ) {
            event.preventDefault()
            closeSearch()
            scope.current
              .querySelector<HTMLButtonElement>(
                '.rb-gooey-nav button[aria-current]',
              )
              ?.focus({ preventScroll: true })
          }
        }}
        backdrop={
          <MotionEnvironment
            paused={
              backgroundPaused || !!selected || !!playbackOpen || searchActive
            }
          >
            <CatalogueBackdrop
              paused={
                backgroundPaused || !!selected || !!playbackOpen || searchActive
              }
            />
          </MotionEnvironment>
        }
        skipHref="#home-main"
        skipLabel={t('Aller à la bibliothèque')}
        headerClassName="home-topbar"
        headerSearchOpen={searchActive}
        brandAdornment={
          <span>
            <ShinyText>3.0</ShinyText>
          </span>
        }
        onBrandClick={() => changeFilter('all')}
        nav={
          <GooeyNav
            items={[
              { value: 'all', label: t('Accueil') },
              { value: 'favorites', label: t('Favoris') },
              { value: 'movies', label: t('Films') },
              { value: 'series', label: t('Séries') },
              { value: 'collections', label: t('Collections') },
            ]}
            value={filter}
            onChange={changeFilter}
          />
        }
        tools={
          <SearchBar
            inputRef={searchInputRef}
            searchScope={searchScope}
            currentScopeLabel={currentScopeLabel}
            onSearchScopeChange={
              filter !== 'all' ? onSearchScopeChange : undefined
            }
            scopeLabel={
              searchScope === 'all' || filter === 'all'
                ? t('Films & séries de votre bibliothèque')
                : filter === 'favorites'
                  ? t('Rechercher dans vos favoris')
                  : filter === 'collections'
                    ? collectionId
                      ? t('Rechercher dans cette collection')
                      : t('Rechercher une collection')
                    : filter === 'movies'
                      ? t('Rechercher parmi vos films')
                      : t('Rechercher parmi vos séries')
            }
            value={search}
            expanded={searchActive}
            loading={
              searchResults?.state === 'loading' && !selected && !playbackOpen
            }
            onChange={onSearch}
            onExpand={() => {
              finishOpening()
              setSearchFocused(true)
            }}
            onClose={closeSearch}
          />
        }
        account={{
          username,
          unreadNotifications,
          avatarUrl,
          isAdmin,
          onSignOut,
          signingOut,
        }}
        mainId="home-main"
        mainRef={content}
        mainClassName="home-page-content"
        afterMain={
          <>
            {!searchActive &&
              (browsing ? (
                <LibraryFooter page={filter} />
              ) : (
                <footer className="home-footer">
                  <span>
                    HOLLYFILMS <strong>3.0</strong>
                  </span>
                  <span>{t('Votre bibliothèque. Votre rythme.')}</span>
                  {!reduced && (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-pressed={backgroundPaused}
                      onClick={() => setBackgroundPaused((value) => !value)}
                    >
                      {backgroundPaused ? (
                        <Play size={13} aria-hidden="true" />
                      ) : (
                        <Pause size={13} aria-hidden="true" />
                      )}
                      {backgroundPaused
                        ? t('Animer le fond')
                        : t('Mettre le fond en pause')}
                    </Button>
                  )}
                  {!reduced && (
                    <Button variant="ghost" size="sm" onClick={replayOpening}>
                      <RotateCcw size={13} aria-hidden="true" />
                      {t('Revoir l’ouverture')}
                    </Button>
                  )}
                </footer>
              ))}
            {!playbackOpen && (
              <AnimatePresence>
                {selected && (
                  <MediaDetails
                    key={selected.id}
                    item={selected}
                    session={session}
                    userId={userId}
                    onSelect={setSelected}
                    onFavorite={onFavorite}
                    onWatched={onWatched}
                    onPlay={
                      onPlay
                        ? (item, resume, queue) => {
                            if (!onSelectItem) setSelected(null)
                            onPlay(item, resume, queue)
                          }
                        : undefined
                    }
                    onClose={() => setSelected(null)}
                  />
                )}
              </AnimatePresence>
            )}
            {opening && (
              <div className="home-intro">
                <div className="home-intro-frame" aria-hidden="true" />
                <div className="home-intro-bloom" aria-hidden="true" />
                <div className="home-aperture" aria-hidden="true" />
              </div>
            )}
          </>
        }
      >
        <MotionEnvironment
          paused={
            backgroundPaused || !!playbackOpen || !!selected || searchActive
          }
        >
          <LibraryTransition
            pageKey={`${filter}:${collectionId ?? ''}:${searchActive ? 'search' : 'page'}`}
            order={
              pageOrder + (collectionId ? 0.4 : 0) + (searchActive ? 0.1 : 0)
            }
          >
            {searchActive ? (
              <SearchResults
                query={search}
                discovery={discovery}
                collections={
                  filter === 'collections' && !collectionId && search.trim()
                    ? collections
                    : undefined
                }
                onCollection={(id) => {
                  setSearchFocused(false)
                  rememberPlace(!id)
                  onCollection?.(id)
                }}
                searchScope={searchScope}
                currentScopeLabel={currentScopeLabel}
                onSearchScopeChange={
                  filter !== 'all' ? onSearchScopeChange : undefined
                }
                results={
                  search.trim()
                    ? (searchResults ?? {
                        items,
                        total,
                        state,
                        hasMore,
                        loadingMore,
                        loadMoreError,
                        onLoadMore,
                        onRetry,
                      })
                    : {
                        items: items.slice(0, 12),
                        total: Math.min(12, items.length),
                        state,
                        onLoadMore,
                        onRetry,
                      }
                }
                paused={!!selected || !!playbackOpen}
                session={session}
                userId={userId}
                onSelect={setSelected}
                onPlay={onPlay ? playItem : undefined}
                onFavorite={onFavorite}
                onWatched={onWatched}
              />
            ) : browsing ? (
              browseView
            ) : (
              <>
                {!featured && state === 'loading' ? (
                  <section
                    className="home-hero home-carousel home-hero-pending"
                    aria-label={t('Chargement de la sélection à l’affiche')}
                    aria-busy="true"
                  >
                    <div className="home-hero-shade" />
                    <div className="home-hero-copy">
                      <h1 className="sr-only" id="home-title">
                        {t('Votre bibliothèque.')}
                      </h1>
                      <p className="home-eyebrow">
                        <span />
                        {t('À L’AFFICHE')}
                      </p>
                      <div className="hero-pending-title" aria-hidden="true" />
                      <div className="hero-pending-meta" aria-hidden="true" />
                      <div className="hero-pending-copy" aria-hidden="true" />
                      <p className="sr-only" role="status">
                        {t('Chargement de votre sélection…')}
                      </p>
                    </div>
                  </section>
                ) : featured ? (
                  <HomeCarousel
                    items={items}
                    session={session}
                    userId={userId}
                    active={!selected && !playbackOpen && !backgroundPaused}
                    reveal={!opening || introElapsed}
                    entranceKey={entranceKey}
                    skipEntrance={skipEntrance}
                    onSelect={selectFeatured}
                    onPlay={onPlay ? playItem : undefined}
                    onFavorite={onFavorite}
                  />
                ) : (
                  <section className="home-hero" aria-labelledby="home-title">
                    <div className="home-hero-media" aria-hidden="true" />
                    <div className="home-hero-shade" />
                    <div className="home-hero-copy">
                      <p className="home-eyebrow">
                        <span />
                        {t('VOTRE BIBLIOTHÈQUE')}
                      </p>
                      <h1 id="home-title">{t('Votre bibliothèque.')}</h1>
                      <p className="home-synopsis">
                        {state === 'loading'
                          ? t('Chargement de vos films et séries…')
                          : state === 'error'
                            ? t(
                                'La bibliothèque est momentanément indisponible.',
                              )
                            : t(
                                'Les titres de vos bibliothèques apparaîtront ici.',
                              )}
                      </p>
                    </div>
                  </section>
                )}

                <div ref={shelves} className="home-content home-shelves">
                  {resumeItems.length > 0 && (
                    <HomeMediaShelf
                      id="resume"
                      title={t('En cours de lecture')}
                      items={resumeItems}
                      {...tileActions}
                    />
                  )}
                  {resumeError && (
                    <AlertBanner
                      tone="warning"
                      className="my-6"
                      title={t('La reprise de lecture est indisponible.')}
                      action={
                        <Button variant="secondary" size="sm" onClick={onRetry}>
                          {t('Réessayer')}
                        </Button>
                      }
                    />
                  )}
                  {state === 'loading' ||
                  (state === 'ready' && loadingResume) ? (
                    <div
                      className="home-loading"
                      role="status"
                      data-shelf-format="poster"
                    >
                      <span>{t('Chargement de la bibliothèque…')}</span>
                      <div
                        className="home-shelf-track home-shelf-skeletons"
                        aria-hidden="true"
                      >
                        {Array.from({ length: 6 }, (_, i) => (
                          <Skeleton key={i} variant="poster" />
                        ))}
                      </div>
                    </div>
                  ) : state === 'error' ? (
                    <EmptyState
                      role="alert"
                      headingAs="h2"
                      icon={<Film size={30} />}
                      title={t('Impossible de charger la bibliothèque.')}
                      description={t('Réessayez dans un instant.')}
                      action={
                        <Button variant="primary" onClick={onRetry}>
                          {t('Réessayer')}
                          <RotateCcw size={16} aria-hidden="true" />
                        </Button>
                      }
                    />
                  ) : items.length === 0 ? (
                    <EmptyState
                      role="status"
                      headingAs="h2"
                      icon={<Search size={30} />}
                      title={t('La bibliothèque est encore vide.')}
                      description={t(
                        'Les films et séries accessibles à votre compte apparaîtront ici.',
                      )}
                    />
                  ) : (
                    <>
                      {selections
                        .filter(
                          ({ id }) => id === 'recent' || id === 'acclaimed',
                        )
                        .map(renderShelf)}
                      {loadingRatings && !ratedMovies && (
                        <HomeMediaShelf
                          id="acclaimed"
                          title={t('Les films les mieux notés')}
                          browse="movies"
                          browseHref="/app/movies?sort=rating"
                          items={[]}
                          loading
                          {...tileActions}
                        />
                      )}
                      <HomeExploreRow shelves={themes} />
                      {themes.map(renderShelf)}
                    </>
                  )}
                </div>
              </>
            )}
          </LibraryTransition>
        </MotionEnvironment>
      </MemberPageShell>
    </MotionEnvironment>
  )
}
