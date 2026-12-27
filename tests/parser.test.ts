import { describe, expect, it } from 'vitest'
import { GAP, LineParser, LineSplitter } from '../src/core/parser'

const parse = (...lines: string[]) => {
  const p = new LineParser()
  return lines.map((l) => p.parse(l))
}
const fields = (line: string) => {
  const r = parse(line)[0]!
  return r.kind === 'data' ? r.fields : r.kind
}

describe('Arduino protocol', () => {
  it.each([
    ['10', [['Value 1', 10]]],
    ['1 2\t3', null],
    ['1,2,3', [['Value 1', 1], ['Value 2', 2], ['Value 3', 3]]],
    ['1 -2.5 3e2', [['Value 1', 1], ['Value 2', -2.5], ['Value 3', 300]]],
    ['1, 2, ', [['Value 1', 1], ['Value 2', 2]]],
    ['Value:377\tAVG5:431.01', [['Value', 377], ['AVG5', 431.01]]],
    ['a:1,b:2 c:3', [['a', 1], ['b', 2], ['c', 3]]],
    ['Label 1:10', [['Label 1', 10]]],
    ['Room temp: 21.5, Hum: 40', [['Room temp', 21.5], ['Hum', 40]]]
  ])('%j', (line, expected) => {
    if (expected) expect(fields(line)).toEqual(expected)
    else expect(fields(line)).toEqual([['Value 1', 1], ['Value 2', 2], ['Value 3', 3]])
  })

  it('names values from a label line, colon or CSV style', () => {
    expect(parse('Label 1:', '10')[1]).toMatchObject({ fields: [['Label 1', 10]] })
    expect(parse('Label 1:\tLabel 2:', '1\t2')[1]).toMatchObject({ fields: [['Label 1', 1], ['Label 2', 2]] })
    expect(parse('temp,hum', '1,2', '3,4')[2]).toMatchObject({ fields: [['temp', 3], ['hum', 4]] })
    expect(parse('Min Max', '1 2')[1]).toMatchObject({ fields: [['Min', 1], ['Max', 2]] })
  })

  it('does not take a message for names', () => {
    expect(parse('WiFi connected', 'Starting', '1 2')[2]).toMatchObject({ fields: [['Value 1', 1], ['Value 2', 2]] })
    expect(parse('WiFi connected', '1')[1]).toMatchObject({ fields: [['Value 1', 1]] })
  })
})

describe('beyond the protocol', () => {
  it.each([
    ['temp=21.5 hum=40', [['temp', 21.5], ['hum', 40]]],
    ['Temp: 21.5 C Hum: 40 %', [['Temp', 21.5], ['Hum', 40]]],
    ['Temp:21.5°C, Hum:40%', [['Temp', 21.5], ['Hum', 40]]],
    ['{"t":1.5,"on":true,"imu":{"x":-1,"y":null}}', [['t', 1.5], ['on', 1], ['imu.x', -1], ['imu.y', GAP]]],
    ['12:34:56.789 -> temp:5', [['temp', 5]]],
    ['temp:nan,hum:40', [['temp', GAP], ['hum', 40]]],
    ['1,,3', [['Value 1', 1], ['Value 2', GAP], ['Value 3', 3]]],
    ['__proto__:1', [['__proto__', 1]]]
  ])('%j', (line, expected) => expect(fields(line)).toEqual(expected))

  it.each(['', '# note: 5', '// x:1', 'IP: 192.168.1.5', 'http://a.b', '{}', ',,,', 'Ready', '12:34:56'])(
    'keeps %j out of the plot',
    (line) => expect(fields(line)).toBeTypeOf('string')
  )

  it('stays fast on noise', () => {
    const t = performance.now()
    fields('a:'.repeat(2048))
    fields('x '.repeat(2048))
    fields('1'.repeat(4096) + 'x')
    expect(performance.now() - t).toBeLessThan(200)
  })
})

describe('LineSplitter', () => {
  it('joins chunks and handles CRLF split between them', () => {
    const s = new LineSplitter()
    expect(s.push('1\r\n2\r')).toEqual(['1'])
    expect(s.push('\n3')).toEqual(['2'])
    expect(s.flush()).toBe('3')
  })
  it('bounds the buffer', () => {
    const s = new LineSplitter()
    s.push('x'.repeat(100_000))
    expect(s.flush()!.length).toBeLessThanOrEqual(4096)
  })
})
