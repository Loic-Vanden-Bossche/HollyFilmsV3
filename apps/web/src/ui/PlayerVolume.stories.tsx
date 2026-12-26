import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, fireEvent, waitFor } from 'storybook/test'
import { PlayerVolume } from './PlayerVolume.tsx'

const meta = {
  title: 'UI/Volume du lecteur',
  component: PlayerVolume,
  parameters: { layout: 'centered' },
  args: { value: 0.65, muted: false, onChange: fn(), onMute: fn() },
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    const [muted, setMuted] = useState(args.muted)
    return (
      <PlayerVolume
        {...args}
        value={value}
        muted={muted}
        onChange={(next) => {
          setValue(next)
          setMuted(false)
          args.onChange(next)
        }}
        onMute={() => {
          setMuted(!muted)
          args.onMute()
        }}
      />
    )
  },
} satisfies Meta<typeof PlayerVolume>
export default meta
type Story = StoryObj<typeof meta>
export const Interactive: Story = {
  play: async ({ canvas, canvasElement, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Couper le son' }))
    await expect(args.onMute).toHaveBeenCalledOnce()
    const slider = canvas.getByRole('slider', { name: 'Volume' })
    await expect(slider).toHaveValue('0')
    await expect(
      canvasElement.querySelectorAll('[data-lit="true"]'),
    ).toHaveLength(0)
    fireEvent.change(slider, { target: { value: '0.42' } })
    await expect(args.onChange).toHaveBeenLastCalledWith(0.42)
    await expect(slider).toHaveAttribute('aria-valuetext', '42\u00A0%')
    await expect(
      canvasElement.querySelectorAll('[data-lit="true"]'),
    ).toHaveLength(9)
    await expect(
      canvas.getByRole('button', { name: 'Couper le son' }),
    ).toHaveAttribute('aria-pressed', 'false')
  },
}
export const Muted: Story = { args: { muted: true } }

export const Wheel: Story = {
  name: 'Régler le volume à la molette',
  args: { value: 0.97 },
  play: async ({ canvas, args }) => {
    const speaker = canvas.getByRole('button', { name: 'Couper le son' })
    if (!canvas.queryByRole('slider')) speaker.focus()
    const slider = canvas.getByRole('slider', { name: 'Volume' })
    const { left, width } = slider.getBoundingClientRect()
    fireEvent.pointerMove(slider, {
      pointerType: 'mouse',
      clientX: left + width / 2,
    })
    await expect(
      await canvas.findByText('50\u00A0%', {
        selector: '.player-volume-preview',
        normalizer: (value) => value,
      }),
    ).toBeInTheDocument()
    fireEvent.wheel(speaker, { deltaY: 100 })
    fireEvent.wheel(slider, { deltaX: 100 })
    fireEvent.wheel(slider, { deltaY: 100, ctrlKey: true })
    await expect(args.onChange).not.toHaveBeenCalled()
    fireEvent.wheel(slider, { deltaY: -100 })
    await expect(args.onChange).toHaveBeenLastCalledWith(1)
    await waitFor(() => expect(slider).toHaveValue('1'))
    fireEvent.wheel(slider, { deltaY: 100 })
    await expect(args.onChange).toHaveBeenLastCalledWith(0.95)
    await waitFor(() => {
      expect(slider).toHaveAttribute('aria-valuetext', '95\u00A0%')
      expect(
        canvas.getByText('95\u00A0%', {
          selector: '.player-volume-preview',
          normalizer: (value) => value,
        }),
      ).toBeInTheDocument()
    })
    fireEvent.pointerOut(slider, { pointerType: 'mouse' })
    await waitFor(() =>
      expect(
        canvas.queryByText('95\u00A0%', {
          selector: '.player-volume-preview',
          normalizer: (value) => value,
        }),
      ).toBeNull(),
    )
  },
}

export const HoverPreview: Story = {
  name: 'Prévisualiser le volume au survol',
  args: { value: 1 },
  play: async ({ canvas, canvasElement, args }) => {
    if (!canvas.queryByRole('slider'))
      canvas.getByRole('button', { name: 'Couper le son' }).focus()
    const slider = canvas.getByRole('slider', { name: 'Volume' })
    const { left, width } = slider.getBoundingClientRect()
    const move = (pointerType: string) =>
      fireEvent.pointerMove(slider, { pointerType, clientX: left + width / 2 })
    move('touch')
    await expect(
      canvas.queryByText('50\u00A0%', {
        selector: '.player-volume-preview',
        normalizer: (value) => value,
      }),
    ).toBeNull()
    move('mouse')
    await waitFor(() =>
      expect(
        canvas.getByText('50\u00A0%', {
          selector: '.player-volume-preview',
          normalizer: (value) => value,
        }),
      ).toBeVisible(),
    )
    await expect(slider).toHaveAttribute('aria-valuetext', '100\u00A0%')
    await expect(
      canvasElement.querySelectorAll('[data-lit="true"]'),
    ).toHaveLength(10)
    await expect(args.onChange).not.toHaveBeenCalled()
    await expect(args.onMute).not.toHaveBeenCalled()
    fireEvent.pointerOut(slider, { pointerType: 'mouse' })
    await waitFor(() => {
      expect(
        canvas.queryByText('50\u00A0%', {
          selector: '.player-volume-preview',
          normalizer: (value) => value,
        }),
      ).toBeNull()
      expect(canvasElement.querySelectorAll('[data-lit="true"]')).toHaveLength(
        20,
      )
    })
  },
}
