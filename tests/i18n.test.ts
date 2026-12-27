import { expect, it } from 'vitest'
import { Formatter } from '../src/renderer/src/format'
import { MESSAGES, pickLanguage } from '../src/shared/i18n'

/** Every text, with functions called on a marker. */
function texts(node: unknown, path = ''): [string, string][] {
  if (typeof node === 'string') return [[path, node]]
  if (typeof node === 'function') return [[path, (node as (s: string) => string)('§')]]
  return Object.entries(node as object).flatMap(([k, v]) => texts(v, `${path}.${k}`))
}

it.each(['es', 'ca'] as const)('%s keeps every placeholder and leaves nothing empty', (language) => {
  const en = new Map(texts(MESSAGES.en))
  for (const [path, text] of texts(MESSAGES[language])) {
    expect(text, path).not.toBe('')
    expect(text.includes('§'), path).toBe(en.get(path)!.includes('§'))
  }
})

it('picks the first supported language', () => {
  expect(pickLanguage(['fr-FR', 'ca-ES', 'es'])).toBe('ca')
  expect(pickLanguage(['de'])).toBe('en')
})

it('writes numbers the local way', () => {
  const [en, es] = [new Formatter('en'), new Formatter('es')]
  expect(en.value(24.346)).toBe('24.35')
  expect(es.value(24.346)).toBe('24,35')
  expect(es.count(20_000)).toBe('20.000')
  expect(en.value(0.0001234)).toBe('1.23e-4')
  expect(en.time(125.5, 5)).toBe('2:05.5')
  expect(es.axis([0, 0.5, 1])).toEqual(['0,0', '0,5', '1,0'])
})
