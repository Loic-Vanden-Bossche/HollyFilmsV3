import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor, within } from 'storybook/test'
import { AccountMenu } from './AccountMenu.tsx'
import { avatarFixture } from '../profile-fixtures.ts'

const meta = {
  title: 'UI/Menu du compte',
  component: AccountMenu,
  args: { username: 'Alex', avatarUrl: avatarFixture, onSignOut: fn() },
  decorators: [
    (Story) => (
      <div
        style={{
          display: 'flex',
          justifyContent: 'flex-end',
          maxWidth: 420,
          minHeight: 320,
        }}
      >
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof AccountMenu>
export default meta
type Story = StoryObj<typeof meta>

export const Member: Story = {
  args: { unreadNotifications: 3 },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Menu du compte\u00A0: Alex' }),
    )
    await expect(
      canvas.getByRole('link', { name: /^Profil$/ }),
    ).toHaveAttribute('href', '/profile')
    await expect(
      canvas.queryByRole('link', { name: 'Administration' }),
    ).not.toBeInTheDocument()
    await expect(
      canvas.getByRole('link', { name: 'Mes demandes' }),
    ).toHaveAttribute('href', '/requests')
    const notificationsLink = canvas.getByRole('link', {
      name: /Notifications/,
    })
    await expect(notificationsLink).toHaveAttribute('href', '/notifications')
    await expect(
      within(notificationsLink).getByText('Non lues · 3'),
    ).toBeInTheDocument()
    await expect(within(notificationsLink).getByText('3')).toBeVisible()
    await expect(
      canvas.queryByRole('link', { name: 'Demandes de médias' }),
    ).not.toBeInTheDocument()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Se déconnecter' }),
    )
    await expect(args.onSignOut).toHaveBeenCalledOnce()
  },
}
export const Administrator: Story = {
  args: { isAdmin: true },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Menu du compte\u00A0: Alex' }),
    )
    await expect(
      canvas.getByRole('link', { name: /^Profil$/ }),
    ).toHaveAttribute('href', '/profile')
    await expect(
      canvas.getByRole('link', { name: 'Administration' }),
    ).toHaveAttribute('href', '/admin')
    await expect(
      canvas.queryByRole('link', { name: 'Demandes de médias' }),
    ).not.toBeInTheDocument()
  },
}
export const SigningOut: Story = {
  args: { signingOut: true },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Menu du compte\u00A0: Alex' }),
    )
    const button = canvas.getByRole('button', { name: 'Déconnexion…' })
    await expect(button).toBeDisabled()
  },
}
export const KeyboardAndDismiss: Story = {
  args: { isAdmin: true, avatarUrl: undefined },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const trigger = canvas.getByRole('button', {
      name: 'Menu du compte\u00A0: Alex',
    })
    await userEvent.tab()
    await expect(trigger).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    await userEvent.tab()
    await expect(canvas.getByRole('link', { name: /^Profil$/ })).toHaveFocus()
    await userEvent.tab()
    await expect(
      canvas.getByRole('link', { name: 'Administration' }),
    ).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    await expect(trigger).toHaveFocus()
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await waitFor(() =>
      expect(
        canvas.queryByRole('navigation', { name: 'Compte' }),
      ).not.toBeInTheDocument(),
    )
    await userEvent.click(trigger)
    await userEvent.click(canvasElement)
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(trigger)
    await userEvent.click(trigger)
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await userEvent.keyboard('{Enter}')
    await expect(
      canvas.getByRole('navigation', { name: 'Compte' }),
    ).not.toHaveAttribute('inert')
    await userEvent.keyboard('{Escape}')
    await expect(trigger).toHaveFocus()
  },
}
