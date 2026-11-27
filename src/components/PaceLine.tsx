import { paceComment } from '@/features/shiori/tasks'
import { paceFacts, paceTemplate } from '@/features/suggestions/pace'
import { todayJst } from '@/lib/datetime'
import type { CustomerTicket } from '@/lib/types'
import { ShioriMark } from './ShioriMark'

/**
 * 回数券の使い切りの一言。数字と判定はコードで出し、言い回しだけ Shiori に任せる
 * （AI が使えない・失敗したときはテンプレート）。画面の表示を待たせないよう Suspense の中で使う。
 */
export async function PaceLine({ ticket, accountId }: { ticket: CustomerTicket; accountId: string }) {
  const facts = paceFacts({
    planName: ticket.plan_name,
    totalCount: ticket.total_count,
    remainingCount: ticket.remaining_count,
    bookableCount: ticket.bookable_count,
    expiresAt: ticket.expires_at,
    today: todayJst(),
  })
  if (!facts) return null
  const text = await paceComment(accountId, facts)
  if (!text) return null
  return <PaceText text={text} />
}

/** AI を待つ間・使えないときの表示（テンプレートの文）。 */
export function PaceFallback({ ticket }: { ticket: CustomerTicket }) {
  const facts = paceFacts({
    planName: ticket.plan_name,
    totalCount: ticket.total_count,
    remainingCount: ticket.remaining_count,
    bookableCount: ticket.bookable_count,
    expiresAt: ticket.expires_at,
    today: todayJst(),
  })
  const text = facts ? paceTemplate(facts) : null
  return text ? <PaceText text={text} /> : null
}

function PaceText({ text }: { text: string }) {
  return (
    <p className="mt-2 flex items-start gap-1.5 text-xs leading-relaxed text-stone-600">
      <ShioriMark className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>{text}</span>
    </p>
  )
}
