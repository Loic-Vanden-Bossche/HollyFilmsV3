import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { AlertBanner } from './AlertBanner.tsx'
import { Button } from './Button.tsx'

const meta = {
  title: 'UI/Bannière d’alerte',
  component: AlertBanner,
  parameters: { layout: 'centered' },
  decorators: [
    (Story) => (
      <div className="w-[460px] max-w-full">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof AlertBanner>

export default meta
type Story = StoryObj<typeof meta>

export const Info: Story = {
  name: 'Information',
  args: {
    tone: 'info',
    title: 'Synchronisation des notifications',
    description:
      'Activez les alertes sur cet appareil pour suivre vos demandes approuvées.',
  },
}

export const Success: Story = {
  name: 'Succès',
  args: {
    tone: 'success',
    title: 'Modifications enregistrées.',
    description: 'Vos préférences d’affichage s’appliquent immédiatement.',
  },
}

export const Warning: Story = {
  name: 'Avertissement',
  args: {
    tone: 'warning',
    title: 'Session bientôt expirée',
    description: 'Reconnectez-vous pour conserver vos réglages en cours.',
  },
}

export const ErrorWithAction: Story = {
  name: 'Erreur avec action',
  args: {
    tone: 'error',
    title: 'Impossible de charger les notifications.',
    description: 'Le serveur ne répond pas pour le moment.',
    action: (
      <Button size="sm" variant="secondary" onClick={fn()}>
        Réessayer
      </Button>
    ),
  },
  play: async ({ canvas, userEvent }) => {
    const alert = canvas.getByRole('alert')
    await expect(alert).toBeVisible()
    const retry = canvas.getByRole('button', { name: 'Réessayer' })
    await userEvent.click(retry)
    await expect(retry).toHaveFocus()
  },
}

export const Dismissible: Story = {
  name: 'Fermable',
  args: {
    tone: 'info',
    title: 'Nouvelle version disponible',
    description:
      'Actualisez la page pour profiter des dernières améliorations.',
    dismissible: true,
    onDismiss: fn(),
  },
  play: async ({ args, canvas, userEvent }) => {
    const close = canvas.getByRole('button', { name: 'Fermer' })
    await userEvent.click(close)
    await expect(args.onDismiss).toHaveBeenCalledTimes(1)
  },
}
