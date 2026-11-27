import { describe, expect, it } from 'vitest'
import { buildIcs, escapeIcsText, foldIcsLine } from '@/lib/ics'

describe('ics', () => {
  it('UTC の日時・CRLF で出力する', () => {
    const ics = buildIcs({
      uid: 'abc@shiori',
      start: '2026-12-03T15:00:00+09:00',
      end: '2026-12-03T16:00:00+09:00',
      summary: '渋谷店 パーソナルトレーニング1回',
      location: '東京都渋谷区1-2-3',
      now: new Date('2026-12-01T00:00:00Z'),
    })
    expect(ics).toContain('DTSTART:20261203T060000Z\r\n')
    expect(ics).toContain('DTEND:20261203T070000Z\r\n')
    expect(ics).toContain('DTSTAMP:20261201T000000Z\r\n')
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
    expect(ics.split('\r\n').every((line) => !line.includes('\n'))).toBe(true)
  })

  it('特殊文字をエスケープし、制御文字を取り除く', () => {
    expect(escapeIcsText('a,b;c\\d\ne\u0007')).toBe('a\\,b\;c\\\\d\\ne')
  })

  it('75 オクテットで折り返し、マルチバイト文字を途中で切らない', () => {
    const line = `SUMMARY:${'あ'.repeat(40)}`
    const folded = foldIcsLine(line)
    const parts = folded.split('\r\n ')
    expect(parts.length).toBeGreaterThan(1)
    for (const part of parts) expect(new TextEncoder().encode(part).length).toBeLessThanOrEqual(75)
    expect(parts.join('')).toBe(line)
  })
})
