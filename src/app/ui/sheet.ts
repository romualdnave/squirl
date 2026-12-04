import { Component, HostListener, input, output } from '@angular/core';
import { TranslatePipe } from '../core/i18n/i18n';

/** A bottom sheet over the page, closed by its button, the backdrop or Escape. */
@Component({
  selector: 'sq-sheet',
  imports: [TranslatePipe],
  template: `
    <div class="scrim" (click)="closed.emit()"></div>
    <section class="sheet" role="dialog" aria-modal="true" [attr.aria-label]="heading()">
      <div class="grab"></div>
      <header>
        <div>
          <ng-content select="[sheet-before]" />
          <h2>{{ heading() }}</h2>
          <ng-content select="[sheet-tag]" />
        </div>
        <button
          type="button"
          class="close"
          (click)="closed.emit()"
          [attr.aria-label]="'app.close' | t"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.4"
            stroke-linecap="round"
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </header>
      <div class="body"><ng-content /></div>
    </section>
  `,
  styles: `
    :host {
      position: fixed;
      inset: 0;
      z-index: 20;
      display: flex;
      flex-direction: column;
      justify-content: flex-end;
    }
    .scrim {
      position: absolute;
      inset: 0;
      background: rgb(30 28 24 / 0.38);
    }
    .sheet {
      position: relative;
      width: 100%;
      max-width: 560px;
      max-height: 92dvh;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      background: var(--paper);
      border-radius: 24px 24px 0 0;
      padding: 8px 20px calc(20px + env(safe-area-inset-bottom));
    }
    .grab {
      width: 40px;
      height: 4px;
      border-radius: 4px;
      background: var(--line-strong);
      margin: 4px auto 12px;
    }
    header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
    }
    h2 {
      font-size: 26px;
      margin: 0 0 6px;
    }
    .close {
      flex: none;
      width: 36px;
      height: 36px;
      border-radius: 50%;
      border: 0;
      background: var(--line-soft);
      color: var(--ink);
      display: grid;
      place-items: center;
      cursor: pointer;
    }
    .body {
      overflow-y: auto;
      margin: 0 -20px;
      padding: 0 20px;
    }
  `,
})
export class Sheet {
  readonly heading = input.required<string>();
  readonly closed = output<void>();

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    this.closed.emit();
  }
}
