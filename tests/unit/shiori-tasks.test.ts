import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetEnvForTest } from '@/lib/env'
import type { CustomerTicket, StoreDetail } from '@/lib/types'

const getAvailabilityRange = vi.fn()
vi.mock('@/lib/store-api', () => ({ getAvailabilityRange: (...args: unknown[]) => getAvailabilityRange(...args) }))

const { quickBook, paceComment, polishNotes } = await import('@/features/shiori/tasks')
const { callShiori } = await import('@/features/shiori/client')
const { resetQuotaForTest } = await import('@/features/shiori/rate-limit')
const { parseRequestSchema } = await import('@/features/shiori/schemas')

const STORE: StoreDetail = {
  id: '11111111-1111-4111-8111-111111111111',
  name: '渋谷店',
  address: null,
  phone: null,
  business_hours: null,
  booking_settings: { slot_interval_minutes: 30, min_lead_minutes: 120, max_advance_days: 60, cancel_deadline_hours: 24 },
}

const ticket = (planId: string, name: string): CustomerTicket => ({
  id: `t-${planId}`,
  store_id: STORE.id,
  store_name: STORE.name,
  ticket_plan_id: planId,
  plan_name: name,
  duration_minutes: 60,
  total_count: 8,
  remaining_count: 8,
  bookable_count: 8,
  expires_at: null,
})

const PLAN_A = '22222222-2222-4222-8222-222222222222'
const PLAN_B = '33333333-3333-4333-8333-333333333333'
const NOW = new Date('2026-12-01T09:00:00+09:00')

function setEnv(values: Record<string, string>) {
  Object.assign(process.env, values)
  resetEnvForTest()
}

beforeEach(() => {
  resetQuotaForTest()
  getAvailabilityRange.mockReset()
})

afterEach(() => {
  setEnv({ SHIORI_FAKE: '0', ANTHROPIC_API_KEY: '', SHIORI_AI_DAILY_LIMIT: '30' })
})

describe('callShiori', () => {
  it('キーがなければ呼ばずに NO_KEY', async () => {
    const result = await callShiori({
      feature: 'PARSE_REQUEST',
      accountId: 'a',
      system: 's',
      data: {},
      schema: parseRequestSchema,
    })
    expect(result).toEqual({ ok: false, reason: 'NO_KEY' })
  })

  it('1 日の上限を超えたら RATE_LIMITED', async () => {
    setEnv({ SHIORI_FAKE: '1', SHIORI_AI_DAILY_LIMIT: '1' })
    const first = await polishNotes({ accountId: 'a', text: 'よろしく', planName: null })
    const second = await polishNotes({ accountId: 'a', text: 'よろしく', planName: null })
    expect(first.ok).toBe(true)
    expect(second).toEqual({ ok: false, reason: 'RATE_LIMITED' })
  })

  it('使い切りの案内は、本人が頼む機能とは別に数える（案内で上限を使い切らない）', async () => {
    setEnv({ SHIORI_FAKE: '1', SHIORI_AI_DAILY_LIMIT: '1' })
    const pace = await callShiori({ feature: 'PACE_COMMENT', accountId: 'a', system: 's', data: {}, schema: parseRequestSchema })
    expect(pace).not.toEqual({ ok: false, reason: 'RATE_LIMITED' })
    const polished = await polishNotes({ accountId: 'a', text: 'よろしく', planName: null })
    expect(polished.ok).toBe(true)
  })
})

describe('quickBook（フェイクの AI）', () => {
  beforeEach(() => setEnv({ SHIORI_FAKE: '1' }))

  it('チケットが複数で指定がなければ聞き返す', async () => {
    const result = await quickBook({
      token: 't',
      accountId: 'a',
      store: STORE,
      tickets: [ticket(PLAN_A, '回数券'), ticket(PLAN_B, '単発')],
      staff: [],
      text: '来週の午後',
      now: NOW,
    })
    expect(result).toMatchObject({ kind: 'CLARIFY', choices: ['回数券', '単発'] })
    expect(getAvailabilityRange).not.toHaveBeenCalled()
  })

  it('答えを受けて空き枠を探し、確認画面へのリンクを返す（ID は AI に渡さない）', async () => {
    getAvailabilityRange.mockResolvedValue({
      days: [
        { date: '2026-12-02', slots: ['2026-12-02T10:00:00+09:00', '2026-12-02T13:00:00+09:00'] },
        { date: '2026-12-03', slots: ['2026-12-03T14:00:00+09:00'] },
      ],
    })
    const result = await quickBook({
      token: 't',
      accountId: 'a',
      store: STORE,
      tickets: [ticket(PLAN_A, '回数券'), ticket(PLAN_B, '単発')],
      staff: [],
      text: '午後',
      previousQuestion: 'どのチケットでご予約しますか？',
      previousAnswer: '単発',
      now: NOW,
    })
    expect(result.kind).toBe('CANDIDATES')
    if (result.kind !== 'CANDIDATES') return
    expect(result.planName).toBe('単発')
    expect(result.candidates.map((c) => c.startAt)).toEqual(['2026-12-02T13:00:00+09:00', '2026-12-03T14:00:00+09:00'])
    expect(result.candidates[0].href).toBe(`/stores/${STORE.id}/book?plan=${PLAN_B}&staff=any&date=2026-12-02&time=13%3A00`)
    expect(getAvailabilityRange.mock.calls[0][3]).toEqual({ ticketPlanId: PLAN_B, staffId: undefined })
  })

  it('候補がなければ条件を広げて探す', async () => {
    getAvailabilityRange.mockResolvedValue({ days: [{ date: '2026-12-02', slots: ['2026-12-02T10:30:00+09:00'] }] })
    const result = await quickBook({
      token: 't',
      accountId: 'a',
      store: STORE,
      tickets: [ticket(PLAN_A, '回数券')],
      staff: [],
      text: '午後がいい',
      now: NOW,
    })
    expect(result).toMatchObject({ kind: 'CANDIDATES', widened: true })
  })

  it('予約と関係のない文には案内を返す', async () => {
    const result = await quickBook({
      token: 't',
      accountId: 'a',
      store: STORE,
      tickets: [ticket(PLAN_A, '回数券')],
      staff: [],
      text: '明日の天気は？',
      now: NOW,
    })
    expect(result.kind).toBe('MESSAGE')
  })
})

describe('paceComment', () => {
  const facts = {
    planName: '回数券',
    bookableCount: 4,
    reservedCount: 0,
    daysLeft: 31,
    intervalDays: 7,
    status: 'ON_TRACK' as const,
  }

  it('キーがなければテンプレート', async () => {
    expect(await paceComment('a', facts, NOW)).toBe('期限まで31日。7日に1回のペースで使い切れます')
  })

  it('AI の一言を使う（数字を作っていないもの）', async () => {
    setEnv({ SHIORI_FAKE: '1' })
    expect(await paceComment('b', { ...facts, daysLeft: 30 }, NOW)).toBe('期限までに無理なく使い切れるペースです')
  })
})
