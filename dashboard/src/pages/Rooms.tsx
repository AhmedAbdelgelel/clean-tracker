import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { CalendarClock, DoorOpen, Printer, QrCode, RefreshCcwDot, SquarePen, UserRound } from 'lucide-react'
import { api } from '@/lib/api'
import { keys, useRooms } from '@/lib/queries'
import { cx, hhmm } from '@/lib/format'
import { useI18n } from '@/i18n'
import type { Room, Schedule } from '@/lib/types'
import { Button, Card, ConfirmDialog, EmptyState, ErrorState, FloorChip, IconButton, Ltr, PageHeader, Pill, Segmented, Skeleton, Switch } from '@/components/ui'
import { RoomFormModal, ScheduleFormModal } from '@/components/RoomForms'
import { PlaqueCard, PrintPlaque } from '@/components/Plaque'

type Modal =
  | { kind: 'room'; room?: Room }
  | { kind: 'schedule'; roomId?: string; schedule?: Schedule }
  | { kind: 'rotate'; room: Room }
  | null

export default function Rooms() {
  const qc = useQueryClient()
  const { t } = useI18n()
  const rooms = useRooms()
  const [params, setParams] = useSearchParams()
  const [floor, setFloor] = useState<'all' | number>('all')
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [modal, setModal] = useState<Modal>(params.get('new') ? { kind: 'room' } : null)

  useEffect(() => {
    if (params.get('new')) setParams({}, { replace: true })
  }, [params, setParams])

  const floors = useMemo(() => [...new Set(rooms.data?.map((r) => r.floor))].sort((a, b) => a - b), [rooms.data])
  const visible = useMemo(
    () => {
      const q = search.trim().toLowerCase()
      return (rooms.data ?? [])
        .filter((r) => (floor === 'all' || r.floor === floor) && (!q || r.name.toLowerCase().includes(q) || r.qr_token.toLowerCase().includes(q)))
        .sort((a, b) => a.floor - b.floor || a.name.localeCompare(b.name))
    },
    [rooms.data, floor, search],
  )
  const selected = visible.find((r) => r.id === selectedId) ?? visible[0] ?? null

  const toggleRoom = useMutation({
    mutationFn: (v: { room: Room; active: boolean }) => api.updateRoom(v.room.id, { is_active: v.active }),
    onSuccess: (_r, v) => {
      toast.success(t(v.active ? 'rooms.toast.activated' : 'rooms.toast.deactivated', { room: v.room.name }))
      void qc.invalidateQueries({ queryKey: keys.rooms })
    },
    onError: (e) => toast.error(e.message),
  })
  const toggleSchedule = useMutation({
    mutationFn: (v: { s: Schedule; active: boolean }) => api.updateSchedule(v.s.id, { is_active: v.active }),
    onSuccess: (_r, v) => {
      toast.success(t(v.active ? 'rooms.toast.schedActivated' : 'rooms.toast.schedDeactivated'))
      void qc.invalidateQueries({ queryKey: keys.rooms })
    },
    onError: (e) => toast.error(e.message),
  })
  const rotate = useMutation({
    mutationFn: (room: Room) => api.updateRoom(room.id, { regenerate_qr: true }),
    onSuccess: (r) => {
      toast.success(t('rooms.toast.rotated', { room: r.name }))
      void qc.invalidateQueries({ queryKey: keys.rooms })
      setModal(null)
    },
    onError: (e) => toast.error(e.message),
  })

  return (
    <>
      <div className="print:hidden">
        <PageHeader title={t('rooms.title')} sub={t('rooms.sub')}>
          <Button onClick={() => setModal({ kind: 'schedule', roomId: selected?.id })} disabled={!rooms.data?.length}>
            <CalendarClock className="size-4" /> {t('rooms.schedule')}
          </Button>
          <Button variant="primary" onClick={() => setModal({ kind: 'room' })}>
            <DoorOpen className="size-4" /> {t('rooms.newRoom')}
          </Button>
        </PageHeader>

        <div className="mx-auto grid w-full max-w-[1280px] gap-4 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_272px] 2xl:grid-cols-[minmax(0,1fr)_320px]">
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
              <h2 className="text-[13.5px] font-semibold">{t('rooms.heading')}</h2>
              <Segmented
                ariaLabel={t('rooms.filterAria')}
                value={String(floor)}
                onChange={(v) => setFloor(v === 'all' ? 'all' : Number(v))}
                options={[
                  { value: 'all', label: t('rooms.all', { n: rooms.data?.length ?? 0 }) },
                  ...floors.map((f) => ({ value: String(f), label: t('common.floor', { n: f }) })),
                ]}
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('rooms.search')}
                aria-label={t('rooms.search')}
                className="ms-auto h-8 w-full max-w-[200px] rounded-control border border-line-strong bg-surface px-2.5 text-[13px] text-ink placeholder:text-mute focus:border-ink focus:outline-none"
              />
            </div>

            {rooms.isError ? (
              <ErrorState message={rooms.error.message} onRetry={() => void rooms.refetch()} />
            ) : rooms.isLoading ? (
              <div className="space-y-3 p-4">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
            ) : visible.length === 0 ? (
              <EmptyState title={t('rooms.empty')} hint={t('rooms.emptyHint')} />
            ) : (
              <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t('rooms.heading')}>
                <table className="w-full text-start text-[13.5px]">
                  <thead className="bg-surface-2 text-xs font-medium text-sub">
                    <tr>
                      {([[DoorOpen, 'rooms.th.room', ''], [CalendarClock, 'rooms.th.schedule', ''], [UserRound, 'rooms.th.staff', ''], [QrCode, 'rooms.th.code', 'hidden lg:table-cell'], [null, 'rooms.th.active', '']] as const).map(([Icon, k, cls]) => (
                        <th key={k} className={cx('whitespace-nowrap px-2 py-2 font-medium first:ps-4', cls)}>
                          <span className="inline-flex items-center gap-1.5">{Icon && <Icon className="size-3.5" aria-hidden />}{t(k)}</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {visible.map((r) => {
                      const scheds = r.schedules.filter((s) => s.is_active)
                      return (
                        <tr
                          key={r.id}
                          onClick={() => setSelectedId(r.id)}
                          className={cx('cursor-pointer align-middle transition-colors duration-150 hover:bg-surface-2', selected?.id === r.id && 'bg-surface-2', !r.is_active && 'bg-surface-2/70')}
                        >
                          <td className="whitespace-nowrap py-2.5 ps-4 pe-3">
                            <button className="text-start font-medium" onClick={() => setSelectedId(r.id)}><bdi>{r.name}</bdi></button>
                            <span className="ms-2"><FloorChip floor={r.floor} /></span>
                          </td>
                          <td className="px-2 py-2.5 text-sub">
                            {scheds.length === 0 ? '—' : scheds.map((s) => (
                              <div key={s.id} className="flex flex-wrap items-baseline gap-x-1.5"><span className="font-medium text-ink">{t(`freq.${s.frequency}`)}</span><span className="whitespace-nowrap tabular-nums" dir="ltr">{hhmm(s.window_start)}–{hhmm(s.window_end)}</span></div>
                            ))}
                          </td>
                          <td className="px-2 py-2.5 text-sub">{scheds.length === 0 ? '—' : [...new Set(scheds.map((s) => s.assignee.name))].join(', ')}</td>
                          <td className="hidden whitespace-nowrap px-2 py-2.5 font-mono text-[11px] text-sub lg:table-cell"><Ltr>{r.qr_token}</Ltr></td>
                          <td className="whitespace-nowrap py-1.5 ps-3 pe-2">
                            <div className="flex items-center gap-1">
                            <Switch checked={r.is_active} label={t('rooms.roomActive', { room: r.name })} disabled={toggleRoom.isPending} onChange={(v) => toggleRoom.mutate({ room: r, active: v })} />
                            <IconButton label={t('rooms.editRoom', { room: r.name })} onClick={(e) => { e.stopPropagation(); setModal({ kind: 'room', room: r }) }}><SquarePen className="size-4" /></IconButton>
                            <IconButton label={t('rooms.rotateFor', { room: r.name })} onClick={(e) => { e.stopPropagation(); setModal({ kind: 'rotate', room: r }) }}><RefreshCcwDot className="size-4" /></IconButton>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <div className="space-y-6">
            <Card className="p-4">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-[13.5px] font-semibold">{t('rooms.plaque.title')}</h2>
                {selected && <Pill tone={selected.is_active ? 'ok' : 'neutral'}>{selected.is_active ? t('common.active') : t('common.inactive')}</Pill>}
              </div>
              {rooms.isLoading ? <Skeleton className="h-96" /> : selected ? (
                <>
                  <PlaqueCard room={selected} />
                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
                    <Button variant="primary" onClick={() => window.print()}><Printer className="size-4" /> {t('rooms.print')}</Button>
                    <Button onClick={() => setModal({ kind: 'rotate', room: selected })}><RefreshCcwDot className="size-4" /> {t('rooms.rotate')}</Button>
                  </div>
                </>
              ) : <EmptyState title={t('rooms.plaque.select')} hint={t('rooms.plaque.selectHint')} />}
            </Card>

            {selected && (
              <Card className="p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h2 className="flex min-w-0 items-center gap-2 text-[13.5px] font-semibold"><CalendarClock className="size-4 shrink-0 text-sub" aria-hidden /><span className="truncate">{t('rooms.sch.title', { room: selected.name })}</span></h2>
                  <Button className="h-9 shrink-0" onClick={() => setModal({ kind: 'schedule', roomId: selected.id })}>{t('common.add')}</Button>
                </div>
                {selected.schedules.length === 0 ? (
                  <p className="text-[13px] text-sub">{t('rooms.sch.none')}</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {selected.schedules.map((s) => (
                      <li key={s.id} className={cx('flex items-center gap-3 py-3', !s.is_active && 'bg-surface-2/70 rounded-lg px-2')}>
                        <div className="min-w-0 flex-1 text-[13px]">
                          <p className="font-semibold">{t(`freq.${s.frequency}`)} · <span dir="ltr">{hhmm(s.window_start)}–{hhmm(s.window_end)}</span></p>
                          <p className="truncate text-sub"><bdi>{s.assignee.name}</bdi></p>
                        </div>
                        <IconButton label={t('rooms.sch.edit')} onClick={() => setModal({ kind: 'schedule', roomId: selected.id, schedule: s })}><SquarePen className="size-4" /></IconButton>
                        <Switch checked={s.is_active} label={t('rooms.sch.active')} disabled={toggleSchedule.isPending} onChange={(v) => toggleSchedule.mutate({ s, active: v })} />
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            )}
          </div>
        </div>
      </div>

      {selected && <PrintPlaque room={selected} />}

      {modal?.kind === 'room' && <RoomFormModal room={modal.room} onClose={() => setModal(null)} onSaved={(r) => !modal.room && setSelectedId(r.id)} />}
      {modal?.kind === 'schedule' && rooms.data && <ScheduleFormModal rooms={rooms.data} roomId={modal.roomId} schedule={modal.schedule} onClose={() => setModal(null)} />}
      {modal?.kind === 'rotate' && (
        <ConfirmDialog
          title={t('rooms.rotateTitle')}
          body={t('rooms.rotateBody', { room: modal.room.name })}
          confirmLabel={t('rooms.rotateConfirm')}
          danger
          loading={rotate.isPending}
          onConfirm={() => rotate.mutate(modal.room)}
          onClose={() => setModal(null)}
        />
      )}
    </>
  )
}
