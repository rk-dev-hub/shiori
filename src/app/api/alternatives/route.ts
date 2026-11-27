import { NextResponse } from 'next/server'
import { z } from 'zod'
import { loadAlternatives } from '@/features/suggestions/load'
import { jsonError } from '@/lib/bff'
import { getSessionToken } from '@/lib/session'
import { StoreApiError, getStore } from '@/lib/store-api'

const querySchema = z.object({
  store: z.uuid(),
  plan: z.uuid(),
  staff: z.uuid().nullable(),
  near: z.iso.datetime({ offset: true }),
})

/** 予約できなかった枠の近くの空き枠（読むだけ。状態は変えない）。 */
export async function GET(request: Request) {
  const token = await getSessionToken()
  if (!token) return jsonError('ログインしてください', 401)

  const params = new URL(request.url).searchParams
  const parsed = querySchema.safeParse({
    store: params.get('store'),
    plan: params.get('plan'),
    staff: params.get('staff') || null,
    near: params.get('near'),
  })
  if (!parsed.success) return jsonError('ご入力内容をご確認ください', 400)

  try {
    const store = await getStore(token, parsed.data.store)
    const slots = await loadAlternatives({
      token,
      store,
      ticketPlanId: parsed.data.plan,
      staffId: parsed.data.staff,
      around: parsed.data.near,
    })
    return NextResponse.json({ slots }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    if (error instanceof StoreApiError) return jsonError(error.publicMessage, error.status === 401 ? 401 : 404)
    throw error
  }
}
