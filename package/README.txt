jxl-sw-decoder
==============

[English] (日本語は下にあります)

Shows JPEG XL (.jxl) images in browsers that cannot decode JPEG XL natively.
A Service Worker intercepts image requests and converts JPEG XL images into
PNG with a WebAssembly decoder. The HTML and CSS stay as they are
(<img src="photo.jxl">, url(photo.jxl)). Browsers that support JPEG XL do
nothing.

This is a customized build of the wasm_demo of libjxl v0.13.0
(https://github.com/libjxl/libjxl/tree/v0.13.0/tools/wasm_demo).


Files
-----

  service_worker.js   Script to load in the page (it is also the Service Worker)
  jxl_decoder.wasm    JPEG XL decoder (WebAssembly)
  LICENSE.txt         License notices


Installation
------------

1. Put service_worker.js and jxl_decoder.wasm in the same directory.
   The Service Worker works on the pages in that directory and below it,
   so put them in the root directory to use them on the whole site.

2. Load service_worker.js in the <head> of each page that shows JPEG XL images.

     <script src="/service_worker.js"></script>

3. Serve the site over HTTPS (http://localhost also works for testing).

4. Serve .jxl files with "Content-Type: image/jxl".

No special response headers (COOP / COEP) are needed.

On the first visit, the page is reloaded once when the Service Worker starts
working. Animated JPEG XL images show the first frame only.


Differences from the original wasm_demo
---------------------------------------

- No response headers needed: the decoder is single-threaded, so the page does
  not have to be cross-origin isolated (Cross-Origin-Opener-Policy /
  Cross-Origin-Embedder-Policy). The Service Worker does not add these headers
  either.
- Faster decoding: WebAssembly SIMD is used. Images are decoded while they are
  being downloaded, and several images are decoded at the same time (up to 4
  workers). jxl_decoder.wasm is compiled only once per page.
- Output: the PNG keeps the bit depth (8 or 16 bits) and the alpha channel
  (transparency) of the image, as well as its color space (ICC profile / cICP,
  including HDR). The original always outputs 16-bit RGB without alpha.
- Only in browsers without JPEG XL support: the Service Worker is registered
  only when the browser cannot decode JPEG XL itself. Otherwise it is not
  registered, and a previously registered one is removed.
- Caching: jxl_decoder.wasm and service_worker.js are kept in Cache Storage, so
  pages controlled by the Service Worker do not download them again.
- Updates: a new version of service_worker.js takes effect on the next visit
  (the page is reloaded once).
- No debug output in the console. Set window.serviceWorkerConfig = { log:
  console.log } before loading the script to see messages.
- Only the decoder part of libjxl is included.


Build
-----

  libjxl      v0.13.0 (5a7da83447212fe4900fc29ce97430b881caa67e)
  Emscripten  3.1.51
  Options     -O3, -msimd128, JPEGXL_ENABLE_WASM_THREADS=OFF


License
-------

libjxl is licensed under the BSD 3-Clause License. This package also contains
Brotli, Highway, skcms and the Emscripten runtime. Keep LICENSE.txt with the
files when you redistribute them.



[日本語]

JPEG XLに対応していないブラウザで、JPEG XL（.jxl）の画像を表示します。
Service Workerが画像のリクエストに割り込み、JPEG XLの画像をWebAssemblyの
デコーダーでPNGに変換して返します。HTMLやCSS（<img src="photo.jxl">、
url(photo.jxl)）はそのままで動きます。JPEG XLに対応したブラウザでは何もしません。

libjxl v0.13.0のwasm_demo
（https://github.com/libjxl/libjxl/tree/v0.13.0/tools/wasm_demo）を
カスタマイズしてビルドしたものです。


ファイル
--------

  service_worker.js   ページで読み込むスクリプト（Service Worker本体を兼ねる）
  jxl_decoder.wasm    JPEG XLのデコーダー（WebAssembly）
  LICENSE.txt         ライセンスの表記


設置方法
--------

1. service_worker.jsとjxl_decoder.wasmを同じディレクトリーに置きます。
   Service Workerは、置いたディレクトリー以下のページで働きます。
   サイト全体で使う場合は、ルートディレクトリーに置きます。

2. JPEG XLの画像を表示するページの<head>内で、service_worker.jsを読み込みます。

     <script src="/service_worker.js"></script>

3. サイトをHTTPSで配信します（確認用のhttp://localhostでも動きます）。

4. .jxlのファイルは「Content-Type: image/jxl」で配信します。

COOP・COEPなどの特別なレスポンスヘッダーは不要です。

はじめて開いたときは、Service Workerが働き始めたところでページを1度読み込み
直します。アニメーションのJPEG XLは、最初のコマだけを表示します。


オリジナルのwasm_demoとの違い
-----------------------------

- レスポンスヘッダーが不要：デコーダーをシングルスレッドにしたので、ページを
  クロスオリジン分離（Cross-Origin-Opener-Policy・Cross-Origin-Embedder-Policy）
  する必要がありません。Service Workerがこれらのヘッダーを付け足すこともしません。
- デコードが速い：WebAssemblyのSIMDを使います。画像のダウンロードと並行して
  デコードし、複数の画像を同時にデコードします（Workerは最大4つ）。
  jxl_decoder.wasmのコンパイルは、ページごとに1度だけです。
- 出力：PNGは、画像のビット深度（8bitまたは16bit）と透明部分（アルファ
  チャンネル）、色空間（ICCプロファイル・cICP、HDRを含む）を保ちます。
  オリジナルは常に、透明部分のない16bitのRGBで出力します。
- 対応していないブラウザでだけ動く：ブラウザ自身がJPEG XLを表示できない場合だけ
  Service Workerを登録します。表示できる場合は登録せず、以前に登録したものは
  解除します。
- キャッシュ：jxl_decoder.wasmとservice_worker.jsをCache Storageに保存し、
  Service Workerが働いているページでは再ダウンロードしません。
- 更新：service_worker.jsを新しくすると、次に開いたときに切り替わります
  （ページを1度読み込み直します）。
- コンソールにデバッグ用のログを出しません。スクリプトを読み込む前に
  window.serviceWorkerConfig = { log: console.log } と書くと表示します。
- libjxlのうち、デコーダーの部分だけを含みます。


ビルド
------

  libjxl      v0.13.0（5a7da83447212fe4900fc29ce97430b881caa67e）
  Emscripten  3.1.51
  オプション  -O3、-msimd128、JPEGXL_ENABLE_WASM_THREADS=OFF


ライセンス
----------

libjxlはBSD 3-Clause Licenseです。このパッケージには、Brotli、Highway、
skcms、Emscriptenのランタイムも含まれます。再配布するときは、LICENSE.txtを
ファイルと一緒に添えてください。
