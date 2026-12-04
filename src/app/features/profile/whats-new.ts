import { Component, OnInit, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { isUnread, releases } from '../../core/changelog';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { WhatsNew as Notes } from '../../core/whats-new';

/** The patch notes, newest first. Opening them marks them as read. */
@Component({
  selector: 'sq-whats-new',
  imports: [RouterLink, TranslatePipe],
  template: `
    <nav class="topbar">
      <a routerLink="/profile" class="back">
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M15 6l-6 6 6 6" />
        </svg>
        {{ 'profile.title' | t }}
      </a>
    </nav>
    <h1>{{ 'notes.title' | t }}</h1>
    <p class="muted">{{ 'notes.blurb' | t }}</p>

    @for (release of shown(); track release.version) {
      <section class="card release" [attr.data-version]="release.version">
        <div class="head">
          <span class="version">{{ release.version }}</span>
          <span class="muted">{{ release.date }}</span>
          @if (release.unread) {
            <span class="new">{{ 'notes.new' | t }}</span>
          }
        </div>
        <h2>{{ release.title }}</h2>
        <ul>
          @for (item of release.items; track $index) {
            <li>{{ item }}</li>
          }
        </ul>
      </section>
    }
  `,
  styles: `
    .release {
      padding: 16px;
      margin: 16px 0;
    }
    .head {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 14px;
    }
    .version {
      font-weight: 700;
      color: var(--pen-dark);
      font-variant-numeric: tabular-nums;
    }
    .new {
      margin-left: auto;
      padding: 2px 10px;
      border-radius: 99px;
      background: var(--pen-soft);
      color: var(--pen-dark);
      font-weight: 700;
      font-size: 12px;
    }
    h2 {
      font-size: 18px;
      margin: 8px 0 6px;
    }
    ul {
      margin: 0;
      padding-left: 1.2em;
    }
    li + li {
      margin-top: 4px;
    }
  `,
})
export class WhatsNew implements OnInit {
  private readonly i18n = inject(I18n);
  private readonly notes = inject(Notes);

  /** What was unread on opening keeps its tag while shown, though it is now read. */
  private readonly seenBefore = this.notes.lastSeen();

  protected readonly shown = computed(() => {
    const lang = this.i18n.lang();
    const format = new Intl.DateTimeFormat(this.i18n.locale(), {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    return releases.map((release) => ({
      version: release.version,
      date: format.format(new Date(`${release.date}T12:00:00`)),
      unread: isUnread(release.version, this.seenBefore),
      ...release[lang],
    }));
  });

  ngOnInit(): void {
    void this.notes.markRead();
  }
}
