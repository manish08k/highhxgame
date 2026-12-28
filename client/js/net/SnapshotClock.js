// Smooth server clock offset and adapt interpolation to observed jitter.
// The displayed remote timeline never rewinds on packet arrival.
export class SnapshotClock{
  constructor(){this.reset();}
  reset(){this.lastServer=0;this.lastLocal=0;this.offset=null;this.jitter=0;this.rendered=-Infinity;}
  receive(server,local){
    if(!Number.isFinite(server)||!Number.isFinite(local)||server<=this.lastServer)return false;
    const offset=server-local;
    if(this.offset===null||Math.abs(offset-this.offset)>1500)this.offset=offset;
    else {const interval=server-this.lastServer,arrival=local-this.lastLocal;this.jitter+= (Math.abs(interval-arrival)-this.jitter)*.10;this.offset+=(offset-this.offset)*.10;}
    this.lastServer=server;this.lastLocal=local;return true;
  }
  now(local){return this.offset===null?Date.now():local+this.offset;}
  render(local){const delay=Math.max(100,Math.min(230,100+this.jitter*2.5));const next=Math.min(this.lastServer+30,this.now(local)-delay);this.rendered=Math.max(this.rendered,next);return this.rendered;}
}
