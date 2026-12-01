import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeTrack,frameAt } from '../src/analysis.js';
import { compose,defaultSettings,makeGeometry,modulation,palettes,scenes } from '../src/geometry.js';
import { clipRange, dimensions } from '../src/export.js';

const rate=24000;
const tones=(hz,seconds=1)=>Float32Array.from({length:seconds*rate},(_,i)=>0.6*Math.sin(i*2*Math.PI*hz/rate));
test('silence and sub-frame clips have a finite frame at both boundaries',()=>{
  const track=analyzeTrack([new Float32Array(1)],rate);
  for (const t of [-1,0,22]) {
    assert.ok(Object.values(frameAt(track,t)).every(Number.isFinite));
    assert.equal(frameAt(track,t).energy,0);
  }
});
test('bass, midrange and treble stay distinguishable, including opposite-phase stereo',()=>{
  for (const [hz,key] of [[80,'bass'],[780,'mid'],[7000,'air']]) {
    const signal=tones(hz), opposite=signal.map(x=>-x);
    const frame=frameAt(analyzeTrack([signal,opposite],rate),0.5);
    assert.ok(frame[key]>0.7);
    for(const other of ['bass','mid','air'].filter(k=>k!==key)) assert.ok(frame[other]<frame[key]*0.5);
  }
});
test('analysis, seeking and each composition reproduce the same frame',()=>{
  const tone=tones(230,2), track=analyzeTrack([tone],rate);
  assert.deepEqual(track,analyzeTrack([tone],rate));
  assert.notEqual(track.seed,analyzeTrack([tones(450,2)],rate).seed);
  const at=(time,scene=0)=>{
    const pts=makeGeometry();compose(pts,frameAt(track,time),{...defaultSettings,scene});
    return pts;
  };
  const first=at(0.05);
  assert.notDeepEqual(first,at(1.5)); assert.deepEqual(first,at(0.05));
  assert.notDeepEqual(first,at(0.05,1)); assert.notDeepEqual(at(0.05,1),at(0.05,2));
  for (const n of first) assert.ok(Number.isFinite(n));
});
test('canvas export uses exact horizontal and vertical HD/UHD sizes',()=>{
  assert.deepEqual(dimensions(1080,'wide'),[1920,1080]); assert.deepEqual(dimensions(1080,'tall'),[1080,1920]);
  assert.deepEqual(dimensions(2160,'wide'),[3840,2160]); assert.deepEqual(dimensions(2160,'tall'),[2160,3840]);
});

test('clip ranges default to the full track and reject invalid bounds', () => {
  assert.deepEqual(clipRange(0, undefined, 32), { start: 0, duration: 32 });
  assert.deepEqual(clipRange(12.5, 15, 32), { start: 12.5, duration: 2.5 });
  assert.deepEqual(clipRange(0, undefined, 0.05), { start: 0, duration: 0.05 });
  for (const [start, end] of [[-1, 2], [4, 3], [0, 33], [NaN, 2], [1, 1.05]]) {
    assert.throws(() => clipRange(start, end, 32), RangeError);
  }
});

test('all nine forms render distinctly and repeatably with beat modulation', () => {
  const sound=analyzeTrack([tones(120)],rate);
  const frame={...frameAt(sound,0.25),bassAttack:0.9,midAttack:0.6,airAttack:0.4};
  assert.equal(scenes.length,9); assert.equal(palettes.length,8);
  const meshes=scenes.map((_, scene)=>{
    const settings={...defaultSettings,scene};
    const mesh=makeGeometry();
    compose(mesh,frame,settings);
    assert.ok(mesh.every(Number.isFinite));
    const again=makeGeometry();
    compose(again,frame,settings);
    assert.deepEqual(again,mesh);
    return Buffer.from(mesh.buffer).toString('base64');
  });
  assert.equal(new Set(meshes).size,scenes.length);
});
test('beat range leaves the base values usable independently of the pulse', () => {
  const settings={...defaultSettings,detail:0.95,motion:0.3,detailResponse:0.8,motionResponse:0.2};
  const hit=modulation({bassAttack:1},settings);
  assert.ok(Math.abs(hit.detail-0.05)<1e-10);
  assert.equal(hit.motion,0.2);
  assert.equal(modulation({},settings).detail,0);
  assert.equal(modulation({bassAttack:1},{...settings,motionResponse:0}).motion,0);
});
