import { useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { keys, useStaff } from '@/lib/queries'
import { hhmm } from '@/lib/format'
import { useI18n } from '@/i18n'
import type { Frequency, Room, Schedule } from '@/lib/types'
import { Button, Field, Modal, inputCls } from './ui'

type Errors = Record<string, string | undefined>
const flat = (e: z.ZodError): Errors => {
  const out: Errors = {}
  for (const i of e.issues) out[String(i.path[0] ?? 'form')] ??= i.message
  return out
}

type T = ReturnType<typeof useI18n>['t']
const makeRoomSchema = (t: T) =>
  z.object({
    name: z.string().trim().min(1, t('form.room.nameRequired')).max(80, t('form.room.nameMax')),
    floor: z.number({ message: t('form.room.floorNumber') }).int(t('form.room.floorInt')).min(0, t('form.room.floorMin')).max(200, t('form.room.floorMax')),
  })

export function RoomFormModal({ room, onClose, onSaved }: { room?: Room; onClose: () => void; onSaved?: (r: Room) => void }) {
  const qc = useQueryClient()
  const { t } = useI18n()
  const roomSchema = useMemo(() => makeRoomSchema(t), [t])
  const [name, setName] = useState(room?.name ?? '')
  const [floor, setFloor] = useState(room ? String(room.floor) : '1')
  const [errors, setErrors] = useState<Errors>({})

  const save = useMutation({
    mutationFn: (v: { name: string; floor: number }) => (room ? api.updateRoom(room.id, v) : api.createRoom(v)),
    onSuccess: (r) => {
      toast.success(room ? t('form.room.updated') : t('form.room.created'))
      void qc.invalidateQueries({ queryKey: keys.rooms })
      onSaved?.(r)
      onClose()
    },
    onError: (e) => toast.error(e.message),
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    const p = roomSchema.safeParse({ name, floor: floor.trim() === '' ? NaN : Number(floor) })
    if (!p.success) return setErrors(flat(p.error))
    setErrors({})
    save.mutate(p.data)
  }

  return (
    <Modal title={room ? t('form.room.editTitle') : t('form.room.newTitle')} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field label={t('form.room.name')} htmlFor="room-name" error={errors.name}>
          <input id="room-name" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={t('form.room.floor')} htmlFor="room-floor" error={errors.floor}>
          <input id="room-floor" type="number" className={inputCls} value={floor} onChange={(e) => setFloor(e.target.value)} />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" variant="primary" loading={save.isPending}>{room ? t('form.room.save') : t('form.room.create')}</Button>
        </div>
      </form>
    </Modal>
  )
}

const makeScheduleSchema = (t: T) => {
  const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, t('form.sch.timeFormat'))
  return z
    .object({
      room_id: z.string().min(1, t('form.sch.chooseRoom')),
      assigned_to: z.string().min(1, t('form.sch.chooseStaff')),
      frequency: z.enum(['daily', 'weekdays', 'weekends']),
      window_start: time,
      window_end: time,
    })
    .refine((v) => v.window_end > v.window_start, { path: ['window_end'], message: t('form.sch.endAfter') })
}

export function ScheduleFormModal({ rooms, roomId, schedule, onClose }: { rooms: Room[]; roomId?: string; schedule?: Schedule; onClose: () => void }) {
  const qc = useQueryClient()
  const { t } = useI18n()
  const scheduleSchema = useMemo(() => makeScheduleSchema(t), [t])
  const staff = useStaff()
  const [form, setForm] = useState({
    room_id: schedule?.room_id ?? roomId ?? '',
    assigned_to: schedule?.assigned_to ?? '',
    frequency: (schedule?.frequency ?? 'daily') as Frequency,
    window_start: schedule ? hhmm(schedule.window_start) : '08:00',
    window_end: schedule ? hhmm(schedule.window_end) : '09:00',
  })
  const [errors, setErrors] = useState<Errors>({})
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }))

  const save = useMutation({
    mutationFn: (v: z.infer<ReturnType<typeof makeScheduleSchema>>) => {
      const { room_id, ...body } = v
      return schedule ? api.updateSchedule(schedule.id, body) : api.createSchedule(room_id, body)
    },
    onSuccess: () => {
      toast.success(schedule ? t('form.sch.updated') : t('form.sch.added'))
      void qc.invalidateQueries({ queryKey: keys.rooms })
      onClose()
    },
    onError: (e) => toast.error(e.message),
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    const p = scheduleSchema.safeParse(form)
    if (!p.success) return setErrors(flat(p.error))
    setErrors({})
    save.mutate(p.data)
  }

  return (
    <Modal title={schedule ? t('form.sch.editTitle') : t('form.sch.addTitle')} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field label={t('form.sch.room')} htmlFor="sch-room" error={errors.room_id}>
          <select id="sch-room" className={inputCls} value={form.room_id} disabled={!!schedule || !!roomId} onChange={(e) => set('room_id', e.target.value)}>
            <option value="">{t('form.sch.selectRoom')}</option>
            {rooms.map((r) => <option key={r.id} value={r.id}>{r.name} ({t('common.floor', { n: r.floor })})</option>)}
          </select>
        </Field>
        <Field label={t('form.sch.staff')} htmlFor="sch-staff" error={errors.assigned_to ?? (staff.isError ? t('form.sch.staffError') : undefined)}>
          <select id="sch-staff" className={inputCls} value={form.assigned_to} onChange={(e) => set('assigned_to', e.target.value)} disabled={staff.isLoading}>
            <option value="">{staff.isLoading ? t('form.sch.loadingStaff') : t('form.sch.selectStaff')}</option>
            {staff.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Field label={t('form.sch.frequency')} htmlFor="sch-freq" error={errors.frequency}>
          <select id="sch-freq" className={inputCls} value={form.frequency} onChange={(e) => set('frequency', e.target.value as Frequency)}>
            {(['daily', 'weekdays', 'weekends'] as const).map((f) => <option key={f} value={f}>{t(`freq.${f}`)}</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('form.sch.start')} htmlFor="sch-start" error={errors.window_start}>
            <input id="sch-start" type="time" className={inputCls} value={form.window_start} onChange={(e) => set('window_start', e.target.value)} />
          </Field>
          <Field label={t('form.sch.end')} htmlFor="sch-end" error={errors.window_end}>
            <input id="sch-end" type="time" className={inputCls} value={form.window_end} onChange={(e) => set('window_end', e.target.value)} />
          </Field>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" variant="primary" loading={save.isPending}>{schedule ? t('form.sch.save') : t('form.sch.add')}</Button>
        </div>
      </form>
    </Modal>
  )
}
