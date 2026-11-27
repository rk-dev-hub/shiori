import 'server-only'

import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'
import { getEnv } from './env'

/**
 * Cookie に入れる値（Tsuzuri の顧客トークン・ログイン中のメールアドレス）を AES-256-GCM で暗号化する。
 * Cookie が漏れても中身を読めず、改ざんすれば復号に失敗する。鍵は SESSION_SECRET から用途ごとに HKDF で導出する。
 */

const keys = new Map<string, Buffer>()

function keyFor(purpose: string): Buffer {
  const secret = getEnv().SESSION_SECRET
  const cacheKey = `${purpose}:${secret}`
  let key = keys.get(cacheKey)
  if (!key) {
    key = Buffer.from(hkdfSync('sha256', secret, 'shiori', `shiori:${purpose}`, 32))
    keys.set(cacheKey, key)
  }
  return key
}

export function seal(purpose: string, plain: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', keyFor(purpose), iv)
  // 用途を追加認証データにして、別の Cookie の値を差し替えても復号できないようにする
  cipher.setAAD(Buffer.from(purpose))
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString('base64url')).join('.')
}

export function open(purpose: string, sealed: string): string | null {
  const parts = sealed.split('.')
  if (parts.length !== 3) return null
  try {
    const [iv, tag, encrypted] = parts.map((part) => Buffer.from(part, 'base64url'))
    if (iv.length !== 12 || tag.length !== 16) return null
    const decipher = createDecipheriv('aes-256-gcm', keyFor(purpose), iv)
    decipher.setAAD(Buffer.from(purpose))
    decipher.setAuthTag(tag)
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8')
  } catch {
    return null
  }
}
