import { useState } from 'react'
import { FileDown } from 'lucide-react'
import { useI18n } from '@/i18n'
import { Button, Modal, inputCls } from './ui'
import type { ScanView } from '@/lib/types'

type Format = 'csv' | 'pdf'

export function PhotoModal({ scan, onClose }: { scan: ScanView; onClose: () => void }) {
  const { t, fmt } = useI18n()
  const [failed, setFailed] = useState(false)
  return (
    <Modal title={`${scan.room.name} · ${fmt.dateTime(scan.scanned_at)}`} onClose={onClose} wide>
      {failed ? (
        <p className="py-8 text-center text-sm text-sub">{t('proof.photoExpired')}</p>
      ) : (
        <img src={scan.photo_signed_url ?? ''} alt={t('proof.photoAlt', { room: scan.room.name })} onError={() => setFailed(true)} className="max-h-[70vh] w-full rounded-lg object-contain" />
      )}
      {scan.checklist && (
        <ul className="mt-4 grid gap-1 text-sm sm:grid-cols-2">
          {scan.checklist.map((c) => (
            <li key={c.label} className={c.done ? 'text-ok' : 'text-sub'}>{c.done ? '✓' : '○'} {c.label}</li>
          ))}
        </ul>
      )}
    </Modal>
  )
}

export function ExportDialog({ format, rooms, onClose, onExport, busy }: { format: Format; rooms: { id: string; name: string }[]; onClose: () => void; onExport: (roomId: string) => void; busy: boolean }) {
  const { t } = useI18n()
  const [roomId, setRoomId] = useState('')
  return (
    <Modal title={t('proof.exportTitle', { fmt: format.toUpperCase() })} onClose={onClose}>
      <p className="mb-4 text-sm text-sub">{t('proof.exportHint')}</p>
      <select aria-label={t('proof.roomAria')} className={inputCls} value={roomId} onChange={(e) => setRoomId(e.target.value)}>
        <option value="">{t('form.sch.selectRoom')}</option>
        {rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
      </select>
      <div className="mt-6 flex justify-end gap-2">
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button variant="primary" disabled={!roomId} loading={busy} onClick={() => onExport(roomId)}><FileDown className="size-4" /> {t('common.download')}</Button>
      </div>
    </Modal>
  )
}

