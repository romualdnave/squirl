import { Component } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/i18n';

@Component({
  selector: 'sq-home',
  imports: [TranslatePipe],
  template: `
    <h1>{{ 'home.title' | t }}</h1>
    <p class="muted">{{ 'home.body' | t }}</p>
  `,
  styles: `
    h1 {
      font-size: 30px;
      margin: 24px 0 8px;
    }
  `,
})
export class Home {}
