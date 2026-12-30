// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The tests in parts, for several machines at once (.github/workflows/pages.yml): with PART=2/4 each fourth from the
 * second on, without it all of them.
 */
export function parts(part = process.env.PART || '1/1') {
  const [, at, of] = (/^([1-9]\d*)\/([1-9]\d*)$/.exec(part) ?? []).map(Number);
  if (!(at <= of)) throw new Error(`PART is "${part}", not as 2/4`);
  let n = 0;
  // Asked once for each, in their order: whether it is in this part
  return () => n++ % of === at - 1;
}
