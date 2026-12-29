import { screenOf } from './screen-of';

describe('screenOf', () => {
  it('tells the screen an address leads to', () => {
    expect(screenOf('/')).toEqual({ name: 'home' });
    expect(screenOf('/home')).toEqual({ name: 'home' });
    expect(screenOf('/categories?from=2026-12')).toEqual({ name: 'categories' });
    expect(screenOf('/treasury')).toEqual({ name: 'treasury' });
    expect(screenOf('/treasury/history')).toEqual({ name: 'history' });
    expect(screenOf('/month/2026-12?line=1')).toEqual({ name: 'month', key: '2026-12' });
    expect(screenOf('/month/2026-12/split')).toEqual({ name: 'split', key: '2026-12' });
  });

  it('knows no placeholders for the others', () => {
    expect(screenOf('/profile')).toBeNull();
    expect(screenOf('/join/ABC')).toBeNull();
    expect(screenOf('/month/next')).toBeNull();
  });
});
