
const FILL = { roof: '#222831', wall: '#7c828a', crate: '#8a7448', container: '#8a4a3a', pillar: '#9aa0a8', prop: '#566870' };

// Rotating radar: your heading is always "up". Teammates are always shown; enemies only
// for a moment after they fire (so the minimap is a tool, not a wallhack).
export class Minimap {
  constructor(canvas, map) {
    const ARENA_HALF = map.half;
    this.half = ARENA_HALF;
    this.packList = map.packs;
    this.c = canvas;
    this.g = canvas.getContext('2d');
    this.size = canvas.width;
    this.range = 30; // metres from centre to edge
    const px = 6, S = ARENA_HALF * 2;
    const off = document.createElement('canvas');
    off.width = off.height = S * px;
    const g = off.getContext('2d');
    g.fillStyle = '#1a2028';
    g.fillRect(0, 0, off.width, off.height);
    const order = ['roof', 'prop', 'crate', 'container', 'wall', 'pillar'];
    for (const type of order) {
      g.fillStyle = FILL[type];
      for (const b of map.colliders) {
        if (b.type !== type) continue;
        g.fillRect((b.minX + ARENA_HALF) * px, (b.minZ + ARENA_HALF) * px, (b.maxX - b.minX) * px, (b.maxZ - b.minZ) * px);
      }
    }
    this.map = off;
  }

  // st: { x, z, yaw, remotes:[{x,z,alive,team,spotted}], packs: bitmask, mode, team }
  draw(st) {
    const ARENA_HALF = this.half;
    const g = this.g, S = this.size, half = S / 2, s = half / this.range;
    g.clearRect(0, 0, S, S);
    g.save();
    g.beginPath(); g.arc(half, half, half - 2, 0, Math.PI * 2); g.clip();
    g.fillStyle = '#0d1117'; g.fillRect(0, 0, S, S);
    g.translate(half, half);
    g.rotate(st.yaw);
    g.scale(s, s);
    g.translate(-st.x, -st.z);
    g.globalAlpha = 0.92;
    g.drawImage(this.map, -ARENA_HALF, -ARENA_HALF, ARENA_HALF * 2, ARENA_HALF * 2);
    g.globalAlpha = 1;
    this.packList.forEach(([px, pz], i) => {
      if (!((st.packs >> i) & 1)) return;
      g.fillStyle = '#46c37b'; g.beginPath(); g.arc(px, pz, 1.1, 0, Math.PI * 2); g.fill();
    });
    for (const r of st.remotes) {
      if (!r.alive) continue;
      const mate = st.mode === 'tdm' && r.team === st.team;
      if (!mate && !r.spotted && !st.uav) continue;
      g.fillStyle = r.team === 0 ? '#ff5a60' : r.team === 1 ? '#4da3ff' : '#ffb84d';
      g.beginPath(); g.arc(r.x, r.z, mate ? 1.3 : 1.6, 0, Math.PI * 2); g.fill();
      if (!mate) { g.strokeStyle = '#fff'; g.lineWidth = 0.35; g.stroke(); }
    }
    g.restore();
    // you (always pointing up)
    g.fillStyle = '#e8b923';
    g.beginPath(); g.moveTo(half, half - 9); g.lineTo(half - 6.5, half + 7); g.lineTo(half + 6.5, half + 7); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 3;
    g.beginPath(); g.arc(half, half, half - 2, 0, Math.PI * 2); g.stroke();
  }
}
