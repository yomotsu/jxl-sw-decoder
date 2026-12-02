// Copyright (c) the JPEG XL Project Authors. All rights reserved.
//
// Use of this source code is governed by a BSD-style
// license that can be found in the LICENSE file.

// Streaming JXL -> PNG decoder for the Service Worker demo.
//
// Input is pushed in chunks while it is downloaded, so decoding overlaps the
// download. The first frame is wrapped into an uncompressed PNG in the original
// color space (ICC / cICP), with the original bit depth (8 or 16 bits) and
// alpha channel.

#include "tools/wasm_demo/jxl_stream_decoder.h"

#include <jxl/cms.h>
#include <jxl/decode.h>
#include <jxl/decode_cxx.h>

#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <vector>

#include "tools/wasm_demo/no_png.h"

extern "C" {

namespace {

struct StreamDecoderPrivate {
  // Due to "Standard Layout" rules it is guaranteed that address of the entity
  // and its first non-static member are the same.
  StreamDecoderOutput output;

  JxlDecoderPtr decoder;
  JxlBasicInfo info;
  JxlPixelFormat format;
  std::vector<uint8_t> input;
  std::vector<uint8_t> pixels;
  std::vector<uint8_t> icc;
  std::vector<uint8_t> cicp;
};

void MaybeMakeCicp(const JxlColorEncoding& clr, std::vector<uint8_t>* cicp) {
  cicp->clear();
  uint8_t color_primaries = 0;
  uint8_t transfer_function = static_cast<uint8_t>(clr.transfer_function);

  if (clr.color_space != JXL_COLOR_SPACE_RGB) {
    return;
  }
  if (clr.primaries == JXL_PRIMARIES_P3) {
    if (clr.white_point == JXL_WHITE_POINT_D65) {
      color_primaries = 12;
    } else if (clr.white_point == JXL_WHITE_POINT_DCI) {
      color_primaries = 11;
    } else {
      return;
    }
  } else if (clr.primaries != JXL_PRIMARIES_CUSTOM &&
             clr.white_point == JXL_WHITE_POINT_D65) {
    color_primaries = static_cast<uint8_t>(clr.primaries);
  } else {
    return;
  }
  if (clr.transfer_function == JXL_TRANSFER_FUNCTION_UNKNOWN ||
      clr.transfer_function == JXL_TRANSFER_FUNCTION_GAMMA) {
    return;
  }

  cicp->resize(4);
  cicp->at(0) = color_primaries;    // Colour Primaries
  cicp->at(1) = transfer_function;  // Transfer Function
  cicp->at(2) = 0;                  // Matrix Coefficients
  cicp->at(3) = 1;                  // Video Full Range Flag
}

}  // namespace

StreamDecoderOutput* jxlStreamCreate() {
  StreamDecoderPrivate* self = new StreamDecoderPrivate();
  self->decoder = JxlDecoderMake(nullptr);
  JxlDecoder* dec = self->decoder.get();
  if (!dec ||
      JXL_DEC_SUCCESS != JxlDecoderSubscribeEvents(
                             dec, JXL_DEC_BASIC_INFO | JXL_DEC_COLOR_ENCODING |
                                      JXL_DEC_FULL_IMAGE) ||
      JXL_DEC_SUCCESS != JxlDecoderSetCms(dec, *JxlGetDefaultCms()) ||
      JXL_DEC_SUCCESS != JxlDecoderSetUnpremultiplyAlpha(dec, JXL_TRUE)) {
    delete self;
    return nullptr;
  }
  return &self->output;
}

/*
  Returns:
    0 - needs more input
    1 - PNG is ready (output.data / output.size)
    2 - error
 */
uint32_t jxlStreamPush(StreamDecoderOutput* instance, const uint8_t* data,
                       size_t size, bool is_last) {
  if (instance == nullptr) return 2;
  StreamDecoderPrivate* self =
      reinterpret_cast<StreamDecoderPrivate*>(instance);
  if (self->output.data) return 1;
  JxlDecoder* dec = self->decoder.get();

  // Bytes not consumed by the decoder yet are kept in front of the new ones.
  self->input.insert(self->input.end(), data, data + size);
  if (JXL_DEC_SUCCESS !=
      JxlDecoderSetInput(dec, self->input.data(), self->input.size())) {
    return 2;
  }
  if (is_last) {
    JxlDecoderCloseInput(dec);
  }

  auto release_input = [&]() {
    size_t unused = JxlDecoderReleaseInput(dec);
    self->input.erase(self->input.begin(),
                      self->input.end() - static_cast<ptrdiff_t>(unused));
  };

  while (true) {
    JxlDecoderStatus status = JxlDecoderProcessInput(dec);
    if (status == JXL_DEC_NEED_MORE_INPUT) {
      release_input();
      return is_last ? 2 : 0;
    } else if (status == JXL_DEC_BASIC_INFO) {
      if (JXL_DEC_SUCCESS != JxlDecoderGetBasicInfo(dec, &self->info)) {
        release_input();
        return 2;
      }
      bool wide = self->info.bits_per_sample > 8 ||
                  self->info.exponent_bits_per_sample > 0;
      self->format = {self->info.alpha_bits > 0 ? 4u : 3u,
                      wide ? JXL_TYPE_UINT16 : JXL_TYPE_UINT8, JXL_BIG_ENDIAN,
                      0};
    } else if (status == JXL_DEC_COLOR_ENCODING) {
      JxlColorEncoding encoding;
      if (JXL_DEC_SUCCESS == JxlDecoderGetColorAsEncodedProfile(
                                 dec, JXL_COLOR_PROFILE_TARGET_DATA,
                                 &encoding)) {
        MaybeMakeCicp(encoding, &self->cicp);
      }
      size_t icc_size = 0;
      if (JXL_DEC_SUCCESS ==
              JxlDecoderGetICCProfileSize(dec, JXL_COLOR_PROFILE_TARGET_DATA,
                                          &icc_size) &&
          icc_size > 0) {
        self->icc.resize(icc_size);
        if (JXL_DEC_SUCCESS != JxlDecoderGetColorAsICCProfile(
                                   dec, JXL_COLOR_PROFILE_TARGET_DATA,
                                   self->icc.data(), icc_size)) {
          self->icc.clear();
        }
      }
    } else if (status == JXL_DEC_NEED_IMAGE_OUT_BUFFER) {
      size_t buffer_size = 0;
      if (JXL_DEC_SUCCESS !=
          JxlDecoderImageOutBufferSize(dec, &self->format, &buffer_size)) {
        release_input();
        return 2;
      }
      self->pixels.resize(buffer_size);
      if (JXL_DEC_SUCCESS != JxlDecoderSetImageOutBuffer(dec, &self->format,
                                                         self->pixels.data(),
                                                         buffer_size)) {
        release_input();
        return 2;
      }
    } else if (status == JXL_DEC_FULL_IMAGE) {
      // Just the 1-st frame.
      release_input();
      self->output.data = WrapPixelsToPng(
          self->info.xsize, self->info.ysize,
          self->format.data_type == JXL_TYPE_UINT16 ? 16 : 8,
          self->format.num_channels == 4, self->pixels.data(), self->icc,
          self->cicp, &self->output.size);
      std::vector<uint8_t>().swap(self->pixels);
      std::vector<uint8_t>().swap(self->input);
      return self->output.data ? 1 : 2;
    } else {
      // JXL_DEC_SUCCESS before a full image, or an error.
      release_input();
      return 2;
    }
  }
}

void jxlStreamDestroy(StreamDecoderOutput* instance) {
  if (instance == nullptr) return;
  StreamDecoderPrivate* self =
      reinterpret_cast<StreamDecoderPrivate*>(instance);
  if (self->output.data) {
    free(self->output.data);
  }
  delete self;
}

}  // extern "C"
