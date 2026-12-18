import { NavLink, Outlet } from 'react-router-dom'
import { DoorOpen, FileCheck2, LayoutDashboard, Languages, LogOut, Moon, Sun, type LucideIcon } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { useTheme } from '@/lib/theme'
import { useI18n, type Key } from '@/i18n'
import { useOverdueToday, useRooms } from '@/lib/queries'
import { cx, initials } from '@/lib/format'

interface NavItem {
  to: string
  label: Key
  icon: LucideIcon
  badge?: number
  badgeTone?: 'bad' | 'neutral'
}

/** CleanTrack mark: a housekeeping door hanger with a check. Tile colour follows the theme (--ct-tile). */
export function BrandMark({ className, tile = 'var(--ct-tile)' }: { className?: string; tile?: string }) {
  return (
    <svg viewBox="0 0 36 36" aria-hidden className={cx('shrink-0', className ?? 'size-7')}>
      <rect width="36" height="36" rx="9" fill={tile} />
      <path d="M14 5h8a4 4 0 0 1 4 4v18a4 4 0 0 1-4 4h-8a4 4 0 0 1-4-4V9a4 4 0 0 1 4-4Z" fill="#F5C518" />
      <circle cx="18" cy="11" r="3.2" fill={tile} />
      <rect x="18" y="10.2" width="9" height="1.6" fill={tile} />
      <path d="m13.8 21.6 3 3 5.4-6" fill="none" stroke={tile} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function Wordmark({ className }: { className?: string }) {
  return <span className={cx('text-[17px] font-bold tracking-[-0.02em]', className)}>CleanTrack</span>
}

const sideBtn =
  'flex h-9 min-w-9 items-center justify-center gap-2.5 rounded-control px-2 text-[13px] font-medium text-sub transition duration-150 ease-out hover:bg-surface-2 hover:text-ink active:scale-[0.97] md:w-full xl:justify-start xl:px-2.5'

function LangSwitch({ className }: { className?: string }) {
  const { t, lang, toggleLang } = useI18n()
  return (
    <button onClick={toggleLang} aria-label={t('nav.language')} lang={lang === 'ar' ? 'en' : 'ar'} className={className ?? sideBtn}>
      <Languages className="size-[18px] shrink-0" aria-hidden />
      <span className="hidden xl:inline">{t('nav.language')}</span>
    </button>
  )
}

export default function Layout() {
  const { auth, logout } = useAuth()
  const { theme, toggle } = useTheme()
  const { t } = useI18n()
  const rooms = useRooms()
  const overdue = useOverdueToday()
  const name = auth?.user.name ?? ''

  const items: NavItem[] = [
    { to: '/', label: 'nav.dashboard', icon: LayoutDashboard },
    { to: '/rooms', label: 'nav.rooms', icon: DoorOpen, badge: rooms.data?.length, badgeTone: 'neutral' },
    { to: '/proof', label: 'nav.proof', icon: FileCheck2, badge: overdue.data?.items.length || undefined, badgeTone: 'bad' },
  ]

  return (
    <div className="flex min-h-full flex-col bg-page md:flex-row">
      <aside className="sticky top-0 z-30 flex shrink-0 items-center gap-2 border-b border-line bg-surface px-2 py-2 md:h-dvh md:w-16 md:flex-col md:items-stretch md:gap-0 md:border-e md:border-b-0 md:p-2 xl:w-[232px] xl:p-2.5 print:hidden">
        <div className="flex items-center justify-center gap-2.5 md:h-9 xl:justify-start xl:px-2.5">
          <BrandMark />
          <Wordmark className="hidden xl:inline" />
        </div>

        <nav aria-label={t('nav.main')} className="flex flex-1 justify-center gap-0.5 md:mt-5 md:flex-none md:flex-col">
          {items.map(({ to, label, icon: Icon, badge, badgeTone }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              title={t(label)}
              className={({ isActive }) =>
                cx(
                  'group relative flex h-9 min-w-9 items-center justify-center gap-2.5 rounded-control px-2 text-[13px] font-medium transition duration-150 ease-out active:scale-[0.97] xl:justify-start xl:px-2.5',
                  isActive ? 'bg-surface-2 text-ink before:absolute before:inset-y-2 before:start-0 before:w-0.5 before:rounded-full before:bg-brand' : 'text-sub hover:bg-surface-2 hover:text-ink',
                )
              }
            >
              <Icon className="size-[18px] shrink-0" aria-hidden />
              <span className="hidden whitespace-nowrap xl:inline">{t(label)}</span>
              {badge !== undefined && (
                <span className={cx('ms-auto hidden rounded-full px-1.5 py-0.5 text-[11.5px] font-medium tabular-nums xl:inline', badgeTone === 'bad' ? 'bg-bad-bg text-bad' : 'text-mute')}>{badge}</span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="flex shrink-0 items-center md:mt-auto md:block md:border-t md:border-line md:pt-3">
          <div className="hidden items-center justify-center gap-2.5 md:flex xl:justify-start xl:px-2.5">
            <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-2 text-[11px] font-semibold text-ink" aria-hidden>
              {initials(name)}
            </div>
            <div className="hidden min-w-0 xl:block">
              <p className="truncate text-[13px] font-medium"><bdi>{name}</bdi></p>
              <p className="text-xs text-mute">{t('nav.facilityAdmin')}</p>
            </div>
          </div>
          <div className="flex gap-0.5 md:mt-2 md:block md:space-y-0.5">
            <LangSwitch />
            <button onClick={toggle} aria-label={theme === 'dark' ? t('nav.toLight') : t('nav.toDark')} className={sideBtn}>
              {theme === 'dark' ? <Sun className="size-[18px] shrink-0" /> : <Moon className="size-[18px] shrink-0" />}
              <span className="hidden xl:inline">{theme === 'dark' ? t('nav.themeLight') : t('nav.themeDark')}</span>
            </button>
            <button onClick={logout} className={sideBtn} aria-label={t('nav.signOut')}>
              <LogOut className="size-[18px] shrink-0 rtl:-scale-x-100" />
              <span className="hidden xl:inline">{t('nav.signOut')}</span>
            </button>
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1">
        <Outlet />
      </main>
    </div>
  )
}
