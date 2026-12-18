import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlarmClock, ArrowRight, DoorOpen, FileDown, Link2, Radio, SprayCan, UserRoundCheck } from 'lucide-react'
import { useAudit, useFeed, useOverdueToday, useRooms, useStaff, useTodayScans } from '@/lib/queries'
import { useLiveScans } from '@/hooks/useLiveScans'
import { appliesToday, cairoHHMM, cx, hhmm } from '@/lib/format'
import { useI18n } from '@/i18n'
import { Button, Card, EmptyState, ErrorState, FloorChip, Ltr, PageHeader, Pill, Skeleton } from '@/components/ui'
import type { Room, ScanView, Schedule } from '@/lib/types'

interface Slot {
  room: Room
  schedule: Schedule
  done: boolean
}

function buildSlots(rooms: Room[], scans: ScanView[]): Slot[] {
  return rooms
    .filter((r) => r.is_active)
    .flatMap((room) =>
      room.schedules
        .filter((s) => s.is_active && appliesToday(s.frequency))
        .map((schedule) => ({
          room,
          schedule,
          done: scans.some((sc) => {
            if (sc.room.id !== room.id) return false
            const t = cairoHHMM(sc.scanned_at)
            return t >= hhmm(schedule.window_start) && t <= hhmm(schedule.window_end)
          }),
        })),
    )
}

function Kpi({ title, icon, children, caption, badge }: { title: string; icon: React.ReactNode; children: React.ReactNode; caption: string; badge?: React.ReactNode }) {
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div className="flex items-center gap-1.5 text-sub">
          <span className="shrink-0" aria-hidden>{icon}</span>
          <h2 className="text-[12.5px] font-medium">{title}</h2>
        </div>
        {badge}
      </div>
      <div className="mt-2">{children}</div>
      <p className="mt-0.5 line-clamp-2 text-xs text-mute">{caption}</p>
    </Card>
  )
}

export default function Dashboard() {
  const navigate = useNavigate()
  const { t, fmt } = useI18n()
  const rooms = useRooms()
  useStaff() // warms the cache used to enrich live scan rows
  const today = useTodayScans()
  const feed = useFeed()
  const overdue = useOverdueToday()
  const audit = useAudit()
  const live = useLiveScans()
  const seen = useRef<Set<string> | null>(null)
  const [fresh, setFresh] = useState<Set<string>>(new Set())
  useEffect(() => {
    const items = feed.data?.items
    if (!items) return
    const ids = items.map((i) => i.id)
    if (!seen.current) {
      seen.current = new Set(ids)
      return
    }
    const known = seen.current
    const added = ids.filter((id) => !known.has(id))
    if (added.length) {
      added.forEach((id) => known.add(id))
      setFresh(new Set(added))
    }
  }, [feed.data])

  const slots = useMemo(() => (rooms.data && today.data ? buildSlots(rooms.data, today.data.items) : []), [rooms.data, today.data])
  const doneCount = slots.filter((s) => s.done).length
  const pct = slots.length ? Math.round((doneCount / slots.length) * 100) : 0
  const onDuty = useMemo(() => {
    const m = new Map<string, string>()
    slots.forEach((s) => m.set(s.schedule.assignee.id, s.schedule.assignee.name))
    return [...m.values()]
  }, [slots])
  const floors = useMemo(() => {
    const m = new Map<number, { total: number; done: number }>()
    const seen = new Set<string>()
    slots.forEach((s) => {
      const key = `${s.room.id}`
      const f = m.get(s.room.floor) ?? { total: 0, done: 0 }
      if (!seen.has(key)) {
        f.total += 1
        seen.add(key)
      }
      m.set(s.room.floor, f)
    })
    slots.forEach((s) => {
      if (s.done) {
        const f = m.get(s.room.floor)
        if (f && !seen.has(`d${s.room.id}`)) {
          f.done += 1
          seen.add(`d${s.room.id}`)
        }
      }
    })
    return [...m.entries()].sort((a, b) => a[0] - b[0])
  }, [slots])

  const kpiLoading = rooms.isLoading || today.isLoading
  const overdueItems = overdue.data?.items ?? []

  return (
    <>
      <PageHeader title={t('dash.title')} sub={fmt.longDate()}>
        <Button onClick={() => navigate('/proof')}>
          <FileDown className="size-4" /> {t('dash.export')}
        </Button>
        <Button variant="primary" onClick={() => navigate('/rooms?new=1')}>
          <DoorOpen className="size-4" /> {t('dash.newRoom')}
        </Button>
      </PageHeader>

      <div className="mx-auto w-full max-w-[1280px] space-y-4 p-4 sm:p-6">
        {rooms.isError || today.isError ? (
          <Card>
            <ErrorState message={(rooms.error ?? today.error)?.message ?? t('common.unknownError')} onRetry={() => { void rooms.refetch(); void today.refetch() }} />
          </Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi
              title={t('dash.kpi.cleanings')} icon={<SprayCan className="size-4" />}
              badge={!kpiLoading && <Pill tone="ok" dot>{t('dash.kpi.done', { n: pct })}</Pill>}
              caption={t('dash.kpi.cleaningsCap')}
            >
              {kpiLoading ? (
                <Skeleton className="h-8 w-24" />
              ) : (
                <div className="flex items-end justify-between gap-3">
                  <p className="text-[26px] font-semibold leading-8 tabular-nums">
                    {doneCount} <span className="text-base font-normal text-mute">/ {slots.length}</span>
                  </p>
                  <div className="hidden h-6 items-end gap-0.5 xl:flex" aria-hidden>
                    {slots.slice(0, 8).map((s) => (
                      <span key={s.schedule.id} className={cx('w-1.5 rounded-full', s.done ? 'h-6 bg-primary' : 'h-3 bg-line-strong')} />
                    ))}
                  </div>
                </div>
              )}
            </Kpi>
            <Kpi title={t('dash.kpi.overdue')} icon={<AlarmClock className="size-4" />} caption={t('dash.kpi.overdueCap')}>
              {overdue.isLoading ? <Skeleton className="h-8 w-16" /> : <p className="text-[26px] font-semibold leading-8 tabular-nums text-bad">{overdue.isError ? '–' : overdueItems.length}</p>}
            </Kpi>
            <Kpi title={t('dash.kpi.staff')} icon={<UserRoundCheck className="size-4" />} caption={onDuty.length ? t('dash.kpi.staffCap', { names: `\u2068${onDuty.join(', ')}\u2069` }) : t('dash.kpi.staffNone')}>
              {kpiLoading ? <Skeleton className="h-8 w-16" /> : <p className="text-[26px] font-semibold leading-8 tabular-nums">{onDuty.length}</p>}
            </Kpi>
            <Kpi
              title={t('dash.kpi.audit')}
              icon={<Link2 className="size-4" />}
              caption={audit.data ? (audit.data.valid ? t('dash.kpi.auditOk', { n: audit.data.checked }) : t('dash.kpi.auditBroken', { id: audit.data.first_broken_id ?? 0 })) : audit.isError ? t('dash.kpi.auditUnavailable') : t('dash.kpi.auditChecking')}
            >
              {audit.isLoading ? <Skeleton className="h-8 w-24" /> : <p className={cx('text-[26px] font-semibold leading-8 tabular-nums', audit.data?.valid ? 'text-ok' : 'text-bad')}>{audit.isError ? '–' : (audit.data?.valid ? '100%' : '-')}</p>}
            </Kpi>
          </div>
        )}

        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2.3fr)_minmax(0,1fr)]">
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
              <div className="flex items-center gap-2">
                <span className={cx('size-2 rounded-full', live ? 'bg-ok' : 'bg-mute')} aria-hidden />
                <Radio className="size-4 text-sub" aria-hidden /><h2 className="text-[13.5px] font-semibold">{t('dash.feed.title')}</h2>
                <Pill tone="neutral">{live ? t('dash.feed.live') : t('dash.feed.connecting')}</Pill>
              </div>
              <Link to="/proof" className="flex items-center gap-1 text-[13px] font-medium text-sub transition-colors duration-150 hover:text-ink">
                {t('dash.feed.viewAll')} <ArrowRight className="size-3.5 rtl:rotate-180" />
              </Link>
            </div>
            {feed.isError ? (
              <ErrorState message={feed.error.message} onRetry={() => void feed.refetch()} />
            ) : feed.isLoading ? (
              <div className="space-y-3 p-4">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-8 w-full" />)}</div>
            ) : feed.data && feed.data.items.length === 0 ? (
              <EmptyState title={t('dash.feed.empty')} hint={t('dash.feed.emptyHint')} />
            ) : (
              <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t('dash.feed.title')}>
                <table className="w-full text-start text-[13.5px]">
                  <thead className="bg-surface-2 text-xs font-medium text-sub">
                    <tr>
                      {(['dash.feed.room', 'dash.feed.staff', 'dash.feed.scanned', 'dash.feed.checklist', 'dash.feed.status'] as const).map((h) => (
                        <th key={h} className="whitespace-nowrap px-4 py-2 font-medium">{t(h)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {feed.data?.items.map((s) => (
                      <tr key={s.id} className={cx('transition-colors duration-150 hover:bg-surface-2', fresh.has(s.id) && 'flash-new')}>
                        <td className="whitespace-nowrap px-4 py-2.5">
                          <span className="font-semibold"><bdi>{s.room.name}</bdi></span> {s.room.floor > 0 && <FloorChip floor={s.room.floor} />}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-sub"><bdi>{s.user.name}</bdi></td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-sub">{fmt.dateTime(s.scanned_at)}</td>
                        <td className="px-4 py-2.5 font-medium tabular-nums">{s.checklist ? `${s.checklist.filter((c) => c.done).length}/${s.checklist.length}` : '–'}</td>
                        <td className="px-4 py-2.5"><Pill tone="ok" dot>{t('common.confirmed')}</Pill></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <div className="space-y-4">
            <Card>
              <div className="flex items-center justify-between border-b border-line px-4 py-3">
                <h2 className="text-[13.5px] font-semibold">{t('dash.attention.title')}</h2>
                {overdueItems.length > 0 && <Pill tone="bad">{t('dash.attention.count', { n: overdueItems.length })}</Pill>}
              </div>
              {overdue.isError ? (
                <ErrorState message={overdue.error.message} onRetry={() => void overdue.refetch()} />
              ) : overdue.isLoading ? (
                <div className="space-y-3 p-4"><Skeleton className="h-10" /><Skeleton className="h-10" /></div>
              ) : overdueItems.length === 0 ? (
                <EmptyState title={t('dash.attention.clear')} hint={t('dash.attention.clearHint')} icon={<AlarmClock className="size-6" />} />
              ) : (
                <ul className="divide-y divide-line">
                  {overdueItems.map((o) => (
                    <li key={`${o.schedule_id}-${o.date}`} className="px-5 py-2.5">
                      <p className="font-semibold"><bdi>{o.room.name}</bdi></p>
                      <p className="text-[12.5px] text-sub">
                        {t('common.floor', { n: o.room.floor })} · {o.status === 'missed' ? t('dash.attention.missed') : t('dash.attention.overdue')} <span dir="ltr">{hhmm(o.window_start)}–{hhmm(o.window_end)}</span> · <bdi>{o.staff.name}</bdi>
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card>
              <div className="border-b border-line px-4 py-3"><h2 className="text-[13.5px] font-semibold">{t('dash.floors.title')}</h2></div>
              {kpiLoading ? (
                <div className="space-y-4 p-4"><Skeleton className="h-8" /><Skeleton className="h-8" /></div>
              ) : floors.length === 0 ? (
                <EmptyState title={t('dash.floors.none')} />
              ) : (
                <div className="space-y-4 p-4">
                  {floors.map(([floor, f]) => {
                    const p = f.total ? Math.round((f.done / f.total) * 100) : 0
                    return (
                      <div key={floor}>
                        <div className="flex justify-between text-[13px]">
                          <span className="font-semibold">{t('common.floor', { n: floor })}</span>
                          <span className="text-sub">{t('dash.floors.rooms', { done: f.done, total: f.total })} · <b className="text-ink"><Ltr>{p}%</Ltr></b></span>
                        </div>
                        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={p} aria-valuemin={0} aria-valuemax={100} aria-label={t('dash.floors.aria', { n: floor })}>
                          <div className={cx('h-full rounded-full', 'bg-primary')} style={{ width: `${p}%` }} />
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </Card>
          </div>
        </div>
      </div>
    </>
  )
}
