// State, offline op queue, optimistic edits and polling. Every change is an op the backend applies under a lock, row + fingerprint checked.
import * as api from './api.js';
import { CONFIG } from './config.js';
import { uid } from './format.js';

const K = { session: 'cgi_session', queue: 'cgi_queue', cache: 'cgi_cache', cat: 'cgi_cat' };
export const S = { user: null, token: '', rows: [], notes: [], hbOnly: false, skipped: [], added: [], cat: null, catAt: 0, status: 'saved', queue: [], lastErr: '', ver: '', loaded: false, fromCache: false, cacheAt: 0, auditDays: 35 };
const hbKey = () => 'cgi_hb_' + (S.user && S.user.email || '');
const subs = new Set();
export const subscribe = f => { subs.add(f); return () => subs.delete(f); };
const emit = (w, x) => subs.forEach(f => { try { f(w, x); } catch (e) { console.error(e); } });
const jget = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
const jset = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full or blocked */ } };
const jdel = k => { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } };

function setStatus(s, err) { S.status = s; S.lastErr = err || ''; emit('status'); }
const saveQueue = () => jset(K.queue, S.queue);

// ---------- session ----------
export function restore() {
  const s = jget(K.session);
  if (!s || !s.token) return false;
  S.token = s.token; S.user = { name: s.name, email: s.email }; S.hbOnly = jget(hbKey()) === true;
  S.queue = jget(K.queue) || [];
  const c = jget(K.cache);
  if (c && c.rows) { S.rows = c.rows; S.notes = c.notes || []; S.skipped = c.skipped || []; S.auditDays = c.auditDays || 35; S.cacheAt = c.at || 0; S.fromCache = true; S.loaded = true; S.queue.forEach(applyLocal); }
  const cat = jget(K.cat); if (cat && cat.items) { S.cat = cat; S.catAt = cat.at || 0; }
  return true;
}
export function setSession(r) {
  S.token = r.token; S.user = { name: r.name, email: r.email }; S.hbOnly = jget(hbKey()) === true;
  jset(K.session, { token: r.token, name: r.name, email: r.email });
}
export function logout() {
  S.token = ''; S.user = null; S.rows = []; S.notes = []; S.queue = []; S.loaded = false; S.cat = null;
  [K.session, K.queue, K.cache, K.cat].forEach(jdel);
  emit('logout');
}

// ---------- loading ----------
export async function load(quiet) {
  if (!S.token) return;
  try {
    if (!quiet && !S.loaded) setStatus('saving');
    const r = await api.call('load', {}, S.token);
    if (r.error) { setStatus('err', r.error); emit('loaderror', r.error); return; }
    S.rows = r.rows; S.notes = r.notes; S.skipped = r.skipped || []; S.added = []; S.ver = r.ver; S.auditDays = r.auditDays || 35;
    S.loaded = true; S.fromCache = false; S.cacheAt = Date.now();
    S.queue.forEach(applyLocal); // keep changes that are still waiting to be sent
    applyHolds();
    jset(K.cache, { rows: S.rows, notes: S.notes, skipped: S.skipped, auditDays: S.auditDays, at: S.cacheAt });
    if (!S.queue.length) setStatus('saved'); else emit('status');
    emit('data');
  } catch (e) { onFail(e); }
}
export async function loadCatalog(force) {
  if (!S.token) return S.cat;
  if (S.cat && !force && Date.now() - S.catAt < 300000) return S.cat;
  try {
    const r = await api.call('catalog', {}, S.token);
    if (r && r.ok) { S.cat = r; S.catAt = Date.now(); jset(K.cat, { ...r, at: S.catAt }); emit('catalog'); }
  } catch (e) { if (e.auth) onFail(e); }
  return S.cat;
}
function onFail(e) {
  if (e.auth) { logout(); return; }
  setStatus('offline', e.message);
}
export const refreshNow = async () => { await flush(); await load(true); await loadCatalog(true); };

// ---------- optimistic edits ----------
const rowOf = (r, fp) => S.rows.find(x => x.r === r && x.fp === fp);
function applyLocal(op) {
  if (op.t === 'avail') { const row = rowOf(op.r, op.fp); if (row) { Object.assign(row, op.patch); row.edited = op.at || row.edited; } }
  else if (op.t === 'addItem') { if (!S.added.includes(op.code.toLowerCase())) S.added.push(op.code.toLowerCase()); }
  else if (op.t === 'skipItem') { if (!S.skipped.includes(op.code.toLowerCase())) S.skipped.push(op.code.toLowerCase()); }
  else if (op.t === 'count') { const row = S.rows.find(x => x.code === op.code); if (row) { row.lc = op.at; if (op.quick) row.oh = Number(op.qty); } }
  else if (op.t === 'noteAdd') { if (!S.notes.some(n => n.pending === op.id)) S.notes.push({ r: 0, text: op.text, fp: '', pending: op.id }); }
  else if (op.t === 'noteEdit') { const n = S.notes.find(x => x.r === op.r && x.fp === op.fp); if (n) n.text = op.text; }
  else if (op.t === 'noteDel') { S.notes = S.notes.filter(x => !(x.r === op.r && x.fp === op.fp)); }
}
// After a Quick count the sheet needs a short time to recalculate: keep the typed number on screen for 75 s and re-read the sheet a few times.
const holds = {};
function applyHolds() { const now = Date.now(); Object.keys(holds).forEach(c => { if (holds[c].until < now) { delete holds[c]; return; } const row = S.rows.find(x => x.code === c); if (row) row.oh = holds[c].v; }); }
function holdOh(code, v) { holds[code] = { v: Number(v), until: Date.now() + 75000 }; [12000, 30000, 80000].forEach(ms => setTimeout(() => { if (S.token && !S.queue.length) load(true); }, ms)); }
const inflight = new Set();
function enqueue(op) {
  op.id = uid();
  // merge into a change to the same row that is still waiting (not on its way yet)
  const same = op.t === 'avail' && S.queue.find(q => q.t === 'avail' && q.r === op.r && q.fp === op.fp && !inflight.has(q.id));
  if (same) { Object.assign(same.patch, op.patch); same.at = op.at; }
  else S.queue.push(op);
  applyLocal(op); saveQueue(); emit('data'); setStatus('saving');
  schedule(0);
}
export const nowIso = () => ptNow();
function ptNow() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const g = k => p.find(x => x.type === k).value;
  return g('year') + '-' + g('month') + '-' + g('day') + 'T' + g('hour') + ':' + g('minute') + ':' + g('second');
}
export function editRow(row, patch) { enqueue({ t: 'avail', r: row.r, fp: row.fp, patch: { ...patch }, at: ptNow() }); }
// HB Only: off by default, remembered per person on this device (not shared)
export function setHb(v) { S.hbOnly = !!v; jset(hbKey(), S.hbOnly); emit('data'); }
export function addRecord(kind, rec) {
  const item = S.cat && S.cat.items.find(i => i[0] === rec.plant);
  enqueue({ t: kind, ...rec, code: item ? item[1] : '', at: ptNow() });
}
// Was this item already counted today? Returns { n, total } (server records + records still waiting on this phone), or null when it was not counted today.
export async function countedToday(code) {
  let base = null;
  try {
    const r = await Promise.race([api.call('todayCount', { code }, S.token), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 8000))]);
    if (r && r.ok) base = { n: r.n, total: Number(r.total) || 0 };
  } catch (e) { if (e.auth) { onFail(e); throw e; } }
  if (!base) { // offline: use what this phone knows
    const row = S.rows.find(x => x.code === code);
    return row && String(row.lc || '').slice(0, 10) === ptNow().slice(0, 10) ? { n: 1, total: Number(row.oh) || 0, offline: true } : null;
  }
  S.queue.filter(o => o.t === 'count' && o.code === code).forEach(o => { base.n++; base.total = o.quick ? Number(o.qty) : base.total + Number(o.qty); });
  return base.n ? base : null;
}
export const showOh = (code, v) => { const row = S.rows.find(x => x.code === code); if (row) { row.oh = v; holdOh(code, v); emit('data'); } };
// Quick count: one counting record with the typed number (the count IS the new on-hand number). The backend uses the plant's usual counting location.
export function quickCount(row, qty, note) {
  const prev = row.oh;
  const op = { t: 'count', quick: true, plant: row.name, code: row.code, qty, loc: '', upc: '', notes: note || 'Quick count (app)', at: ptNow() };
  enqueue(op); holdOh(row.code, qty);
  return { id: op.id, row, prev };
}
// Undo: if the record has not left the phone yet, take it back; otherwise write a new record with the old number.
export function undoQuick(info) {
  const q = S.queue.find(o => o.id === info.id);
  if (q && !inflight.has(q.id)) { S.queue = S.queue.filter(o => o.id !== info.id); info.row.oh = info.prev; delete holds[info.row.code]; saveQueue(); emit('data'); if (!S.queue.length) setStatus('saved'); return 'cancelled'; }
  if (typeof info.prev === 'number') { quickCount(info.row, info.prev, 'Undo of quick count (app)'); return 'reverted'; }
  return 'none';
}
export const addItem = code => enqueue({ t: 'addItem', code });
export const skipItem = code => enqueue({ t: 'skipItem', code });
export const noteAdd = text => enqueue({ t: 'noteAdd', text });
export const noteEdit = (n, text) => enqueue({ t: 'noteEdit', r: n.r, fp: n.fp, text });
export const noteDel = n => enqueue({ t: 'noteDel', r: n.r, fp: n.fp });

// ---------- sending ----------
let timer = 0, backoff = 0, busy = false;
function schedule(ms) { clearTimeout(timer); timer = setTimeout(flush, ms); }
export async function flush() {
  if (busy || !S.queue.length || !S.token) return;
  busy = true;
  const batch = S.queue.slice(0, 20); batch.forEach(o => inflight.add(o.id));
  try {
    const r = await api.call('save', { ops: batch }, S.token);
    if (r.error) throw Object.assign(new Error(r.error), { net: !r.error.startsWith('Busy') ? false : true });
    const done = new Set(); let rejected = '';
    for (const x of r.results) { done.add(x.id); if (!x.ok) rejected = x.msg || x.err || 'Not saved'; }
    S.queue = S.queue.filter(o => !done.has(o.id)); saveQueue();
    backoff = 0;
    if (rejected) emit('rejected', rejected);
    await load(true);
    setStatus(S.queue.length ? 'saving' : 'saved');
    if (S.queue.length) schedule(0);
    if (batch.some(o => o.t === 'count' || o.t === 'transfer')) loadCatalog(true);
  } catch (e) {
    if (e.auth) { onFail(e); } else { backoff = Math.min(60000, backoff ? backoff * 2 : 2000); setStatus(navigator.onLine === false || e.net ? 'offline' : 'err', e.message); schedule(backoff); }
  } finally { batch.forEach(o => inflight.delete(o.id)); busy = false; }
}

// ---------- polling: see changes from other phones ----------
let lastFull = Date.now();
export function startPolling() {
  setInterval(async () => {
    if (!S.token || document.hidden || busy || S.queue.length) return;
    try {
      const r = await api.call('ping', {}, S.token);
      if (r && r.ok && (r.ver !== S.ver || Date.now() - lastFull > CONFIG.FULL_RELOAD_SECONDS * 1000)) { lastFull = Date.now(); await load(true); }
    } catch (e) { if (e.auth) onFail(e); }
  }, CONFIG.POLL_SECONDS * 1000);
  addEventListener('online', () => { if (S.queue.length) schedule(0); else load(true); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.token) { if (S.queue.length) schedule(0); else load(true); } });
}
