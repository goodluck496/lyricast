import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { BridgeService } from '@lyri-cast/common-browser';
import { EventData } from '@lyri-cast/common-electron';
import { presenterCommand } from './presenter-keys';
import { SongBlackoutService } from './song-blackout.service';

describe('Presenter keys', () => {
  it.each([['ArrowLeft','prev'], ['ArrowUp','prev'], ['ArrowRight','next'], ['ArrowDown','next'], ['PageUp','prev'], ['PageDown','next'], ['Enter','start'], ['Tab','next'], ['Escape','pause']])('maps %s', (key, expected) => {
    expect(presenterCommand(new KeyboardEvent('keydown', { key }))).toBe(expected);
  });
  it('recognizes physical B on Russian and English layouts', () => {
    expect(presenterCommand(new KeyboardEvent('keydown', { key: 'и', code: 'KeyB' }))).toBe('blackout');
    expect(presenterCommand(new KeyboardEvent('keydown', { key: 'b' }))).toBe('blackout');
  });
  it('does not hijack text fields, native button activation, modifiers or repeats', () => {
    const input = document.createElement('input');
    const event = new KeyboardEvent('keydown', { key: 'PageDown' });
    input.dispatchEvent(event);
    expect(presenterCommand(event)).toBeNull();
    const button = document.createElement('button');
    const tab = new KeyboardEvent('keydown', { key: 'Tab' }); button.dispatchEvent(tab);
    expect(presenterCommand(tab)).toBeNull();
    expect(presenterCommand(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true }))).toBeNull();
    expect(presenterCommand(new KeyboardEvent('keydown', { key: 'PageDown', repeat: true }))).toBeNull();
    const handled = new KeyboardEvent('keydown', { key: 'PageDown', cancelable: true }); handled.preventDefault();
    expect(presenterCommand(handled)).toBeNull();
  });
  it('uses the existing blackout bridge and synchronizes incoming state', () => {
    const events = new Subject<EventData>();
    const send = jest.fn();
    TestBed.configureTestingModule({ providers: [{ provide: BridgeService, useValue: { queueEvents: events, send } }] });
    const blackout = TestBed.inject(SongBlackoutService);
    blackout.toggle(); expect(blackout.active()).toBe(true);
    expect(send).toHaveBeenLastCalledWith('BLACKOUT_ALL', { active: true });
    blackout.toggle(); expect(blackout.active()).toBe(false);
    events.next({ event: 'BLACKOUT_ALL', payload: { active: true } });
    expect(blackout.active()).toBe(true);
    events.next({ event: 'BLACKOUT_ALL', payload: { active: 'invalid' } });
    expect(blackout.active()).toBe(true);
  });
});
