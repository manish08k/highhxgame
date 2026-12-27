import fs from 'node:fs';
import path from 'node:path';

// Storage backends for accounts. Default: JSON file (fine locally; ephemeral on free hosting).
// Production: Upstash Redis over its REST API (free tier) -> set UPSTASH_REDIS_REST_URL / _TOKEN.

export class FileStore {
  constructor(dir) {
    this.file = path.join(dir, 'users.json');
    this.users = new Map();
    this.timer = null;
    try {
      fs.mkdirSync(dir, { recursive: true });
      const data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      for (const u of Object.values(data)) this.users.set(u.lower, u);
    } catch (_) { /* first run */ }
  }
  async get(lower) {
    const u = this.users.get(lower);
    return u ? structuredClone(u) : null;
  }
  async put(user) {
    this.users.set(user.lower, structuredClone(user));
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 300);
  }
  async top(n,region) {
    return [...this.users.values()].filter(u=>!region||u.region===region).sort((a, b) => b.stats.kills - a.stats.kills).slice(0, n).map((u) => structuredClone(u));
  }
  async flush() {
    clearTimeout(this.timer);
    try {
      const obj = Object.fromEntries(this.users);
      fs.writeFileSync(this.file + '.tmp', JSON.stringify(obj));
      fs.renameSync(this.file + '.tmp', this.file);
    } catch (e) { console.error('[store] save failed', e.message); }
  }
}

export class UpstashStore {
  constructor(url, token) {
    this.url = url.replace(/\/$/, '');
    this.token = token;
  }
  async cmd(args) {
    const r = await fetch(this.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    const j = await r.json();
    if (j.error) throw new Error(j.error);
    return j.result;
  }
  async get(lower) {
    const v = await this.cmd(['GET', `u:${lower}`]);
    return v ? JSON.parse(v) : null;
  }
  async put(user) {
    await this.cmd(['SET', `u:${user.lower}`, JSON.stringify(user)]);
    await this.cmd(['ZADD', 'lb:kills', String(user.stats.kills), user.lower]);
    if(user.region)await this.cmd(['ZADD','lb:region:'+user.region,String(user.stats.kills),user.lower]);
  }
  async top(n,region) {
    const names = (await this.cmd(['ZREVRANGE', region?'lb:region:'+region:'lb:kills', '0', String(n - 1)])) || [];
    const users = await Promise.all(names.map((l) => this.get(l)));
    return users.filter(u=>u&&(!region||u.region===region));
  }
  async removeRegion(lower,region){if(region)await this.cmd(['ZREM','lb:region:'+region,lower]);}
  async flush() { /* writes are immediate */ }
}

export function createStore(env = process.env) {
  if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
    console.log('[accounts] using Upstash Redis');
    return new UpstashStore(env.UPSTASH_REDIS_REST_URL, env.UPSTASH_REDIS_REST_TOKEN);
  }
  console.log('[accounts] using local file store (set UPSTASH_REDIS_REST_URL/TOKEN for persistence on free hosting)');
  return new FileStore(env.DATA_DIR || path.resolve('data'));
}
