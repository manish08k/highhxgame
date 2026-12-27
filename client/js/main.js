import { Network } from './net/Network.js';
import { UI } from './ui/UI.js';
import { AudioManager } from './audio/AudioManager.js';
import { Game } from './core/Game.js';
import { SERVER_URL } from './config.js';
import { LobbyStage } from './ui/LobbyStage.js';
import { getMap } from '../shared/maps.js';
import { IslandMap } from './ui/IslandMap.js';
import { Locker } from './ui/Locker.js';
import { normalizeCosmetics } from '../shared/cosmetics.js';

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
  profile = p; locker.seasonXP=p?.season?.xp||0;
  ui.showAccount(p);
  const u = $('username');
  u.readOnly = !!p;
  if (p) u.value = p.name;
  $('profileNav').textContent=p?p.name.toUpperCase():'PROFILE';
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
  try { ui.showLeaderboard((await api('/api/leaderboard'+($('lbRegion').value?'?region='+encodeURIComponent($('lbRegion').value):''))).top); }
  catch (e) { ui.acctMsg(e.message);$('hqMessage').textContent=e.message; }
}
$('lbRegion').onchange=showTop;$('lbSetRegion').onclick=async()=>{if(!token||!$('lbRegion').value){$('hqMessage').textContent='Sign in and select a region first';return;}try{setProfile((await api('/api/region','POST',{region:$('lbRegion').value},token)).profile);await showTop();}catch(e){$('hqMessage').textContent=e.message;}};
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
  const params=new URLSearchParams(location.search);params.set('room',r.code);history.replaceState(null,'','?'+params.toString());
  ui.screen('lobby');
  stage.show('lobbyStageHost');
}

function syncMode() {
  const mode=$('modeSelect').value,br=['br','ranked'].includes(mode);
  $('optMap').value=br?'island':'yard';
  $('optSquad').disabled=!br; $('optMap').disabled=br;$('optKills').disabled=br;$('optTime').disabled=br;
  $('optPlayers').value=br?'50':mode==='clash'?'8':mode==='zombie'?'12':'16';$('optBots').value=br?'49':mode==='clash'?'7':mode==='zombie'?'8':mode==='training'?'4':['gun','sniper','ctf','tournament'].includes(mode)?'7':'0';
  $('optMap').querySelector('[value=island]').disabled=!br;
  for(const o of $('optPlayers').options)if(Number(o.value)>16)o.disabled=!br;
  for(const o of $('optBots').options)if(Number(o.value)>8)o.disabled=!br;
  updateModeCard();

}
function updateModeCard(){
  const mode=$('modeSelect').value,map=getMap($('optMap').value);
  $('modeCardMap').textContent=$('optMap').value==='random'?'ROTATING MAPS':map.name.toUpperCase();
  $('modeDescription').textContent=['br','ranked'].includes(mode)?(['Solo','Duo','Squad'][[1,2,4].indexOf(Number($('optSquad').value))]||'Solo')+' · '+$('optPlayers').value+' combatants':mode==='tdm'?'Team combat · '+$('optPlayers').value+' players':({clash:'First to 4 rounds',gun:'8 weapon tiers',sniper:'Precision-only',ctf:'Capture 3 flags',zombie:'Survive 3 waves',training:'Practice with bots',tournament:'Three-match points series'}[mode]||'Free-for-all')+' · '+$('optPlayers').value+' players';
  const canvas=$('modeCanvas'),g=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  if(map.big){
    const art=new IslandMap(canvas,map).base;
    g.fillStyle='#1e4c60';g.fillRect(0,0,w,h);
    g.drawImage(art,(w-h)/2,0,h,h);
    $('modeDescription').textContent+=' · '+map.houses.length+' buildings';

  }else{
    g.fillStyle='#35464b';g.fillRect(0,0,w,h);g.fillStyle='#aaa68f';
    for(const b of map.colliders)g.fillRect((b.minX/map.half+1)*w/2,(b.minZ/map.half+1)*h/2,Math.max(1,(b.maxX-b.minX)*w/(map.half*2)),Math.max(1,(b.maxZ-b.minZ)*h/(map.half*2)));
  }
}
$('modeSelect').addEventListener('change',syncMode);
$('optSquad').onchange=updateModeCard;$('optMap').onchange=updateModeCard;$('optPlayers').onchange=updateModeCard;
syncMode();

function roomOptions() {
  const o = { squad:$('optSquad').value, mode: $('modeSelect').value, map: $('optMap').value, maxPlayers: $('optPlayers').value, timeMin: $('optTime').value, bots: $('optBots').value };
  if ($('optKills').value) o.killLimit = $('optKills').value; // blank = default for the mode
  return o;
}

// ---------------- cosmetic locker ----------------
let skin=normalizeCosmetics();
try{skin=normalizeCosmetics(JSON.parse(localStorage.getItem('hx_skin')||'{}'));}catch(_){}
const stage=new LobbyStage(skin);
const locker=new Locker(skin,s=>{skin=s;localStorage.setItem('hx_skin',JSON.stringify(s));stage.setSkin(s);});
stage.show('menuStageHost');
$('menuLocker').onclick=()=>locker.open('outfit');
$('lobbyLocker').onclick=()=>locker.open('outfit');
$('armoryNav').onclick=()=>locker.open('guns');
$('playNav').onclick=()=>$('hqPlayPanel').scrollIntoView({block:'nearest',behavior:'smooth'});
$('profileNav').onclick=()=>$('hqAccount').classList.remove('hidden');
$('settingsNav').onclick=()=>$('hqSettings').classList.remove('hidden');
$('leaderNav').onclick=showTop;
function socialView(){const e=$('socialContent');e.replaceChildren();if(!profile){e.textContent='Sign in through Profile to use friends and clans.';return;}const s=profile.social||{};for(const [label,value] of [['Friends',s.friends],['Requests received',s.incoming],['Requests sent',s.outgoing],['Clan',s.clan?[s.clan.name+' · '+s.clan.founder]:[]]]){const p=document.createElement('p');p.textContent=label+': '+(value?.join(', ')||'None');e.append(p);}
  const mail=document.createElement('div');mail.className='social-mail';for(const m of (s.mail||[]).slice().reverse()){const line=document.createElement('p');line.textContent=m.from+' → '+m.to+' · '+(m.kind==='invite'?'Room invite: ': '')+m.text;mail.append(line);
    if(m.kind==='invite'&&m.to===profile.name){const b=document.createElement('button');b.className='btn ghost';b.textContent='Join '+m.text;b.onclick=()=>{$('codeInput').value=m.text;$('hqSocial').classList.add('hidden');joinByCode();};mail.append(b);}
  }if(mail.children.length)e.append(mail);
}
function missionView(){const e=$('missionContent');e.replaceChildren();if(!profile){e.textContent='Sign in to save your XP, rank and achievements.';return;}const head=document.createElement('h3');head.textContent='Level '+profile.level+' · '+profile.rank+' · '+profile.xp+' XP';e.append(head);if(profile.season){const h=document.createElement('h3');h.textContent=profile.season.name+' · FREE PASS';e.append(h);for(const tier of profile.season.rewards){const p=document.createElement('p');p.textContent=tier.name+' · '+tier.xp+' XP · '+(tier.earned?'UNLOCKED':'LOCKED');e.append(p);}}for(const m of [...(profile.daily||[]),...(profile.missions||[])]){const row=document.createElement('div');row.className='mission-row';const label=document.createElement('span');label.textContent=m.name+' · '+Math.min(m.value,m.target)+' / '+m.target+(m.value>=m.target?' · COMPLETE'+(m.reward?' · +'+m.reward+' XP':''):m.reward?' · '+m.reward+' XP':'');const bar=document.createElement('progress');bar.max=m.target;bar.value=m.value;row.append(label,bar);e.append(row);}}
async function refreshProfile(){if(token)try{setProfile((await api('/api/me','GET',null,token)).profile);}catch(_){}}
$('socialNav').onclick=async()=>{$('hqSocial').classList.remove('hidden');socialView();await refreshProfile();socialView();};
$('missionNav').onclick=async()=>{$('hqMissions').classList.remove('hidden');missionView();await refreshProfile();missionView();};
$('shopNav').onclick=()=>locker.open('outfit');
$('socialAction').onchange=()=>{$('socialExtra').hidden=!['message','invite'].includes($('socialAction').value);};
$('socialApply').onclick=async()=>{const msg=$('socialStatus');if(!token){msg.textContent='Sign in first';return;}try{const res=await api('/api/social','POST',{action:$('socialAction').value,name:$('socialName').value,extra:$('socialExtra').value},token);setProfile(res.profile);socialView();msg.textContent='Updated';}catch(e){msg.textContent=e.message;}};
for(const b of document.querySelectorAll('[data-close-hq]'))b.onclick=()=>$(b.dataset.closeHq).classList.add('hidden');
window.addEventListener('keydown',e=>{if(e.key==='Escape')for(const id of ['hqAccount','hqSettings','hqSocial','hqMissions'])$(id).classList.add('hidden');});
let presets=[];try{const raw=JSON.parse(localStorage.getItem('hx_presets')||'[]');if(Array.isArray(raw))presets=raw.slice(0,3);}catch(_){}
$('presetSave').onclick=()=>{const slot=Number($('presetSlot').value);presets[slot]=normalizeCosmetics(skin);localStorage.setItem('hx_presets',JSON.stringify(presets));$('presetStatus').textContent='Saved slot '+(slot+1);};
$('presetLoad').onclick=()=>{const slot=Number($('presetSlot').value);if(!presets[slot]){$('presetStatus').textContent='This slot is empty';return;}locker.skin=normalizeCosmetics(presets[slot]);locker.save();$('presetStatus').textContent='Loaded slot '+(slot+1);};
$('menuQuality').value=['low','balanced','high','ultra'].includes(localStorage.getItem('hx_quality'))?localStorage.getItem('hx_quality'):'high';
$('menuQuality').onchange=e=>localStorage.setItem('hx_quality',e.target.value);
$('menuView').value=localStorage.getItem('hx_view_br')==='fpp'?'fpp':'tpp';
$('menuView').onchange=e=>localStorage.setItem('hx_view_br',e.target.value);
$('menuPreset').onchange=e=>{const v={precision:.65,balanced:1,rapid:1.65}[e.target.value];if(v){$('menuSens').value=v;localStorage.setItem('hx_sens',v);}};$('menuHUD').value=localStorage.getItem('hx_hud')||'normal';$('menuHUD').onchange=e=>localStorage.setItem('hx_hud',e.target.value);
for(const [id,key,initial] of [['menuSens','hx_sens',1],['menuFov','hx_fov',75],['menuVol','hx_volume',.6]]){
  const el=$(id),v=localStorage.getItem(key);el.value=v===null?initial:v;
  el.oninput=()=>{localStorage.setItem(key,el.value);if(id==='menuVol')audio.setVolume(Number(el.value));};
}


let creating=false;
async function createRoom(quick=false,practice=false) {
  if(creating||!net.connected||!validName())return;
  creating=true;audio.init();$('hqMessage').textContent='';
  for(const id of ['createBtn','quickDeploy','practiceNav','joinRoomBtn'])$(id).disabled=true;
  try{
    if(practice){
      $('modeSelect').value='training';syncMode();
      $('optPlayers').value='4';$('optBots').value='3';$('optMap').value='yard';updateModeCard();
    }
    const options={...roomOptions(),token};team='auto';
    enterLobby(await (quick&&!practice?net.matchmake(options):net.createRoom(options)));
    if(quick||practice)await deploy();
  }catch(e){$('hqMessage').textContent=e.message;}
  finally{creating=false;for(const id of ['createBtn','quickDeploy','practiceNav','joinRoomBtn'])$(id).disabled=!net.connected;}
}
$('createBtn').onclick=()=>createRoom(false);
$('quickDeploy').onclick=()=>createRoom(true);
$('practiceNav').onclick=()=>createRoom(true,true);

async function joinByCode() {
  if (creating || !net.connected || !validName()) return;
  const code = $('codeInput').value.trim().toUpperCase();
  if (code.length !== 5) { $('codeInput').focus(); $('codeInput').style.borderColor = '#e5484d'; return; }
  $('codeInput').style.borderColor = '';
  audio.init();
  $('joinRoomBtn').disabled = true;
  try { enterLobby(await net.joinRoom(code)); }
  catch (e) { $('hqMessage').textContent=e.message; }
  $('joinRoomBtn').disabled = !net.connected;
}
$('joinRoomBtn').onclick = joinByCode;
$('codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') joinByCode(); });
$('username').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') ($('codeInput').value.trim().length === 5 ? joinByCode() : $('createBtn').click());
});

$('copyBtn').onclick = async () => {
  const invite = new URL(location.href);
  invite.searchParams.set('room',$('roomCode').textContent);
  const link=invite.href;
  try { await navigator.clipboard.writeText(link); $('copyBtn').textContent = 'COPIED!'; }
  catch (_) { window.prompt('Copy this invite link:', link); }
  setTimeout(() => { $('copyBtn').textContent = 'COPY INVITE LINK'; }, 1500);
};
$('backBtn').onclick = () => { net.leaveRoom(); const url=new URL(location.href);url.searchParams.delete('room');history.replaceState(null,'',url);ui.screen('menu');stage.show('menuStageHost'); };
$('menuFs').onclick = () => document.documentElement.requestFullscreen?.();

async function deploy() {
  const name = validName();
  if (!name) return;
  audio.init();
  $('joinBtn').disabled = true;
  try {
    const res = await net.join(name, team, token, skin);
    if(res.expansionRevision!==4||(res.mode==='br'&&res.mapRevision!==3)){net.leaveRoom();throw Error('Expansion update mismatch: deploy the updated backend before playing.');}
    stage.stop();ui.screen(null);
    new Game({ net, ui, audio }).start({...res,skin:res.skin||skin});
  } catch (err) {
    ui.screen('lobby');stage.show('lobbyStageHost');
    ui.lobbyError(err.message);
    $('joinBtn').disabled = false;
  }
}
$('joinBtn').onclick=deploy;
