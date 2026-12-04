import { Component, effect, inject, input, output, signal, untracked } from '@angular/core';
import { Households, InvitePreview } from '../../core/households';
import { TranslatePipe } from '../../core/i18n/i18n';

/** "Alex invites you to join the household Alex & Sam", or why the code is no good. */
@Component({
  selector: 'sq-invite-banner',
  imports: [TranslatePipe],
  template: `
    @switch (state()) {
      @case ('loading') {
        <p class="banner muted">{{ 'invite.checking' | t }}</p>
      }
      @case ('invalid') {
        <p class="banner warn" role="alert">{{ 'invite.invalid' | t }}</p>
      }
      @default {
        <p class="banner" data-testid="invite-banner">
          @if (preview()?.inviterName) {
            {{
              'invite.banner'
                | t: { inviter: preview()!.inviterName, household: preview()!.householdName }
            }}
          } @else {
            {{ 'invite.bannerNoName' | t: { household: preview()!.householdName } }}
          }
        </p>
      }
    }
  `,
})
export class InviteBanner {
  private readonly households = inject(Households);

  readonly code = input.required<string>();
  readonly checked = output<boolean>();
  /** What the invitation leads to, once read (null when the code is no good). */
  readonly loaded = output<InvitePreview | null>();

  protected readonly state = signal<'loading' | 'valid' | 'invalid'>('loading');
  protected readonly preview = signal<InvitePreview | null>(null);

  constructor() {
    // The same banner stays when only the code in the address changes.
    effect(() => {
      const code = this.code();
      untracked(() => void this.check(code));
    });
  }

  /** Counts checks: only the latest one shows its result. */
  private checks = 0;

  private async check(code: string): Promise<void> {
    const check = ++this.checks;
    this.state.set('loading');
    let preview: InvitePreview | null = null;
    try {
      preview = await this.households.preview(code);
    } catch {
      preview = null;
    }
    if (check !== this.checks) {
      return;
    }
    this.preview.set(preview);
    this.state.set(preview ? 'valid' : 'invalid');
    this.loaded.emit(preview);
    this.checked.emit(preview !== null);
  }
}
