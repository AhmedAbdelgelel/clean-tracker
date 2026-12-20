import { toHHMM } from './time.js';

export interface ScheduleRow {
  id: string;
  room_id: string;
  assigned_to: string;
  frequency: 'daily' | 'weekdays' | 'weekends';
  window_start: string;
  window_end: string;
  is_active: boolean;
  created_at: string;
  deactivated_at?: string | null;
  assignee: { id: string; name: string } | null;
}

export interface RoomRow {
  id: string;
  name: string;
  floor: number;
  qr_token: string;
  is_active: boolean;
  created_at: string;
  deactivated_at?: string | null;
  cleaning_schedules?: ScheduleRow[];
}

export const SCHEDULE_COLUMNS =
  'id,room_id,assigned_to,frequency,window_start,window_end,is_active,created_at,deactivated_at,assignee:profiles(id,name)';
export const ROOM_SELECT = `id,name,floor,qr_token,is_active,created_at,deactivated_at,cleaning_schedules(${SCHEDULE_COLUMNS})`;

export const toSchedule = (s: ScheduleRow) => ({
  ...s,
  window_start: toHHMM(s.window_start),
  window_end: toHHMM(s.window_end),
});

export const toRoom = (r: RoomRow) => {
  const { cleaning_schedules, ...room } = r;
  const schedules = [...(cleaning_schedules ?? [])]
    .sort((a, b) => a.window_start.localeCompare(b.window_start) || a.created_at.localeCompare(b.created_at))
    .map(toSchedule);
  return { ...room, schedules };
};
