import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '@/test/utils'
import type { Room, ScanView } from '@/lib/types'

vi.mock('@/hooks/useLiveScans', () => ({ useLiveScans: () => true }))
vi.mock('@/lib/api', () => ({
  api: { rooms: vi.fn(), staff: vi.fn(), scans: vi.fn(), overdue: vi.fn(), verifyAudit: vi.fn() },
}))

import { api } from '@/lib/api'
import Dashboard from './Dashboard'

const sched = (id: string, room_id: string, name: string) => ({
  id,
  room_id,
  assigned_to: name,
  assignee: { id: name, name },
  frequency: 'daily' as const,
  window_start: '00:00',
  window_end: '23:59',
  is_active: true,
})
const rooms: Room[] = [
  { id: 'r1', name: 'Lobby', floor: 1, qr_token: 'CT-F1', is_active: true, created_at: '', schedules: [sched('s1', 'r1', 'Ahmed')] },
  { id: 'r2', name: 'Suite', floor: 2, qr_token: 'CT-F2', is_active: true, created_at: '', schedules: [sched('s2', 'r2', 'Sara')] },
  { id: 'r3', name: 'Closed', floor: 2, qr_token: 'CT-F2B', is_active: false, created_at: '', schedules: [sched('s3', 'r3', 'Omar')] },
]
const scan: ScanView = {
  id: 'x1',
  room: { id: 'r1', name: 'Lobby', floor: 1 },
  user: { id: 'u1', name: 'Ahmed' },
  scanned_at: new Date().toISOString(),
  synced_at: new Date().toISOString(),
  checklist: [{ label: 'a', done: true }, { label: 'b', done: false }],
  photo_signed_url: null,
  audit_hash: 'abc',
}

describe('Dashboard KPI cards', () => {
  beforeEach(() => {
    vi.mocked(api.rooms).mockResolvedValue(rooms)
    vi.mocked(api.staff).mockResolvedValue([])
    vi.mocked(api.scans).mockResolvedValue({ items: [scan], page: 1, page_size: 100, total: 1 })
    vi.mocked(api.overdue).mockResolvedValue({
      items: [{ schedule_id: 's2', room: { id: 'r2', name: 'Suite', floor: 2 }, staff: { id: 'u2', name: 'Sara' }, date: '2026-12-18', window_start: '08:00', window_end: '09:00', status: 'overdue' }],
    })
    vi.mocked(api.verifyAudit).mockResolvedValue({ valid: true, checked: 48, first_broken_id: null })
  })

  it('shows cleanings today, overdue, staff on duty and audit integrity', async () => {
    renderApp(<Dashboard />)
    const cleanings = (await screen.findByText('Cleanings Today')).closest('section')!
    await waitFor(() => expect(cleanings).toHaveTextContent(/1\s*\/ 2/)) // inactive room excluded
    expect(cleanings).toHaveTextContent('50% done')

    const overdue = screen.getByText('Overdue / Missed').closest('section')!
    await waitFor(() => expect(overdue).toHaveTextContent('1'))
    expect(overdue).toHaveTextContent('Missed or overdue today')

    const staff = screen.getByText('Staff on Duty').closest('section')!
    await waitFor(() => expect(staff).toHaveTextContent(/Ahmed, Sara\W+· Active/))
    expect(staff).toHaveTextContent('2')

    const audit = screen.getByText('Audit Integrity').closest('section')!
    await waitFor(() => expect(audit).toHaveTextContent('100%'))
    expect(audit).toHaveTextContent('48 of 48 records verified')
  })

  it('flags a broken audit chain', async () => {
    vi.mocked(api.verifyAudit).mockResolvedValue({ valid: false, checked: 10, first_broken_id: 4 })
    renderApp(<Dashboard />)
    expect(await screen.findByText('Chain broken at record #4')).toBeInTheDocument()
  })

  it('renders the live feed row with checklist progress', async () => {
    renderApp(<Dashboard />)
    expect(await screen.findByText('1/2')).toBeInTheDocument()
    expect(screen.getByText('Confirmed')).toBeInTheDocument()
  })
})
