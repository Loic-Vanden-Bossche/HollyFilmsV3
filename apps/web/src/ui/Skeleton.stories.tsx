import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { Skeleton } from './Skeleton.tsx'

const meta = {
  title: 'UI/Squelette',
  component: Skeleton,
  parameters: { layout: 'centered' },
} satisfies Meta<typeof Skeleton>

export default meta
type Story = StoryObj<typeof meta>

export const Variants: Story = {
  name: 'Variantes',
  render: () => (
    <div
      className="grid w-80 max-w-full gap-5"
      role="status"
      aria-label="Chargement"
    >
      <div className="flex items-center gap-3">
        <Skeleton variant="circle" width={44} height={44} />
        <div className="flex-1">
          <Skeleton variant="text" count={2} />
        </div>
      </div>
      <Skeleton variant="text" count={3} />
      <Skeleton variant="rect" height={56} />
    </div>
  ),
  play: async ({ canvas, canvasElement }) => {
    const status = canvas.getByRole('status', { name: 'Chargement' })
    await expect(status).toBeVisible()
    const skeletons = canvasElement.querySelectorAll('.holly-skeleton')
    await expect(skeletons.length).toBeGreaterThanOrEqual(7)
    for (const el of skeletons) {
      await expect(el).toHaveAttribute('aria-hidden', 'true')
    }
  },
}

export const MediaGrid: Story = {
  name: 'Grille média',
  render: () => (
    <div className="grid w-[640px] max-w-full gap-6">
      <div className="grid grid-cols-3 gap-4">
        <Skeleton variant="poster" />
        <Skeleton variant="poster" />
        <Skeleton variant="poster" />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Skeleton variant="backdrop" />
        <Skeleton variant="backdrop" />
      </div>
    </div>
  ),
}

export const ProfileLoading: Story = {
  name: 'Chargement du profil',
  render: () => (
    <div className="glass-panel grid w-96 max-w-full gap-4 rounded-panel p-6">
      <div className="flex flex-col items-center gap-3">
        <Skeleton variant="circle" width={88} height={88} />
        <Skeleton variant="text" width="60%" />
      </div>
      <Skeleton variant="rect" height={44} />
      <Skeleton variant="rect" height={44} />
    </div>
  ),
}
