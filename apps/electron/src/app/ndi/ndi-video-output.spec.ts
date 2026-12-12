import { NdiVideoOutput } from './ndi-video-output';

const size = { width: 2, height: 2 };

function frame(color: number) {
  return {
    getSize: () => size,
    resize: () => { throw new Error('Unexpected resize'); },
    toBitmap: jest.fn(() => Buffer.alloc(16, color)),
  };
}

describe('NdiVideoOutput', () => {
  const image = frame(1);
  const write = jest.fn(async (_data: Buffer) => undefined);
  let output: NdiVideoOutput;

  beforeEach(() => {
    jest.clearAllMocks();
    output = new NdiVideoOutput({ ...size, adaptiveFps: true });
  });

  it('reuses static pixels, suppresses duplicate paints and sends motion immediately', async () => {
    await output.send(image, 1, write, 0);
    await output.send(image, 1, write, 33);
    await output.send(frame(1), 1, write, 66);
    expect(write).toHaveBeenCalledTimes(1);
    expect(image.toBitmap).toHaveBeenCalledTimes(1);
    await output.send(frame(2), 1, write, 99);
    expect(write).toHaveBeenLastCalledWith(Buffer.alloc(16, 2));
    await output.send(frame(2), 1, write, 299);
    expect(write).toHaveBeenCalledTimes(3);
  });

  it('sends the current slide on connection even during the idle interval', async () => {
    await output.send(image, 0, write, 0);
    expect(image.toBitmap).not.toHaveBeenCalled();
    await output.send(image, 1, write, 10);
    await output.send(image, 2, write, 20);
    await output.send(image, 0, write, 30);
    await output.send(image, 1, write, 40);
    expect(write).toHaveBeenCalledTimes(3);
  });

  it('sends every tick in fixed mode without copying static frames again', async () => {
    const fixed = new NdiVideoOutput(size);
    await fixed.send(image, 1, write, 0);
    await fixed.send(image, 1, write, 33);
    expect(write).toHaveBeenCalledTimes(2);
    expect(image.toBitmap).toHaveBeenCalledTimes(1);
  });

  it('avoids overlapping writes and retries a failed frame on the next tick', async () => {
    const first = output.send(image, 1, write, 0);
    await output.send(frame(2), 1, write, 33);
    await first;
    expect(write).toHaveBeenCalledTimes(1);
    write.mockRejectedValueOnce(new Error('offline'));
    const latest = frame(3);
    await expect(output.send(latest, 1, write, 66)).rejects.toThrow('offline');
    await output.send(latest, 1, write, 99);
    expect(write).toHaveBeenCalledTimes(3);
    expect(write).toHaveBeenLastCalledWith(Buffer.alloc(16, 3));
  });
});
