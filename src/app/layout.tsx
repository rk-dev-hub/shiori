import type { Metadata, Viewport } from 'next'
import { getBranding } from '@/lib/store-api'
import './globals.css'

/** ブラウザのタブのタイトルにも、導入先の事業者名を使う（Tsuzuri の事業者設定）。 */
export async function generateMetadata(): Promise<Metadata> {
  const { name } = await getBranding()
  return {
    title: { default: name, template: `%s | ${name}` },
    description: '空き枠を見て、そのまま予約できます',
    robots: { index: false, follow: false },
  }
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#faf8f4' },
    { media: '(prefers-color-scheme: dark)', color: '#12141a' },
  ],
}

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="ja" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  )
}
