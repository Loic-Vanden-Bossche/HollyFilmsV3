import { useState } from 'react'
import { AnimatePresence } from 'motion/react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, waitFor } from 'storybook/test'
import { RequestRow } from './RequestRow.tsx'
import '../requests.css'

const meta = {
  title: 'UI/Demandes/Liste animée',
  component: RequestRow,
  args: { children: 'En attente' },
} satisfies Meta<typeof RequestRow>
export default meta
type Story = StoryObj<typeof meta>

export const FilterAndRestore: Story = {
  render: function Render() {
    const [pending, setPending] = useState(false)
    return (
      <section>
        <button
          className="glass-control request-link"
          aria-pressed={pending}
          onClick={() => setPending(!pending)}
        >
          En attente
        </button>
        <ul className="requests-list" style={{ marginTop: 16 }}>
          <AnimatePresence initial={false} mode="popLayout">
            {(pending ? ['Solaris'] : ['Arrival', 'Solaris']).map(
              (name, order) => (
                <RequestRow
                  as="li"
                  key={name}
                  order={order}
                  className="glass-panel request-row"
                >
                  <a href={'#' + name}>{name}</a>
                </RequestRow>
              ),
            )}
          </AnimatePresence>
        </ul>
      </section>
    )
  },
  play: async ({ canvas, userEvent }) => {
    const toggle = canvas.getByRole('button', { name: 'En attente' })
    const solaris = canvas.getByRole('link', { name: 'Solaris' })
    await userEvent.click(toggle)
    await waitFor(() =>
      expect(canvas.queryByText('Arrival')).not.toBeInTheDocument(),
    )
    await userEvent.tab()
    await expect(solaris).toHaveFocus()
    await userEvent.click(toggle)
    await userEvent.click(toggle)
    await waitFor(() =>
      expect(canvas.queryByText('Arrival')).not.toBeInTheDocument(),
    )
    await userEvent.click(toggle)
    await expect(canvas.getByRole('link', { name: 'Solaris' })).toBe(solaris)
    await expect(
      await canvas.findByRole('link', { name: 'Arrival' }),
    ).toBeVisible()
  },
}

const statusEntries = [
  { title: 'Arrival', status: 'En attente', className: 'request-status' },
  { title: 'Solaris', status: 'Approuvée', className: 'request-status' },
  {
    title: 'Dune',
    status: 'Téléchargement en cours',
    className: 'request-status',
  },
  {
    title: 'Severance',
    status: 'Partiellement disponible',
    className: 'request-status',
  },
  { title: 'The Signal', status: 'Disponible', className: 'request-status' },
  {
    title: 'Mirage',
    status: 'Refusée',
    className: 'request-status request-status-3',
  },
  {
    title: 'Orbital',
    status: 'Échec',
    className: 'request-status request-status-4',
  },
] as const

export const StatusMatrix: Story = {
  name: 'Matrice des statuts',
  render: () => (
    <ul className="requests-list">
      {statusEntries.map((entry, index) => (
        <RequestRow
          as="li"
          key={entry.title}
          order={index}
          className="glass-panel request-row"
        >
          <div className="request-body">
            <div className="request-heading">
              <h3>{entry.title}</h3>
              <span className={entry.className}>{entry.status}</span>
            </div>
          </div>
        </RequestRow>
      ))}
    </ul>
  ),
  play: async ({ canvas }) => {
    for (const entry of statusEntries) {
      await expect(
        canvas.getByRole('heading', { name: entry.title }),
      ).toBeVisible()
      await expect(canvas.getByText(entry.status)).toBeVisible()
    }
  },
}
