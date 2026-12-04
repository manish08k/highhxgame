import { Network } from './net/Network.js';
import { UI } from './ui/UI.js';
import { AudioManager } from './audio/AudioManager.js';
import { Game } from './core/Game.js';

const ui = new UI();
const audio = new AudioManager();
const net = new Network();
const $ = (id) => document.getElementById(id);

$('username').value = localStorage.getItem('hx_name') || '';
const pre = (new URLSearchParams(location.search).get('room') || '').toUpperCase().slice(0, 5);
if (pre) $('codeInput').value = pre;
ui.setConn(net.connected);

net.on('connect', () => ui.setConn(true));
net.on('disconnect', () => { if (!net.joined) ui.setConn(false); });
net.on('connect_error', () => ui.setConn(false));
net.on('online', (n) => ui.setOnline(n));
net.on('lobby', (info) => ui.setLobby(info));

function validName() {
  const n = $('username').value.trim();
  if (n.length < 2) { $('username').focus(); $('username').style.borderColor = '#e5484d'; return null; }
  $('username').style.borderColor = '';
  localStorage.setItem('hx_name', n);
  return n;
}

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

$('createBtn').onclick = async () => {
  if (!validName()) return;
  audio.init();
  $('createBtn').disabled = true;
  try { enterLobby(await net.createRoom($('modeSelect').value)); }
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
    const res = await net.join(name, team);
    ui.screen(null);
    new Game({ net, ui, audio }).start(res);
  } catch (err) {
    ui.lobbyError(err.message);
    $('joinBtn').disabled = false;
  }
};
