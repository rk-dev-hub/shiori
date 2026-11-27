import { NextResponse } from 'next/server'
import { z } from 'zod'
import { isShioriEnabled } from '@/features/shiori/client'
import { quickBook } from '@/features/shiori/tasks'
import { handleMutation, jsonError } from '@/lib/bff'
import { getMe, getMyTickets, getStore, getStoreStaff } from '@/lib/store-api'

const bodySchema = z.object({
  storeId: z.uuid(),
  text: z.string().trim().min(1, 'ご希望を入力してください').max(200, '200文字以内で入力してください'),
  previousQuestion: z.string().max(80).optional(),
  previousAnswer: z.string().max(30).optional(),
})

/** ひとこと予約。Shiori が条件に直し、サーバーが空き枠を探して候補を返す（予約はしない）。 */
export async function POST(request: Request) {
  return handleMutation(request, { schema: bodySchema, auth: true }, async ({ body, token }) => {
    if (!isShioriEnabled()) return jsonError('この機能は使えません', 404)
    const [account, store, tickets, staff] = await Promise.all([
      getMe(token),
      getStore(token, body.storeId),
      getMyTickets(token, body.storeId),
      getStoreStaff(token, body.storeId),
    ])
    const bookable = tickets.filter((ticket) => ticket.bookable_count > 0)
    if (!account.profile_completed || bookable.length === 0) {
      return NextResponse.json({ kind: 'MESSAGE', message: '今はご予約いただけません。予約トップの案内をご確認ください。' })
    }
    // 同じプランは 1 つにまとめる（どのチケットを使うかは Tsuzuri が決める）
    const plans = [...new Map(bookable.map((ticket) => [ticket.ticket_plan_id, ticket])).values()]
    const result = await quickBook({
      token,
      accountId: account.id,
      store,
      tickets: plans,
      staff,
      text: body.text,
      previousQuestion: body.previousQuestion,
      previousAnswer: body.previousAnswer,
    })
    return NextResponse.json(result)
  })
}
