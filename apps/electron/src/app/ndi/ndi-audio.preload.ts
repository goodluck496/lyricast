import { ipcRenderer } from 'electron';

let activeCapture: { context: AudioContext; track: MediaStreamTrack; stop: () => void } | undefined;
let startingCapture: Promise<void> | undefined;

export async function startNdiAudioCapture(): Promise<void> {
  if (startingCapture) return startingCapture;
  if (activeCapture?.track.readyState === 'live' && activeCapture.context.state !== 'closed') {
    await activeCapture.context.resume();
    return;
  }
  activeCapture?.stop();
  startingCapture = createAudioCapture().finally(() => { startingCapture = undefined; });
  return startingCapture;
}

async function createAudioCapture(): Promise<void> {
  // getDisplayMedia requires a video request. NDI video still comes from offscreen paints.
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
  const tracks = stream.getAudioTracks();
  stream.getVideoTracks().forEach((track) => track.stop());
  const track = tracks[0];
  if (!track) throw new Error('Электрон не вернул аудиодорожку окна');

  const context = new AudioContext({ sampleRate: 48000 });
  const source = context.createMediaStreamSource(new MediaStream([track]));
  // A connected output keeps the processing callback running. Its default output is silence.
  const processor = context.createScriptProcessor(1024, 2, 2);
  let sending = false;
  let failed = false;
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    failed = true;
    processor.onaudioprocess = null;
    source.disconnect();
    processor.disconnect();
    track.stop();
    window.removeEventListener('pagehide', stop);
    if (activeCapture?.context === context) activeCapture = undefined;
    if (context.state !== 'closed') void context.close().catch(error => console.warn('[NDI] Audio cleanup', error));
  };
  activeCapture = { context, track, stop };
  window.addEventListener('pagehide', stop, { once: true });
  processor.onaudioprocess = ({ inputBuffer }) => {
    if (sending || failed) return;
    const samples = inputBuffer.length;
    const pcm = new Float32Array(samples * 2);
    pcm.set(inputBuffer.getChannelData(0));
    pcm.set(inputBuffer.getChannelData(inputBuffer.numberOfChannels > 1 ? 1 : 0), samples);
    sending = true;
    void ipcRenderer.invoke('NDI_AUDIO_FRAME', pcm, context.sampleRate).catch((error) => {
      failed = true;
      console.error('[NDI] Не удалось передать звук', error);
      stop();
    }).finally(() => {
      sending = false;
    });
  };
  track.addEventListener('ended', stop, { once: true });
  source.connect(processor);
  processor.connect(context.destination);
  try {
    await context.resume();
  } catch (error) {
    stop();
    throw error;
  }
}
