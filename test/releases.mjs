// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The releases that the page is shown with in Chrome and in the demo, made up: each as its release.json says it is
 * (tools/release.mjs), and pre. News as long as real ones, for the pictures. The newest is first. The HK10 Pro Max is
 * in the one still to be tried alone: another choice than the other watch has, and of a pre-release only.
 */
const PLUS = ['hk10promaxplus'];

export const RELEASES = [
  {
    version: '0.0.3', date: '2026-12-28', pre: true, watches: ['hk10promaxplus', 'hk10promax'],
    changes: {
      en: ['Runs on the HK10 Pro Max too', 'Music controls on the watch'],
      zh: ['HK10 Pro Max 也能用了', '在手表上控制手机放音乐'],
    },
  },
  {
    version: '0.0.2', date: '2026-12-27', pre: false, watches: PLUS,
    changes: {
      en: ['The battery lasts about a day longer', 'Alarms ring while the phone is away', 'The time is right again after a restart'],
      zh: ['一次充电大约能多用一天', '手机不在身边，闹钟照样响', '手表重启以后，时间不会再错'],
    },
  },
  {
    version: '0.0.1', date: '2026-12-14', pre: false, watches: PLUS,
    changes: {
      en: ['New watch face: steps and battery stand out', 'Pairs with an Android phone, and helps you find it', 'A number guards each connection from strangers'],
      zh: ['新表盘：步数和电量更醒目', '和安卓手机配对，能帮你找手机', '连接网页先对数字，别人连不上'],
    },
  },
  {
    version: '0.0.0', date: '2026-12-05', pre: false, watches: PLUS,
    changes: { en: ['The first version: the time, steps and heart rate'], zh: ['第一个版本：看时间、记步数、测心率'] },
  },
];

// The one taken if nobody chooses
export const NEWEST = RELEASES.find((r) => !r.pre);
