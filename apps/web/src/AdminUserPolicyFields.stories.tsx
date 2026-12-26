import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, screen, within } from 'storybook/test'
import type {
  AdminUserDetails,
  AdminUserOptions,
  AdminUserPolicy,
} from '@hollyfilms/shared/accounts'
import { AdminUserPolicyFields } from './AdminUserPolicyFields.tsx'
import './admin.css'
import './admin-user-editor.css'

const baseUser: AdminUserDetails = {
  id: 'native-member',
  username: 'Camille',
  administrator: false,
  disabled: false,
  hidden: false,
  lastActivityAt: null,
  registrationMethod: null,
  setupPending: false,
  canChangeAccess: true,
  canEdit: true,
  canRename: true,
  canChangePassword: true,
  canChangeRole: true,
  canChangeProviders: true,
  canDelete: true,
  isCurrentUser: false,
  policy: {
    IsHidden: false,
    IsDisabled: false,
    IsAdministrator: false,
    EnableRemoteAccess: true,
    EnableUserPreferenceAccess: true,
    MaxActiveSessions: 2,
    LoginAttemptsBeforeLockout: 3,
    AuthenticationProviderId: 'default',
    PasswordResetProviderId: 'default',
    EnableAllFolders: true,
    EnabledFolders: [],
    EnableAllDevices: true,
    EnabledDevices: [],
    EnableAllChannels: true,
    EnabledChannels: [],
    EnableContentDeletion: false,
    EnableContentDeletionFromFolders: [],
    EnableMediaPlayback: true,
    RemoteClientBitrateLimit: 20_000_000,
    SyncPlayAccess: 'CreateAndJoinGroups',
    MaxParentalRating: 12,
    MaxParentalSubRating: null,
    AllowedTags: ['Famille'],
    BlockedTags: [],
    BlockUnratedItems: [],
    AccessSchedules: [],
  },
}

const baseOptions: AdminUserOptions = {
  libraries: [
    { id: 'movies', name: 'Cinéma' },
    { id: 'series', name: 'Séries classiques' },
  ],
  devices: [{ id: 'tv', name: 'TV du salon' }],
  channels: [{ id: 'live', name: 'CinéClub' }],
  ratings: [
    {
      id: 'fr-12',
      name: 'Interdit aux moins de 12 ans',
      value: 12,
      subValue: null,
    },
    {
      id: 'fr-16',
      name: 'Interdit aux moins de 16 ans',
      value: 16,
      subValue: null,
    },
  ],
  authenticationProviders: [{ id: 'default', name: 'Jellyfin' }],
  passwordResetProviders: [{ id: 'default', name: 'Jellyfin' }],
}

const meta = {
  title: 'HollyFilms/Champs de permissions',
  component: AdminUserPolicyFields,
  args: {
    section: 'account',
    user: baseUser,
    policy: baseUser.policy,
    options: baseOptions,
    change: fn(),
  },
  render: function Render(args) {
    const [policy, setPolicy] = useState<AdminUserPolicy>(args.policy)
    return (
      <div className="admin-user-sections p-4">
        <AdminUserPolicyFields
          {...args}
          policy={policy}
          change={(patch) => {
            setPolicy((current) => ({ ...current, ...patch }))
            args.change(patch)
          }}
        />
      </div>
    )
  },
} satisfies Meta<typeof AdminUserPolicyFields>

export default meta
type Story = StoryObj<typeof meta>

export const AccountSection: Story = {
  name: 'Compte',
  args: { section: 'account' },
  play: async ({ args, canvas, userEvent }) => {
    const hideSwitch = canvas.getByRole('switch', {
      name: /Masquer à la connexion/,
    })
    await userEvent.click(hideSwitch)
    await expect(args.change).toHaveBeenCalledWith({ IsHidden: true })
    const maxSessions = canvas.getByRole('spinbutton', {
      name: /Nombre maximal de sessions actives/,
    })
    await userEvent.clear(maxSessions)
    await userEvent.type(maxSessions, '4')
    await expect(args.change).toHaveBeenCalledWith({ MaxActiveSessions: 4 })
  },
}

export const AccessSection: Story = {
  name: 'Accès aux ressources',
  args: { section: 'access' },
  play: async ({ args, canvas, userEvent }) => {
    const allLibraries = canvas.getByRole('switch', {
      name: 'Toutes les bibliothèques',
    })
    await userEvent.click(allLibraries)
    await expect(args.change).toHaveBeenCalledWith({ EnableAllFolders: false })
    const cinema = await within(
      canvas.getByRole('group', { name: /^Bibliothèques$/ }),
    ).findByRole('switch', { name: 'Cinéma' })
    await userEvent.click(cinema)
    await expect(args.change).toHaveBeenCalledWith({
      EnabledFolders: ['movies'],
    })
  },
}

export const PlaybackSection: Story = {
  name: 'Lecture et permissions',
  args: { section: 'playback' },
  play: async ({ args, canvas, userEvent }) => {
    const allowPlayback = canvas.getByRole('switch', {
      name: 'Autoriser la lecture',
    })
    await userEvent.click(allowPlayback)
    await expect(args.change).toHaveBeenCalledWith({
      EnableMediaPlayback: false,
    })
    const syncPlay = canvas.getByRole('combobox', { name: 'Accès à SyncPlay' })
    await userEvent.click(syncPlay)
    await userEvent.click(
      await screen.findByRole('option', { name: 'Rejoindre des groupes' }),
    )
    await expect(args.change).toHaveBeenCalledWith({
      SyncPlayAccess: 'JoinGroups',
    })
  },
}

export const RestrictionsSection: Story = {
  name: 'Contrôle parental et horaires',
  args: { section: 'restrictions' },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Ajouter un créneau' }),
    )
    await expect(args.change).toHaveBeenCalledWith({
      AccessSchedules: [{ DayOfWeek: 'Everyday', StartHour: 8, EndHour: 22 }],
    })
    await expect(canvas.getByRole('group', { name: 'Créneau 1' })).toBeVisible()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Retirer le créneau' }),
    )
    await expect(args.change).toHaveBeenCalledWith({ AccessSchedules: [] })
  },
}

export const ProtectedUser: Story = {
  name: 'Compte protégé en lecture seule',
  args: {
    section: 'account',
    user: {
      ...baseUser,
      canEdit: false,
      canChangeAccess: false,
      canChangeRole: false,
    },
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('switch', { name: /Masquer à la connexion/ }),
    ).toBeDisabled()
    await expect(
      canvas.getByRole('switch', { name: 'Suspendre l’accès' }),
    ).toBeDisabled()
    await expect(
      canvas.getByRole('switch', { name: 'Administrateur' }),
    ).toBeDisabled()
  },
}
