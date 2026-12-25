jest.mock('electron', () => ({ ipcRenderer: { invoke: jest.fn().mockResolvedValue(undefined) } }));

describe('NDI audio capture lifecycle', () => {
  const globals = ['navigator', 'window', 'AudioContext', 'MediaStream'];
  const descriptors = new Map(globals.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));

  function environment() {
    const track = { readyState: 'live', stop: jest.fn(() => { track.readyState = 'ended'; }), addEventListener: jest.fn() };
    const video = { stop: jest.fn() };
    const getDisplayMedia = jest.fn().mockResolvedValue({ getAudioTracks: () => [track], getVideoTracks: () => [video] });
    const processor: {
      onaudioprocess?: ((event: { inputBuffer: { length: number; numberOfChannels: number; getChannelData: (channel: number) => Float32Array } }) => void) | null;
      connect: jest.Mock; disconnect: jest.Mock;
    } = { connect: jest.fn(), disconnect: jest.fn() };
    const source = { connect: jest.fn(), disconnect: jest.fn() };
    const windowEvents = { addEventListener: jest.fn(), removeEventListener: jest.fn() };
    class Context {
      state = 'running';
      sampleRate = 48000;
      destination = {};
      resume = jest.fn().mockResolvedValue(undefined);
      close = jest.fn(async () => { this.state = 'closed'; });
      createMediaStreamSource = jest.fn(() => source);
      createScriptProcessor = jest.fn(() => processor);
    }
    const context = new Context();
    const contextConstructor = jest.fn(() => context);
    const values = new Map<string, unknown>([
      ['navigator', { mediaDevices: { getDisplayMedia } }], ['window', windowEvents],
      ['AudioContext', contextConstructor], ['MediaStream', jest.fn()],
    ]);
    for (const [name, value] of values) Object.defineProperty(globalThis, name, { value, configurable: true });
    return { track, processor, source, context, getDisplayMedia, contextConstructor, windowEvents };
  }

  beforeEach(() => jest.resetModules());
  afterEach(() => {
    for (const name of globals) {
      const descriptor = descriptors.get(name);
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
    jest.restoreAllMocks();
  });

  it('coalesces simultaneous starts and reuses the existing live capture', async () => {
    const env = environment();
    const { startNdiAudioCapture } = await import('./ndi-audio.preload');
    await Promise.all([startNdiAudioCapture(), startNdiAudioCapture()]);
    await startNdiAudioCapture();
    expect(env.getDisplayMedia).toHaveBeenCalledTimes(1);
    expect(env.contextConstructor).toHaveBeenCalledTimes(1);
    expect(env.processor.connect).toHaveBeenCalledTimes(1);
  });

  it('duplicates mono input into both planar channels and releases the graph on pagehide', async () => {
    const env = environment();
    const { ipcRenderer } = await import('electron');
    const { startNdiAudioCapture } = await import('./ndi-audio.preload');
    await startNdiAudioCapture();
    const samples = new Float32Array(1024).fill(0.25);
    env.processor.onaudioprocess?.({ inputBuffer: { length: 1024, numberOfChannels: 1, getChannelData: () => samples } });
    const call = jest.mocked(ipcRenderer.invoke).mock.calls[0];
    expect(call[0]).toBe('NDI_AUDIO_FRAME');
    expect(call[1]).toEqual(new Float32Array(2048).fill(0.25));
    expect(call[2]).toBe(48000);
    const hide = env.windowEvents.addEventListener.mock.calls.find(([name]) => name === 'pagehide')?.[1];
    hide();
    expect(env.track.stop).toHaveBeenCalledTimes(1);
    expect(env.source.disconnect).toHaveBeenCalledTimes(1);
    expect(env.context.close).toHaveBeenCalledTimes(1);
  });

  it('creates a fresh capture after the audio track has ended', async () => {
    const env = environment();
    const { startNdiAudioCapture } = await import('./ndi-audio.preload');
    await startNdiAudioCapture();
    env.track.readyState = 'ended';
    await startNdiAudioCapture();
    expect(env.getDisplayMedia).toHaveBeenCalledTimes(2);
    expect(env.track.stop).toHaveBeenCalledTimes(1);
  });
});
