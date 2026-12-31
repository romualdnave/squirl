import {
  Component,
  DOCUMENT,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink, UrlTree } from '@angular/router';
import { noticeText } from '../../../../supabase/functions/_shared/texts';
import { Auth } from '../../core/auth';
import { errorMessage } from '../../core/errors';
import { Households } from '../../core/households';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { Live } from '../../core/live';
import { Notices } from '../../core/notices';
import { NoticesReturn, fromNotice } from '../../core/notices-return';
import { WhatsNew } from '../../core/whats-new';
import { LoadError } from '../../ui/load-error';
import { Skeleton } from '../../ui/skeleton';
import { groupName, unbroken, when } from './notice-groups';
import { NoticeIcon } from './notice-icon';

/** What the other member did: their initial marks it. */
const theirs = new Set(['N1', 'N3', 'N4', 'N7', 'N8', 'N9', 'N10']);

interface Row {
  id: string;
  type: string;
  initial: string;
  title: string;
  body: string;
  date: Date;
  when: string;
  link: UrlTree;
  fresh: boolean;
}

/** The member's notifications of the last 90 days, latest first. Opening it reads them all. */
@Component({
  selector: 'sq-notices',
  imports: [RouterLink, TranslatePipe, LoadError, NoticeIcon, Skeleton],
  template: `
    @if (error(); as error) {
      <sq-load-error [error]="error" (retry)="load()" />
    } @else if (groups(); as groups) {
      @for (group of groups; track group.name) {
        <h2 class="eyebrow section-label">{{ group.name }}</h2>
        <ul class="card rows">
          @for (row of group.rows; track row.id) {
            <li>
              <a
                [routerLink]="row.link"
                [state]="fromNotice"
                [class.fresh]="row.fresh"
                [attr.data-notice]="row.type"
              >
                <sq-notice-icon [type]="row.type" [initial]="row.initial" />
                <span class="text">
                  <b>{{ row.title }}</b>
                  <span class="body">{{ row.body }}</span>
                  <span class="when">{{ row.when }}</span>
                </span>
                @if (row.fresh) {
                  <span class="dot" role="img" [attr.aria-label]="'notif.unread' | t"></span>
                }
              </a>
            </li>
          }
        </ul>
      } @empty {
        <section class="empty" data-testid="notices-empty">
          <span class="bell" aria-hidden="true">
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M6 8.5a6 6 0 0 1 12 0c0 6.5 2.7 8.5 2.7 8.5H3.3S6 15 6 8.5" />
              <path d="M10.2 20.5a2.1 2.1 0 0 0 3.6 0" />
            </svg>
          </span>
          <h2>{{ 'notif.emptyTitle' | t }}</h2>
          <p class="muted">
            @if (other(); as name) {
              {{ 'notif.emptyBody' | t: { name: name } }}
            } @else {
              {{ 'notif.emptyBodyAlone' | t }}
            }
          </p>
        </section>
      }
      @if (groups.length) {
        <p class="kept">{{ 'notif.kept' | t }}</p>
      }
    } @else {
      <sq-skeleton>
        <div class="section-label"><i class="sk" style="width: 84px; height: 9px"></i></div>
        <div class="card rows">
          @for (width of placeholders; track $index) {
            <div class="placeholder">
              <i class="sk round"></i>
              <span class="text">
                <i class="sk" style="height: 13px" [style.width.px]="width"></i>
                <i class="sk" style="width: 200px; height: 11px"></i>
                <i class="sk" style="width: 60px; height: 10px"></i>
              </span>
            </div>
          }
        </div>
      </sq-skeleton>
    }
  `,
  styles: `
    .section-label:first-child {
      margin-top: 4px;
    }
    h2.section-label {
      font-family: var(--font-text);
      line-height: 1.5;
    }
    a,
    .placeholder {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      padding: 12px 14px;
      color: inherit;
      line-height: 1.35;
      text-decoration: none;
    }
    .placeholder + .placeholder {
      border-top: 1px solid var(--line-soft);
    }
    .placeholder .text {
      gap: 9px;
      padding: 3px 0;
    }
    .round {
      flex: none;
      width: 36px;
      height: 36px;
      border-radius: 50%;
    }
    .fresh {
      background: #ecf3e8;
    }
    .text {
      display: flex;
      flex: 1;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    b {
      font-weight: 600;
    }
    .body {
      color: #5a564d;
      font-size: 14px;
      text-wrap: pretty;
    }
    .when,
    .kept {
      color: var(--muted);
      font-size: 13px;
    }
    .kept {
      margin: 14px 4px 28px;
    }
    .dot {
      flex: none;
      width: 10px;
      height: 10px;
      margin-top: 7px;
      border-radius: 50%;
      background: var(--pen);
    }
    .empty {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      padding: 120px 24px 0;
      text-align: center;
    }
    .empty h2,
    .empty p {
      margin: 0;
      text-wrap: pretty;
    }
    .empty h2 {
      font-size: 20px;
    }
    .bell {
      display: grid;
      place-items: center;
      width: 64px;
      height: 64px;
      margin-bottom: 8px;
      border-radius: 50%;
      background: var(--pen-soft);
      color: var(--pen-dark);
    }
  `,
})
export class NoticesPage implements OnInit {
  private readonly notices = inject(Notices);
  private readonly notes = inject(WhatsNew);
  private readonly back = inject(NoticesReturn);
  private readonly live = inject(Live);
  private readonly households = inject(Households);
  private readonly auth = inject(Auth);
  private readonly i18n = inject(I18n);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly window = inject(DOCUMENT).defaultView;

  protected readonly fromNotice = fromNotice;
  protected readonly placeholders = [150, 190, 170, 210, 160];
  protected readonly error = signal<MessageKey | null>(null);

  /** The other member's first name, for the empty list. */
  protected readonly other = computed(
    () =>
      this.households.current()?.members.find((m) => m.userId !== this.auth.user()?.id)
        ?.displayName,
  );

  private readonly rows = computed<Row[] | null>(() => {
    const list = this.notices.list();
    if (!list) {
      return null;
    }
    const lang = this.i18n.lang();
    const fresh = this.notices.fresh();
    const rows = list.flatMap((notice) => {
      const text = noticeText(notice, lang);
      if (!text) {
        return [];
      }
      const data = notice.entries.at(-1);
      return this.row(
        notice.id,
        notice.type,
        theirs.has(notice.type) ? String(data?.author ?? data?.name ?? '') : '',
        text,
        new Date(notice.createdAt),
        fresh.has(notice.id),
      );
    });
    const release = this.notes.announced();
    if (release) {
      const row = this.row(
        'release',
        'release',
        '',
        {
          title: this.i18n.t('notif.release', { version: release.version }),
          body: release[lang].title,
          url: '#/whats-new',
        },
        new Date(`${release.date}T12:00:00`),
        this.notices.freshRelease(),
      );
      row.when = this.i18n.t('notif.releaseWhen');
      const after = rows.findIndex((r) => r.date <= row.date);
      rows.splice(after < 0 ? rows.length : after, 0, row);
    }
    return rows;
  });

  protected readonly groups = computed(() => {
    const now = new Date();
    const groups: { name: string; rows: Row[] }[] = [];
    for (const row of this.rows() ?? []) {
      const name = groupName(row.date, now, this.i18n.locale(), (k, p) => this.i18n.t(k, p));
      if (groups.at(-1)?.name === name) {
        groups.at(-1)!.rows.push(row);
      } else {
        groups.push({ name, rows: [row] });
      }
    }
    return this.rows() && groups;
  });

  constructor() {
    // Notifications that come while the list is shown join it.
    const start = untracked(() => [this.live.version(), this.live.notices()].join());
    effect(() => {
      if ([this.live.version(), this.live.notices()].join() !== start) {
        untracked(() => void this.load());
      }
    });
  }

  /** The navigation has ended by then: `returning` is about this opening. */
  ngOnInit(): void {
    if (this.back.returning()) {
      const { scroll } = this.back;
      afterNextRender(() => this.window?.scrollTo(0, scroll), { injector: this.injector });
    } else {
      this.notices.visit();
    }
    void this.load();
  }

  protected async load(): Promise<void> {
    this.error.set(null);
    try {
      await this.notices.load();
    } catch (error) {
      // What is already shown stays.
      if (!this.notices.list()) {
        this.error.set(errorMessage(error));
      }
    }
  }

  private row(
    id: string,
    type: string,
    who: string,
    text: { title: string; body: string; url: string },
    date: Date,
    fresh: boolean,
  ): Row {
    return {
      id,
      type,
      initial: who.charAt(0).toUpperCase(),
      title: unbroken(text.title),
      body: unbroken(text.body),
      date,
      when: when(date, new Date(), this.i18n.locale(), (k, p) => this.i18n.t(k, p)),
      link: this.router.parseUrl(text.url.slice(1)),
      fresh,
    };
  }
}
