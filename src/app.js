import { frameAt } from './analysis.js';
import { analyzeBuffer, makeDemo, Transport } from './audio.js';
import { defaultSettings, palettes, scenes } from './geometry.js';
import { createRenderer } from './renderer.js';
import { offlineConfig, renderOffline } from './offline-export.js';
import { clipRange, dimensions, recordVideo, recordingType } from './export.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const embed = params.get('embed') === '1';
document.body.classList.toggle('embed',embed);
const settings = { ...defaultSettings };
let aspect = 'wide', track = null, image = null, loadTask = null, exportTask = null, downloadUrl = null;
const renderer = createRenderer($('visual'));
const context = new (window.AudioContext || window.webkitAudioContext)();
const decoder = new OfflineAudioContext(2,1,48000);
const transport = new Transport(context,refresh);
const clock = seconds => Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2,'0');
const thumbFrame = {seed:113,progress:0.18,travel:0.8,mid:0.35,air:0.25,bass:0.6,attack:0.1,structure:0.5};
const thumbs = [];
const waveCtx = $('wave').getContext('2d');
let raf = 0, peaks = [], lastWaveWidth = 0;

function status(message, error=false) {
  $('status').textContent=message; $('status').classList.toggle('error',error);
}
function render() {
  renderer.draw(track ? frameAt(track,transport.time) : thumbFrame, settings);
}
function waveform() {
  const wave = $('wave'), box = wave.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1,2);
  const width = Math.round(box.width*dpr), height = Math.round(box.height*dpr);
  if (!width || !height) return;
  if (width !== wave.width || height !== wave.height) { wave.width=width; wave.height=height; }
  const bars = Math.max(1,Math.floor(box.width/3.1));
  if (bars !== lastWaveWidth) {
    peaks=[];
    const energy = track?.energy;
    for (let i=0; i<bars; i++) {
      let peak=0;
      if (energy) {
        const a=Math.floor(i*energy.length/bars), b=Math.max(a+1,Math.floor((i+1)*energy.length/bars));
        for (let n=a;n<b;n++) peak=Math.max(peak,energy[n]);
      }
      peaks.push(peak);
    }
    lastWaveWidth=bars;
  }
  const played = track ? transport.time / track.duration : 0;
  waveCtx.clearRect(0,0,width,height);
  peaks.forEach((peak,i) => {
    const h=Math.max(2,Math.min(1,peak)*height*0.90);
    waveCtx.fillStyle=i/bars<=played ? '#d8fb71' : '#686b66';
    waveCtx.fillRect(i*width/bars,(height-h)/2,Math.max(1,width/bars-1.2*dpr),h);
  });
}
function refresh() {
  cancelAnimationFrame(raf);
  render(); waveform();
  $('now').textContent=clock(transport.time);
  $('seek').value=String(transport.time);
  $('seek').setAttribute('aria-valuetext',clock(transport.time));
  $('play').setAttribute('aria-label',transport.source ? 'Pause' : 'Play');
  $('play').firstElementChild.firstElementChild.setAttribute('href',transport.source ? '#i-pause' : '#i-play');
  if (transport.source) raf=requestAnimationFrame(refresh);
}

function resize() {
  const c=$('visual'), box=c.getBoundingClientRect(), scale=Math.min(devicePixelRatio || 1,1.6,1440/Math.max(box.width,box.height,1));
  const w=Math.max(1,Math.round(box.width*scale)), h=Math.max(1,Math.round(box.height*scale));
  if (c.width!==w || c.height!==h) { c.width=w; c.height=h; }
  refresh();
}
new ResizeObserver(resize).observe($('stage'));
new ResizeObserver(waveform).observe($('wave'));

function updateForms() {
  for (const [index,button] of [...$('scenes').children].entries()) {
    button.setAttribute('aria-pressed',index===settings.scene);
    thumbs[index].draw(thumbFrame,{...settings, scene:index,detail:0.44});
  }
  for (const [index,button] of [...$('palettes').children].entries()) button.setAttribute('aria-pressed',index===settings.palette);
  $('stage-scene').textContent=scenes[settings.scene].toUpperCase();
  $('palette-name').textContent=palettes[settings.palette].name;
  refresh();
}
for (const [i,name] of scenes.entries()) {
  const b=document.createElement('button'), c=document.createElement('canvas');
  c.width=132; c.height=74; c.setAttribute('aria-hidden','true');
  b.append(c,document.createTextNode(name)); $('scenes').append(b);
  thumbs.push(createRenderer(c,{ softwareOnly:true }));
  b.onclick=() => { settings.scene=i; updateForms(); };
}
for (const [i,p] of palettes.entries()) {
  const b=document.createElement('button'), swatch=document.createElement('i');
  b.title=p.name; b.setAttribute('aria-label',p.name);
  swatch.style.background='linear-gradient(105deg,'+p.colors.join(',')+')';
  b.append(swatch); $('palettes').append(b);
  b.onclick=() => { settings.palette=i; updateForms(); };
}
for (const key of ['detail','motion']) {
  const input=$(key);
  const change=()=>{ settings[key]=Number(input.value)/100; $(key+'-value').value=input.value+'%'; input.style.setProperty('--fill',input.value+'%'); refresh(); };
  input.oninput=change; change();
}
$('formats').onclick=e=>{
  const b=e.target.closest('button');
  if (!b) return;
  aspect=b.dataset.aspect;
  for (const button of $('formats').children) button.setAttribute('aria-pressed',button===b);
  $('stage').classList.toggle('tall',aspect==='tall');
  $('format-label').textContent=aspect==='tall'?'9:16':'16:9';
  resize();
};
$('full').onclick=async()=>{
  const stage=$('stage');
  if (stage.classList.contains('expanded')) { stage.classList.remove('expanded'); return; }
  if (document.fullscreenElement) { await document.exitFullscreen(); return; }
  try { await stage.requestFullscreen(); } catch { stage.classList.add('expanded'); }
};
document.addEventListener('keydown',e=>{ if(e.key==='Escape') $('stage').classList.remove('expanded'); });

async function loadAudio(getBuffer,name,isDemo=false) {
  loadTask?.abort();
  const task=new AbortController(); loadTask=task;
  transport.pause(); refresh();
  $('play').disabled=$('export').disabled=$('seek').disabled=true;
  status('Analyzing '+name+'…');
  try {
    const buffer=await getBuffer(task.signal);
    if (task.signal.aborted) return;
    const features=await analyzeBuffer(buffer,task.signal);
    if (task.signal.aborted) return;
    track=features; transport.load(buffer); lastWaveWidth=0;
    $('track-name').textContent=name; $('track-type').textContent=isDemo?'DEMO TRACK':'AUDIO TRACK';
    $('duration').textContent=clock(buffer.duration); $('seek').max=String(buffer.duration);
    status('Ready · '+renderer.kind+' · Audio analyzed locally');
  } catch (error) {
    if (task.signal.aborted) return;
    status('Could not load audio. '+(error.message || 'Try another browser-supported audio file.'),true);
  } finally {
    if (loadTask===task) {
      loadTask=null;
      $('play').disabled=$('export').disabled=$('seek').disabled=!track;
      refresh();
    }
  }
}
$('open').onclick=()=>$('audio-file').click();
$('audio-file').onchange=()=>{
  const file=$('audio-file').files[0]; $('audio-file').value='';
  if (file) loadAudio(async()=>decoder.decodeAudioData(await file.arrayBuffer()),file.name);
};
$('play').onclick=async()=>{
  if (!track || loadTask || exportTask) return;
  if (transport.source) transport.pause();
  else {
    try { await context.resume(); if (!loadTask && !exportTask) transport.play(); }
    catch (error) { status(error.message,true); }
  }
  refresh();
};
$('seek').oninput=()=>{ if(track) { transport.seek(Number($('seek').value)); refresh(); } };
$('image').onclick=()=>$('art-file').click();
let artRevision=0;
$('art-file').onchange=async()=>{
  const file=$('art-file').files[0]; $('art-file').value='';
  if (!file) return;
  const revision=++artRevision, url=URL.createObjectURL(file);
  try {
    const img=new Image(); img.src=url; await img.decode();
    if (revision!==artRevision) return;
    // Bound the uploaded texture while keeping large phone photos usable.
    const s=Math.min(1,2048/Math.max(img.width,img.height)), canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(img.width*s)); canvas.height=Math.max(1,Math.round(img.height*s));
    canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
    renderer.setImage(canvas); image=canvas;
    $('art-name').textContent=file.name; $('remove-art').hidden=false; refresh();
  } catch { status('Could not open that image. Try a PNG, JPEG or WebP.',true); }
  finally { URL.revokeObjectURL(url); }
};
$('remove-art').onclick=()=>{
  artRevision++; image=null; renderer.setImage(null); $('art-name').textContent='Add background image'; $('remove-art').hidden=true; refresh();
};

let exportPlan = null, planRevision = 0;
async function exportSpec() {
  const revision=++planRevision, size=dimensions(Number($('quality').value),aspect);
  exportPlan=null; $('start-export').disabled=true;
  const config=await offlineConfig(size,transport.buffer.numberOfChannels);
  if (revision!==planRevision) return;
  const type=config?'video/webm':recordingType();
  exportPlan=type ? {config,size} : null;
  $('export-spec').textContent=size.join(' × ')+' · '+(config?'30 fps':'30 fps target')+(type?' · '+(type.includes('mp4')?'MP4':'WebM'):'');
  $('export-note').textContent=config?'Each frame is rendered against the original audio timeline. Only the selected audio range is included.':'Compatibility recording runs in real time. Keep this tab visible until the clip ends.';
  $('start-export').disabled=!exportPlan;
  if (!type) $('export-status').textContent='Video export is unavailable in this browser.';
}
function clearDownload() {
  if (downloadUrl) URL.revokeObjectURL(downloadUrl);
  downloadUrl=null; $('download').hidden=true; $('download').removeAttribute('href');
}
$('export').onclick=()=>{
  transport.pause(); refresh(); clearDownload();
  $('export-track').textContent=$('track-name').textContent+' · '+clock(track.duration);
  $('export-status').textContent=''; $('start-export').hidden=false; $('export-progress').hidden=true;
  resetClip(); exportSpec(); $('export-dialog').showModal();
};
function resetClip() {
  $('clip-start').value='0'; $('clip-end').value='';
  $('clip-end').placeholder=track.duration.toFixed(2);
}
function clipChanged() {
  clearDownload(); $('start-export').hidden=false; $('export-status').textContent='';
}
$('clip-start').oninput=$('clip-end').oninput=clipChanged;
$('clip-reset').onclick=()=>{resetClip(); clipChanged();};
$('clip-playhead').onclick=()=>{
  $('clip-start').value=String(Math.floor(transport.time*100)/100);
  clipChanged();
};
$('quality').onchange=()=>{clearDownload(); $('start-export').hidden=false; $('export-status').textContent=''; exportSpec();};
$('cancel-export').onclick=()=>exportTask?.abort();
$('export-dialog').addEventListener('cancel',e=>{ if(exportTask){e.preventDefault(); exportTask.abort();} });
$('start-export').onclick=async()=>{
  if (exportTask || !exportPlan) return;
  let range;
  try {
    const start=$('clip-start'), end=$('clip-end');
    if (!start.validity.valid || !end.validity.valid || !start.value) throw new RangeError('Enter start and end times in seconds.');
    range=clipRange(start.valueAsNumber,end.value ? end.valueAsNumber : undefined,track.duration);
  } catch (error) {
    $('export-status').textContent=error.message;
    return;
  }
  const task=new AbortController(); exportTask=task;
  $('export-range').disabled=$('quality').disabled=$('close-export').disabled=true;
  $('export-progress').value=0; $('export-progress').hidden=false;
  $('start-export').hidden=true; $('cancel-export').hidden=false;
  $('export-status').textContent='Rendering…';
  try {
    const job={context, buffer:transport.buffer, track, settings:{...settings}, image,
      size:exportPlan.size, signal:task.signal, range,
      onProgress:p=>{ $('export-progress').value=p; $('export-status').textContent='Rendering · '+Math.round(p*100)+'%'; }
    };
    const blob=exportPlan.config ? await renderOffline(job,exportPlan.config) : await recordVideo(job);
    downloadUrl=URL.createObjectURL(blob);
    const link=$('download'); link.href=downloadUrl;
    link.download=$('track-name').textContent.replace(/\.[^.]+$/,'').replace(/[^\p{L}\p{N}_ -]/gu,'_')+' - '+scenes[settings.scene]+(blob.type.includes('mp4')?'.mp4':'.webm');
    link.hidden=false; $('export-status').textContent='Render complete. Your video is ready to save.';
  } catch (error) {
    $('export-status').textContent=task.signal.aborted?'Export cancelled.':error.message;
    $('start-export').hidden=false;
  } finally {
    $('export-range').disabled=$('quality').disabled=$('close-export').disabled=false;
    $('cancel-export').hidden=$('export-progress').hidden=true; exportTask=null;
  }
};

updateForms();
const requested=params.get('track');
if (embed&&requested) {
  const url=new URL(requested,location.href);
  if (url.origin===location.origin && /^https?:$/.test(url.protocol)) {
    loadAudio(async signal=>{
      const resp=await fetch(url,{signal}); if (!resp.ok) throw new Error('Audio file was unavailable.');
      return decoder.decodeAudioData(await resp.arrayBuffer());
    },params.get('title')||url.pathname.split('/').pop()||'Audio track');
  } else status('Embedded audio must be hosted on the same origin as Sonomorph.',true);
} else loadAudio(()=>makeDemo(context),'Violet Current',true);

if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('./sw.js').catch(()=>{});
