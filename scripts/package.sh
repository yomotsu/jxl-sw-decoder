#!/usr/bin/env bash
# Makes dist/jxl-sw-decoder.zip: the two built files, README.txt and
# LICENSE.txt (license notices of the code contained in the built files).
set -euo pipefail

source "$( dirname "${BASH_SOURCE[0]}" )/config.sh"

if [[ ! -f "${DIST_DIR}/service_worker.js" || ! -f "${DIST_DIR}/jxl_decoder.wasm" ]]; then
	echo "Run scripts/build.sh first." >&2
	exit 1
fi

work="$( mktemp -d )"
trap 'rm -rf "${work}"' EXIT
package="${work}/jxl-sw-decoder"
mkdir -p "${package}"

cp "${DIST_DIR}/service_worker.js" "${DIST_DIR}/jxl_decoder.wasm" "${package}/"
cp "${ROOT_DIR}/package/README.txt" "${package}/"

section() {
	echo
	echo "=============================================================================="
	echo "$1"
	echo "=============================================================================="
	echo
}

# Only what is linked into jxl_decoder.wasm (libjxl decoder, Brotli decoder,
# Highway, skcms) and the Emscripten runtime embedded in service_worker.js.
# Highway and Emscripten are dual-licensed; the shorter license is used.
{
	cat "${ROOT_DIR}/package/LICENSE-header.txt"
	section "libjxl"
	cat "${LIBJXL_DIR}/LICENSE"
	section "Brotli"
	cat "${LIBJXL_DIR}/third_party/brotli/LICENSE"
	section "Highway"
	cat "${LIBJXL_DIR}/third_party/highway/LICENSE-BSD3"
	section "skcms"
	sed 's#^// \{0,1\}##' "${LIBJXL_DIR}/third_party/skcms/LICENSE"
	section "Emscripten runtime"
	# The MIT license part of Emscripten's LICENSE (it also offers NCSA).
	awk '/^={10,}/ { n++; next } n == 1' "${EMSDK_DIR}/upstream/emscripten/LICENSE" | sed '/./,$!d'
} > "${package}/LICENSE.txt"

rm -f "${DIST_DIR}/jxl-sw-decoder.zip"
( cd "${work}" && zip -qrX "${DIST_DIR}/jxl-sw-decoder.zip" jxl-sw-decoder )

echo "Packaged:"
unzip -l "${DIST_DIR}/jxl-sw-decoder.zip"
