// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * What each screen of flow.js looks like, as objects of dom.js: view(screen, t) has all of the page but
 * its frame in index.html. A button says what it presses in data-press, with data-value where that has
 * one; app.js gives them to the flow.
 */
import { watchByKey } from '../lib/watches.js';
import { HELPER, ICONS, MARK, RESTORE, charging, chooser, face, helper, helperAsks, janusAsks, taking, watch } from './draw.js';
import { h, spans } from './dom.js';
import { WAYS } from './flow.js';
import { APP_RELEASE, SOURCE } from './links.js';
import { LANGUAGES } from './texts.js';
import { detailOf, troubleOf } from './troubles.js';

// The page's own version, which goes with the release it was made for
export const VERSION = '0.0.1';

// The rail's steps that have a small word below them, and an install's parts, by the way
const NOTES = { first: [1, 2, 3, 4], up: [0, 2], fix: [1, 2] };

const MODELS = ['hk10promax', 'hk10promaxplus'];
const nameOf = (key) => watchByKey(key)?.name ?? key;
const names = (keys, t) => keys.map(nameOf).reduce((one, other) => t.plain('common.both', { one, other }));
// The name the watch's own system has in the chooser
const bleOf = (key) => watchByKey(key).ble[0].trimEnd();

// A mostly full battery, where a drawing needs one and the watch did not say
const FULL = 78;
const drawnMenu = (o) => helper({ screen: 11, battery: FULL, charging: true, why: '', ...o });

export function view(s, t) {
  const v = SCREENS[s.name](s, t, pieces(s, t));
  const wide = !s.way;
  const key = `${s.name} ${s.way}`;
  return {
    title: t.plain('page.title'),
    wide, first: !!v.first, stageOff: !!v.offPhone,
    rail: wide ? [] : rail(s, t),
    content: [h('div.top-part', { 'data-key': key }, v.top), h('div.body', { 'data-key': key }, v.body), v.acts && h('div.acts', { 'data-key': key }, v.acts), v.after && h('div.after', { 'data-key': key }, v.after)],
    stage: [v.stage, h('p', {}, v.caption)],
    head: [MARK, h('span.name', {}, t.plain('page.brand')), h('nav', { 'aria-label': 'Language / 语言' },
      Object.entries(LANGUAGES).map(([l, { tag, name }]) => h('button', { type: 'button', 'data-press': 'lang', 'data-value': l, lang: tag, 'aria-pressed': String(l === t.lang) }, name)))],
    foot: [h('p', {}, t.plain('foot.private')), h('p.links', {}, h('span', {}, t.plain('foot.version', { version: VERSION })),
      h('a', { href: SOURCE, target: '_blank', rel: 'noopener' }, t.plain('foot.source')), h('a', { href: '../LICENSE', target: '_blank' }, t.plain('foot.licence')))],
  };
}

function rail({ way, step, alert }, t) {
  const { steps } = WAYS[way], all = [...Array(steps).keys()];
  const at = (i) => (i < step ? 'done' : i > step ? null : step === steps - 1 && !alert ? 'done' : alert ? 'now alert' : 'now');
  return [h('p.way', {}, h('b', {}, t.plain(`rail.${way}`)), t.plain(`rail.${way}.total`)),
    h('ol', {}, all.map((i) => h('li', { class: at(i), 'aria-current': i === step ? 'step' : null }, h('i', {}, at(i) === 'done' ? ICONS.check : alert && i === step && ICONS.bang),
      t.plain(`rail.${way}.${i}`), NOTES[way].includes(i) && h('small', {}, t.plain(`rail.${way}.${i}.note`))))),
    h('div.mini', {}, spans(t('rail.of', { way: t.plain(`rail.${way}`), step: step + 1, steps, name: t.plain(`rail.${way}.${step}`) })), h('div.seg', {}, all.map((i) => h('i', { class: at(i) }))))];
}

// What the screens are made of, in the language t
function pieces(s, t) {
  const button = (kind) => (text, press, o = {}) => h(kind, { type: 'button', 'data-press': press, 'data-value': o.value, disabled: !!o.off, 'data-key': press }, spans(t(text, o.values)));
  const p = {
    title: (text, values) => h('h1', { tabindex: -1 }, spans(t(text, values))),
    lead: (text, values) => h('p.lead', {}, spans(t(text, values))),
    kicker: (icon, text, kind) => h('p.kicker', { class: kind }, ICONS[icon], t.plain(text)),
    para: (kind, text, values) => h(`p${kind}`, {}, spans(t(text, values))),
    press: button('button.btn'), quiet: button('button.btn.ghost'), link: button('button.link'),
    fold: (text, more, values, open) => h('details', { 'data-key': text, 'data-open': open }, h('summary', {}, t.plain(text, values)), h('p', {}, typeof more === 'string' ? spans(t(more, values)) : more)),
    wait: (text) => h('p.wait', {}, h('i'), t.plain(text)),
    steps: (...texts) => h('ol.steps', {}, texts.map(([text, values]) => h('li', {}, spans(t(text, values))))),
    // The chooser's button: busy while it connects
    choose: (o = {}) => h('button.btn', { type: 'button', class: o.ghost ? 'ghost' : null, 'data-press': 'choose', disabled: !!(s.busy || o.off), 'data-key': 'choose' }, t.plain(s.busy ? 'common.connecting' : o.text ?? 'common.choose')),
    app: (text) => h('a.btn', { href: APP_RELEASE, target: '_blank', rel: 'noopener' }, t.plain(text)),
    notice: () => s.notice && h('p.keep', { role: 'status' }, t.plain(`notice.${s.notice}`, { name: HELPER })),
    // A program from before the number, still talked to
    plain: () => s.plain && h('p.quiet.small.mt', {}, t.plain('common.plain')),
    keep: () => h('p.keep', {}, h('span.desk', {}, t.plain('common.keep')), h('span.phone', {}, t.plain('common.keep.phone'))),
  };
  p.pick = (name) => p.steps(['common.pick', { name }], ['common.pair']);
  p.connect = (title, lead, name, more = {}) => ({
    top: [p.title(title), p.lead(lead)], body: [p.pick(name), p.notice()], acts: [p.choose(), p.link('common.notfound', 'notfound')],
    stage: chooser(t, name), caption: t.plain('cap.window'), ...more });
  // The watch as it is now: JBM's own screen where it sends one
  p.now = (or, o) => watch(t, s.view ? helper(s.view) : or, { cable: true, ...o });
  p.bar = (left, parts) => [h('div.pct', { role: 'status' }, h('b', {}, s.percent, h('small', {}, '%')), h('span', {}, left)),
    h('div.bar', { role: 'progressbar', 'aria-valuenow': s.percent, 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('i', { style: { '--p': `${s.percent}%` } })), parts];
  return p;
}

function minutes(t, s) {
  const n = Math.round(s / 60);
  if (n > 1) return t.plain('left.minutes', { n });
  return t.plain(s > 45 ? 'left.minute' : 'left.soon');
}

// The parts of an install below its bar, the one under way with its note
function parts(s, t) {
  const { way } = s, all = way === 'fix' ? [1, 2, 3] : [0, 1, 2, 3];
  const own = { 0: `part.${way}.0`, 3: `part.${way}.3` }, note = { 0: `part.${way}.0.note`, 3: 'part.3.note' };
  return h('ul.jobs', {}, all.map((i) => {
    const at = i < s.part ? 'done' : i === s.part ? 'now' : null;
    return h('li', { class: at }, h('i', {}, at === 'done' && ICONS.check), h('span', {}, t.plain(own[i] ?? `part.${i}`), note[i] && at === 'now' && h('small', {}, t.plain(note[i]))));
  }));
}

// An install, an update, a repair: the same screen
function running(s, t, p) {
  // Between two programs there is no screen to be had: what the watch does then
  const between = { screen: s.part === 3 ? 10 : 5, battery: s.view?.battery ?? FULL, charging: true, why: '', installed: s.way !== 'first' };
  return { top: p.title(`${s.name}.title`, { version: s.version ?? '' }), body: [p.bar(minutes(t, s.left), parts(s, t)), p.keep()],
    stage: p.now(helper(between)), caption: t.plain('cap.watch'), offPhone: true };
}

const updated = (s, t, p) => ({
  top: [p.kicker('ok', `${s.name}.kicker`, 'good'), p.title('updated.title', { version: s.version ?? '' }), p.lead('updated.lead')],
  body: h('div.nextup', {}, h('h2', {}, t.plain('updated.next')), p.app('updated.app')),
  stage: watch(t, face(t)), caption: t.plain('cap.face'), offPhone: true });

const labels = (t) => [t.plain('draw.crown'), t.plain('draw.key')];
const item = (icon, text) => h('li', {}, ICONS[icon], h('span', {}, text));

// What is drawn on the watch for a trouble: its screen, or the program it is likely to run
const likely = (s, t, p, battery) => (s.view ? p.now() : watch(t, s.way === 'up' ? (battery ? charging(battery) : face(t)) : drawnMenu(s.way === 'first' && !s.over ? {} : { canBoot: true }), { cable: true }));

export const SCREENS = {
  unsupported: (s, t, p) => ({
    top: [p.title('unsupported.title'), p.lead('unsupported.lead')],
    body: h('div.cols', {}, h('div', {}, h('h2', {}, t.plain('unsupported.works')), h('ul.checks.ok', {}, item('ok', t.plain('unsupported.works.desk')), item('ok', t.plain('unsupported.works.phone')))),
      h('div', {}, h('h2', {}, t.plain('unsupported.not')), h('ul.checks.no', {}, item('cross', t.plain('unsupported.not.apple')), item('cross', t.plain('unsupported.not.inside'))))),
    acts: p.quiet(s.copied ? 'unsupported.copied' : 'unsupported.copy', 'copy'),
    after: p.fold('unsupported.linux', 'unsupported.linux.more'),
    stage: watch(t, face(t)), caption: t.plain('cap.face'), offPhone: true }),

  start: (s, t, p) => ({
    top: [p.title('start.title'), p.lead('start.lead')],
    body: [h('h2', {}, t.plain('start.which')),
      h('div.models', { role: 'radiogroup', 'aria-label': t.plain('start.model') }, MODELS.map((m) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(m === s.model), 'data-press': 'model', 'data-value': m }, h('i'), nameOf(m)))),
      s.none ? h('p.wrong', { role: 'status' }, h('b', {}, t.plain('start.none', { model: nameOf(s.model), watches: names(s.watches, t) }))) : p.para('.quiet.small', 'start.which.how'),
      h('h2.mt', {}, t.plain('start.ready')),
      h('ul.needs', {}, item('plug', t.plain('start.ready.charger')), item('battery', t.plain('start.ready.battery')), item('clock', t.plain('start.ready.time')), item('nophone', t.plain('start.ready.phone'))),
      h('div.ways', {}, h('button.first', { type: 'button', 'data-press': 'way', 'data-value': 'first', disabled: s.none }, h('b', {}, t.plain('start.first')), h('span', {}, t.plain('start.first.when'))),
        h('button.again', { type: 'button', 'data-press': 'way', 'data-value': 'up', disabled: s.none }, h('b', {}, t.plain('start.update')), h('span', {}, t.plain('start.update.when'))))],
    after: h('details.file', { 'data-key': 'file', open: !!(s.own.file || s.own.why) }, h('summary', {}, t.plain('start.file')), h('p', {}, t.plain('start.file.what')),
      s.own.file && h('p', { role: 'status' }, h('b', {}, t.plain('start.file.has', { name: s.own.file.program === 'jbm' ? HELPER : 'JanusOS', version: s.own.file.version ?? '', model: nameOf(s.own.file.model) }))),
      s.own.why && h('p.wrong', { role: 'status' }, h('b', {}, t.plain('start.file.bad')), h('small', {}, t.plain('trouble.code', { detail: detailOf(s.own.why) }))),
      h('p', {}, h('label.link', {}, t.plain('start.file.pick'), h('input', { type: 'file', accept: '.zip', 'data-press': 'file' })), s.own.file && p.link('start.file.drop', 'file'))),
    stage: watch(t, face(t)), caption: t.plain('cap.face'), offPhone: true }),

  before: (s, t, p) => ({
    top: [s.stock && p.kicker('alert', 'before.stock'), p.title('before.title')],
    body: [h('ul.facts', {}, h('li.hot', {}, h('b', {}, t.plain('before.back')), t.plain('before.back.more')), h('li.hot', {}, h('b', {}, t.plain('before.power')), t.plain('before.power.more')), h('li', {}, h('b', {}, t.plain('before.less')))),
      h('label.agree', {}, h('input', { type: 'checkbox', 'data-press': 'agree', checked: s.ticked }), h('span', {}, t.plain('before.agree')))],
    acts: [p.press('before.go', 'go', { off: !s.ticked }), p.link('before.no', 'start')],
    stage: watch(t, charging(FULL), { cable: true }), caption: t.plain('cap.charger'), offPhone: true }),

  connect1: (s, t, p) => p.connect('connect.title', 'connect.lead', bleOf(s.model)),

  helper: (s, t, p) => ({
    top: [p.title('helper.title'), p.lead('helper.lead')],
    body: p.bar(s.restarts ? t.plain('left.restart') : t.plain('left.seconds', { n: Math.max(1, Math.round(s.left)) })),
    after: p.fold('helper.what', 'helper.what.more'),
    stage: watch(t, taking(s.percent), { cable: true }), caption: t.plain('cap.other'), offPhone: true }),

  connect2: (s, t, p) => p.connect('connect2.title', 'connect2.lead', HELPER, {
    body: [h('div.names', {}, h('span.old', {}, bleOf(s.model)), ICONS.arrow, h('span.new', {}, HELPER)), p.notice()], after: p.fold('connect2.why', 'connect2.why.more') }),

  // The number, compared once on each connection by hand: the setup helper asks in English
  // whatever the page's language, JanusOS in the watch's
  compare: (s, t, p) => {
    const who = s.helper ? 'helper' : 'janus', { digits } = s.number, two = [digits.slice(0, 3), digits.slice(3)];
    return {
      top: p.title('compare.title', { allow: t.plain(`compare.allow.${who}`) }),
      body: [h('div.num', { role: 'text', 'aria-label': two.join(' ') }, two.map((x) => h('span', {}, x))), p.wait('compare.wait'), p.para('.mt', 'compare.differs', { refuse: t.plain(`compare.refuse.${who}`) })],
      after: p.fold('compare.why', 'compare.why.more'), acts: p.link('compare.cancel', 'cancel'),
      stage: watch(t, s.helper ? helperAsks(two, s.seconds) : janusAsks(t, two, s.seconds), { cable: true, height: '330px' }), caption: t.plain('cap.watch'), first: true };
  },

  backup: (s, t, p) => ({
    top: [p.title('backup.title'), p.lead('backup.lead')], body: [p.para('.keep.top', 'backup.last'), p.plain()],
    acts: [p.press('backup.skip', 'install', { off: !s.menu }), s.can && p.quiet('backup.go', 'backup', { off: !s.menu })],
    after: [p.fold('backup.how', 'backup.how.more'), p.fold('backup.changed', 'backup.changed.more', { restore: RESTORE })],
    stage: p.now(), caption: t.plain('cap.dark'), offPhone: true }),

  'backup-run': (s, t, p) => ({
    top: [p.title('backup-run.title'), p.lead('backup-run.lead')], body: [p.bar(minutes(t, s.left)), p.keep()], acts: p.link('backup-run.skip', 'skipbackup'),
    stage: p.now(helper({ screen: 3, percent: s.percent, battery: FULL, charging: true })), caption: t.plain('cap.watch'), offPhone: true }),

  install: running,

  done: (s, t, p) => ({
    top: [p.kicker('ok', 'done.kicker', 'good'), p.title('done.title', { version: s.version ?? '' })],
    body: [h('div.nextup', {}, h('h2', {}, t.plain('done.next')), p.app('done.app')),
      h('dl.tips', {}, h('dt', {}, t.plain('done.crown')), h('dd', {}, t.plain('done.crown.does')), h('dt', {}, t.plain('done.key')), h('dd', {}, t.plain('done.key.does')))],
    stage: watch(t, face(t), { crown: true, key: true, labels: labels(t), width: 300 }), caption: t.plain('cap.face') }),

  'up-connect': (s, t, p) => p.connect('up-connect.title', 'up-connect.lead', 'JanusOS', {
    acts: [p.choose(), p.link('up-connect.fix', 'nostart')],
    after: [p.fold('up-connect.helper', 'up-connect.helper.more', { name: HELPER }), p.fold('up-connect.none', p.link('up-connect.none.more', 'notfound'))] }),

  'up-info': (s, t, p) => ({
    top: p.title(s.own ? 'up-info.title.own' : 'up-info.title'),
    body: [h('dl.pair', {}, h('div', {}, h('dt', {}, t.plain('up-info.has')), h('dd', {}, version(s.has, t))), h('div.hi', {}, h('dt', {}, t.plain(s.own ? 'up-info.file' : 'up-info.newest')), h('dd', {}, s.version ?? t.plain('up-info.unknown')))),
      s.changes && h('ul.news', {}, s.changes[t.lang].map((c) => h('li', {}, c))), p.para('.quiet.mt', 'up-info.how'), p.plain()],
    acts: [p.press('up-info.go', 'install'), p.link('up-info.later', 'start')],
    stage: watch(t, face(t), { cable: true }), caption: t.plain('cap.connected'), offPhone: true }),

  'up-latest': (s, t, p) => ({
    top: [p.title(s.newer ? 'up-latest.title.newer' : 'up-latest.title', { version: s.has }), p.lead('up-latest.lead')],
    body: [!s.newer && p.fold('up-latest.wrong', [t.plain('up-latest.wrong.more'), ' ', p.link('up-latest.again', 'install')]), p.plain()],
    acts: p.quiet('common.start', 'start'), stage: watch(t, face(t), { cable: true }), caption: t.plain('cap.connected'), offPhone: true }),

  'up-progress': running,
  'up-done': updated,

  'fix-nostart': (s, t, p) => ({
    top: [p.title('nostart.title'), p.lead('nostart.lead')], body: p.steps(['nostart.1'], ['nostart.2'], ['nostart.3', { name: HELPER }]),
    acts: [p.press('nostart.seen', 'seen'), p.link('common.start', 'start')], after: p.fold('nostart.not', 'nostart.not.more'),
    stage: watch(t, null, { crown: true, key: true, labels: labels(t), width: 300 }), caption: t.plain('cap.keys') }),

  'fix-connect': (s, t, p) => p.connect('connect.title', 'connect.lead', HELPER),
  'fix-install': running,
  'fix-done': updated,

  't-refused': (s, t, p) => ({
    top: [p.kicker('alert', s.way === 'first' && !s.over ? 'refused.kicker.first' : 'refused.kicker'), p.title('refused.title'), p.lead('refused.lead')],
    body: p.para('', 'refused.differs'), acts: [p.choose({ text: 'common.again' }), p.link('common.start', 'start')],
    after: s.way === 'first' && !s.over && p.fold('backup.changed', 'backup.changed.more', { restore: RESTORE }),
    stage: likely(s, t, p), caption: t.plain('cap.watch'), offPhone: true }),

  't-wait': (s, t, p) => ({
    top: [p.kicker('alert', 'wait.kicker'), p.title('wait.title'), p.lead('wait.lead')],
    body: s.seconds > 0 && p.para('.quiet', s.seconds > 90 ? 'wait.minutes' : 'wait.seconds', { n: s.seconds > 90 ? Math.ceil(s.seconds / 60) : s.seconds }),
    acts: [p.choose({ text: 'common.again', off: s.seconds > 0 }), p.link('common.start', 'start')],
    stage: likely(s, t, p), caption: t.plain('cap.watch'), offPhone: true }),

  't-again': (s, t, p) => p.connect('again.title', 'again.lead', s.program === 'janus' ? 'JanusOS' : HELPER,
    s.started ? { acts: [p.choose(), p.link('again.fix', 'nostart')] } : {}),

  't-lost': (s, t, p) => ({
    top: [p.kicker('alert', 'lost.kicker'), p.title('lost.title'), p.lead(s.idle ? 'lost.lead.idle' : 'lost.lead')],
    body: p.wait(s.idle ? 'lost.then.idle' : 'lost.then'), acts: p.choose({ ghost: !s.long, text: 'lost.choose' }), after: !s.idle && p.fold('lost.not', 'lost.not.more', {}, s.long),
    stage: watch(t, s.idle && s.way === 'up' ? face(t) : helper({ screen: 6, battery: FULL, charging: true }), { cable: true }), caption: t.plain('cap.watch') }),

  't-battery': (s, t, p) => {
    const why = s.wait.reason, low = why === 'battery-low', kind = low ? '' : why === 'charger' ? '.charger' : '.unknown';
    return {
      top: [p.kicker('alert', 'battery.kicker'), p.title(`battery.title${kind}`), p.lead(`battery.lead${kind}`, { least: s.least })],
      body: s.battery !== null && [h('div.pct', {}, h('b', {}, s.battery, h('small', {}, '%'))), h('div.bar.least', { style: { '--least': `${s.least}%` } }, h('i', { style: { '--p': `${s.battery}%` } }), h('span')),
        h('p.quiet.small.least', { style: { '--least': `${s.least}%` } }, h('span', {}, `${s.least}%`))],
      acts: p.link('battery.later', 'later'), stage: likely(s, t, p, s.battery), caption: t.plain('cap.watch'), offPhone: true };
  },

  't-model': (s, t, p) => (s.found ? {
    top: [p.kicker('alert', 'model.kicker'), p.title('model.title')],
    body: h('dl.pair', {}, h('div', {}, h('dt', {}, t.plain('model.chose')), h('dd', {}, nameOf(s.model))), h('div.bad', {}, h('dt', {}, t.plain('model.found')), h('dd', {}, nameOf(s.found)))),
    acts: [p.press('model.swap', 'swap', { values: { model: nameOf(s.found) } }), p.quiet('model.other', 'other')],
    stage: watch(t, s.view ? helper(s.view) : charging(FULL), { cable: true }), caption: s.called ? t.plain('cap.name', { name: s.called }) : t.plain('cap.watch'), offPhone: true,
  } : {
    top: [p.kicker('alert', 'model.kicker'), p.title('model.title.none'), p.lead('model.lead.none', { watches: names(s.watches, t) })], body: null,
    acts: [p.press('model.other', 'other'), p.link('common.start', 'start')],
    stage: watch(t, charging(FULL), { cable: true }), caption: s.called ? t.plain('cap.name', { name: s.called }) : t.plain('cap.watch'), offPhone: true }),

  't-notfound': (s, t, p) => ({
    top: [p.kicker('alert', 'notfound.kicker'), p.title('notfound.title')], body: p.steps(['notfound.1'], ['notfound.2'], ['notfound.3']),
    acts: p.press('notfound.look', 'look'), after: [p.fold('notfound.android', 'notfound.android.more'), p.fold('notfound.still', 'notfound.still.more')],
    stage: chooser(t, null), caption: t.plain('cap.window'), offPhone: true }),

  // Whatever else can happen (troubles.js)
  't-failed': (s, t, p) => {
    const kind = troubleOf(s.why, s.backup);
    // Said unless the watch says it is on it already
    const off = kind === 'unfinished' && !s.view?.charging ? '.charger' : '';
    return {
      top: [p.kicker('alert', 'trouble.kicker'), p.title(`trouble.${kind}.title`), p.lead(`trouble.${kind}.lead${off}`, { text: s.why.text ?? s.why.reason })],
      body: [s.over && !['watch', 'unfinished'].includes(kind) && s.want === 'install' && p.para('', 'trouble.safe'), p.para('.quiet.small.mt', 'trouble.code', { detail: detailOf(s.why) })],
      acts: [p.press('common.retry', 'again'), s.backup ? p.quiet('backup.skip', 'skipbackup') : p.link('common.start', 'start')],
      stage: likely(s, t, p), caption: t.plain('cap.watch'), offPhone: true };
  },
};

// A build that is no release is a test build
function version(has, t) {
  if (!has) return t.plain('up-info.unknown');
  const m = /^(\d+(?:\.\d+)*)([-+].*)?$/.exec(has);
  return m?.[2] ? t.plain('up-info.test', { version: m[1] }) : has;
}
