import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { tStatic } from '@/i18n/core'
import { useAuth } from '@/lib/auth'
import { getRealtimeClient } from '@/lib/supabase'
import { keys } from '@/lib/queries'
import { todayStr } from '@/lib/format'
import type { ChecklistItem, Paginated, Profile, Room, ScanView } from '@/lib/types'

interface RawScan {
  id: string
  room_id: string
  user_id: string
  scanned_at: string
  synced_at: string
  checklist: ChecklistItem[] | null
}

function isRawScan(v: unknown): v is RawScan {
  if (typeof v !== 'object' || v === null) return false
  const o = v as Record<string, unknown>
  return typeof o.id === 'string' && typeof o.room_id === 'string' && typeof o.user_id === 'string' && typeof o.scanned_at === 'string' && Number.isFinite(Date.parse(o.scanned_at))
}

/** Subscribes to INSERT on public.scans and merges new rows into the cached feed. Returns connection state. */
export function useLiveScans(): boolean {
  const { auth } = useAuth()
  const qc = useQueryClient()
  const [live, setLive] = useState(false)
  const token = auth?.session.access_token

  useEffect(() => {
    if (!auth) return
    let cancelled = false
    let cleanup: (() => void) | undefined

    function onInsert(raw: unknown) {
      if (!isRawScan(raw)) return
      const room = qc.getQueryData<Room[]>(keys.rooms)?.find((r) => r.id === raw.room_id)
      const staff = qc.getQueryData<Profile[]>(keys.staff)?.find((p) => p.id === raw.user_id)
      if (!room) void qc.invalidateQueries({ queryKey: keys.rooms })
      const view: ScanView = {
        id: raw.id,
        room: { id: raw.room_id, name: room?.name ?? 'Room', floor: room?.floor ?? 0 },
        user: { id: raw.user_id, name: staff?.name ?? 'Staff member' },
        scanned_at: raw.scanned_at,
        synced_at: raw.synced_at,
        checklist: raw.checklist,
        photo_signed_url: null,
        audit_hash: null,
      }
      const known = qc.getQueryData<Paginated<ScanView>>(keys.feed)?.items.some((s) => s.id === view.id)
      const merge = (limit?: number) => (old: Paginated<ScanView> | undefined) => {
        if (!old || old.items.some((s) => s.id === view.id)) return old
        const items = [view, ...old.items].sort((a, b) => Date.parse(b.scanned_at) - Date.parse(a.scanned_at))
        return { ...old, items: limit ? items.slice(0, limit) : items, total: old.total + 1 }
      }
      qc.setQueryData<Paginated<ScanView>>(keys.feed, merge(8))
      // Offline scans can arrive days later; only the scan's actual Cairo date counts for today.
      if (todayStr(new Date(view.scanned_at)) === todayStr()) {
        qc.setQueryData<Paginated<ScanView>>(keys.todayScans, merge())
      }
      void qc.invalidateQueries({ queryKey: keys.overdueToday })
      void qc.invalidateQueries({ queryKey: keys.audit })
      if (!known) toast.info(tStatic('dash.feed.toast', { staff: view.user.name, room: view.room.name }))
    }

    void getRealtimeClient(auth.session)
      .then((client) => {
        if (cancelled) return
        const channel = client
          .channel('scans-feed')
          .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'scans' }, (p) => onInsert(p.new))
          .subscribe((status) => setLive(status === 'SUBSCRIBED'))
        cleanup = () => void client.removeChannel(channel)
      })
      .catch(() => setLive(false))

    return () => {
      cancelled = true
      cleanup?.()
      setLive(false)
    }
    // re-subscribe when the access token changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, qc])

  return live
}
