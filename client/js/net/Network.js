import { io } from 'socket.io-client';
import { SERVER_URL } from '../config.js';

export class Network {
  constructor() {
    const opts = { transports: ['websocket', 'polling'], reconnectionAttempts: Infinity, reconnectionDelay: 1000, reconnectionDelayMax: 3000, timeout: 20000 };
    this.socket = SERVER_URL ? io(SERVER_URL, opts) : io(opts);
    this.rtt = 0;
    this.joined = false;
    this.socket.on('connect', () => this._ping());
    setInterval(() => this._ping(), 2000);
  }
  get connected() { return this.socket.connected; }
  on(evt, fn) { this.socket.on(evt, fn); return this; }
  _ping() {
    if (!this.socket.connected) return;
    const t = performance.now();
    this.socket.timeout(4000).emit('latency', (err) => { if(!err)this.rtt = Math.round(performance.now() - t); });
  }
  _ack(evt, data) {
    return new Promise((resolve, reject) => {
      const cb = (err, res) => {
        if (err) return reject(new Error('Server timeout — try again'));
        if (!res || !res.ok) return reject(new Error((res && res.error) || 'Request failed'));
        resolve(res);
      };
      if (data === undefined) this.socket.timeout(8000).emit(evt, cb);
      else this.socket.timeout(8000).emit(evt, data, cb);
    });
  }
  resume(code, id, token) { return this._ack('resume', { code, id, token }); }
  switchWeapon(w) { this.socket.emit('switch', { w }); }
  matchmake(opts){return this._ack('matchmake',opts);}
  interact(data){this.socket.emit('interact',data);}
  createRoom(opts) { return this._ack('createRoom', opts); }
  grenade(data) { this.socket.emit('grenade', data); }
  vote(map) { this.socket.emit('vote', { map }); }
  cmd(c, name) { this.socket.emit('cmd', { c, name }); }
  joinRoom(code) { return this._ack('joinRoom', { code }); }
  leaveRoom() { this.socket.emit('leaveRoom'); }
  chat(data) { this.socket.emit('chat', data); }
  join(name, team = 'auto', token = null, skin = null) {
    return new Promise((resolve, reject) => {
      this.socket.timeout(6000).emit('join', { name, team: team === 'auto' ? null : Number(team), token, skin }, (err, res) => {
        if (err) return reject(new Error('Server timeout'));
        if (!res || !res.ok) return reject(new Error((res && res.error) || 'Join failed'));
        this.joined = true;
        resolve(res);
      });
    });
  }
  sendInputs(arr) { if(this.socket.connected)this.socket.emit('inputs', arr.slice(-12)); }
  shoot(data) { if(this.socket.connected)this.socket.emit('shoot', data); }
  reload() { this.socket.emit('reload'); }
}
