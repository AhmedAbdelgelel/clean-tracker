type Role = 'staff' | 'admin'
export type Frequency = 'daily' | 'weekdays' | 'weekends'

export interface Profile {
  id: string
  email: string
  name: string
  role: Role
}
export interface Session {
  access_token: string
  refresh_token: string
  expires_at: number // unix seconds
}
interface Assignee {
  id: string
  name: string
}
export interface Schedule {
  id: string
  room_id: string
  assigned_to: string
  assignee: Assignee
  frequency: Frequency
  window_start: string
  window_end: string
  is_active: boolean
}
export interface Room {
  id: string
  name: string
  floor: number
  qr_token: string
  is_active: boolean
  created_at: string
  schedules: Schedule[]
}
export interface ChecklistItem {
  label: string
  done: boolean
}
export interface ScanView {
  id: string
  room: { id: string; name: string; floor: number }
  user: { id: string; name: string }
  scanned_at: string
  synced_at: string
  checklist: ChecklistItem[] | null
  photo_signed_url: string | null
  audit_hash: string | null
}
export interface Paginated<T> {
  items: T[]
  page: number
  page_size: number
  total: number
}
export interface OverdueItem {
  schedule_id: string
  room: { id: string; name: string; floor: number }
  staff: { id: string; name: string }
  date: string
  window_start: string
  window_end: string
  status: 'missed' | 'overdue'
}
export interface AuditVerify {
  valid: boolean
  checked: number
  first_broken_id: number | null
}
export interface LoginResponse {
  session: Session
  user: Profile
}
