// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The releases that the page is shown with in Chrome and in the demo, made up: those of JanusOS, and those of the boot
 * manager, which has numbers of its own from 0.0.4 on; the two before were of both in one (joint). News as long as real ones,
 * for the pictures. The newest is first. The HK10 Pro Max and the ULTRA3 are in the JanusOS still to be tried alone:
 * another choice than the HK10 Pro Max+ has, and of a pre-release only.
 */
const PLUS = ['hk10promaxplus'], ALL = ['hk10promaxplus', 'hk10promax', 'hk10ultra3'];

export const RELEASES = [
  {
    version: '0.0.3', date: '2026-12-28', pre: true, watches: ALL, needs: { jbm: '0.0.4' },
    changes: {
      en: ['Runs on the HK10 Pro Max and ULTRA3 too', 'Music controls on the watch'],
      zh: ['HK10 Pro Max 和 ULTRA3 也能用了', '在手表上控制手机放音乐'],
    },
  },
  {
    version: '0.0.2', date: '2026-12-27', pre: false, watches: PLUS, needs: { jbm: '0.0.1' },
    changes: {
      en: ['The battery lasts about a day longer', 'Alarms ring while the phone is away', 'The time is right again after a restart'],
      zh: ['一次充电大约能多用一天', '手机不在身边，闹钟照样响', '手表重启以后，时间不会再错'],
    },
  },
  {
    version: '0.0.1', date: '2026-12-14', pre: false, watches: PLUS, joint: true,
    changes: {
      en: ['New watch face: steps and battery stand out', 'Pairs with an Android phone, and helps you find it', 'A number guards each connection from strangers'],
      zh: ['新表盘：步数和电量更醒目', '和安卓手机配对，能帮你找手机', '连接网页先对数字，别人连不上'],
    },
  },
  {
    version: '0.0.0', date: '2026-12-05', pre: false, watches: PLUS, joint: true,
    changes: { en: ['The first version: the time, steps and heart rate'], zh: ['第一个版本：看时间、记步数、测心率'] },
  },
];

export const HELPERS = [
  { version: '0.0.5', date: '2026-12-29', pre: true, watches: ALL, changes: { en: ['Starts a second faster'], zh: ['启动快了一秒'] } },
  {
    version: '0.0.4', date: '2026-12-26', pre: false, watches: ALL,
    changes: { en: ['An install goes on where the connection was lost', 'Reads the battery right on every charger'], zh: ['安装时断线，连上可以接着装', '在各种充电器上都能读准电量'] },
  },
  ...RELEASES.filter((r) => r.joint),
];

// What the page's list is made of, by program
export const LISTS = { jbm: HELPERS, janusos: RELEASES };

// The ones taken if nobody chooses
export const NEWEST = RELEASES.find((r) => !r.pre);
export const HELPER = HELPERS.find((r) => !r.pre);
