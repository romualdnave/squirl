import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Households } from '../core/households';
import { I18n } from '../core/i18n/i18n';
import { Notices } from '../core/notices';
import { Bell } from './bell';

describe('Bell', () => {
  it('says how many notifications are unread, up to 9', () => {
    const unread = signal(0);
    TestBed.configureTestingModule({
      imports: [Bell],
      providers: [
        provideRouter([]),
        { provide: Households, useValue: { current: signal(null) } },
        { provide: Notices, useValue: { unread } },
      ],
    });
    TestBed.inject(I18n).use('fr');
    const fixture = TestBed.createComponent(Bell);
    const look = (count: number) => {
      unread.set(count);
      fixture.detectChanges();
      const link = (fixture.nativeElement as HTMLElement).querySelector('a')!;
      return [link.getAttribute('aria-label'), link.querySelector('.count')?.textContent ?? null];
    };
    expect(look(0)).toEqual(['Notifications', null]);
    expect(look(1)).toEqual(['Notifications, 1 non lue', '1']);
    expect(look(9)).toEqual(['Notifications, 9 non lues', '9']);
    expect(look(12)).toEqual(['Notifications, 12 non lues', '9+']);
  });

  it('gives no settings on the list without a household', () => {
    TestBed.configureTestingModule({
      imports: [Bell],
      providers: [
        provideRouter([]),
        { provide: Households, useValue: { current: signal(null) } },
        { provide: Notices, useValue: { unread: signal(0) } },
      ],
    });
    const fixture = TestBed.createComponent(Bell);
    fixture.componentRef.setInput('list', true);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('a')).toBeNull();
  });
});
