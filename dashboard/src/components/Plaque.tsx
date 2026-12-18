import { QRCodeSVG } from 'qrcode.react'
import type { Room } from '@/lib/types'
import { hhmm } from '@/lib/format'
import { useI18n } from '@/i18n'
import { BrandMark } from './Layout'

function usePlaqueSummary(): (room: Room) => string {
  const { t } = useI18n()
  return (room) => {
    const s = room.schedules.find((x) => x.is_active) ?? room.schedules[0]
    return s ? `${t(`freq.${s.frequency}`)} · \u2066${hhmm(s.window_start)}–${hhmm(s.window_end)}\u2069 · \u2068${s.assignee.name}\u2069` : t('rooms.plaque.noSchedule')
  }
}

/** Visible plaque card (screen). */
export function PlaqueCard({ room }: { room: Room }) {
  const { t } = useI18n()
  const summary = usePlaqueSummary()
  return (
    <div className="overflow-hidden rounded-card border border-line bg-surface">
      <div className="flex items-center gap-3 border-b border-line px-4 py-3">
        <BrandMark />
        <div className="min-w-0">
          <p className="truncate text-[15px] font-semibold"><bdi>{room.name}</bdi></p>
          <p className="text-xs text-mute">{t('common.floor', { n: room.floor })}</p>
        </div>
      </div>
      <div className="p-4 text-center">
        <p className="text-[13px] text-sub">{summary(room)}</p>
        <div className="mx-auto mt-3 w-fit max-w-full rounded-lg border border-line bg-white p-2 [&>svg]:h-auto [&>svg]:max-w-full" dir="ltr">
          <QRCodeSVG value={room.qr_token} size={168} level="M" marginSize={4} fgColor="#16181b" bgColor="#ffffff" title={t('rooms.plaque.qrTitle', { room: room.name })} />
        </div>
        <p dir="ltr" className="mx-auto mt-3 w-fit max-w-full break-all rounded-md bg-surface-2 px-2.5 py-1 font-mono text-xs font-medium text-ink">{room.qr_token}</p>
        <p className="mt-2 text-xs text-mute">{t('rooms.plaque.scan')}</p>
      </div>
    </div>
  )
}

/** Print-only door plaque; shown only by @media print (see index.css). */
export function PrintPlaque({ room }: { room: Room }) {
  const { t, dir } = useI18n()
  return (
    <div id="print-plaque" aria-hidden dir={dir}>
      <div style={{ width: '120mm', border: '2px solid #16181b', borderRadius: '6mm', overflow: 'hidden', textAlign: 'center', fontFamily: 'Inter, "IBM Plex Sans Arabic", sans-serif' }}>
        <div style={{ borderBottom: '2px solid #16181b', padding: '7mm', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4mm' }}>
          <BrandMark tile="#16181b" className="size-12" />
          <div style={{ textAlign: 'start' }}>
            <div style={{ fontSize: '24pt', fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.1 }}>{room.name}</div>
            <div style={{ fontSize: '12pt', color: '#5b5e63', marginTop: '1mm' }}>{t('common.floor', { n: room.floor })}</div>
          </div>
        </div>
        <div style={{ padding: '10mm' }}>
          <QRCodeSVG value={room.qr_token} size={300} level="M" marginSize={4} fgColor="#000000" bgColor="#ffffff" style={{ width: '80mm', height: '80mm' }} />
          <div dir="ltr" style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '15pt', fontWeight: 500, marginTop: '6mm' }}>{room.qr_token}</div>
          <div style={{ fontSize: '12pt', marginTop: '4mm', color: '#5b5e63' }}>{t('rooms.plaque.scan')}</div>
        </div>
      </div>
    </div>
  )
}
