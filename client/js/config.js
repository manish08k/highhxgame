// Server URL.
//  - '' (default): the Node server also serves this client -> same origin.
//  - Separate frontend hosting: set to e.g. 'https://highhxgame-server.onrender.com'
//    (or open the page with ?server=https://your-server)
const q = typeof location !== "undefined" ? new URLSearchParams(location.search).get("server") : null;
export const SERVER_URL = q || (typeof window !== "undefined" && window.HIGHHX_SERVER_URL) || "https://highhxgame-server.onrender.com";

export const INTERP_DELAY_MS = 100;
export const PLAYER_COLORS = [0xe5484d, 0x3e9bff, 0xf5a524, 0x46c37b, 0xb36bff, 0x25d1d1, 0xff7ab6, 0xc8d34a];
