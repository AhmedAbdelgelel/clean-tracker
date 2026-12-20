import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ChevronLeft, ChevronRight, FileDown, FileSpreadsheet, Image as ImageIcon, ShieldAlert, ShieldCheck } from 'lucide-react'
import { api, saveBlob } from '@/lib/api'
import { periodRange, useAudit, useRooms, useStaff } from '@/lib/queries'
import { cx, hhmm } from '@/lib/format'
import { useI18n } from '@/i18n'
import { Button, Card, EmptyState, ErrorState, FloorChip, Ltr, PageHeader, Pill, Segmented, Skeleton, inputCls } from '@/components/ui'
import type { ScanView } from '@/lib/types'
import { ExportDialog, PhotoModal } from '@/components/ProofDialogs'

/** Filter-bar selects size to their content (inputCls is full-width for forms). */
const filterCls = inputCls.replace('w-full', 'w-auto')

const PERIODS = [
  { value: '1', label: 'proof.today' },
  { value: '7', label: 'proof.last7' },
  { value: '30', label: 'proof.last30' },
] as const
const PAGE_SIZE = 20

type Tab = 'scans' | 'overdue'
type Format = 'csv' | 'pdf'

export default function ProofTrail() {
  const { t, fmt } = useI18n()
  const rooms = useRooms()
  const staff = useStaff()
  const audit = useAudit()
  const [tab, setTab] = useState<Tab>('scans')
  const [roomId, setRoomId] = useState('')
  const [userId, setUserId] = useState('')
  const [period, setPeriod] = useState<string>('7')
  const [page, setPage] = useState(1)
  const [photo, setPhoto] = useState<ScanView | null>(null)
  const [exportFmt, setExportFmt] = useState<Format | null>(null)

  const range = periodRange(Number(period))
  const scans = useQuery({
    queryKey: ['scans', 'list', roomId, userId, period, page],
    queryFn: () => api.scans({ room_id: roomId, user_id: userId, ...range, page, page_size: PAGE_SIZE }),
  })
  const overdue = useQuery({
    queryKey: ['overdue', 'list', roomId, userId, period],
    queryFn: () => api.overdue({ room_id: roomId, user_id: userId, ...range }),
  })

  const exp = useMutation({
    mutationFn: async (v: { format: Format; roomId: string }) => {
      const { blob, filename } = await api.downloadProof({ room_id: v.roomId, format: v.format, ...range })
      saveBlob(blob, filename)
    },
    onSuccess: (_d, v) => {
      toast.success(t('proof.downloaded', { fmt: v.format.toUpperCase() }))
      setExportFmt(null)
    },
    onError: (e) => toast.error(e.message),
  })

  function startExport(format: Format) {
    if (roomId) exp.mutate({ format, roomId })
    else setExportFmt(format)
  }

  async function reverify() {
    const r = await audit.refetch()
    if (r.data) r.data.valid ? toast.success(t('proof.verifiedToast', { n: r.data.checked })) : toast.error(t('proof.brokenToast', { id: r.data.first_broken_id ?? 0 }))
    else toast.error(t('proof.verifyFailed'))
  }

  const total = scans.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const overdueItems = overdue.data?.items ?? []
  const reset = <T,>(set: (v: T) => void) => (v: T) => {
    set(v)
    setPage(1)
  }

  const a = audit.data
  return (
    <>
      <PageHeader title={t('proof.title')} sub={t('proof.sub')} />

      <div className="mx-auto w-full max-w-[1280px] space-y-4 p-4 sm:p-6">
        <div
          role="status"
          className={cx('flex flex-wrap items-center gap-3 rounded-card border border-line px-4 py-3', audit.isError || (a && !a.valid) ? 'bg-bad-bg' : 'bg-surface')}
        >
          {audit.isError || (a && !a.valid) ? <ShieldAlert className="size-5 text-bad" aria-hidden /> : <ShieldCheck className="size-5 text-ok" aria-hidden />}
          <div className="min-w-0 flex-1">
            {audit.isLoading ? (
              <Skeleton className="h-8 w-full max-w-72" />
            ) : audit.isError ? (
              <p className="text-[13.5px] font-semibold text-bad">{t('proof.bannerUnavailable', { msg: audit.error.message })}</p>
            ) : a && a.valid ? (
              <>
                <p className="text-[13.5px] font-semibold">{t('proof.bannerOk', { n: a.checked })}</p>
                <p className="text-xs text-mute">{t('proof.bannerOkSub', { time: fmt.time(new Date(audit.dataUpdatedAt).toISOString()) })}</p>
              </>
            ) : a ? (
              <>
                <p className="text-[13.5px] font-semibold text-bad">{t('proof.bannerBad', { id: a.first_broken_id ?? 0 })}</p>
                <p className="text-xs text-mute">{t('proof.bannerBadSub', { n: a.checked })}</p>
              </>
            ) : null}
          </div>
          <Button onClick={() => void reverify()} loading={audit.isFetching}>
            <ShieldCheck className="size-4" /> {t('proof.reverify')}
          </Button>
        </div>

        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 border-b border-line p-4">
            <Segmented<Tab>
              ariaLabel={t('proof.tabView')}
              value={tab}
              onChange={setTab}
              options={[
                { value: 'scans', label: `${t('proof.tabScans')}${scans.data ? ` (${total})` : ''}` },
                { value: 'overdue', label: `${t('proof.tabOverdue')}${overdue.data ? ` (${overdueItems.length})` : ''}` },
              ]}
            />
            <select aria-label={t('proof.roomFilter')} className={filterCls + " max-w-full"} value={roomId} onChange={(e) => reset(setRoomId)(e.target.value)}>
              <option value="">{t('proof.allRooms')}</option>
              {rooms.data?.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            <select aria-label={t('proof.staffFilter')} className={filterCls + " max-w-full"} value={userId} onChange={(e) => reset(setUserId)(e.target.value)}>
              <option value="">{t('proof.allStaff')}</option>
              {staff.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select aria-label={t('proof.periodFilter')} className={filterCls + " max-w-full"} value={period} onChange={(e) => reset(setPeriod)(e.target.value)}>
              {PERIODS.map((p) => <option key={p.value} value={p.value}>{t(p.label)}</option>)}
            </select>
            <div className="flex flex-wrap gap-2 sm:ms-auto">
              <Button onClick={() => startExport('csv')} loading={exp.isPending && exp.variables?.format === 'csv'}><FileSpreadsheet className="size-4" /> {t('proof.csv')}</Button>
              <Button variant="primary" onClick={() => startExport('pdf')} loading={exp.isPending && exp.variables?.format === 'pdf'}><FileDown className="size-4" /> {t('proof.pdf')}</Button>
            </div>
          </div>

          {tab === 'scans' ? (
            scans.isError ? (
              <ErrorState message={scans.error.message} onRetry={() => void scans.refetch()} />
            ) : scans.isLoading ? (
              <div className="space-y-3 p-4">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
            ) : scans.data && scans.data.items.length === 0 ? (
              <EmptyState title={t('proof.empty')} hint={t('proof.emptyHint')} />
            ) : (
              <>
                <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t('proof.tabScans')}>
                  <table className="w-full text-start text-[13.5px]">
                    <thead className="bg-surface-2 text-xs font-medium text-sub">
                      <tr>{(['scanId', 'room', 'staff', 'scanned', 'status', 'proof', 'hash'] as const).map((h) => <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">{t(`proof.th.${h}`)}</th>)}</tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {scans.data?.items.map((s) => (
                        <tr key={s.id} className="transition-colors duration-150 hover:bg-surface-2">
                          <td className="px-3 py-2.5 font-mono text-xs text-sub" ><Ltr title={s.id}>{s.id.slice(0, 13)}…</Ltr></td>
                          <td className="whitespace-nowrap px-3 py-2.5"><span className="font-semibold"><bdi>{s.room.name}</bdi></span> <FloorChip floor={s.room.floor} /></td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-sub"><bdi>{s.user.name}</bdi></td>
                          <td className="whitespace-nowrap px-3 py-2.5">{fmt.dateTime(s.scanned_at)}<div className="text-xs text-mute">{t('proof.synced', { time: fmt.time(s.synced_at) })}</div></td>
                          <td className="px-3 py-2.5"><Pill tone="ok" dot>{t('common.confirmed')}</Pill></td>
                          <td className="whitespace-nowrap px-3 py-2.5">
                            <span className={cx('font-medium tabular-nums', s.photo_signed_url && 'me-2')}>{s.checklist ? `${s.checklist.filter((c) => c.done).length}/${s.checklist.length}` : '–'}</span>
                            {s.photo_signed_url && (
                              <Button className="h-7 px-2.5 text-xs" onClick={() => setPhoto(s)}><ImageIcon className="size-4" /> {t('proof.viewPhoto')}</Button>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs font-medium text-ok">{s.audit_hash ? <Ltr title={s.audit_hash}>{`#${s.audit_hash.slice(0, 8)}`}</Ltr> : <span className="text-mute">—</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="flex items-center justify-between border-t border-line px-4 py-2.5 text-[13px] text-sub">
                  <span>{t('proof.page', { p: page, n: pages, total })}</span>
                  <div className="flex gap-2">
                    <Button className="h-7 px-2.5 text-xs" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label={t('proof.prev')}><ChevronLeft className="size-4 rtl:rotate-180" /></Button>
                    <Button className="h-7 px-2.5 text-xs" disabled={page >= pages} onClick={() => setPage(page + 1)} aria-label={t('proof.next')}><ChevronRight className="size-4 rtl:rotate-180" /></Button>
                  </div>
                </div>
              </>
            )
          ) : overdue.isError ? (
            <ErrorState message={overdue.error.message} onRetry={() => void overdue.refetch()} />
          ) : overdue.isLoading ? (
            <div className="space-y-3 p-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
          ) : overdueItems.length === 0 ? (
            <EmptyState title={t('proof.overdueEmpty')} hint={t('proof.overdueEmptyHint')} />
          ) : (
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t('proof.tabOverdue')}>
              <table className="w-full text-start text-[13.5px]">
                <thead className="bg-surface-2 text-xs font-medium text-sub">
                  <tr>{(['room', 'staff', 'date', 'window', 'status'] as const).map((h) => <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">{t(`proof.th.${h}`)}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {overdueItems.map((o) => (
                    <tr key={`${o.schedule_id}-${o.date}`} className="transition-colors duration-150 hover:bg-surface-2">
                      <td className="px-3 py-2.5"><span className="font-semibold"><bdi>{o.room.name}</bdi></span> <FloorChip floor={o.room.floor} /></td>
                      <td className="px-3 py-2.5 text-sub"><bdi>{o.staff.name}</bdi></td>
                      <td className="px-3 py-2.5">{fmt.day(o.date)}</td>
                      <td className="px-3 py-2.5" dir="ltr">{hhmm(o.window_start)}–{hhmm(o.window_end)}</td>
                      <td className="px-3 py-2.5"><Pill tone="bad" dot>{o.status === 'missed' ? t('dash.attention.missed') : t('dash.attention.overdue')}</Pill></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {photo && <PhotoModal scan={photo} onClose={() => setPhoto(null)} />}
      {exportFmt && rooms.data && (
        <ExportDialog format={exportFmt} rooms={rooms.data} busy={exp.isPending} onClose={() => setExportFmt(null)} onExport={(id) => exp.mutate({ format: exportFmt, roomId: id })} />
      )}
    </>
  )
}
