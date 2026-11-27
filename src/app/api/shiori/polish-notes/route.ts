import { NextResponse } from 'next/server'
import { z } from 'zod'
import { isShioriEnabled } from '@/features/shiori/client'
import { polishNotes } from '@/features/shiori/tasks'
import { handleMutation, jsonError } from '@/lib/bff'
import { getMe } from '@/lib/store-api'

const bodySchema = z.object({
  text: z.string().trim().min(1, 'ご要望を入力してください').max(500, 'ご要望は500文字以内で入力してください'),
  planName: z.string().max(120).nullable().optional(),
})

/** ご要望を Shiori が整えた案を返す（置き換えるかは会員が決める）。 */
export async function POST(request: Request) {
  return handleMutation(request, { schema: bodySchema, auth: true }, async ({ body, token }) => {
    if (!isShioriEnabled()) return jsonError('この機能は使えません', 404)
    const account = await getMe(token)
    const result = await polishNotes({ accountId: account.id, text: body.text, planName: body.planName ?? null })
    if (!result.ok) return jsonError('今は Shiori が使えません。そのままご入力ください', 503)
    return NextResponse.json({ text: result.text })
  })
}
