import { TestBed } from '@angular/core/testing';
import { WindowService } from '@lyri-cast/common-browser';
import { WindowChromeService } from './window-chrome.service';

jest.mock('@lyri-cast/common-browser', () => ({ WindowService: class {} }));

describe('Window chrome browser bridge', () => {
  const context = {
    getMainWindowChrome: jest.fn(() => Promise.resolve({ customControls: true })),
    minimizeMainWindow: jest.fn(), closeMainWindow: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    context.getMainWindowChrome.mockResolvedValue({ customControls: true });
    TestBed.configureTestingModule({ providers: [
      { provide: WindowService, useValue: { hasElectron: true, electronContext: context } },
    ] });
  });
  afterEach(() => TestBed.resetTestingModule());

  it('shows production controls after main-process confirmation and calls only preload methods', async () => {
    const service = TestBed.inject(WindowChromeService);
    expect(service.enabled()).toBe(false);
    await Promise.resolve();
    expect(service.enabled()).toBe(true);
    service.minimize(); service.close();
    expect(context.minimizeMainWindow).toHaveBeenCalledTimes(1);
    expect(context.closeMainWindow).toHaveBeenCalledTimes(1);
  });

  it('keeps native controls for development and casting windows', async () => {
    context.getMainWindowChrome.mockResolvedValue({ customControls: false });
    const service = TestBed.inject(WindowChromeService);
    await Promise.resolve();
    expect(service.enabled()).toBe(false);
  });

  it('supports an older preload without window-control methods', async () => {
    TestBed.overrideProvider(WindowService, { useValue: { hasElectron: true, electronContext: {} } });
    const service = TestBed.inject(WindowChromeService);
    await Promise.resolve();
    expect(service.enabled()).toBe(false);
    expect(() => { service.minimize(); service.close(); }).not.toThrow();
  });

  it('does not render desktop controls in a plain browser', async () => {
    TestBed.overrideProvider(WindowService, { useValue: { hasElectron: false, electronContext: context } });
    const service = TestBed.inject(WindowChromeService);
    await Promise.resolve();
    expect(service.enabled()).toBe(false);
    expect(context.getMainWindowChrome).not.toHaveBeenCalled();
  });
});
