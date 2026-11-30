// A finite WebM segment with a duration and keyframe cues. TimecodeScale is 1 ms.
const text = value => new TextEncoder().encode(value);
function bytes(value, length = Math.max(1,Math.ceil(Math.log2(value+1)/8))) {
  const out = new Uint8Array(length);
  for (let i=length-1;i>=0;i--) { out[i]=value%256; value=Math.floor(value/256); }
  return out;
}
function size(value) {
  let n=1;
  while (value >= 2**(7*n)-1) n++;
  const out=bytes(value,n); out[0]|=1<<(8-n); return out;
}
function number64(value) {
  const out=new Uint8Array(8); new DataView(out.buffer).setFloat64(0,value); return out;
}
function element(id,...parts) {
  const length=parts.reduce((n,p)=>n+(p.size??p.byteLength),0);
  return new Blob([bytes(id),size(length),...parts]);
}
const uint=(id,n)=>element(id,bytes(n));
const string=(id,s)=>element(id,text(s));

function opusHeader(channels) {
  const data=new Uint8Array(19), view=new DataView(data.buffer);
  data.set(text('OpusHead')); data[8]=1; data[9]=channels;
  view.setUint16(10,312,true); view.setUint32(12,48000,true);
  return data;
}
function block(packet,base) {
  const header=new Uint8Array(4);
  header[0]=0x80|packet.track;
  new DataView(header.buffer).setInt16(1,packet.ms-base);
  header[3]=packet.key?0x80:0;
  return element(0xA3,header,packet.data);
}

export function muxWebM({video,audio,description,width,height,channels,duration}) {
  if (!video.length || !audio.length) throw new Error('The encoder returned an empty track.');
  const header=element(0x1A45DFA3,uint(0x4286,1),uint(0x42F7,1),uint(0x42F2,4),uint(0x42F3,8),string(0x4282,'webm'),uint(0x4287,4),uint(0x4285,2));
  const info=element(0x1549A966,uint(0x2AD7B1,1000000),element(0x4489,number64(duration*1000)),string(0x4D80,'Sonomorph'),string(0x5741,'Sonomorph'));
  const privateData=description?.length>=19 ? description : opusHeader(channels);
  const preSkip=new DataView(privateData.buffer,privateData.byteOffset,privateData.byteLength).getUint16(10,true);
  const tracks=element(0x1654AE6B,
    element(0xAE,uint(0xD7,1),uint(0x73C5,1),uint(0x83,1),string(0x86,'V_VP8'),uint(0x23E383,33333333),element(0xE0,uint(0xB0,width),uint(0xBA,height))),
    element(0xAE,uint(0xD7,2),uint(0x73C5,2),uint(0x83,2),string(0x86,'A_OPUS'),element(0x63A2,privateData),uint(0x56AA,Math.round(preSkip*1e9/48000)),uint(0x56BB,80000000),element(0xE1,element(0xB5,number64(48000)),uint(0x9F,channels))));
  for (const packets of [video,audio]) {
    const origin=packets[0].timestamp;
    for (const p of packets) p.ms=Math.round((p.timestamp-origin)/1000);
  }
  const ordered=[...video,...audio].sort((a,b)=>a.ms-b.ms || a.track-b.track);
  const clusters=[], cues=[];
  let base=0, blocks=[], position=info.size+tracks.size;
  function flush() {
    if (!blocks.length) return;
    const cluster=element(0x1F43B675,uint(0xE7,base),...blocks);
    clusters.push(cluster);
    cues.push(element(0xBB,uint(0xB3,base),element(0xB7,uint(0xF7,1),uint(0xF1,position))));
    position+=cluster.size; blocks=[];
  }
  for (const p of ordered) {
    if (p.track===1 && p.key && p.ms>base) { flush(); base=p.ms; }
    blocks.push(block(p,base));
  }
  flush();
  const segment=element(0x18538067,info,tracks,...clusters,element(0x1C53BB6B,...cues));
  return new Blob([header,segment],{type:'video/webm'});
}

