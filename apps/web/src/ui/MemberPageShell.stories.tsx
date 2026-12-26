import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import { MemberPageShell } from './MemberPageShell.tsx'
import { avatarFixture } from '../profile-fixtures.ts'

const meta = {
  title: 'UI/MemberPageShell',
  component: MemberPageShell,
  parameters: { layout: 'fullscreen' },
  args: {
    variant: 'page',
    account: {
      username: 'Alex',
      avatarUrl: avatarFixture,
      unreadNotifications: 2,
      isAdmin: true,
      onSignOut: fn(),
    },
    children: (
      <section className="space-y-4">
        <h1 className="text-3xl font-semibold">Espace membre</h1>
        <p className="text-sm text-muted-foreground">
          Contenu principal aligné sur 1232px.
        </p>
      </section>
    ),
  },
} satisfies Meta<typeof MemberPageShell>

export default meta
type Story = StoryObj<typeof meta>

export const DefaultPage: Story = {
  name: 'Page membre standard',
  play: async ({ canvas, userEvent, args }) => {
    const header = canvas.getByRole('banner')
    const main = canvas.getByRole('main')
    await expect(header.contains(main)).toBe(false)
    await expect(main.contains(header)).toBe(false)
    await expect(
      within(header).getByRole('link', { name: 'HollyFilms, accueil' }),
    ).toHaveAttribute('href', '/app')
    await expect(
      within(header).getByRole('link', { name: 'Retour à la bibliothèque' }),
    ).toHaveAttribute('href', '/app')
    await userEvent.click(
      within(header).getByRole('button', {
        name: 'Menu du compte\u00A0: Alex',
      }),
    )
    await userEvent.click(
      within(header).getByRole('button', { name: 'Se déconnecter' }),
    )
    await expect(args.account?.onSignOut).toHaveBeenCalledOnce()
  },
}

export const MemberWithoutUnread: Story = {
  name: 'Membre standard sans notification',
  args: {
    account: {
      username: 'Camille',
      isAdmin: false,
      unreadNotifications: 0,
      onSignOut: fn(),
    },
  },
}
