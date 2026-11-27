#!/bin/sh
# docker compose up 用の起動スクリプト。
# SESSION_SECRET は Cookie の暗号化鍵。固定のダミー値を使わないよう、未設定（または .env.example のまま）なら
# 初回にランダムな値を作ってボリュームに保存し、以降はそれを使う（作り直すとログイン中の人はログアウトされる）。
set -e

if [ -z "${SESSION_SECRET:-}" ] || [ "$SESSION_SECRET" = "replace-with-a-random-value-of-32-chars-or-more" ]; then
  SECRET_FILE=/app/.secrets/session-secret
  if [ ! -s "$SECRET_FILE" ]; then
    (umask 077 && node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("base64url"))' > "$SECRET_FILE")
  fi
  SESSION_SECRET="$(cat "$SECRET_FILE")"
  export SESSION_SECRET
fi

exec node server.js
