// Copyright (c) the JPEG XL Project Authors. All rights reserved.
//
// Use of this source code is governed by a BSD-style
// license that can be found in the LICENSE file.

let decoder = null;

// Messages that arrived before the decoder is ready.
let pending = [];

// uid -> {instance, done}; input is decoded as soon as it arrives.
const jobs = new Map();

const finishJob = (uid, job, status) => {
  let output = null;
  if (status === 1) {
    const size = decoder.HEAP32[job.instance >> 2];
    const addr = decoder.HEAP32[(job.instance + 4) >> 2];
    output = new Uint8Array(size);
    output.set(new Uint8Array(decoder.HEAP8.buffer, addr, size));
  }
  if (job.instance) {
    decoder._jxlStreamDestroy(job.instance);
  }
  job.instance = 0;
  job.done = true;
  // An empty response is an image that fails to load.
  const data = output || new Uint8Array(0);
  postMessage({uid: uid, data: data}, [data.buffer]);
};

const processMessage = (data) => {
  let job = jobs.get(data.uid);
  if (!job) {
    const instance = decoder._jxlStreamCreate();
    job = {instance: instance, done: false};
    jobs.set(data.uid, job);
    if (!instance) {
      finishJob(data.uid, job, 2);
    }
  }
  const chunk = data.data;
  const isLast = !chunk;
  if (job.done) {
    // The image may be complete before the end of the input is reported.
    if (isLast) {
      jobs.delete(data.uid);
    }
    return;
  }
  const size = isLast ? 0 : chunk.length;
  const buffer = size ? decoder._malloc(size) : 0;
  if (size) {
    new Uint8Array(decoder.HEAP8.buffer).set(chunk, buffer);
  }
  const status = decoder._jxlStreamPush(job.instance, buffer, size, isLast);
  if (size) {
    decoder._free(buffer);
  }
  if (status !== 0) {
    finishJob(data.uid, job, status);
  }
  if (isLast) {
    jobs.delete(data.uid);
  }
};

onmessage = function(event) {
  const data = event.data;
  if (data.op === 'init') {
    initDecoder(data.module);
  } else if (data.op === 'decodeJxl') {
    if (decoder) {
      processMessage(data);
    } else {
      pending.push(data);
    }
  }
};

const onLoadJxlModule = (instance) => {
  decoder = instance;
  const queued = pending;
  pending = [];
  for (let i = 0; i < queued.length; ++i) {
    processMessage(queued[i]);
  }
};

importScripts('jxl_decoder.js');

// The page compiles jxl_decoder.wasm once and passes the module to every
// worker; without it, the worker fetches and compiles the file by itself.
const initDecoder = (module) => {
  const config = {
    mainScriptUrlOrBlob: 'jxl_decoder.js',
    INITIAL_MEMORY: 16 * 1024 * 1024,
  };
  if (module) {
    config.instantiateWasm = (imports, successCallback) => {
      WebAssembly.instantiate(module, imports)
          .then((instance) => successCallback(instance, module));
      return {};
    };
  }
  JxlDecoderModule(config).then(onLoadJxlModule);
};
