import { frameAt } from './analysis.js';
import { createRenderer } from './renderer.js';

export function recordingType() {
  if (!globalThis.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return null;
  return ['video/mp4;codecs=avc1,mp4a.40.2','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/mp4','video/webm']
    .find(type => MediaRecorder.isTypeSupported(type)) || null;
}

export function dimensions(shortSide, aspect) {
  const longSide = Math.round(shortSide * 16 / 9);
  return aspect === 'tall' ? [shortSide, longSide] : [longSide, shortSide];
}

export function clipRange(start, end, duration) {
  if (end === undefined) end = duration;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end > duration ||
      end <= start || (end - start < 0.1 && (start !== 0 || end !== duration))) {
    throw new RangeError('Choose a range inside the track of at least 0.1 seconds.');
  }
  return {start, duration: end - start};
}

// The audio clock controls both transport and visual evolution. The recorder
// receives the original decoded audio directly, including when speakers are muted.
export async function recordVideo({ context, buffer, track, settings, image, size, signal, onProgress, range = {start: 0, duration: buffer.duration} }) {
  const mimeType = recordingType();
  if (!mimeType) throw new Error('This browser cannot record canvas video with audio.');
  if (signal.aborted) throw new DOMException('Cancelled','AbortError');
  await context.resume();
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = size;
  const surface = document.createElement('canvas');
  [surface.width, surface.height] = size;
  const renderer = createRenderer(surface);
  const output = canvas.getContext('2d',{alpha:false});
  let videoTrack;
  let stream, destination, source, recorder, raf, encoderTail, startTimeout;
  const listeners = new AbortController();
  try {
    renderer.setImage(image);
    const draw = t => {
      renderer.draw(frameAt(track,range.start+t),settings);
      output.drawImage(surface,0,0);
      videoTrack?.requestFrame?.();
    };
    draw(0);
    stream = canvas.captureStream(30);
    videoTrack = stream.getVideoTracks()[0];
    // Prime canvas capture before starting the audio clock, including on short tracks.
    draw(0);
    if (signal.aborted) throw new DOMException('Cancelled','AbortError');
    destination = context.createMediaStreamDestination();
    source = context.createBufferSource();
    source.buffer = buffer; source.connect(destination);
    stream.addTrack(destination.stream.getAudioTracks()[0]);
    recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: Math.min(...size) >= 2160 ? 32000000 : 10000000 });
    const chunks = [];
    const blob = await new Promise((resolve, reject) => {
      let failed = false, start = 0, lastDraw = -1;
      const fail = error => {
        if (failed) return;
        failed = true;
        reject(error);
      };
      const abort = () => fail(new DOMException('Cancelled','AbortError'));
      const visibility = () => { if (document.hidden) fail(new Error('Export interrupted when the tab was hidden. Start the render again.')); };
      const interrupted = () => { if (context.state !== 'running') fail(new Error('Audio was interrupted. Start the render again.')); };
      const opts = { signal: listeners.signal };
      signal.addEventListener('abort', abort, opts);
      document.addEventListener('visibilitychange', visibility, opts);
      context.addEventListener('statechange', interrupted, opts);
      recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      recorder.onerror = e => fail(e.error || new Error('Video encoder failed at this resolution.'));
      recorder.onstop = () => {
        if (failed) return;
        if (!chunks.length) return reject(new Error('The encoder returned an empty file.'));
        resolve(new Blob(chunks, { type:recorder.mimeType }));
      };
      const tick = () => {
        if (failed) return;
        try {
          const time = Math.min(range.duration,context.currentTime-start);
          if (time - lastDraw >= 1/30 - 0.002) {
            draw(time); onProgress(time / range.duration); lastDraw = time;
          }
          raf = requestAnimationFrame(tick);
        } catch (error) { fail(error); }
      };
      source.onended = () => {
        cancelAnimationFrame(raf);
        if (failed) return;
        try {
          draw(range.duration); onProgress(1);
          // Give the encoder its last audio packets before closing the muxer.
          encoderTail = setTimeout(() => { if (!failed && recorder.state === 'recording') recorder.stop(); }, 120);
        } catch (error) { fail(error); }
      };
      try {
        if (signal.aborted) return abort();
        if (document.hidden) { return fail(new Error('Make the studio tab visible before rendering.')); }
        // Encoders can take several hundred milliseconds to negotiate a video
        // track. Wait for startup before playing the first sample of the song.
        recorder.onstart = () => {
          clearTimeout(startTimeout);
          if (failed) return;
          try {
            start = context.currentTime;
            source.start(start,range.start,range.duration);
            raf = requestAnimationFrame(tick);
          } catch (error) { fail(error); }
        };
        startTimeout = setTimeout(() => fail(new Error('The video encoder did not start. Try another resolution or browser.')), 15000);
        recorder.start(1000);
        draw(0);
      } catch (error) { fail(error); }
    });
    return blob;
  } finally {
    listeners.abort(); clearTimeout(encoderTail); clearTimeout(startTimeout);
    cancelAnimationFrame(raf);
    if (source) { source.onended = null; try { source.stop(); } catch {} source.disconnect(); }
    if (recorder?.state === 'recording') recorder.stop();
    stream?.getTracks().forEach(t => t.stop());
    destination?.disconnect();
    renderer.dispose(); canvas.width = surface.width = 1;
  }
}
