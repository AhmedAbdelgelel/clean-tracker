import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { getEnv } from '../lib/env.js';
import { badRequest, fromSupabase, notFound } from '../lib/errors.js';
import { langOf } from '../i18n/index.js';
import { renderProofPdf } from '../lib/pdf.js';
import { fetchOwnProfile } from '../lib/profile.js';
import {
  buildProofReport,
  proofCsv,
  proofFilename,
  type ChainStatus,
  type ProofAudit,
  type ProofScheduleInput,
} from '../lib/proofReport.js';
import { fetchAll } from '../lib/query.js';
import { addDays, dayBounds, findMissedDays, toLocalDate, todayIn, type ScheduleLike } from '../lib/time.js';
import { authOf } from '../plugins/auth.js';
import { overdueQuery, proofQuery } from '../schemas/reports.js';

interface ScheduleWithRefs extends ScheduleLike {
  assigned_to: string;
  is_active?: boolean;
  room: { id: string; name: string; floor: number; is_active?: boolean; deactivated_at?: string | null } | null;
  staff: { id: string; name: string } | null;
}

interface ProofScanRow {
  id: string;
  scanned_at: string;
  synced_at: string;
  checklist: { label: string; done: boolean }[] | null;
  photo_url: string | null;
  user: { name: string } | null;
}

interface AuditRow extends ProofAudit {
  scan_id: string;
}

export default async function reportRoutes(instance: FastifyInstance) {
  const app = instance.withTypeProvider<ZodTypeProvider>();
  const admin = { preHandler: app.requireRole('admin') };

  app.get('/reports/overdue', { ...admin, schema: { querystring: overdueQuery } }, async (req) => {
    const tz = getEnv().APP_TIMEZONE;
    const { supabase } = authOf(req);
    const today = todayIn(tz);
    const to = req.query.to ? toLocalDate(req.query.to, tz) : today;
    const from = req.query.from ? toLocalDate(req.query.from, tz) : addDays(to, -6);
    if (from > to || (Date.parse(to) - Date.parse(from)) / 86_400_000 > 92) throw badRequest('rangeInvalid', { days: 92 });

    let sq = supabase
      .from('cleaning_schedules')
      .select('id,room_id,assigned_to,frequency,window_start,window_end,is_active,created_at,deactivated_at,room:rooms!inner(id,name,floor,is_active,deactivated_at),staff:profiles!inner(id,name)');
    if (req.query.room_id) sq = sq.eq('room_id', req.query.room_id);
    if (req.query.user_id) sq = sq.eq('assigned_to', req.query.user_id);
    const sres = await sq;
    if (sres.error) throw fromSupabase(sres.error);
    const schedules = ((sres.data ?? []) as unknown as ScheduleWithRefs[]).map((s) => ({
      ...s,
      room_deactivated_at: s.room?.deactivated_at ?? null,
    }));
    if (schedules.length === 0) return { items: [] };

    const roomIds = [...new Set(schedules.map((s) => s.room_id))];
    const start = dayBounds(from, tz).start.toISOString();
    const end = dayBounds(to, tz).end.toISOString();
    const scanRows = await fetchAll<{ room_id: string; scanned_at: string }>((a, b) =>
      supabase
        .from('scans')
        .select('room_id,scanned_at')
        .in('room_id', roomIds)
        .gte('scanned_at', start)
        .lt('scanned_at', end)
        .order('scanned_at')
        .order('id')
        .range(a, b),
    );
    const byRoom = new Map<string, Date[]>();
    for (const s of scanRows) {
      const list = byRoom.get(s.room_id) ?? [];
      list.push(new Date(s.scanned_at));
      byRoom.set(s.room_id, list);
    }

    const items = findMissedDays(schedules, byRoom, from, to, tz).flatMap((m) => {
      const s = schedules.find((x) => x.id === m.schedule_id);
      if (!s?.room || !s.staff) return [];
      return [
        {
          schedule_id: m.schedule_id,
          room: s.room,
          staff: s.staff,
          date: m.date,
          window_start: m.window_start,
          window_end: m.window_end,
          status: m.status,
        },
      ];
    });
    items.sort((a, b) => b.date.localeCompare(a.date) || a.window_start.localeCompare(b.window_start) || a.room.name.localeCompare(b.room.name));
    return { items };
  });

  app.get('/reports/proof', { ...admin, schema: { querystring: proofQuery } }, async (req, reply) => {
    const tz = getEnv().APP_TIMEZONE;
    const { supabase, userId, email } = authOf(req);
    const lang = langOf(req);
    const { room_id, format } = req.query;
    const from = toLocalDate(req.query.from, tz);
    const to = toLocalDate(req.query.to, tz);

    const roomRes = await supabase.from('rooms').select('id,name,floor,deactivated_at').eq('id', room_id).maybeSingle();
    if (roomRes.error) throw fromSupabase(roomRes.error);
    if (!roomRes.data) throw notFound('roomNotFound');
    const room = roomRes.data as { id: string; name: string; floor: number; deactivated_at?: string | null };

    const bounds = { start: dayBounds(from, tz).start.toISOString(), end: dayBounds(to, tz).end.toISOString() };
    const scans = await fetchAll<ProofScanRow>((a, b) =>
      supabase
        .from('scans')
        .select('id,scanned_at,synced_at,checklist,photo_url,user:profiles(name)')
        .eq('room_id', room_id)
        .gte('scanned_at', bounds.start)
        .lt('scanned_at', bounds.end)
        .order('scanned_at')
        .order('id')
        .range(a, b) as unknown as PromiseLike<{ data: ProofScanRow[] | null; error: { message?: string } | null }>,
    );

    const auditByScan = new Map<string, ProofAudit[]>();
    for (let i = 0; i < scans.length; i += 100) {
      const ids = scans.slice(i, i + 100).map((s) => s.id);
      const rows = await fetchAll<AuditRow>((a, b) =>
        supabase.from('audit_log').select('id,scan_id,action,created_at,prev_hash,hash').in('scan_id', ids).order('id').range(a, b),
      );
      for (const r of rows) {
        const list = auditByScan.get(r.scan_id) ?? [];
        list.push({ id: r.id, action: r.action, created_at: r.created_at, prev_hash: r.prev_hash, hash: r.hash });
        auditByScan.set(r.scan_id, list);
      }
    }

    const sres = await supabase
      .from('cleaning_schedules')
      .select('id,room_id,frequency,window_start,window_end,created_at,deactivated_at,staff:profiles(name)')
      .eq('room_id', room_id);
    if (sres.error) throw fromSupabase(sres.error);
    const schedules: ProofScheduleInput[] = ((sres.data ?? []) as unknown as (Omit<ProofScheduleInput, 'staff_name' | 'room_deactivated_at'> & { staff: { name: string } | null })[]).map(
      ({ staff, ...s }) => ({ ...s, room_deactivated_at: room.deactivated_at ?? null, staff_name: staff?.name ?? '' }),
    );

    const chainRes = await supabase.rpc('verify_audit_chain');
    if (chainRes.error) throw fromSupabase(chainRes.error);
    const chain = chainRes.data as ChainStatus;
    const me = await fetchOwnProfile(supabase, userId, email);

    const report = buildProofReport({
      room,
      from,
      to,
      timeZone: tz,
      now: new Date(),
      generatedBy: me.name,
      schedules,
      scans: scans.map((s) => ({
        id: s.id,
        scanned_at: s.scanned_at,
        synced_at: s.synced_at,
        checklist: s.checklist,
        has_photo: !!s.photo_url,
        staff_name: s.user?.name ?? '',
        audit: auditByScan.get(s.id) ?? [],
      })),
      chain,
    });

    const filename = proofFilename(room.name, from, to, format);
    reply.header('Content-Disposition', `attachment; filename="${filename}"`).header('Cache-Control', 'no-store');
    if (format === 'csv') return reply.type('text/csv; charset=utf-8').send(proofCsv(report, lang));
    return reply.type('application/pdf').send(await renderProofPdf(report, lang));
  });
}
