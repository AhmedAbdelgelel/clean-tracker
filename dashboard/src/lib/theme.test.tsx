import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ThemeProvider, useTheme } from './theme'

function Probe() {
  const { theme, toggle } = useTheme()
  return <button onClick={toggle}>{theme}</button>
}

describe('theme toggle', () => {
  it('toggles the dark class and persists the choice', () => {
    render(<ThemeProvider><Probe /></ThemeProvider>)
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByRole('button')).toHaveTextContent('dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(localStorage.getItem('ct-theme')).toBe('dark')
    fireEvent.click(screen.getByRole('button'))
    expect(localStorage.getItem('ct-theme')).toBe('light')
  })
  it('starts from the stored theme', () => {
    localStorage.setItem('ct-theme', 'dark')
    render(<ThemeProvider><Probe /></ThemeProvider>)
    expect(screen.getByRole('button')).toHaveTextContent('dark')
  })
})
