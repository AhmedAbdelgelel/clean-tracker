export interface Profile {
  id: string;
  email: string;
  name: string;
  role: 'staff' | 'admin';
}

export interface Session {
  access_token: string;
  refresh_token: string;
  /** unix seconds */
  expires_at: number;
}

export type RoomStatus = 'due' | 'done' | 'overdue';

export interface MyRoom {
  schedule_id: string;
  room_id: string;
  name: string;
  floor: number;
  window_start: string;
  window_end: string;
  frequency: 'daily' | 'weekdays' | 'weekends';
  status: RoomStatus;
  last_scan_at: string | null;
  qr_hash: string;
}

export interface ChecklistItem {
  label: string;
  done: boolean;
}

export interface ScanInput {
  scan_id: string;
  qr_token: string;
  scanned_at: string;
  checklist?: ChecklistItem[];
}

export interface ScanView {
  id: string;
  room: { id: string; name: string; floor: number };
  user: { id: string; name: string };
  scanned_at: string;
  synced_at: string;
  checklist: ChecklistItem[] | null;
  photo_signed_url: string | null;
  audit_hash: string | null;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  page_size: number;
  total: number;
}

export interface AuthResult {
  user: Profile;
  session: Session;
}

export interface RegisterResult {
  user: Profile;
  session: Session | null;
}

export interface CreateScanResult {
  scan: ScanView;
  duplicate: boolean;
}

export type SyncStatus = 'created' | 'duplicate' | 'error';

export interface SyncResultItem {
  scan_id: string;
  status: SyncStatus;
  scan?: ScanView;
  error?: string | { message?: string };
  code?: string;
  status_code?: number;
  retryable?: boolean;
}

export interface SyncResponse {
  results: SyncResultItem[];
}
