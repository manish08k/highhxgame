export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
export const r2 = (n) => Math.round(n * 100) / 100;
export const r3 = (n) => Math.round(n * 1000) / 1000;
