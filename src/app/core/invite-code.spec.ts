import { pendingInvite, readInviteCode } from './invite-code';

describe('readInviteCode', () => {
  it('reads a code or a link', () => {
    expect(readInviteCode(' Acorn-Maple-Fern-Oak-Ivy-4172 ')).toBe('acorn-maple-fern-oak-ivy-4172');
    expect(readInviteCode('https://example.org/squirl/#/join/oak-fern-ivy-elm-fig-1234')).toBe(
      'oak-fern-ivy-elm-fig-1234',
    );
  });

  it('still reads the shorter codes sent before', () => {
    expect(readInviteCode(' Acorn-Maple-Fern-4172 ')).toBe('acorn-maple-fern-4172');
    expect(readInviteCode('https://example.org/squirl/#/join/oak-fern-ivy-1234')).toBe(
      'oak-fern-ivy-1234',
    );
  });

  it('rejects anything else', () => {
    expect(readInviteCode('')).toBeNull();
    expect(readInviteCode('acorn-417')).toBeNull();
    expect(readInviteCode('acorn-maple-fern-417')).toBeNull();
    expect(readInviteCode('acorn-maple-417')).toBeNull();
    expect(readInviteCode('acorn-maple-fern-oak-4172')).toBeNull();
    expect(readInviteCode('acorn-maple-fern-oak-ivy-41723')).toBeNull();
    expect(readInviteCode('hello world')).toBeNull();
  });
});

describe('pendingInvite', () => {
  it('keeps a code on the device until cleared', () => {
    pendingInvite.set('oak-fern-123');
    expect(pendingInvite.get()).toBe('oak-fern-123');
    pendingInvite.clear();
    expect(pendingInvite.get()).toBeNull();
  });
});
