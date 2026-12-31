import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Auth } from './auth';
import { latestRelease, releases } from './changelog';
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
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(`${releases[0].date}T18:00:00`), toFake: ['Date'] });
  });
  afterEach(() => vi.useRealTimers());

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

  it('announces the latest release once, without marking its notes as read', async () => {
    const { notes, updateMetadata } = setup({ name: 'Sam' });
    expect(notes.toAnnounce()).toBe(true);
    await notes.markAnnounced();
    expect(updateMetadata).toHaveBeenCalledWith({ announcedRelease: latestRelease });
    expect(notes.toAnnounce()).toBe(false);
    // It stays in the list, and its notes keep their tag.
    expect(notes.announced()?.version).toBe(latestRelease);
    expect(notes.unread()).toBe(true);
  });

  it('has nothing to announce once the notes were read', () => {
    const { notes } = setup({ lastSeenRelease: latestRelease });
    expect(notes.toAnnounce()).toBe(false);
    expect(notes.announced()).not.toBeNull();
  });

  it('announces a release for 90 days, and never to an account created since', () => {
    expect(
      setup({ lastSeenRelease: latestRelease, joinedRelease: latestRelease }).notes.announced(),
    ).toBeNull();
    TestBed.resetTestingModule();
    vi.setSystemTime(new Date(`${releases[0].date}T12:00:00`).getTime() + 91 * 86_400_000);
    expect(setup({ name: 'Sam' }).notes.announced()).toBeNull();
  });

  it('shows nothing when signed out', () => {
    const { notes } = setup(null);
    expect(notes.unread()).toBe(false);
    expect(notes.toAnnounce()).toBe(false);
    expect(notes.announced()).toBeNull();
  });
});
