# Versions and paths shared by the scripts. Sourced, not executed.

LIBJXL_VERSION="v0.13.0"
LIBJXL_COMMIT="5a7da83447212fe4900fc29ce97430b881caa67e"
EMSDK_VERSION="3.1.51"

ROOT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )/.." && pwd )"
DEPS_DIR="${ROOT_DIR}/.deps"
LIBJXL_DIR="${DEPS_DIR}/libjxl"
EMSDK_DIR="${DEPS_DIR}/emsdk"
VENV_DIR="${DEPS_DIR}/venv"
BUILD_DIR="${ROOT_DIR}/build"
DIST_DIR="${ROOT_DIR}/dist"

# "-O3" (speed) or "-Oz" (size).
WASM_OPT="${WASM_OPT:--O3}"
