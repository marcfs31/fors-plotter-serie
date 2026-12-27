import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SettingsFile } from '../src/ide/settingsFile'

const file = () => join(mkdtempSync(join(tmpdir(), 'fors-')), 'new folder', 'settings.json')

describe('SettingsFile', () => {
  it('keeps every value set at once', () => {
    const path = file()
    const settings = new SettingsFile(path)
    settings.set('language', '"ca"')
    settings.set('baud', '9600')
    settings.flush()
    expect(new SettingsFile(path).values).toEqual({ language: '"ca"', baud: '9600' })
  })

  it('starts afresh when the file is damaged', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'fors-')), 'settings.json')
    writeFileSync(path, '{"language":')
    expect(new SettingsFile(path).values).toEqual({})
  })
})
