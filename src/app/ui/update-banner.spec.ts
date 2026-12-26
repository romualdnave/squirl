import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SwUpdate, VersionEvent } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { I18n } from '../core/i18n/i18n';
import { RELOAD, UpdateBanner } from './update-banner';

function setup(isEnabled = true) {
  const versionUpdates = new Subject<VersionEvent>();
  const unrecoverable = new Subject<{ type: 'UNRECOVERABLE_STATE'; reason: string }>();
  const updates = {
    isEnabled,
    versionUpdates,
    unrecoverable,
    checkForUpdate: vi.fn(async () => false),
    activateUpdate: vi.fn(async () => true),
  };
  const reload = vi.fn();
  TestBed.configureTestingModule({
    imports: [UpdateBanner],
    providers: [
      { provide: SwUpdate, useValue: updates },
      { provide: RELOAD, useValue: reload },
    ],
  });
  TestBed.inject(I18n).use('fr');
  const fixture = TestBed.createComponent(UpdateBanner);
  fixture.detectChanges();
  return { fixture, updates, reload, versionUpdates, unrecoverable };
}

const ready: VersionEvent = {
  type: 'VERSION_READY',
  currentVersion: { hash: 'a' },
  latestVersion: { hash: 'b' },
};

describe('UpdateBanner', () => {
  it('offers to switch to a downloaded version, then reloads', async () => {
    const { fixture, updates, reload, versionUpdates } = setup();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('[role=status]')).toBeNull();

    versionUpdates.next({ type: 'VERSION_DETECTED', version: { hash: 'b' } });
    fixture.detectChanges();
    expect(page.querySelector('[role=status]')).toBeNull();

    versionUpdates.next(ready);
    fixture.detectChanges();
    expect(page.querySelector('[role=status]')?.textContent).toContain(
      'Une nouvelle version de Squirl est prête.',
    );
    page.querySelector('button')!.click();
    await fixture.whenStable();
    expect(updates.activateUpdate).toHaveBeenCalled();
    expect(reload).toHaveBeenCalled();
  });

  it('keeps the button at its own size, beside the message', () => {
    // The shared button style of src/styles.css: full width, margin on top.
    const shared = document.createElement('style');
    shared.textContent = '.btn { width: 100%; min-height: 50px; margin-top: 16px; }';
    document.head.append(shared);
    try {
      const { fixture, versionUpdates } = setup();
      versionUpdates.next(ready);
      fixture.detectChanges();
      const button = (fixture.nativeElement as HTMLElement).querySelector('button')!;
      const style = getComputedStyle(button);
      expect(style.width).not.toBe('100%');
      expect(style.marginTop).toBe('0px');
      expect(style.minHeight).toBe('44px');
      expect(style.flexShrink).toBe('0');
    } finally {
      shared.remove();
    }
  });

  it('looks for a new version when the app opens, and when it comes back to the foreground', () => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    const { updates } = setup();
    expect(updates.checkForUpdate).toHaveBeenCalledTimes(1);
    TestBed.inject(DOCUMENT).dispatchEvent(new Event('visibilitychange'));
    expect(updates.checkForUpdate).toHaveBeenCalledTimes(2);
  });

  it('reloads from the network when the cache is broken', () => {
    const { reload, unrecoverable } = setup();
    unrecoverable.next({ type: 'UNRECOVERABLE_STATE', reason: 'gone' });
    expect(reload).toHaveBeenCalled();
  });

  it('does nothing without a service worker', () => {
    const { fixture, updates, versionUpdates } = setup(false);
    versionUpdates.next(ready);
    TestBed.inject(DOCUMENT).dispatchEvent(new Event('visibilitychange'));
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[role=status]')).toBeNull();
    expect(updates.checkForUpdate).not.toHaveBeenCalled();
  });
});
