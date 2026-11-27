import 'server-only'

import { STAFF_ANY, bookingHref } from '@/lib/booking'
import { addDaysIso, formatJstTime, toJstIsoDate, todayJst } from '@/lib/datetime'
import { getAvailabilityRange } from '@/lib/store-api'
import type { CustomerTicket, StoreDetail } from '@/lib/types'
import { pickAlternatives } from './alternatives'

export interface SlotLink {
  startAt: string
  href: string
}

/** 前後 3 日（合わせて 7 日）の空き枠から、選んだ枠に近いものを選ぶ。 */
const AROUND_DAYS = 3

/**
 * 代わりの枠（埋まっていた・キャンセルした枠の近く）。AI は使わない。
 * 指名していた担当で探し、見つからなければ指名なしで探す。
 */
export async function loadAlternatives(input: {
  token: string
  store: StoreDetail
  ticketPlanId: string
  staffId: string | null
  around: string
  now?: Date
}): Promise<SlotLink[]> {
  const now = input.now ?? new Date()
  const today = todayJst(now)
  const last = addDaysIso(today, input.store.booking_settings.max_advance_days)
  const center = toJstIsoDate(input.around)
  let from = addDaysIso(center, -AROUND_DAYS)
  let to = addDaysIso(center, AROUND_DAYS)
  if (from < today) from = today
  if (to > last) to = last
  if (from > to) return []

  const tries = input.staffId ? [input.staffId, null] : [null]
  for (const staffId of tries) {
    const range = await getAvailabilityRange(
      input.token,
      input.store.id,
      { from, to },
      { ticketPlanId: input.ticketPlanId, staffId: staffId ?? undefined },
    )
    const slots = pickAlternatives(
      range.days.flatMap((day) => day.slots),
      input.around,
      now,
    )
    if (slots.length > 0) {
      return slots.map((slot) => ({
        startAt: slot,
        href: bookingHref(input.store.id, {
          planId: input.ticketPlanId,
          staff: staffId ?? STAFF_ANY,
          date: toJstIsoDate(slot),
          time: formatJstTime(slot),
        }),
      }))
    }
  }
  return []
}

/**
 * 予約に書かれたチケット名から、いま予約に使えるチケットを探す（取り直し・もう一度予約用）。
 * 予約の情報にはプランの ID が無いため名前で照らし合わせ、見つからなければ使わない。
 */
export function findTicketByName(tickets: CustomerTicket[], planName: string | null): CustomerTicket | undefined {
  if (!planName) return undefined
  return tickets.find((ticket) => ticket.plan_name === planName && ticket.bookable_count > 0)
}
