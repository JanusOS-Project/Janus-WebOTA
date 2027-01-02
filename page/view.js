// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * What each screen of flow.js looks like, as objects of dom.js: view(screen, t) has all of the page but
 * its frame in index.html. A button says what it presses in data-press, with data-value where that has
 * one; app.js gives them to the flow.
 */
import { SCREEN } from '../lib/remote.js';
import { OTHER, WATCHES, watchByKey } from '../lib/watches.js';
import { HELPER, ICONS, MARK, RESTORE, charging, chooser, face, helper, helperAsks, janusAsks, taking, watch } from './draw.js';
import { h, spans } from './dom.js';
import { WAYS } from './flow.js';
import { APP_RELEASE, SOURCE } from './links.js';
import { report } from './report.js';
import { LANGUAGES } from './texts.js';
import { badOf, detailOf, troubleOf } from './troubles.js';

// The page's own version, whichever of JanusOS it installs
export const VERSION = '0.0.2';

// The rail's steps that have a small word below them, and an install's parts, by the way
const NOTES = { first: [1, 2, 3, 4], up: [0, 2], fix: [1, 2], other: [1, 2, 3], ram: [1] };

const MODELS = [...WATCHES.map((w) => w.key), OTHER.key];
const nameOf = (key, t) => (key === OTHER.key ? t.plain('start.other') : watchByKey(key)?.name ?? key);
const names = (keys, t) => keys.map((k) => nameOf(k, t)).reduce((one, other, i, all) => t.plain(i < all.length - 1 ? 'common.more' : 'common.both', { one, other }));
// The name the watch's own system has in the chooser
const bleOf = (key) => watchByKey(key).ble[0].trimEnd();

// A program for the watch's RAM by what is in it, or by its file
const programOf = ({ file, filename }, t) => (file?.program ? `${file.program === 'jbm' ? HELPER : 'JanusOS'} ${file.version}` : filename ?? t.plain('ram-file.unnamed'));

// The start with another watch picked than those there is something for
const another = (s) => s.model === OTHER.key;

// A mostly full battery, where a drawing needs one and the watch did not say
const FULL = 78;
const drawnMenu = (o) => helper({ screen: 11, battery: FULL, charging: true, why: '', ...o });

// For a program from RAM that changes what is installed (flow.js changes): a text that says it stays as it is, or
// lets one think so, has another of its name and ".changes", which is taken wherever the first is asked for
const changing = (t) => {
  const of = (name) => (t.has(`${name}.changes`) ? `${name}.changes` : name);
  return Object.assign((name, values) => t(of(name), values), { ...t, plain: (name, values) => t.plain(of(name), values) });
};

export function view(s, page) {
  const t = s.changes ? changing(page) : page;
  const v = SCREENS[s.name](s, t, pieces(s, t));
  const wide = !s.way;
  const key = `${s.name} ${s.way}`, brand = [MARK, h('span.name', {}, t.plain('page.brand'))];
  return {
    title: t.plain('page.title'),
    wide, first: !!v.first, stageOff: !!v.offPhone,
    rail: wide ? [] : rail(s, t),
    // Out of the way: on each screen of one, and at the same place. Off while something is on its way to the watch
    content: [h('div.top-part', { 'data-key': key }, s.way && h('button.link.home', { type: 'button', 'data-press': 'start', disabled: !s.home }, ICONS.back, t.plain('common.home')), v.top), h('div.body', { 'data-key': key }, v.body), v.acts && h('div.acts', { 'data-key': key }, v.acts), v.after && h('div.after', { 'data-key': key }, v.after)],
    stage: [v.stage, h('p', {}, v.caption)],
    head: [s.way ? h('button.brand', { type: 'button', 'data-press': 'start', disabled: !s.home, title: t.plain('common.start') }, brand) : h('span.brand', {}, brand), h('nav', { 'aria-label': 'Language / 语言' },
      Object.entries(LANGUAGES).map(([l, { tag, name }]) => h('button', { type: 'button', 'data-press': 'lang', 'data-value': l, lang: tag, 'aria-pressed': String(l === t.lang) }, name)))],
    foot: [h('p', {}, t.plain('foot.private')), h('p.links', {}, h('span', {}, t.plain('foot.version', { version: VERSION })),
      h('a', { href: SOURCE, target: '_blank', rel: 'noopener' }, t.plain('foot.source')), h('a', { href: '../LICENSE', target: '_blank' }, t.plain('foot.licence')))],
  };
}

function rail({ way, step, alert, going, alone }, t) {
  const { steps } = WAYS[way], all = [...Array(steps).keys()];
  const at = (i) => (i < step ? 'done' : i > step ? null : step === steps - 1 && !alert && !going ? 'done' : alert ? 'now alert' : 'now');
  return [h('p.way', {}, h('b', {}, t.plain(`rail.${way}`)), t.plain(`rail.${way}.total${alone ? '.helper' : ''}`)),
    h('ol', {}, all.map((i) => h('li', { class: at(i), 'aria-current': i === step ? 'step' : null }, h('i', {}, at(i) === 'done' ? ICONS.check : alert && i === step && ICONS.bang),
      t.plain(`rail.${way}.${i}`), NOTES[way].includes(i) && !(alone && i === WAYS[way].run) && h('small', {}, t.plain(`rail.${way}.${i}.note`))))),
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
    // What must not happen while something is on its way: seen at once, above the bar
    keep: () => h('div.notice', { role: 'note' }, ICONS.alert, h('p', {}, h('b', {}, h('span.desk', {}, t.plain('keep.desk')), h('span.phone', {}, t.plain('keep.phone'))), s.way !== 'ram' && t.plain('keep.watch'))),
    // What a program may do from RAM, where the file is picked
    changes: () => s.changes && h('p.keep', { role: 'status' }, t.plain('ram-file.changes')),
    // A file of the user's own to be picked, for press
    pick: (press, text, kind = 'link') => h(`label.upload.${kind}`, {}, t.plain(text), h('input', { type: 'file', accept: '.zip', 'data-press': press })),
    bad: (why, text = badOf(why) ? `start.file.bad.${badOf(why)}` : 'start.file.bad', more = null) => h('p.wrong', { role: 'status' }, h('b', {}, t.plain(text, more ?? {})), !more && h('small', {}, t.plain('trouble.code', { detail: detailOf(why) }))),
  };
  p.choice = (name) => p.steps(['common.pick', { name }], ['common.pair']);
  // Which JanusOS it is to be; or the user's own file in its place. open: with what is new in it, unfolded
  p.version = (open = false) => {
    const { own, versions, picked, held } = s.choice, news = versions?.find((r) => r.version === picked)?.changes?.[t.lang] ?? [];
    if (!own && versions && !versions.length) return null;
    const option = ({ version, date, is }) => h('option', { value: version }, is ? t.plain(`version.${is}`, { version }) : `${version} · ${date}`);
    return h('div.version', { 'data-key': 'version' }, h('h2', { id: 'version' }, t.plain('version.title')), own ? [p.file(own), p.link('start.file.drop', 'file')] : [
      h('div.pick', {}, h('select', { 'data-press': 'version', 'aria-labelledby': 'version', disabled: !versions, value: versions ? picked : '' }, versions ? versions.map(option) : h('option', { value: '' }, t.plain('version.none')))),
      held && h('p.keep', { role: 'status' }, t.plain('version.held', { version: held })),
      // Its place as long as the list is not here: what is below must not move from under a finger
      (!versions || news.length > 0) && h('details', { 'data-key': 'news', 'data-open': open, class: versions ? null : 'none' }, h('summary', {}, t.plain('version.news')), h('ul.news', {}, news.map((c) => h('li', {}, c))))]);
  };
  // What changes of a program: the version on the watch, and the one to come. more: what that one is
  p.pair = (has, to, more = 'up-info.newest') => h('dl.pair', {}, h('div', {}, h('dt', {}, t.plain('up-info.has')), h('dd', {}, version(has, t))), h('div.hi', {}, h('dt', {}, t.plain(more)), h('dd', {}, to ?? t.plain('up-info.unknown'))));
  // A newer boot manager, with what is new in it
  p.helper = (open) => {
    const { has, version: to, changes } = s.helper, news = changes?.[t.lang] ?? [];
    return [p.pair(has, to, s.helper.own ? 'up-info.file' : undefined), s.helper.own && p.link('start.file.drop', 'file'), news.length > 0 && h('div.version', { 'data-key': 'helper' }, h('details', { 'data-key': 'news-helper', 'data-open': open }, h('summary', {}, t.plain('version.news')), h('ul.news', {}, news.map((c) => h('li', {}, c)))))];
  };
  p.file = (own) => h('p', { role: 'status' }, h('b', {}, t.plain('start.file.has', { name: own.program === 'jbm' ? HELPER : 'JanusOS', version: own.version ?? '', model: nameOf(another(s) ? s.model : own.model, t) })));
  p.connect = (title, lead, name, more = {}) => ({
    top: [p.title(title), p.lead(lead)], body: [p.choice(name), p.notice()], acts: [p.choose(), p.link('common.notfound', 'notfound')],
    stage: chooser(t, name), caption: t.plain('cap.window'), ...more });
  // The watch as it is now: JBM's own screen where it sends one, and where somebody sees it
  p.now = (or, o) => watch(t, s.dark ? null : s.view ? helper(s.view) : or, { cable: s.way !== 'ram' || !!s.view?.charging, ...o });
  // What to tell us of the watch, to be copied or taken to a new issue; the text itself folded where there is
  // more on the screen
  p.report = (folded) => {
    const { text, link } = report(s.told, VERSION), all = h('pre.report', { tabindex: 0 }, text);
    return [!folded && all, h('div.acts', {}, h('a.btn', { href: link, target: '_blank', rel: 'noopener' }, t.plain('report.issue')), p.quiet(s.copied ? 'unsupported.copied' : 'report.copy', 'report')),
      folded && h('details.mt', { 'data-key': 'report' }, h('summary', {}, t.plain('report.what')), all)];
  };
  p.private = () => h('ul.facts.mt', {}, h('li.hot', {}, h('b', {}, t.plain('other-done.private')), t.plain('other-done.private.more')));
  // JBM does not show up, or its screen is dark
  p.gone = (open) => p.fold('gone.what', [t.plain('gone.more'), ' ', p.link('gone.tell', 'tell')], {}, open);
  p.bar = (left, parts) => [p.keep(), h('div.pct', { role: 'status' }, h('b', {}, s.percent, h('small', {}, '%')), h('span', {}, left)),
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
  return { top: p.title(`${s.name}.title`, { version: s.version ?? '' }), body: p.bar(minutes(t, s.left), parts(s, t)),
    stage: p.now(helper(between)), caption: t.plain('cap.watch'), offPhone: true };
}

const updated = (s, t, p) => ({
  top: [p.kicker('ok', `${s.name}.kicker`, 'good'), p.title('updated.title', { version: s.version ?? '' }), p.lead('updated.lead')],
  body: [s.renewed && s.helper && p.para('', 'updated.helper', { version: version(s.helper, t) }), h('div.nextup', {}, h('h2', {}, t.plain('updated.next')), p.app('updated.app'))],
  stage: watch(t, face(t)), caption: t.plain('cap.face'), offPhone: true });

const labels = (t) => [t.plain('draw.crown'), t.plain('draw.key')];
const item = (icon, text) => h('li', {}, ICONS[icon], h('span', {}, text));

// The watch still has its own system: at its first install, and as one that is only backed up
const fresh = (s) => !!WAYS[s.way]?.fresh && !s.over;

// What is drawn on the watch for a trouble: its screen, or the program it is likely to run
const likely = (s, t, p, battery) => (s.view ? p.now() : watch(t, s.way === 'up' || s.janus ? (battery ? charging(battery) : face(t)) : drawnMenu(fresh(s) ? {} : { canBoot: true }), { cable: s.way !== 'ram' }));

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
      h('div.models', { role: 'radiogroup', 'aria-label': t.plain('start.model') }, MODELS.map((m) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(m === s.model), 'data-press': 'model', 'data-value': m }, h('i'), nameOf(m, t)))),
      s.none ? [h('p.wrong', { role: 'status' }, h('b', {}, s.choice.held ? t.plain('start.none.held', { version: s.choice.held, model: nameOf(s.model, t) }) : s.watches.length ? t.plain('start.none', { model: nameOf(s.model, t), watches: names(s.watches, t) }) : t.plain('start.none.all'))),
        // Until there is one, it goes the way of a watch the page does not know
        s.other && h('p', {}, t.plain('model.unknown'), ' ', p.link('start.none.other', 'model', { value: OTHER.key, values: { other: nameOf(OTHER.key, t) } }))] : p.para(another(s) ? '' : '.quiet.small', another(s) ? 'start.other.what' : 'start.which.how'),
      !another(s) && p.version(),
      h('h2.mt', {}, t.plain('start.ready')),
      another(s) ? h('ul.needs', {}, item('plug', t.plain('start.ready.charger')), item('disk', t.plain('start.other.room')), item('clock', t.plain('start.other.time')), item('nophone', t.plain('start.ready.phone'))) :
        h('ul.needs', {}, item('plug', t.plain('start.ready.charger')), item('battery', t.plain('start.ready.battery')), item('clock', t.plain('start.ready.time')), item('nophone', t.plain('start.ready.phone'))),
      another(s) ? h('div.ways', {}, h('button.first', { type: 'button', 'data-press': 'way', 'data-value': 'other' }, h('b', {}, t.plain('start.other.go')), h('span', {}, t.plain('start.other.after')))) : h('div.ways', {}, h('button.first', { type: 'button', 'data-press': 'way', 'data-value': 'first', disabled: s.none }, h('b', {}, t.plain('start.first')), h('span', {}, t.plain('start.first.when'))),
        h('button.again', { type: 'button', 'data-press': 'way', 'data-value': 'up', disabled: s.none }, h('b', {}, t.plain('start.update')), h('span', {}, t.plain('start.update.when'))))],
    after: h('details.file', { 'data-key': 'file', open: !!(s.own.file || s.own.why) }, h('summary', {}, t.plain('start.dev')),
      h('h2', {}, t.plain('start.file')), h('p', {}, t.plain(another(s) ? 'start.other.file' : 'start.file.what')),
      s.own.file && p.file(s.own.file),
      s.own.why && (s.own.bytes ? p.bad(s.own.why, 'start.file.ram', {}) : p.bad(s.own.why)), p.changes(),
      h('p', {}, s.own.bytes && p.link('start.file.ram.go', 'toram'), p.pick('file', 'start.file.pick'), s.own.file && p.link('start.file.drop', 'file')),
      h('h2', {}, t.plain('start.ram')), h('p', {}, t.plain('start.ram.what')), h('p', {}, p.link('start.ram.go', 'way', { value: 'ram' }))),
    stage: watch(t, another(s) ? charging(FULL) : face(t)), caption: t.plain(another(s) ? 'cap.other' : 'cap.face'), offPhone: true }),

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
    after: p.fold('helper.what', s.way === 'other' ? 'helper.what.other' : 'helper.what.more'),
    stage: watch(t, taking(s.percent), { cable: true }), caption: t.plain('cap.other'), offPhone: true }),

  connect2: (s, t, p) => p.connect('connect2.title', 'connect2.lead', HELPER, {
    body: [h('div.names', {}, h('span.old', {}, bleOf(s.model)), ICONS.arrow, h('span.new', {}, HELPER)), p.notice()], after: p.fold('connect2.why', 'connect2.why.more') }),

  // The number, compared once on each connection by hand: the boot manager asks in English
  // whatever the page's language, JanusOS in the watch's
  compare: (s, t, p) => {
    const who = s.helper ? 'helper' : 'janus', { digits } = s.number, two = [digits.slice(0, 3), digits.slice(3)];
    return {
      top: p.title('compare.title', { allow: t.plain(`compare.allow.${who}`) }),
      body: [h('div.num', { role: 'text', 'aria-label': two.join(' ') }, two.map((x) => h('span', {}, x))), p.wait('compare.wait'), p.para('.mt', 'compare.differs', { refuse: t.plain(`compare.refuse.${who}`) }), (s.way === 'other' || (s.helper && (s.way === 'ram' || s.dark))) && p.para('.keep', 'compare.dark')],
      after: p.fold('compare.why', 'compare.why.more'), acts: p.link('compare.cancel', 'cancel'),
      stage: watch(t, s.helper ? helperAsks(two, s.seconds) : janusAsks(t, two, s.seconds), { cable: true, height: '330px' }), caption: t.plain('cap.watch'), first: true };
  },

  backup: (s, t, p) => ({
    top: [p.title('backup.title'), p.lead('backup.lead')], body: [p.para('.keep.top', 'backup.last'), p.plain()],
    acts: [p.press('backup.skip', 'install', { off: !s.menu }), s.can && p.quiet('backup.go', 'backup', { off: !s.menu })],
    after: [p.fold('backup.how', 'backup.how.more'), p.fold('backup.changed', 'backup.changed.more', { restore: RESTORE })],
    stage: p.now(), caption: t.plain('cap.dark'), offPhone: true }),

  'backup-run': (s, t, p) => ({
    top: [p.title('backup-run.title'), p.lead('backup-run.lead')], body: p.bar(minutes(t, s.left)), acts: p.link('backup-run.skip', 'skipbackup'),
    stage: p.now(helper({ screen: 3, percent: s.percent, battery: FULL, charging: true })), caption: t.plain('cap.watch'), offPhone: true }),

  install: running,

  // The boot manager's own update: before JanusOS, which needs it (due) or gets the newest along; or it alone
  'helper-up': (s, t, p) => ({
    top: [p.title(s.alone ? 'helper-up.title.alone' : 'helper-up.title'), p.lead(s.alone ? 'helper-up.lead.alone' : s.due ? 'helper-up.lead' : 'helper-up.lead.newer')],
    body: p.bar(s.restarts ? t.plain('helper-up.restarts') : t.plain('left.seconds', { n: Math.max(1, Math.round(s.left)) })),
    after: p.fold('helper.what', 'helper-up.what'),
    stage: p.now(helper({ screen: s.restarts ? SCREEN.TRYING_SELF : SCREEN.RECEIVING_SELF, percent: s.percent, battery: FULL, charging: true })), caption: t.plain('cap.watch'), offPhone: true }),

  // Gone into to see which it is, where JanusOS does not say it
  'helper-look': (s, t, p) => ({
    top: [p.title('helper-look.title'), p.lead('helper-look.lead')], body: p.wait('helper-look.wait'),
    stage: p.now(helper({ screen: SCREEN.CHECKING, battery: FULL, charging: true, installed: true })), caption: t.plain('cap.watch'), offPhone: true }),

  'helper-done': (s, t, p) => ({
    top: [p.kicker('ok', s.renewed ? 'up-done.kicker' : 'helper-done.kicker', 'good'), p.title(s.renewed ? 'helper-done.title' : 'helper-done.title.newest', { version: version(s.helper, t) }), p.lead('helper-done.lead', { version: s.version ?? '' })],
    acts: p.quiet('common.start', 'start'), stage: watch(t, face(t)), caption: t.plain('cap.face'), offPhone: true }),

  done: (s, t, p) => ({
    top: [p.kicker('ok', 'done.kicker', 'good'), p.title('done.title', { version: s.version ?? '' })],
    body: [h('div.nextup', {}, h('h2', {}, t.plain('done.next')), p.app('done.app')),
      h('dl.tips', {}, h('dt', {}, t.plain('done.crown')), h('dd', {}, t.plain('done.crown.does')), h('dt', {}, t.plain('done.key')), h('dd', {}, t.plain('done.key.does')))],
    stage: watch(t, face(t), { crown: true, key: true, labels: labels(t), width: 300 }), caption: t.plain('cap.face') }),

  'up-connect': (s, t, p) => p.connect('up-connect.title', 'up-connect.lead', 'JanusOS', {
    acts: [p.choose(), p.link('up-connect.fix', 'nostart')],
    after: [p.fold('up-connect.helper', 'up-connect.helper.more', { name: HELPER }), p.fold('up-connect.none', p.link('up-connect.none.more', 'notfound'))] }),

  // A JanusOS to come, and with it the boot manager, where there is a newer one, or nobody can say that there is not
  'up-info': (s, t, p) => {
    const { helper: b } = s, both = b?.is === 'newer', n = both ? 7 : b?.is === 'unknown' ? '5–7' : 5;
    return {
      top: p.title(s.own ? 'up-info.title.own' : s.older ? 'up-info.title.older' : both ? 'up-info.title.both' : 'up-info.title', { version: s.version ?? '' }),
      body: [both && [h('h2', {}, t.plain('up-info.first')), p.para('.quiet', 'up-info.first.what'), p.helper(!s.older), h('h2.mt', {}, t.plain('up-info.then'))],
        p.pair(s.has, s.version, s.own ? 'up-info.file' : s.newest ? 'up-info.newest' : 'up-info.to'),
        s.older && p.para('.keep', 'up-info.older'), p.version(!s.older && !both), b && !both && p.para('.quiet.mt', `up-info.helper.${b.is}`, { version: version(b.has, t) }),
        p.para('.quiet.mt', s.older ? 'up-info.how.older' : 'up-info.how', { n }), p.plain()],
      acts: [p.press(s.older ? 'up-info.go.older' : 'up-info.go', 'install'), p.link('up-info.later', 'start')],
      stage: watch(t, face(t), { cable: true }), caption: t.plain('cap.connected'), offPhone: true };
  },

  // The boot manager alone: JanusOS is as it is to be
  'up-helper': (s, t, p) => ({
    top: [p.title('up-helper.title'), p.lead('up-helper.lead', { version: version(s.has, t) })],
    body: [p.helper(true), p.para('.quiet.mt', 'up-helper.how'), p.version(), p.plain()],
    acts: [p.press('up-helper.go', 'renew'), p.link('up-info.later', 'start')],
    stage: watch(t, face(t), { cable: true }), caption: t.plain('cap.connected'), offPhone: true }),

  // Nothing newer than the JanusOS there; and of the boot manager what is known
  'up-latest': (s, t, p) => {
    const is = s.helper?.is, look = is === 'unknown';
    return {
      top: [p.title(s.newer ? 'up-latest.title.newer' : s.same || s.held ? 'up-latest.title.same' : 'up-latest.title', { version: s.has }), p.lead(s.held ? 'up-latest.lead.held' : s.same ? 'up-latest.lead.same' : is === 'newest' ? 'up-latest.lead' : 'up-latest.lead.janus')],
      body: [is === 'newest' && p.para('', 'up-info.helper.newest', { version: version(s.helper.has, t) }), look && [h('h2', {}, t.plain('up-latest.look')), p.para('', 'up-latest.look.more')],
        p.version(), !s.newer && p.fold('up-latest.wrong', [t.plain('up-latest.wrong.more'), ' ', p.link('up-latest.again', 'install')]), p.plain()],
      acts: [look && p.press('up-latest.look.go', 'renew'), p.quiet('common.start', 'start')], stage: watch(t, face(t), { cable: true }), caption: t.plain('cap.connected'), offPhone: true };
  },

  'up-progress': running,
  'up-done': updated,

  'fix-nostart': (s, t, p) => ({
    top: [p.title('nostart.title'), p.lead('nostart.lead')], body: p.steps(['nostart.1'], ['nostart.2'], ['nostart.3', { name: HELPER }]),
    acts: p.press('nostart.seen', 'seen'), after: p.fold('nostart.not', 'nostart.not.more'),
    stage: watch(t, null, { crown: true, key: true, labels: labels(t), width: 300 }), caption: t.plain('cap.keys') }),

  'fix-connect': (s, t, p) => p.connect('connect.title', 'connect.lead', HELPER),
  'fix-install': running,
  'fix-done': updated,

  't-refused': (s, t, p) => ({
    top: [p.kicker('alert', fresh(s) ? 'refused.kicker.first' : 'refused.kicker'), p.title('refused.title'), p.lead('refused.lead')],
    body: p.para('', 'refused.differs'), acts: p.choose({ text: 'common.again' }),
    after: fresh(s) && p.fold('backup.changed', 'backup.changed.more', { restore: RESTORE }),
    stage: likely(s, t, p), caption: t.plain('cap.watch'), offPhone: true }),

  't-wait': (s, t, p) => ({
    top: [p.kicker('alert', 'wait.kicker'), p.title('wait.title'), p.lead('wait.lead')],
    body: s.seconds > 0 && p.para('.quiet', s.seconds > 90 ? 'wait.minutes' : 'wait.seconds', { n: s.seconds > 90 ? Math.ceil(s.seconds / 60) : s.seconds }),
    acts: p.choose({ text: 'common.again', off: s.seconds > 0 }),
    stage: likely(s, t, p), caption: t.plain('cap.watch'), offPhone: true }),

  't-again': (s, t, p) => p.connect('again.title', 'again.lead', s.program === 'janus' ? 'JanusOS' : HELPER,
    s.started ? { acts: [p.choose(), p.link('again.fix', 'nostart')] } : {}),

  't-lost': (s, t, p) => ({
    top: [p.kicker('alert', 'lost.kicker'), p.title('lost.title'), p.lead(s.idle || s.way === 'ram' ? 'lost.lead.idle' : 'lost.lead')],
    body: p.wait(`lost.then.${s.then}`), acts: p.choose({ ghost: !s.long, text: 'lost.choose' }), after: !s.idle && p.fold('lost.not', 'lost.not.more', {}, s.long),
    stage: watch(t, s.idle && s.way === 'up' ? face(t) : s.then === 'backup' || ['other', 'ram'].includes(s.way) ? drawnMenu({}) : helper({ screen: 6, battery: FULL, charging: true }), { cable: s.way !== 'ram' }), caption: t.plain('cap.watch') }),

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
    body: h('dl.pair', {}, h('div', {}, h('dt', {}, t.plain('model.chose')), h('dd', {}, nameOf(s.model, t))), h('div.bad', {}, h('dt', {}, t.plain('model.found')), h('dd', {}, nameOf(s.found, t)))),
    acts: [p.press('model.swap', 'swap', { values: { model: nameOf(s.found, t) } }), p.quiet('model.other', 'other')],
    stage: watch(t, s.view ? helper(s.view) : charging(FULL), { cable: true }), caption: s.called ? t.plain('cap.name', { name: s.called }) : t.plain('cap.watch'), offPhone: true,
  } : {
    top: [p.kicker('alert', 'model.kicker'), p.title(s.held ? 'model.title.held' : 'model.title.none'), s.held ? p.lead('model.lead.held', { version: s.held }) : s.watches.length > 0 && p.lead('model.lead.none', { watches: names(s.watches, t) })], body: s.unknown && p.para('', 'model.unknown'),
    acts: s.unknown ? [p.press('model.unknown.go', 'unknown'), p.quiet('model.other', 'other')] : p.press('model.other', 'other'),
    stage: watch(t, charging(FULL), { cable: true }), caption: s.called ? t.plain('cap.name', { name: s.called }) : t.plain('cap.watch'), offPhone: true }),

  // A watch the page knows, with a chip JBM does not write
  't-chip': (s, t, p) => ({
    top: [p.kicker('alert', 'refused.kicker.first'), p.title('chip.title'), p.lead('chip.lead')], body: p.para('', 'other-backup.then'),
    acts: [p.press('other-backup.go', 'chip', { off: s.view?.screen !== SCREEN.MENU }), p.quiet('other-backup.no', 'putback')],
    stage: p.now(), caption: t.plain('cap.dark'), offPhone: true }),

  // The watch picked, with the boot manager of other watches on it. What comes after the one press there is, is said too
  't-foreign': (s, t, p) => ({
    top: [p.kicker('alert', s.why ? 'refused.kicker' : 'refused.kicker.first'), p.title('foreign.title'), p.lead(s.why ? 'foreign.lead.never' : 'foreign.lead')],
    body: s.why ? p.para('.quiet.small.mt', 'trouble.code', { detail: detailOf(s.why) }) : p.para('', 'foreign.then'),
    acts: [!s.why && p.press('other-choose.back', 'putback'), p.quiet('model.other', 'other')],
    stage: p.now(), caption: t.plain('cap.black'), offPhone: true }),

  't-notfound': (s, t, p) => ({
    top: [p.kicker('alert', 'notfound.kicker'), p.title('notfound.title')], body: p.steps(['notfound.1'], ['notfound.2'], ['notfound.3']),
    acts: p.press('notfound.look', 'look'), after: [s.sent && p.gone(false), p.fold('notfound.android', 'notfound.android.more'), p.fold('notfound.still', 'notfound.still.more')],
    stage: chooser(t, null), caption: t.plain('cap.window'), offPhone: true }),

  // Whatever else can happen (troubles.js)
  't-failed': (s, t, p) => {
    const kind = troubleOf(s.why, s.way === 'ram' ? 'ram' : s.backup && 'backup');
    // Said unless the watch says it is on it already
    const off = kind === 'unfinished' && !s.view?.charging ? '.charger' : kind === 'behind' && fresh(s) ? '.fresh' : s.why.reason === 'package-kind' && ['stock', 'jbm'].includes(s.why.kind) ? `.${s.why.kind}` : '';
    // Of a file of theirs, which the same press again would not change
    const another = ['newest', 'early'].includes(kind) || s.why.reason === 'package-kind';
    // The same again says the same as long as this watch is there: what it can still have is a backup
    const never = s.why.reason === 'table-unknown', closed = never && !s.off, backs = s.view && !s.view.noBackup && !s.kept;
    return {
      top: [p.kicker('alert', never ? 'refused.kicker' : 'trouble.kicker'), p.title(`trouble.${kind}.title`), p.lead(`trouble.${kind}.lead${off}`, { text: s.why.text ?? s.why.reason })],
      body: [never && s.kept && p.para('', 'other-stuck.kept'), s.onward && p.para('', 'trouble.onward.can'), s.alone && s.runs && p.para('', 'trouble.same'),
        s.over && !s.runs && !['watch', 'unfinished'].includes(kind) && s.want === 'install' && p.para('', 'trouble.safe'), p.para('.quiet.small.mt', 'trouble.code', { detail: detailOf(s.why) })],
      acts: closed ? backs && p.press('other-backup.go', 'chip', { off: s.view.screen !== SCREEN.MENU }) : [another ? p.press('common.start', 'start') : kind !== 'behind' ? p.press('common.retry', 'again') : off ? p.press('other-choose.back', 'putback') : p.press('common.start', 'start'),
        s.onward && p.quiet('trouble.onward', 'onward'), s.starts && (s.alone || ['helper', 'behind', 'newest'].includes(kind)) && p.link('ram-cannot.janus', 'later'), s.way === 'ram' ? p.quiet('ram-file.other', 'refile') : s.back ? p.quiet('other-choose.back', 'putback') : s.backup && s.way !== 'other' && p.quiet('backup.skip', 'skipbackup')],
      stage: likely(s, t, p), caption: t.plain('cap.watch'), offPhone: true };
  },

  // The way of a watch the page has nothing for (other.js)
  'other-before': (s, t, p) => ({
    top: p.title('other-before.title'),
    body: [h('ul.facts', {}, ['risk', 'chip', 'stays', 'power'].map((k, i) => h(`li${i < 2 ? '.hot' : ''}`, {}, h('b', {}, t.plain(`other-before.${k}`)), t.plain(`other-before.${k}.more`)))),
      h('label.agree', {}, h('input', { type: 'checkbox', 'data-press': 'agree', checked: s.ticked }), h('span', {}, t.plain('other-before.agree')))],
    acts: [p.press('before.go', 'go', { off: !s.ticked }), p.link('other-before.no', 'start')],
    stage: watch(t, charging(FULL), { cable: true }), caption: t.plain('cap.charger'), offPhone: true }),

  'other-connect1': (s, t, p) => p.connect('connect.title', 'connect.lead', t.plain('other-connect1.name'), {
    after: p.fold('up-connect.helper', 'other-connect1.helper', { name: HELPER }) }),

  'other-connect2': (s, t, p) => p.connect('connect2.title', 'connect2.lead', HELPER, {
    body: [h('div.names', {}, h('span.old', {}, s.called ?? t.plain('other-connect1.name')), ICONS.arrow, h('span.new', {}, HELPER)), p.notice()], after: p.gone(s.gone) }),

  'other-backup': (s, t, p) => ({
    top: [p.title('other-backup.title'), p.lead('other-backup.lead')], body: [p.para('.keep.top', 'other-backup.waits'), p.plain()],
    acts: [p.press('other-backup.go', 'backup', { off: !s.menu }), p.quiet('other-backup.no', 'putback', { off: !s.menu })],
    after: p.fold('other-backup.later', 'other-backup.later.more', { name: HELPER }),
    stage: p.now(), caption: t.plain('cap.dark'), offPhone: true }),

  'other-run': (s, t, p) => ({
    top: s.over ? p.title('other-run.title.over') : [p.title('backup-run.title'), p.lead('other-backup.then')], body: [p.bar(minutes(t, s.left)), p.para('.quiet.small.mt', 'other-run.later', { name: HELPER })],
    acts: p.link('other-run.stop', 'stop'),
    stage: p.now(helper({ screen: SCREEN.BACKING_UP, percent: s.percent, battery: FULL, charging: true })), caption: t.plain('cap.watch'), offPhone: true }),

  'other-back': (s, t, p) => ({
    top: [p.title('other-back.title'), p.lead('other-back.lead')], body: p.wait('other-back.wait'),
    stage: p.now(helper({ screen: SCREEN.RESTORING, battery: FULL, charging: true })), caption: t.plain('cap.watch'), offPhone: true }),

  // It went to its own system, as far as the page can tell, which does not see it there
  'other-look': (s, t, p) => ({
    top: [p.title('other-look.title'), p.lead('other-look.lead')], body: p.notice(),
    acts: [p.press('other-look.yes', 'back'), p.choose({ ghost: true, text: 'other-look.no' })], after: p.link('other-stuck.tell', 'tell'),
    stage: watch(t, charging(FULL), { cable: true }), caption: t.plain('cap.other'), offPhone: true }),

  'other-stuck': (s, t, p) => {
    const go = s.failed ? p.press('other-stuck.restart', 'restart', { off: !s.menu }) : s.again && p.press('common.retry', 'putback', { off: !s.menu });
    return {
      top: [p.kicker('alert', 'trouble.kicker'), p.title('other-stuck.title'), p.lead(s.failed ? 'other-stuck.lead.failed' : 'other-stuck.lead')],
      body: [s.why.text && p.para('', 'trouble.said.lead', { text: s.why.text }), s.kept && p.para('', 'other-stuck.kept'), p.para('.quiet.small.mt', 'trouble.code', { detail: detailOf(s.why) })],
      acts: [go, (go ? p.quiet : p.press)('other-stuck.tell', 'tell')],
      stage: likely(s, t, p), caption: t.plain('cap.watch'), offPhone: true };
  },

  // The backup is over: what stays on the watch is theirs to say, the one as good as the other
  'other-choose': (s, t, p) => ({
    top: s.kept ? [p.title('other-done.saved'), p.lead('other-done.lead')] : p.title('other-choose.title'),
    body: [s.kept && [p.report(true), p.private()], h('h2.mt', {}, t.plain('other-choose.what')),
      h('div.ways.alike', {}, [['putback', 'back'], ['keep', 'keep']].map(([press, text]) => h('button.again', { type: 'button', 'data-press': press, disabled: !s.menu, 'data-key': press },
        h('b', {}, t.plain(`other-choose.${text}`)), h('span', {}, t.plain(`other-choose.${text}.more${text === 'keep' && s.ram ? '.ram' : ''}`)))))],
    after: !s.kept && p.link('other-choose.again', 'backup'),
    stage: p.now(), caption: t.plain('cap.dark'), offPhone: true }),

  'other-tell': (s, t, p) => ({
    top: [p.title('other-tell.title'), p.lead('other-tell.lead')], body: p.report(), after: p.link('other-tell.back', 'look'),
    stage: watch(t, drawnMenu({}), { cable: true }), caption: t.plain('cap.watch'), offPhone: true }),

  'other-done': (s, t, p) => ({
    top: [p.kicker('ok', 'other-done.kicker', 'good'), p.title(s.kept ? 'other-done.saved' : 'other-done.none'), p.lead(s.kept ? 'other-done.lead' : 'other-done.none.lead')],
    body: s.kept && [p.report(), p.private()], acts: p.link('common.start', 'start'),
    stage: watch(t, charging(FULL)), caption: t.plain('cap.other'), offPhone: true }),

  'other-stays': (s, t, p) => ({
    top: [p.kicker('ok', 'other-stays.kicker', 'good'), p.title('other-stays.title'), p.lead('other-stays.lead', { restore: RESTORE, name: HELPER })],
    body: s.kept && [h('h2', {}, t.plain('other-done.saved')), p.para('', 'other-done.lead'), p.report(), p.private()], acts: p.link('common.start', 'start'),
    stage: watch(t, drawnMenu({})), caption: t.plain('cap.watch'), offPhone: true }),

  // The way of a program for the watch's RAM (ram.js)
  'ram-file': (s, t, p) => {
    const { file, why } = s, is = ['stock', 'janus', 'jbm'].includes(why?.kind) ? why.kind : why?.kind === 'code' ? 'janus' : 'none';
    return {
      top: [p.title('ram-file.title'), p.lead('ram-file.lead')],
      body: [file && h('p.chosen', { role: 'status' }, h('b', {}, programOf(s, t)), h('span', {}, t.plain(file.model ? 'ram-file.for' : 'ram-file.for.none', file.model ? { model: nameOf(file.model, t) } : {}))),
        why && (why.reason === 'package-kind' ? p.bad(why, `ram-file.is.${is}`, {}) : p.bad(why)), p.changes(),
        p.para(`.quiet.small${file || why ? '.mt' : ''}`, 'ram-file.trust')],
      acts: [file && p.press('before.go', 'run'), p.pick('program', file || why ? 'ram-file.other' : 'start.file.pick', file ? 'btn.ghost' : 'btn'), s.installs && p.quiet('ram-file.instead', 'instead')],
      stage: watch(t, drawnMenu({ canBoot: true })), caption: t.plain('cap.other'), offPhone: true };
  },

  'ram-connect': (s, t, p) => p.connect('up-connect.title', 'up-connect.lead', t.plain('ram-connect.either', { one: 'JanusOS', other: HELPER }), {
    stage: chooser(t, 'JanusOS'), after: p.fold('ram-connect.stock', 'ram-connect.stock.more') }),

  // By its own firmware, which loads nothing; or by a boot manager built without it
  'ram-cannot': (s, t, p) => {
    const own = s.known !== undefined;
    return {
      top: [p.kicker('alert', 'refused.kicker'), p.title(own ? 'ram-cannot.stock' : 'ram-cannot.title'), p.lead(own ? 'ram-cannot.stock.lead' : 'ram-cannot.lead', { version: s.version ?? t.plain('up-info.unknown') })],
      body: own && p.para('', s.known ? 'ram-cannot.known' : 'ram-cannot.other'),
      acts: own ? [p.press('common.start', 'start'), p.quiet('model.other', 'another')] : [p.press('model.other', 'another'), s.starts && p.quiet('ram-cannot.janus', 'later')],
      stage: own ? watch(t, charging(FULL)) : p.now(), caption: t.plain(own ? 'cap.other' : 'cap.watch'), offPhone: true };
  },

  'ram-model': (s, t, p) => ({
    top: [p.kicker('alert', 'refused.kicker'), p.title('ram-model.title')], body: made(s, t, true),
    acts: [p.press('ram-file.other', 'refile'), p.quiet('model.other', 'another'), s.starts && p.link('ram-cannot.janus', 'later')],
    stage: likely(s, t, p), caption: t.plain('cap.watch'), offPhone: true }),

  'ram-fit': (s, t, p) => ({
    top: [p.title('ram-fit.title'), p.lead('ram-fit.lead')],
    body: [made(s, t, false), h('label.agree', {}, h('input', { type: 'checkbox', 'data-press': 'agree', checked: s.ticked }), h('span', {}, t.plain('ram-fit.agree')))],
    acts: [p.press('ram-fit.go', 'go', { off: !s.ticked }), p.link('ram-file.other', 'refile')],
    stage: likely(s, t, p), caption: t.plain('cap.watch'), offPhone: true }),

  'ram-load': (s, t, p) => ({
    top: p.title('ram-load.title', { program: programOf(s, t) }),
    body: p.bar(s.starts ? t.plain('ram-load.starts') : s.restarts ? t.plain('ram-load.restarts') : s.left === null ? t.plain('ram-load.sends') : minutes(t, s.left)),
    acts: s.stops && p.link('ram-load.stop', 'halt'), after: p.fold('ram-load.what', 'ram-load.what.more'),
    stage: p.now(drawnMenu({ screen: SCREEN.CHECKING })), caption: t.plain('cap.watch'), offPhone: true }),

  // It was begun; whether it runs the watch shows, or says, if it is asked
  'ram-done': (s, t, p) => {
    const { check: c, file } = s;
    return {
      top: [p.kicker('ok', 'ram-done.kicker', 'good'), p.title('ram-done.title', { program: programOf(s, t) }), p.lead('ram-done.lead')],
      body: [c?.version && (c.ended ? p.para('.keep', 'ram-done.ended', { version: c.version }) : h('ul.checks.ok', { role: 'status' }, item('ok', spans(t('ram-done.runs', { version: c.version }))))), (c?.another || c?.failed) && h('p.keep', { role: 'status' }, t.plain(c.another ? 'ram-done.another' : 'notice.connect-failed')),
        s.asks && [p.para('.mt', 'ram-done.check.what'), h('div.acts', {}, h('button.btn.ghost', { type: 'button', 'data-press': 'check', disabled: s.busy, 'data-key': 'check' }, t.plain(s.busy ? 'common.connecting' : 'ram-done.check')))]],
      acts: p.link('common.start', 'start'),
      stage: watch(t, file.program === 'janus' ? face(t) : file.program === 'jbm' ? drawnMenu({}) : null), caption: t.plain('cap.other'), offPhone: true };
  },
};

// Which watch the program was made for, by its package, beside the one that is there, by its own word
const made = (s, t, bad) => h('dl.pair', {}, h('div', {}, h('dt', {}, t.plain('ram-model.file')), h('dd', {}, s.file.model ? nameOf(s.file.model, t) : t.plain('ram-model.unsaid'))),
  h('div', { class: bad ? 'bad' : 'hi' }, h('dt', {}, t.plain('model.found')), h('dd', {}, s.is ? nameOf(s.is, t) : s.called ?? t.plain('ram-model.unknown'))));

// A build that is no release is a test build
function version(has, t) {
  if (!has) return t.plain('up-info.unknown');
  const m = /^(\d+(?:\.\d+)*)([-+].*)?$/.exec(has);
  return m?.[2] ? t.plain('up-info.test', { version: m[1] }) : has;
}
