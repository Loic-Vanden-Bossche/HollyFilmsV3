import type { Meta, StoryObj } from '@storybook/react-vite'
import { Bell, Film, Search } from 'lucide-react'
import { expect, fn } from 'storybook/test'
import { Button } from './Button.tsx'
import { EmptyState } from './EmptyState.tsx'

const meta = {
  title: 'UI/État vide',
  component: EmptyState,
  parameters: { layout: 'centered' },
  decorators: [
    (Story) => (
      <div className="w-[540px] max-w-full">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof EmptyState>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  name: 'Par défaut',
  args: {
    icon: <Film size={28} />,
    title: 'Aucune demande pour le moment.',
    description:
      'Recherchez un film ou une série depuis le catalogue pour proposer son ajout.',
    action: (
      <Button asChild variant="primary">
        <a href="#catalogue">Explorer le catalogue</a>
      </Button>
    ),
  },
}

export const ErrorRecovery: Story = {
  name: 'Reprise sur erreur',
  args: {
    role: 'alert',
    icon: <Search size={28} />,
    title: 'Impossible de charger la sélection',
    description: 'Vérifiez votre connexion puis relancez le chargement.',
    action: (
      <Button variant="secondary" onClick={fn()}>
        Réessayer
      </Button>
    ),
  },
  play: async ({ canvas, userEvent }) => {
    const region = canvas.getByRole('alert')
    await expect(region).toBeVisible()
    const retry = canvas.getByRole('button', { name: 'Réessayer' })
    await userEvent.click(retry)
    await expect(retry).toHaveFocus()
  },
}

export const Minimal: Story = {
  name: 'Minimal',
  args: {
    icon: <Bell size={26} />,
    headingAs: 'h3',
    title: 'Aucun utilisateur trouvé.',
  },
}
