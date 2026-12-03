export const PORT = Number(process.env.PORT) || 3000;
// Comma separated list of allowed frontend origins when the client is hosted separately.
// Default '*' (any origin).
export const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
  : '*';
