import { frameAt } from './analysis.js';
import { analyzeBuffer, makeDemo, Transport } from './audio.js';
import { defaultSettings, modulation, palettes, scenes } from './geometry.js';
import { createRenderer } from './renderer.js';
import { offlineConfig, renderOffline } from './offline-export.js';
import { clipRange, dimensions, recordVideo, recordingType } from './export.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const embed = params.get('embed') === '1';
document.body.classList.toggle('embed',embed);
const settings = { ...defaultSettings };
let aspect = 'wide', track = null, images = [], loadTask = null, exportTask = null, downloadUrl = null;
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
  const frame=track ? frameAt(track,transport.time) : thumbFrame;
  const pulse=modulation(frame,settings);
  for (const key of ['detail','motion']) {
    const value=settings[key]+pulse[key];
    const marker=$(key+'-pulse');
    marker.style.setProperty('--position',value);
    marker.classList.toggle('live',pulse[key]>0.005);
    $(key+'-value').value=Math.round(value*100)+'%';
  }
  renderer.draw(frame, settings);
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
new ResizeObserver(resize).observe($('visual').parentElement);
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
for (const [id,key] of [
  ['detail','detail'],['motion','motion'],['impact','impact'],['detail-response','detailResponse'],
  ['motion-response','motionResponse'],['opacity','opacity'],['image-mix','imageMix']
]) {
  const input=$(id);
  input.oninput=()=>{
    settings[key]=input.valueAsNumber/100;
    $(id+'-value').value=(id.endsWith('-response')?'+':'')+input.value+'%';
    input.style.setProperty('--fill',input.value+'%');
    refresh();
  };
  input.style.setProperty('--fill',input.value+'%');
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
let artRevision=0, artSlot=0;
function chooseImage(slot) {
  artSlot=slot; $('art-file').click();
}
$('image').onclick=()=>chooseImage(0);
$('add-layer').onclick=()=>chooseImage(1);
$('image-mode').onchange=()=>{
  settings.imageMode=$('image-mode').value; refresh();
};
function updateArtwork() {
  renderer.setImage(images.map(item=>item.canvas));
  $('art-name').textContent=images[0]?.name ?? 'Add background image';
  $('remove-art').hidden=$('image-options').hidden=images.length===0;
  $('image-mix-wrap').hidden=images.length<2;
  const layer=$('add-layer');
  layer.textContent=images[1]?'Replace second image':'Add second image';
  layer.title=images[1]?.name ?? '';
  refresh();
}
$('art-file').onchange=async()=>{
  const file=$('art-file').files[0]; $('art-file').value='';
  if (!file) return;
  const slot=artSlot, revision=++artRevision, url=URL.createObjectURL(file);
  try {
    const img=new Image(); img.src=url; await img.decode();
    if (revision!==artRevision) return;
    const scale=Math.min(1,2048/Math.max(img.width,img.height)), canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(img.width*scale)); canvas.height=Math.max(1,Math.round(img.height*scale));
    canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
    images[slot]={name:file.name,canvas};
    updateArtwork();
  } catch { status('Could not open that image. Try a PNG, JPEG or WebP.',true); }
  finally { URL.revokeObjectURL(url); }
};
$('remove-art').onclick=()=>{ artRevision++; images=[]; updateArtwork(); };

let exportPlan = null, planRevision = 0, queueNumber = 0;
const queue = [];
function updateQueue() {
  $('export-queue').hidden=!queue.length;
  $('run-queue').disabled=!!exportTask || !queue.some(job=>job.state==='Queued');
  $('add-export').disabled=!!exportTask || !exportPlan;
  $('export').querySelector('span').textContent=queue.length?'Export video · '+queue.length:'Export video';
  $('queue-items').replaceChildren(...queue.map(job=>{
    const row=document.createElement('li'), label=document.createElement('span');
    label.textContent=job.label+' · '+job.state;
    label.title=job.error ?? '';
    row.append(label);
    if(job.url) {
      const save=document.createElement('a');
      save.className='primary'; save.textContent='Save';
      save.href=job.url; save.download=job.filename;
      row.append(save);
    }
    if(job.state==='Failed' || job.state==='Stopped') {
      const retry=document.createElement('button'); retry.textContent='Retry'; retry.disabled=!!exportTask;
      retry.onclick=()=>{job.state='Queued'; job.error=null; updateQueue();};
      row.append(retry);
    }
    const remove=document.createElement('button');
    remove.textContent='Remove'; remove.disabled=!!exportTask;
    remove.onclick=()=>{
      if(job.url) URL.revokeObjectURL(job.url);
      queue.splice(queue.indexOf(job),1); updateQueue();
    };
    row.append(remove); return row;
  }));
}
async function exportSpec() {
  const revision=++planRevision, size=dimensions(Number($('quality').value),aspect);
  exportPlan=null; $('start-export').disabled=true; updateQueue();
  const config=await offlineConfig(size,transport.buffer.numberOfChannels);
  if (revision!==planRevision) return;
  const type=config?'video/webm':recordingType();
  exportPlan=type ? {config,size} : null;
  $('export-spec').textContent=size.join(' × ')+' · '+(config?'30 fps':'30 fps target')+(type?' · '+(type.includes('mp4')?'MP4':'WebM'):'');
  $('export-note').textContent=config?'Each frame is rendered against the original audio timeline. Only the selected audio range is included.':'Compatibility recording runs in real time. Keep this tab visible until the clip ends.';
  $('start-export').disabled=!exportPlan; updateQueue();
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
function snapshotExport() {
  if (!exportPlan) return null;
  try {
    const start=$('clip-start'), end=$('clip-end');
    if (!start.validity.valid || !end.validity.valid || !start.value) throw new RangeError('Enter start and end times in seconds.');
    const range=clipRange(start.valueAsNumber,end.value ? end.valueAsNumber : undefined,track.duration);
    const name=$('track-name').textContent.replace(/\.[^.]+$/,'').replace(/[^\p{L}\p{N}_ -]/gu,'_') || 'Sonomorph';
    const form=scenes[settings.scene], size=exportPlan.size;
    return {
      context, buffer:transport.buffer, track, settings:{...settings}, image:images.map(item=>item.canvas),
      size, range, config:exportPlan.config,
      filenameBase:name+' - '+form,
      label:form+' · '+size.join('×')+' · '+range.start.toFixed(2)+'–'+(range.start+range.duration).toFixed(2)+'s'
    };
  } catch (error) {
    $('export-status').textContent=error.message;
    return null;
  }
}
function beginRender() {
  const task=new AbortController(); exportTask=task;
  $('export-range').disabled=$('quality').disabled=$('close-export').disabled=true;
  $('export-progress').value=0; $('export-progress').hidden=false;
  $('start-export').hidden=true; $('cancel-export').hidden=false;
  updateQueue();
  return task;
}
function finishRender() {
  $('export-range').disabled=$('quality').disabled=$('close-export').disabled=false;
  $('cancel-export').hidden=$('export-progress').hidden=true; exportTask=null;
  $('start-export').hidden=false;
  updateQueue();
}
async function renderJob(job, signal, label) {
  const onProgress=p=>{
    $('export-progress').value=p;
    $('export-status').textContent=label+' · '+Math.round(p*100)+'%';
  };
  onProgress(0);
  const input={...job, signal, onProgress};
  const blob=job.config ? await renderOffline(input,job.config) : await recordVideo(input);
  const extension=blob.type.includes('mp4')?'.mp4':'.webm';
  return {url:URL.createObjectURL(blob),filename:job.filenameBase+extension};
}
$('start-export').onclick=async()=>{
  if (exportTask) return;
  const job=snapshotExport();
  if (!job) return;
  clearDownload();
  const task=beginRender();
  try {
    const result=await renderJob(job,task.signal,'Rendering');
    downloadUrl=result.url;
    const link=$('download'); link.href=result.url; link.download=result.filename;
    link.hidden=false; $('export-status').textContent='Render complete. Your video is ready to save.';
  } catch (error) {
    $('export-status').textContent=task.signal.aborted?'Export cancelled.':error.message;
  } finally { finishRender(); }
};
$('add-export').onclick=()=>{
  if (exportTask) return;
  const job=snapshotExport();
  if (!job) return;
  job.filenameBase+=' - '+(++queueNumber);
  job.state='Queued'; queue.push(job); updateQueue();
  $('export-status').textContent='Added to queue. Close this dialog to change the next composition.';
};
$('run-queue').onclick=async()=>{
  if (exportTask) return;
  const pending=queue.filter(job=>job.state==='Queued');
  if(!pending.length) return;
  const task=beginRender();
  let complete=0, failed=0;
  try {
    for (const [i,job] of pending.entries()) {
      if(task.signal.aborted) break;
      job.state='Rendering'; updateQueue();
      try {
        Object.assign(job,await renderJob(job,task.signal,'Rendering '+(i+1)+'/'+pending.length));
        job.state='Ready'; complete++;
        job.buffer=job.track=job.image=null;
      } catch(error) {
        job.state=task.signal.aborted?'Stopped':'Failed'; job.error=error.message;
        if(!task.signal.aborted) failed++;
      }
      updateQueue();
    }
    $('export-status').textContent=complete+' ready to save'+(failed?' · '+failed+' failed':'')+
      (task.signal.aborted?' · Queue stopped.':' · Queue finished.');
  } finally { finishRender(); }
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
