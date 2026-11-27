import 'server-only'

import { cookies } from 'next/headers'
import { getEnv } from './env'
import { open, seal } from './secret-box'

/**
 * Tsuzuri の顧客トークンは、暗号化して httpOnly の Cookie にだけ保存する。
 * ブラウザの JavaScript からは読めず、Cookie の値そのものが漏れても中身は読めない。
 */
export const SESSION_COOKIE = 'shiori_session'
/** ワンタイムコードを送ったメールアドレス。URL に載せず、コード入力画面へ受け渡すために短時間だけ持つ。 */
export const LOGIN_EMAIL_COOKIE = 'shiori_login_email'

/** 顧客トークンの有効期限（Tsuzuri の顧客トークンと同じ 7 日）。 */
const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60
/** ワンタイムコードの有効期限（10 分）に合わせる。 */
const LOGIN_EMAIL_MAX_AGE_SECONDS = 10 * 60

function baseOptions() {
  return {
    httpOnly: true,
    secure: getEnv().SESSION_COOKIE_SECURE,
    sameSite: 'lax' as const,
    path: '/',
  }
}

async function readSealed(name: string): Promise<string | null> {
  const store = await cookies()
  const value = store.get(name)?.value
  return value ? open(name, value) : null
}

export async function getSessionToken(): Promise<string | null> {
  return readSealed(SESSION_COOKIE)
}

export async function setSessionToken(token: string): Promise<void> {
  const store = await cookies()
  store.set(SESSION_COOKIE, seal(SESSION_COOKIE, token), { ...baseOptions(), maxAge: SESSION_MAX_AGE_SECONDS })
}

export async function clearSessionToken(): Promise<void> {
  const store = await cookies()
  store.delete(SESSION_COOKIE)
}

export async function getLoginEmail(): Promise<string | null> {
  return readSealed(LOGIN_EMAIL_COOKIE)
}

export async function setLoginEmail(email: string): Promise<void> {
  const store = await cookies()
  store.set(LOGIN_EMAIL_COOKIE, seal(LOGIN_EMAIL_COOKIE, email), {
    ...baseOptions(),
    maxAge: LOGIN_EMAIL_MAX_AGE_SECONDS,
  })
}

export async function clearLoginEmail(): Promise<void> {
  const store = await cookies()
  store.delete(LOGIN_EMAIL_COOKIE)
}
