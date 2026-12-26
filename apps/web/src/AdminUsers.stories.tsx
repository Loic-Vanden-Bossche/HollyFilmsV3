import { useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, mocked, waitFor, within } from 'storybook/test'
import type { AdminUser, AdminUserDetails } from '@hollyfilms/shared/accounts'
import {
  decideRegistration,
  getAdminUser,
  getAdminUserOptions,
  listAdminUsers,
  listRegistrations,
  setAdminUserAccess,
} from './account-api.ts'
import { AdminUsers } from './AdminUsers.tsx'
import { requestSession } from './request-fixtures.ts'

const baseUser: AdminUser = {
  id: 'jellyfin-member',
  username: 'Camille',
  administrator: false,
  disabled: false,
  hidden: false,
  lastActivityAt: '2026-01-12T10:00:00Z',
  registrationMethod: null,
  setupPending: false,
  canChangeAccess: true,
}

const sampleUsers: AdminUser[] = [
  baseUser,
  {
    ...baseUser,
    id: 'admin',
    username: 'Alex',
    administrator: true,
    canChangeAccess: false,
  },
  {
    ...baseUser,
    id: 'google-member',
    username: 'Google-example',
    displayName: 'Jo Martin',
    registrationMethod: 'GOOGLE',
    hidden: true,
  },
  {
    ...baseUser,
    id: 'first-login',
    username: 'Sacha',
    registrationMethod: 'PASSWORD',
    hidden: true,
    disabled: true,
    setupPending: true,
    canChangeAccess: false,
  },
  {
    ...baseUser,
    id: 'paused',
    username: 'Robin',
    disabled: true,
    hidden: true,
  },
]

const meta = {
  title: 'HollyFilms/Utilisateurs administrateur',
  component: AdminUsers,
  args: { session: requestSession },
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story, { id }) => {
      const [client] = useState(() => new QueryClient())
      return (
        <QueryClientProvider client={client} key={id}>
          <main className="p-6">
            <Story />
          </main>
        </QueryClientProvider>
      )
    },
  ],
  beforeEach: () => {
    let users: AdminUser[] = sampleUsers.map((user) => ({ ...user }))
    mocked(listRegistrations).mockReset().mockResolvedValue([])
    mocked(decideRegistration).mockReset().mockResolvedValue()
    mocked(getAdminUserOptions).mockReset().mockResolvedValue({
      libraries: [],
      devices: [],
      channels: [],
      ratings: [],
      authenticationProviders: [],
      passwordResetProviders: [],
    })
    mocked(listAdminUsers)
      .mockReset()
      .mockImplementation(async () => users)
    mocked(getAdminUser)
      .mockReset()
      .mockImplementation(async (_session, id): Promise<AdminUserDetails> => {
        const user = users.find((entry) => entry.id === id)
        if (!user) throw new Error('Compte introuvable.')
        return {
          ...user,
          canEdit: !user.setupPending,
          canRename: user.registrationMethod !== 'GOOGLE',
          canChangePassword: user.registrationMethod !== 'GOOGLE',
          canChangeRole: user.canChangeAccess,
          canChangeProviders: false,
          canDelete: user.canChangeAccess,
          isCurrentUser: user.administrator,
          policy: { IsHidden: user.hidden, IsDisabled: user.disabled },
        }
      })
    mocked(setAdminUserAccess)
      .mockReset()
      .mockImplementation(async (_session, id, disabled) => {
        users = users.map((user) =>
          user.id === id ? { ...user, disabled } : user,
        )
      })
  },
} satisfies Meta<typeof AdminUsers>

export default meta
type Story = StoryObj<typeof meta>

export const Directory: Story = {
  name: 'Annuaire des comptes',
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Camille')).toBeVisible()
    await expect(canvas.getByText('Jo Martin')).toBeVisible()
    await expect(canvas.getByText('Alex')).toBeVisible()
    await expect(canvas.getByText('Inscription en cours')).toBeVisible()
    await expect(canvas.getByText('Accès suspendu')).toBeVisible()
    await expect(
      canvas.getAllByText('Masqué à la connexion').length,
    ).toBeGreaterThanOrEqual(1)
  },
}

export const SearchAndFilter: Story = {
  name: 'Rechercher et filtrer',
  play: async ({ canvas, userEvent }) => {
    await canvas.findByText('Camille')
    const search = canvas.getByRole('searchbox', {
      name: 'Rechercher un utilisateur',
    })
    await userEvent.type(search, 'jo mar')
    await expect(canvas.getByText('Jo Martin')).toBeVisible()
    await expect(canvas.queryByText('Camille')).not.toBeInTheDocument()
    await userEvent.clear(search)
    await userEvent.click(canvas.getByRole('button', { name: 'Suspendus' }))
    await expect(canvas.getByText('Robin')).toBeVisible()
    await expect(canvas.queryByText('Camille')).not.toBeInTheDocument()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Administrateurs' }),
    )
    await expect(canvas.getByText('Alex')).toBeVisible()
    await expect(canvas.queryByText('Robin')).not.toBeInTheDocument()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Tous les comptes' }),
    )
    await expect(canvas.getByText('Camille')).toBeVisible()
  },
}

export const SuspendAndRestore: Story = {
  name: 'Suspendre et rétablir un accès',
  play: async ({ canvas, userEvent }) => {
    await canvas.findByText('Camille')
    await userEvent.click(
      canvas.getByRole('button', { name: 'Suspendre l’accès · Camille' }),
    )
    const cancelDialog = await canvas.findByRole('dialog', {
      name: 'Suspendre l’accès',
    })
    await userEvent.click(
      within(cancelDialog).getByRole('button', { name: 'Annuler' }),
    )
    await expect(setAdminUserAccess).not.toHaveBeenCalled()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Suspendre l’accès · Camille' }),
    )
    const suspendDialog = await canvas.findByRole('dialog', {
      name: 'Suspendre l’accès',
    })
    await userEvent.click(
      within(suspendDialog).getByRole('button', { name: 'Suspendre l’accès' }),
    )
    await expect(setAdminUserAccess).toHaveBeenCalledWith(
      requestSession,
      'jellyfin-member',
      true,
    )
    await expect(
      await canvas.findByText('Accès suspendu pour Camille.'),
    ).toBeVisible()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Rétablir l’accès · Camille' }),
    )
    const restoreDialog = await canvas.findByRole('dialog', {
      name: 'Rétablir l’accès',
    })
    await userEvent.click(
      within(restoreDialog).getByRole('button', { name: 'Rétablir l’accès' }),
    )
    await waitFor(() =>
      expect(canvas.getByText('Accès rétabli pour Camille.')).toBeVisible(),
    )
  },
}

export const Loading: Story = {
  name: 'Chargement',
  beforeEach: () => {
    mocked(listRegistrations).mockReset().mockResolvedValue([])
    mocked(listAdminUsers)
      .mockReset()
      .mockImplementation(() => new Promise(() => {}))
  },
  play: async ({ canvas }) => {
    const statuses = canvas.getAllByRole('status', { name: 'Chargement…' })
    await expect(statuses.length).toBeGreaterThanOrEqual(1)
    await expect(statuses[0]).toBeVisible()
  },
}

export const Empty: Story = {
  name: 'Aucun compte',
  beforeEach: () => {
    mocked(listRegistrations).mockReset().mockResolvedValue([])
    mocked(listAdminUsers).mockReset().mockResolvedValue([])
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText('Aucun utilisateur trouvé.'),
    ).toBeVisible()
  },
}

export const Unavailable: Story = {
  name: 'Service indisponible',
  beforeEach: () => {
    mocked(listRegistrations).mockReset().mockResolvedValue([])
    mocked(listAdminUsers)
      .mockReset()
      .mockRejectedValue(new Error('Impossible de consulter les comptes.'))
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText('Impossible de consulter les comptes.'),
    ).toBeVisible()
  },
}
