import type { FastifyInstance } from 'fastify';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { langOf, tr } from '../i18n/index.js';
import { getEnv } from '../lib/env.js';
import { AppError, badRequest, fromSupabase, notFound } from '../lib/errors.js';
import { timeRange } from '../lib/query.js';
import { PHOTO_BUCKET, toScanView, toScanViews, type RawScanView, type ScanView } from '../lib/views.js';
import { authOf } from '../plugins/auth.js';
import { idParams, pagination } from '../schemas/common.js';
import { adminScansQuery, scanInput, syncBody, type ScanInput } from '../schemas/scans.js';

const MAX_PHOTO_BYTES = 4 * 1024 * 1024;

const isJpeg = (b: Buffer) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
const isPng = (b: Buffer) =>
  b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));

async function confirm(
  supabase: SupabaseClient,
  input: ScanInput,
): Promise<{ scan: ScanView; duplicate: boolean }> {
  const { data, error } = await supabase.rpc('confirm_scan', {
    p_id: input.scan_id,
    p_qr_token: input.qr_token,
    p_scanned_at: input.scanned_at,
    p_checklist: input.checklist ?? null,
  });
  if (error) throw fromSupabase(error);
  const res = data as { duplicate: boolean; scan: RawScanView };
  return { scan: await toScanView(supabase, res.scan), duplicate: res.duplicate };
}

const ADMIN_SCAN_SELECT =
  'id,scanned_at,synced_at,checklist,photo_url,room:rooms(id,name,floor),user:profiles(id,name)';

export default async function scanRoutes(instance: FastifyInstance) {
  const app = instance.withTypeProvider<ZodTypeProvider>();
  const staff = { preHandler: app.requireRole('staff') };

  app.post('/scans', { ...staff, schema: { body: scanInput } }, async (req, reply) => {
    const result = await confirm(authOf(req).supabase, req.body);
    return reply.status(result.duplicate ? 200 : 201).send(result);
  });

  // Offline queue flush: items are processed in order, one failure never blocks the rest.
  app.post('/scans/sync', { ...staff, schema: { body: syncBody } }, async (req) => {
    const { supabase } = authOf(req);
    const results: {
      scan_id: string;
      status: 'created' | 'duplicate' | 'error';
      scan?: ScanView;
      error?: string;
    }[] = [];
    for (const item of req.body.scans) {
      try {
        const r = await confirm(supabase, item);
        results.push({ scan_id: item.scan_id, status: r.duplicate ? 'duplicate' : 'created', scan: r.scan });
      } catch (e) {
        const message = e instanceof AppError ? tr(langOf(req), e.key, e.params) : tr(langOf(req), 'internal');
        if (!(e instanceof AppError)) req.log.error({ err: e }, 'scan sync item failed');
        results.push({ scan_id: item.scan_id, status: 'error', error: message });
      }
    }
    return { results };
  });

  app.post('/scans/:id/photo', { ...staff, schema: { params: idParams } }, async (req) => {
    const { supabase, userId } = authOf(req);

    const file = await req.file({ limits: { fileSize: MAX_PHOTO_BYTES, files: 1 } });
    if (!file) throw badRequest('fileRequired');
    if (file.fieldname !== 'file') throw badRequest('fileFieldName');
    if (file.mimetype !== 'image/jpeg' && file.mimetype !== 'image/png') {
      throw new AppError(415, 'fileType');
    }
    const buffer = await file.toBuffer();
    if (file.file.truncated) throw new AppError(413, 'fileTooLarge');
    if (!(file.mimetype === 'image/jpeg' ? isJpeg(buffer) : isPng(buffer))) {
      throw badRequest('fileMismatch');
    }

    // Owner check first (RLS: staff see only their own scans).
    const own = await supabase.from('scans').select('id').eq('id', req.params.id).maybeSingle();
    if (own.error) throw fromSupabase(own.error);
    if (!own.data) throw notFound('scanNotFound');

    const path = `${userId}/${req.params.id}.jpg`;
    const up = await supabase.storage.from(PHOTO_BUCKET).upload(path, buffer, {
      contentType: file.mimetype,
      upsert: false,
    });
    // A retry after a successful upload may hit the immutable object already present.
    // The RPC verifies the object exists and belongs to this scan before attaching it.
    if (up.error && Number(up.error.statusCode) !== 409 && !/already exists|duplicate/i.test(up.error.message)) throw fromSupabase(up.error);

    const { data, error } = await supabase.rpc('attach_scan_photo', { p_scan_id: req.params.id, p_path: path });
    if (error) throw fromSupabase(error);
    return { scan: await toScanView(supabase, data as RawScanView) };
  });

  app.get('/scans/my', { ...staff, schema: { querystring: pagination } }, async (req) => {
    const { page, page_size } = req.query;
    const { supabase } = authOf(req);
    const { data, error } = await supabase.rpc('my_scans', {
      p_limit: page_size,
      p_offset: (page - 1) * page_size,
    });
    if (error) throw fromSupabase(error);
    const res = data as { total: number; items: RawScanView[] };
    return { items: await toScanViews(supabase, res.items), page, page_size, total: res.total };
  });

  app.get(
    '/scans',
    { preHandler: app.requireRole('admin'), schema: { querystring: adminScansQuery } },
    async (req) => {
      const { page, page_size, room_id, user_id, from, to } = req.query;
      const { supabase } = authOf(req);
      const range = timeRange(from, to, getEnv().APP_TIMEZONE);

      let query = supabase.from('scans').select(ADMIN_SCAN_SELECT, { count: 'exact' });
      if (room_id) query = query.eq('room_id', room_id);
      if (user_id) query = query.eq('user_id', user_id);
      if (range.gte) query = query.gte('scanned_at', range.gte);
      if (range.lt) query = query.lt('scanned_at', range.lt);
      if (range.lte) query = query.lte('scanned_at', range.lte);

      const offset = (page - 1) * page_size;
      const { data, error, count } = await query
        .order('scanned_at', { ascending: false })
        .order('id')
        .range(offset, offset + page_size - 1);
      if (error) throw fromSupabase(error);
      const raws = (data ?? []) as unknown as RawScanView[];
      const hashes = new Map<string, string>();
      if (raws.length > 0) {
        const audit = await supabase
          .from('audit_log')
          .select('scan_id,hash')
          .eq('action', 'scan_confirmed')
          .in('scan_id', raws.map((r) => r.id));
        if (audit.error) throw fromSupabase(audit.error);
        for (const a of (audit.data ?? []) as { scan_id: string; hash: string }[]) hashes.set(a.scan_id, a.hash);
      }
      const items = await toScanViews(supabase, raws, hashes);
      return { items, page, page_size, total: count ?? 0 };
    },
  );
}
