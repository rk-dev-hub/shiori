import { formatJstTime, toJstIsoDate } from '@/lib/datetime'
import { type SlotConditions, matchesConditions, timeBandOf } from './conditions'

/** ひとこと予約で出す候補の最大数。 */
export const MAX_CANDIDATES = 5

/**
 * 空き枠から条件に合う候補を選ぶ。同じ日の枠ばかりにならないよう、まず 1 日 1 枠ずつ早い順に取り、
 * 足りなければ同じ日の別の時間帯（午前・午後・夕方以降）の枠で埋める。
 */
export function pickSlots(slots: string[], conditions: SlotConditions, now: Date, limit = MAX_CANDIDATES): string[] {
  const matched = [...new Set(slots)]
    .filter((slot) => new Date(slot).getTime() > now.getTime())
    .filter((slot) => matchesConditions(slot, conditions))
    .sort((a, b) => new Date(a).getTime() - new Date(b).getTime())

  const picked: string[] = []
  const usedDates = new Set<string>()
  for (const slot of matched) {
    const date = toJstIsoDate(slot)
    if (usedDates.has(date)) continue
    usedDates.add(date)
    picked.push(slot)
    if (picked.length >= limit) return picked
  }

  const usedBands = new Set(picked.map((slot) => `${toJstIsoDate(slot)}:${timeBandOf(formatJstTime(slot))}`))
  for (const slot of matched) {
    if (picked.includes(slot)) continue
    const band = `${toJstIsoDate(slot)}:${timeBandOf(formatJstTime(slot))}`
    if (usedBands.has(band)) continue
    usedBands.add(band)
    picked.push(slot)
    if (picked.length >= limit) break
  }
  return picked.sort((a, b) => new Date(a).getTime() - new Date(b).getTime())
}
