import { Component, input } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/i18n';

@Component({
  selector: 'sq-missing-config',
  imports: [TranslatePipe],
  template: `
    <section class="card">
      <h1>{{ 'config.title' | t }}</h1>
      <p>{{ 'config.body' | t }}</p>
      <ul>
        @for (name of missing(); track name) {
          <li>
            <code>{{ name }}</code>
          </li>
        }
      </ul>
      <p class="muted">{{ 'config.hint' | t }}</p>
    </section>
  `,
  styles: `
    .card {
      padding: 20px;
    }
    h1 {
      font-size: 24px;
      margin: 0 0 8px;
    }
    ul {
      padding-left: 1.2em;
    }
  `,
})
export class MissingConfig {
  readonly missing = input.required<string[]>();
}
