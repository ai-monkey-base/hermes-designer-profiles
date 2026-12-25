#!/bin/zsh
set -eu

export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "${0:A:h}"
if ! command -v node >/dev/null 2>&1; then
  print -u2 'Для Wonder Hermes нужен установленный Node.js.'
  exit 1
fi

exec node scripts/wonder-messages-gateway/project-launcher.mjs
