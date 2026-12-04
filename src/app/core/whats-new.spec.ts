import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Auth } from './auth';
import { latestRelease } from './changelog';
import { WhatsNew } from './whats-new';

function setup(metadata: Record<string, unknown> | null) {
  const user = signal(metadata ? { id: 'u', user_metadata: metadata } : null);
  const updateMetadata = vi.fn(async (values: Record<string, unknown>) => {
    user.set({ id: 'u', user_metadata: { ...user()!.user_metadata, ...values } });
  });
  TestBed.configureTestingModule({
    providers: [{ provide: Auth, useValue: { user, updateMetadata } }],
  });
  return { notes: TestBed.inject(WhatsNew), updateMetadata };
}

describe('WhatsNew', () => {
  it('has nothing to read for an account up to date', () => {
    const { notes } = setup({ lastSeenRelease: latestRelease });
    expect(notes.unread()).toBe(false);
  });

  it('marks the latest release as read in the account', async () => {
    const { notes, updateMetadata } = setup({ name: 'Sam' });
    expect(notes.unread()).toBe(true);
    await notes.markRead();
    expect(updateMetadata).toHaveBeenCalledWith({ lastSeenRelease: latestRelease });
    expect(notes.unread()).toBe(false);

    await notes.markRead();
    expect(updateMetadata).toHaveBeenCalledTimes(1);
  });

  it('shows nothing when signed out', () => {
    expect(setup(null).notes.unread()).toBe(false);
  });
});
