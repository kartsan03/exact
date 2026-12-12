#!/usr/bin/env bash
# Read local credentials from the environment or local files without printing their values.
set -euo pipefail
if [[ -z "${COINGECKO_API_KEY:-}" ]]; then
  COINGECKO_API_KEY="$(grep '^COINGECKO_API_KEY=' "${COINGECKO_ENV_FILE:?Set COINGECKO_ENV_FILE or COINGECKO_API_KEY}" | cut -d= -f2- | tr -d '"')"
fi
if [[ -z "${DEVNET_DESK_SECRET:-}" ]]; then
  DEVNET_DESK_SECRET="$(python3 -I -c 'import json, sys; print(json.load(open(sys.argv[1]))["secret"])' "${DEVNET_DESK_FILE:?Set DEVNET_DESK_FILE or DEVNET_DESK_SECRET}")"
fi
export COINGECKO_API_KEY DEVNET_DESK_SECRET
exec "$@"
