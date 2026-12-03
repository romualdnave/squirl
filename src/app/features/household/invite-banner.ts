import { Component, OnInit, inject, input, output, signal } from '@angular/core';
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
export class InviteBanner implements OnInit {
  private readonly households = inject(Households);

  readonly code = input.required<string>();
  readonly checked = output<boolean>();

  protected readonly state = signal<'loading' | 'valid' | 'invalid'>('loading');
  protected readonly preview = signal<InvitePreview | null>(null);

  async ngOnInit(): Promise<void> {
    try {
      const preview = await this.households.preview(this.code());
      this.preview.set(preview);
      this.state.set(preview ? 'valid' : 'invalid');
    } catch {
      this.state.set('invalid');
    }
    this.checked.emit(this.state() === 'valid');
  }
}
