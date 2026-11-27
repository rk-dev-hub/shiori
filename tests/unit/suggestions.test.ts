import { describe, expect, it } from 'vitest'
import { pickAlternatives } from '@/features/suggestions/alternatives'
import {
  type SlotConditions,
  clampToBookable,
  matchesConditions,
  timeBandOf,
  weekdayIndex,
  widenSteps,
} from '@/features/suggestions/conditions'
import { paceFacts, paceTemplate, usesOnlyKnownNumbers } from '@/features/suggestions/pace'
import { pickSlots } from '@/features/suggestions/pick-slots'

const NOW = new Date('2026-12-01T00:00:00+09:00') // 火曜日

const base: SlotConditions = { dateFrom: '2026-12-01', dateTo: '2026-12-14', weekdays: null, timeFrom: null, timeTo: null }

describe('conditions', () => {
  it('曜日は JST の日付から 0=日〜6=土', () => {
    expect(weekdayIndex('2026-12-01')).toBe(2)
    expect(weekdayIndex('2026-12-06')).toBe(0)
  })

  it('時間帯は 12 時・17 時で区切る', () => {
    expect(timeBandOf('11:30')).toBe('morning')
    expect(timeBandOf('12:00')).toBe('afternoon')
    expect(timeBandOf('16:59')).toBe('afternoon')
    expect(timeBandOf('17:00')).toBe('evening')
  })

  it('期間を予約できる範囲に収め、14 日ずつ最大 2 区間に分ける', () => {
    expect(clampToBookable({ ...base, dateFrom: '2026-11-20', dateTo: '2027-03-01' }, '2026-12-01', '2027-01-30')).toEqual([
      { from: '2026-12-01', to: '2026-12-14' },
      { from: '2026-12-15', to: '2026-12-28' },
    ])
    expect(clampToBookable({ ...base, dateFrom: '2026-12-03', dateTo: '2026-12-05' }, '2026-12-01', '2027-01-30')).toEqual([
      { from: '2026-12-03', to: '2026-12-05' },
    ])
  })

  it('予約できる範囲の外だけなら問い合わせない', () => {
    expect(clampToBookable({ ...base, dateFrom: '2027-02-01', dateTo: '2027-02-10' }, '2026-12-01', '2027-01-30')).toEqual([])
  })

  it('曜日・時間帯（終わりは含まない）で絞る', () => {
    const conditions = { ...base, weekdays: [1, 2, 3, 4, 5], timeFrom: '18:00', timeTo: '24:00' }
    expect(matchesConditions('2026-12-01T18:00:00+09:00', conditions)).toBe(true)
    expect(matchesConditions('2026-12-01T17:30:00+09:00', conditions)).toBe(false)
    expect(matchesConditions('2026-12-05T18:00:00+09:00', conditions)).toBe(false) // 土曜
    expect(matchesConditions('2026-12-15T18:00:00+09:00', conditions)).toBe(false) // 期間外
  })

  it('UTC の時刻で受け取っても JST で判定する', () => {
    // 2026-12-01 18:00 JST = 09:00Z
    expect(matchesConditions('2026-12-01T09:00:00Z', { ...base, timeFrom: '18:00', timeTo: '24:00' })).toBe(true)
  })

  it('候補がないときは時間帯 → 期間 → 曜日の順に広げる', () => {
    const steps = widenSteps({ ...base, weekdays: [6], timeFrom: '10:00', timeTo: '12:00' })
    expect(steps).toEqual([
      { ...base, weekdays: [6], timeFrom: '08:00', timeTo: '14:00' },
      { ...base, dateTo: '2026-12-21', weekdays: [6], timeFrom: '08:00', timeTo: '14:00' },
      { ...base, dateTo: '2026-12-21', weekdays: null, timeFrom: '08:00', timeTo: '14:00' },
    ])
  })

  it('時間帯を広げても 0 時〜24 時を超えない', () => {
    expect(widenSteps({ ...base, timeFrom: '01:00', timeTo: '23:00' })[0]).toMatchObject({ timeFrom: '00:00', timeTo: '24:00' })
  })
})

describe('pickSlots', () => {
  const slot = (date: string, time: string) => `${date}T${time}:00+09:00`

  it('1 日 1 枠ずつ早い順に、最大 5 件', () => {
    const slots = ['02', '03', '04', '05', '07', '08'].flatMap((d) => [slot(`2026-12-${d}`, '10:00'), slot(`2026-12-${d}`, '11:00')])
    const picked = pickSlots(slots, base, NOW)
    expect(picked).toEqual(['02', '03', '04', '05', '07'].map((d) => slot(`2026-12-${d}`, '10:00')))
  })

  it('日数が足りなければ、同じ日の別の時間帯で埋める（同じ時間帯は重ねない）', () => {
    const slots = [slot('2026-12-02', '10:00'), slot('2026-12-02', '10:30'), slot('2026-12-02', '14:00'), slot('2026-12-02', '19:00')]
    expect(pickSlots(slots, base, NOW)).toEqual([slot('2026-12-02', '10:00'), slot('2026-12-02', '14:00'), slot('2026-12-02', '19:00')])
  })

  it('過去の枠・条件外の枠・重複は除く', () => {
    const slots = [slot('2026-11-30', '10:00'), slot('2026-12-02', '10:00'), slot('2026-12-02', '10:00'), slot('2026-12-20', '10:00')]
    expect(pickSlots(slots, base, NOW)).toEqual([slot('2026-12-02', '10:00')])
  })
})

describe('pickAlternatives', () => {
  const around = '2026-12-03T15:00:00+09:00'

  it('近い順に 3 件を選び、時刻順に並べる（元の枠と過去は除く）', () => {
    const slots = [
      '2026-11-30T15:00:00+09:00',
      '2026-12-03T15:00:00+09:00',
      '2026-12-03T14:00:00+09:00',
      '2026-12-03T16:30:00+09:00',
      '2026-12-04T15:00:00+09:00',
      '2026-12-03T10:00:00+09:00',
    ]
    expect(pickAlternatives(slots, around, NOW)).toEqual([
      '2026-12-03T10:00:00+09:00',
      '2026-12-03T14:00:00+09:00',
      '2026-12-03T16:30:00+09:00',
    ])
  })

  it('同じ近さなら先の日時を優先する', () => {
    const slots = ['2026-12-03T14:00:00+09:00', '2026-12-03T16:00:00+09:00']
    expect(pickAlternatives(slots, around, NOW, 1)).toEqual(['2026-12-03T16:00:00+09:00'])
  })
})

describe('pace', () => {
  const input = { planName: 'ダイエット1ヶ月コース', totalCount: 8, remainingCount: 5, bookableCount: 4, today: '2026-12-01' }

  it('単発のチケットには出さない', () => {
    expect(paceFacts({ ...input, totalCount: 1, remainingCount: 1, bookableCount: 1, expiresAt: '2026-12-31' })).toBeNull()
  })

  it('期限までの日数を回数で割って判定する', () => {
    expect(paceFacts({ ...input, expiresAt: '2026-12-31T23:59:59+09:00' })).toEqual({
      planName: input.planName,
      bookableCount: 4,
      reservedCount: 1,
      daysLeft: 31,
      intervalDays: 7,
      status: 'ON_TRACK',
    })
    expect(paceFacts({ ...input, expiresAt: '2026-12-16' })?.status).toBe('TIGHT')
    expect(paceFacts({ ...input, expiresAt: '2026-12-08' })?.status).toBe('AT_RISK')
  })

  it('期限なし・使い切りはテンプレートを出さない', () => {
    const noExpiry = paceFacts({ ...input, expiresAt: null })!
    expect(noExpiry.status).toBe('NO_EXPIRY')
    expect(paceTemplate(noExpiry)).toBeNull()
    expect(paceFacts({ ...input, bookableCount: 0, expiresAt: '2026-12-31' })?.status).toBe('DONE')
  })

  it('テンプレートは事実の数字だけを使う', () => {
    const facts = paceFacts({ ...input, expiresAt: '2026-12-31' })!
    expect(paceTemplate(facts)).toBe('期限まで31日。7日に1回のペースで使い切れます')
    expect(usesOnlyKnownNumbers(paceTemplate(facts)!, facts)).toBe(true)
    expect(usesOnlyKnownNumbers('あと１０日です', facts)).toBe(false)
  })
})
