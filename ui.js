// Screens: Counting, Quick count, Transfer, Avail CTGrow (list + detail), Notes, Audit. Plain DOM, no framework.
import { S, subscribe, editRow, addItem, setHb, addRecord, countedToday, showOh, quickCount, undoQuick, noteAdd, noteEdit, noteDel, loadCatalog, refreshNow, logout } from './store.js';
import { fmtNum, norm } from './format.js';
import { t, getLang, setLang } from './i18n.js';
import * as api from './api.js';
import { CONFIG } from './config.js';
import { startPick, feedbackBusy } from './feedback.js';

const $ = s => document.querySelector(s);
export function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = t(v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : (k === 'aria-label' || k === 'title' || k === 'placeholder' ? t(v) : v));
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
const svg = d => { const e = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); e.setAttribute('viewBox', '0 0 24 24'); e.setAttribute('aria-hidden', 'true'); e.innerHTML = d; return e; };
const ICON = {
  count: '<path d="M4 6h16M4 12h16M4 18h10"/><path d="M17 16l2 2 3-4"/>',
  transfer: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
  avail: '<path d="M12 3c4 3 6 6 6 9a6 6 0 0 1-12 0c0-3 2-6 6-9z"/><path d="M12 21v-8"/>',
  notes: '<path d="M5 4h14v16H5z"/><path d="M8 9h8M8 13h8M8 17h5"/>',
  audit: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  scan: '<path d="M4 8V5h3M20 8V5h-3M4 16v3h3M20 16v3h-3M7 12h10"/>',
  back: '<path d="M15 5l-7 7 7 7"/>', check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', chev: '<path d="M9 5l7 7-7 7"/>', plus: '<path d="M12 5v14M5 12h14"/>', quick: '<path d="M10 6h10M10 12h10M10 18h10"/><path d="M3.5 6.5l1.3 1.3L7 5.5M3.5 12.5l1.3 1.3L7 11.5M3.5 18.5l1.3 1.3L7 17.5"/>'
};
const TABS = [['count', 'Counting', ICON.count], ['avail', 'Avail CTGrow', ICON.avail], ['audit', 'Audit', ICON.audit], ['quick', 'Quick count', ICON.quick], ['transfer', 'Transfer', ICON.transfer], ['notes', 'Notes', ICON.notes]];

// ---------------- state ----------------
const U = { tab: 'count', sel: null, q: '', forms: { count: null, transfer: null }, qf: { audit: false, hb: false, avail: false, zero: false }, weekOnly: false, qDirty: false };
try { const v = JSON.parse(localStorage.getItem('cgi_ui') || '{}'); if (TABS.some(x => x[0] === v.tab)) U.tab = v.tab; } catch (e) { /* ignore */ }
const saveUi = () => { try { localStorage.setItem('cgi_ui', JSON.stringify({ tab: U.tab })); } catch (e) { /* ignore */ } };
const wide = () => matchMedia('(min-width:900px)').matches;

// ---------------- Pacific dates ----------------
const ptToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const dayNum = iso => { const p = String(iso).slice(0, 10).split('-').map(Number); return Date.UTC(p[0], p[1] - 1, p[2]) / 864e5; };
const daysAgo = iso => (iso ? Math.round(dayNum(ptToday()) - dayNum(iso)) : null);
const mdy = iso => { const p = String(iso).slice(0, 10).split('-'); return Number(p[1]) + '/' + Number(p[2]) + '/' + p[0]; };

// ---------------- list rules (same as the AppSheet slice "Avail CTGrow 2") ----------------
const isTrue = v => v === true || String(v).toUpperCase() === 'TRUE';
export const baseRows = () => S.rows.filter(r => r.code && typeof r.oh === 'number' && r.oh > 0);
const bySize = (a, b) => (a.size < b.size ? -1 : a.size > b.size ? 1 : a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
// Every item of the Avail tab, also with 0 on hand (AppSheet hid those; items can now be added before there is stock)
const availRows = () => S.rows.filter(r => r.code).filter(r => !S.hbOnly || isTrue(r.hb)).sort(bySize);
const match = (r, q) => !q || [r.name, r.code, r.size, r.loc, r.barcode].some(v => norm(v).includes(q));
function auditRows() {
  const lim = S.auditDays;
  return baseRows().map(r => ({ r, d: r.lc ? daysAgo(r.lc) : null })).filter(x => x.d === null || x.d > lim)
    .sort((a, b) => (a.d === null ? 1e9 : a.d) === (b.d === null ? 1e9 : b.d) ? bySize(a.r, b.r) : (b.d === null ? 1e9 : b.d) - (a.d === null ? 1e9 : a.d));
}

// ---------------- weekly avail check ----------------
// Same rule as the tab "performance" in AVAIL CG: an avail update counts when more than 10 items were edited. Here per week, Monday to Sunday, Pacific time.
const AVAIL_MIN = 10;
const editDay = r => (/^\d{4}-\d{2}-\d{2}/.test(r.edited || '') ? dayNum(r.edited) : null);
const weekStart = () => { const d = dayNum(ptToday()); return d - ((new Date(d * 864e5).getUTCDay() + 6) % 7); };
const editedThisWeek = r => { const d = editDay(r); return d !== null && d >= weekStart(); };
// available now or later, and nobody edited it this week
const notEditedRows = () => S.rows.filter(r => r.code && (isTrue(r.avail) || isTrue(r.future) || Number(r.qty) > 0 || Number(r.fqty) > 0) && !editedThisWeek(r));
function weekState() {
  const rows = S.rows.filter(r => r.code && editDay(r) !== null), n = rows.filter(editedThisWeek).length;
  const last = rows.reduce((m, r) => (r.edited > m ? r.edited : m), '');
  return { n, done: n > AVAIL_MIN, last, lastN: last ? rows.filter(r => editDay(r) === dayNum(last)).length : 0 };
}
// One line on top of the Avail list; the rule and the last edit are in the info button
function weekCard() {
  const w = weekState(), left = notEditedRows().length;
  return h('div', { class: 'week ' + (w.done ? 'ok' : 'warn') }, svg(w.done ? ICON.check : ICON.audit),
    h('b', { class: 'grow' }, t(w.done ? 'Updated this week' : 'Not updated this week') + ' (' + fmtNum(w.n) + ')'),
    left || U.weekOnly ? h('button', { class: 'chip', type: 'button', 'aria-pressed': String(U.weekOnly), onclick: () => { U.weekOnly = !U.weekOnly; renderList(); } }, t('Not edited') + ' (' + fmtNum(left) + ')') : null);
}

// ---------------- dialogs ----------------
export function sheetOpen(title, body, footer) {
  const ov = $('#overlay'), close = () => { ov.hidden = true; ov.textContent = ''; document.body.style.overflow = ''; };
  const sheet = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true' }, h('header', {}, h('h2', {}, title), h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', onclick: close }, '✕')), body, footer || null);
  ov.textContent = ''; ov.append(sheet); ov.hidden = false; document.body.style.overflow = 'hidden'; ov.onclick = e => { if (e.target === ov) close(); };
  return close;
}
export function toast(msg) {
  let el = $('#toast'); if (!el) { el = h('div', { id: 'toast', role: 'status' }); document.body.append(el); }
  el.textContent = t(msg); el.classList.remove('act'); el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 4500);
}
function toastUndo(msg, onUndo) {
  let el = $('#toast'); if (!el) { el = h('div', { id: 'toast', role: 'status' }); document.body.append(el); }
  el.textContent = ''; el.append(h('span', {}, msg), h('button', { class: 'tundo', type: 'button', onclick: () => { el.classList.remove('on', 'act'); onUndo(); } }, t('Undo')));
  el.classList.add('on', 'act'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on', 'act'), 7000);
}
function infoSheet(title, lines) {
  sheetOpen(title, h('div', { class: 'body' }, lines.map(l => h('p', {}, l))));
}
const infoBtn = fn => h('button', { class: 'info-btn', type: 'button', 'aria-label': 'Info', title: 'Info', onclick: fn }, 'i');
function pickList({ title, options, value, onPick, search, plain }) {
  const list = h('div', { class: 'optlist', role: 'radiogroup' });
  const draw = q => {
    list.textContent = '';
    const f = options.filter(o => !q || norm(o).includes(q));
    if (!f.length) list.append(h('div', { class: 'empty' }, t('Nothing found')));
    f.forEach(o => list.append(h('button', { class: 'opt', type: 'button', role: 'radio', 'aria-checked': String(o === value), onclick: () => { close(); onPick(o); } }, h('i', {}), nameSized(o))));
  };
  const inp = h('input', { type: 'search', placeholder: 'Search', 'aria-label': 'Search', autocomplete: 'off' });
  inp.addEventListener('input', () => draw(norm(inp.value)));
  const close = sheetOpen(title, h('div', { style: 'display:flex;flex-direction:column;min-height:0' }, search ? h('div', { class: 'search' }, inp) : null, h('div', { class: 'body', style: 'padding:6px 8px' }, list)));
  draw('');
  if (search && wide()) inp.focus();
}
function confirmBox(title, text, okLabel, danger, run) {
  const close = sheetOpen(title, h('div', { class: 'body' }, h('p', {}, text)), h('footer', {}, h('button', { class: 'btn', type: 'button', onclick: () => close() }, t('Cancel')), h('button', { class: 'btn ' + (danger ? 'danger' : 'primary'), type: 'button', onclick: () => { close(); run(); } }, t(okLabel))));
}

// ---------------- scanner (camera barcode reader where the phone supports it) ----------------
async function scan(onCode) {
  if (!('BarcodeDetector' in window) || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('Scanning is not supported on this phone. Type the number.'); return; }
  let stream, stop = false;
  const video = h('video', { playsinline: '', muted: '', style: 'width:100%;border-radius:12px;background:#000;max-height:60dvh' });
  const close = sheetOpen(t('Scan UPC'), h('div', { class: 'body' }, video, h('p', { class: 'hintline' }, t('Point the camera at the barcode.'))));
  const end = () => { stop = true; if (stream) stream.getTracks().forEach(x => x.stop()); close(); };
  $('#overlay').addEventListener('click', () => { stop = true; if (stream) stream.getTracks().forEach(x => x.stop()); }, { once: true });
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    video.srcObject = stream; await video.play();
    const det = new BarcodeDetector({ formats: ['upc_a', 'upc_e', 'ean_13', 'ean_8', 'code_128'] });
    const tick = async () => {
      if (stop) return;
      try { const r = await det.detect(video); if (r.length) { const v = r[0].rawValue; end(); onCode(v); return; } } catch (e) { /* keep trying */ }
      setTimeout(tick, 250);
    };
    tick();
  } catch (e) { end(); toast('Camera not available. Type the number.'); }
}

// ---------------- chrome ----------------
const PILL = { saved: 'Saved', saving: 'Saving…', offline: 'Offline – will send later', err: 'Problem – tap to retry' };
const hmPT = ms => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
function renderPill() {
  const p = $('#pill'); p.className = 'pill ' + (S.status === 'saved' ? '' : S.status);
  $('#pillText').textContent = S.fromCache && S.status !== 'saving' && S.status !== 'err'
    ? (S.status === 'offline' ? t('Saved copy') + ' ' + hmPT(S.cacheAt) : t('Updating…'))
    : t(PILL[S.status]) + (S.status === 'offline' && S.queue.length ? ' (' + S.queue.length + ')' : '');
  p.title = S.lastErr || '';
}
function renderTabs() {
  const nav = $('#tabs'); nav.textContent = '';
  const nAudit = S.loaded ? auditRows().length : 0;
  TABS.forEach(([id, label, icon]) => nav.append(h('button', { class: 'tab', type: 'button', role: 'tab', 'aria-selected': String(U.tab === id), onclick: () => go(id) },
    svg(icon), h('span', {}, t(label)), id === 'audit' && nAudit ? h('b', { class: 'cnt' }, nAudit > 99 ? '99+' : nAudit) : id === 'avail' && S.loaded && !weekState().done ? h('b', { class: 'cnt warn', title: t('Not updated this week') }, '!') : null)));
}
function go(tab, keepSel) {
  U.tab = tab; U.weekOnly = false; if (!keepSel) { U.sel = null; $('#main').classList.remove('phone-detail'); } U.q = ''; $('#search').value = ''; saveUi(); renderAll();
  $('#scroll').scrollTop = 0;
}
function renderWho() { const w = $('#whoami'); w.textContent = S.user ? S.user.name : ''; w.hidden = !S.user; $('#userInit').textContent = S.user && S.user.name ? S.user.name[0].toUpperCase() : '?'; }

// ---------------- Avail CTGrow ----------------
function checkbox(on, label, onTap) {
  return h('button', { class: 'cbx' + (on ? ' on' : ''), type: 'button', role: 'checkbox', 'aria-checked': String(!!on), 'aria-label': label, onclick: onTap }, on ? svg(ICON.check) : null);
}
// Add: choose a plant that is not in the Avail tab yet, confirm, then its detail opens so it can be filled in
let openAfter = '';
async function addSheet() {
  const cat = S.cat || (toast('Loading…'), await loadCatalog());
  if (!cat) { toast('No connection. Try again.'); return; }
  const have = new Set(S.rows.map(r => r.code.toLowerCase()).concat(S.queue.filter(o => o.t === 'addItem').map(o => o.code.toLowerCase())));
  const free = cat.items.filter(i => i[1] && !have.has(String(i[1]).toLowerCase())).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  pickList({ title: t('Add an item'), options: free.map(i => i[0]), search: true, onPick: name => {
    const it = free.find(i => i[0] === name);
    confirmBox(t('Add an item'), name + ' (' + it[1] + '). ' + t('It is added to the Avail list for everyone.'), 'Add', false, () => { openAfter = it[1].toLowerCase(); addItem(it[1]); toast('Adding…'); });
  } });
}
function openAdded() {
  const r = openAfter && S.rows.find(x => x.code.toLowerCase() === openAfter); if (!r) return;
  openAfter = ''; if (U.tab !== 'avail') return;
  toast('Item added.'); openDetail(r);
}
function renderAvail(box) {
  const only = U.weekOnly ? new Set(notEditedRows()) : null, rows = availRows().filter(r => !only || only.has(r)), q = norm(U.q), shown = rows.filter(r => match(r, q));
  if (S.loaded) box.append(weekCard());
  box.append(h('div', { class: 'sect' }, h('span', { class: 'grow' }, t('CTGrow Avail Filter'))));
  box.append(h('div', { class: 'card-t frow' }, h('b', {}, t('HB Only')), checkbox(S.hbOnly, t('HB Only'), () => setHb(!S.hbOnly))));
  box.append(h('div', { class: 'sect' }, h('span', { class: 'grow' }, t('CTGrow Avail') + ' (' + fmtNum(shown.length) + ')'), S.loaded ? h('button', { class: 'btn addb', type: 'button', onclick: addSheet }, svg(ICON.plus), t('Add')) : null, infoBtn(availInfo)));
  if (!S.loaded) { box.append(h('div', { class: 'wait' }, t('Loading…'))); return; }
  if (!shown.length) { box.append(h('div', { class: 'empty' }, h('b', {}, t(q ? 'Nothing found' : 'No items to show')), t(q ? 'Try another word.' : U.weekOnly ? 'All available items were edited this week.' : 'Items appear here after a counting or transfer record.'))); return; }
  const list = h('div', { class: 'rows' });
  shown.forEach(r => list.append(h('button', { class: 'row', type: 'button', 'aria-current': String(U.sel === r.code), onclick: () => openDetail(r) },
    h('div', { class: 'nm' }, h('b', {}, r.name || r.code), h('div', { class: 'qsub' }, subLine(r), typeof r.oh === 'number' && r.oh > 0 ? null : h('span', { class: 'zero' }, t('On hand 0')))), h('span', { class: 'yn ' + (isTrue(r.avail) ? 'y' : 'n') }, isTrue(r.avail) ? 'Y' : 'N'))));
  box.append(list);
}
function availInfo() {
  const n = availRows().length, m = S.rows.length;
  infoSheet(t('CTGrow Avail'), [
    t('Shows all items of the Avail CTGrow tab, also those with 0 on hand.'),
    (S.hbOnly ? t('HB Only is ON: only items marked HB are shown.') : t('HB Only is OFF: all items are shown.')) + ' ' + t('Only for you, saved on this device.'),
    t('Sorted by size, A to Z. Y = available, N = not available.'),
    t('Showing') + ' ' + fmtNum(n) + ' ' + t('of') + ' ' + fmtNum(m) + ' ' + t('rows in the Avail tab.'),
    t('Items with CTGrow on hand are added to this list by themselves.') + ' ' + t('Use Add for items that are not on hand.'),
    t('Avail this week: counts the items edited since Monday (Pacific time). More than 10 means the avail was updated, same rule as for the CTG avail.')
      + (weekState().last ? ' ' + t('Last edited') + ': ' + mdy(weekState().last) + ' (' + fmtNum(weekState().lastN) + ' ' + t('items') + ').' : ''),
    t('Not edited: available items that nobody edited this week.')]);
}
function openDetail(r) { U.sel = r.code; if (!wide()) $('#main').classList.add('phone-detail'); renderList(); renderDetail(); $('#detailpane').scrollTop = 0; }
function closeDetail() { U.sel = null; $('#main').classList.remove('phone-detail'); renderList(); renderDetail(); }
const selRow = () => S.rows.find(r => r.code === U.sel);

// CTGrow OH Qty is editable here too: same as the Quick count box (saves a counting record when you tap out or press Enter).
function ohBox(r) {
  const inp = h('input', { class: 'qin', type: 'number', inputmode: 'numeric', min: '0', step: '1', autocomplete: 'off', 'aria-label': t('CTGrow OH Qty'), value: ohStr(r.oh) });
  const wrap = h('span', { class: 'qwrap' }, inp, h('span', { class: 'qok', 'aria-hidden': 'true' }, svg(ICON.check)));
  inp.addEventListener('focus', () => inp.select());
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } });
  inp.addEventListener('blur', () => quickCommit(r.code, inp, wrap));
  return wrap;
}
function stepper(value, onSet, label) {
  const inp = h('input', { type: 'number', inputmode: 'decimal', step: '1', 'aria-label': label });
  inp.value = value === '' || value == null ? '' : String(value);
  const commit = () => { const raw = inp.value.trim(); const v = raw === '' ? '' : Number(raw); if (v !== '' && !isFinite(v)) { inp.value = value; return; } if (v !== value) onSet(v); };
  const bump = d => { inp.value = String((inp.value === '' ? 0 : Number(inp.value)) + d); commit(); };
  inp.addEventListener('change', commit);
  return h('div', { class: 'stepper' }, h('button', { type: 'button', 'aria-label': 'Less', onclick: () => bump(-1) }, '−'), inp, h('button', { type: 'button', 'aria-label': 'More', onclick: () => bump(1) }, '+'));
}
const toggle = (on, label, onSet) => { const b = h('button', { class: 'sw', type: 'button', role: 'switch', 'aria-checked': String(!!on), 'aria-label': label, onclick: () => { const v = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', String(v)); onSet(v); } }); return b; };
// Size: 4in blue, 6in purple, other sizes plain, so the eye finds them fast. The size comes from the size column, or from the end of the name in the pick list.
const sizeCls = s => { const m = /^(4|6)\s*(in|")/i.exec(String(s || '').trim()); return m ? 'sz s' + m[1] : ''; };
const subLine = r => h('small', {}, r.size ? h('span', { class: sizeCls(r.size) }, r.size) : null, r.loc ? (r.size ? ' · ' : '') + r.loc : null);
const nameSized = n => { const m = /^(.*\s)([46]in)$/i.exec(n); return m ? h('span', {}, m[1], h('span', { class: sizeCls(m[2]) }, m[2])) : h('span', {}, n); };
const fld = (label, ctl) => h('div', { class: 'fld' }, h('div', { class: 'lbl' }, t(label)), ctl);
const ro = (label, v, fmt) => (v === '' || v == null ? null : fld(label, h('div', { class: 'ro' }, fmt ? fmt(v) : String(v))));
const money = v => (typeof v === 'number' ? '$' + v.toFixed(2) : String(v));
const pct = v => (typeof v === 'number' ? (Math.abs(v) <= 1.5 ? Math.round(v * 1000) / 10 + '%' : fmtNum(v)) : String(v));
const edTime = s => { const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(s || ''); return m ? Number(m[2]) + '/' + Number(m[3]) + '/' + m[1] + ' ' + m[4] + ':' + m[5] : ''; };

function renderDetail() {
  const pane = $('#detailpane'); pane.textContent = '';
  const main = $('#main'), on = U.tab === 'avail';
  main.classList.toggle('two', on && wide());
  if (!on) return;
  const r = selRow();
  if (!r) { if (wide()) pane.append(h('div', { class: 'empty' }, h('b', {}, t('Select an item')), t('Tap an item in the list to edit it.'))); main.classList.remove('phone-detail'); return; }
  pane.append(h('div', { class: 'dhead' }, h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Back', onclick: closeDetail }, svg(ICON.back)), h('h2', {}, r.name)));
  const body = h('div', { class: 'dbody' });
  body.append(h('div', { class: 'dtitle' }, r.name), fld('Location', textInput(r.loc, v => editRow(r, { loc: v }), 'Location')),
    fld('AVAILABLE', toggle(isTrue(r.avail), t('AVAILABLE'), v => editRow(r, { avail: v }))),
    fld('FUTURE AVAIL', toggle(isTrue(r.future), t('FUTURE AVAIL'), v => editRow(r, { future: v }))),
    fld('CTGrow avail qty', stepper(r.qty, v => editRow(r, { qty: v }), t('CTGrow avail qty'))),
    fld('2wks+ avail', stepper(r.fqty, v => editRow(r, { fqty: v }), t('2wks+ avail'))),
    fld('Crop Notes/Future', textInput(r.notes, v => editRow(r, { notes: v }), 'Crop Notes/Future')),
    fld('back in stock', textInput(r.backIn, v => editRow(r, { backIn: v }), 'back in stock')),
    fld('CTGrow OH Qty', ohBox(r)),
    fld('Watch', toggle(isTrue(r.watch), t('Watch'), v => editRow(r, { watch: v }))),
    h('div', { class: 'rotag' }, t('Read only')),
    ro('CT - ITEM CODE', r.code), ro('CT price', r.ctPrice, money), ro('CT QTY AVAIL', r.ctAvail, fmtNum), ro('Barcode', r.barcode));
  if (r.edited) body.append(h('p', { class: 'hintline', style: 'margin:14px 4px' }, t('Last edited in App') + ': ' + edTime(r.edited)));
  pane.append(body);
}
function textInput(value, onSet, label) {
  const i = h('input', { type: 'text', value: value == null ? '' : String(value), maxlength: '500', 'aria-label': label, autocomplete: 'off' });
  i.addEventListener('change', () => { if (i.value !== String(value == null ? '' : value)) onSet(i.value.trim()); });
  return i;
}

// ---------------- Counting / Transfer forms ----------------
const lastLoc = kind => (S.cat && S.cat.lastLoc && S.cat.lastLoc[kind]) || '';
function newForm(kind) { return { upc: '', plant: '', qty: '', loc: lastLoc(kind), notes: '', date: ptToday(), avail: null }; }
function renderForm(box, kind) {
  const F = U.forms[kind] || (U.forms[kind] = newForm(kind));
  const cat = S.cat;
  if (!cat) { box.append(h('div', { class: 'wait' }, t('Loading…'))); loadCatalog(); return; }
  if (!F.loc) F.loc = lastLoc(kind);
  const item = cat.items.find(i => i[0] === F.plant);
  const form = h('form', { class: 'form', autocomplete: 'off' });
  form.addEventListener('submit', e => { e.preventDefault(); save(); });
  // scan UPC
  const upc = h('input', { type: 'number', inputmode: 'numeric', 'aria-label': kind === 'count' ? 'Escanear UPC / Scan UPC' : 'Scan UPC', value: F.upc });
  // Counting: only plants that are in the Avail tab. Transfer: every plant, because a transfer can bring a new one.
  const items = () => { if (kind !== 'count') return cat.items; const have = new Set(S.rows.map(r => r.code.toLowerCase())); return cat.items.filter(i => have.has(String(i[1]).toLowerCase())); };
  const upcPlants = () => (F.upc ? items().filter(i => String(i[3]) === String(F.upc)) : []);
  const useUpc = () => { const m = upcPlants(); F.avail = null; if (m.length === 1) F.plant = m[0][0]; else if (F.upc && !m.length && kind === 'count') { F.plant = ''; toast('This plant is not in the Avail list.'); } redraw(); };
  upc.addEventListener('change', () => { F.upc = upc.value.trim(); useUpc(); });
  form.append(h('div', { class: 'f' }, h('label', {}, t('Scan UPC')), h('div', { class: 'upc' }, upc, h('button', { class: 'btn', type: 'button', 'aria-label': 'Scan UPC', onclick: () => scan(v => { F.upc = v; useUpc(); }) }, svg(ICON.scan)))));
  // plant
  form.append(h('div', { class: 'f' }, h('label', {}, t('Choose Plant'), ' ', h('span', { class: 'req' }, '*')),
    h('button', { class: 'pick', type: 'button', onclick: () => {
      const m = upcPlants(), opts = (m.length ? m : items().slice().sort((a, b) => (a[0] < b[0] ? -1 : 1))).map(i => i[0]);
      pickList({ title: t('Choose Plant'), options: opts, value: F.plant, search: true, onPick: v => { if (v !== F.plant) F.avail = null; F.plant = v; redraw(); } });
    } }, F.plant ? nameSized(F.plant) : h('span', { class: 'ph' }, t('Choose Plant')), svg(ICON.chev).cloneNode(true))));
  if (item && item[1]) {
    form.append(h('div', { class: 'f' }, h('label', {}, t(kind === 'count' ? 'cantidad / Qty' : 'Qty'), ' ', h('span', { class: 'req' }, '*')),
      qtyInput(F)));
    // Available on / off: changed here, saved together with the count
    const row = kind === 'count' && S.rows.find(r => r.code.toLowerCase() === String(item[1]).toLowerCase());
    if (row) form.append(h('div', { class: 'f avf' }, h('div', { class: 'grow' }, h('label', {}, t('AVAILABLE')), h('small', {}, t('Saved together with the count.'))),
      toggle(F.avail == null ? isTrue(row.avail) : F.avail, t('AVAILABLE'), v => { F.avail = v; })));
  } else if (F.plant) form.append(h('p', { class: 'hintline' }, t('This plant has no item code yet.')));
  // location
  form.append(h('div', { class: 'f' }, h('label', {}, t('Location'), ' ', h('span', { class: 'req' }, '*')),
    h('button', { class: 'pick', type: 'button', onclick: () => pickList({ title: t('Location'), options: cat.locs, value: F.loc, onPick: v => { F.loc = v; redraw(); } }) }, h('span', { class: F.loc ? '' : 'ph' }, F.loc || t('Location')), svg(ICON.chev))));
  const notes = h('textarea', { 'aria-label': 'Notes', maxlength: '500' }); notes.value = F.notes; notes.addEventListener('input', () => { F.notes = notes.value; });
  form.append(h('div', { class: 'f' }, h('label', {}, t('Notas / Notes')), notes));
  if (kind === 'count') {
    const d = h('input', { type: 'date', 'aria-label': 'Date', value: F.date }); d.addEventListener('change', () => { F.date = d.value || ptToday(); });
    form.append(h('div', { class: 'f' }, h('label', {}, t('Date'), ' ', h('span', { class: 'req' }, '*')), d));
  }
  if (item) form.append(h('div', { class: 'ro-box' }, h('span', {}, t('Current Qty On Hand')), h('b', {}, fmtNum(item[4]))), h('div', { class: 'ro-box' }, h('span', {}, t('Avail Qty')), h('b', {}, fmtNum(item[5]))));
  const ok = () => item && item[1] && F.qty !== '' && isFinite(Number(F.qty)) && F.loc && (kind !== 'count' || F.date);
  const btn = h('button', { class: 'btn primary', type: 'submit' }, t('Save'));
  btn.disabled = !ok();
  form.append(h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', onclick: () => { U.forms[kind] = newForm(kind); redraw(); } }, t('Clear')), btn));
  function redraw() { box.textContent = ''; renderForm(box, kind); }
  async function save() {
    if (!ok()) { toast('Fill in the plant, quantity and location.'); return; }
    if (kind !== 'count') { store(); return; }
    if (btn.disabled) return;
    btn.disabled = true; btn.textContent = t('Checking…');
    let c = null;
    try { c = await countedToday(item[1]); } catch (e) { return; } finally { btn.disabled = false; btn.textContent = t('Save'); }
    if (!box.contains(form) || !ok()) return; // the person left the screen meanwhile
    if (!c) { store(); return; }
    const qty = Number(F.qty), after = c.total + qty; // records of the same day are added up in the sheet
    const line = (a, b, cls) => h('div', { class: 'ro-box' + (cls ? ' ' + cls : '') }, h('span', {}, t(a)), h('b', {}, b));
    const close = sheetOpen(t('Already counted today'), h('div', { class: 'body' }, h('p', {}, h('b', {}, F.plant)),
      line('Counted today so far', fmtNum(c.total)), line('This count', (qty < 0 ? '' : '+') + fmtNum(qty)), line('CTGrow OH Qty will show', fmtNum(after), 'after'),
      h('p', { class: 'hintline' }, t('Counts of the same day are added up. To replace the number, cancel and use Quick count.')),
      c.offline ? h('p', { class: 'hintline' }, t('No connection: these numbers may be out of date.')) : null),
    h('footer', {}, h('button', { class: 'btn', type: 'button', onclick: () => close() }, t('Cancel')), h('button', { class: 'btn primary', type: 'button', onclick: () => { const code = item[1]; close(); store(); showOh(code, after); } }, t('Save'))));
  }
  function store() {
    const rec = { upc: F.upc ? Number(F.upc) : '', plant: F.plant, qty: Number(F.qty), loc: F.loc, notes: F.notes };
    if (kind === 'count') rec.date = mdy(F.date);
    addRecord(kind, rec);
    const avRow = kind === 'count' && F.avail != null && S.rows.find(r => r.code.toLowerCase() === String(item[1]).toLowerCase());
    if (avRow && isTrue(avRow.avail) !== F.avail) editRow(avRow, { avail: F.avail });
    const code = item[1]; U.forms[kind] = { ...newForm(kind), loc: F.loc };
    toast(kind === 'count' ? 'Counting saved.' : 'Transfer saved.');
    if (kind === 'count') { // like AppSheet: after saving, open the item in Avail CTGrow
      const row = S.rows.find(r => r.code === code);
      if (row) { U.sel = row.code; go('avail', true); if (!wide()) $('#main').classList.add('phone-detail'); renderDetail(); return; }
      toast('Saved. This item is not in the Avail tab yet.');
    }
    redraw();
  }
  box.append(form);
}
function qtyInput(F) {
  const q = h('input', { type: 'number', inputmode: 'decimal', step: 'any', 'aria-label': 'Qty', value: F.qty });
  q.addEventListener('input', () => { F.qty = q.value.trim(); const b = $('#scroll form button[type=submit]'); if (b) b.disabled = !(F.qty !== '' && isFinite(Number(F.qty)) && F.loc && F.plant); });
  return q;
}

// ---------------- Quick count ----------------
// One number box per item with the current on-hand number. Change it, tap out (or Enter) and a counting record is saved.
const ohStr = v => (typeof v === 'number' ? String(v) : '');
const QF = [['audit', 'Not counted 22 days'], ['hb', 'HB'], ['avail', 'Available'], ['zero', 'On hand 0']];
function quickRows() {
  const f = U.qf, q = norm(U.q);
  return S.rows.filter(r => r.code && (!f.audit || !r.lc || daysAgo(r.lc) > S.auditDays) && (!f.hb || isTrue(r.hb)) && (!f.avail || isTrue(r.avail)) && (!f.zero || !(r.oh > 0)) && match(r, q)).sort(bySize);
}
const inQuick = () => { const a = document.activeElement; return !!(a && a.classList && a.classList.contains('qin')); };
function qAge(r) { const d = r.lc ? daysAgo(r.lc) : null; return d !== null && d <= S.auditDays ? null : h('span', { class: 'age' + (d === null ? ' never' : '') }, d === null ? t('Never') : d + ' ' + t('days')); }
function quickInfo() {
  infoSheet(t('Quick count'), [t('Type the number you counted. It saves by itself when you tap out of the box or press Enter.'),
    t('Every save adds one counting record (same as the Counting tab) with your email and Pacific time. The location is the one of the latest counting record of this plant.'),
    t('If you type the same number nothing is saved. To confirm an unchanged count use the Counting tab.'),
    t('Shows all items of the Avail CTGrow tab, also those with 0 on hand. Filters at the top can be combined.'), t('Sorted by size, A to Z.'), t('Y = available, N = not available. Change it in Avail CTGrow.'),
    t('Showing') + ' ' + fmtNum(quickRows().length) + ' ' + t('of') + ' ' + fmtNum(S.rows.filter(r => r.code).length) + ' ' + t('items') + '.']);
}
function quickCommit(code, inp, wrap) {
  const row = S.rows.find(x => x.code === code); if (!row) return;
  const v = inp.value.trim();
  if (v === '') { inp.value = ohStr(row.oh); return; }
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0) { toast('Enter a whole number, 0 or more.'); inp.value = ohStr(row.oh); return; }
  if (typeof row.oh === 'number' && n === row.oh) { inp.value = String(n); return; }
  const info = quickCount(row, n);
  inp.value = String(n); wrap.classList.add('ok'); clearTimeout(wrap._t); wrap._t = setTimeout(() => wrap.classList.remove('ok'), 3000);
  toastUndo(t('Saved:') + ' ' + row.name + ' → ' + n, () => { undoQuick(info); patchQuick(); toast('Undone.'); });
}
function patchQuick() {
  document.querySelectorAll('#scroll .qrow').forEach(el => {
    const row = S.rows.find(x => x.code === el.dataset.code); if (!row) return;
    const inp = el.querySelector('.qin'); if (inp !== document.activeElement) inp.value = ohStr(row.oh);
    const slot = el.querySelector('.qage'); if (slot) { slot.textContent = ''; const a = qAge(row); if (a) slot.append(a); }
    const yn = el.querySelector('.yn'); if (yn) yn.replaceWith(availYN(row));
  });
}
function quickSameList() {
  const want = quickRows().map(r => r.code).join('|'), have = [...document.querySelectorAll('#scroll .qrow')].map(e => e.dataset.code).join('|');
  return want === have;
}
// Y / N = available or not, same look as in the Avail CTGrow list (only shown here, it is changed in Avail CTGrow)
const availYN = r => { const y = isTrue(r.avail); return h('span', { class: 'yn ' + (y ? 'y' : 'n'), title: t(y ? 'Available' : 'Not available') }, y ? 'Y' : 'N'); };
function renderQuick(box) {
  const all = S.rows.filter(r => r.code), rows = quickRows(), on = QF.some(([k]) => U.qf[k]);
  box.append(h('div', { class: 'sect' }, h('span', { class: 'grow' }, t('Quick count') + ' (' + fmtNum(rows.length) + ')'), infoBtn(quickInfo)));
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Filter' });
  QF.forEach(([k, label]) => chips.append(h('button', { class: 'chip', type: 'button', 'aria-pressed': String(!!U.qf[k]), onclick: () => { U.qf[k] = !U.qf[k]; renderList(); $('#scroll').scrollTop = 0; } }, t(label).replace('22', String(S.auditDays)))));
  if (on) chips.append(h('button', { class: 'chip clear', type: 'button', onclick: () => { QF.forEach(([k]) => { U.qf[k] = false; }); renderList(); } }, t('Clear filters')));
  box.append(chips);
  if (!S.loaded) { box.append(h('div', { class: 'wait' }, t('Loading…'))); return; }
  if (!rows.length) { box.append(h('div', { class: 'empty' }, h('b', {}, t(U.q ? 'Nothing found' : 'No items match these filters.')))); return; }
  const list = h('div', { class: 'rows q' });
  list.append(h('div', { class: 'qhd' }, h('span', { class: 'grow' }, t('Plant')), h('span', { class: 'qav' }, t('AVAIL')), h('span', { class: 'qcol' }, t('CTGrow qty OH'))));
  rows.forEach(r => {
    const inp = h('input', { class: 'qin', type: 'number', inputmode: 'numeric', min: '0', step: '1', autocomplete: 'off', 'aria-label': r.name + ' – ' + t('Qty on hand'), value: ohStr(r.oh) });
    const wrap = h('span', { class: 'qwrap' }, inp, h('span', { class: 'qok', 'aria-hidden': 'true' }, svg(ICON.check)));
    inp.addEventListener('focus', () => inp.select());
    inp.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return; e.preventDefault(); quickCommit(r.code, inp, wrap);
      const all = [...document.querySelectorAll('#scroll .qin')], i = all.indexOf(inp); if (all[i + 1]) all[i + 1].focus(); else inp.blur();
    });
    inp.addEventListener('blur', () => quickCommit(r.code, inp, wrap));
    const age = h('span', { class: 'qage' }); const a = qAge(r); if (a) age.append(a);
    list.append(h('div', { class: 'row qrow', 'data-code': r.code }, h('div', { class: 'nm' }, h('b', {}, r.name), h('div', { class: 'qsub' }, subLine(r), age)), availYN(r), wrap));
  });
  box.append(list);
}

// ---------------- Notes ----------------
function renderNotes(box) {
  box.append(h('div', { class: 'sect' }, h('span', { class: 'grow' }, t('CTGrow App Notes')), infoBtn(() => infoSheet(t('CTGrow App Notes'), [t('Notes for the CT Grow team. Tap a note to change or delete it.'), t('Showing') + ' ' + fmtNum(S.notes.length) + ' ' + t('notes.')])),
    h('button', { class: 'btn sm primary', type: 'button', onclick: () => noteSheet(null) }, svg(ICON.plus).cloneNode(true), t('Add'))));
  if (!S.loaded) { box.append(h('div', { class: 'wait' }, t('Loading…'))); return; }
  if (!S.notes.length) { box.append(h('div', { class: 'empty' }, h('b', {}, t('No notes yet')))); return; }
  const list = h('div', { class: 'rows' });
  S.notes.forEach(n => list.append(h('button', { class: 'row', type: 'button', onclick: () => n.pending ? toast('Saving…') : noteSheet(n), style: 'align-items:flex-start' }, h('div', { class: 'nm' }, h('span', { style: 'white-space:pre-wrap;overflow-wrap:anywhere' }, n.text)))));
  box.append(list);
}
function noteSheet(n) {
  const ta = h('textarea', { maxlength: '2000', style: 'min-height:140px', 'aria-label': 'Note' }); ta.value = n ? n.text : '';
  const close = sheetOpen(t(n ? 'Edit note' : 'New note'), h('div', { class: 'body' }, ta), h('footer', {},
    n ? h('button', { class: 'btn danger', type: 'button', onclick: () => { close(); confirmBox(t('Delete this note?'), t('This cannot be undone.'), 'Delete', true, () => noteDel(n)); } }, t('Delete')) : null,
    h('button', { class: 'btn primary', type: 'button', onclick: () => { const v = ta.value.trim(); if (!v) return; close(); if (n) { if (v !== n.text) noteEdit(n, v); } else noteAdd(v); } }, t('Save'))));
  ta.focus();
}

// ---------------- Audit ----------------
function renderAudit(box) {
  const all = auditRows(), total = baseRows().length, q = norm(U.q), rows = all.filter(x => match(x.r, q));
  box.append(h('div', { class: 'sect' }, h('span', { class: 'grow' }, t('Not counted in') + ' ' + S.auditDays + ' ' + t('days')), infoBtn(() => infoSheet(t('Audit'), [
    t('Shows items in the Avail CTGrow list (item code and CTGrow OH Qty above 0) with no counting record in the last') + ' ' + S.auditDays + ' ' + t('days (Pacific time).'),
    t('Oldest first. Items that were never counted come first.'), t('Tap an item to add a counting record.'),
    t('The Avail list HB Only filter does not change this screen.'), t('Showing') + ' ' + fmtNum(all.length) + ' ' + t('of') + ' ' + fmtNum(total) + ' ' + t('items.')]))));
  if (!S.loaded) { box.append(h('div', { class: 'wait' }, t('Loading…'))); return; }
  box.append(h('div', { class: 'sumbar' }, h('div', { class: 'big' + (all.length ? '' : ' ok') }, fmtNum(all.length)), h('p', {}, all.length ? t('of') + ' ' + fmtNum(total) + ' ' + t('items were not counted in the last') + ' ' + S.auditDays + ' ' + t('days.') : t('All items were counted recently.'))));
  if (!rows.length) { box.append(h('div', { class: 'empty' }, h('b', {}, t(q ? 'Nothing found' : 'Nothing to count')))); return; }
  const list = h('div', { class: 'rows', style: 'margin-top:12px' });
  rows.forEach(x => list.append(h('button', { class: 'row', type: 'button', onclick: () => countItem(x.r) },
    h('div', { class: 'nm' }, h('b', {}, x.r.name), subLine(x.r)),
    h('span', { class: 'age' + (x.d === null ? ' never' : '') }, x.d === null ? t('Never') : x.d + ' ' + t('days')))));
  box.append(list);
}
async function countItem(r) {
  await loadCatalog();
  U.forms.count = { ...newForm('count'), plant: S.cat && S.cat.items.some(i => i[0] === r.name) ? r.name : '' };
  if (!U.forms.count.plant) toast('Choose the plant for this item.');
  go('count');
}


// ---------------- monthly feedback popup with two scores (the Feedback button is in feedback.js) ----------------
const FB = { MIN_DAYS: 3, COOLDOWN_DAYS: 30, SNOOZE_DAYS: 7, MAX_DISMISS: 2, DELAY_MS: 20000, QUIET_MS: 7000, MAX_PHOTOS: 3, EDGE: 1400, QUALITY: 0.78 };
const FBK = { last: 'cgi_fbLast', snooze: 'cgi_fbSnooze', dismiss: 'cgi_fbDismiss', month: 'cgi_fbMonth', days: 'cgi_daysUsed' };
const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } };
const startMs = Date.now(); let lastTouch = Date.now(), fbShown = false, fbOpen = false;
['pointerdown', 'keydown', 'input'].forEach(ev => addEventListener(ev, () => { lastTouch = Date.now(); }, true));
function fbNoteDay() { const d = ptToday(), days = (lsGet(FBK.days) || '').split(',').filter(Boolean); if (!days.includes(d)) { days.push(d); lsSet(FBK.days, days.slice(-60).join(',')); } }
function fbDue() {
  if (fbShown || fbOpen || feedbackBusy() || !S.user || $('#app').hidden || !$('#overlay').hidden) return false;
  if (Date.now() - startMs < FB.DELAY_MS || Date.now() - lastTouch < FB.QUIET_MS || S.status === 'saving') return false;
  if ((lsGet(FBK.days) || '').split(',').filter(Boolean).length < FB.MIN_DAYS) return false;
  const month = ptToday().slice(0, 7), now = Date.now();
  if (lsGet(FBK.month) === month && Number(lsGet(FBK.dismiss) || 0) >= FB.MAX_DISMISS) return false;
  if (now < Number(lsGet(FBK.snooze) || 0)) return false;
  if (now - Number(lsGet(FBK.last) || 0) < FB.COOLDOWN_DAYS * 864e5) return false;
  return !['INPUT', 'TEXTAREA'].includes(document.activeElement && document.activeElement.tagName);
}
const SCALE = ['Strongly disagree', 'Disagree', 'Neutral', 'Agree', 'Strongly agree'];
export function fbCompress(file) {
  return new Promise((ok, no) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, FB.EDGE / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', FB.QUALITY).split(',')[1]); };
    img.onerror = () => { URL.revokeObjectURL(url); no(new Error('bad image')); }; img.src = url;
  });
}
export function showFeedback(auto) {
  if (fbOpen) return; fbOpen = true; if (auto) fbShown = true;
  const A = { q1: 0, q2: 0, q3: '', photos: [] }; let step = 0, sending = false;
  const body = h('div', { class: 'body' }), foot = h('footer', {});
  const file = h('input', { type: 'file', accept: 'image/*', multiple: '', hidden: '' }); document.body.append(file);
  const addFiles = async files => {
    for (const f of files) { if (!/^image\//.test(f.type)) continue; if (A.photos.length >= FB.MAX_PHOTOS) { toast('Maximum 3 photos.'); break; } try { A.photos.push(await fbCompress(f)); } catch (e) { toast('This image could not be read.'); } }
    if (step < 2) step = 2; draw();
  };
  file.addEventListener('change', () => { addFiles([...file.files]); file.value = ''; });
  const onPaste = e => { const fs = [...(e.clipboardData && e.clipboardData.files || [])].filter(f => /^image\//.test(f.type)); if (fs.length) { e.preventDefault(); addFiles(fs); } };
  document.addEventListener('paste', onPaste);
  const ov = $('#overlay'); const onDrop = e => { if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); addFiles([...e.dataTransfer.files]); } };
  ov.addEventListener('dragover', e => e.preventDefault()); ov.addEventListener('drop', onDrop);
  const finish = () => { fbOpen = false; document.removeEventListener('paste', onPaste); ov.removeEventListener('drop', onDrop); file.remove(); };
  const close = sheetOpen(t('Give feedback'), h('div', { style: 'display:flex;flex-direction:column;min-height:0' }, body, foot));
  const dismiss = () => { if (auto) { const m = ptToday().slice(0, 7); if (lsGet(FBK.month) !== m) { lsSet(FBK.month, m); lsSet(FBK.dismiss, '0'); } lsSet(FBK.dismiss, String(Number(lsGet(FBK.dismiss) || 0) + 1)); lsSet(FBK.snooze, String(Date.now() + FB.SNOOZE_DAYS * 864e5)); } close(); finish(); };
  document.querySelector('.sheet header .icon-btn').onclick = dismiss; ov.onclick = e => { if (e.target === ov) dismiss(); };
  const photoBtn = compact => h('button', { class: compact ? 'btn sm' : 'btn', type: 'button', style: compact ? '' : 'width:100%;border-style:dashed;min-height:64px', onclick: () => file.click() }, '📷 ' + t('Add photo or screenshot'));
  function scale(label, key) {
    return h('div', {}, h('p', { style: 'font-weight:700;color:var(--ink);font-size:18px' }, t(label)), h('div', { class: 'optlist' }, SCALE.map((s, i) => h('button', { class: 'opt', type: 'button', role: 'radio', 'aria-checked': String(A[key] === i + 1), onclick: () => { A[key] = i + 1; step = key === 'q1' ? 1 : 2; draw(); } }, h('i', {}), h('span', {}, (i + 1) + ' – ' + t(s))))));
  }
  function draw() {
    body.textContent = ''; foot.textContent = '';
    if (step === 0) body.append(scale('The app is easy to use.', 'q1'), h('div', { style: 'margin-top:8px' }, photoBtn(true)));
    else if (step === 1) body.append(scale('The app helps me do my work.', 'q2'), h('div', { style: 'margin-top:8px' }, photoBtn(true)));
    else {
      const ta = h('textarea', { maxlength: '500', 'aria-label': 'Note', style: 'min-height:110px' }); ta.value = A.q3; ta.addEventListener('input', () => { A.q3 = ta.value; });
      body.append(h('p', { style: 'font-weight:700;color:var(--ink);font-size:18px' }, t('Anything else? (optional)')), ta, h('div', { style: 'margin-top:10px' }, photoBtn(false)),
        h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:10px' }, A.photos.map((p, i) => h('div', { style: 'position:relative' }, h('img', { src: 'data:image/jpeg;base64,' + p, alt: '', style: 'width:84px;height:84px;object-fit:cover;border-radius:10px;border:1px solid var(--line)' }),
          h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': 'Remove photo', style: 'position:absolute;top:-8px;right:-8px;background:var(--surface);border:1px solid var(--line);min-width:30px;min-height:30px', onclick: () => { A.photos.splice(i, 1); draw(); } }, '✕')))),
        wide() ? h('p', { class: 'hintline' }, t('You can also paste or drop a screenshot here.')) : null);
    }
    foot.append(step < 2 ? h('button', { class: 'btn', type: 'button', onclick: () => { step++; draw(); } }, t('Skip')) : null,
      step === 2 ? h('button', { class: 'btn primary', type: 'button', onclick: send }, t('Send')) : null);
  }
  async function send() {
    if (sending) return;
    if (!A.q1 && !A.q2 && !A.q3.trim() && !A.photos.length) { toast('Please answer at least one question.'); return; }
    sending = true;
    try {
      const r = await api.call('feedback', { q1: A.q1 || '', q2: A.q2 || '', q3: A.q3, photos: A.photos, lang: getLang(), version: CONFIG.VERSION }, S.token);
      if (r.error) throw new Error(r.error);
      lsSet(FBK.last, String(Date.now())); close(); finish(); toast('Thank you for your feedback!');
    } catch (e) { sending = false; toast('Could not send. Your answer is kept, try again.'); }
  }
  draw();
}

// ---------------- rendering ----------------
function renderList() {
  const box = $('#scroll'); box.textContent = '';
  const sb = $('#searchbar'); const srch = U.tab === 'avail' || U.tab === 'audit' || U.tab === 'quick';
  sb.hidden = !srch || (!U.q && sb.dataset.open !== '1');
  $('#searchBtn').hidden = !srch;
  if (U.tab === 'avail') renderAvail(box); else if (U.tab === 'audit') renderAudit(box); else if (U.tab === 'quick') renderQuick(box); else if (U.tab === 'notes') renderNotes(box); else renderForm(box, U.tab);
  $('#title').textContent = U.tab === 'avail' ? t('Avail') : t(TABS.find(x => x[0] === U.tab)[1]);
}
function renderAll() { renderWho(); renderTabs(); renderList(); renderDetail(); renderPill(); }

// ---------------- menu ----------------
export function openMenu() {
  const m = $('#menu'); m.textContent = '';
  m.append(h('div', { class: 'info' }, t('Signed in as') + ' ' + (S.user ? S.user.name : '')));
  if (S.user && S.user.email) m.append(h('div', { class: 'info' }, S.user.email));
  if (S.lastErr) m.append(h('div', { class: 'errl' }, S.lastErr));
  m.append(
    h('button', { type: 'button', onclick: () => { m.hidden = true; applyLang(getLang() === 'es' ? 'en' : 'es'); } }, t('Language') + ': ' + (getLang() === 'es' ? 'Español → English' : 'English → Español')),
    h('button', { type: 'button', onclick: () => { m.hidden = true; startPick(); } }, t('Give feedback')),
    h('a', { href: 'https://cascadetropicals.github.io/ctg-dash-app/' }, t('Open CTG Dash')),
    h('button', { type: 'button', onclick: () => { m.hidden = true; refreshNow(); } }, t('Refresh now')),
    h('button', { type: 'button', onclick: () => { m.hidden = true; logout(); } }, t('Switch user')));
  m.hidden = false;
  setTimeout(() => document.addEventListener('click', function f(e) { if (!m.contains(e.target)) m.hidden = true; document.removeEventListener('click', f); }, { once: true }), 0);
}
export function translateStatic() {
  document.documentElement.lang = getLang();
  document.querySelectorAll('[data-t]').forEach(e => { e.textContent = t(e.dataset.t); });
  document.querySelectorAll('[data-tp]').forEach(e => e.setAttribute('placeholder', t(e.dataset.tp)));
  document.querySelectorAll('[data-ta]').forEach(e => e.setAttribute('aria-label', t(e.dataset.ta)));
  document.querySelectorAll('[data-lang]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === getLang())));
}
export function applyLang(l) { setLang(l); translateStatic(); if (S.user && !$('#app').hidden) renderAll(); }

let raf = 0;
export function mount() {
  $('#searchBtn').addEventListener('click', () => { const sb = $('#searchbar'); sb.dataset.open = sb.hidden ? '1' : '0'; sb.hidden = !sb.hidden; if (!sb.hidden) $('#search').focus(); });
  $('#search').addEventListener('input', e => { U.q = e.target.value; renderList(); });
  $('#scroll').addEventListener('focusout', () => setTimeout(() => { // after leaving a number box, show the changes that waited (e.g. a row that no longer fits the filter)
    if (U.tab !== 'quick' || !U.qDirty || inQuick()) return; U.qDirty = false;
    if (!quickSameList()) { const top = $('#scroll').scrollTop; renderList(); $('#scroll').scrollTop = top; }
  }, 250));
  $('#clearSearch').addEventListener('click', () => { U.q = ''; $('#search').value = ''; renderList(); });
  $('#syncBtn').addEventListener('click', () => { $('#syncBtn').classList.add('spin'); refreshNow().finally(() => $('#syncBtn').classList.remove('spin')); });
  $('#pill').addEventListener('click', () => refreshNow());
  $('#fbBtn').addEventListener('click', () => startPick());
  $('#userBtn').addEventListener('click', e => { e.stopPropagation(); openMenu(); });
  addEventListener('resize', () => { if (wide()) $('#main').classList.remove('phone-detail'); renderDetail(); });
  subscribe((what, x) => {
    if (what === 'status') return renderPill();
    if (what === 'rejected') { openAfter = ''; toast(x); }
    if (what === 'data') openAdded();
    if (what === 'catalog' && (U.tab === 'count' || U.tab === 'transfer') && !$('#scroll form')) return renderList();
    if (what === 'catalog') return U.tab === 'avail' && !$('#overlay').children.length ? renderList() : undefined;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      renderWho(); renderTabs(); renderPill();
      if (U.tab === 'count' || U.tab === 'transfer') return; // never wipe a form while someone types
      if (U.tab === 'quick') { // never rebuild the list while a number box is in use; update the numbers in place
        patchQuick();
        if (quickSameList()) return;
        if (inQuick()) { U.qDirty = true; return; }
        const top = $('#scroll').scrollTop; renderList(); $('#scroll').scrollTop = top; return;
      }
      const top = $('#scroll').scrollTop; renderList(); $('#scroll').scrollTop = top;
      const keep = document.activeElement && document.activeElement.closest && document.activeElement.closest('#detailpane');
      if (!keep) renderDetail();
    });
  });
  renderAll();
  fbNoteDay(); setInterval(() => { if (fbDue()) showFeedback(true); }, 5000);
}
export const refreshUI = () => renderAll();
