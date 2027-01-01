// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The words of the demo's panel and of the windows it stands in for the browser with, in the page's two
 * languages: the same names in both (demo.test.mjs). {name} is a value put in.
 */
export const WORDS = {
  zh: {
    'title': '演示台',
    'lead': '网页是真的，手表是假的。随便点，什么都不会装到真手表上。',
    'open': '展开', 'close': '收起',
    'again': '从头开始',
    'again.done': '走完了，从头再来',
    'going': '正在过去…',

    'program.stock': '原来的系统', 'program.jbm': '引导器', 'program.jbm.dark': '引导器，屏幕是黑的', 'program.janus': 'JanusOS {version}', 'program.restarts': '正在重启',
    'program.ram': 'JanusOS {version}，从 RAM 运行', 'program.ram.own': '一个小程序，从 RAM 运行',
    'program.away': '离得太远，收不到',
    'link.on': '已连接网页', 'link.off': '没有连接网页',
    'battery': '电量 {battery}%', 'charger.on': '在充电器上', 'charger.off': '不在充电器上',
    'does.taking': '正在收引导器', 'does.3': '正在备份 {percent}%', 'does.5': '正在做准备', 'does.6': '等着收 JanusOS', 'does.7': '正在收 JanusOS {percent}%',
    'does.9': '正在检查', 'does.10': '正在启动 JanusOS', 'does.11': '停在菜单', 'does.14': '出错了', 'does.15': '在问要不要放回原来的系统', 'does.16': '正在放回原来的系统', 'does.17': '没有放回原来的系统', 'does.18': '放回时出错了', 'does.19': '正在启动新的引导器', 'does.21': '正在收新的引导器 {percent}%', 'does.22': '正在腾地方',

    'asks': '手表在问：{number} 一样吗？',
    'asks.allows': '不点的话，{n} 秒后自动允许', 'asks.refuses': '{n} 秒后会拒绝',
    'allow': '允许', 'refuse': '拒绝',

    'pace': '速度', 'pace.quick': '快', 'pace.real': '真实', 'pace.quick.what': '安装约 20 秒，备份约 15 秒', 'pace.real.what': '安装约 3 分钟，备份约 34 分钟',
    'width': '宽度', 'width.full': '电脑', 'width.phone': '手机',
    'skip': '跳过等待',

    'states': '手表现在是',
    'states.what': '选一个，网页会从头开始。',
    'state.auto': '自动：跟着你点的按钮变', 'state.stock': '原来的系统', 'state.oldest': '最旧的 JanusOS（{version}）', 'state.older': '旧版 JanusOS（{version}）', 'state.newest': '最新版 JanusOS（{version}）',
    'state.pre': '测试版 JanusOS（{version}）', 'state.newer': '列表里没有的 JanusOS（{version}）', 'state.test': '自己编译的 JanusOS（{version}）', 'state.helper': '只有引导器有新版本', 'state.janus': '只有 JanusOS 有新版本', 'state.both': '引导器和 JanusOS 都有新版本', 'state.unseen': '看不到引导器的版本', 'state.stayed': '新的引导器第一次启动不了',
    'state.broken': 'JanusOS 打不开', 'state.half': '只有引导器，装到一半断了',
    'state.promax': 'HK10 Pro Max（不是 Max+）', 'state.ultra3': 'HK10 ULTRA3', 'state.foreign': 'HK10 ULTRA3，引导器是别的手表的', 'state.unknown': '其他型号：HK10 LITE', 'state.chip': 'HK10 Pro Max+，存储芯片不认识',
    'state.kept': '其他型号：HK10 LITE，已有引导器', 'state.noram': '引导器不能加载程序（{version}）', 'state.before': '旧的 JanusOS 和旧的引导器（{version}）', 'state.strange': '分区表不对，不能往里写',

    'events': '让它出点事',
    'event.lose': '断一下连接', 'event.gone': '一直连不上', 'event.gone.on': '让它连得上', 'event.low': '电量只剩 30%，慢慢充', 'event.charger': '从充电器上拿下来', 'event.charger.on': '放回充电器上',
    'event.crash': '手表突然重启', 'event.restart': '按键重启手表', 'event.refuse': '下一次对数字时拒绝', 'event.refuse.on': '下一次对数字时照常允许', 'event.reload': '刷新网页',
    'event.download': '安装包下载失败', 'event.download.on': '让下载恢复正常', 'event.none': '换成没有蓝牙的浏览器', 'event.none.on': '换回有蓝牙的浏览器',
    'event.stays': '下一次放不回原来的系统', 'event.stays.on': '下一次照常放回原来的系统', 'event.forgets': '换成记不住手表的浏览器', 'event.forgets.on': '换回记得住手表的浏览器',
    'events.linked': '灰色的要等手表连上才能点。最后四个会让网页从头开始。',

    'jumps': '直接去某个画面',
    'way.first': '第一次安装', 'way.up': '更新', 'way.fix': '修复', 'way.other': '其他型号', 'way.ram': '从 RAM 加载程序', 'way.rest': '开头，和各种意外',
    'to.start': '开始', 'to.unsupported': '浏览器不支持', 'to.before': '开始之前', 'to.connect1': '选手表', 'to.helper': '发送引导器', 'to.connect2': '再选一次', 'to.compare': '对数字', 'to.backup': '要不要备份',
    'to.backup-run': '正在备份', 'to.install': '正在安装', 'to.done': '装好了', 'to.up-connect': '连接', 'to.up-info': '有新版本', 'to.up-helper': '引导器有新版本', 'to.up-latest': '已是最新', 'to.helper-look': '查看引导器', 'to.helper-done': '引导器是新的了', 'to.helper-up': '先更新引导器', 'to.up-progress': '正在更新', 'to.up-done': '更新好了',
    'to.fix-nostart': '进入引导器', 'to.fix-connect': '连接', 'to.fix-install': '正在重装', 'to.fix-done': '修好了', 'to.t-notfound': '列表里没有', 'to.t-refused': '没有允许', 'to.t-wait': '拒绝太多次',
    'to.t-again': '要重新选手表', 'to.t-lost': '连接断了', 'to.t-battery': '电量不够', 'to.t-model': '型号不对', 'to.t-failed': '没有做完', 'to.t-chip': '存储芯片不认识', 'to.t-foreign': '引导器是别的手表的',
    'to.other-before': '开始之前', 'to.other-connect1': '选手表', 'to.other-connect2': '再选一次', 'to.other-backup': '开始备份', 'to.other-run': '正在备份', 'to.other-choose': '放回还是留下', 'to.other-back': '正在放回',
    'to.other-look': '看一眼手表', 'to.other-stuck': '没能放回', 'to.other-tell': '告诉我们', 'to.other-done': '放回来了', 'to.other-stays': '留下引导器',
    'to.ram-file': '选文件', 'to.ram-connect': '连接', 'to.ram-cannot': '加载不了', 'to.ram-model': '给别的手表的', 'to.ram-fit': '是不是给这块手表的', 'to.ram-load': '正在加载', 'to.ram-done': '已经启动',

    'files': '首页的“给开发者”里要选文件时，演示台有几个假文件给你选。',
    'note.copied': '演示里没有真的复制。',

    'opens': '演示里不打开别的网站。真的网页会打开：', 'opens.text': '并填好标题和这段文字：', 'opens.close': '知道了',

    'chooser': '{host} 想要配对', 'chooser.none': '未找到兼容的设备', 'chooser.scan': '正在扫描…', 'chooser.pair': '配对',
    'save': '保存文件', 'save.what': '这是演示，不会真的存下任何东西。', 'save.yes': '保存',
    'pick': '打开文件', 'pick.what': '都是假文件，里面没有真程序',
    'file.ram-hk10promaxplus': '从 RAM 运行的 JanusOS，给 HK10 Pro Max+', 'file.ram-hk10promax': '从 RAM 运行的 JanusOS，给 HK10 Pro Max', 'file.ram-hk10ultra3': '从 RAM 运行的 JanusOS，给 HK10 ULTRA3', 'file.ram-changes': '要从 RAM 运行的 JanusOS，但不是 RAM 版', 'file.ram-none': '从 RAM 运行的小程序，没写给哪款手表',
    'file.janus': '用来安装的 JanusOS，给 HK10 Pro Max+',
    'cancel': '取消', 'imitated': '演示台画的，代替浏览器自己的窗口',
  },
  en: {
    'title': 'Test bench',
    'lead': 'The page is real, the watch is made up. Click anything: no real watch is touched.',
    'open': 'Open', 'close': 'Close',
    'again': 'Start again',
    'again.done': 'That was all. Start again',
    'going': 'On the way…',

    'program.stock': 'Its own system', 'program.jbm': 'Boot manager', 'program.jbm.dark': 'Boot manager, its screen dark', 'program.janus': 'JanusOS {version}', 'program.restarts': 'Restarting',
    'program.ram': 'JanusOS {version}, from RAM', 'program.ram.own': 'A small program, from RAM',
    'program.away': 'Too far away to be heard',
    'link.on': 'connected to the page', 'link.off': 'not connected to the page',
    'battery': 'battery {battery}%', 'charger.on': 'on its charger', 'charger.off': 'off its charger',
    'does.taking': 'taking the boot manager', 'does.3': 'backing up {percent}%', 'does.5': 'getting ready', 'does.6': 'waiting for JanusOS', 'does.7': 'taking JanusOS {percent}%',
    'does.9': 'checking', 'does.10': 'starting JanusOS', 'does.11': 'at its menu', 'does.14': 'something went wrong', 'does.15': 'asking whether to put its own system back', 'does.16': 'putting its own system back', 'does.17': 'did not put its own system back', 'does.18': 'failed to put its own system back', 'does.19': 'starting its new boot manager', 'does.21': 'taking its new boot manager {percent}%', 'does.22': 'making room',

    'asks': 'The watch asks: is it {number}?',
    'asks.allows': 'Allows by itself in {n} s', 'asks.refuses': 'Refuses in {n} s',
    'allow': 'Allow', 'refuse': 'Don’t allow',

    'pace': 'Speed', 'pace.quick': 'Quick', 'pace.real': 'Real', 'pace.quick.what': 'An install in about 20 s, a backup in 15 s', 'pace.real.what': 'An install in about 3 minutes, a backup in 34',
    'width': 'Width', 'width.full': 'Desk', 'width.phone': 'Phone',
    'skip': 'Skip the wait',

    'states': 'The watch is now',
    'states.what': 'Choose one, and the page starts over.',
    'state.auto': 'Auto: goes by the button you press', 'state.stock': 'Its own system', 'state.oldest': 'The oldest JanusOS ({version})', 'state.older': 'An older JanusOS ({version})', 'state.newest': 'The newest JanusOS ({version})',
    'state.pre': 'The test version of JanusOS ({version})', 'state.newer': 'A JanusOS not in the list ({version})', 'state.test': 'A JanusOS built at home ({version})', 'state.helper': 'Only the boot manager has a new version', 'state.janus': 'Only JanusOS has a new version', 'state.both': 'The boot manager and JanusOS both have one', 'state.unseen': 'A boot manager whose version is not seen', 'state.stayed': 'A new boot manager that does not start at first',
    'state.broken': 'JanusOS does not start', 'state.half': 'Boot manager alone, install cut half way',
    'state.promax': 'An HK10 Pro Max (not the Max+)', 'state.ultra3': 'An HK10 ULTRA3', 'state.foreign': 'HK10 ULTRA3 with the boot manager of other watches', 'state.unknown': 'Another model: HK10 LITE', 'state.chip': 'HK10 Pro Max+ with an unknown flash chip',
    'state.kept': 'HK10 LITE with the boot manager on it', 'state.noram': 'Boot manager that cannot load programs ({version})', 'state.before': 'An old JanusOS and an old boot manager ({version})', 'state.strange': 'A partition table that cannot be: nothing is written',

    'events': 'Make something happen',
    'event.lose': 'Lose the link once', 'event.gone': 'Lose it for good', 'event.gone.on': 'Let it be found again', 'event.low': 'Battery at 30%, charging', 'event.charger': 'Take it off the charger', 'event.charger.on': 'Put it on the charger',
    'event.crash': 'Crash the watch', 'event.restart': 'Restart it by its key', 'event.refuse': 'Refuse the next number', 'event.refuse.on': 'Allow the next number after all', 'event.reload': 'Reload the page',
    'event.download': 'Fail the download', 'event.download.on': 'Let the download work', 'event.none': 'A browser without Bluetooth', 'event.none.on': 'A browser with Bluetooth',
    'event.stays': 'Fail to put its own system back once', 'event.stays.on': 'Let its own system come back after all', 'event.forgets': 'A browser that forgets the watch', 'event.forgets.on': 'A browser that remembers the watch',
    'events.linked': 'Those in gray need a connected watch. The last four start the page over.',

    'jumps': 'Go to a screen',
    'way.first': 'First install', 'way.up': 'Update', 'way.fix': 'Repair', 'way.other': 'Another model', 'way.ram': 'A program into RAM', 'way.rest': 'The start, and what can go wrong',
    'to.start': 'Start', 'to.unsupported': 'Browser not supported', 'to.before': 'Before you begin', 'to.connect1': 'Choose the watch', 'to.helper': 'Boot manager', 'to.connect2': 'Choose it again', 'to.compare': 'Compare the number', 'to.backup': 'Backup or not',
    'to.backup-run': 'Backing up', 'to.install': 'Installing', 'to.done': 'Installed', 'to.up-connect': 'Connect', 'to.up-info': 'New version', 'to.up-helper': 'New boot manager', 'to.up-latest': 'Newest already', 'to.helper-look': 'Looking at the boot manager', 'to.helper-done': 'Boot manager is new', 'to.helper-up': 'Updating the boot manager', 'to.up-progress': 'Updating', 'to.up-done': 'Updated',
    'to.fix-nostart': 'Open the boot manager', 'to.fix-connect': 'Connect', 'to.fix-install': 'Installing again', 'to.fix-done': 'Repaired', 'to.t-notfound': 'Not in the list', 'to.t-refused': 'Not allowed', 'to.t-wait': 'Refused too often',
    'to.t-again': 'Choose it anew', 'to.t-lost': 'Link lost', 'to.t-battery': 'Battery too low', 'to.t-model': 'Not the chosen model', 'to.t-failed': 'Not finished', 'to.t-chip': 'Unknown flash chip', 'to.t-foreign': 'Boot manager of other watches',
    'to.other-before': 'Before you begin', 'to.other-connect1': 'Choose the watch', 'to.other-connect2': 'Choose it again', 'to.other-backup': 'Start the backup', 'to.other-run': 'Backing up', 'to.other-choose': 'Put back, or keep', 'to.other-back': 'Putting back',
    'to.other-look': 'Look at the watch', 'to.other-stuck': 'Not put back', 'to.other-tell': 'Tell us', 'to.other-done': 'Put back', 'to.other-stays': 'Boot manager kept',
    'to.ram-file': 'Choose the file', 'to.ram-connect': 'Connect', 'to.ram-cannot': 'Cannot load it', 'to.ram-model': 'For another watch', 'to.ram-fit': 'Made for this watch?', 'to.ram-load': 'Loading', 'to.ram-done': 'Started',

    'files': 'Where the page wants a file, under “For developers” at the start, there are made-up ones to choose from.',
    'note.copied': 'The demo did not really copy it.',

    'opens': 'The demo opens no other site. The real page would open:', 'opens.text': 'with its title and this text filled in:', 'opens.close': 'Close this',

    'chooser': '{host} wants to pair', 'chooser.none': 'No compatible devices found', 'chooser.scan': 'Scanning…', 'chooser.pair': 'Pair',
    'save': 'Save the file', 'save.what': 'This is a demo: nothing is stored.', 'save.yes': 'Save',
    'pick': 'Open a file', 'pick.what': 'All made up, with no real program in them',
    'file.ram-hk10promaxplus': 'JanusOS for RAM, for the HK10 Pro Max+', 'file.ram-hk10promax': 'JanusOS for RAM, for the HK10 Pro Max', 'file.ram-hk10ultra3': 'JanusOS for RAM, for the HK10 ULTRA3', 'file.ram-changes': 'JanusOS in a package for RAM, but made to be installed', 'file.ram-none': 'A small program for RAM that names no watch',
    'file.janus': 'JanusOS to be installed, for the HK10 Pro Max+',
    'cancel': 'Cancel', 'imitated': 'Drawn by the test bench in place of the browser’s own window',
  },
};

// words(lang)(name, values); has: whether there is one of the name
export function words(lang) {
  const all = WORDS[lang];
  const t = (name, values = {}) => {
    if (!Object.hasOwn(all, name)) throw new Error(`no words ${name} in ${lang}`);
    return all[name].replace(/\{(\w+)\}/g, (_, k) => values[k]);
  };
  t.has = (name) => Object.hasOwn(all, name);
  return t;
}
