import { TestBed } from '@angular/core/testing';
import { MonthlyAppearanceService } from './monthly-appearance.service';
import { MonthlyBackgroundComponent } from './monthly-background.component';

describe('Monthly background progressive loading', () => {
  let image: HTMLImageElement;
  let finishDecode: () => void;

  beforeEach(() => {
    image = document.createElement('img');
    const decoded = new Promise<void>(resolve => { finishDecode = resolve; });
    Object.defineProperty(image, 'decode', { value: jest.fn(() => decoded) });
    jest.spyOn(window, 'Image').mockImplementation(() => image);
    TestBed.configureTestingModule({ imports: [MonthlyBackgroundComponent] });
  });

  afterEach(() => { TestBed.resetTestingModule(); jest.restoreAllMocks(); });

  it('shows an inline preview immediately and waits for full image decoding', async () => {
    const fixture = TestBed.createComponent(MonthlyBackgroundComponent);
    fixture.detectChanges();
    const appearance = TestBed.inject(MonthlyAppearanceService);
    expect(appearance.preview).toMatch(/^data:image\/jpeg;base64,/);
    expect(appearance.fullImageReady()).toBe(false);
    expect(fixture.nativeElement.querySelector('.monthly-image--ready')).toBeNull();
    image.dispatchEvent(new Event('load'));
    expect(appearance.fullImageReady()).toBe(false);
    finishDecode();
    await Promise.resolve();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.monthly-image--full.monthly-image--ready')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.monthly-image--preview.monthly-image--hidden')).not.toBeNull();
  });

  it('keeps the preview if the full image fails to load', () => {
    const fixture = TestBed.createComponent(MonthlyBackgroundComponent);
    fixture.detectChanges();
    image.dispatchEvent(new Event('error'));
    expect(TestBed.inject(MonthlyAppearanceService).fullImageReady()).toBe(false);
    expect(fixture.nativeElement.querySelector('.monthly-image--preview.monthly-image--hidden')).toBeNull();
  });

  it('does not update a destroyed application when decoding finishes late', async () => {
    const appearance = TestBed.inject(MonthlyAppearanceService);
    image.dispatchEvent(new Event('load'));
    TestBed.resetTestingModule();
    finishDecode();
    await Promise.resolve();
    expect(appearance.fullImageReady()).toBe(false);
  });
});
