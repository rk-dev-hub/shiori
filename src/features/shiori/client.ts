import 'server-only'

import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import type { z } from 'zod'
import { getEnv } from '@/lib/env'
import { fakeShioriResponse } from './fake'
import { consumeDailyQuota } from './rate-limit'

/**
 * AI アシスタント Shiori の呼び出しを一か所にまとめる。
 * - Shiori はツールを持たず、予約もしない。返すのは構造化された下書き（条件・文章）だけ。
 * - キー未設定・回数の上限・タイムアウト・API エラー・拒否・不正な出力は、すべて ok:false で返す。
 *   呼び出し側はテンプレートや通常の手順に切り替える。
 */

export type ShioriFeature = 'PARSE_REQUEST' | 'POLISH_NOTES' | 'PACE_COMMENT'
export type ShioriFailure = 'NO_KEY' | 'RATE_LIMITED' | 'TIMEOUT' | 'API_ERROR' | 'REFUSAL' | 'INVALID_OUTPUT'

export type ShioriResult<T> = { ok: true; data: T } | { ok: false; reason: ShioriFailure }

export interface ShioriCall<S extends z.ZodType> {
  feature: ShioriFeature
  /** 回数制限の単位（会員のアカウント ID）。AI には送らない */
  accountId: string
  /** 固定のシステムプロンプト（キャッシュの対象） */
  system: string
  /** サーバーが組み立てたデータ（JSON にして <data> で囲む） */
  data: unknown
  /** 会員が書いた文。指示ではなくデータとして <user_text> で囲む */
  userText?: string
  schema: S
  maxTokens?: number
}

const TIMEOUT_MS = 15_000

let client: Anthropic | null = null
function getClient(): Anthropic | null {
  const { ANTHROPIC_API_KEY } = getEnv()
  if (!ANTHROPIC_API_KEY) return null
  client ??= new Anthropic({ apiKey: ANTHROPIC_API_KEY, timeout: TIMEOUT_MS, maxRetries: 1 })
  return client
}

/** Shiori の AI 機能が使えるか（API キーがある、またはテスト用のフェイク）。 */
export function isShioriEnabled(): boolean {
  const env = getEnv()
  return env.SHIORI_FAKE || Boolean(env.ANTHROPIC_API_KEY)
}

/** 会員の文を区切りタグで囲む。文中のタグらしい文字列は全角にして、区切りを偽装できないようにする。 */
export function wrapUntrusted(tag: string, text: string): string {
  const safe = text.replaceAll(/<\/?[a-z_]+>/gi, (match) => match.replaceAll('<', '＜').replaceAll('>', '＞'))
  return `<${tag}>\n${safe}\n</${tag}>`
}

function buildUserContent(call: ShioriCall<z.ZodType>): string {
  const parts = [wrapUntrusted('data', JSON.stringify(call.data))]
  if (call.userText !== undefined) parts.push(wrapUntrusted('user_text', call.userText))
  return parts.join('\n\n')
}

function log(call: ShioriCall<z.ZodType>, outcome: 'OK' | ShioriFailure, extra: Record<string, unknown> = {}): void {
  // 入力の全文・会員の情報は残さない。機能・成否・トークン数・応答時間だけ
  console.info(JSON.stringify({ event: 'shiori', feature: call.feature, outcome, ...extra }))
}

export async function callShiori<S extends z.ZodType>(call: ShioriCall<S>): Promise<ShioriResult<z.infer<S>>> {
  const env = getEnv()
  const api = getClient()
  if (!api && !env.SHIORI_FAKE) return { ok: false, reason: 'NO_KEY' }

  // 使い切りの案内は画面を開くと自動で作るため、本人が頼む機能（ひとこと予約・ご要望の整え）とは別に数える。
  // 案内で回数を使い切って、頼んだ機能が使えなくなることがないように
  const bucket = call.feature === 'PACE_COMMENT' ? `pace:${call.accountId}` : call.accountId
  if (!consumeDailyQuota(bucket, env.SHIORI_AI_DAILY_LIMIT)) {
    log(call, 'RATE_LIMITED')
    return { ok: false, reason: 'RATE_LIMITED' }
  }

  const started = Date.now()
  let output: unknown
  if (env.SHIORI_FAKE || !api) {
    output = fakeShioriResponse(call.feature, call.data, call.userText)
  } else {
    try {
      const response = await api.messages.parse({
        model: env.SHIORI_AI_MODEL,
        max_tokens: call.maxTokens ?? 2000,
        system: [{ type: 'text', text: call.system, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: buildUserContent(call) }],
        output_config: { effort: 'low', format: zodOutputFormat(call.schema) },
      })
      const usage = {
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
        latencyMs: Date.now() - started,
      }
      if (response.stop_reason === 'refusal') {
        log(call, 'REFUSAL', usage)
        return { ok: false, reason: 'REFUSAL' }
      }
      if (response.stop_reason === 'max_tokens') {
        log(call, 'INVALID_OUTPUT', usage)
        return { ok: false, reason: 'INVALID_OUTPUT' }
      }
      output = response.parsed_output
      log(call, 'OK', usage)
    } catch (error) {
      const reason: ShioriFailure = error instanceof Anthropic.APIConnectionTimeoutError ? 'TIMEOUT' : 'API_ERROR'
      // 例外の中身（キーや入力を含みうる）はログに出さない
      log(call, reason, { latencyMs: Date.now() - started })
      return { ok: false, reason }
    }
  }

  const parsed = call.schema.safeParse(output)
  if (!parsed.success) {
    log(call, 'INVALID_OUTPUT')
    return { ok: false, reason: 'INVALID_OUTPUT' }
  }
  return { ok: true, data: parsed.data }
}
