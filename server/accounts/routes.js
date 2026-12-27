import express from 'express';
import { HttpError } from './Accounts.js';

export function registerAccountRoutes(app, accounts) {
  app.use('/api', (req, res, next) => {
    res.set('Access-Control-Allow-Origin', '*');
    res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });
  app.use('/api', express.json({ limit: '2kb' }));

  const wrap = (fn, limited = false) => async (req, res) => {
    try {
      if (limited && !accounts.rateLimit(req.ip)) throw new HttpError(429, 'Too many attempts, wait a minute');
      res.json(await fn(req));
    } catch (e) {
      if (!(e instanceof HttpError)) console.error('[api]', e);
      res.status(e.status || 500).json({ error: e.status ? e.message : 'Server error' });
    }
  };

  app.post('/api/register', wrap((req) => accounts.register(req.body && req.body.name, req.body && req.body.password), true));
  app.post('/api/login', wrap((req) => accounts.login(req.body && req.body.name, req.body && req.body.password), true));
  app.get('/api/me', wrap(async (req) => {
    const m = /^Bearer (.+)$/.exec(req.get('Authorization') || '');
    const user = m && (await accounts.userFromToken(m[1]));
    if (!user) throw new HttpError(401, 'Not signed in');
    return { profile: accounts.profile(user) };
  }));
  app.post('/api/social',wrap(async req=>{
    const m=/^Bearer (.+)$/.exec(req.get('Authorization')||'');const user=m&&await accounts.userFromToken(m[1]);if(!user)throw new HttpError(401,'Not signed in');
    return {profile:await accounts.socialAction(user,req.body?.action,req.body?.name,req.body?.extra)};
  },true));
  app.post('/api/region',wrap(async req=>{const m=/^Bearer (.+)$/.exec(req.get('Authorization')||'');const user=m&&await accounts.userFromToken(m[1]);if(!user)throw new HttpError(401,'Not signed in');return {profile:await accounts.setRegion(user,req.body?.region)};}));
  app.get('/api/leaderboard', wrap(async req => ({ top: await accounts.leaderboard(10,typeof req.query.region==='string'?req.query.region:undefined) })));
}
