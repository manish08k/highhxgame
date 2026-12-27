import { Network } from './net/Network.js';
import { UI } from './ui/UI.js';
import { AudioManager } from './audio/AudioManager.js';
import { Game } from './core/Game.js';
import { SERVER_URL, PLAYER_COLORS } from './config.js';

const ui = new UI();
const audio = new AudioManager();
const net = new Network();
const $ = (id) => document.getElementById(id);

// ---------------- accounts ----------------
let token = localStorage.getItem('hx_token') || null;
let profile = null;

async function api(path, method = 'GET', body, auth) {
  const r = await fetch(`${SERVER_URL}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || 'Request failed'); e.status = r.status; throw e; }
  return j;
}
function setProfile(p) {
  profile = p;
  ui.showAccount(p);
  const u = $('username');
  u.readOnly = !!p;
  if (p) u.value = p.name;
}
async function loadMe() {
  if (!token || profile) return;
  try { setProfile((await api('/api/me', 'GET', null, token)).profile); }
  catch (e) { if (e.status === 401) { token = null; localStorage.removeItem('hx_token'); } } // keep token on network errors
}
async function auth(kind) {
  const name = $('accUser').value.trim(), password = $('accPass').value;
  ui.acctMsg('');
  try {
    const j = await api(`/api/${kind}`, 'POST', { name, password });
    token = j.token;
    localStorage.setItem('hx_token', token);
    $('accPass').value = '';
    setProfile(j.profile);
    ui.acctMsg(kind === 'register' ? 'Account created!' : 'Welcome back!', true);
  } catch (e) { ui.acctMsg(e.message); }
}
async function showTop() {
  try { ui.showLeaderboard((await api('/api/leaderboard')).top); }
  catch (e) { ui.acctMsg(e.message); }
}
$('loginBtn').onclick = () => auth('login');
$('regBtn').onclick = () => auth('register');
$('accPass').addEventListener('keydown', (e) => { if (e.key === 'Enter') auth('login'); });
$('logoutBtn').onclick = () => { token = null; localStorage.removeItem('hx_token'); setProfile(null); $('username').value = ''; ui.acctMsg(''); };
$('lbBtn').onclick = showTop;
$('lbBtn0').onclick = showTop;
$('lbClose').onclick = () => ui.hideLeaderboard();

// ---------------- connection ----------------
$('username').value = localStorage.getItem('hx_name') || '';
const pre = (new URLSearchParams(location.search).get('room') || '').toUpperCase().slice(0, 5);
if (pre) $('codeInput').value = pre;
ui.setConn(net.connected);

net.on('connect', () => { ui.setConn(true); loadMe(); });
net.on('disconnect', () => { if (!net.joined) ui.setConn(false); });
net.on('connect_error', () => ui.setConn(false));
net.on('online', (n) => ui.setOnline(n));
net.on('lobby', (info) => ui.setLobby(info));
if (token) loadMe();

function validName() {
  if (profile) return profile.name; // signed-in players always use their account name
  const n = $('username').value.trim();
  if (n.length < 2) { $('username').focus(); $('username').style.borderColor = '#e5484d'; return null; }
  $('username').style.borderColor = '';
  localStorage.setItem('hx_name', n);
  return n;
}

// ---------------- rooms / lobby ----------------
let team = 'auto';
document.querySelectorAll('#teamPick [data-team]').forEach((b) => {
  b.onclick = () => {
    team = b.dataset.team;
    document.querySelectorAll('#teamPick [data-team]').forEach((x) => x.classList.toggle('on', x === b));
  };
});

function enterLobby(r) {
  ui.setRoom(r.code);
  ui.setLobby(r.info);
  ui.lobbyError('');
  history.replaceState(null, '', `?room=${r.code}`);
  ui.screen('lobby');
}

function syncMode() {
  const br=$('modeSelect').value==='br';
  $('optMap').value=br?'island':'yard';
  $('optMap').disabled=br;$('optKills').disabled=br;$('optTime').disabled=br;
  $('optPlayers').value=br?'50':'16';$('optBots').value=br?'49':'0';
  $('optMap').querySelector('[value=island]').disabled=!br;
  for(const o of $('optPlayers').options)if(Number(o.value)>16)o.disabled=!br;
  for(const o of $('optBots').options)if(Number(o.value)>8)o.disabled=!br;
}
$('modeSelect').addEventListener('change',syncMode);
syncMode();

function roomOptions() {
  const o = { mode: $('modeSelect').value, map: $('optMap').value, maxPlayers: $('optPlayers').value, timeMin: $('optTime').value, bots: $('optBots').value };
  if ($('optKills').value) o.killLimit = $('optKills').value; // blank = default for the mode
  return o;
}

// ---------------- look (colour + hat) ----------------
const HATS = ['HELMET', 'CAP', 'BEANIE', 'HOOD'];
let skin = { c: 0, h: 0 };
try { skin = { ...skin, ...JSON.parse(localStorage.getItem('hx_skin') || '{}') }; } catch (_) { /* ignore */ }
function buildSkinPicker() {
  const sw = $('swatches'), hats = $('hats');
  sw.textContent = ''; hats.textContent = '';
  PLAYER_COLORS.forEach((c, i) => {
    const el = document.createElement('i');
    el.style.background = `#${c.toString(16).padStart(6, '0')}`;
    el.className = i === skin.c ? 'on' : '';
    el.onclick = () => { skin.c = i; save(); };
    sw.appendChild(el);
  });
  HATS.forEach((n, i) => {
    const b = document.createElement('button');
    b.className = `btn ghost${i === skin.h ? ' on' : ''}`;
    b.textContent = n;
    b.onclick = () => { skin.h = i; save(); };
    hats.appendChild(b);
  });
  function save() { localStorage.setItem('hx_skin', JSON.stringify(skin)); buildSkinPicker(); }
}
buildSkinPicker();

$('createBtn').onclick = async () => {
  if (!validName()) return;
  audio.init();
  $('createBtn').disabled = true;
  try { enterLobby(await net.createRoom(roomOptions())); }
  catch (e) { alert(e.message); }
  $('createBtn').disabled = false;
};

async function joinByCode() {
  if (!validName()) return;
  const code = $('codeInput').value.trim().toUpperCase();
  if (code.length !== 5) { $('codeInput').focus(); $('codeInput').style.borderColor = '#e5484d'; return; }
  $('codeInput').style.borderColor = '';
  audio.init();
  $('joinRoomBtn').disabled = true;
  try { enterLobby(await net.joinRoom(code)); }
  catch (e) { alert(e.message); }
  $('joinRoomBtn').disabled = false;
}
$('joinRoomBtn').onclick = joinByCode;
$('codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') joinByCode(); });
$('username').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') ($('codeInput').value.trim().length === 5 ? joinByCode() : $('createBtn').click());
});

$('copyBtn').onclick = async () => {
  const link = `${location.origin}${location.pathname}?room=${$('roomCode').textContent}`;
  try { await navigator.clipboard.writeText(link); $('copyBtn').textContent = 'COPIED!'; }
  catch (_) { window.prompt('Copy this invite link:', link); }
  setTimeout(() => { $('copyBtn').textContent = 'COPY INVITE LINK'; }, 1500);
};
$('backBtn').onclick = () => { net.leaveRoom(); history.replaceState(null, '', location.pathname); ui.screen('menu'); };
$('menuFs').onclick = () => document.documentElement.requestFullscreen?.();

$('joinBtn').onclick = async () => {
  const name = validName();
  if (!name) return;
  audio.init();
  $('joinBtn').disabled = true;
  try {
    const res = await net.join(name, team, token, skin);
    if(res.mode==='br'&&res.mapRevision!==2){net.leaveRoom();throw Error('Island update mismatch: deploy the updated backend before playing.');}
    ui.screen(null);
    new Game({ net, ui, audio }).start(res);
  } catch (err) {
    ui.lobbyError(err.message);
    $('joinBtn').disabled = false;
  }
};
