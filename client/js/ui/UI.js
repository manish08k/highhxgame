const $ = (id) => document.getElementById(id);
const fmtTime = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// All DOM updates live here. Player names are always inserted with textContent (no HTML injection).
import { VOICE_LINES } from '../../shared/chat.js';
import { MAPS } from '../../shared/maps.js';

export class UI {
  constructor() {
    this.cache = {};
    this.deathTimer = null;
    this.goTimer = null;
    this.noticeTimer = null;
  }
  _text(id, v) {
    if (this.cache[id] === v) return;
    this.cache[id] = v;
    $(id).textContent = v;
  }

  // ---- menus ----
  screen(name) { for (const id of ['menu', 'lobby']) $(id).classList.toggle('active', id === name); }
  setOnline(n) { this._text('onlineCount', String(n)); }
  setConn(ok, msg) {
    const el = $('connStatus');
    el.textContent = ok ? 'SERVER ONLINE' : 'WAKING UP SERVER… (can take up to 1 min, keep this page open)';
    el.className = ok ? 'ok' : 'bad';
    $('createBtn').disabled = !ok;
    $('joinRoomBtn').disabled = !ok;
    $('quickDeploy').disabled=!ok;$('practiceNav').disabled=!ok;
  }
  setTeamScore(tk, on) {
    $('teamScore').classList.toggle('hidden', !on);
    if (on) { this._text('tsR', String(tk[0])); this._text('tsB', String(tk[1])); }
  }
  setLobby(info) {
    this._text('lobbyMode', ({ranked:'RANKED BR',clash:'CLASH ARENA',gun:'GUN GAME',sniper:'SNIPER ARENA',ctf:'CAPTURE THE FLAG',zombie:'ZOMBIE SURVIVAL',training:'TRAINING GROUND',tournament:'CUSTOM TOURNAMENT'}[info.variant]|| (info.mode === 'br' ? 'BATTLE ROYALE' : info.mode === 'tdm' ? 'TEAM DEATHMATCH' : 'FREE-FOR-ALL')));
    $('teamPick').classList.toggle('hidden', info.mode !== 'tdm');
    if (info.mapName) {
      const size = info.mode === 'tdm' ? ` (${info.max / 2}v${info.max / 2})` : '';
      this._text('lobbyRules', `${info.mapName.toUpperCase()} · ${info.max} PLAYERS${size} · ${info.mode==='br'?(info.squad>1?'LAST SQUAD':'LAST SURVIVOR'):'FIRST TO '+info.killLimit} · ${info.timeMin} MIN${info.bots ? ` · ${info.bots} BOTS` : ''}`);
    }
    this._text('lobbyCount', String(info.count));
    this._text('lobbyMax', String(info.max));
    this._text('lobbyObjective',info.mode==='br'?'OBJECTIVE':'KILL LIMIT');
    this._text('lobbyKillLimit', info.mode==='br'?'SURVIVE':String(info.killLimit));
    this._text('lobbyState', info.state === 'playing' ? `LIVE · ${fmtTime(info.tl)} LEFT` : info.state==='warmup'?'DEPLOYMENT':'INTERMISSION');
    const key = JSON.stringify(info.names);
    if (this.cache.roster === key) return;
    this.cache.roster = key;
    const ul = $('lobbyRoster');
    ul.textContent = '';
    if (!info.names.length) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = 'No players yet — be the first to deploy';
      ul.appendChild(li);
    }
    for (const p of info.names) {
      const li = document.createElement('li');
      if (p.t >= 0) li.className = `t${p.t}`;
      const a = document.createElement('span'); a.textContent = p.n;
      const b = document.createElement('span'); b.textContent = `${p.k} K`;
      li.append(a, b);
      ul.appendChild(li);
    }
  }
  setRoom(code) { this._text('roomCode', code); }
  lobbyError(msg) { $('lobbyErr').textContent = msg || ''; }

  // ---- HUD ----
  hud(v) { $('hud').classList.toggle('hidden', !v); }
  setHealth(hp) {
    this._text('hpText', String(hp));
    const f = $('hpFill');
    f.style.width = `${hp}%`;
    f.className = hp > 50 ? '' : hp > 25 ? 'mid' : 'low';
  }
  setAmmo(a, mag, reloading) {
    this._text('ammoCur', String(a));
    this._text('ammoMag', String(mag));
    if (this.cache.rl !== reloading) { this.cache.rl = reloading; document.querySelector('.ammo').classList.toggle('rl', reloading); }
  }
  setTimer(ms) {
    this._text('timer', fmtTime(ms));
    $('timerWrap').classList.toggle('low', ms < 30000);
  }
  setKillLimit(n) { this._text('limitInfo', `FIRST TO ${n}`); }
  setBR(on) {document.body.classList.toggle('br-mode',on);$('brStatus').classList.toggle('hidden',!on);$('brMapBtn').classList.toggle('hidden',!on);this._text('secondaryStat',on?'ALIVE':'DEATHS');if(on)this._text('limitInfo','LAST SURVIVOR');}
  updateBR({alive,zone,phase,armor,drop,plane,location,heading,outside}){if(alive!==undefined)this._text('dCount',String(alive));if(zone)this._text('brZone',phase==='warmup'?'PREPARING DEPLOYMENT':zone[6]===1?'ZONE CLOSES IN '+fmtTime(zone[7]):zone[6]===2?'ZONE SHRINKING · '+fmtTime(zone[7]):'FINAL CIRCLE');this._text('brArmor','ARMOR '+Math.ceil(armor||0));this._text('brDrop',plane?'SPACE · JUMP FROM AIRCRAFT':drop?'PARACHUTING · WASD TO STEER':'');if(location)this._text('brLocation',location.toUpperCase());if(Number.isFinite(heading)){heading=((Math.round(heading)%360)+360)%360;this._text('brCompass', ['N','NE','E','SE','S','SW','W','NW'][Math.round(heading/45)%8]+' · '+String(heading).padStart(3,'0')+'°');}$('brWarning').classList.toggle('hidden',!outside);}
  setCrosshair(gap) {
    if (this.cache.gap === gap) return;
    this.cache.gap = gap;
    $('crosshair').style.setProperty('--gap', `${gap}px`);
  }
  setProtection(on) { if (this.cache.pr !== on) { this.cache.pr = on; $('protect').classList.toggle('on', on); } }
  setNet(text) { this._text('netinfo', text); }
  setScores(list, meId) {
    const me = list.find((p) => p.id === meId);
    this._text('kCount', String(me ? me.k : 0));
    if(!document.body.classList.contains('br-mode'))this._text('dCount', String(me ? me.d : 0));
    this._board($('sbBody'), list, meId);
  }
  _board(tbody, list, meId) {
    tbody.textContent = '';
    list.forEach((p, i) => {
      const tr = document.createElement('tr');
      tr.className = (p.t >= 0 ? `t${p.t} ` : '') + (p.id === meId ? 'me' : '');
      for (const v of [String(i + 1), p.n, String(p.k), String(p.d)]) {
        const td = document.createElement('td');
        td.textContent = v;
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    });
  }
  showScoreboard(v) { $('scoreboard').classList.toggle('hidden', !v); }

  addKill(k, meId) {
    const feed = $('killfeed');
    const div = document.createElement('div');
    div.className = 'feed' + (k.k === meId ? ' me' : k.v === meId ? ' dead' : '');
    const a = document.createElement('span'); a.textContent = k.kn; if (k.kt >= 0) a.className = `t${k.kt}`;
    const w = document.createElement('span'); w.className = 'w'; w.textContent = `[${k.w}]`;
    const v = document.createElement('span'); v.textContent = k.vn; if (k.vt >= 0) v.className = `t${k.vt}`;
    div.append(a, w, v);
    if (k.hs) { const h = document.createElement('span'); h.className = 'hs'; h.textContent = '☠ HEADSHOT'; div.appendChild(h); }
    this._feed(feed, div);
  }
  feedInfo(text) {
    const div = document.createElement('div');
    div.className = 'feed info';
    div.textContent = text;
    this._feed($('killfeed'), div);
  }
  _feed(feed, div) {
    feed.appendChild(div);
    while (feed.children.length > 6) feed.removeChild(feed.firstChild);
    setTimeout(() => { div.style.opacity = '0'; setTimeout(() => div.remove(), 500); }, 5000);
  }
  notice(text, cls = '') {
    const n = $('notice');
    n.textContent = text;
    n.className = '';
    void n.offsetWidth; // restart animation
    n.className = `show ${cls}`;
  }
  hitMarker(kind) {
    const h = $('hitmarker');
    h.className = `show ${kind}`;
    clearTimeout(this._hm);
    this._hm = setTimeout(() => { h.className = ''; }, 120);
  }
  damageFlash() {
    const o = $('dmgOverlay');
    o.style.transition = 'none'; o.style.opacity = '1';
    requestAnimationFrame(() => requestAnimationFrame(() => { o.style.transition = 'opacity .6s'; o.style.opacity = '0'; }));
  }
  damageDir(deg) {
    const d = $('dmgDir');
    d.style.transition = 'none';
    d.style.transform = `rotate(${deg}deg)`;
    d.style.opacity = '1';
    requestAnimationFrame(() => requestAnimationFrame(() => { d.style.transition = 'opacity .6s'; d.style.opacity = '0'; }));
  }

  // ---- overlays ----
  showDeath(by, ms) {
    $('deathBy').textContent = by;
    $('deathRespawn').classList.toggle('hidden',ms===0);
    $('death').classList.remove('hidden');
    const end = performance.now() + ms;
    clearInterval(this.deathTimer);
    const tick = () => { $('deathCount').textContent = String(Math.max(0, Math.ceil((end - performance.now()) / 1000))); };
    tick();
    this.deathTimer = setInterval(tick, 100);
  }
  hideDeath() { clearInterval(this.deathTimer); $('death').classList.add('hidden'); }
  showPause(show, title = 'PAUSED') {
    $('pauseTitle').textContent = title;
    $('resumeBtn').textContent = title === 'PAUSED' ? 'RESUME' : 'DEPLOY';
    $('pause').classList.toggle('hidden', !show);
  }
  setNades(n) { this._text('nades', `G  ×${n}`); }
  setSpec(name, on) {
    const el = $('specLabel');
    el.classList.toggle('hidden', !on);
    if (on) el.textContent = `${document.body.classList.contains('br-mode')?'SPECTATING':'KILL CAM'} · ${name} · ◀ ▶ or click to switch`;
  }
  setVotes(tally) {
    document.querySelectorAll('#voteRow [data-map]').forEach((b) => { b.querySelector('i').textContent = String(tally[b.dataset.map] || 0); });
  }
  showGameOver(m, meId, onVote) {
    const row = $('voteRow');
    row.textContent = '';
    for (const id of m.maps || []) {
      const b = document.createElement('button');
      b.className = 'btn';
      b.dataset.map = id;
      b.append(`VOTE ${MAPS[id].name.toUpperCase()} (`, document.createElement('i'), ')');
      b.querySelector('i').textContent = '0';
      b.onclick = () => { row.querySelectorAll('.btn').forEach((x) => x.classList.toggle('on', x === b)); onVote(id); };
      row.appendChild(b);
    }
    this._text('goTitle',m.mode==='br'?(m.w?.id===meId?'VICTORY — LAST SURVIVOR':'BATTLE ROYALE COMPLETE'):'MATCH OVER');
    $('goWinner').textContent = m.w ? `${m.w.n} (${m.w.k} kills)` : '—';
    this._board($('goBody'), m.board, meId);
    $('gameover').classList.remove('hidden');
    $('goCount').parentElement.classList.toggle('hidden',!!m.tournament);
    const end = performance.now() + m.restartIn;
    clearInterval(this.goTimer);
    const tick = () => { $('goCount').textContent = String(Math.max(0, Math.ceil((end - performance.now()) / 1000))); };
    tick();
    if(!m.tournament)this.goTimer = setInterval(tick, 200);
  }
  hideGameOver() { clearInterval(this.goTimer); $('gameover').classList.add('hidden'); }
  showDisconnected(msg = '') { $('disconnectMsg').textContent = msg; $('disconnect').classList.remove('hidden'); }
  hideDisconnected() { $('disconnect').classList.add('hidden'); }
  setScope(on) { if (this.cache.scope !== on) { this.cache.scope = on; $('scope').classList.toggle('on', on); document.body.classList.toggle('scoped', on); } }
  addChat(m) {
    const log = $('chatLog');
    const d = document.createElement('div');
    d.className = `msg${m.sys ? ' sys' : ''}${m.tm ? ' tm' : ''}${m.v ? ' v' : ''}${m.t >= 0 ? ` t${m.t}` : ''}`;
    const n = document.createElement('b'); n.textContent = (m.tm ? '[TEAM] ' : '') + m.n + (m.v ? ' 🔊' : '') + ':';
    const t = document.createElement('span'); t.textContent = m.m;
    d.append(n, t);
    log.appendChild(d);
    while (log.children.length > 7) log.removeChild(log.firstChild);
    setTimeout(() => { d.style.opacity = '0'; setTimeout(() => d.remove(), 600); }, 9000);
  }
  openChat(teamOnly, onSend, onCancel) {
    const box = $('chatBox'), inp = $('chatInput');
    $('chatLabel').textContent = teamOnly ? 'TEAM' : 'ALL';
    inp.value = '';
    box.classList.remove('hidden');
    const done = () => { box.classList.add('hidden'); inp.onkeydown = null; inp.blur(); };
    inp.onkeydown = (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { const v = inp.value; done(); onSend(v); }
      else if (e.key === 'Escape') { done(); onCancel(); }
    };
    setTimeout(() => inp.focus(), 30);
  }
  showQuick(on) {
    const q = $('quick');
    if (on) {
      q.textContent = '';
      const h = document.createElement('small'); h.textContent = 'QUICK MESSAGE — press a number (B to close)';
      q.appendChild(h);
      VOICE_LINES.forEach((l, i) => {
        const r = document.createElement('div');
        const k = document.createElement('b'); k.textContent = String(i + 1);
        r.append(k, document.createTextNode(l));
        q.appendChild(r);
      });
    }
    q.classList.toggle('hidden', !on);
  }
  showAccount(profile) {
    $('acctOut').classList.toggle('hidden', !!profile);
    $('acctIn').classList.toggle('hidden', !profile);
    if (!profile) return;
    $('acctName').textContent = profile.name;
    const s = profile.stats;
    const kd = s.deaths ? (s.kills / s.deaths).toFixed(2) : String(s.kills);
    const el = $('acctStats');
    el.textContent = '';
    for (const [label, v] of [['KILLS', s.kills], ['DEATHS', s.deaths], ['K/D', kd], ['WINS', s.wins], ['MATCHES', s.matches], ['HEADSHOTS', s.headshots], ['LEVEL',profile.level||1], ['XP',profile.xp||0], ['RANK',profile.rank||'Recruit']]) {
      const sp = document.createElement('span');
      const b = document.createElement('b'); b.textContent = String(v);
      sp.append(`${label} `, b);
      el.appendChild(sp);
    }
  }
  acctMsg(text, good = false) { const m = $('acctMsg'); m.textContent = text || ''; m.className = good ? 'ok' : ''; }
  showLeaderboard(list) {
    const tb = $('lbBody');
    tb.textContent = '';
    list.forEach((u, i) => {
      const tr = document.createElement('tr');
      const kd = u.deaths ? (u.kills / u.deaths).toFixed(2) : String(u.kills);
      for (const v of [String(i + 1), u.name, String(u.kills), String(u.deaths), kd, String(u.wins)]) {
        const td = document.createElement('td'); td.textContent = v; tr.appendChild(td);
      }
      tb.appendChild(tr);
    });
    if (!list.length) { const tr = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = 6; td.textContent = 'No ranked players yet'; tr.appendChild(td); tb.appendChild(tr); }
    $('lbOverlay').classList.remove('hidden');
  }
  hideLeaderboard() { $('lbOverlay').classList.add('hidden'); }
  setWeapons(list, cur, onPick) {
    const key = JSON.stringify([list, cur]);
    if (this.cache.wb === key) return;
    this.cache.wb = key;
    const el = $('weapons');
    el.textContent = '';
    list.forEach((w, i) => {
      const d = document.createElement('div');
      d.className = 'slot' + (w.id === cur ? ' on' : '')+(w.locked?' locked':'');
      const k = document.createElement('i'); k.textContent = String(i + 1);
      const n = document.createElement('b'); n.textContent = w.tag;
      const a = document.createElement('span'); a.textContent = w.locked?'LOOT':String(w.ammo);
      d.append(k, n, a);
      if (onPick) d.onclick = () => onPick(w.id);
      el.appendChild(d);
    });
  }
}
