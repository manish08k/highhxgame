// Opt-in peer-to-peer team microphone. Signaling is validated by the game server.
// No audio recording or media transit through the game server.
export class TeamVoice {
  constructor(game,button){this.g=game;this.button=button;this.peers=new Map();this.stream=null;this.busy=false;
    button.onclick=()=>this.toggle();game.net.on('voiceSignal',m=>this.signal(m).catch(()=>{}));window.addEventListener('pagehide',()=>this.stop());}
  teammates(){return [...this.g.remote.map.values()].map(e=>e.info).filter(x=>x.t===this.g.team&&!x.bot&&this.g.team>=0);}
  send(to,kind,payload=null){this.g.net.socket.emit('voiceSignal',{to,kind,payload});}
  async toggle(){if(this.busy)return;if(this.stream){this.stop();return;}if(this.g.team<0){this.button.textContent='TEAM ONLY';return;}this.busy=true;
    try{this.stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});this.button.textContent='MIC ON';this.button.classList.add('on');for(const q of this.teammates())this.send(q.id,'ready');}
    catch(e){this.button.textContent='MIC UNAVAILABLE';}finally{this.busy=false;}}
  stop(){if(this.stream){for(const q of this.teammates())this.send(q.id,'bye');this.stream.getTracks().forEach(t=>t.stop());this.stream=null;}for(const id of this.peers.keys())this.remove(id);this.button.textContent='MIC OFF';this.button.classList.remove('on');}
  remove(id){const p=this.peers.get(id);if(p){p.pc.close();p.audio.remove();this.peers.delete(id);}}
  peer(id){if(this.peers.has(id))return this.peers.get(id);const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]}),audio=document.createElement('audio');audio.autoplay=true;audio.playsInline=true;document.body.append(audio);
    const p={pc,audio,pending:[],offering:false};this.peers.set(id,p);for(const t of this.stream.getAudioTracks())pc.addTrack(t,this.stream);
    pc.onicecandidate=e=>{if(e.candidate)this.send(id,'ice',e.candidate.toJSON());};pc.ontrack=e=>{audio.srcObject=e.streams[0];audio.play().catch(()=>{});};pc.onconnectionstatechange=()=>{if(['failed','closed'].includes(pc.connectionState))this.remove(id);};return p;}
  async signal(m){if(m.kind==='bye'){this.remove(m.from);return;}if(!this.stream||!this.teammates().some(q=>q.id===m.from))return;
    const p=this.peer(m.from);
    if(m.kind==='ready'){
      if(this.g.me.id>m.from){this.send(m.from,'ready');return;}
      if(p.offering||p.pc.signalingState!=='stable'||p.pc.remoteDescription)return;p.offering=true;try{await p.pc.setLocalDescription(await p.pc.createOffer());this.send(m.from,'offer',p.pc.localDescription.toJSON());}finally{p.offering=false;}
    }else if(m.kind==='offer'||m.kind==='answer'){
      await p.pc.setRemoteDescription(m.payload);for(const c of p.pending.splice(0))await p.pc.addIceCandidate(c).catch(()=>{});
      if(m.kind==='offer'){await p.pc.setLocalDescription(await p.pc.createAnswer());this.send(m.from,'answer',p.pc.localDescription.toJSON());}
    }else if(m.kind==='ice'){if(p.pc.remoteDescription)await p.pc.addIceCandidate(m.payload);else if(p.pending.length<64)p.pending.push(m.payload);}
  }
}
