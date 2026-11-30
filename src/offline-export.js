import { frameAt } from './analysis.js';
import { createRenderer } from './renderer.js';
import { muxWebM } from './webm.js';

export async function offlineConfig([width,height],channels) {
  if (!globalThis.VideoEncoder || !globalThis.AudioEncoder || !globalThis.VideoFrame || !globalThis.AudioData) return null;
  const video={codec:'vp8',width,height,bitrate:Math.min(width,height)>=2160?32000000:10000000,framerate:30,latencyMode:'realtime'};
  const audio={codec:'opus',numberOfChannels:Math.min(channels,2),sampleRate:48000,bitrate:160000};
  try {
    const [v,a]=await Promise.all([VideoEncoder.isConfigSupported(video),AudioEncoder.isConfigSupported(audio)]);
    return v.supported&&a.supported ? {video,audio} : null;
  } catch { return null; }
}

async function pcm48k(buffer, channels, range) {
  if (buffer.sampleRate===48000 && buffer.numberOfChannels===channels && range.start===0 && range.duration===buffer.duration) return buffer;
  const offline=new OfflineAudioContext(channels,Math.max(1,Math.round(range.duration*48000)),48000);
  const source=offline.createBufferSource(); source.buffer=buffer; source.connect(offline.destination); source.start(0,range.start,range.duration);
  return offline.startRendering();
}

export async function renderOffline({buffer,track,settings,image,size,signal,onProgress,range={start:0,duration:buffer.duration}},config) {
  const video=[], audio=[];
  let failure=null, description=null;
  const collect=(packets,id)=>(chunk,meta)=>{
    const data=new Uint8Array(chunk.byteLength); chunk.copyTo(data);
    packets.push({track:id,timestamp:chunk.timestamp,key:chunk.type==='key',data});
    if (id===2 && meta?.decoderConfig?.description) description=new Uint8Array(meta.decoderConfig.description).slice();
  };
  const fail=error=>{ failure=error; };
  const check=()=>{ signal.throwIfAborted(); if (failure) throw failure; };
  const drain=async (encoder,limit)=>{
    while (encoder.encodeQueueSize>=limit) {
      check(); await new Promise(resolve=>setTimeout(resolve,2));
    }
  };
  const canvas=document.createElement('canvas'); [canvas.width,canvas.height]=size;
  const renderer=createRenderer(canvas);
  let ve,ae;
  try {
    check(); renderer.setImage(image);
    ve=new VideoEncoder({output:collect(video,1),error:fail});
    ae=new AudioEncoder({output:collect(audio,2),error:fail});
    ve.configure(config.video); ae.configure(config.audio);
    const channels=config.audio.numberOfChannels, pcm=await pcm48k(buffer,channels,range);
    const planes=Array.from({length:channels},(_,c)=>pcm.getChannelData(c));
    for (let offset=0;offset<pcm.length;offset+=960) {
      check();
      const count=Math.min(960,pcm.length-offset), samples=new Float32Array(channels*count);
      for (let c=0;c<channels;c++) samples.set(planes[c].subarray(offset,offset+count),c*count);
      const input=new AudioData({format:'f32-planar',sampleRate:48000,numberOfFrames:count,numberOfChannels:channels,timestamp:Math.round(offset*1e6/48000),data:samples});
      try { ae.encode(input); } finally { input.close(); }
      if (ae.encodeQueueSize>=80) await drain(ae,80);
    }
    await ae.flush(); check();
    const frames=Math.max(1,Math.ceil(range.duration*30));
    for (let i=0;i<frames;i++) {
      check();
      const timestamp=Math.round(i*1e6/30), next=Math.round(Math.min(range.duration,(i+1)/30)*1e6);
      renderer.draw(frameAt(track,range.start+i/30),settings);
      const input=new VideoFrame(canvas,{timestamp,duration:Math.max(1,next-timestamp),alpha:'discard'});
      try { ve.encode(input,{keyFrame:i%60===0}); } finally { input.close(); }
      if (ve.encodeQueueSize>=6) await drain(ve,6);
      if (i%3===0) {
        onProgress(i/frames);
        await new Promise(resolve=>setTimeout(resolve,0));
      }
    }
    await ve.flush(); check();
    const blob=muxWebM({video,audio,description,width:size[0],height:size[1],channels,duration:range.duration});
    onProgress(1); return blob;
  } finally {
    if (ae && ae.state!=='closed') ae.close();
    if (ve && ve.state!=='closed') ve.close();
    renderer.dispose(); canvas.width=1;
  }
}
