// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * Bytes to text and back, as far as the library needs it: TextDecoder and TextEncoder are the
 * browser's, and the Android app's engine has neither.
 */

// The bytes of an ASCII text
export function asciiBytes(s) {
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

/*
 * UTF-8 as it comes in, in pieces cut anywhere: push() gives the text the bytes complete, what is
 * no UTF-8 as U+FFFD
 */
export class Utf8 {
  constructor() {
    this.need = 0;
    this.code = 0;
    this.min = 0;
  }

  push(bytes) {
    const out = [];
    for (const b of bytes) {
      if (this.need) {
        if ((b & 0xc0) === 0x80) {
          this.code = (this.code << 6) | (b & 0x3f);
          if (--this.need === 0) out.push(this._char());
          continue;
        }
        // Cut short by a byte that begins another
        this.need = 0;
        out.push('\ufffd');
      }
      if (b < 0x80) out.push(String.fromCharCode(b));
      else if ((b & 0xe0) === 0xc0) this._begin(1, b & 0x1f, 0x80);
      else if ((b & 0xf0) === 0xe0) this._begin(2, b & 0x0f, 0x800);
      else if ((b & 0xf8) === 0xf0) this._begin(3, b & 0x07, 0x10000);
      else out.push('\ufffd');
    }
    return out.join('');
  }

  // What is held of a character never finished
  end() {
    const cut = this.need > 0;
    this.need = 0;
    return cut ? '\ufffd' : '';
  }

  _begin(need, code, min) {
    this.need = need;
    this.code = code;
    this.min = min;
  }

  _char() {
    const c = this.code;
    const bad = c < this.min || c > 0x10ffff || (c >= 0xd800 && c < 0xe000);
    return bad ? '\ufffd' : String.fromCodePoint(c);
  }
}

export function utf8(bytes) {
  const d = new Utf8();
  return d.push(bytes) + d.end();
}
