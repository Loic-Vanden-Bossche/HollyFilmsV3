import type { Meta, StoryObj } from '@storybook/react-vite'
import { Plus, Trash2 } from 'lucide-react'
import { expect, fn } from 'storybook/test'
import { Button } from './Button.tsx'

const meta = {
  title: 'UI/Bouton',
  component: Button,
  parameters: { layout: 'centered' },
  args: { children: 'Continuer', onClick: fn() },
  argTypes: {
    variant: {
      control: 'inline-radio',
      options: ['primary', 'secondary', 'ghost', 'destructive', 'link'],
    },
    size: {
      control: 'inline-radio',
      options: ['sm', 'md', 'lg', 'icon'],
    },
  },
} satisfies Meta<typeof Button>

export default meta
type Story = StoryObj<typeof meta>

export const Primary: Story = {
  name: 'Principal',
  args: { variant: 'primary' },
  play: async ({ args, canvas, userEvent }) => {
    const button = canvas.getByRole('button', { name: 'Continuer' })
    await userEvent.tab()
    await expect(button).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    await expect(args.onClick).toHaveBeenCalled()
  },
}

export const Secondary: Story = {
  name: 'Secondaire',
  args: { variant: 'secondary' },
}

export const Ghost: Story = {
  name: 'Discret',
  args: { variant: 'ghost', children: 'Options' },
}

export const Destructive: Story = {
  name: 'Destructeur',
  args: {
    variant: 'destructive',
    children: (
      <>
        <Trash2 size={16} aria-hidden="true" />
        Supprimer le compte
      </>
    ),
  },
}

export const Link: Story = { name: 'Lien', args: { variant: 'link' } }

export const Sizes: Story = {
  name: 'Tailles',
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="primary" size="sm">
        Petit
      </Button>
      <Button variant="primary" size="md">
        Moyen
      </Button>
      <Button variant="primary" size="lg">
        Grand
      </Button>
      <Button variant="secondary" size="icon" aria-label="Ajouter">
        <Plus size={18} aria-hidden="true" />
      </Button>
    </div>
  ),
}

export const AsChild: Story = {
  name: 'Comme lien (asChild)',
  args: {
    asChild: true,
    variant: 'secondary',
    children: <a href="#catalogue">Retour à la bibliothèque</a>,
  },
  play: async ({ canvas }) => {
    const link = canvas.getByRole('link', { name: 'Retour à la bibliothèque' })
    await expect(link).toHaveAttribute('href', '#catalogue')
    await expect(link).not.toHaveAttribute('type')
  },
}

export const Disabled: Story = {
  name: 'Désactivé',
  args: { variant: 'primary', disabled: true },
}
