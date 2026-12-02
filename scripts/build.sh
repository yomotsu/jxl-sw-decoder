#!/usr/bin/env bash
# Builds dist/service_worker.js and dist/jxl_decoder.wasm.
#
# The files in src/wasm_demo/ replace (or are added to) tools/wasm_demo/ of
# libjxl, then the decoder is built with Emscripten and the site is assembled
# with tools/wasm_demo/build_site.py.
set -euo pipefail

source "$( dirname "${BASH_SOURCE[0]}" )/config.sh"

if [[ ! -d "${LIBJXL_DIR}" || ! -d "${EMSDK_DIR}" || ! -d "${VENV_DIR}" ]]; then
	echo "Run scripts/setup.sh first." >&2
	exit 1
fi

# Start from the pristine wasm_demo of libjxl, then apply ours.
git -C "${LIBJXL_DIR}" checkout -- tools/wasm_demo
git -C "${LIBJXL_DIR}" clean -fdq -- tools/wasm_demo
cp "${ROOT_DIR}"/src/wasm_demo/* "${LIBJXL_DIR}/tools/wasm_demo/"

export PATH="${VENV_DIR}/bin:${ROOT_DIR}/node_modules/.bin:${PATH}"
# shellcheck disable=SC1091
source "${EMSDK_DIR}/emsdk_env.sh" > /dev/null 2>&1

if [[ ! -f "${BUILD_DIR}/build.ninja" ]]; then
	emcmake cmake -S "${LIBJXL_DIR}" -B "${BUILD_DIR}" -G Ninja \
		-DCMAKE_BUILD_TYPE=Release \
		-DCMAKE_C_FLAGS=-msimd128 \
		-DCMAKE_CXX_FLAGS=-msimd128 \
		-DCMAKE_EXE_LINKER_FLAGS=-msimd128 \
		-DCMAKE_CROSSCOMPILING=1 \
		-DBUILD_SHARED_LIBS=OFF \
		-DBUILD_TESTING=OFF \
		-DJPEGXL_ENABLE_WASM_THREADS=OFF \
		-DJPEGXL_ENABLE_TOOLS=ON \
		-DJPEGXL_ENABLE_BENCHMARK=OFF \
		-DJPEGXL_ENABLE_DEVTOOLS=OFF \
		-DJPEGXL_ENABLE_DOXYGEN=OFF \
		-DJPEGXL_ENABLE_EXAMPLES=OFF \
		-DJPEGXL_ENABLE_JNI=OFF \
		-DJPEGXL_ENABLE_MANPAGES=OFF \
		-DJPEGXL_ENABLE_OPENEXR=OFF \
		-DJPEGXL_ENABLE_PLUGINS=OFF \
		-DJPEGXL_ENABLE_SJPEG=OFF \
		-DJPEGXL_ENABLE_VIEWERS=OFF
fi
cmake -DJXL_WASM_SITE_OPT="${WASM_OPT}" "${BUILD_DIR}" > /dev/null
ninja -C "${BUILD_DIR}" jxl_decoder

rm -rf "${DIST_DIR}"
mkdir -p "${DIST_DIR}"
python3 "${LIBJXL_DIR}/tools/wasm_demo/build_site.py" \
	"${LIBJXL_DIR}/tools/wasm_demo" \
	"${BUILD_DIR}/tools/wasm_demo" \
	"${DIST_DIR}"
# build_site.py also copies the demo pages of the original wasm_demo.
rm -f "${DIST_DIR}"/*.html

echo "Built:"
ls -l "${DIST_DIR}"
