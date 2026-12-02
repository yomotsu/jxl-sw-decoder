// Copyright (c) the JPEG XL Project Authors. All rights reserved.
//
// Use of this source code is governed by a BSD-style
// license that can be found in the LICENSE file.

/*
 * ServiceWorker script.
 *
 * Multi-threading in WASM is currently implemented by the means of
 * SharedArrayBuffer. Due to infamous vulnerabilities this feature is disabled
 * unless site is running in "cross-origin isolated" mode.
 * If there is not enough control over the server (e.g. when pages are hosted as
 * "github pages") ServiceWorker is used to upgrade responses with corresponding
 * headers.
 *
 * This script could be executed in 2 environments: HTML page or ServiceWorker.
 * The environment is detected by the type of "window" reference.
 *
 * When this script is executed from HTML page then ServiceWorker is registered.
 * Page reload might be necessary in some situations. By default it is done via
 * `window.location.reload()`. However this can be altered by setting a
 * configuration object `window.serviceWorkerConfig`. It's `doReload` property
 * should be a replacement callable.
 *
 * When this script is executed from ServiceWorker then standard lifecycle
 * event dispatchers are setup along with `fetch` interceptor.
 */

(() => {
  // Set COOP/COEP headers for document/script responses; use when this can not
  // be done on server side (e.g. GitHub Pages).
  const FORCE_COP = false;
  // Interpret 'content-type: application/octet-stream' as JXL; use when server
  // does not set appropriate content type (e.g. GitHub Pages).
  const FORCE_DECODING = true;
  // Embedded (baked-in) responses for faster turn-around.
  const EMBEDDED = {
    'client_worker.js': '$client_worker.js$',
    'jxl_decoder.js': '$jxl_decoder.js$',
  };

  // Enable SharedArrayBuffer.
  const setCopHeaders = (headers) => {
    headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  };

  // Inflight object: {clientId, uid, timestamp, controller}
  const inflight = [];

  // Generate (very likely) unique string.
  const makeUid = () => {
    return Math.random().toString(36).substring(2) +
        Math.random().toString(36).substring(2);
  };

  // Make list (non-recursively) of transferable entities.
  const gatherTransferrables = (...args) => {
    const result = [];
    for (let i = 0; i < args.length; ++i) {
      if (args[i] && args[i].buffer) {
        result.push(args[i].buffer);
      }
    }
    return result;
  };

  // Serve items that are embedded in this service worker.
  const maybeProcessEmbeddedResources = (event) => {
    const url = event.request.url;
    // Shortcut for baked-in scripts.
    for (const [key, value] of Object.entries(EMBEDDED)) {
      if (url.endsWith(key)) {
        const headers = new Headers();
        headers.set('Content-Type', 'application/javascript');
        setCopHeaders(headers);

        event.respondWith(new Response(value, {
          status: 200,
          statusText: 'OK',
          headers: headers,
        }));
        return true;
      }
    }
    return false;
  };

  // Decode JXL image response and serve it as a PNG image.
  const wrapImageResponse = async (clientId, originalResponse) => {
    // TODO(eustas): cache?
    const client = await clients.get(clientId);
    // Client is gone? Not our problem then.
    if (!client) {
      return originalResponse;
    }

    const inputStream = await originalResponse.body;
    // Can't use "BYOB" for regular responses.
    const reader = inputStream.getReader();

    const inflightEntry = {
      clientId: clientId,
      uid: makeUid(),
      timestamp: Date.now(),
      inputStreamReader: reader,
      outputStreamController: null
    };
    inflight.push(inflightEntry);

    const outputStream = new ReadableStream({
      start: (controller) => {
        inflightEntry.outputStreamController = controller;
      }
    });

    const onRead = (chunk) => {
      const msg = {
        op: 'decodeJxl',
        uid: inflightEntry.uid,
        url: originalResponse.url,
        data: chunk.value || null
      };
      client.postMessage(msg, gatherTransferrables(msg.data));
      if (!chunk.done) {
        reader.read().then(onRead);
      }
    };
    // const view = new SharedArrayBuffer(65536);
    const view = new Uint8Array(65536);
    reader.read(view).then(onRead);

    let modifiedResponseHeaders = new Headers(originalResponse.headers);
    modifiedResponseHeaders.delete('Content-Length');
    modifiedResponseHeaders.set('Content-Type', 'image/png');
    modifiedResponseHeaders.set('Server', 'ServiceWorker');
    return new Response(outputStream, {headers: modifiedResponseHeaders});
  };

  // Check if response needs decoding; if so - do it.
  const wrapImageRequest = async (clientId, request) => {
    let modifiedRequestHeaders = new Headers(request.headers);
    modifiedRequestHeaders.append('Accept', 'image/jxl');
    let modifiedRequest =
        new Request(request, {headers: modifiedRequestHeaders});
    let originalResponse = await fetch(modifiedRequest);
    let contentType = originalResponse.headers.get('Content-Type');

    let isJxlResponse = (contentType === 'image/jxl');
    if (FORCE_DECODING && contentType === 'application/octet-stream') {
      isJxlResponse = true;
    }
    if (isJxlResponse) {
      return wrapImageResponse(clientId, originalResponse);
    }

    return originalResponse;
  };

  const reportError = (err) => {
    // console.error(err);
  };

  const upgradeResponse = (response) => {
    if (response.status === 0) {
      return response;
    }

    const newHeaders = new Headers(response.headers);
    setCopHeaders(newHeaders);

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: newHeaders,
    });
  };

  // Process fetch request; either bypass, or serve embedded resource,
  // or upgrade.
  const onFetch = async (event) => {
    const clientId = event.clientId;
    const request = event.request;

    // Pass direct cached resource requests.
    if (request.cache === 'only-if-cached' && request.mode !== 'same-origin') {
      return;
    }

    // Serve backed resources.
    if (maybeProcessEmbeddedResources(event)) {
      return;
    }

    if (request.method === 'GET' &&
        (request.url === self.location.href ||
         new URL(request.url).pathname ===
             new URL(WASM_FILE, self.location.href).pathname)) {
      event.respondWith(serveCached(request));
      return;
    }

    // Notify server we are JXL-capable.
    if (request.destination === 'image') {
      let accept = request.headers.get('Accept');
      // Only if browser does not support JXL.
      if (accept.indexOf('image/jxl') === -1) {
        event.respondWith(wrapImageRequest(clientId, request));
      }
      return;
    }

    if (FORCE_COP) {
      event.respondWith(
          fetch(event.request).then(upgradeResponse).catch(reportError));
    }
  };

  // Serve decoded bytes.
  const onMessage = (event) => {
    const data = event.data;
    const uid = data.uid;
    let inflightEntry = null;
    for (let i = 0; i < inflight.length; ++i) {
      if (inflight[i].uid === uid) {
        inflightEntry = inflight[i];
        break;
      }
    }
    if (!inflightEntry) {
      return;
    }
    inflightEntry.outputStreamController.enqueue(data.data);
    inflightEntry.outputStreamController.close();
  };

  // This method is "main" for service worker.
  // jxl_decoder.wasm and this script are kept in Cache Storage, so that pages
  // controlled by the Service Worker get them without asking the server, and
  // the page always runs the same version of this script as the Service
  // Worker. Change the version when jxl_decoder.wasm changes.
  const WASM_CACHE_PREFIX = 'jxl-sw-decoder-';
  const WASM_CACHE = WASM_CACHE_PREFIX + 'v0.13.0-3';
  const WASM_FILE = 'jxl_decoder.wasm';

  const serveCached = (request) => {
    return caches.open(WASM_CACHE).then((cache) => {
      return cache.match(request.url).then((cached) => {
        if (cached) {
          return cached;
        }
        return fetch(request.url).then((response) => {
          if (response.ok) {
            cache.put(request.url, response.clone());
          }
          return response;
        });
      });
    });
  };

  const serviceWorkerMain = () => {
    // ServiceWorker lifecycle.
    self.addEventListener('install', (event) => {
      // The browser has just downloaded this script; this hits the HTTP cache.
      event.waitUntil(caches.open(WASM_CACHE)
                          .then((cache) => cache.add(self.location.href))
                          .catch(() => {})
                          .then(() => self.skipWaiting()));
    });
    self.addEventListener('activate', (event) => {
      event.waitUntil(caches.keys()
                          .then((keys) => Promise.all(keys.map((key) => {
                            if (key.startsWith(WASM_CACHE_PREFIX) &&
                                key !== WASM_CACHE) {
                              return caches.delete(key);
                            }
                          })))
                          .then(() => self.clients.claim()));
    });
    self.addEventListener('message', onMessage);
    // Intercept some requests.
    self.addEventListener('fetch', onFetch);
  };

  // Service workers does not support multi-threading; that is why decoding is
  // relayed back to "client" (document / window).
  // Several images are decoded in parallel, one image per "client" worker
  // (the decoder itself is single-threaded, so no SharedArrayBuffer is needed).
  const prepareClient = (scriptUrl) => {
    const numWorkers =
        Math.max(1, Math.min((navigator.hardwareConcurrency || 2) - 1, 4));
    const pool = [];
    // uid -> pool entry that decodes the image.
    const assigned = new Map();

    // jxl_decoder.wasm is fetched and compiled once in the page, and the
    // compiled module is shared by all workers.
    let wasmModule = null;
    const loadWasmModule = () => {
      if (!wasmModule) {
        const url = new URL('jxl_decoder.wasm', scriptUrl);
        wasmModule = WebAssembly.compileStreaming(fetch(url))
            .catch(() => fetch(url)
                .then((response) => response.arrayBuffer())
                .then((bytes) => WebAssembly.compile(bytes)))
            // The worker fetches the file by itself then.
            .catch(() => null);
      }
      return wasmModule;
    };

    const createWorker = () => {
      const entry = {worker: new Worker('client_worker.js'), load: 0};
      loadWasmModule().then((module) => {
        entry.worker.postMessage({op: 'init', module: module});
      });
      entry.worker.onmessage = (event) => {
        const data = event.data;
        if (assigned.get(data.uid) === entry) {
          assigned.delete(data.uid);
          entry.load--;
        }
        navigator.serviceWorker.controller.postMessage(
            data, gatherTransferrables(data.data));
      };
      return entry;
    };

    // More workers are created only while all the others are busy.
    const pickWorker = () => {
      let best = null;
      for (let i = 0; i < pool.length; ++i) {
        if (!best || pool[i].load < best.load) {
          best = pool[i];
        }
      }
      if ((!best || best.load > 0) && pool.length < numWorkers) {
        best = createWorker();
        pool.push(best);
      }
      return best;
    };

    // Forward ServiceWorker requests to "Client" workers. All chunks of one
    // image go to the same worker.
    navigator.serviceWorker.addEventListener('message', (event) => {
      const data = event.data;
      let entry = assigned.get(data.uid);
      if (!entry) {
        entry = pickWorker();
        entry.load++;
        assigned.set(data.uid, entry);
      }
      entry.worker.postMessage(data, gatherTransferrables(data.data));
    });

    // Get one worker ready before the first image arrives.
    const warmUp = () => {
      if (pool.length === 0) {
        pool.push(createWorker());
      }
    };
    return {warmUp: warmUp};
  };

  // Executed in HTML page environment.
  const maybeRegisterServiceWorker = (scriptUrl, beforeReload) => {
    const config = {
      // Nothing is logged by default; set window.serviceWorkerConfig.log to
      // console.log to see what happens.
      log: () => {},
      error: console.error,
      requestReload: (msg) => window.location.reload(),
      ...window.serviceWorkerConfig  // add overrides
    }

    if (!window.isSecureContext) {
      config.log('Secure context is required for this ServiceWorker.');
      return;
    }

    const nav = navigator;  // Explicitly capture navigator object.
    // Reload once a Service Worker takes over the page: on the first visit,
    // so that the images are requested again through it, and after an update,
    // since the embedded decoder script of the old version does not match the
    // current jxl_decoder.wasm.
    const reload = () => {
      beforeReload.then(() => {
        config.requestReload(
            'Reload to allow Service Worker process all requests');
      });
    };
    nav.serviceWorker.addEventListener('controllerchange', reload, {once: true});
    const onServiceWorkerRegistrationSuccess = (registration) => {
      config.log('Service Worker registered', registration.scope);
      if (!nav.serviceWorker.controller) {
        // Already active (e.g. after a hard reload): no "controllerchange"
        // will come. Otherwise wait for it instead of reloading too early.
        if (registration.active && !registration.installing &&
            !registration.waiting) {
          reload();
        }
        return;
      }
      // register() does not look for a new version of an existing
      // registration; check explicitly so that updates take effect at once.
      registration.update().catch(() => {});
    };

    const onServiceWorkerRegistrationFailure = (err) => {
      config.error('Service Worker failed to register:', err);
    };

    navigator.serviceWorker.register(scriptUrl)
        .then(
            onServiceWorkerRegistrationSuccess,
            onServiceWorkerRegistrationFailure);
  };

  // 1x1 JXL image. A "data:" URL never reaches a Service Worker, so this
  // tells whether the browser itself decodes JXL.
  const JXL_PROBE = 'data:image/jxl;base64,/woAEAAJCAYBAAwASyAY';

  const supportsJxl = () => new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image.width === 1);
    image.onerror = () => resolve(false);
    image.src = JXL_PROBE;
  });

  // Browsers that decode JXL natively need no Service Worker; remove the one
  // registered before (e.g. when the browser was updated).
  const unregisterServiceWorker = (scriptUrl) => {
    navigator.serviceWorker.getRegistrations().then((registrations) => {
      for (const registration of registrations) {
        const worker = registration.active || registration.waiting ||
            registration.installing;
        if (worker && worker.scriptURL === scriptUrl) {
          registration.unregister();
        }
      }
    });
  };

  const pageMain = () => {
    if (!('serviceWorker' in navigator)) {
      return;
    }
    // "currentScript" is only available synchronously.
    const scriptUrl = window.document.currentScript.src;
    // Listen to the Service Worker before anything else, so that no decoding
    // request is missed; workers are created only when a request comes.
    const client = prepareClient(scriptUrl);
    // A Service Worker controls the page only when the browser was found
    // not to support JXL before; get the decoder ready without waiting for
    // the check.
    if (navigator.serviceWorker.controller) {
      client.warmUp();
    }
    supportsJxl().then((supported) => {
      if (supported) {
        unregisterServiceWorker(scriptUrl);
      } else {
        // First visit: download the decoder while the Service Worker is
        // being installed. The reload waits for it (a reload would abort the
        // download), so that the page after the reload finds it in the HTTP
        // cache. The images are not shown before the reload anyway.
        let beforeReload = Promise.resolve();
        if (!navigator.serviceWorker.controller) {
          const wasmUrl = new URL(WASM_FILE, scriptUrl).href;
          beforeReload = fetch(wasmUrl)
                             .then((response) => {
                               if (!response.ok) {
                                 return;
                               }
                               // Hand it over to the Service Worker as well.
                               return caches.open(WASM_CACHE).then(
                                   (cache) => cache.put(wasmUrl, response));
                             })
                             .catch(() => {});
        }
        maybeRegisterServiceWorker(scriptUrl, beforeReload);
      }
    });
  };

  // Detect environment and run corresponding "main" method.
  if (typeof window === 'undefined') {
    serviceWorkerMain();
  } else {
    pageMain();
  }
})();
