import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach } from 'vitest'
import { setStoredLang } from '@/i18n/core'

class RO {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
globalThis.ResizeObserver = RO as unknown as typeof ResizeObserver
window.matchMedia ??= ((query: string) =>
  ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false, onchange: null }) as MediaQueryList) as typeof window.matchMedia

beforeEach(() => {
  setStoredLang('en')
  localStorage.clear()
  sessionStorage.clear()
  document.documentElement.className = ''
  document.documentElement.lang = ''
  document.documentElement.dir = ''
})
afterEach(cleanup)
