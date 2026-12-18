import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '@/test/utils'

vi.mock('@/lib/api', () => ({
  api: { createRoom: vi.fn(), updateRoom: vi.fn(), createSchedule: vi.fn(), updateSchedule: vi.fn(), staff: vi.fn() },
}))
import { api } from '@/lib/api'
import { RoomFormModal, ScheduleFormModal } from './RoomForms'

const room = { id: 'r1', name: 'Lobby', floor: 1, qr_token: 'x', is_active: true, created_at: '', schedules: [] }

describe('RoomFormModal validation', () => {
  beforeEach(() => vi.clearAllMocks())

  it('rejects an empty name', () => {
    renderApp(<RoomFormModal onClose={() => undefined} />)
    fireEvent.click(screen.getByRole('button', { name: 'Create room' }))
    expect(screen.getByText('Name is required')).toBeInTheDocument()
    expect(api.createRoom).not.toHaveBeenCalled()
  })
  it.each([
    ['-1', 'Floor cannot be negative'],
    ['1.5', 'Floor must be a whole number'],
    ['999', 'Floor is too high'],
    ['', 'Floor must be a number'],
  ])('rejects floor "%s"', (floor, msg) => {
    renderApp(<RoomFormModal onClose={() => undefined} />)
    fireEvent.change(screen.getByLabelText('Room name'), { target: { value: 'Pantry' } })
    fireEvent.change(screen.getByLabelText('Floor'), { target: { value: floor } })
    fireEvent.click(screen.getByRole('button', { name: 'Create room' }))
    expect(screen.getByText(msg)).toBeInTheDocument()
    expect(api.createRoom).not.toHaveBeenCalled()
  })
  it('submits a trimmed name and numeric floor', async () => {
    vi.mocked(api.createRoom).mockResolvedValue(room)
    const onClose = vi.fn()
    renderApp(<RoomFormModal onClose={onClose} />)
    fireEvent.change(screen.getByLabelText('Room name'), { target: { value: '  Pantry  ' } })
    fireEvent.change(screen.getByLabelText('Floor'), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create room' }))
    await waitFor(() => expect(api.createRoom).toHaveBeenCalledWith({ name: 'Pantry', floor: 2 }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })
  it('edit mode calls updateRoom', async () => {
    vi.mocked(api.updateRoom).mockResolvedValue(room)
    renderApp(<RoomFormModal room={room} onClose={() => undefined} />)
    fireEvent.change(screen.getByLabelText('Room name'), { target: { value: 'Main Lobby' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(api.updateRoom).toHaveBeenCalledWith('r1', { name: 'Main Lobby', floor: 1 }))
  })
})

describe('ScheduleFormModal validation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(api.staff).mockResolvedValue([{ id: 'u1', email: 's@x', name: 'Sara', role: 'staff' }])
  })

  it('requires a staff member and an end time after the start', async () => {
    renderApp(<ScheduleFormModal rooms={[room]} roomId="r1" onClose={() => undefined} />)
    await screen.findByRole('option', { name: 'Sara' })
    fireEvent.change(screen.getByLabelText('Window start'), { target: { value: '10:00' } })
    fireEvent.change(screen.getByLabelText('Window end'), { target: { value: '09:00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add schedule' }))
    expect(screen.getByText('Choose a staff member')).toBeInTheDocument()
    expect(screen.getByText('End must be after start')).toBeInTheDocument()
    expect(api.createSchedule).not.toHaveBeenCalled()
  })
  it('creates a schedule for the room', async () => {
    vi.mocked(api.createSchedule).mockResolvedValue({} as never)
    renderApp(<ScheduleFormModal rooms={[room]} roomId="r1" onClose={() => undefined} />)
    await screen.findByRole('option', { name: 'Sara' })
    fireEvent.change(screen.getByLabelText('Assigned staff'), { target: { value: 'u1' } })
    fireEvent.change(screen.getByLabelText('Frequency'), { target: { value: 'weekdays' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add schedule' }))
    await waitFor(() =>
      expect(api.createSchedule).toHaveBeenCalledWith('r1', { assigned_to: 'u1', frequency: 'weekdays', window_start: '08:00', window_end: '09:00' }),
    )
  })
})
