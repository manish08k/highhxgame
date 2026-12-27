import { normalizeCosmetics } from '../../client/shared/cosmetics.js';
import { randomUUID } from 'node:crypto';
import { createState } from '../../client/shared/movement.js';
import { PLAYER } from '../../client/shared/constants.js';
import { WEAPONS, DEFAULT_WEAPON } from '../../client/shared/weapons.js';

export class Player {
  constructor(id, socketId, name, color) {
    this.id = id;
    this.socketId = socketId;
    this.name = name;
    this.color = color;
    this.userLower = null; // set when signed in (stats are saved)
    this.team = -1; // -1 = free-for-all, 0 = red, 1 = blue
    this.weapon = WEAPONS[DEFAULT_WEAPON];
    this.state = createState();
    this.hp = PLAYER.maxHealth;
    this.alive = false;
    this.kills = 0;
    this.deaths = 0;
    this.seq = 0;            // last processed input seq
    this.lastQueuedSeq = 0;  // last accepted input seq
    this.queue = [];
    this.bank = 5;           // input budget (anti speed-hack)
    this.history = [];       // position history for lag compensation
    this.respawnAt = 0;
    this.protectedUntil = 0;
    this.mags = Object.fromEntries(Object.values(WEAPONS).map((w) => [w.id, w.mag]));
    this.ammo = this.weapon.mag;
    this.reloadingUntil = 0;
    this.nextFireAt = 0;
    this.lastDamageAt = 0;
    this.token = randomUUID();
    this.away = false;       // disconnected, waiting for resume
    this.awayTimer = null;
    this.bot = false;
    this.brain = null;
    this.skin = normalizeCosmetics();
    this.grenades = 2;
    this.nextNadeAt = 0;
    this.streak = 0;
    this.boostUntil = 0;
    this.reports = new Set();
    this.isHost = false;
    this.ip = '';
  }
  pub() {
    return { id: this.id, name: this.name, color: this.color, t: this.team, skin: this.skin, bot: this.bot, k: this.kills, d: this.deaths };
  }
}
