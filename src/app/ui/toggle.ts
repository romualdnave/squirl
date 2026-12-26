import { Component, input, output } from '@angular/core';

/** An on/off switch with its label and an optional hint. */
@Component({
  selector: 'sq-toggle',
  template: `
    <label class="toggle">
      <span class="text">
        <span class="label-text">{{ label() }}</span>
        @if (hint()) {
          <small class="muted">{{ hint() }}</small>
        }
      </span>
      @if (pending()) {
        <i class="sk unknown"></i>
      } @else {
        <input
          type="checkbox"
          role="switch"
          [checked]="on()"
          [disabled]="disabled()"
          (change)="changed.emit($any($event.target).checked)"
        />
      }
    </label>
  `,
  styles: `
    .toggle {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-height: 56px;
      margin: 0;
      padding: 10px 16px;
      font-weight: 400;
      font-size: 16px;
      cursor: pointer;
    }
    .text {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .label-text {
      font-weight: 600;
    }
    small {
      font-size: 13px;
    }
    .unknown {
      width: 46px;
      height: 28px;
      border-radius: 99px;
    }
    input {
      appearance: none;
      flex: none;
      position: relative;
      width: 46px;
      min-height: 0;
      height: 28px;
      padding: 0;
      border: 0;
      border-radius: 99px;
      background: var(--line-strong);
      cursor: pointer;
      transition: background 0.15s;
    }
    input::after {
      content: '';
      position: absolute;
      top: 3px;
      left: 3px;
      width: 22px;
      height: 22px;
      border-radius: 50%;
      background: var(--card);
      box-shadow: 0 1px 2px rgb(0 0 0 / 0.25);
      transition: transform 0.15s;
    }
    input:checked {
      background: var(--pen);
    }
    input:checked::after {
      transform: translateX(18px);
    }
    input:disabled {
      opacity: 0.6;
      cursor: default;
    }
  `,
})
export class Toggle {
  readonly label = input.required<string>();
  readonly hint = input('');
  readonly on = input(false);
  /** Not known yet whether it is on: a placeholder stands for the switch. */
  readonly pending = input(false);
  readonly disabled = input(false);
  readonly changed = output<boolean>();
}
