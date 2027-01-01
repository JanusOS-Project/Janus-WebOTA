// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * What is in the packages the tests made, for the made-up watch: a control packet is encrypted, and the watch
 * knows what comes before it comes. By the packet's first 32 bytes, the SHA-256 of what is in it, which are not.
 * The watch a package is for (model) is never sent, and only the made-up one knows it: what runs there then goes by it.
 * Two packages of the same images have the same packet, and the watch of the later one.
 */
const made = new Map();
const hex = (b) => Array.from(b.subarray(0, 32), (x) => x.toString(16).padStart(2, '0')).join('');

export const isMade = (ctrl, images, model = null) => { made.set(hex(ctrl), { images, model: model || null }); };

// The images, [{ id, data }], of the package whose control packet this is; none of one made elsewhere
export const madeOf = (ctrl) => made.get(hex(ctrl))?.images ?? [];

// The key of the watch it was made for; null if it does not say, or was made elsewhere
export const madeFor = (ctrl) => made.get(hex(ctrl))?.model ?? null;
