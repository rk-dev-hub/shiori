# Shiori

パーソナルジムなどの会員が、スマートフォンから自分のチケットで予約できる顧客向けの予約アプリです。
店舗の管理アプリ [Tsuzuri](https://github.com/rk-dev-hub/tsuzuri) とつながり、店舗・スタッフ・空き枠・チケットは Tsuzuri のものをそのまま使います。
ログインはメールに届く 6 桁のコードだけで、パスワードはありません。

アプリの中の AI アシスタント「Shiori」が、次のことを手伝います。

- **ひとこと予約** … 「来週の平日の夜、佐藤さんで」と書くと、条件に合う空き枠を数件に絞って並べる
- **チケットの使い切りサポート** … 有効期限までに使い切れるペースかを、ひとことで伝える
- **代わりの枠の提案** … 選んだ枠が埋まっていたときや、キャンセルしたあとに、近い日時の空きを出す
- **ご要望の整え** … 店舗へのご要望を、伝わりやすい文に整える（使うかどうかは自分で選ぶ）

空き枠の判定や回数の計算は AI を使わずに行っています。AI は希望の読み取りと文章にだけ使い、予約を確定するのは必ずご本人です。

## 起動

Docker が必要です。先に Tsuzuri を起動してから、Shiori を起動してください。

```bash
# 1. Tsuzuri（店舗の管理アプリ）を起動する
git clone https://github.com/rk-dev-hub/tsuzuri.git
cd tsuzuri
docker compose up -d
cd ..

# 2. Shiori を起動する
git clone https://github.com/rk-dev-hub/shiori.git
cd shiori
docker compose up
```

起動したら http://localhost:3100 を開き、次のどれかのメールアドレスでログインしてください。
ログインコードのメールは、Tsuzuri に入っている Mailpit（http://localhost:8026 ）で確認できます。

| メールアドレス       | 内容                                          |
| -------------------- | --------------------------------------------- |
| customer@example.com | 回数券と単発のチケットを持っている会員        |
| member@example.com   | 単発のチケットを 2 枚持っている会員           |
| multi@example.com    | 2 店舗に登録している会員                      |
| noticket@example.com | チケットを持っていない会員                    |

- 架空のパーソナルジム（渋谷店・新宿店）の体験用データが Tsuzuri に入っています。
- ポートが使用中の場合は `APP_PORT=3110 docker compose up` のように変更できます。
- 停止は `Ctrl+C` です。

## AI 機能を使う

AI 機能を使うには Claude API の API キーが必要です。[Claude Console](https://platform.claude.com/) で発行し、`.env` に設定してから起動し直してください。

```bash
cp .env.example .env
# .env の ANTHROPIC_API_KEY に発行したキーを書く
docker compose up
```

API キーを設定しない場合、ひとこと予約とご要望の整えは表示されず、使い切りの案内はテンプレートの文面で、代わりの枠の提案はそのまま動きます。
API の利用料金は発行したアカウントに請求されます。1 人 1 日あたりの利用回数に上限を設けており、`.env` の `SHIORI_AI_DAILY_LIMIT` で変更できます。

## 開発

Node.js 24 と pnpm 10 を使います。Tsuzuri を起動したうえで、次のように動かします。

```bash
cp .env.example .env
pnpm install
pnpm dev
```

| コマンド        | 内容                                                         |
| --------------- | ------------------------------------------------------------ |
| `pnpm verify`   | 型チェック・lint・単体テスト                                 |
| `pnpm test:e2e` | E2E テスト（Tsuzuri と Mailpit を使い、AI はフェイクで動かす） |

## 技術スタック

Next.js 16 / React 19 / TypeScript / Tailwind CSS v4 / Zod / Claude API / Vitest / Playwright

---

Copyright (c) 2026 rk-dev-hub. All rights reserved.
