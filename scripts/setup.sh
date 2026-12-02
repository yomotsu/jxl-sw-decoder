#!/usr/bin/env bash
# Downloads the build tools and libjxl into .deps/.
#   - libjxl (with submodules) at the pinned version
#   - Emscripten SDK
#   - CMake and Ninja (Python venv)
#   - uglify-js (npm, used by build_site.py)
set -euo pipefail

source "$( dirname "${BASH_SOURCE[0]}" )/config.sh"

mkdir -p "${DEPS_DIR}"

if [[ ! -d "${LIBJXL_DIR}" ]]; then
	git clone --depth 1 --branch "${LIBJXL_VERSION}" --recurse-submodules \
		--shallow-submodules https://github.com/libjxl/libjxl.git "${LIBJXL_DIR}"
fi
actual_commit="$( git -C "${LIBJXL_DIR}" rev-parse HEAD )"
if [[ "${actual_commit}" != "${LIBJXL_COMMIT}" ]]; then
	echo "libjxl is at ${actual_commit}, expected ${LIBJXL_COMMIT}" >&2
	exit 1
fi

if [[ ! -d "${EMSDK_DIR}" ]]; then
	git clone --depth 1 https://github.com/emscripten-core/emsdk.git "${EMSDK_DIR}"
fi
"${EMSDK_DIR}/emsdk" install "${EMSDK_VERSION}"
"${EMSDK_DIR}/emsdk" activate "${EMSDK_VERSION}"

if [[ ! -d "${VENV_DIR}" ]]; then
	python3 -m venv "${VENV_DIR}"
fi
"${VENV_DIR}/bin/pip" install --quiet cmake ninja

( cd "${ROOT_DIR}" && npm install --no-audit --no-fund )

echo "Setup done."
