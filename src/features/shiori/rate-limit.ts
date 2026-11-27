import { todayJst } from '@/lib/datetime'

/**
 * 会員ごとの 1 日（JST）の利用回数。Shiori は DB を持たないため、プロセスのメモリで数える。
 * 1 台で動かす前提。複数台にする場合は Redis などの共有ストアに置き換える。
 */
const usage = new Map<string, { day: string; count: number }>()

export function consumeDailyQuota(accountId: string, limit: number, now: Date = new Date()): boolean {
  const day = todayJst(now)
  const current = usage.get(accountId)
  const count = current && current.day === day ? current.count : 0
  if (count >= limit) return false
  usage.set(accountId, { day, count: count + 1 })
  // 日付が変わった古い記録は捨てる（メモリを増やし続けない）
  if (usage.size > 10_000) {
    for (const [key, value] of usage) if (value.day !== day) usage.delete(key)
  }
  return true
}

export function resetQuotaForTest(): void {
  usage.clear()
}
