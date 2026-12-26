import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createJellyfinApi } from '@hollyfilms/shared/jellyfin'
import { expect, fn, mocked, waitFor } from 'storybook/test'
import { PlaybackPlayer } from './PlaybackPlayer.tsx'
import { createPlaybackApi } from './playback/playback-api.ts'
import type { PlaybackApi } from './playback/playback-api.ts'
import {
  savePlaybackPreferences,
  subtitleYellow,
} from './playback/preferences.ts'
import { subtitlePreference } from './playback/subtitle-tracks.ts'
import previewVideo from './assets/hero-preview.webm?url'
import { homeItems } from './home-fixtures.ts'

function mockPlayback(
  resolve: PlaybackApi['resolve'],
  stream?: PlaybackApi['stream'],
) {
  mocked(createPlaybackApi).mockReturnValue({
    sdk: createJellyfinApi(
      new URL('/jellyfin', location.origin).href,
      'story-device',
      'story-token',
    ),
    resolve,
    stream,
    mediaUrl: (path: string) => {
      const cue = path.includes('/Subtitles/4/')
        ? 'Le signal est clair.'
        : 'The signal is clear.'
      return (
        'data:text/vtt;charset=utf-8,' +
        encodeURIComponent(`WEBVTT\n\n00:00:00.000 --> 00:01:00.000\n${cue}\n`)
      )
    },
    details: async () => ({}),
    segments: async () => [],
    queue: async () => [],
    start: async () => {},
    progress: async () => {},
    stop: async () => {},
    release: async () => {},
  } as unknown as PlaybackApi)
}

const meta = {
  title: 'HollyFilms/Lecture',
  component: PlaybackPlayer,
  args: {
    item: homeItems[1],
    session: { accessToken: 'story-token', deviceId: 'story-device' },
    userId: 'story-user',
    resume: true,
    onClose: fn(),
  },
  parameters: { layout: 'fullscreen' },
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
  beforeEach: () => mockPlayback(() => new Promise(() => {})),
} satisfies Meta<typeof PlaybackPlayer>

export default meta
type Story = StoryObj<typeof meta>

export const Loading: Story = {
  play: async ({ canvas, canvasElement, args, userEvent }) => {
    await waitFor(() =>
      expect(canvas.getByRole('status')).toHaveTextContent(
        'Ouverture du titre…',
      ),
    )
    await expect(canvasElement.querySelector('video')).toBeInTheDocument()
    await expect(canvasElement.querySelector('.player-projection')).toBeNull()
    const video = canvasElement.querySelector('video')!
    const back = canvas.getByRole('button', {
      name: 'Retour à la bibliothèque',
    })
    await userEvent.keyboard(' ')
    await expect(args.onClose).not.toHaveBeenCalled()
    await userEvent.tab()
    await expect(back).toHaveFocus()
    const muted = video.muted
    await userEvent.keyboard('m')
    await expect(video.muted).toBe(muted)
    video.focus()
    await userEvent.keyboard('m')
    await expect(video.muted).toBe(!muted)
    await userEvent.keyboard('m')
    await expect(video.muted).toBe(muted)
    await expect(
      getComputedStyle(canvas.getByRole('dialog')).outlineStyle,
    ).toBe('none')
    await expect(
      canvasElement.querySelector('.player-artwork-hero img'),
    ).toBeInTheDocument()
    await expect(canvasElement.querySelector('iframe')).not.toBeInTheDocument()
    back.focus()
    await userEvent.keyboard(' ')
    await expect(args.onClose).toHaveBeenCalledOnce()
  },
}

export const KeyboardPlayback: Story = {
  args: { initialPaused: true, resume: false },
  beforeEach: () =>
    mockPlayback(
      async (target) => target,
      async () => {
        const source = { Id: 'preview' }
        return {
          url: previewVideo,
          hls: false,
          method: 'DirectPlay',
          source,
          sources: [source],
          sessionId: 'story-session',
          offset: 0,
        }
      },
    ),
  play: async ({ canvas, canvasElement, args, userEvent }) => {
    const video = canvasElement.querySelector('video')!
    await waitFor(() =>
      expect(video.readyState).toBeGreaterThanOrEqual(
        HTMLMediaElement.HAVE_CURRENT_DATA,
      ),
    )
    await expect(video.paused).toBe(true)
    await expect(canvasElement.querySelector('.player-projection')).toBeNull()
    await userEvent.keyboard(' ')
    await waitFor(() => expect(video.paused).toBe(false))
    await userEvent.keyboard(' ')
    await expect(video.paused).toBe(true)
    await expect(args.onClose).not.toHaveBeenCalled()
    video.focus()
    await expect(video.matches(':focus-visible')).toBe(true)
    await expect(getComputedStyle(video).outlineStyle).toBe('solid')
    await userEvent.keyboard('?')
    const shortcuts = await canvas.findByRole('dialog', {
      name: 'Raccourcis clavier',
    })
    await waitFor(() => expect(shortcuts).toBeVisible())
    await waitFor(() => expect(shortcuts).toHaveFocus())
    await userEvent.keyboard('?')
    await waitFor(() => expect(shortcuts).not.toBeInTheDocument())
    await expect(video).toHaveFocus()
  },
}

export const SavedSubtitles: Story = {
  name: 'Sous-titres bilingues et styles mémorisés',
  args: {
    userId: 'storybook-saved-captions',
    initialPaused: true,
    resume: false,
  },
  beforeEach: ({ args }) => {
    const key = 'hollyfilms.playback.' + args.userId
    const previous = localStorage.getItem(key)
    savePlaybackPreferences(args.userId, {
      subtitleTracks: subtitlePreference(
        'previous-episode',
        { Index: 2, Language: 'fra' },
        { Index: 3, Language: 'eng' },
      ),
      subtitleStyles: {
        primary: { color: '#72f1ad', scale: 1, customized: true },
        secondary: { color: subtitleYellow, scale: 1.2, customized: true },
      },
    })
    mockPlayback(
      async (target) => target,
      async () => ({
        url: previewVideo,
        hls: false,
        method: 'DirectPlay',
        source: {
          Id: 'next-episode',
          MediaStreams: [
            { Type: 'Video', Index: 0 },
            { Type: 'Subtitle', Index: 2, Language: 'en', Codec: 'srt' },
            { Type: 'Subtitle', Index: 4, Language: 'fr', Codec: 'srt' },
          ],
        },
        sources: [],
        sessionId: 'story-session',
        offset: 0,
      }),
    )
    return () => {
      if (previous == null) localStorage.removeItem(key)
      else localStorage.setItem(key, previous)
    }
  },
  play: async ({ canvas }) => {
    const primary = await canvas.findByText('Le signal est clair.')
    const secondary = await canvas.findByText('The signal is clear.')
    await expect(primary).toHaveAttribute('data-subtitle-slot', 'primary')
    await expect(primary).toHaveStyle({ color: '#72f1ad' })
    await expect(secondary).toHaveAttribute('data-subtitle-slot', 'secondary')
    await expect(secondary).toHaveStyle({ color: subtitleYellow })
  },
}

export const Unavailable: Story = {
  beforeEach: () =>
    mockPlayback(async () => {
      throw new Error('Le serveur ne propose pas de flux compatible.')
    }),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'Le serveur ne propose pas de flux compatible.',
    )
  },
}
