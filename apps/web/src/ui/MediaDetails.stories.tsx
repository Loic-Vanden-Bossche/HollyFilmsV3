import { useEffect, useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { expect, fn, mocked, waitFor, within } from 'storybook/test'
import { getSubtitleLibrary } from '../subtitles-api.ts'
import {
  subtitleLibraryFixture,
  subtitleSession,
} from '../subtitle-fixtures.ts'
import { MediaDetails } from './MediaDetails.tsx'
import { homeItems, homeResume } from '../home-fixtures.ts'
import {
  detailedMovie,
  detailedRelations,
  detailedProviders,
  detailedReviews,
} from './media-detail-fixtures.ts'
const meta = {
  title: 'UI/Fiche média',
  component: MediaDetails,
  args: { item: homeItems[0], onClose: fn() },
  decorators: [
    (Story) => {
      const [client] = useState(() => new QueryClient())
      return (
        <QueryClientProvider client={client}>
          <Story />
        </QueryClientProvider>
      )
    },
  ],
} satisfies Meta<typeof MediaDetails>
export default meta
type Story = StoryObj<typeof meta>
export const Open: Story = {}
export const Complete: Story = {
  name: 'Grande fiche complète — données simulées',
  args: {
    item: detailedMovie.item,
    detailsData: detailedMovie,
    relationsData: detailedRelations,
    providersData: detailedProviders,
    reviewsData: detailedReviews,
    onPlay: fn(),
    onSelect: fn(),
    onFavorite: fn(async (_item, value) => value),
    onWatched: fn(async (_item, value) => value),
    loadRelatedPage: fn(async () => ({
      items: homeItems,
      total: homeItems.length,
    })),
  },
}
export const ExternalSubtitles: Story = {
  ...Complete,
  args: { ...Complete.args, session: subtitleSession, userId: 'story-user' },
  beforeEach: () => {
    mocked(getSubtitleLibrary).mockResolvedValue(subtitleLibraryFixture)
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByText('Sous-titres externes', { selector: 'summary' }),
    )
    await expect(
      await canvas.findByRole('button', { name: 'Rechercher des sous-titres' }),
    ).toBeVisible()
  },
}
export const ChaptersAndCollection: Story = {
  ...Complete,
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Scènes' }))
    await userEvent.click(
      canvas.getByRole('button', { name: 'Lire Un signal inconnu à 6:24' }),
    )
    await waitFor(() =>
      expect(args.onPlay).toHaveBeenCalledWith(
        { ...args.item, playbackPosition: 384 },
        true,
      ),
    )
    await userEvent.click(
      canvas.getByRole('button', {
        name: detailedRelations.collections[0].title,
      }),
    )
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Lire la collection' }),
    )
    await waitFor(() =>
      expect(args.onPlay).toHaveBeenLastCalledWith(
        homeItems[0],
        true,
        homeItems,
      ),
    )
  },
}
export const PersonAndRelated: Story = {
  ...Complete,
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Distribution' }))
    const person = canvas.getByRole('button', { name: 'Maya Laurent' })
    await expect(canvas.queryByText('Dr. Anna Morel')).not.toBeInTheDocument()
    person.scrollIntoView({ block: 'center', behavior: 'instant' })
    await userEvent.hover(person)
    await expect(await canvas.findByText('Dr. Anna Morel')).toBeVisible()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Dans votre bibliothèque' }),
    )
    await expect(
      await canvas.findByRole('heading', { name: 'Avec Maya Laurent' }),
    ).toBeVisible()
    await expect(args.loadRelatedPage).toHaveBeenCalled()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Fermer cette sélection' }),
    )
    await expect(person).toHaveFocus()
    await userEvent.click(
      canvas.getAllByRole('button', { name: 'Ajouter aux favoris' })[0],
    )
    await expect(args.onFavorite).toHaveBeenCalledWith(args.item, true)
  },
}
export const CollectionActions: Story = {
  ...Complete,
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'À découvrir' }))
    const collection = canvas.getByRole('button', {
      name: detailedRelations.collections[0].title,
    })
    await expect(
      canvas.queryByRole('button', {
        name: /^Ajouter aux favoris\u00A0: Au-delà/,
      }),
    ).not.toBeInTheDocument()
    collection.scrollIntoView({ block: 'center', behavior: 'instant' })
    await userEvent.hover(collection)
    await userEvent.click(
      await canvas.findByRole('button', {
        name: /^Ajouter aux favoris\u00A0: Au-delà/,
      }),
    )
    await waitFor(() =>
      expect(args.onFavorite).toHaveBeenCalledWith(
        detailedRelations.collections[0].item,
        true,
      ),
    )
    await userEvent.click(
      canvas.getByRole('button', {
        name: /^Lire la collection\u00A0: Au-delà/,
      }),
    )
    await waitFor(() =>
      expect(args.onPlay).toHaveBeenCalledWith(homeItems[0], true, homeItems),
    )
  },
}
export const RelatedCards: Story = {
  ...Complete,
  name: 'Plus de ce genre — titre, menu et lecture',
  play: async ({ canvas, userEvent, args }) => {
    const rail = canvas.getByRole('region', { name: 'Plus de ce genre' })
    rail.scrollIntoView({ block: 'center', behavior: 'instant' })
    const trigger = within(rail).getAllByRole('button', {
      name: new RegExp(detailedRelations.similar[0].title),
    })[0]
    const menuLabel =
      'Plus d’actions pour ' + detailedRelations.similar[0].title
    await expect(rail.querySelector('.detail-card-menu')).toBeNull()
    await userEvent.hover(trigger)
    const menu = await waitFor(() => {
      const summary = rail.querySelector<HTMLElement>(
        '.detail-card-menu summary',
      )
      expect(summary).toHaveAttribute('aria-label', menuLabel)
      return summary!
    })
    await userEvent.click(menu)
    await expect(menu.parentElement).toHaveAttribute('open')
    await userEvent.click(
      within(menu.parentElement!).getByRole('button', {
        name: 'Lire depuis le début',
      }),
    )
    await expect(args.onPlay).toHaveBeenCalledWith(
      detailedRelations.similar[0],
      false,
    )
    await userEvent.hover(trigger)
    const reopenedMenu = await waitFor(() => {
      const summary = rail.querySelector<HTMLElement>(
        '.detail-card-menu summary',
      )
      expect(summary).toHaveAttribute('aria-label', menuLabel)
      return summary!
    })
    await userEvent.click(reopenedMenu)
    await userEvent.click(
      within(reopenedMenu.parentElement!).getByRole('button', {
        name: 'Voir la fiche',
      }),
    )
    await expect(args.onSelect).toHaveBeenCalledWith(
      detailedRelations.similar[0],
    )
  },
}
export const KeyboardClose: Story = {
  ...Complete,
  render: function Render(args) {
    const [open, setOpen] = useState(false)
    return (
      <>
        <button onClick={() => setOpen(true)}>Ouvrir la fiche</button>
        {open && (
          <MediaDetails
            {...args}
            onClose={() => {
              args.onClose()
              setOpen(false)
            }}
          />
        )}
      </>
    )
  },
  play: async ({ canvas, userEvent, args }) => {
    const trigger = canvas.getByRole('button', { name: 'Ouvrir la fiche' })
    await userEvent.click(trigger)
    await waitFor(() => expect(canvas.getByRole('dialog')).toBeVisible())
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(args.onClose).toHaveBeenCalledOnce())
    await waitFor(() => expect(trigger).toHaveFocus())
  },
}
export const OpeningAndScroll: Story = {
  ...Complete,
  name: 'Ouverture en séquence et révélations au défilement',
  render: KeyboardClose.render,
  play: async ({ canvas, userEvent, args }) => {
    const trigger = canvas.getByRole('button', { name: 'Ouvrir la fiche' })
    await userEvent.click(trigger)
    const dialog = canvas.getByRole('dialog')
    // Scrolling remains available while the entrance is still in progress.
    dialog.scrollTo({ top: 300, behavior: 'instant' })
    await expect(dialog.scrollTop).toBeGreaterThan(0)
    await userEvent.click(canvas.getByRole('button', { name: 'Distribution' }))
    const cast = canvas.getByRole('region', { name: 'Distribution & équipe' })
    await waitFor(
      () =>
        expect(
          getComputedStyle(cast.querySelector('.detail-rail-entry')!).opacity,
        ).toBe('1'),
      { timeout: 2500 },
    )
    await userEvent.click(
      canvas.getByRole('button', { name: 'Fermer la fiche' }),
    )
    await waitFor(() => expect(args.onClose).toHaveBeenCalledOnce())
    await expect(trigger).toHaveFocus()
    await userEvent.click(trigger)
    await waitFor(() =>
      expect(canvas.getByRole('dialog')).toHaveAttribute('data-phase', 'open'),
    )
  },
}
export const DelayedDetails: Story = {
  ...Complete,
  name: 'Métadonnées reçues après l’ouverture',
  render: function Render(args) {
    const [loaded, setLoaded] = useState(false)
    useEffect(() => {
      const timer = window.setTimeout(() => setLoaded(true), 700)
      return () => window.clearTimeout(timer)
    }, [])
    return (
      <MediaDetails
        {...args}
        detailsData={loaded ? args.detailsData : undefined}
        relationsData={loaded ? args.relationsData : undefined}
      />
    )
  },
  play: async ({ canvas, userEvent }) => {
    await canvas.findByRole(
      'button',
      { name: 'Maya Laurent' },
      { timeout: 2500 },
    )
    await userEvent.click(canvas.getByRole('button', { name: 'Distribution' }))
    const cast = canvas.getByRole('region', { name: 'Distribution & équipe' })
    await waitFor(
      () =>
        expect(
          getComputedStyle(cast.querySelector('.detail-rail-entry')!).opacity,
        ).toBe('1'),
      { timeout: 2500 },
    )
  },
}
export const ScrollTracking: Story = {
  ...Complete,
  name: 'Navigation synchronisée avec le défilement',
  play: async ({ canvas, userEvent }) => {
    const dialog = canvas.getByRole('dialog')
    const nav = canvas.getByRole('navigation', { name: 'Sections de la fiche' })
    await waitFor(() => expect(dialog).toHaveAttribute('data-phase', 'open'))
    const sections = [
      ['detail-scenes', 'Scènes'],
      ['detail-cast', 'Distribution'],
      ['detail-related', 'À découvrir'],
      ['detail-reviews', 'Avis'],
      ['detail-providers', 'Disponibilités'],
      ['detail-cast', 'Distribution'],
      ['detail-scenes', 'Scènes'],
    ]
    for (const [id, name] of sections) {
      dialog
        .querySelector('#' + id)!
        .scrollIntoView({ behavior: 'instant', block: 'start' })
      await waitFor(() =>
        expect(within(nav).getByRole('button', { name })).toHaveAttribute(
          'aria-current',
          'location',
        ),
      )
      await expect(
        nav.querySelectorAll('[aria-current="location"]'),
      ).toHaveLength(1)
    }
    dialog.scrollTo({ top: 0, behavior: 'instant' })
    await waitFor(() =>
      expect(
        within(nav).getByRole('button', { name: 'Présentation' }),
      ).toHaveAttribute('aria-current', 'location'),
    )
    const related = within(nav).getByRole('button', { name: 'À découvrir' })
    const section = dialog.querySelector<HTMLElement>('#detail-related')!
    const before = dialog.scrollTop
    const pageTop = window.scrollY
    const positions: number[] = []
    const record = () => positions.push(dialog.scrollTop)
    dialog.addEventListener('scroll', record)
    try {
      await userEvent.click(related)
      await waitFor(
        () => {
          const inset = parseFloat(getComputedStyle(dialog).scrollPaddingTop)
          const offset =
            section.getBoundingClientRect().top -
            dialog.getBoundingClientRect().top -
            dialog.clientTop -
            inset
          expect(Math.abs(offset)).toBeLessThan(2)
        },
        { timeout: 3000 },
      )
      await expect(related).toHaveAttribute('aria-current', 'location')
      await expect(related).toHaveFocus()
      await expect(window.scrollY).toBe(pageTop)
      if (getComputedStyle(dialog).scrollBehavior === 'smooth')
        await expect(
          positions.some((y) => y > before + 1 && y < dialog.scrollTop - 1),
        ).toBe(true)
    } finally {
      dialog.removeEventListener('scroll', record)
    }
    dialog.scrollTo({ top: dialog.scrollHeight, behavior: 'instant' })
    await waitFor(() =>
      expect(
        within(nav).getByRole('button', { name: 'Disponibilités' }),
      ).toHaveAttribute('aria-current', 'location'),
    )
    dialog.scrollTo({ top: 0, behavior: 'instant' })
    await waitFor(() =>
      expect(
        within(nav).getByRole('button', { name: 'Présentation' }),
      ).toHaveAttribute('aria-current', 'location'),
    )
  },
}
export const RichMetadata: Story = {
  name: 'Qualité, langues et édition',
  args: {
    item: {
      ...homeItems[0],
      quality: '4K',
      audioLanguages: ['fr', 'en'],
      subtitleLanguages: ['fr', 'zh'],
      editions: ['Version longue'],
      criticRating: 94,
      watched: true,
    },
  },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByText('4K')).toBeVisible())
    await expect(canvas.getByText('Version longue')).toBeVisible()
    await expect(canvas.getByText('Déjà vu')).toBeVisible()
    await expect(
      canvas.getByLabelText('Langues audio\u00A0: français et anglais', {
        normalizer: (value) => value,
      }),
    ).toBeVisible()
    await expect(
      canvas.getByLabelText('Sous-titres\u00A0: français et chinois', {
        normalizer: (value) => value,
      }),
    ).toBeVisible()
  },
}
export const Series: Story = {
  name: 'Série — saisons, épisodes et lecture',
  args: {
    item: {
      ...homeItems[0],
      id: 'series-horizon',
      title: 'Horizon Nord',
      kind: 'Série',
    },
    detailsData: {
      ...detailedMovie,
      item: {
        ...homeItems[0],
        id: 'series-horizon',
        title: 'Horizon Nord',
        kind: 'Série',
      },
      chapters: [],
      seasons: [
        { id: 's1', name: 'Saison 1', seasonNumber: 1, played: false },
        { id: 's2', name: 'Saison 2', seasonNumber: 2, played: false },
      ],
      episodes: [
        {
          id: 'ep-1',
          name: 'L’Aube',
          seasonId: 's1',
          seasonNumber: 1,
          episodeNumber: 1,
          overview: 'Premier épisode de la saison.',
          runtimeMinutes: 45,
          progress: 0.4,
          playbackPosition: 1080,
          played: false,
          image: homeItems[0].backdrop,
          subtitleStreams: [
            { index: 1, language: 'fr', title: 'Français', external: false },
          ],
          item: {
            ...homeItems[0],
            id: 'ep-1',
            kind: 'Épisode',
            episode: 'S1 · E1 · L’Aube',
            progress: 0.4,
            playbackPosition: 1080,
          },
        },
        {
          id: 'ep-2',
          name: 'Brume',
          seasonId: 's2',
          seasonNumber: 2,
          episodeNumber: 1,
          overview: 'Ouverture de la saison 2.',
          runtimeMinutes: 50,
          progress: 0,
          playbackPosition: 0,
          played: false,
          image: homeItems[1].backdrop,
          subtitleStreams: [],
          item: {
            ...homeItems[1],
            id: 'ep-2',
            kind: 'Épisode',
            episode: 'S2 · E1 · Brume',
            progress: 0,
          },
        },
      ],
    },
    relationsData: detailedRelations,
    providersData: detailedProviders,
    reviewsData: detailedReviews,
    onPlay: fn(),
    onWatched: fn(async (_item, value) => value),
  },
  play: async ({ canvas, userEvent, args }) => {
    const dialog = canvas.getByRole('dialog')
    await waitFor(() => expect(dialog).toHaveAttribute('data-phase', 'open'))
    await waitFor(() => expect(canvas.getByText('1. L’Aube')).toBeVisible())
    await expect(canvas.getByRole('progressbar')).toHaveAttribute(
      'aria-valuenow',
      '40',
    )
    await userEvent.click(canvas.getByRole('tab', { name: 'Saison 2' }))
    await waitFor(() => expect(canvas.getByText('1. Brume')).toBeVisible())
    const episodesSection =
      dialog.querySelector<HTMLElement>('#detail-episodes')!
    await userEvent.click(
      within(episodesSection).getByRole('button', { name: 'Marquer comme vu' }),
    )
    await expect(args.onWatched).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'ep-2' }),
      true,
    )
  },
}
export const EmptySectionsOmitted: Story = {
  name: 'Onglets vides masqués',
  args: {
    item: { ...homeItems[0], kind: 'Film', genres: [] },
    detailsData: {
      item: { ...homeItems[0], kind: 'Film', genres: [] },
      tags: [],
      people: [],
      directors: [],
      writers: [],
      studios: [],
      links: [],
      chapters: [],
    },
    relationsData: { similar: [], collections: [], errors: [] },
    providersData: {
      status: 'unmatched',
      region: 'FR',
      regions: [],
      providers: [],
    },
    reviewsData: {
      items: [],
      own: null,
      total: 0,
      hasMore: false,
      external: 'ready',
    },
  },
  play: async ({ canvas }) => {
    const nav = canvas.getByRole('navigation', { name: 'Sections de la fiche' })
    const tabs = within(nav).getAllByRole('button')
    await expect(tabs).toHaveLength(1)
    await expect(tabs[0]).toHaveTextContent('Présentation')
  },
}
export const WithoutPoster: Story = {
  args: { item: { ...homeItems[0], poster: undefined } },
}
export const InProgress: Story = { args: { item: homeResume[0] } }
export const Close: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Fermer la fiche' }),
    )
    await waitFor(() => expect(args.onClose).toHaveBeenCalledOnce())
  },
}
export const Play: Story = {
  args: { onPlay: fn() },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Lire la série' }))
    await waitFor(() =>
      expect(args.onPlay).toHaveBeenCalledWith(args.item, true),
    )
  },
}
export const Resume: Story = {
  args: { item: homeResume[0], onPlay: fn() },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Reprendre' }))
    await waitFor(() =>
      expect(args.onPlay).toHaveBeenLastCalledWith(args.item, true),
    )
    await userEvent.click(
      canvas.getByRole('button', { name: 'Depuis le début' }),
    )
    await waitFor(() =>
      expect(args.onPlay).toHaveBeenLastCalledWith(args.item, false),
    )
  },
}
