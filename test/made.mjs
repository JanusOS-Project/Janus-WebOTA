// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * What is in the packages the tests made, for the made-up watch: a control packet is encrypted, and the watch
 * knows what comes before it comes. By the packet's first 32 bytes, the SHA-256 of what is in it, which are not.
 */
const made = new Map();
const hex = (b) => Array.from(b.subarray(0, 32), (x) => x.toString(16).padStart(2, '0')).join('');

export const isMade = (ctrl, images) => { made.set(hex(ctrl), images); };

// The images, [{ id, data }], of the package whose control packet this is; none of one made elsewhere
export const madeOf = (ctrl) => made.get(hex(ctrl)) ?? [];
