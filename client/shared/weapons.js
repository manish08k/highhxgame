export const WEAPONS = {
  ar: {
    id: 'ar', tag: 'AR', name: 'VX-7 Assault Rifle',
    damage: 20, headMult: 2, rpm: 600, mag: 30, reloadMs: 1900, pellets: 1,
    spreadBase: 0.35, spreadMove: 0.9, spreadAir: 2.0, range: 150, switchMs: 350,
    camKick: 0.012, vmKick: 1, adsFov: 52, adsSpread: 0.5,
  },
  smg: {
    id: 'smg', tag: 'SMG', name: 'K9 Submachine Gun',
    damage: 13, headMult: 1.8, rpm: 900, mag: 32, reloadMs: 1600, pellets: 1,
    spreadBase: 0.7, spreadMove: 1.3, spreadAir: 2.5, range: 90, switchMs: 300,
    camKick: 0.008, vmKick: 0.6, adsFov: 58, adsSpread: 0.6,
  },
  sg: {
    id: 'sg', tag: 'SG', name: 'Breacher Shotgun',
    damage: 10, headMult: 1.5, rpm: 75, mag: 6, reloadMs: 2400, pellets: 8,
    spreadBase: 3.2, spreadMove: 1.0, spreadAir: 2.0, range: 45, switchMs: 450,
    camKick: 0.05, vmKick: 2.2, adsFov: 62, adsSpread: 0.8,
  },
  sn: {
    id: 'sn', tag: 'SNP', name: 'Longshot Sniper',
    damage: 75, headMult: 2, rpm: 48, mag: 5, reloadMs: 2800, pellets: 1,
    spreadBase: 3.0, spreadMove: 2.5, spreadAir: 3.0, range: 300, switchMs: 550,
    camKick: 0.07, vmKick: 3, adsFov: 16, adsSpread: 0.02,
  },
};
export const WEAPON_ORDER = ['ar', 'smg', 'sg', 'sn'];
export const DEFAULT_WEAPON = 'ar';
