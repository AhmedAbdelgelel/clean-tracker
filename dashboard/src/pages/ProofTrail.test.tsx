import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '@/test/utils'
import { addDays, todayStr } from '@/lib/format'

vi.mock('@/lib/api', () => ({
  api: { rooms: vi.fn(), staff: vi.fn(), scans: vi.fn(), overdue: vi.fn(), verifyAudit: vi.fn(), downloadProof: vi.fn() },
  saveBlob: vi.fn(),
}))
import { api, saveBlob } from '@/lib/api'
import ProofTrail from './ProofTrail'

const rooms = [{ id: 'r1', name: 'Lobby', floor: 1, qr_token: 'x', is_active: true, created_at: '', schedules: [] }]

describe('ProofTrail filters', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(api.rooms).mockResolvedValue(rooms)
    vi.mocked(api.staff).mockResolvedValue([{ id: 'u1', email: 's@x', name: 'Sara', role: 'staff' }])
    vi.mocked(api.scans).mockResolvedValue({ items: [], page: 1, page_size: 20, total: 0 })
    vi.mocked(api.overdue).mockResolvedValue({ items: [] })
    vi.mocked(api.verifyAudit).mockResolvedValue({ valid: true, checked: 3, first_broken_id: null })
  })

  it('starts with the last 7 days, page 1, 20 per page', async () => {
    renderApp(<ProofTrail />)
    const to = todayStr()
    await waitFor(() => expect(api.scans).toHaveBeenCalledWith({ room_id: '', user_id: '', from: addDays(to, -6), to, page: 1, page_size: 20 }))
  })

  it('room, staff and period filters change the query', async () => {
    renderApp(<ProofTrail />)
    await screen.findByRole('option', { name: 'Lobby' })
    await screen.findByRole('option', { name: 'Sara' })
    fireEvent.change(screen.getByLabelText('Room filter'), { target: { value: 'r1' } })
    await waitFor(() => expect(api.scans).toHaveBeenLastCalledWith(expect.objectContaining({ room_id: 'r1', page: 1 })))
    fireEvent.change(screen.getByLabelText('Staff filter'), { target: { value: 'u1' } })
    await waitFor(() => expect(api.scans).toHaveBeenLastCalledWith(expect.objectContaining({ room_id: 'r1', user_id: 'u1' })))
    fireEvent.change(screen.getByLabelText('Period filter'), { target: { value: '30' } })
    const to = todayStr()
    await waitFor(() => expect(api.scans).toHaveBeenLastCalledWith(expect.objectContaining({ from: addDays(to, -29), to })))
    expect(api.overdue).toHaveBeenLastCalledWith({ room_id: 'r1', user_id: 'u1', from: addDays(to, -29), to })
  })

  it('export without a room asks to pick one, then downloads', async () => {
    vi.mocked(api.downloadProof).mockResolvedValue({ blob: new Blob(['x']), filename: 'proof.csv' })
    renderApp(<ProofTrail />)
    await screen.findByRole('option', { name: 'Lobby' })
    fireEvent.click(screen.getByRole('button', { name: /CSV/ }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('Choose a room to export')
    expect(api.downloadProof).not.toHaveBeenCalled()
    fireEvent.change(dialog.querySelector('select')!, { target: { value: 'r1' } })
    fireEvent.click(screen.getByRole('button', { name: /Download/ }))
    await waitFor(() => expect(api.downloadProof).toHaveBeenCalledWith(expect.objectContaining({ room_id: 'r1', format: 'csv' })))
    await waitFor(() => expect(saveBlob).toHaveBeenCalled())
  })

  it('export with a room filter set downloads directly', async () => {
    vi.mocked(api.downloadProof).mockResolvedValue({ blob: new Blob(['x']), filename: 'proof.pdf' })
    renderApp(<ProofTrail />)
    await screen.findByRole('option', { name: 'Lobby' })
    fireEvent.change(screen.getByLabelText('Room filter'), { target: { value: 'r1' } })
    fireEvent.click(screen.getByRole('button', { name: /Export PDF/ }))
    await waitFor(() => expect(api.downloadProof).toHaveBeenCalledWith(expect.objectContaining({ room_id: 'r1', format: 'pdf' })))
  })
})
