import { createContext, useContext } from 'react'
import { type Language, MESSAGES, type Messages } from '../../shared/i18n'
import { Formatter } from './format'

export interface Texts {
  t: Messages
  format: Formatter
  language: Language
}

export function textsFor(language: Language): Texts {
  return { t: MESSAGES[language], format: new Formatter(language), language }
}

export const TextsContext = createContext<Texts>(textsFor('en'))

export const useTexts = (): Texts => useContext(TextsContext)

/** Values without a label are stored as "Value 1", so files read the same in every language. */
export function signalName(t: Messages, name: string): string {
  const n = /^Value (\d+)$/.exec(name)?.[1]
  return n ? t.value(n) : name
}
