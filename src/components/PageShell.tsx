import type { ReactNode } from 'react'
import { hasSession } from '@/lib/auth'
import { getBranding } from '@/lib/store-api'
import { LogoutButton } from './LogoutButton'
import { ShioriMark } from './ShioriMark'
import { AppLink } from './ui'

/**
 * 全画面共通の枠。スマートフォン幅を基準に、PC では中央寄せの 1 カラムにする。
 * ヘッダーには導入先の事業者名とアイコン（Tsuzuri の事業者設定。予約トップへのリンク）と、
 * ログイン中ならログアウトを出す。未設定なら Shiori のマークと名前。
 */
export async function PageShell({ children }: { children: ReactNode }) {
  const [loggedIn, branding] = await Promise.all([hasSession(), getBranding()])

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-10 border-b border-stone-200/70 bg-surface/85 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-lg items-center justify-between gap-3 px-4">
          <AppLink href="/" className="flex min-w-0 items-center gap-2 py-2 text-base font-bold">
            {branding.hasIcon ? (
              // eslint-disable-next-line @next/next/no-img-element -- 小さなロゴで、最適化は不要
              <img
                src={`/branding/icon?v=${encodeURIComponent(branding.iconVersion ?? '')}`}
                alt=""
                width={32}
                height={32}
                className="h-8 w-8 shrink-0 rounded-lg object-contain"
              />
            ) : (
              <ShioriMark className="h-7 w-7 shrink-0" />
            )}
            <span className="brand-gradient-text truncate tracking-wide">{branding.name}</span>
          </AppLink>
          {loggedIn && <LogoutButton />}
        </div>
        <div aria-hidden="true" className="brand-gradient h-[2px] opacity-80" />
      </header>
      <main className="mx-auto w-full max-w-lg flex-1 px-4 pb-16 pt-6">{children}</main>
      <footer className="pb-8 text-center text-xs text-stone-400">
        <span className="inline-flex items-center gap-1">
          <ShioriMark className="h-3.5 w-3.5" />
          Shiori
        </span>
      </footer>
    </div>
  )
}
