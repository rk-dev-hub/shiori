import { connection } from 'next/server'
import { getEnv } from '@/lib/env'

/** 中継してよい画像の形式。SVG はスクリプトを含められるため扱わない。 */
const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
/** アイコンとして十分な大きさの上限（これより大きいものは中継しない）。 */
const MAX_BYTES = 1024 * 1024

/**
 * 事業者のアイコン画像を Tsuzuri から取ってきて返す（ブラウザは Tsuzuri を直接呼ばないため）。
 * 画像は公開してよい情報なのでログインなしで見られ、ログイン画面のヘッダーにも使う。
 * URL の `?v=` はアイコンを差し替えたときにキャッシュを更新するための値。
 */
export async function GET() {
  // ビルド時に固定せず、毎回 Tsuzuri から取る
  await connection()
  try {
    const response = await fetch(new URL('/api/customer/branding/icon', getEnv().STORE_API_URL), {
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    })
    const type = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() ?? ''
    if (!response.ok || !ALLOWED_TYPES.has(type)) return new Response(null, { status: 404 })
    const body = await response.arrayBuffer()
    if (body.byteLength > MAX_BYTES) return new Response(null, { status: 404 })
    return new Response(body, {
      headers: {
        'Content-Type': type,
        'Cache-Control': 'public, max-age=300',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    })
  } catch {
    return new Response(null, { status: 404 })
  }
}
