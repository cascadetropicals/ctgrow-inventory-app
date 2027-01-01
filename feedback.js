// Give feedback (same way as in Count Cycle, CRM and CT App): tap the thing, the app takes the screenshot, choose Problem / Idea / Confusing, write a line.
// Sent to the central FEEDBACK tab (Tech Projects). Everything of this feature is here, in feedback_() of GrowInvApi.gs and at the end of app.css.
import { h, sheetOpen, toast, fbCompress } from './ui.js';
import { S } from './store.js';
import { CONFIG } from './config.js';
import { t, getLang } from './i18n.js';
import * as api from './api.js';

const MAX_PHOTOS = 3, EDGE = 1400, MAX_WAIT = 12000;
const PH = { '': 'What happened, or what would you like?', Problem: 'What went wrong?', Idea: 'What would make this better?', Confusing: 'What was unclear?' };
const $ = s => document.querySelector(s);
let picking = null, formOpen = false, entry = null;
export const feedbackBusy = () => !!picking || formOpen;

// ---------- what was tapped ----------
const cut = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const words = e => { const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), o = []; while (w.nextNode()) o.push(w.currentNode.data); return o.join(' '); };
function nameOf(e) {
  if (e.matches('.row')) { const b = e.querySelector('.nm b') || e.querySelector('.nm'); if (b) return cut(words(b), 60); }
  if (e.matches('.f,.fld')) { const l = e.querySelector('label,.lbl'); if (l) return cut(words(l), 60); }
  return cut(e.getAttribute('aria-label') || e.placeholder || words(e), 60);
}
// The whole plant row or form field counts as one thing; else the nearest button, card or heading.
function targetOf(e) {
  let x = e.closest('.row,.f,.fld,.sumbar,.week') || e.closest('button,a,label,input,select,textarea,h1,h2,h3,.sect,.card-t,.brand') || e;
  while (x.parentElement && !nameOf(x) && !x.matches('body')) x = x.parentElement;
  return x.matches('html,body,nav,header.top,.app,.main,.scroll,.listpane,.detailpane,.rows,form') ? null : x;
}
// Screen > item > "thing", in the words on the screen
function whereOf(e) {
  const out = [$('#title').textContent];
  if (e && e.closest('header.top')) out[0] = t('Top bar');
  else if (e && e.closest('.tabs')) out[0] = t('Bottom tabs');
  else if (e && e.closest('.detailpane')) { const n = $('.detailpane h2, .detailpane h3'); if (n && n !== e) out.push(cut(words(n), 60)); }
  out.push(e ? '"' + nameOf(e) + '"' : t('Whole screen'));
  return out.join(' > ');
}

// ---------- picking ----------
export function startPick(keep) {
  if (feedbackBusy()) return;
  if (!keep) entry = null;
  $('#menu').hidden = true;
  const frame = h('div', { class: 'pickbox', hidden: true, 'data-fbui': '1' }), text = h('b', { role: 'status' }, t('Tap what your feedback is about')), off = new AbortController();
  const own = e => e.target.closest && e.target.closest('[data-fbui]');
  const on = (n, f) => document.addEventListener(n, f, { capture: true, signal: off.signal, passive: false });
  const show = e => { if (!e) { frame.hidden = true; return; } const r = e.getBoundingClientRect(); frame.hidden = false; Object.assign(frame.style, { left: r.left - 3 + 'px', top: r.top - 3 + 'px', width: r.width + 6 + 'px', height: r.height + 6 + 'px' }); };
  const stop = () => { off.abort(); bar.remove(); frame.remove(); document.documentElement.classList.remove('picking'); picking = null; };
  const cancel = () => { stop(); if (keep && entry) openForm(); else entry = null; };
  const choose = async e => {
    off.abort(); show(e); text.textContent = t('Taking a screenshot…'); bar.querySelectorAll('button').forEach(b => b.remove());
    const block = new AbortController(); ['click', 'pointerdown', 'mousedown', 'touchstart'].forEach(n => document.addEventListener(n, x => { x.preventDefault(); x.stopImmediatePropagation(); }, { capture: true, passive: false, signal: block.signal }));
    const where = whereOf(e), shot = await screenshot(e);
    block.abort(); stop();
    const old = entry || { kind: '', text: '', photos: [], auto: false };
    entry = { kind: old.kind, text: old.text, where, auto: !!shot, photos: (shot ? [shot] : []).concat(old.auto ? old.photos.slice(1) : old.photos).slice(0, MAX_PHOTOS) };
    openForm();
  };
  const bar = h('div', { class: 'pickbar', 'data-fbui': '1' }, text, h('button', { class: 'all', type: 'button', onclick: () => choose(null) }, t('Whole screen')), h('button', { type: 'button', onclick: cancel }, t('Cancel')));
  picking = stop; document.documentElement.classList.add('picking'); document.body.append(frame, bar);
  on('click', e => { if (own(e)) return; e.preventDefault(); e.stopImmediatePropagation(); choose(targetOf(e.target)); });
  for (const n of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend']) on(n, e => { if (own(e)) return; e.stopPropagation(); if (n === 'mousedown') e.preventDefault(); });
  on('mouseover', e => { if (!own(e)) show(targetOf(e.target)); });
  on('scroll', () => show(null));
  on('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); cancel(); } else if (!own(e)) { e.preventDefault(); e.stopPropagation(); } });
}

// ---------- screenshot of what is on the screen now, with the chosen thing outlined. '' = did not work; the form opens without it ----------
let lib = null;
const loadLib = () => (lib = lib || new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'html2canvas.min.js?v=1.4.1'; s.onload = ok; s.onerror = () => { lib = null; s.remove(); no(new Error('load')); }; document.head.append(s); }));
function screenshot(target) {
  const make = async () => {
    await loadLib();
    if (target) target.setAttribute('data-fbpick', '');
    const c = await window.html2canvas(document.body, { x: 0, y: 0, width: innerWidth, height: innerHeight, windowWidth: innerWidth, windowHeight: innerHeight, scale: Math.min(1.5, EDGE / Math.max(innerWidth, innerHeight)), logging: false, backgroundColor: '#f3f5f1',
      ignoreElements: e => e.hasAttribute('data-fbui') || ['IFRAME', 'NOSCRIPT'].includes(e.tagName),
      onclone: d => { const e = d.querySelector('[data-fbpick]'); if (e) { e.style.outline = 'none'; e.style.boxShadow = 'inset 0 0 0 3px #d9730d'; }
        d.querySelectorAll('.logo').forEach(x => { x.style.background = '#fff url(icon-192.png) center/cover'; });
        d.querySelectorAll('input').forEach(x => { const g = x.ownerDocument.defaultView.getComputedStyle(x), lh = parseFloat(g.fontSize) * 1.2, pad = (x.offsetHeight - lh) / 2; if (pad > 0) { x.style.boxSizing = 'border-box'; x.style.height = x.offsetHeight + 'px'; x.style.lineHeight = lh + 'px'; x.style.paddingTop = x.style.paddingBottom = pad + 'px'; } }); // html2canvas draws the text of a field at the top
      } });
    let q = 0.78, u = c.toDataURL('image/jpeg', q); while (u.length > 900000 && q > 0.3) { q -= 0.15; u = c.toDataURL('image/jpeg', q); }
    return u.split(',')[1];
  };
  return Promise.race([make().catch(() => ''), new Promise(r => setTimeout(r, MAX_WAIT, ''))]).finally(() => target && target.removeAttribute('data-fbpick'));
}

// ---------- form ----------
function openForm() {
  formOpen = true; let sending = false;
  const off = new AbortController(), say = m => { err.textContent = m ? t(m) : ''; };
  const file = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true }); document.body.append(file);
  const finish = () => { formOpen = false; off.abort(); file.remove(); close(); };
  const add = async files => { say(''); for (const f of [...files].filter(f => /^image\//.test(f.type))) { if (entry.photos.length >= MAX_PHOTOS) { say('Maximum 3 photos.'); break; } try { entry.photos.push(await fbCompress(f)); } catch (e) { say('This image could not be read.'); } } draw(); };
  const err = h('p', { class: 'err', role: 'alert' }), thumbs = h('div', { class: 'fbthumbs' }), note = h('p', { class: 'hintline' });
  const draw = () => {
    note.textContent = t(entry.auto ? 'The screenshot is added. Tap ✕ to leave it out.' : entry.photos.length ? '' : 'No screenshot. You can add a photo.');
    thumbs.replaceChildren(...entry.photos.map((p, i) => h('div', {}, h('img', { src: 'data:image/jpeg;base64,' + p, alt: '' }), h('button', { type: 'button', 'aria-label': 'Remove photo', onclick: () => { entry.photos.splice(i, 1); if (!i) entry.auto = false; say(''); draw(); } }, h('span', {}, '✕')))));
  };
  const ta = h('textarea', { maxlength: '500', rows: '3', placeholder: PH[entry.kind], 'aria-label': t('Note') }); ta.value = entry.text; ta.addEventListener('input', () => { entry.text = ta.value; say(''); });
  const kinds = h('div', { class: 'fbkinds', role: 'group', 'aria-label': t('What is it?') }, ['Problem', 'Idea', 'Confusing'].map(k => h('button', { type: 'button', 'aria-pressed': String(entry.kind === k), onclick: e => {
    entry.kind = k; kinds.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget))); ta.placeholder = t(PH[k]); say(''); } }, t(k))));
  const go = h('button', { class: 'btn primary', type: 'button', onclick: send }, t('Send'));
  async function send() {
    if (sending) return;
    if (!entry.kind) return say('Choose Problem, Idea or Confusing.');
    if (entry.text.trim().length < 3) return say('Please write a few words.');
    say(''); sending = true; go.disabled = true; go.textContent = t('Sending…');
    try {
      const r = await api.call('feedback', { kind: entry.kind, where: entry.where, text: entry.text.trim(), photos: entry.photos, lang: getLang(), version: CONFIG.VERSION }, S.token);
      if (r.error) throw new Error(r.error);
      entry = null; finish(); toast('Thank you for your feedback!');
    } catch (e) { sending = false; go.disabled = false; go.textContent = t('Send'); say(e.message === 'Too many answers this month' ? 'Too many answers this month. Tell your manager directly.' : 'Could not send. Your answer is kept, try again.'); }
  }
  const body = h('div', { class: 'body fbform' }, h('div', { class: 'fbabout' }, h('b', {}, entry.where), h('button', { class: 'btn sm', type: 'button', onclick: () => { finish(); startPick(true); } }, t('Pick something else'))),
    h('h3', {}, t('What is it?')), kinds, ta, note, thumbs, h('button', { class: 'btn fbadd', type: 'button', onclick: () => file.click() }, '+ ' + t('Add photo or screenshot')), err);
  const close = sheetOpen(t('Give feedback'), body, h('footer', {}, go)), ov = $('#overlay');
  const leave = () => { if (!sending) { entry = null; finish(); } };
  ov.onclick = null; // a tap next to the form must not throw the words away
  ov.querySelector('.sheet header .icon-btn').onclick = leave;
  file.addEventListener('change', () => { const f = [...file.files]; file.value = ''; add(f); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') leave(); }, { signal: off.signal });
  document.addEventListener('paste', e => { const f = [...(e.clipboardData && e.clipboardData.files || [])]; if (f.length) { e.preventDefault(); add(f); } }, { signal: off.signal });
  ov.addEventListener('dragover', e => e.preventDefault(), { signal: off.signal });
  ov.addEventListener('drop', e => { e.preventDefault(); add(e.dataTransfer.files); }, { signal: off.signal });
  draw();
}
