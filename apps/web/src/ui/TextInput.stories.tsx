import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { TextInput } from './TextInput.tsx'

const meta = {
  title: 'UI/Champ de saisie',
  component: TextInput,
  parameters: { layout: 'centered' },
  args: { placeholder: 'Nom d’utilisateur', 'aria-label': 'Nom d’utilisateur' },
} satisfies Meta<typeof TextInput>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  name: 'Texte',
  play: async ({ canvas, userEvent }) => {
    const input = canvas.getByRole('textbox', { name: 'Nom d’utilisateur' })
    await userEvent.tab()
    await expect(input).toHaveFocus()
    await userEvent.type(input, 'cinephile')
    await expect(input).toHaveValue('cinephile')
  },
}

export const Password: Story = {
  name: 'Mot de passe',
  args: {
    type: 'password',
    placeholder: 'Mot de passe',
    'aria-label': 'Mot de passe',
  },
  play: async ({ canvas, userEvent }) => {
    const input = canvas.getByLabelText('Mot de passe')
    await expect(input).toHaveAttribute('type', 'password')
    await userEvent.type(input, 'secret-pass')
    await expect(input).toHaveValue('secret-pass')
  },
}

export const Invalid: Story = {
  name: 'Invalide',
  args: { defaultValue: 'Nom indisponible', 'aria-invalid': true },
  play: async ({ canvas }) => {
    const input = canvas.getByRole('textbox', { name: 'Nom d’utilisateur' })
    await expect(input).toHaveAttribute('aria-invalid', 'true')
  },
}

export const Disabled: Story = {
  name: 'Désactivé',
  args: { disabled: true },
  play: async ({ canvas }) => {
    const input = canvas.getByRole('textbox', { name: 'Nom d’utilisateur' })
    await expect(input).toBeDisabled()
  },
}
