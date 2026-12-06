import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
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
  profile(u) { return { name: u.name, stats: u.stats }; }
  async isRegistered(lower) { return !!(await this.store.get(lower)); }

  // ---- stats (batched) ----
  bump(lower, field, n = 1) {
    const p = this.pending.get(lower) || {};
    p[field] = (p[field] || 0) + n;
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
          const u = await this.store.get(lower);
          if (!u) continue;
          for (const [k, v] of Object.entries(delta)) u.stats[k] = (u.stats[k] || 0) + v;
          await this.store.put(u);
        } catch (e) {
          console.error('[accounts] stats save failed:', e.message);
          for (const [k, v] of Object.entries(delta)) this.bump(lower, k, v); // retry next flush
        }
      }
    } finally { this.flushing = false; }
  }
  async leaderboard(n = 10) {
    const users = await this.store.top(n);
    return users.map((u) => ({ name: u.name, ...u.stats }));
  }
  async close() {
    clearInterval(this.timer);
    await this.flush();
    await this.store.flush?.();
  }
}
