#!/usr/bin/env bash
# Copies the built files into demo/public/ for the demo site.
set -euo pipefail

source "$( dirname "${BASH_SOURCE[0]}" )/config.sh"

if [[ ! -f "${DIST_DIR}/jxl-sw-decoder.zip" ]]; then
	echo "Run scripts/build.sh and scripts/package.sh first." >&2
	exit 1
fi

cp "${DIST_DIR}/service_worker.js" "${DIST_DIR}/jxl_decoder.wasm" \
	"${DIST_DIR}/jxl-sw-decoder.zip" "${ROOT_DIR}/demo/public/"
