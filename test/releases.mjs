// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The releases that the page is shown with in Chrome and in the demo, made up: each as its release.json says it is
 * (tools/release.mjs), and pre. News as long as real ones, for the pictures. The newest is first.
 */
export const RELEASES = [
  {
    version: '0.0.1', date: '2026-12-27', pre: false, watches: ['hk10promaxplus'],
    changes: {
      en: ['New watch face: steps and battery stand out', 'Pairs with an Android phone, and helps you find it', 'A number guards each connection from strangers'],
      zh: ['新表盘：步数和电量更醒目', '和安卓手机配对，能帮你找手机', '连接网页先对数字，别人连不上'],
    },
  },
];
