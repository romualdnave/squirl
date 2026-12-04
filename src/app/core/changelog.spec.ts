import pkg from '../../../package.json';
import { compareVersions, isUnread, latestRelease, releases } from './changelog';

describe('changelog', () => {
  it('starts with the version of package.json', () => {
    expect(latestRelease).toBe(pkg.version);
  });

  it('lists releases newest first, each in both languages', () => {
    for (let i = 1; i < releases.length; i++) {
      expect(compareVersions(releases[i - 1].version, releases[i].version)).toBeGreaterThan(0);
      expect(releases[i - 1].date >= releases[i].date).toBe(true);
    }
    for (const release of releases) {
      expect(release.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(release.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      for (const notes of [release.fr, release.en]) {
        expect(notes.title.trim()).not.toBe('');
        expect(notes.items.length).toBeGreaterThan(0);
      }
      expect(release.en.items.length).toBe(release.fr.items.length);
    }
  });

  it('compares versions number by number', () => {
    expect(compareVersions('1.10.0', '1.2.10')).toBeGreaterThan(0);
    expect(compareVersions('1.0.0', '1.0')).toBe(0);
    expect(compareVersions('0.9.9', '1.0.0')).toBeLessThan(0);
  });

  it('marks releases newer than the last one read', () => {
    expect(isUnread('1.1.0', '1.0.0')).toBe(true);
    expect(isUnread('1.0.0', '1.0.0')).toBe(false);
    expect(isUnread('1.0.0', '1.1.0')).toBe(false);
    expect(isUnread('1.0.0', null)).toBe(true);
  });
});
