# jxl-sw-decoder

[日本語は下にあります](#日本語)

Shows JPEG XL (`.jxl`) images in browsers that cannot decode JPEG XL natively. A Service Worker intercepts image requests and converts JPEG XL images into PNG with a WebAssembly decoder. The HTML and CSS stay as they are (`<img src="photo.jxl">`, `url(photo.jxl)`), and browsers that support JPEG XL do nothing.

This is a customized version of the [wasm_demo](https://github.com/libjxl/libjxl/tree/v0.13.0/tools/wasm_demo) of libjxl v0.13.0.

Demo: https://codegrid-jxl-sw-demo.codegrid.workers.dev/ (open it in a browser without JPEG XL support, such as Microsoft Edge)

## Usage

1. Download `jxl-sw-decoder.zip` from the [demo page](https://codegrid-jxl-sw-demo.codegrid.workers.dev/jxl-sw-decoder.zip) (or build it, see below).
2. Put `service_worker.js` and `jxl_decoder.wasm` in the same directory. The Service Worker works on the pages in that directory and below it, so put them in the root directory to use them on the whole site.
3. Load `service_worker.js` in the `<head>` of each page that shows JPEG XL images.

   ```html
   <script src="/service_worker.js"></script>
   ```

4. Serve the site over HTTPS, and `.jxl` files with `Content-Type: image/jxl`.

No special response headers (COOP / COEP) are needed. On the first visit, the page is reloaded once when the Service Worker starts working. Animated JPEG XL images show the first frame only.

## Differences from the original wasm_demo

- **No response headers needed.** The decoder is single-threaded, so the page does not have to be cross-origin isolated (`Cross-Origin-Opener-Policy` / `Cross-Origin-Embedder-Policy`), which would block many cross-origin images and iframes. The Service Worker does not add these headers either.
- **Fast.** WebAssembly SIMD is used. Images are decoded while they are being downloaded, and several images are decoded at the same time (up to 4 workers). `jxl_decoder.wasm` is compiled only once per page.
- **Better output.** The PNG keeps the bit depth (8 or 16 bits), the alpha channel (transparency) and the color space (ICC profile / cICP, including HDR) of the image. The original always outputs 16-bit RGB without alpha.
- **Only where needed.** The Service Worker is registered only when the browser cannot decode JPEG XL itself. Otherwise it is not registered, and a previously registered one is removed.
- **Quick first visit and caching.** On the first visit, the decoder is downloaded while the Service Worker is being installed, and the page is reloaded only once. `jxl_decoder.wasm` and `service_worker.js` are kept in Cache Storage.
- **Updates take effect at once.** A new version of `service_worker.js` is picked up on the next visit.
- **Quiet.** No debug output in the console (set `window.serviceWorkerConfig = { log: console.log }` before loading the script to see messages).
- **Small.** Only the decoder part of libjxl is linked.

## Development

Requirements: macOS or Linux, Git, Python 3, Node.js, `zip`.

```sh
npm run setup         # Download libjxl, Emscripten SDK, CMake and Ninja into .deps/
npm run build         # Build dist/service_worker.js and dist/jxl_decoder.wasm
npm run package       # Make dist/jxl-sw-decoder.zip
npm run demo:dev      # Run the demo locally (wrangler dev)
npm run demo:deploy   # Deploy the demo to Cloudflare Workers
```

`WASM_OPT=-Oz npm run build` builds a smaller but slower decoder (the default is `-O3`). The first build takes about 10 minutes.

### Structure

```
src/wasm_demo/        Files that replace or are added to tools/wasm_demo/ of libjxl
  service_worker.js     Service Worker and the page-side code (template)
  client_worker.js      Worker that runs the decoder (embedded into service_worker.js)
  jxl_stream_decoder.*  Streaming JPEG XL -> PNG decoder (C++)
  CMakeLists.txt        Build settings of the decoder
  build_site.py         Assembles service_worker.js from the template
package/              README.txt and the license header for the zip
scripts/              setup / build / package / demo scripts
demo/                 Demo site (Cloudflare Workers static assets)
```

`scripts/build.sh` resets `tools/wasm_demo/` of libjxl (in `.deps/libjxl`), copies `src/wasm_demo/` over it, builds the decoder with Emscripten, and assembles the files with `build_site.py`. The `no_png.*` (PNG writer) of the original is used as is.

To change the libjxl version, edit `scripts/config.sh` and run `rm -rf .deps/libjxl build && npm run setup && npm run build`. When `jxl_decoder.wasm` changes, also change `WASM_CACHE` in `src/wasm_demo/service_worker.js` so that the cached decoder is replaced.

## License

BSD 3-Clause License, the same as libjxl (see [LICENSE](LICENSE)). The built files also contain Brotli, Highway, skcms and the Emscripten runtime; their notices are put in `LICENSE.txt` of the zip.

---

## 日本語

JPEG XLに対応していないブラウザで、JPEG XL（`.jxl`）の画像を表示します。Service Workerが画像のリクエストに割り込み、JPEG XLの画像をWebAssemblyのデコーダーでPNGに変換して返します。HTMLやCSS（`<img src="photo.jxl">`、`url(photo.jxl)`）はそのままで動き、JPEG XLに対応したブラウザでは何もしません。

libjxl v0.13.0の[wasm_demo](https://github.com/libjxl/libjxl/tree/v0.13.0/tools/wasm_demo)をカスタマイズしたものです。

デモ：https://codegrid-jxl-sw-demo.codegrid.workers.dev/ （Microsoft EdgeなどJPEG XLに対応していないブラウザで開いてください）

### 使い方

1. [デモのページ](https://codegrid-jxl-sw-demo.codegrid.workers.dev/jxl-sw-decoder.zip)から`jxl-sw-decoder.zip`をダウンロードします（自分でビルドする場合は下を参照）。
2. `service_worker.js`と`jxl_decoder.wasm`を同じディレクトリーに置きます。Service Workerは、置いたディレクトリー以下のページで働きます。サイト全体で使う場合は、ルートディレクトリーに置きます。
3. JPEG XLの画像を表示するページの`<head>`内で、`service_worker.js`を読み込みます。

   ```html
   <script src="/service_worker.js"></script>
   ```

4. サイトをHTTPSで配信し、`.jxl`のファイルは`Content-Type: image/jxl`で配信します。

COOP・COEPなどの特別なレスポンスヘッダーは不要です。はじめて開いたときは、Service Workerが働き始めたところでページを1度読み込み直します。アニメーションのJPEG XLは、最初のコマだけを表示します。

### オリジナルのwasm_demoとの違い

- **レスポンスヘッダーが不要。** デコーダーをシングルスレッドにしたので、ページをクロスオリジン分離（`Cross-Origin-Opener-Policy`・`Cross-Origin-Embedder-Policy`）する必要がありません。クロスオリジン分離すると、ほかのオリジンの画像やiframeの多くが読み込めなくなります。Service Workerがこれらのヘッダーを付け足すこともしません。
- **速い。** WebAssemblyのSIMDを使います。画像のダウンロードと並行してデコードし、複数の画像を同時にデコードします（Workerは最大4つ）。`jxl_decoder.wasm`のコンパイルは、ページごとに1度だけです。
- **出力の改善。** PNGは、画像のビット深度（8bitまたは16bit）、透明部分（アルファチャンネル）、色空間（ICCプロファイル・cICP、HDRを含む）を保ちます。オリジナルは常に、透明部分のない16bitのRGBで出力します。
- **必要なときだけ動く。** ブラウザ自身がJPEG XLを表示できない場合だけ、Service Workerを登録します。表示できる場合は登録せず、以前に登録したものは解除します。
- **初回の表示とキャッシュ。** はじめて開いたときは、Service Workerを登録している間にデコーダーをダウンロードし、ページの読み込み直しは1度だけです。`jxl_decoder.wasm`と`service_worker.js`はCache Storageに保存します。
- **更新がすぐ効く。** `service_worker.js`を新しくすると、次に開いたときに切り替わります。
- **ログを出さない。** コンソールにデバッグ用のログを出しません（スクリプトを読み込む前に`window.serviceWorkerConfig = { log: console.log }`と書くと表示します）。
- **小さい。** libjxlのうち、デコーダーの部分だけをリンクします。

### 開発

必要なもの：macOSかLinux、Git、Python 3、Node.js、`zip`。

```sh
npm run setup         # libjxl、Emscripten SDK、CMake、Ninjaを.deps/にダウンロード
npm run build         # dist/service_worker.jsとdist/jxl_decoder.wasmをビルド
npm run package       # dist/jxl-sw-decoder.zipを作る
npm run demo:dev      # デモを手元で動かす（wrangler dev）
npm run demo:deploy   # デモをCloudflare Workersにデプロイ
```

`WASM_OPT=-Oz npm run build`とすると、小さいけれど遅いデコーダーをビルドします（既定は`-O3`）。初回のビルドには10分ほどかかります。

`scripts/build.sh`は、libjxl（`.deps/libjxl`）の`tools/wasm_demo/`を元に戻してから`src/wasm_demo/`を上書きでコピーし、Emscriptenでデコーダーをビルドして、`build_site.py`でファイルを組み立てます。オリジナルの`no_png.*`（PNGの書き出し）はそのまま使います。

libjxlのバージョンを変えるときは、`scripts/config.sh`を書き換えて`rm -rf .deps/libjxl build && npm run setup && npm run build`を実行します。`jxl_decoder.wasm`が変わるときは、キャッシュされたデコーダーが入れ替わるように、`src/wasm_demo/service_worker.js`の`WASM_CACHE`も変えます。

### ライセンス

libjxlと同じBSD 3-Clause Licenseです（[LICENSE](LICENSE)）。ビルドしたファイルには、Brotli、Highway、skcms、Emscriptenのランタイムも含まれます。それらのライセンスの表記は、zipの`LICENSE.txt`に入れています。
