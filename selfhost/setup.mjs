// Executed on stdin by install.sh inside a temporary API container.
// stdout is reserved for the generated API key. Never log response bodies.
const url = process.env.JELLYFIN_URL
let key = process.env.JELLYFIN_API_KEY
const identity =
  'MediaBrowser Client="HollyFilms", Device="Installer", DeviceId="hollyfilms-setup", Version="1.0"'

async function request(path, method = 'GET', body, token) {
  const response = await fetch(url + path, {
    method,
    headers: {
      Authorization: token ? `${identity}, Token="${token}"` : identity,
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok)
    throw new Error(
      `Jellyfin ${path.split('?')[0]} a répondu HTTP ${response.status}.`,
    )
  return response
}

async function setup() {
  const info = await (await request('/System/Info/Public')).json()
  if (!info.Version?.startsWith('12.'))
    throw new Error('Cette installation nécessite Jellyfin 12.')

  if (process.argv[2] === 'init') {
    if (url !== 'http://jellyfin:8096' || info.StartupWizardCompleted !== false)
      throw new Error(
        'Initialisation refusée. Pour un serveur déjà configuré, utilise sa clé API.',
      )
    const password = process.env.HF_INITIAL_PASSWORD
    if (!password || password.length < 12)
      throw new Error('Choisis un mot de passe de 12 caractères minimum.')
    const username = 'HollyAdmin'
    await request('/Startup/User')
    await request('/Startup/User', 'POST', {
      Name: username,
      Password: password,
    })
    await request('/Startup/Complete', 'POST')
    const { AccessToken } = await (
      await request('/Users/AuthenticateByName', 'POST', {
        Username: username,
        Pw: password,
      })
    ).json()
    try {
      for (const [name, type, path] of [
        ['Films', 'movies', '/media/films'],
        ['Séries', 'tvshows', '/media/series'],
      ]) {
        const query = new URLSearchParams({
          name,
          collectionType: type,
          refreshLibrary: 'true',
        })
        await request(
          '/Library/VirtualFolders?' + query,
          'POST',
          { LibraryOptions: { PathInfos: [{ Path: path }] } },
          AccessToken,
        )
      }
      await request('/Auth/Keys?app=HollyFilms', 'POST', undefined, AccessToken)
      const { Items } = await (
        await request('/Auth/Keys', 'GET', undefined, AccessToken)
      ).json()
      key = Items.find((item) => item.AppName === 'HollyFilms')?.AccessToken
    } finally {
      await request('/Sessions/Logout', 'POST', undefined, AccessToken)
    }
  } else if (!info.StartupWizardCompleted) {
    throw new Error('Termine d’abord l’assistant Jellyfin.')
  }
  if (!key || !/^[a-zA-Z0-9_-]+$/.test(key))
    throw new Error('Clé API Jellyfin manquante ou invalide.')
  await request('/System/Info', 'GET', undefined, key)
  if (process.argv[2] === 'init') process.stdout.write(key)
}

try {
  await setup()
} catch (error) {
  console.error(
    error instanceof TypeError
      ? 'Jellyfin inaccessible depuis Docker. Vérifie l’adresse, le port et le certificat.'
      : error.message,
  )
  process.exitCode = 1
}
