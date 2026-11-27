import { addDaysIso, formatJstTime, toJstIsoDate } from '@/lib/datetime'

/**
 * 空き枠を探す条件。ひとこと予約では Shiori（AI）が自由文からこの形に直し、
 * 実際に空き枠を探して並べるのはコード（pick-slots.ts）が行う。
 */
export interface SlotConditions {
  /** JST の日付 YYYY-MM-DD（両端を含む） */
  dateFrom: string
  dateTo: string
  /** 0=日〜6=土。null は曜日の指定なし */
  weekdays: number[] | null
  /** HH:mm。開始時刻がこの範囲 [timeFrom, timeTo) に入る枠だけ。null は指定なし */
  timeFrom: string | null
  timeTo: string | null
}

/** 時間帯の目安。プロンプトとテストで同じ値を使う。 */
export const TIME_BANDS = {
  morning: { label: '午前', from: '00:00', to: '12:00' },
  afternoon: { label: '午後', from: '12:00', to: '17:00' },
  evening: { label: '夕方以降', from: '17:00', to: '24:00' },
} as const

export type TimeBand = keyof typeof TIME_BANDS

export function timeBandOf(time: string): TimeBand {
  if (time < TIME_BANDS.morning.to) return 'morning'
  if (time < TIME_BANDS.afternoon.to) return 'afternoon'
  return 'evening'
}

/** 1 回の問い合わせでTsuzuri に頼める日数（期間の空き枠 API の上限）。 */
export const RANGE_MAX_DAYS = 14

/** 0=日〜6=土（JST の日付から）。 */
export function weekdayIndex(isoDate: string): number {
  const [year, month, day] = isoDate.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay()
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}

/**
 * 条件の期間を、予約できる範囲（今日〜最後の日）に収め、Tsuzuri に問い合わせる区間に分ける。
 * 長すぎる期間は先頭から最大 2 区間（28 日）までにする（問い合わせの回数を抑える）。
 */
export function clampToBookable(
  conditions: SlotConditions,
  today: string,
  lastBookableDate: string,
): { from: string; to: string }[] {
  const from = conditions.dateFrom < today ? today : conditions.dateFrom
  const to = conditions.dateTo > lastBookableDate ? lastBookableDate : conditions.dateTo
  if (from > to) return []
  const chunks: { from: string; to: string }[] = []
  let cursor = from
  while (cursor <= to && chunks.length < 2) {
    const end = addDaysIso(cursor, RANGE_MAX_DAYS - 1)
    chunks.push({ from: cursor, to: end < to ? end : to })
    cursor = addDaysIso(end, 1)
  }
  return chunks
}

/** 枠（+09:00 付きの開始日時）が条件の曜日・時間帯に合うか。期間は問い合わせ側で絞っている。 */
export function matchesConditions(slot: string, conditions: SlotConditions): boolean {
  const date = toJstIsoDate(slot)
  if (date < conditions.dateFrom || date > conditions.dateTo) return false
  if (conditions.weekdays && conditions.weekdays.length > 0 && !conditions.weekdays.includes(weekdayIndex(date))) {
    return false
  }
  const time = formatJstTime(slot)
  if (conditions.timeFrom && time < conditions.timeFrom) return false
  if (conditions.timeTo && time >= conditions.timeTo) return false
  return true
}

/**
 * 候補が見つからなかったときに、条件を少しずつ広げる。順に試し、最初に候補が見つかったものを使う。
 *   1. 時間帯を前後 2 時間ずつ広げる
 *   2. 期間を 1 週間のばす
 *   3. 曜日の指定を外す
 */
export function widenSteps(conditions: SlotConditions): SlotConditions[] {
  const steps: SlotConditions[] = []
  if (conditions.timeFrom || conditions.timeTo) {
    steps.push({
      ...conditions,
      timeFrom: conditions.timeFrom ? shiftTime(conditions.timeFrom, -120) : null,
      timeTo: conditions.timeTo ? shiftTime(conditions.timeTo, 120) : null,
    })
  }
  const last = steps.at(-1) ?? conditions
  steps.push({ ...last, dateTo: addDaysIso(last.dateTo, 7) })
  if (conditions.weekdays && conditions.weekdays.length > 0) {
    steps.push({ ...steps.at(-1)!, weekdays: null })
  }
  return steps
}

function shiftTime(time: string, minutes: number): string {
  const [h, m] = time.split(':').map(Number)
  const total = Math.min(Math.max(h * 60 + m + minutes, 0), 24 * 60)
  if (total >= 24 * 60) return '24:00'
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}
