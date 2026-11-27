import { createDecipheriv, hkdfSync } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { E2E_SESSION_SECRET } from './env'

/** auth.setup.ts が保存するログイン状態（Cookie）。リポジトリには含めない。 */
export const COURSE_STATE = 'tests/e2e/.auth/course-customer.json'
export const MEMBER_STATE = 'tests/e2e/.auth/member.json'
export const MULTI_STATE = 'tests/e2e/.auth/multi-store.json'

/**
 * 保存済みのログイン状態から、顧客トークン（shiori_session Cookie の値）を取り出す。
 * ブラウザを開く前に Tsuzuri の顧客 API で空き枠を探すために使う（顧客 API はログインが必要）。
 */
export function readSessionToken(statePath: string): string {
  const state = JSON.parse(readFileSync(statePath, 'utf-8')) as { cookies: { name: string; value: string }[] }
  const cookie = state.cookies.find((item) => item.name === 'shiori_session')
  if (!cookie) throw new Error(`${statePath} に shiori_session がありません。auth.setup.ts が先に実行されましたか？`)
  return unseal('shiori_session', cookie.value)
}

/** Cookie の値を復号する（アプリの暗号化と同じ方式。用途を追加認証データにしている）。 */
function unseal(purpose: string, sealed: string): string {
  const [iv, tag, encrypted] = sealed.split('.').map((part) => Buffer.from(part, 'base64url'))
  const key = Buffer.from(hkdfSync('sha256', E2E_SESSION_SECRET, 'shiori', `shiori:${purpose}`, 32))
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAAD(Buffer.from(purpose))
  decipher.setAuthTag(tag)
  try {
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8')
  } catch {
    throw new Error('ログイン状態の Cookie を復号できません。Shiori を E2E と同じ SESSION_SECRET で起動してください')
  }
}
