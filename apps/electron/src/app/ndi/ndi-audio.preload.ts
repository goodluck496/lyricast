import { ipcRenderer } from 'electron';

export async function startNdiAudioCapture(): Promise<void> {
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
  processor.onaudioprocess = ({ inputBuffer }) => {
    if (sending || failed) return;
    const samples = inputBuffer.length;
    const pcm = new Float32Array(samples * 2);
    pcm.set(inputBuffer.getChannelData(0));
    pcm.set(inputBuffer.getChannelData(1), samples);
    sending = true;
    void ipcRenderer.invoke('NDI_AUDIO_FRAME', pcm, context.sampleRate).catch((error) => {
      failed = true;
      console.error('[NDI] Не удалось передать звук', error);
      track.stop();
      if (context.state !== 'closed') void context.close();
    }).finally(() => {
      sending = false;
    });
  };
  track.addEventListener('ended', () => {
    if (context.state !== 'closed') void context.close();
  }, { once: true });
  source.connect(processor);
  processor.connect(context.destination);
  try {
    await context.resume();
  } catch (error) {
    track.stop();
    if (context.state !== 'closed') await context.close();
    throw error;
  }
}
