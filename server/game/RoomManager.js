import { Tournaments } from './Tournaments.js';
import { ReplayVault } from './Replay.js';
import { GameRoom, normalizeRules } from './GameRoom.js';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
export const MAX_ROOMS = 50;

// Owns all private rooms. A room is created with a 5-char code and removed when nobody is in it.
export class RoomManager {
  constructor(io, accounts) {
    this.io = io;
    this.accounts = accounts;
    this.rooms = new Map();this.replays=new ReplayVault();this.tournaments=new Tournaments(this);
    this.sweeper = setInterval(() => this.sweep(), 15000);
  }
  makeCode() {
    let c;
    do {
      c = '';
      for (let i = 0; i < 5; i++) c += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
    } while (this.rooms.has(c));
    return c;
  }
  create(opts = {}) {
    if (this.rooms.size >= MAX_ROOMS) return null;
    const room = new GameRoom(this.io, this.makeCode(), normalizeRules(opts), this.accounts);
    room.replayVault=this.replays;room.start();
    this.rooms.set(room.code, room);
    return room;
  }
  matchmake(opts={}){
    const rules=normalizeRules({...opts,public:true});
    const existing=[...this.rooms.values()].find(r=>r.rules.public&&r.mode===rules.mode&&r.variant===rules.variant&&r.rules.rankBand===rules.rankBand&&r.rules.squad===rules.squad&&r.map.id===rules.map&&r.rules.maxPlayers===rules.maxPlayers&&r.hasSlot()&&(r.mode!=='br'||r.state==='warmup'));
    return existing||this.create({...opts,public:true});
  }
  get(code) {
    return this.rooms.get(String(code || '').trim().toUpperCase());
  }
  sockets(room) {
    const set = this.io.sockets.adapter.rooms.get(room.channel);
    return set ? set.size : 0;
  }
  sweep() {
    this.tournaments.sweep();
    for (const [code, room] of this.rooms) {
      if ((!room.bracketMatch||room.bracketMatch.done) && !this.sockets(room) && !room.hasAway()) { room.stop(); this.rooms.delete(code); }
    }
  }
  stats() {
    let players = 0;
    for (const r of this.rooms.values()) players += r.humanCount();
    return { rooms: this.rooms.size, players };
  }
  close() {
    clearInterval(this.sweeper);
    for (const r of this.rooms.values()) r.stop();
    this.rooms.clear();
  }
}
