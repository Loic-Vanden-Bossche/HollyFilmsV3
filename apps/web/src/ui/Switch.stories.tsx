import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { Switch } from './Switch.tsx'

const meta = {
  title: 'UI/Interrupteur',
  component: Switch,
  parameters: { layout: 'centered' },
  args: {
    label: 'Lecture automatique',
    onCheckedChange: fn(),
  },
  decorators: [
    (Story) => (
      <div className="w-80 max-w-full">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Switch>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  name: 'Par défaut',
  args: { name: 'autoplay' },
  render: (args) => (
    <form>
      <Switch {...args} />
    </form>
  ),
  play: async ({ args, canvas, userEvent }) => {
    const toggle = canvas.getByRole('switch', { name: 'Lecture automatique' })
    const form = toggle.closest('form')!
    await expect(toggle).toHaveAttribute('aria-checked', 'false')
    await expect(new FormData(form).has('autoplay')).toBe(false)
    await userEvent.click(toggle)
    await expect(toggle).toHaveAttribute('aria-checked', 'true')
    await expect(new FormData(form).get('autoplay')).toBe('on')
    await expect(args.onCheckedChange).toHaveBeenCalledWith(true)
    await userEvent.keyboard(' ')
    await expect(toggle).toHaveAttribute('aria-checked', 'false')
    await expect(new FormData(form).has('autoplay')).toBe(false)
    await expect(args.onCheckedChange).toHaveBeenCalledWith(false)
  },
}

export const Checked: Story = {
  name: 'Activé',
  args: { defaultChecked: true },
}

export const WithDescription: Story = {
  name: 'Avec description',
  args: {
    label: 'Autoriser l’accès à distance',
    description:
      'Permet à ce membre de lire la bibliothèque hors du réseau local.',
    defaultChecked: true,
  },
}

export const Disabled: Story = {
  name: 'Désactivé',
  args: {
    label: 'Compte administrateur',
    description: 'Ces autorisations sont gérées depuis Jellyfin.',
    defaultChecked: true,
    disabled: true,
  },
  play: async ({ args, canvas, userEvent }) => {
    const toggle = canvas.getByRole('switch', {
      name: 'Compte administrateur',
    })
    await expect(toggle).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(toggle)
    await expect(args.onCheckedChange).not.toHaveBeenCalled()
  },
}
