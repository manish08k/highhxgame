import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
const day=()=>new Date().toISOString().slice(0,10);
const DAILY=[{field:'matches',name:'Daily deployments',target:3,reward:100},{field:'kills',name:'Daily eliminations',target:5,reward:100},{field:'wins',name:'Daily victory',target:1,reward:150}];
const NAME_RE = /^[A-Za-z0-9_-]{3,16}$/;

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// Accounts: register/login (scrypt), signed 30-day tokens, per-user stats (batched writes).
export class Accounts {
  constructor(store, secret) {
    this.store = store;
    this.secret = secret || crypto.randomBytes(32).toString('hex'); // set AUTH_SECRET so logins survive restarts
    this.pending = new Map();
    this.attempts = new Map();
    this.flushing = false;
    this.writeTail=Promise.resolve();
    this.timer = setInterval(() => this.flush(), 5000);
    this.timer.unref?.();
  }

  rateLimit(ip) {
    const now = Date.now();
    const a = (this.attempts.get(ip) || []).filter((t) => now - t < 60000);
    if (a.length >= 10) return false;
    a.push(now);
    this.attempts.set(ip, a);
    return true;
  }

  validate(name, pw) {
    if (typeof name !== 'string' || !NAME_RE.test(name)) throw new HttpError(400, 'Username: 3-16 letters, numbers, _ or -');
    if (typeof pw !== 'string' || pw.length < 6 || pw.length > 64) throw new HttpError(400, 'Password must be 6-64 characters');
  }

  async register(name, pw) {
    this.validate(name, pw);
    const lower = name.toLowerCase();
    if (await this.store.get(lower)) throw new HttpError(409, 'Username already taken');
    const salt = crypto.randomBytes(16);
    const hash = await scrypt(pw, salt, 32);
    const user = {
      name, lower, salt: salt.toString('hex'), hash: hash.toString('hex'), createdAt: Date.now(),
      stats: { kills: 0, deaths: 0, headshots: 0, wins: 0, matches: 0 },
    };
    await this.store.put(user);
    return { token: this.sign(user.name), profile: this.profile(user) };
  }

  async login(name, pw) {
    this.validate(name, pw);
    const user = await this.store.get(String(name).toLowerCase());
    const bad = new HttpError(401, 'Wrong username or password');
    if (!user) throw bad;
    const hash = await scrypt(pw, Buffer.from(user.salt, 'hex'), 32);
    if (!crypto.timingSafeEqual(hash, Buffer.from(user.hash, 'hex'))) throw bad;
    return { token: this.sign(user.name), profile: this.profile(user) };
  }

  hmac(payload) { return crypto.createHmac('sha256', this.secret).update(payload).digest('base64url'); }
  sign(name) {
    const payload = Buffer.from(JSON.stringify({ u: name, e: Date.now() + 30 * 864e5 })).toString('base64url');
    return `${payload}.${this.hmac(payload)}`;
  }
  verify(token) {
    if (typeof token !== 'string') return null;
    const [p, s] = token.split('.');
    if (!p || !s) return null;
    const a = Buffer.from(s), b = Buffer.from(this.hmac(p));
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    try {
      const j = JSON.parse(Buffer.from(p, 'base64url').toString());
      return j.e > Date.now() ? String(j.u) : null;
    } catch (_) { return null; }
  }
  async userFromToken(token) {
    const name = this.verify(token);
    return name ? this.store.get(name.toLowerCase()) : null;
  }
  withWrite(fn){const p=this.writeTail.then(fn,fn);this.writeTail=p.catch(()=>{});return p;}
  profile(u) { const s=u.stats||{},xp=s.xp||0,rp=Math.max(0,s.rp||0);const level=1+Math.floor(xp/300),rank=['Recruit','Bronze','Silver','Gold','Platinum','Diamond','Vanguard'][Math.min(6,Math.floor(rp/120))];
    const daily=u.daily?.date===day()?u.daily:{date:day(),counts:{},claimed:[]};
    return { daily:DAILY.map(m=>({...m,value:daily.counts[m.field]||0,earned:daily.claimed.includes(m.field)})),dailyDate:daily.date,name:u.name,region:u.region||null,stats:s,level,rank,xp,rp,season:{name:'Vanguard · Season 1',xp:s.seasonXP||0,rewards:[{name:'Vanguard recruit emblem',xp:100},{name:'Vanguard Circuit weapon skin',xp:600},{name:'Season Vanguard outfit',xp:1500},{name:'Island Legend title',xp:3500}].map(t=>({...t,earned:(s.seasonXP||0)>=t.xp}))},social:u.social||{friends:[],incoming:[],outgoing:[],clan:null},missions:[{name:'First deployment',value:s.matches||0,target:1},{name:'Sharpshooter',value:s.headshots||0,target:10},{name:'Survivor',value:s.wins||0,target:3},{name:'Veteran',value:s.matches||0,target:20},{name:'Elite operator',value:s.kills||0,target:100}] };
  }
  async socialAction(user,action,name,extra){
    const clean=String(name||'').trim();return this.withWrite(async()=>{
      const u=await this.store.get(user.lower);if(!u)throw new HttpError(401,'Not signed in');
      const social=x=>x.social||(x.social={friends:[],incoming:[],outgoing:[],clan:null});const a=social(u),lower=clean.toLowerCase();
      const add=(list,key)=>{if(!list.includes(key)){if(list.length>=100)throw new HttpError(400,'Social list full');list.push(key);}};
      const remove=(list,key)=>{const i=list.indexOf(key);if(i>=0)list.splice(i,1);};
      if(action==='clanCreate'){if(!/^[A-Za-z0-9 _-]{3,24}$/.test(clean))throw new HttpError(400,'Clan name: 3–24 letters, spaces or numbers');a.clan={founder:u.lower,name:clean};}
      else if(action==='clanLeave'){a.clan=null;}
      else{
        if(!NAME_RE.test(clean)||lower===u.lower)throw new HttpError(400,'Enter another player username');const q=await this.store.get(lower);if(!q)throw new HttpError(404,'Player not found');const b=social(q);
        if(action==='clanJoin'){if(!b.clan||b.clan.founder!==q.lower)throw new HttpError(400,'That player does not own a clan');a.clan={...b.clan};}
        else {
          if(action==='friendRequest'){if(a.friends.includes(lower)||a.outgoing.includes(lower))return this.profile(u);if(a.incoming.includes(lower))throw new HttpError(400,'Accept their request instead');add(a.outgoing,lower);add(b.incoming,u.lower);}
          else if(action==='friendAccept'){if(!a.incoming.includes(lower)||!b.outgoing.includes(u.lower))throw new HttpError(400,'No pending request');remove(a.incoming,lower);remove(b.outgoing,u.lower);add(a.friends,lower);add(b.friends,u.lower);}
          else if(action==='message'||action==='invite'){
            if(!a.friends.includes(lower)||!b.friends.includes(u.lower))throw new HttpError(403,'Friends only');
            const value=typeof extra==='string'?extra.trim():'';
            if(action==='invite'&&!/^[A-Z0-9]{5}$/.test(value.toUpperCase()))throw new HttpError(400,'Enter a current five-character room code');
            if(action==='message'&&(!value||value.length>160))throw new HttpError(400,'Message must contain 1–160 characters');
            const entry={from:u.name,to:q.name,kind:action,text:action==='invite'?value.toUpperCase():value,t:Date.now()};
            for(const x of [a,b]){x.mail||=[];x.mail.push(entry);x.mail=x.mail.slice(-40);}
          }
          else if(action==='friendRemove'){remove(a.friends,lower);remove(b.friends,u.lower);remove(a.outgoing,lower);remove(b.incoming,u.lower);remove(a.incoming,lower);remove(b.outgoing,u.lower);}
          else throw new HttpError(400,'Invalid action');
          await this.store.put(q);
        }
      }
      await this.store.put(u);return this.profile(u);
    });
  }
  async isRegistered(lower) { return !!(await this.store.get(lower)); }

  // ---- stats (batched) ----
  bump(lower, field, n = 1) {
    const p = this.pending.get(lower) || {};
    p[field] = (p[field] || 0) + n;
    if(DAILY.some(m=>m.field===field)){const k='daily:'+day()+':'+field;p[k]=(p[k]||0)+n;}
    this.pending.set(lower, p);
  }
  async flush() {
    if (this.flushing || !this.pending.size) return;
    this.flushing = true;
    const entries = [...this.pending];
    this.pending.clear();
    try {
      for (const [lower, delta] of entries) {
        try {
          await this.withWrite(async()=>{const u=await this.store.get(lower);if(!u)return;for(const [k,v] of Object.entries(delta))if(!k.startsWith('daily:'))u.stats[k]=Math.max(0,(u.stats[k]||0)+v);
          const today=day();if(u.daily?.date!==today)u.daily={date:today,counts:{},claimed:[]};
          for(const m of DAILY){const n=delta['daily:'+today+':'+m.field]||0;u.daily.counts[m.field]=(u.daily.counts[m.field]||0)+n;if(u.daily.counts[m.field]>=m.target&&!u.daily.claimed.includes(m.field)){u.daily.claimed.push(m.field);u.stats.xp=(u.stats.xp||0)+m.reward;u.stats.seasonXP=(u.stats.seasonXP||0)+m.reward;}}
          await this.store.put(u);});
        } catch (e) {
          console.error('[accounts] stats save failed:', e.message);
          const p=this.pending.get(lower)||{};for(const [k,v] of Object.entries(delta))p[k]=(p[k]||0)+v;this.pending.set(lower,p); // retry next flush
        }
      }
    } finally { this.flushing = false; }
  }
  async setRegion(user,region){
    if(!['asia','europe','africa','americas','oceania'].includes(region))throw new HttpError(400,'Choose a region');
    return this.withWrite(async()=>{const u=await this.store.get(user.lower);if(!u)throw new HttpError(401,'Not signed in');if(u.region!==region){await this.store.removeRegion?.(u.lower,u.region);u.region=region;await this.store.put(u);}return this.profile(u);});
  }
  async leaderboard(n = 10,region) {
    if(region&&!['asia','europe','africa','americas','oceania'].includes(region))throw new HttpError(400,'Invalid region');
    const users = await this.store.top(n,region);
    return users.map((u) => ({ name: u.name, ...u.stats }));
  }
  async close() {
    clearInterval(this.timer);
    await this.flush();
    await this.store.flush?.();
  }
}
