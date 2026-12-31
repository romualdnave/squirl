import { Injectable, inject } from '@angular/core';
import { Router, UrlTree } from '@angular/router';
import { monthName } from '../budget/month-key';
import { Households } from './households';
import { I18n } from './i18n/i18n';
import { MessageKey } from './i18n/messages';
import { MonthReturn } from './month-return';
import { NoticesReturn } from './notices-return';
import { ProfileReturn } from './profile-return';

/** What the header shows on an inner screen, in place of the brand. */
export interface Head {
  /** Null on the profile, which shows the account's name in the page. */
  title: string | null;
  back: { link: UrlTree; label: string };
}

const monthScreen = /^\/month\/([^/]+)(\/split)?$/;

/** The screens' names, as their titles and the links back to them give them. */
const names: Record<string, MessageKey> = {
  '/start': 'profile.backHome',
  '/create': 'create.title',
  '/home': 'month.back',
  '/months': 'months.title',
  '/treasury': 'treasury.title',
  '/treasury/history': 'treasury.history',
  '/household': 'settings.title',
  '/categories': 'categories.title',
  '/profile': 'profile.title',
  '/notices': 'notif.title',
  '/notifications': 'notif.settings',
  '/whats-new': 'notes.title',
};

/** Where each inner screen leads back; the others depend on the way in. */
const parents: Record<string, string> = {
  '/months': '/home',
  '/treasury': '/home',
  '/treasury/history': '/treasury',
  '/household': '/home',
  '/categories': '/household',
};

/**
 * The header of the inner screens: a chevron back, and the screen's title. The
 * home and the screens before it have none, and keep the brand.
 */
@Injectable({ providedIn: 'root' })
export class PageHead {
  private readonly router = inject(Router);
  private readonly i18n = inject(I18n);
  private readonly households = inject(Households);
  private readonly monthReturn = inject(MonthReturn);
  private readonly profileReturn = inject(ProfileReturn);
  private readonly noticesReturn = inject(NoticesReturn);

  /** The header of the screen at `path`, or null when it keeps the brand. */
  of(path: string): Head | null {
    const url = this.parent(path);
    if (!url) {
      return null;
    }
    return {
      title: path === '/profile' ? null : this.name(path),
      back: { link: this.router.parseUrl(url), label: this.name(url.split(/[?#]/)[0]) ?? '' },
    };
  }

  private parent(path: string): string | null {
    // The screen the profile, or the notifications, was opened from; else home.
    if (path === '/profile') {
      return this.known(this.profileReturn.url());
    }
    if (path === '/notices') {
      return this.known(this.noticesReturn.url());
    }
    if (this.noticesReturn.leadsBack(path)) {
      return '/notices';
    }
    if (path === '/notifications' || path === '/whats-new') {
      return '/profile';
    }
    const month = monthScreen.exec(path);
    if (month) {
      return month[2] ? `/month/${month[1]}` : this.monthReturn.fromList() ? '/months' : '/home';
    }
    return parents[path] ?? null;
  }

  private known(url: string | null): string {
    return url && this.name(url.split(/[?#]/)[0])
      ? url
      : this.households.current()
        ? '/home'
        : '/start';
  }

  private name(path: string): string | null {
    const month = monthScreen.exec(path);
    if (month) {
      return month[2] ? this.i18n.t('split.title') : monthName(month[1], this.i18n.locale());
    }
    if (path.startsWith('/join/')) {
      return this.i18n.t('start.join');
    }
    return names[path] ? this.i18n.t(names[path]) : null;
  }
}
