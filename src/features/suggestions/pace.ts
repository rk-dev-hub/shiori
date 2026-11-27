import { daysBetween } from './conditions'

/** 有効期限のある回数券を、期限までに使い切れそうか。判定と数値はすべてコードで出す。 */
export type PaceStatus = 'ON_TRACK' | 'TIGHT' | 'AT_RISK' | 'NO_EXPIRY' | 'DONE'

export interface PaceFacts {
  planName: string
  /** 新しい予約に使える回数 */
  bookableCount: number
  /** すでに入っている今後の予約で使う回数 */
  reservedCount: number
  /** 期限までの日数（期限の日を含む）。期限なしは null */
  daysLeft: number | null
  /** 使い切るのに必要な間隔（日）。小数は切り捨て。期限なし・使い切りは null */
  intervalDays: number | null
  status: PaceStatus
}

/** 1 回の来店の間隔として無理のない目安（これより詰まると「きつい」）。 */
const COMFORTABLE_INTERVAL_DAYS = 7
/** これより短い間隔が必要なら「期限切れになりそう」。 */
const RISK_INTERVAL_DAYS = 3

export function paceFacts(input: {
  planName: string
  totalCount: number
  remainingCount: number
  bookableCount: number
  expiresAt: string | null
  today: string
}): PaceFacts | null {
  // 単発（1 回）のチケットにはペースの考え方がないので出さない
  if (input.totalCount <= 1) return null
  const reservedCount = Math.max(input.remainingCount - input.bookableCount, 0)
  const base = { planName: input.planName, bookableCount: input.bookableCount, reservedCount }
  if (input.bookableCount <= 0) return { ...base, daysLeft: null, intervalDays: null, status: 'DONE' }
  if (!input.expiresAt) return { ...base, daysLeft: null, intervalDays: null, status: 'NO_EXPIRY' }

  const expiresOn = input.expiresAt.slice(0, 10)
  const daysLeft = Math.max(daysBetween(input.today, expiresOn) + 1, 0)
  const intervalDays = Math.floor(daysLeft / input.bookableCount)
  const status: PaceStatus =
    intervalDays >= COMFORTABLE_INTERVAL_DAYS ? 'ON_TRACK' : intervalDays >= RISK_INTERVAL_DAYS ? 'TIGHT' : 'AT_RISK'
  return { ...base, daysLeft, intervalDays, status }
}

/** AI を使わないときの一言（AI が使えないとき・失敗したときもこれを出す）。 */
export function paceTemplate(facts: PaceFacts): string | null {
  switch (facts.status) {
    case 'ON_TRACK':
      return `期限まで${facts.daysLeft}日。${facts.intervalDays}日に1回のペースで使い切れます`
    case 'TIGHT':
      return `期限まで${facts.daysLeft}日で${facts.bookableCount}回分。早めのご予約がおすすめです`
    case 'AT_RISK':
      return `期限まで${facts.daysLeft}日で${facts.bookableCount}回分あります。お早めにご予約ください`
    default:
      return null
  }
}

/** 文中の数字が、事実（facts）にある数字だけかを確かめる（AI が数字を作っていないか）。 */
export function usesOnlyKnownNumbers(text: string, facts: PaceFacts): boolean {
  const known = new Set(
    [facts.bookableCount, facts.reservedCount, facts.daysLeft, facts.intervalDays]
      .filter((value): value is number => value !== null)
      .map(String),
  )
  const found = text.normalize('NFKC').match(/\d+/g) ?? []
  return found.every((value) => known.has(String(Number(value))))
}
