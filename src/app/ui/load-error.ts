import { Component, input, output } from '@angular/core';
import { TranslatePipe } from '../core/i18n/i18n';
import { MessageKey } from '../core/i18n/messages';

/** In place of a screen that could not be loaded: why, and a button to try again. */
@Component({
  selector: 'sq-load-error',
  imports: [TranslatePipe],
  template: `
    <section class="card box" role="alert" data-testid="load-error">
      <h2>{{ 'app.loadFailed' | t }}</h2>
      <p class="muted">{{ error() | t }}</p>
      <button class="btn secondary" type="button" (click)="retry.emit()">
        {{ 'app.retry' | t }}
      </button>
    </section>
  `,
  styles: `
    .box {
      padding: 16px;
      margin: 16px 0;
    }
    h2 {
      font-size: 18px;
      margin: 0 0 6px;
    }
    p {
      margin: 0;
    }
  `,
})
export class LoadError {
  readonly error = input.required<MessageKey>();
  readonly retry = output<void>();
}
