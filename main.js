// Start-up: sign-in (Google + allow-list on the server), service worker, first load.
import { CONFIG } from './config.js';
import * as api from './api.js';
import { S, restore, setSession, load, loadCatalog, startPolling, subscribe } from './store.js';
import { mount, translateStatic, applyLang, toast, refreshUI } from './ui.js';
import { t, getLang } from './i18n.js';

const $ = s => document.querySelector(s);
let mounted = false;
function showApp() {
  $('#login').hidden = true; $('#app').hidden = false;
  if (!mounted) { mounted = true; mount(); }
  translateStatic(); refreshUI();
  load(); loadCatalog();
}
function showLogin(msg) {
  $('#app').hidden = true; $('#login').hidden = false; translateStatic();
  $('#loginErr').textContent = msg ? t(msg) : '';
  initSignIn();
}
let gsiDone = false;
async function initSignIn() {
  const demo = api.isDemo(), go = $('#loginGo'), gbox = $('#gbox');
  go.hidden = !demo; gbox.hidden = demo;
  if (demo) return;
  if (gsiDone) return;
  try {
    const cfg = await api.call('cfg');
    if (!cfg.googleClientId) throw new Error('no client');
    await new Promise((ok, no) => {
      if (window.google && google.accounts) return ok();
      const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = ok; s.onerror = no; document.head.append(s);
    });
    google.accounts.id.initialize({ client_id: cfg.googleClientId, callback: onCredential, auto_select: false });
    const dark = document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme:dark)').matches);
    google.accounts.id.renderButton($('#gbtn'), { theme: dark ? 'filled_black' : 'outline', size: 'large', width: 300, text: 'signin_with', locale: getLang() });
    gsiDone = true;
    $('#loginErr').textContent = '';
  } catch (e) { $('#loginErr').textContent = t('No connection. Try again.'); }
}
async function onCredential(resp) {
  $('#loginErr').textContent = '';
  try {
    const r = await api.call('login', { idToken: resp.credential });
    if (r.error) { $('#loginErr').textContent = t(r.error); return; }
    setSession(r); showApp();
  } catch (e) { $('#loginErr').textContent = t('No connection. Try again.'); }
}

addEventListener('DOMContentLoaded', () => {
  translateStatic();
  document.querySelectorAll('[data-lang]').forEach(b => b.addEventListener('click', () => { applyLang(b.dataset.lang); gsiDone = false; $('#gbtn').textContent = ''; if (!$('#login').hidden) initSignIn(); }));
  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    if (!api.isDemo()) return;
    const r = await api.call('login', {}); setSession(r); showApp();
  });
  subscribe(w => { if (w === 'logout') { gsiDone = false; $('#gbtn').textContent = ''; showLogin(); } });
  if (restore()) showApp(); else showLogin();
  startPolling();
  if ('serviceWorker' in navigator && !api.isDemo()) navigator.serviceWorker.register('sw.js').catch(() => { /* optional */ });
});
