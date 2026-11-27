import 'server-only'

import { z } from 'zod'

const envSchema = z.object({
  /** Tsuzuri の API（BFF のサーバー側からだけ呼ぶ。ブラウザには出さない） */
  STORE_API_URL: z.url(),
  /** このアプリの URL。Origin の検証とカレンダー（.ics）のリンクに使う */
  APP_URL: z.url(),
  SESSION_COOKIE_SECURE: z.stringbool().default(true),
  /** セッション Cookie の暗号化鍵の元。32 文字以上 */
  SESSION_SECRET: z
    .string()
    .min(32, 'SESSION_SECRET は 32 文字以上にしてください')
    // .env.example の値のままでは、誰でも知っている鍵になってしまう
    .refine((value) => value !== 'replace-with-a-random-value-of-32-chars-or-more', 'SESSION_SECRET を .env.example の値から変えてください'),
  /** 設定したときだけ AI アシスタント Shiori が使える */
  ANTHROPIC_API_KEY: z.string().optional().default(''),
  SHIORI_AI_MODEL: z.string().min(1).default('claude-haiku-5-5'),
  /** 会員 1 人が 1 日に Shiori を呼べる回数 */
  SHIORI_AI_DAILY_LIMIT: z.coerce.number().int().min(0).default(30),
  /** E2E 用。1 なら AI の代わりに決まった応答を返す */
  SHIORI_FAKE: z.stringbool().optional().default(false),
})

export type Env = z.infer<typeof envSchema>

let cached: Env | undefined

/**
 * サーバー専用の環境変数を検証して返す。
 * ビルド時に値が埋め込まれないよう、import 時ではなく呼び出し時（リクエスト時）に読む。
 */
export function getEnv(): Env {
  if (!cached) {
    const result = envSchema.safeParse(process.env)
    if (!result.success) {
      throw new Error(`環境変数が不正です: ${z.prettifyError(result.error)}`)
    }
    cached = result.data
  }
  return cached
}

/** テスト用。環境変数を変えたあとに読み直す。 */
export function resetEnvForTest(): void {
  cached = undefined
}
