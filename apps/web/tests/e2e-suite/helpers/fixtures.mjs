import { brotliDecompressSync } from 'node:zlib'

/**
 * Valid 120s 128x72 H.264 + AAC MP4 (+faststart) compressed with Brotli + Base64.
 * Decompresses to 21,461 bytes with seekable [0, 120] range support.
 */
export const MINIMAL_MP4_BR_BASE64 =
  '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'

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAADklEQVR4nGNQQAIMxHEAnDQGARXdLI0AAAAASUVORK5CYII='

const TINY_JPEG_BASE64 =
  '/9j/4AAQSkZJRgABAQAAAQABAAD/4gHYSUNDX1BST0ZJTEUAAQEAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADb/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAEAAQDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABQb/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCTgGk8/9k='

let cachedMp4Buffer = null
let cachedPngBuffer = null
let cachedJpegBuffer = null

export function getSampleMp4Buffer() {
  if (!cachedMp4Buffer) {
    cachedMp4Buffer = brotliDecompressSync(
      Buffer.from(MINIMAL_MP4_BR_BASE64, 'base64'),
    )
  }
  return cachedMp4Buffer
}

export function getTinyPngBuffer() {
  if (!cachedPngBuffer) {
    cachedPngBuffer = Buffer.from(TINY_PNG_BASE64, 'base64')
  }
  return cachedPngBuffer
}

export function getTinyJpegBuffer() {
  if (!cachedJpegBuffer) {
    cachedJpegBuffer = Buffer.from(TINY_JPEG_BASE64, 'base64')
  }
  return cachedJpegBuffer
}

function escapeXml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export function createSvgImage(
  label = 'HollyFilms',
  bgHex = '#132238',
  width = 320,
  height = 480,
) {
  const safeWidth = Math.max(16, Number(width) || 320)
  const safeHeight = Math.max(16, Number(height) || 480)
  const safeLabel = escapeXml(String(label).slice(0, 48))
  const fontSize = Math.max(12, Math.min(28, Math.round(safeWidth / 12)))
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${safeWidth}" height="${safeHeight}" viewBox="0 0 ${safeWidth} ${safeHeight}">`,
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${escapeXml(bgHex)}"/><stop offset="100%" stop-color="#080f1b"/></linearGradient></defs>`,
    `<rect width="${safeWidth}" height="${safeHeight}" fill="url(#g)"/>`,
    `<rect x="0" y="${safeHeight - 6}" width="${safeWidth}" height="6" fill="#4ade80"/>`,
    `<text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#f4f7fc" font-family="sans-serif" font-size="${fontSize}" font-weight="600">${safeLabel}</text>`,
    '</svg>',
  ].join('')
}

function padHex32(suffix) {
  const clean = String(suffix)
    .toLowerCase()
    .replace(/[^a-f0-9]/g, '0')
  return clean.padStart(32, '0').slice(-32)
}

const TICKS_PER_SECOND = 10_000_000

export const CANONICAL_OFFERS = {
  flatrate: 'flatrate',
  free: 'free',
  ads: 'ads',
  rent: 'rent',
  buy: 'buy',
}

export const LEGACY_OFFERS = {
  flatrate: 'Abonnement',
  free: 'Gratuit',
  ads: 'Avec publicité',
  rent: 'Location',
  buy: 'Achat',
}

function makeMediaStreams({
  videoWidth = 1920,
  videoHeight = 1080,
  bilingualSubs = true,
  withAssSub = false,
} = {}) {
  const streams = [
    {
      Index: 0,
      Type: 'Video',
      Codec: 'h264',
      Width: videoWidth,
      Height: videoHeight,
      BitRate: videoWidth >= 3800 ? 18_500_000 : 8_200_000,
      DisplayTitle: videoWidth >= 3800 ? '4K H264 SDR' : '1080p H264 SDR',
    },
    {
      Index: 1,
      Type: 'Audio',
      Codec: 'aac',
      Language: 'fra',
      Channels: 2,
      IsDefault: true,
      DisplayTitle: 'Français (AAC Stereo)',
    },
    {
      Index: 2,
      Type: 'Audio',
      Codec: 'aac',
      Language: 'eng',
      Channels: 2,
      IsDefault: false,
      DisplayTitle: 'English (AAC Stereo)',
    },
    {
      Index: 3,
      Type: 'Subtitle',
      Codec: 'vtt',
      Language: 'fra',
      IsDefault: true,
      IsExternal: false,
      DeliveryMethod: 'External',
      DisplayTitle: 'Français',
      Title: 'Français',
    },
  ]

  if (bilingualSubs) {
    streams.push(
      {
        Index: 4,
        Type: 'Subtitle',
        Codec: 'vtt',
        Language: 'eng',
        IsDefault: false,
        IsExternal: true,
        DeliveryMethod: 'External',
        DisplayTitle: 'English',
        Title: 'English',
      },
      {
        Index: 5,
        Type: 'Subtitle',
        Codec: 'vtt',
        Language: 'zho',
        IsDefault: false,
        IsExternal: true,
        DeliveryMethod: 'External',
        DisplayTitle: '中文 (简体)',
        Title: '中文 (简体)',
      },
    )
  }

  if (withAssSub) {
    streams.push({
      Index: 6,
      Type: 'Subtitle',
      Codec: 'ass',
      Language: 'jpn',
      IsDefault: false,
      IsExternal: true,
      DeliveryMethod: 'External',
      DisplayTitle: '日本語 (ASS)',
      Title: '日本語 (ASS)',
    })
  }

  return streams
}

function makeMovieDto({
  id,
  name,
  year,
  overview,
  genres,
  rating,
  criticRating,
  minutes,
  runtimeSeconds,
  width = 1920,
  height = 1080,
  played = false,
  favorite = false,
  playbackPositionSeconds = 0,
  tmdbId,
  officialRating = '12',
  dateCreated,
  color = '#164b68',
  tags = ['HD'],
  chapters = [],
  people = [],
  studios = [],
  externalUrls = [],
  editions = false,
  trickplay = false,
  bilingualSubs = true,
}) {
  const ticks = (runtimeSeconds ?? minutes * 60) * TICKS_PER_SECOND
  const positionTicks = playbackPositionSeconds * TICKS_PER_SECOND
  const source1Id = padHex32(`${id.slice(0, 8)}0001`)
  const streams1 = makeMediaStreams({
    videoWidth: width,
    videoHeight: height,
    bilingualSubs,
  })
  const mediaSources = [
    {
      Id: source1Id,
      Name: `${name}.${year}.${height}p.WEB-DL`,
      Container: 'mp4',
      SupportsDirectPlay: true,
      SupportsDirectStream: true,
      SupportsTranscoding: true,
      RunTimeTicks: ticks,
      Bitrate: width >= 3800 ? 18_500_000 : 8_200_000,
      DefaultAudioStreamIndex: 1,
      DefaultSubtitleStreamIndex: 3,
      ETag: `etag-${source1Id.slice(0, 8)}`,
      MediaStreams: streams1,
    },
  ]

  if (editions) {
    const source2Id = padHex32(`${id.slice(0, 8)}0002`)
    mediaSources.push({
      Id: source2Id,
      Name: `${name}.${year}.{edition-Director’s cut}.1080p`,
      Container: 'mp4',
      SupportsDirectPlay: true,
      SupportsDirectStream: true,
      SupportsTranscoding: true,
      RunTimeTicks: ticks,
      Bitrate: 9_400_000,
      DefaultAudioStreamIndex: 1,
      DefaultSubtitleStreamIndex: 3,
      ETag: `etag-${source2Id.slice(0, 8)}`,
      MediaStreams: makeMediaStreams({
        videoWidth: 1920,
        videoHeight: 1080,
        bilingualSubs,
      }),
    })
  }

  const dto = {
    Id: id,
    Name: name,
    SortName: name.replace(/^(L’|Le |La |Les |Un |Une )/i, ''),
    Type: 'Movie',
    ProductionYear: year,
    DateCreated: dateCreated,
    Overview: overview,
    Genres: genres,
    CommunityRating: rating,
    CriticRating: criticRating,
    OfficialRating: officialRating,
    RunTimeTicks: ticks,
    ProviderIds: tmdbId ? { Tmdb: String(tmdbId) } : {},
    Tags: tags,
    Studios: studios,
    People: people,
    ExternalUrls: externalUrls,
    Chapters: chapters,
    MediaSources: mediaSources,
    MediaStreams: streams1,
    ImageTags: {
      Primary: `p-${id.slice(0, 6)}`,
      Thumb: `t-${id.slice(0, 6)}`,
      Logo: `l-${id.slice(0, 6)}`,
    },
    BackdropImageTags: [`b-${id.slice(0, 6)}`],
    UserData: {
      IsFavorite: favorite,
      Played: played,
      PlaybackPositionTicks: positionTicks,
      PlayedPercentage:
        ticks > 0 ? Math.round((positionTicks / ticks) * 100) : 0,
    },
    _color: color,
  }

  if (trickplay) {
    dto.Trickplay = {
      [source1Id]: {
        320: {
          Width: 320,
          Height: 180,
          Interval: 5000,
          TileWidth: 4,
          TileHeight: 3,
          ThumbnailCount: 12,
          Bandwidth: 120_000,
        },
      },
    }
  }

  return dto
}

export function createSeedState(options = {}) {
  const emptyNotifications = options.emptyNotifications === true
  const unreadCount = emptyNotifications
    ? 0
    : typeof options.unreadNotifications === 'number'
      ? Math.max(0, options.unreadNotifications)
      : 3
  const offerMode =
    options.providerOfferMode === 'legacy' ? 'legacy' : 'canonical'

  const memberUser = {
    id: padHex32('1'),
    username: 'membre',
    displayName: 'membre',
    password: 'Password123!',
    isAdministrator: false,
    disabled: false,
    hidden: false,
    canEdit: true,
    hasPassword: true,
    imageTag: 'avatar-member-1',
    registrationMethod: 'PASSWORD',
    setupPending: false,
    google: null,
    lastActivityAt: '2026-11-26T20:15:00.000Z',
    policy: {
      IsAdministrator: false,
      IsDisabled: false,
      IsHidden: false,
      EnableRemoteAccess: true,
      EnableUserPreferenceAccess: true,
      EnableRemoteControlOfOtherUsers: false,
      EnableSharedDeviceControl: true,
      EnableLiveTvAccess: false,
      EnableLiveTvManagement: false,
      EnableMediaPlayback: true,
      EnableAudioPlaybackTranscoding: true,
      EnableVideoPlaybackTranscoding: true,
      EnablePlaybackRemuxing: true,
      ForceRemoteSourceTranscoding: false,
      EnableContentDownloading: true,
      EnableContentDeletion: false,
      EnableCollectionManagement: false,
      EnableSubtitleManagement: true,
      EnableLyricManagement: true,
      EnablePublicSharing: false,
      EnableAllFolders: true,
      EnableAllChannels: true,
      EnableAllDevices: true,
      EnabledFolders: [],
      EnabledChannels: [],
      EnabledDevices: [],
      EnableContentDeletionFromFolders: [],
      BlockedTags: [],
      AllowedTags: [],
      BlockUnratedItems: [],
      AccessSchedules: [],
      MaxParentalRating: null,
      MaxParentalSubRating: null,
      LoginAttemptsBeforeLockout: -1,
      MaxActiveSessions: 0,
      RemoteClientBitrateLimit: 0,
      AuthenticationProviderId: 'default-auth',
      PasswordResetProviderId: 'default-reset',
      SyncPlayAccess: 'CreateAndJoinGroups',
    },
  }

  const adminUser = {
    id: padHex32('2'),
    username: 'admin',
    displayName: 'admin',
    password: 'AdminPass123!',
    isAdministrator: true,
    disabled: false,
    hidden: false,
    canEdit: true,
    hasPassword: true,
    imageTag: 'avatar-admin-2',
    registrationMethod: null,
    setupPending: false,
    google: null,
    lastActivityAt: '2026-11-26T21:30:00.000Z',
    policy: {
      ...memberUser.policy,
      IsAdministrator: true,
      EnableContentDeletion: true,
      EnableCollectionManagement: true,
    },
  }

  const disabledUser = {
    id: padHex32('3'),
    username: 'invite_desactive',
    displayName: 'invite_desactive',
    password: 'Disabled123!',
    isAdministrator: false,
    disabled: true,
    hidden: false,
    canEdit: true,
    hasPassword: true,
    imageTag: null,
    registrationMethod: 'PASSWORD',
    setupPending: false,
    google: null,
    lastActivityAt: '2026-10-12T11:00:00.000Z',
    policy: {
      ...memberUser.policy,
      IsDisabled: true,
    },
  }

  const supervisorUser = {
    id: padHex32('4'),
    username: 'superviseur',
    displayName: 'Superviseur',
    password: '',
    isAdministrator: true,
    disabled: false,
    hidden: false,
    canEdit: true,
    hasPassword: false,
    imageTag: null,
    registrationMethod: 'GOOGLE',
    setupPending: false,
    google: { email: 'superviseur@hollyfilms.test', picture: null },
    lastActivityAt: '2026-11-25T18:00:00.000Z',
    policy: {
      ...adminUser.policy,
    },
  }

  const pendingGoogleUser = {
    id: padHex32('5'),
    username: 'nouveau_google',
    displayName: 'Nouveau Google',
    password: '',
    isAdministrator: false,
    disabled: false,
    hidden: false,
    canEdit: false,
    hasPassword: false,
    imageTag: null,
    registrationMethod: 'GOOGLE',
    setupPending: true,
    google: { email: 'nouveau@hollyfilms.test', picture: null },
    lastActivityAt: null,
    policy: {
      ...memberUser.policy,
    },
  }

  const users = [
    memberUser,
    adminUser,
    disabledUser,
    supervisorUser,
    pendingGoogleUser,
  ]

  const sessions = {
    'token-member-0001': { userId: memberUser.id, deviceId: 'e2e-device-1' },
    'token-admin-0002': { userId: adminUser.id, deviceId: 'e2e-device-2' },
  }

  const views = [
    {
      Id: 'f0000000000000000000000000000001',
      Name: 'Films',
      Type: 'CollectionFolder',
      CollectionType: 'movies',
    },
    {
      Id: 'f0000000000000000000000000000002',
      Name: 'Séries',
      Type: 'CollectionFolder',
      CollectionType: 'tvshows',
    },
    {
      Id: 'f0000000000000000000000000000003',
      Name: 'Collections',
      Type: 'CollectionFolder',
      CollectionType: 'boxsets',
    },
  ]

  const signalId = '1'.repeat(32)
  const minimalFilmId = '2'.repeat(32)
  const signalTrailerId = '10000000000000000000000000000099'
  const horizonSeriesId = 'a'.repeat(32)
  const horizonTrailerId = 'a0000000000000000000000000000099'
  const emptySeriesId = 'b'.repeat(32)

  const signalMovie = makeMovieDto({
    id: signalId,
    name: 'Signal',
    year: 2024,
    overview:
      'Dans une station isolée de l’Atlantique Nord, une ingénieure capte une transmission impossible qui bouleverse le protocole.',
    genres: ['Science-Fiction', 'Thriller'],
    rating: 8.6,
    criticRating: 91,
    minutes: 128,
    runtimeSeconds: 120,
    width: 3840,
    height: 2160,
    played: false,
    favorite: true,
    playbackPositionSeconds: 30,
    tmdbId: 550001,
    officialRating: '12',
    dateCreated: '2026-11-26T18:00:00.000Z',
    color: '#1b4965',
    tags: ['4K', 'HDR', 'Dolby Atmos'],
    studios: [{ Name: 'Studio Lumière' }, { Name: 'Atlantique Films' }],
    externalUrls: [
      { Name: 'TMDB', Url: 'https://www.themoviedb.org/movie/550001' },
    ],
    people: [
      {
        Id: 'd0000000000000000000000000000001',
        Name: 'Claire Moreau',
        Role: 'Réalisatrice',
        Type: 'Director',
        PrimaryImageTag: 'dir-1',
      },
      {
        Id: 'd0000000000000000000000000000002',
        Name: 'Marc Laurent',
        Role: 'Scénariste',
        Type: 'Writer',
        PrimaryImageTag: 'wri-1',
      },
      {
        Id: 'd0000000000000000000000000000003',
        Name: 'Léa Bernard',
        Role: 'Camille Vance',
        Type: 'Actor',
        PrimaryImageTag: 'act-1',
      },
      {
        Id: 'd0000000000000000000000000000004',
        Name: 'Hugo Petit',
        Role: 'Commandant Rivière',
        Type: 'Actor',
        PrimaryImageTag: 'act-2',
      },
    ],
    chapters: [
      {
        Name: 'Ouverture',
        StartPositionTicks: 0,
        ImageTag: 'chap-0',
      },
      {
        Name: 'Le Signal',
        StartPositionTicks: 30 * TICKS_PER_SECOND,
        ImageTag: 'chap-1',
      },
      {
        Name: 'Confrontation',
        StartPositionTicks: 60 * TICKS_PER_SECOND,
        ImageTag: 'chap-2',
      },
      {
        Name: 'Épilogue',
        StartPositionTicks: 90 * TICKS_PER_SECOND,
        ImageTag: 'chap-3',
      },
    ],
    editions: true,
    trickplay: true,
  })

  const minimalMovie = makeMovieDto({
    id: minimalFilmId,
    name: 'Minimal Film',
    year: 2021,
    overview: 'Un récit épuré sans métadonnées complémentaires.',
    genres: ['Drame'],
    rating: 7.1,
    minutes: 95,
    runtimeSeconds: 120,
    width: 1920,
    height: 1080,
    played: false,
    favorite: false,
    playbackPositionSeconds: 0,
    tmdbId: undefined,
    officialRating: 'TP',
    dateCreated: '2026-11-25T12:00:00.000Z',
    color: '#2a3b4c',
    tags: [],
    chapters: [],
    people: [],
    studios: [],
    externalUrls: [],
    bilingualSubs: false,
  })

  const otherMovies = [
    makeMovieDto({
      id: '3'.repeat(32),
      name: 'L’Odyssée d’Hiver',
      year: 2022,
      overview: 'Une expédition polaire traverse des territoires inexplorés.',
      genres: ['Science-Fiction', 'Aventure'],
      rating: 9.1,
      criticRating: 94,
      minutes: 165,
      width: 3840,
      height: 2160,
      played: false,
      favorite: true,
      tmdbId: 550003,
      dateCreated: '2026-11-24T12:00:00.000Z',
      color: '#1f3a5f',
      tags: ['4K'],
      trickplay: true,
    }),
    makeMovieDto({
      id: '4'.repeat(32),
      name: 'Nuit Blanche à Lyon',
      year: 2023,
      overview: 'Un inspecteur suit une piste nocturne à travers la ville.',
      genres: ['Thriller', 'Policier'],
      rating: 8.2,
      criticRating: 85,
      minutes: 88,
      width: 1920,
      height: 1080,
      played: true,
      favorite: false,
      tmdbId: 550004,
      dateCreated: '2026-11-23T12:00:00.000Z',
      color: '#32294d',
    }),
    makeMovieDto({
      id: '5'.repeat(32),
      name: 'Les Voiles du Sud',
      year: 1995,
      overview: 'Une traversée transatlantique met l’équipage à l’épreuve.',
      genres: ['Aventure', 'Drame'],
      rating: 7.9,
      criticRating: 82,
      minutes: 118,
      width: 1920,
      height: 1080,
      played: false,
      favorite: false,
      tmdbId: 550005,
      dateCreated: '2026-11-22T12:00:00.000Z',
      color: '#254d58',
    }),
    makeMovieDto({
      id: '6'.repeat(32),
      name: 'Chroniques de Verre',
      year: 2014,
      overview: 'Un monde suspendu renaît grâce à une jeune cartographe.',
      genres: ['Fantastique', 'Animation'],
      rating: 8.8,
      criticRating: 93,
      minutes: 82,
      width: 3840,
      height: 2160,
      played: true,
      favorite: true,
      tmdbId: 550006,
      dateCreated: '2026-11-21T12:00:00.000Z',
      color: '#3c4a6b',
      tags: ['4K'],
    }),
    makeMovieDto({
      id: '7'.repeat(32),
      name: 'Dernier Terminus',
      year: 1984,
      overview: 'Un train de nuit devient le théâtre d’une enquête serrée.',
      genres: ['Action', 'Thriller'],
      rating: 7.5,
      criticRating: 78,
      minutes: 105,
      width: 1920,
      height: 1080,
      played: false,
      favorite: false,
      tmdbId: 550007,
      dateCreated: '2026-11-20T12:00:00.000Z',
      color: '#4a3240',
    }),
    makeMovieDto({
      id: '8'.repeat(32),
      name: 'Comète 88',
      year: 2020,
      overview: 'Deux astronomes amateurs découvrent un astre imprévu.',
      genres: ['Comédie', 'Science-Fiction'],
      rating: 7.4,
      criticRating: 76,
      minutes: 96,
      width: 3840,
      height: 2160,
      played: false,
      favorite: false,
      tmdbId: 550008,
      dateCreated: '2026-11-19T12:00:00.000Z',
      color: '#214e4a',
      tags: ['4K'],
    }),
    makeMovieDto({
      id: '9'.repeat(32),
      name: 'Le Jardin d’Or',
      year: 2003,
      overview: 'Un conte animé autour d’un verger oublié au sommet des monts.',
      genres: ['Drame', 'Animation'],
      rating: 8.5,
      criticRating: 90,
      minutes: 155,
      width: 1920,
      height: 1080,
      played: true,
      favorite: false,
      tmdbId: 550009,
      dateCreated: '2026-11-18T12:00:00.000Z',
      color: '#2b4f3a',
    }),
    makeMovieDto({
      id: '00000000000000000000000000000010',
      name: 'Ligne d’Ombre',
      year: 2025,
      overview: 'Des archives oubliées révèlent un pacte vieux de trente ans.',
      genres: ['Crime', 'Mystère'],
      rating: 8.0,
      criticRating: 84,
      minutes: 130,
      width: 3840,
      height: 2160,
      played: false,
      favorite: false,
      tmdbId: 550010,
      dateCreated: '2026-11-17T12:00:00.000Z',
      color: '#1c2f4a',
      tags: ['4K'],
    }),
    makeMovieDto({
      id: '00000000000000000000000000000011',
      name: 'Écho Boréal',
      year: 2018,
      overview: 'Sous les aurores, une station acoustique écoute les abysses.',
      genres: ['Aventure', 'Science-Fiction'],
      rating: 8.3,
      criticRating: 88,
      minutes: 142,
      width: 3840,
      height: 2160,
      played: false,
      favorite: true,
      tmdbId: 550011,
      dateCreated: '2026-11-16T12:00:00.000Z',
      color: '#163c54',
      tags: ['4K'],
    }),
    makeMovieDto({
      id: '00000000000000000000000000000012',
      name: 'Atelier Minuit',
      year: 1998,
      overview: 'Une troupe prépare la première d’un théâtre de quartier.',
      genres: ['Comédie', 'Drame'],
      rating: 7.7,
      criticRating: 80,
      minutes: 86,
      width: 1920,
      height: 1080,
      played: true,
      favorite: false,
      tmdbId: 550012,
      dateCreated: '2026-11-15T12:00:00.000Z',
      color: '#3f2e56',
    }),
    makeMovieDto({
      id: '00000000000000000000000000000013',
      name: 'Soleil de Plomb',
      year: 1988,
      overview: 'Un convoi traverse le désert pour livrer des vivres isolés.',
      genres: ['Action', 'Aventure'],
      rating: 8.1,
      criticRating: 83,
      minutes: 156,
      width: 3840,
      height: 2160,
      played: false,
      favorite: false,
      tmdbId: 550013,
      dateCreated: '2026-11-14T12:00:00.000Z',
      color: '#5b3921',
      tags: ['4K'],
    }),
    makeMovieDto({
      id: '00000000000000000000000000000014',
      name: 'Reflets d’Octobre',
      year: 2019,
      overview:
        'Deux musiciens se retrouvent dix ans après leur premier concert.',
      genres: ['Drame', 'Romance'],
      rating: 7.8,
      criticRating: 81,
      minutes: 89,
      width: 1920,
      height: 1080,
      played: false,
      favorite: false,
      tmdbId: 550014,
      dateCreated: '2026-11-13T12:00:00.000Z',
      color: '#2c3d55',
    }),
    makeMovieDto({
      id: '00000000000000000000000000000015',
      name: 'Cité Solaire',
      year: 2021,
      overview: 'Une cité flottante cherche une nouvelle route commerciale.',
      genres: ['Animation', 'Fantastique'],
      rating: 8.4,
      criticRating: 89,
      minutes: 84,
      width: 3840,
      height: 2160,
      played: false,
      favorite: true,
      tmdbId: 550015,
      dateCreated: '2026-11-12T12:00:00.000Z',
      color: '#1b5563',
      tags: ['4K'],
    }),
    makeMovieDto({
      id: '00000000000000000000000000000016',
      name: 'Opération Verseau',
      year: 2016,
      overview: 'Une cellule de crise déjoue une panne coordonnée du réseau.',
      genres: ['Action', 'Thriller'],
      rating: 7.6,
      criticRating: 77,
      minutes: 114,
      width: 1920,
      height: 1080,
      played: false,
      favorite: false,
      tmdbId: 550016,
      dateCreated: '2026-11-11T12:00:00.000Z',
      color: '#28364a',
    }),
    makeMovieDto({
      id: '00000000000000000000000000000017',
      name: 'Mémoires de Brume',
      year: 2008,
      overview: 'Un archiviste reconstitue l’histoire d’un village côtier.',
      genres: ['Drame', 'Mystère'],
      rating: 8.7,
      criticRating: 91,
      minutes: 162,
      width: 3840,
      height: 2160,
      played: true,
      favorite: false,
      tmdbId: 550017,
      dateCreated: '2026-11-10T12:00:00.000Z',
      color: '#34495e',
      tags: ['4K'],
    }),
    makeMovieDto({
      id: '00000000000000000000000000000018',
      name: 'Les Étoiles d’Argile',
      year: 1992,
      overview:
        'Une famille d’artisans bâtit un observatoire au cœur du plateau.',
      genres: ['Drame', 'Aventure'],
      rating: 8.0,
      criticRating: 84,
      minutes: 124,
      width: 1920,
      height: 1080,
      played: false,
      favorite: false,
      tmdbId: 550018,
      dateCreated: '2026-11-09T12:00:00.000Z',
      color: '#4e3b31',
    }),
    makeMovieDto({
      id: '00000000000000000000000000000019',
      name: 'Passager K',
      year: 2024,
      overview: 'Un courrier ferroviaire découvre un colis sans destinataire.',
      genres: ['Thriller', 'Crime'],
      rating: 7.9,
      criticRating: 82,
      minutes: 90,
      width: 3840,
      height: 2160,
      played: false,
      favorite: false,
      tmdbId: 550019,
      dateCreated: '2026-11-08T12:00:00.000Z',
      color: '#2c2b3c',
      tags: ['4K'],
    }),
    makeMovieDto({
      id: '00000000000000000000000000000020',
      name: 'Nébuleuse 9',
      year: 2023,
      overview: 'Une sonde automatique rapporte un enregistrement inattendu.',
      genres: ['Science-Fiction', 'Mystère'],
      rating: 8.9,
      criticRating: 92,
      minutes: 158,
      width: 3840,
      height: 2160,
      played: false,
      favorite: true,
      tmdbId: 550020,
      dateCreated: '2026-11-07T12:00:00.000Z',
      color: '#142c44',
      tags: ['4K', 'HDR'],
    }),
    makeMovieDto({
      id: '00000000000000000000000000000021',
      name: 'Grand Hotel Azur',
      year: 2015,
      overview: 'Des voisins organisent un festival improvisé dans leur cour.',
      genres: ['Comédie'],
      rating: 7.3,
      criticRating: 75,
      minutes: 85,
      width: 1920,
      height: 1080,
      played: false,
      favorite: false,
      tmdbId: 550021,
      dateCreated: '2026-11-06T12:00:00.000Z',
      color: '#2a4d69',
    }),
    makeMovieDto({
      id: '00000000000000000000000000000022',
      name: 'L’Île de Quartz',
      year: 2017,
      overview: 'Des géologues explorent un atoll cristallin inconnu.',
      genres: ['Aventure', 'Fantastique'],
      rating: 8.2,
      criticRating: 86,
      minutes: 132,
      width: 3840,
      height: 2160,
      played: false,
      favorite: false,
      tmdbId: 550022,
      dateCreated: '2026-11-05T12:00:00.000Z',
      color: '#1e4a47',
      tags: ['4K'],
    }),
    makeMovieDto({
      id: '00000000000000000000000000000023',
      name: 'Vent Contraire',
      year: 1989,
      overview: 'Un pilote d’essai affronte une série de tempêtes hivernales.',
      genres: ['Action', 'Drame'],
      rating: 7.8,
      criticRating: 79,
      minutes: 112,
      width: 1920,
      height: 1080,
      played: true,
      favorite: false,
      tmdbId: 550023,
      dateCreated: '2026-11-04T12:00:00.000Z',
      color: '#3b3a4f',
    }),
    makeMovieDto({
      id: '00000000000000000000000000000024',
      name: 'Carnets de Papier',
      year: 2022,
      overview: 'Une illustratrice retrouve les esquisses d’un studio disparu.',
      genres: ['Animation', 'Comédie'],
      rating: 8.6,
      criticRating: 90,
      minutes: 88,
      width: 3840,
      height: 2160,
      played: false,
      favorite: false,
      tmdbId: 550024,
      dateCreated: '2026-11-03T12:00:00.000Z',
      color: '#40513b',
      tags: ['4K'],
    }),
  ]

  const movies = [signalMovie, minimalMovie, ...otherMovies]

  const horizonSeason1Id = 'a1000000000000000000000000000001'
  const horizonSeason2Id = 'a2000000000000000000000000000002'
  const emptySeason1Id = 'b1000000000000000000000000000001'

  function makeEpisode({
    id,
    seriesId,
    seriesName,
    seasonId,
    seasonNumber,
    episodeNumber,
    name,
    overview,
    played = false,
    playbackPositionSeconds = 0,
  }) {
    const sourceId = padHex32(`${id.slice(0, 8)}0001`)
    const ticks = 120 * TICKS_PER_SECOND
    const posTicks = playbackPositionSeconds * TICKS_PER_SECOND
    const streams = makeMediaStreams({
      videoWidth: 3840,
      videoHeight: 2160,
      bilingualSubs: true,
    })
    return {
      Id: id,
      Name: name,
      SortName: `${String(seasonNumber).padStart(2, '0')}-${String(episodeNumber).padStart(2, '0')}-${name}`,
      Type: 'Episode',
      SeriesId: seriesId,
      SeriesName: seriesName,
      SeasonId: seasonId,
      ParentIndexNumber: seasonNumber,
      IndexNumber: episodeNumber,
      ProductionYear: 2023,
      Overview: overview,
      RunTimeTicks: ticks,
      ImageTags: {
        Primary: `ep-${id.slice(0, 6)}`,
        Thumb: `ep-t-${id.slice(0, 6)}`,
      },
      SeriesPrimaryImageTag: `p-${seriesId.slice(0, 6)}`,
      ParentBackdropItemId: seriesId,
      ParentBackdropImageTags: [`b-${seriesId.slice(0, 6)}`],
      Chapters: [
        { Name: 'Prologue', StartPositionTicks: 0, ImageTag: 'ep-chap-0' },
        {
          Name: 'Développement',
          StartPositionTicks: 60 * TICKS_PER_SECOND,
          ImageTag: 'ep-chap-1',
        },
      ],
      MediaSources: [
        {
          Id: sourceId,
          Name: `${seriesName}.S0${seasonNumber}E0${episodeNumber}.2160p`,
          Container: 'mp4',
          SupportsDirectPlay: true,
          SupportsDirectStream: true,
          SupportsTranscoding: true,
          RunTimeTicks: ticks,
          Bitrate: 16_000_000,
          DefaultAudioStreamIndex: 1,
          DefaultSubtitleStreamIndex: 3,
          ETag: `etag-${sourceId.slice(0, 8)}`,
          MediaStreams: streams,
        },
      ],
      MediaStreams: streams,
      Trickplay: {
        [sourceId]: {
          320: {
            Width: 320,
            Height: 180,
            Interval: 5000,
            TileWidth: 4,
            TileHeight: 3,
            ThumbnailCount: 12,
          },
        },
      },
      UserData: {
        IsFavorite: false,
        Played: played,
        PlaybackPositionTicks: posTicks,
        PlayedPercentage: Math.round((posTicks / ticks) * 100),
      },
      _color: '#193b52',
    }
  }

  const horizonSeries = {
    Id: horizonSeriesId,
    Name: 'Horizon Nord',
    SortName: 'Horizon Nord',
    Type: 'Series',
    ProductionYear: 2023,
    DateCreated: '2026-11-26T10:00:00.000Z',
    Overview:
      'Aux abords du cercle polaire, une équipe scientifique enquête sur des anomalies magnétiques récurrentes.',
    Genres: ['Drame', 'Mystère', 'Science-Fiction'],
    CommunityRating: 8.9,
    CriticRating: 92,
    OfficialRating: '12',
    ProviderIds: { Tmdb: '660001' },
    Tags: ['4K', 'HDR'],
    Studios: [{ Name: 'Nordic Pictures' }],
    People: [
      {
        Id: 'd0000000000000000000000000000005',
        Name: 'Sébastien Girard',
        Role: 'Créateur',
        Type: 'Director',
        PrimaryImageTag: 'dir-2',
      },
      {
        Id: 'd0000000000000000000000000000003',
        Name: 'Léa Bernard',
        Role: 'Astrid Lind',
        Type: 'Actor',
        PrimaryImageTag: 'act-1',
      },
    ],
    ExternalUrls: [
      { Name: 'TMDB', Url: 'https://www.themoviedb.org/tv/660001' },
    ],
    ImageTags: {
      Primary: `p-${horizonSeriesId.slice(0, 6)}`,
      Thumb: `t-${horizonSeriesId.slice(0, 6)}`,
      Logo: `l-${horizonSeriesId.slice(0, 6)}`,
    },
    BackdropImageTags: [`b-${horizonSeriesId.slice(0, 6)}`],
    MediaSources: [
      {
        Id: padHex32(`${horizonSeriesId.slice(0, 8)}0001`),
        Name: 'Horizon.Nord.2160p',
        MediaStreams: makeMediaStreams({
          videoWidth: 3840,
          videoHeight: 2160,
          bilingualSubs: true,
        }),
      },
    ],
    UserData: {
      IsFavorite: true,
      Played: false,
      PlaybackPositionTicks: 0,
      UnplayedItemCount: 5,
    },
    _color: '#193b52',
  }

  const emptySeries = {
    Id: emptySeriesId,
    Name: 'Pilote Vide',
    SortName: 'Pilote Vide',
    Type: 'Series',
    ProductionYear: 2025,
    DateCreated: '2026-11-14T10:00:00.000Z',
    Overview: 'Série documentaire en cours d’importation sans épisode actif.',
    Genres: ['Documentaire'],
    CommunityRating: 7.2,
    OfficialRating: 'TP',
    ProviderIds: {},
    Tags: [],
    Studios: [],
    People: [],
    ExternalUrls: [],
    ImageTags: {
      Primary: `p-${emptySeriesId.slice(0, 6)}`,
      Thumb: `t-${emptySeriesId.slice(0, 6)}`,
    },
    BackdropImageTags: [`b-${emptySeriesId.slice(0, 6)}`],
    UserData: {
      IsFavorite: false,
      Played: false,
      PlaybackPositionTicks: 0,
      UnplayedItemCount: 0,
    },
    _color: '#2c3e50',
  }

  const extraSeriesSpecs = [
    {
      id: 'c'.repeat(32),
      name: 'Les Sentinelles',
      year: 2024,
      dateCreated: '2026-11-24T10:00:00.000Z',
      overview:
        'Des gardiens côtiers veillent sur une réserve maritime sensible.',
      genres: ['Drame', 'Aventure'],
      rating: 8.4,
      tmdbId: '660002',
      color: '#1b3b4b',
    },
    {
      id: 'd'.repeat(32),
      name: 'Code Meridian',
      year: 2022,
      dateCreated: '2026-11-22T10:00:00.000Z',
      overview:
        'Un réseau de câbles sous-marins fait face à une intrusion ciblée.',
      genres: ['Thriller', 'Science-Fiction'],
      rating: 8.5,
      tmdbId: '660003',
      color: '#203354',
    },
    {
      id: 'e'.repeat(32),
      name: 'Quartier Libre',
      year: 2021,
      dateCreated: '2026-11-20T10:00:00.000Z',
      overview: 'Chronique chorale d’une radio associative nocturne.',
      genres: ['Comédie', 'Drame'],
      rating: 8.0,
      tmdbId: '660004',
      color: '#3c2f4f',
    },
    {
      id: 'f'.repeat(32),
      name: 'Atlas Céleste',
      year: 2023,
      dateCreated: '2026-11-18T10:00:00.000Z',
      overview: 'Des cartographes tracent les routes aériennes de demain.',
      genres: ['Animation', 'Fantastique'],
      rating: 8.7,
      tmdbId: '660005',
      color: '#1d4d4f',
    },
  ]

  const extraSeries = extraSeriesSpecs.map((spec) => ({
    Id: spec.id,
    Name: spec.name,
    SortName: spec.name,
    Type: 'Series',
    ProductionYear: spec.year,
    DateCreated: spec.dateCreated,
    Overview: spec.overview,
    Genres: spec.genres,
    CommunityRating: spec.rating,
    OfficialRating: '12',
    ProviderIds: { Tmdb: spec.tmdbId },
    Tags: ['4K'],
    Studios: [{ Name: 'Atelier Nord' }],
    People: [],
    ExternalUrls: [
      { Name: 'TMDB', Url: `https://www.themoviedb.org/tv/${spec.tmdbId}` },
    ],
    ImageTags: {
      Primary: `p-${spec.id.slice(0, 6)}`,
      Thumb: `t-${spec.id.slice(0, 6)}`,
      Logo: `l-${spec.id.slice(0, 6)}`,
    },
    BackdropImageTags: [`b-${spec.id.slice(0, 6)}`],
    MediaSources: [
      {
        Id: padHex32(`${spec.id.slice(0, 8)}0001`),
        Name: `${spec.name.replace(/\s+/g, '.')}.2160p`,
        MediaStreams: makeMediaStreams({
          videoWidth: 3840,
          videoHeight: 2160,
          bilingualSubs: true,
        }),
      },
    ],
    UserData: {
      IsFavorite: false,
      Played: false,
      PlaybackPositionTicks: 0,
      UnplayedItemCount: 2,
    },
    _color: spec.color,
  }))

  const series = [horizonSeries, emptySeries, ...extraSeries]

  const seasonsBySeries = {
    [horizonSeriesId]: [
      {
        Id: horizonSeason1Id,
        Name: 'Saison 1',
        Type: 'Season',
        SeriesId: horizonSeriesId,
        SeriesName: 'Horizon Nord',
        IndexNumber: 1,
        ImageTags: { Primary: 's1-tag' },
        UserData: { Played: false, UnplayedItemCount: 2 },
      },
      {
        Id: horizonSeason2Id,
        Name: 'Saison 2',
        Type: 'Season',
        SeriesId: horizonSeriesId,
        SeriesName: 'Horizon Nord',
        IndexNumber: 2,
        ImageTags: { Primary: 's2-tag' },
        UserData: { Played: false, UnplayedItemCount: 3 },
      },
    ],
    [emptySeriesId]: [
      {
        Id: emptySeason1Id,
        Name: 'Saison 1',
        Type: 'Season',
        SeriesId: emptySeriesId,
        SeriesName: 'Pilote Vide',
        IndexNumber: 1,
        ImageTags: { Primary: 'empty-s1-tag' },
        UserData: { Played: false, UnplayedItemCount: 0 },
      },
    ],
  }

  const episodesBySeries = {
    [horizonSeriesId]: [
      makeEpisode({
        id: 'a1010000000000000000000000000001',
        seriesId: horizonSeriesId,
        seriesName: 'Horizon Nord',
        seasonId: horizonSeason1Id,
        seasonNumber: 1,
        episodeNumber: 1,
        name: 'L’Aube',
        overview: 'Un relevé anormal déclenche l’évacuation du poste avancé.',
        played: false,
        playbackPositionSeconds: 40,
      }),
      makeEpisode({
        id: 'a1010000000000000000000000000002',
        seriesId: horizonSeriesId,
        seriesName: 'Horizon Nord',
        seasonId: horizonSeason1Id,
        seasonNumber: 1,
        episodeNumber: 2,
        name: 'La Faille',
        overview: 'Les chercheurs découvrent une cavité sous la banquise.',
        played: true,
        playbackPositionSeconds: 0,
      }),
      makeEpisode({
        id: 'a1010000000000000000000000000003',
        seriesId: horizonSeriesId,
        seriesName: 'Horizon Nord',
        seasonId: horizonSeason1Id,
        seasonNumber: 1,
        episodeNumber: 3,
        name: 'Le Retour',
        overview: 'La liaison satellite revient juste avant la tempête.',
        played: false,
        playbackPositionSeconds: 0,
      }),
      makeEpisode({
        id: 'a2010000000000000000000000000001',
        seriesId: horizonSeriesId,
        seriesName: 'Horizon Nord',
        seasonId: horizonSeason2Id,
        seasonNumber: 2,
        episodeNumber: 1,
        name: 'Brume',
        overview: 'Une nouvelle équipe rejoint la station après l’hiver.',
        played: false,
        playbackPositionSeconds: 0,
      }),
      makeEpisode({
        id: 'a2010000000000000000000000000002',
        seriesId: horizonSeriesId,
        seriesName: 'Horizon Nord',
        seasonId: horizonSeason2Id,
        seasonNumber: 2,
        episodeNumber: 2,
        name: 'Cap Nord',
        overview: 'Le navire brise-glace retrouve les balises perdues.',
        played: false,
        playbackPositionSeconds: 0,
      }),
      makeEpisode({
        id: 'a2010000000000000000000000000003',
        seriesId: horizonSeriesId,
        seriesName: 'Horizon Nord',
        seasonId: horizonSeason2Id,
        seasonNumber: 2,
        episodeNumber: 3,
        name: 'Résolution',
        overview: 'Les données de l’expédition livrent enfin leur sens.',
        played: false,
        playbackPositionSeconds: 0,
      }),
    ],
    [emptySeriesId]: [],
  }

  for (const spec of extraSeriesSpecs) {
    const prefix = spec.id[0]
    const s1Id = `${prefix}1000000000000000000000000000001`
    seasonsBySeries[spec.id] = [
      {
        Id: s1Id,
        Name: 'Saison 1',
        Type: 'Season',
        SeriesId: spec.id,
        SeriesName: spec.name,
        IndexNumber: 1,
        ImageTags: { Primary: `${prefix}-s1-tag` },
        UserData: { Played: false, UnplayedItemCount: 2 },
      },
    ]
    episodesBySeries[spec.id] = [
      makeEpisode({
        id: `${prefix}1010000000000000000000000000001`,
        seriesId: spec.id,
        seriesName: spec.name,
        seasonId: s1Id,
        seasonNumber: 1,
        episodeNumber: 1,
        name: 'Ouverture',
        overview: `Premier épisode de ${spec.name}.`,
      }),
      makeEpisode({
        id: `${prefix}1010000000000000000000000000002`,
        seriesId: spec.id,
        seriesName: spec.name,
        seasonId: s1Id,
        seasonNumber: 1,
        episodeNumber: 2,
        name: 'Traversée',
        overview: `Deuxième épisode de ${spec.name}.`,
      }),
    ]
  }

  const collections = [
    {
      Id: 'c1000000000000000000000000000001',
      Name: 'Trilogie Signal',
      SortName: 'Trilogie Signal',
      Type: 'BoxSet',
      ChildCount: 2,
      Overview: 'Les grands récits de science-fiction atmosphérique.',
      ImageTags: {
        Primary: 'col-1-p',
        Thumb: 'col-1-t',
        Logo: 'col-1-l',
      },
      BackdropImageTags: ['col-1-b'],
      UserData: { IsFavorite: false, Played: false },
      _color: '#1b4965',
      _itemIds: [signalId, '3'.repeat(32)],
    },
    {
      Id: 'c2000000000000000000000000000002',
      Name: 'Anthologie Nordique',
      SortName: 'Anthologie Nordique',
      Type: 'BoxSet',
      ChildCount: 2,
      Overview: 'Enquêtes et mystères sous hautes latitudes.',
      ImageTags: {
        Primary: 'col-2-p',
        Thumb: 'col-2-t',
        Logo: 'col-2-l',
      },
      BackdropImageTags: ['col-2-b'],
      UserData: { IsFavorite: false, Played: false },
      _color: '#1f3a5f',
      _itemIds: [horizonSeriesId, '4'.repeat(32)],
    },
  ]

  const trailersByItem = {
    [signalId]: [
      {
        Id: signalTrailerId,
        Name: 'Signal — Bande-annonce',
        Type: 'Trailer',
        RunTimeTicks: 120 * TICKS_PER_SECOND,
        MediaStreams: makeMediaStreams({ bilingualSubs: false }),
        MediaSources: [
          {
            Id: signalTrailerId,
            Container: 'mp4',
            SupportsDirectPlay: true,
            SupportsDirectStream: true,
            SupportsTranscoding: true,
            RunTimeTicks: 120 * TICKS_PER_SECOND,
            MediaStreams: makeMediaStreams({ bilingualSubs: false }),
          },
        ],
      },
    ],
    [horizonSeriesId]: [
      {
        Id: horizonTrailerId,
        Name: 'Horizon Nord — Bande-annonce',
        Type: 'Trailer',
        RunTimeTicks: 120 * TICKS_PER_SECOND,
        MediaStreams: makeMediaStreams({ bilingualSubs: false }),
        MediaSources: [
          {
            Id: horizonTrailerId,
            Container: 'mp4',
            SupportsDirectPlay: true,
            SupportsDirectStream: true,
            SupportsTranscoding: true,
            RunTimeTicks: 120 * TICKS_PER_SECOND,
            MediaStreams: makeMediaStreams({ bilingualSubs: false }),
          },
        ],
      },
    ],
  }

  const segmentsByItem = {
    [signalId]: [
      {
        Id: 'seg-signal-intro',
        ItemId: signalId,
        Type: 'Intro',
        StartTicks: 5 * TICKS_PER_SECOND,
        EndTicks: 20 * TICKS_PER_SECOND,
      },
      {
        Id: 'seg-signal-outro',
        ItemId: signalId,
        Type: 'Outro',
        StartTicks: 100 * TICKS_PER_SECOND,
        EndTicks: 118 * TICKS_PER_SECOND,
      },
    ],
    a1010000000000000000000000000001: [
      {
        Id: 'seg-ep1-intro',
        ItemId: 'a1010000000000000000000000000001',
        Type: 'Intro',
        StartTicks: 4 * TICKS_PER_SECOND,
        EndTicks: 18 * TICKS_PER_SECOND,
      },
      {
        Id: 'seg-ep1-outro',
        ItemId: 'a1010000000000000000000000000001',
        Type: 'Outro',
        StartTicks: 102 * TICKS_PER_SECOND,
        EndTicks: 118 * TICKS_PER_SECOND,
      },
    ],
  }

  const defaultProviderList = [
    {
      id: 8,
      name: 'Netflix',
      offers: [CANONICAL_OFFERS.flatrate],
    },
    {
      id: 119,
      name: 'Amazon Prime Video',
      offers: [CANONICAL_OFFERS.flatrate, CANONICAL_OFFERS.rent],
    },
    {
      id: 3,
      name: 'Google Play Movies',
      offers: [CANONICAL_OFFERS.rent, CANONICAL_OFFERS.buy],
    },
    {
      id: 192,
      name: 'France TV',
      offers: [CANONICAL_OFFERS.free, CANONICAL_OFFERS.ads],
    },
  ]

  const providerCountries = [
    'FR',
    'US',
    'CA',
    'GB',
    'DE',
    'JP',
    'CN',
    'BR',
    'ES',
    'IT',
    'CH',
    'BE',
  ]

  const providersByItem = {
    [signalId]: {
      status: 'ready',
      regions: providerCountries,
      url: 'https://www.themoviedb.org/movie/550001/watch',
      byRegion: Object.fromEntries(
        providerCountries.map((region) => [
          region,
          region === 'IT' ? [] : defaultProviderList,
        ]),
      ),
    },
    [minimalFilmId]: {
      status: 'unmatched',
      regions: providerCountries,
      byRegion: {},
    },
    [horizonSeriesId]: {
      status: 'ready',
      regions: providerCountries,
      url: 'https://www.themoviedb.org/tv/660001/watch',
      byRegion: Object.fromEntries(
        providerCountries.map((region) => [region, defaultProviderList]),
      ),
    },
  }

  const longReviewText =
    'Une réalisation d’une précision remarquable\u00A0: la mise en scène prend le temps d’installer chaque silence et chaque fréquence radio avant de faire basculer le récit. '.repeat(
      4,
    )

  const reviewsByItem = {
    [signalId]: {
      own: {
        id: 'rev-own-1',
        author: 'membre',
        content: 'Tension maîtrisée du début à la fin, superbe bande-son.',
        rating: 9,
        date: '2026-11-20T20:00:00.000Z',
        source: 'HollyFilms',
        own: true,
      },
      items: [
        {
          id: 'rev-hf-1',
          author: 'admin',
          content:
            'Un thriller sonore brillant avec une photographie glaciale.',
          rating: 8.5,
          date: '2026-11-18T18:30:00.000Z',
          source: 'HollyFilms',
        },
        {
          id: 'rev-tmdb-1',
          author: 'CinéCritique',
          content: longReviewText,
          rating: 9,
          date: '2026-10-02T14:00:00.000Z',
          source: 'TMDB',
          url: 'https://www.themoviedb.org/review/tmdb-1',
        },
        {
          id: 'rev-tmdb-2',
          author: 'FilmJournal',
          content: 'Solide huis clos scientifique porté par Léa Bernard.',
          rating: 8,
          date: '2026-09-14T09:15:00.000Z',
          source: 'TMDB',
          url: 'https://www.themoviedb.org/review/tmdb-2',
        },
      ],
      external: 'ready',
    },
    [minimalFilmId]: {
      own: null,
      items: [],
      external: 'unmatched',
    },
    [horizonSeriesId]: {
      own: null,
      items: [
        {
          id: 'rev-ser-1',
          author: 'admin',
          content: 'Saison inaugurale très immersive.',
          rating: 9,
          date: '2026-11-12T17:00:00.000Z',
          source: 'HollyFilms',
        },
      ],
      external: 'ready',
    },
  }

  const localizations = {
    en: {
      [signalId]: {
        title: 'The Signal',
        overview:
          'At an isolated North Atlantic station, an engineer intercepts an impossible broadcast.',
      },
      ['3'.repeat(32)]: {
        title: 'Winter Odyssey',
        overview: 'A polar expedition crosses uncharted territory.',
      },
      [horizonSeriesId]: {
        title: 'North Horizon',
        overview:
          'Near the Arctic Circle, a research team investigates recurring magnetic anomalies.',
      },
    },
    'zh-Hans': {
      [signalId]: {
        title: '信号',
        overview: '在北大西洋一座孤立监测站，工程师截获了一段不可思议的信号。',
      },
      ['3'.repeat(32)]: {
        title: '寒冬奥德赛',
        overview: '一支极地探险队穿越未知冰原。',
      },
      [horizonSeriesId]: {
        title: '北方地平线',
        overview: '在北极圈附近，科研小组调查反复出现的地磁异常。',
      },
    },
  }

  const discoveryCatalog = [
    {
      id: 90101,
      type: 'movie',
      title: 'Solaris Nouvelle',
      overview: 'Une mission orbitale tente de décrypter un océan vivant.',
      year: '2025',
      rating: 8.4,
      mediaStatus: 1,
      requested: false,
    },
    {
      id: 90102,
      type: 'tv',
      title: 'Les Veilleurs du Fjord',
      overview: 'Une série nordique en quatre saisons autour d’un phare isolé.',
      year: '2024',
      rating: 8.7,
      mediaStatus: 1,
      requested: false,
      numberOfSeasons: 4,
      seasons: [
        { id: 1, seasonNumber: 1, name: 'Saison 1', episodeCount: 8 },
        { id: 2, seasonNumber: 2, name: 'Saison 2', episodeCount: 8 },
        { id: 3, seasonNumber: 3, name: 'Saison 3', episodeCount: 10 },
        { id: 4, seasonNumber: 4, name: 'Saison 4', episodeCount: 6 },
      ],
    },
    {
      id: 90103,
      type: 'movie',
      title: 'Signal',
      overview: 'Film déjà disponible dans la médiathèque.',
      year: '2024',
      rating: 8.6,
      mediaStatus: 5,
      requested: true,
      requestId: 505,
    },
    {
      id: 90104,
      type: 'tv',
      title: 'Station Boréale',
      overview: 'Deux saisons de suspense scientifique.',
      year: '2023',
      rating: 8.1,
      mediaStatus: 2,
      requested: true,
      requestId: 501,
      numberOfSeasons: 2,
      seasons: [
        { id: 1, seasonNumber: 1, name: 'Saison 1', episodeCount: 10 },
        { id: 2, seasonNumber: 2, name: 'Saison 2', episodeCount: 10 },
      ],
    },
  ]

  const mediaRequests = [
    {
      id: 501,
      title: discoveryCatalog[3],
      status: 1, // pending
      createdAt: '2026-11-26T18:00:00.000Z',
      updatedAt: '2026-11-26T18:00:00.000Z',
      is4k: false,
      seasons: [1, 2],
      downloads: [],
      admin: {
        requestedBy: 'membre',
        serverId: 1,
        profileId: 4,
        profileName: 'HD-1080p',
        rootFolder: '/media/series',
      },
    },
    {
      id: 502,
      title: {
        id: 90202,
        type: 'movie',
        title: 'Archive Zéro',
        overview: 'Un film approuvé en cours de préparation.',
        year: '2025',
        rating: 7.9,
        mediaStatus: 3,
        requested: true,
        requestId: 502,
      },
      status: 2, // approved / processing
      createdAt: '2026-11-25T16:00:00.000Z',
      updatedAt: '2026-11-25T16:30:00.000Z',
      is4k: true,
      seasons: [],
      downloads: [
        {
          progress: 64,
          status: 'downloading',
          remaining: '12m',
          title: 'Archive.Zero.2025.2160p.mkv',
        },
      ],
      admin: {
        requestedBy: 'membre',
        modifiedBy: 'admin',
        serverId: 1,
        profileId: 6,
        profileName: 'Ultra-HD',
        rootFolder: '/media/movies',
      },
    },
    {
      id: 503,
      title: {
        id: 90203,
        type: 'movie',
        title: 'Mirage Industriel',
        overview: 'Demande refusée car hors catalogue.',
        year: '2020',
        rating: 6.5,
        mediaStatus: 1,
        requested: true,
        requestId: 503,
      },
      status: 3, // declined
      createdAt: '2026-11-24T10:00:00.000Z',
      updatedAt: '2026-11-24T12:00:00.000Z',
      is4k: false,
      seasons: [],
      downloads: [],
      admin: {
        requestedBy: 'membre',
        modifiedBy: 'admin',
      },
    },
    {
      id: 504,
      title: {
        id: 90204,
        type: 'tv',
        title: 'Protocole Est',
        overview: 'Demande en erreur de téléchargement.',
        year: '2022',
        rating: 7.3,
        mediaStatus: 1,
        requested: true,
        requestId: 504,
      },
      status: 4, // failed
      createdAt: '2026-11-23T09:00:00.000Z',
      updatedAt: '2026-11-23T09:15:00.000Z',
      is4k: false,
      seasons: [1],
      downloads: [],
      admin: {
        requestedBy: 'membre',
      },
    },
    {
      id: 505,
      title: discoveryCatalog[2],
      status: 5, // available
      createdAt: '2026-11-20T14:00:00.000Z',
      updatedAt: '2026-11-21T08:00:00.000Z',
      is4k: true,
      seasons: [],
      downloads: [],
      admin: {
        requestedBy: 'membre',
        modifiedBy: 'admin',
      },
    },
  ]

  const subtitleRequests = [
    {
      id: 'subreq-0001-0000-0000-000000000001',
      itemId: signalId,
      sourceId: signalMovie.MediaSources[0].Id,
      itemName: 'Signal',
      sourceName: signalMovie.MediaSources[0].Name,
      language: 'spa',
      status: 'PENDING',
      createdAt: '2026-11-26T17:00:00.000Z',
      requester: 'membre',
    },
    {
      id: 'subreq-0002-0000-0000-000000000002',
      itemId: horizonSeriesId,
      sourceId: padHex32(`${horizonSeriesId.slice(0, 8)}0001`),
      itemName: 'Horizon Nord',
      sourceName: 'Horizon.Nord.2160p',
      language: 'fra',
      status: 'DOWNLOADED',
      createdAt: '2026-11-22T14:00:00.000Z',
      decidedAt: '2026-11-22T14:15:00.000Z',
      requester: 'membre',
      decidedBy: 'admin',
    },
  ]

  const subtitleCandidates = [
    {
      id: 'cand-1',
      name: 'Signal.2024.2160p.FR.srt',
      provider: 'OpenSubtitles',
      language: 'fra',
      format: 'srt',
      author: 'SubTeamFR',
      rating: 9.4,
      downloads: 1280,
      hashMatch: true,
      forced: false,
      hearingImpaired: false,
      machineTranslated: false,
    },
    {
      id: 'cand-2',
      name: 'Signal.2024.ES.srt',
      provider: 'Podnapisi',
      language: 'spa',
      format: 'srt',
      author: 'SubES',
      rating: 8.6,
      downloads: 420,
      hashMatch: false,
      forced: false,
      hearingImpaired: false,
      machineTranslated: false,
    },
  ]

  const notifications = []
  for (let i = 0; i < unreadCount; i++) {
    const num = String(i + 1).padStart(4, '0')
    notifications.push({
      id: `10000000-0000-4000-8000-00000000${num}`,
      title: i % 2 === 0 ? 'Signal disponible' : 'Sous-titres ajoutés',
      body:
        i % 2 === 0
          ? 'Votre demande pour Signal est maintenant prête dans votre médiathèque.'
          : 'Les sous-titres français pour Horizon Nord ont été installés.',
      url: `/app?media=${signalId}`,
      createdAt: new Date(
        Date.UTC(2026, 10, 26, 20, 0, unreadCount - i),
      ).toISOString(),
      readAt: null,
    })
  }
  if (!emptyNotifications) {
    notifications.push(
      {
        id: '10000000-0000-4000-8000-000000009998',
        title: 'Bienvenue sur HollyFilms',
        body: 'Votre compte membre a été approuvé par un administrateur.',
        url: '/app',
        createdAt: '2026-11-20T10:00:00.000Z',
        readAt: '2026-11-20T11:00:00.000Z',
      },
      {
        id: '10000000-0000-4000-8000-000000009999',
        title: 'Demande refusée',
        body: 'Votre demande pour Mirage Industriel a été refusée.',
        url: '/requests',
        createdAt: '2026-11-19T10:00:00.000Z',
        readAt: '2026-11-19T12:00:00.000Z',
      },
    )
  }

  const registrations = [
    {
      id: '20000000-0000-4000-8000-000000000001',
      username: 'claire_attente',
      method: 'PASSWORD',
      status: 'PENDING',
      googleEmail: null,
      googleName: null,
      createdAt: '2026-11-26T19:00:00.000Z',
      decidedAt: null,
      decidedBy: null,
      lastError: null,
    },
    {
      id: '20000000-0000-4000-8000-000000000002',
      username: 'lucas_google',
      method: 'GOOGLE',
      status: 'PENDING',
      googleEmail: 'lucas@hollyfilms.test',
      googleName: 'Lucas Martin',
      createdAt: '2026-11-26T18:30:00.000Z',
      decidedAt: null,
      decidedBy: null,
      lastError: null,
    },
    {
      id: '20000000-0000-4000-8000-000000000003',
      username: 'membre',
      method: 'PASSWORD',
      status: 'ACTIVE',
      googleEmail: null,
      googleName: null,
      createdAt: '2026-11-01T10:00:00.000Z',
      decidedAt: '2026-11-01T10:05:00.000Z',
      decidedBy: 'admin',
      lastError: null,
    },
    {
      id: '20000000-0000-4000-8000-000000000004',
      username: 'compte_refuse',
      method: 'PASSWORD',
      status: 'REJECTED',
      googleEmail: null,
      googleName: null,
      createdAt: '2026-10-15T10:00:00.000Z',
      decidedAt: '2026-10-15T10:10:00.000Z',
      decidedBy: 'admin',
      lastError: null,
    },
  ]

  const vttFr = [
    'WEBVTT',
    '',
    '00:00:01.000 --> 00:00:08.000',
    'Signal capté sur la fréquence quatre.',
    '',
    '00:00:10.000 --> 00:00:20.000',
    'Tout l’équipage reste à son poste.',
    '',
    '00:00:30.000 --> 00:00:45.000',
    'Les données confirment la provenance.',
    '',
  ].join('\n')

  const vttEn = [
    'WEBVTT',
    '',
    '00:00:01.000 --> 00:00:08.000',
    'Signal captured on channel four.',
    '',
    '00:00:10.000 --> 00:00:20.000',
    'All crew members remain at stations.',
    '',
    '00:00:30.000 --> 00:00:45.000',
    'Telemetry confirms the origin.',
    '',
  ].join('\n')

  const vttZh = [
    'WEBVTT',
    '',
    '00:00:01.000 --> 00:00:08.000',
    '已在四号频段截获信号。',
    '',
    '00:00:10.000 --> 00:00:20.000',
    '全体人员留在各自岗位。',
    '',
    '00:00:30.000 --> 00:00:45.000',
    '遥测数据已确认来源。',
    '',
  ].join('\n')

  const lyrics = [
    { Text: 'Ouverture instrumentale', Start: 2 * TICKS_PER_SECOND },
    { Text: 'Premier refrain du signal', Start: 18 * TICKS_PER_SECOND },
    { Text: 'Finale acoustique', Start: 45 * TICKS_PER_SECOND },
  ]

  const showcase = [
    signalMovie,
    ...otherMovies.slice(0, 5),
    horizonSeries,
    emptySeries,
  ].map((entry) => ({
    id: entry.Id,
    title: entry.Name,
    year: entry.ProductionYear ?? null,
    kind: entry.Type === 'Series' ? 'Série' : 'Film',
    poster: `/api/showcase/${entry.Id}/poster`,
  }))

  const adminUserOptions = {
    libraries: views.map((v) => ({ id: v.Id, name: v.Name })),
    channels: [],
    devices: [{ id: 'e2e-device-1', name: 'Navigateur Chrome' }],
    authenticationProviders: [
      { id: 'default-auth', name: 'HollyFilms (Local)' },
    ],
    passwordResetProviders: [
      { id: 'default-reset', name: 'Réinitialisation standard' },
    ],
    ratings: [
      { id: '0:', name: 'Tout public (TP)', value: 0, subValue: null },
      { id: '12:', name: '12 ans et plus', value: 12, subValue: null },
      { id: '16:', name: '16 ans et plus', value: 16, subValue: null },
      { id: '18:', name: '18 ans et plus', value: 18, subValue: null },
    ],
  }

  return {
    serverId: 'f9000000000000000000000000000001',
    providerOfferMode: offerMode,
    users,
    sessions,
    views,
    adminUserOptions,
    movies,
    series,
    seasonsBySeries,
    episodesBySeries,
    collections,
    trailersByItem,
    segmentsByItem,
    providersByItem,
    reviewsByItem,
    localizations,
    discoveryCatalog,
    mediaRequests,
    nextRequestId: 510,
    subtitleRequests,
    subtitleCandidates,
    subtitleSync: {},
    subtitleSyncJobs: {},
    notifications,
    pushSubscriptions: new Set(),
    registrations,
    showcase,
    subtitlesVtt: {
      fra: vttFr,
      eng: vttEn,
      zho: vttZh,
    },
    lyrics,
    syncPlayGroups: [],
    playbackReports: [],
    similarByItem: {
      [signalId]: [otherMovies[0], otherMovies[1], otherMovies[2]],
      [minimalFilmId]: [],
      [horizonSeriesId]: [otherMovies[0], emptySeries],
    },
  }
}
