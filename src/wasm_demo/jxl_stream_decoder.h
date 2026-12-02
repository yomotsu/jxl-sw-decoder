// Copyright (c) the JPEG XL Project Authors. All rights reserved.
//
// Use of this source code is governed by a BSD-style
// license that can be found in the LICENSE file.

#ifndef TOOLS_WASM_DEMO_JXL_STREAM_DECODER_H_
#define TOOLS_WASM_DEMO_JXL_STREAM_DECODER_H_

#include <stddef.h>
#include <stdint.h>

extern "C" {

typedef struct StreamDecoderOutput {
  uint32_t size = 0;
  uint8_t* data = nullptr;

  // The rest is opaque.
} StreamDecoderOutput;

StreamDecoderOutput* jxlStreamCreate();

uint32_t jxlStreamPush(StreamDecoderOutput* instance, const uint8_t* data,
                       size_t size, bool is_last);

void jxlStreamDestroy(StreamDecoderOutput* instance);

}  // extern "C"

#endif  // TOOLS_WASM_DEMO_JXL_STREAM_DECODER_H_
