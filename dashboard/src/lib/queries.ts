import { useQuery } from '@tanstack/react-query'
import { api } from './api'
import { addDays, todayStr } from './format'

export const keys = {
  rooms: ['rooms'] as const,
  staff: ['staff'] as const,
  audit: ['audit'] as const,
  feed: ['scans', 'feed'] as const,
  todayScans: ['scans', 'today'] as const,
  overdueToday: ['overdue', 'today'] as const,
}

export const useRooms = () => useQuery({ queryKey: keys.rooms, queryFn: api.rooms })
export const useStaff = () => useQuery({ queryKey: keys.staff, queryFn: api.staff, staleTime: 60_000 })
export const useAudit = () => useQuery({ queryKey: keys.audit, queryFn: api.verifyAudit })
export const useOverdueToday = () =>
  useQuery({
    queryKey: keys.overdueToday,
    queryFn: () => {
      const t = todayStr()
      return api.overdue({ from: t, to: t })
    },
  })
export const useTodayScans = () =>
  useQuery({
    queryKey: keys.todayScans,
    queryFn: async () => {
      const date = todayStr()
      const first = await api.scans({ from: date, to: date, page: 1, page_size: 100 })
      const items = [...first.items]
      for (let page = 2; items.length < first.total; page++) {
        const next = await api.scans({ from: date, to: date, page, page_size: 100 })
        if (!next.items.length) break
        items.push(...next.items)
      }
      return { ...first, items }
    },
  })
export const useFeed = () =>
  useQuery({ queryKey: keys.feed, queryFn: () => api.scans({ page: 1, page_size: 8 }) })

export const periodRange = (days: number): { from: string; to: string } => {
  const to = todayStr()
  return { from: addDays(to, -(days - 1)), to }
}
