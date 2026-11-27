import 'server-only'

import {
  type SlotConditions,
  clampToBookable,
  widenSteps,
} from '@/features/suggestions/conditions'
import { pickSlots } from '@/features/suggestions/pick-slots'
import { type PaceFacts, paceTemplate, usesOnlyKnownNumbers } from '@/features/suggestions/pace'
import { STAFF_ANY, bookingHref } from '@/lib/booking'
import { addDaysIso, formatJstTime, toJstIsoDate, todayJst } from '@/lib/datetime'
import { getAvailabilityRange } from '@/lib/store-api'
import type { CustomerTicket, StoreDetail, StoreStaff } from '@/lib/types'
import { type ShioriFailure, callShiori } from './client'
import { PACE_COMMENT_SYSTEM, PARSE_REQUEST_SYSTEM, POLISH_NOTES_SYSTEM } from './prompts'
import { paceCommentSchema, parseRequestSchema, polishNotesSchema } from './schemas'

const WEEKDAY_LABELS = ['日', '月', '火', '水', '木', '金', '土']

export interface QuickBookCandidate {
  startAt: string
  /** そのまま「予約内容の確認」へ進むリンク */
  href: string
}

export type QuickBookResult =
  | {
      kind: 'CANDIDATES'
      note: string
      planName: string
      staffName: string
      /** 条件を広げて見つけた候補か */
      widened: boolean
      candidates: QuickBookCandidate[]
    }
  | { kind: 'CLARIFY'; question: string; choices: string[] }
  | { kind: 'MESSAGE'; message: string }
  | { kind: 'UNAVAILABLE'; reason: ShioriFailure }

/**
 * ひとこと予約。Shiori は自由文を条件にするだけで、空き枠を探して候補を選ぶのはコード。
 * ID は AI に見せず、仮のキー（p1, s1 …）にして渡し、ここで戻す。
 */
export async function quickBook(input: {
  token: string
  accountId: string
  store: StoreDetail
  tickets: CustomerTicket[]
  staff: StoreStaff[]
  text: string
  previousQuestion?: string
  previousAnswer?: string
  now?: Date
}): Promise<QuickBookResult> {
  const now = input.now ?? new Date()
  const today = todayJst(now)
  const lastBookableDate = addDaysIso(today, input.store.booking_settings.max_advance_days)
  const planKeys = input.tickets.map((ticket, index) => ({ key: `p${index + 1}`, ticket }))
  const staffKeys = input.staff.map((member, index) => ({ key: `s${index + 1}`, member }))

  const result = await callShiori({
    feature: 'PARSE_REQUEST',
    accountId: input.accountId,
    system: PARSE_REQUEST_SYSTEM,
    data: {
      today: { date: today, weekday: WEEKDAY_LABELS[new Date(`${today}T00:00:00Z`).getUTCDay()] },
      lastBookableDate,
      tickets: planKeys.map(({ key, ticket }) => ({
        key,
        name: ticket.plan_name,
        durationMinutes: ticket.duration_minutes,
      })),
      staff: staffKeys.map(({ key, member }) => ({ key, name: member.name })),
      previousQuestion: input.previousQuestion ?? null,
      previousAnswer: input.previousAnswer ?? null,
    },
    userText: input.text,
    schema: parseRequestSchema,
  })
  if (!result.ok) return { kind: 'UNAVAILABLE', reason: result.reason }

  const parsed = result.data.result
  if (parsed.kind === 'UNSUPPORTED') return { kind: 'MESSAGE', message: parsed.message }
  if (parsed.kind === 'CLARIFY') {
    // 聞き返しは 1 回まで。2 回目は通常の手順へ案内する
    if (input.previousQuestion) {
      return { kind: 'MESSAGE', message: 'うまく読み取れませんでした。「予約する」から日時をお選びください。' }
    }
    return { kind: 'CLARIFY', question: parsed.question, choices: parsed.choices }
  }

  // キーを ID に戻す。チケットが 1 種類だけなら、指定がなくてもそれを使う
  const plan =
    planKeys.find(({ key }) => key === parsed.planKey)?.ticket ?? (planKeys.length === 1 ? planKeys[0].ticket : undefined)
  if (!plan) return { kind: 'CLARIFY', question: 'どのチケットでご予約しますか？', choices: planKeys.slice(0, 4).map(({ ticket }) => ticket.plan_name) }
  const staff = staffKeys.find(({ key }) => key === parsed.staffKey)?.member ?? null

  const conditions: SlotConditions = {
    dateFrom: parsed.dateFrom,
    dateTo: parsed.dateTo < parsed.dateFrom ? parsed.dateFrom : parsed.dateTo,
    weekdays: parsed.weekdays,
    timeFrom: parsed.timeFrom,
    timeTo: parsed.timeTo,
  }
  const target = { ticketPlanId: plan.ticket_plan_id, staffId: staff?.id }

  const search = async (current: SlotConditions): Promise<string[]> => {
    const ranges = clampToBookable(current, today, lastBookableDate)
    const responses = await Promise.all(
      ranges.map((range) => getAvailabilityRange(input.token, input.store.id, range, target)),
    )
    return pickSlots(responses.flatMap((response) => response.days.flatMap((day) => day.slots)), current, now)
  }

  let slots = await search(conditions)
  let widened = false
  if (slots.length === 0) {
    for (const step of widenSteps(conditions)) {
      slots = await search(step)
      if (slots.length > 0) {
        widened = true
        break
      }
    }
  }

  return {
    kind: 'CANDIDATES',
    note: parsed.note,
    planName: plan.plan_name,
    staffName: staff?.name ?? '指名なし',
    widened,
    candidates: slots.map((slot) => ({
      startAt: slot,
      href: bookingHref(input.store.id, {
        planId: plan.ticket_plan_id,
        staff: staff?.id ?? STAFF_ANY,
        date: toJstIsoDate(slot),
        time: formatJstTime(slot),
      }),
    })),
  }
}

/** ご要望の整え。整えた文を返すだけで、置き換えるかは会員が決める。 */
export async function polishNotes(input: {
  accountId: string
  text: string
  planName: string | null
}): Promise<{ ok: true; text: string } | { ok: false; reason: ShioriFailure }> {
  const result = await callShiori({
    feature: 'POLISH_NOTES',
    accountId: input.accountId,
    system: POLISH_NOTES_SYSTEM,
    data: { ticketName: input.planName },
    userText: input.text,
    schema: polishNotesSchema,
  })
  if (!result.ok) return result
  const text = result.data.text.trim()
  if (!text) return { ok: false, reason: 'INVALID_OUTPUT' }
  return { ok: true, text }
}

const paceCache = new Map<string, { day: string; text: string }>()

/**
 * チケットの使い切りの一言。AI が使えない・失敗・知らない数字が入っていたときはテンプレート。
 * 同じ事実なら 1 日のあいだ同じ文を使う（毎回 AI を呼ばない）。
 */
export async function paceComment(accountId: string, facts: PaceFacts, now: Date = new Date()): Promise<string | null> {
  const template = paceTemplate(facts)
  if (!template) return null
  const day = todayJst(now)
  const cacheKey = JSON.stringify(facts)
  const cached = paceCache.get(cacheKey)
  if (cached && cached.day === day) return cached.text

  const result = await callShiori({
    feature: 'PACE_COMMENT',
    accountId,
    system: PACE_COMMENT_SYSTEM,
    data: facts,
    schema: paceCommentSchema,
    maxTokens: 400,
  })
  const text = result.ok && result.data.text.trim() && usesOnlyKnownNumbers(result.data.text, facts) ? result.data.text.trim() : template
  if (result.ok) {
    if (paceCache.size > 5_000) paceCache.clear()
    paceCache.set(cacheKey, { day, text })
  }
  return text
}
