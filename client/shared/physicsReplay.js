import {stepPlayer} from './movement.js';
// The same deterministic collision solver used by the server and live prediction.
export function replayInputs(state,inputs,map){const s={...state};for(const input of inputs)stepPlayer(s,input,undefined,map);return s;}
