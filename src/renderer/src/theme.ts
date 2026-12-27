import { useEffect, useState } from 'react'

export type ThemeChoice = 'system' | 'light' | 'dark'
export type Theme = 'light' | 'dark'

/**
 * Signal colours, in fixed order, starting at Fors Signal Blue. Neighbours were checked
 * for colour-blind separation on each theme's chart surface.
 */
const SERIES: Record<Theme, string[]> = {
  light: ['#2D5BFF', '#F47230', '#00B894', '#F2A600', '#EE7FAC', '#008A17', '#9A5BE0', '#EC4647'],
  dark: ['#4F78FF', '#E76624', '#00A888', '#D28E05', '#E24D8B', '#0AAC23', '#9887EF', '#EB6263']
}
/** After eight signals the colours repeat with a different dash, never alone. */
const DASHES: number[][] = [[], [10, 5], [3, 4], [12, 4, 3, 4]]

export function seriesStyle(id: number, theme: Theme): { color: string; dash: number[] } {
  const colors = SERIES[theme]
  return {
    color: colors[id % colors.length]!,
    dash: DASHES[Math.floor(id / colors.length) % DASHES.length]!
  }
}

export const CHART_INK: Record<Theme, { surface: string; text: string; ink: string; line: string }> = {
  light: { surface: '#FFFFFF', text: '#4A5163', ink: '#10131C', line: '#DDE0EA' },
  dark: { surface: '#10131C', text: '#AAB0C4', ink: '#EEF0F8', line: '#2A2F44' }
}

/** Inside an IDE the page follows the IDE, which marks its theme on the body. */
function hostIsDark(media: MediaQueryList): boolean {
  const { classList } = document.body
  if (classList.contains('vscode-light')) return false
  return classList.contains('vscode-dark') || classList.contains('vscode-high-contrast') || media.matches
}

export function useTheme(choice: ThemeChoice): Theme {
  const query = '(prefers-color-scheme: dark)'
  const [systemDark, setSystemDark] = useState(() => hostIsDark(matchMedia(query)))
  useEffect(() => {
    const media = matchMedia(query)
    const update = (): void => setSystemDark(hostIsDark(media))
    const body = new MutationObserver(update)
    body.observe(document.body, { attributeFilter: ['class'] })
    media.addEventListener('change', update)
    return () => {
      body.disconnect()
      media.removeEventListener('change', update)
    }
  }, [])
  const theme = choice === 'system' ? (systemDark ? 'dark' : 'light') : choice
  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])
  return theme
}
