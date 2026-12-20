import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { getEnv } from '../lib/env.js';
import { badRequest, fromSupabase, notFound } from '../lib/errors.js';
import { generateQrToken } from '../lib/qr.js';
import { ROOM_SELECT, SCHEDULE_COLUMNS, toRoom, toSchedule, type RoomRow, type ScheduleRow } from '../lib/rooms.js';
import { addDays, appliesOnDate, dayBounds, todayIn, toHHMM, windowFor } from '../lib/time.js';
import { authOf } from '../plugins/auth.js';
import { idParams } from '../schemas/common.js';
import {
  createRoomBody,
  createScheduleBody,
  patchRoomBody,
  patchScheduleBody,
  roomsQuery,
} from '../schemas/rooms.js';

interface MyRoomRow {
  schedule_id: string;
  room_id: string;
  name: string;
  floor: number;
  window_start: string;
  window_end: string;
  frequency: string;
  status: 'due' | 'done' | 'overdue';
  last_scan_at: string | null;
  qr_hash: string;
}

export default async function roomRoutes(instance: FastifyInstance) {
  const app = instance.withTypeProvider<ZodTypeProvider>();
  const admin = { preHandler: app.requireRole('admin') };

  // Staff: today's rooms. Never includes qr_token (only its sha256 `qr_hash`).
  app.get('/rooms/my', { preHandler: app.requireRole('staff') }, async (req) => {
    const { data, error } = await authOf(req).supabase.rpc('my_rooms_today', { p_tz: getEnv().APP_TIMEZONE });
    if (error) throw fromSupabase(error);
    return ((data ?? []) as MyRoomRow[]).map((r) => ({
      schedule_id: r.schedule_id,
      room_id: r.room_id,
      name: r.name,
      floor: r.floor,
      window_start: toHHMM(r.window_start),
      window_end: toHHMM(r.window_end),
      frequency: r.frequency,
      status: r.status,
      last_scan_at: r.last_scan_at,
      qr_hash: r.qr_hash,
    }));
  });

  app.get('/rooms', { ...admin, schema: { querystring: roomsQuery } }, async (req) => {
    const { q, floor, active, page, page_size } = req.query;
    let query = authOf(req).supabase.from('rooms').select(ROOM_SELECT, { count: 'exact' });
    if (q) query = query.ilike('name', `%${q.replace(/[%_\\]/g, '\\$&')}%`);
    if (floor !== undefined) query = query.eq('floor', floor);
    if (active !== undefined) query = query.eq('is_active', active === 'true');
    const offset = (page - 1) * page_size;
    const { data, error, count } = await query
      .order('floor')
      .order('name')
      .range(offset, offset + page_size - 1);
    if (error) throw fromSupabase(error);
    const items = ((data ?? []) as unknown as RoomRow[]).map(toRoom);
    return { items, page, page_size, total: count ?? 0 };
  });

  app.post('/rooms', { ...admin, schema: { body: createRoomBody } }, async (req, reply) => {
    // qr_token is generated in the database (BEFORE INSERT trigger, CSPRNG).
    const { data, error } = await authOf(req)
      .supabase.from('rooms')
      .insert({ name: req.body.name, floor: req.body.floor })
      .select(ROOM_SELECT)
      .single();
    if (error) throw fromSupabase(error);
    return reply.status(201).send(toRoom(data as unknown as RoomRow));
  });

  app.patch('/rooms/:id', { ...admin, schema: { params: idParams, body: patchRoomBody } }, async (req) => {
    const { supabase } = authOf(req);
    const { regenerate_qr, ...fields } = req.body;
    const update: Record<string, unknown> = { ...fields };
    if (regenerate_qr) {
      let floor = fields.floor;
      if (floor === undefined) {
        const cur = await supabase.from('rooms').select('floor').eq('id', req.params.id).maybeSingle();
        if (cur.error) throw fromSupabase(cur.error);
        if (!cur.data) throw notFound('roomNotFound');
        floor = (cur.data as { floor: number }).floor;
      }
      update['qr_token'] = generateQrToken(floor);
    }
    const { data, error } = await supabase
      .from('rooms')
      .update(update)
      .eq('id', req.params.id)
      .select(ROOM_SELECT)
      .maybeSingle();
    if (error?.code === 'PGRST116') throw notFound('roomNotFound'); // PATCH matched no row
    if (error) throw fromSupabase(error);
    if (!data) throw notFound('roomNotFound');
    return toRoom(data as unknown as RoomRow);
  });

  app.post(
    '/rooms/:id/schedules',
    { ...admin, schema: { params: idParams, body: createScheduleBody } },
    async (req, reply) => {
      const { supabase } = authOf(req);
      const room = await supabase.from('rooms').select('id').eq('id', req.params.id).maybeSingle();
      if (room.error) throw fromSupabase(room.error);
      if (!room.data) throw notFound('roomNotFound');

      const staff = await supabase.from('profiles').select('id').eq('id', req.body.assigned_to).eq('role', 'staff').maybeSingle();
      if (staff.error) throw fromSupabase(staff.error);
      if (!staff.data) throw badRequest('assigneeInvalid');

      const { data, error } = await supabase
        .from('cleaning_schedules')
        .insert({ room_id: req.params.id, ...req.body })
        .select(SCHEDULE_COLUMNS)
        .single();
      if (error) throw fromSupabase(error);
      return reply.status(201).send(toSchedule(data as unknown as ScheduleRow));
    },
  );

  app.patch('/schedules/:id', { ...admin, schema: { params: idParams, body: patchScheduleBody } }, async (req) => {
    const { supabase } = authOf(req);
    if (req.body.assigned_to) {
      const staff = await supabase.from('profiles').select('id').eq('id', req.body.assigned_to).eq('role', 'staff').maybeSingle();
      if (staff.error) throw fromSupabase(staff.error);
      if (!staff.data) throw badRequest('assigneeInvalid');
    }

    const curRes = await supabase
      .from('cleaning_schedules')
      .select(SCHEDULE_COLUMNS)
      .eq('id', req.params.id)
      .maybeSingle();
    if (curRes.error?.code === 'PGRST116') throw notFound('scheduleNotFound');
    if (curRes.error) throw fromSupabase(curRes.error);
    if (!curRes.data) throw notFound('scheduleNotFound');
    const current = curRes.data as unknown as ScheduleRow;

    const nextStart = req.body.window_start ?? toHHMM(current.window_start);
    const nextEnd = req.body.window_end ?? toHHMM(current.window_end);
    const nextFrequency = req.body.frequency ?? current.frequency;
    const ruleChanged =
      nextStart !== toHHMM(current.window_start) ||
      nextEnd !== toHHMM(current.window_end) ||
      nextFrequency !== current.frequency;

    // Version active schedules on timing/frequency changes so historical reports remain accurate
    // and the transition day is never double-counted between the old and new versions.
    if (ruleChanged && current.is_active && req.body.is_active !== false) {
      const now = new Date();
      const nowIso = now.toISOString();
      const tz = getEnv().APP_TIMEZONE;
      const today = todayIn(tz, now);

      let todayOwnedByOld = false;
      if (appliesOnDate(current.frequency, today)) {
        const oldWin = windowFor(today, toHHMM(current.window_start), toHHMM(current.window_end), tz);
        if (now.getTime() >= oldWin.end.getTime()) {
          todayOwnedByOld = true;
        } else {
          const existingScan = await supabase
            .from('scans')
            .select('id')
            .eq('room_id', current.room_id)
            .gte('scanned_at', oldWin.start.toISOString())
            .lte('scanned_at', oldWin.end.toISOString())
            .limit(1);
          if (existingScan.error) throw fromSupabase(existingScan.error);
          if ((existingScan.data ?? []).length > 0) {
            todayOwnedByOld = true;
          }
        }
      }

      const nextCreatedAt = todayOwnedByOld ? dayBounds(addDays(today, 1), tz).start.toISOString() : nowIso;

      const archive = await supabase
        .from('cleaning_schedules')
        .update({ is_active: false, deactivated_at: nowIso })
        .eq('id', current.id);
      if (archive.error) throw fromSupabase(archive.error);

      const created = await supabase
        .from('cleaning_schedules')
        .insert({
          room_id: current.room_id,
          assigned_to: req.body.assigned_to ?? current.assigned_to,
          frequency: nextFrequency,
          window_start: nextStart,
          window_end: nextEnd,
          is_active: true,
          created_at: nextCreatedAt,
        })
        .select(SCHEDULE_COLUMNS)
        .single();
      if (created.error) throw fromSupabase(created.error);
      return toSchedule(created.data as unknown as ScheduleRow);
    }

    const { data, error } = await supabase
      .from('cleaning_schedules')
      .update(req.body)
      .eq('id', req.params.id)
      .select(SCHEDULE_COLUMNS)
      .maybeSingle();
    if (error?.code === 'PGRST116') throw notFound('scheduleNotFound'); // PATCH matched no row
    if (error) throw fromSupabase(error);
    if (!data) throw notFound('scheduleNotFound');
    return toSchedule(data as unknown as ScheduleRow);
  });
}
