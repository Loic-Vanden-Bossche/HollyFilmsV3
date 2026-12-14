import type { Meta, StoryObj } from '@storybook/react-vite'
import { StrictMode } from 'react'
import { expect, waitFor } from 'storybook/test'
import { ProjectorBackdrop } from './ProjectorBackdrop.tsx'

const meta = {
  title: 'UI/Faisceau projecteur',
  component: ProjectorBackdrop,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div style={{ position: 'relative', height: '100dvh' }}>
        <Story />
      </div>
    ),
  ],
  args: { paused: false, enabled: true },
} satisfies Meta<typeof ProjectorBackdrop>
export default meta
type Story = StoryObj<typeof meta>

export const Animated: Story = {
  decorators: [
    (Story) => (
      <StrictMode>
        <Story />
      </StrictMode>
    ),
  ],
  play: async ({ canvasElement }) => {
    const probe = document.createElement('canvas')
    if (
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      !probe.getContext('webgl2')
    ) {
      return
    }

    await waitFor(() => {
      const canvas = canvasElement.querySelector('canvas')
      const context = canvas?.getContext('webgl2')
      expect(context?.isContextLost()).toBe(false)
      expect(context?.getParameter(context.CURRENT_PROGRAM)).toBeTruthy()
    })
  },
}
export const Paused: Story = { args: { paused: true } }
export const Fallback: Story = {
  name: 'Sans WebGL',
  args: { enabled: false },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('canvas')).toBeNull()
    const backdrop = canvasElement.querySelector('.rb-atmosphere-fallback')
    await expect(backdrop).toBeVisible()
    await expect(backdrop).not.toHaveStyle({ backgroundImage: 'none' })
  },
}
