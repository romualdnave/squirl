import { TestBed } from '@angular/core/testing';
import { ScreenShapes, defaultShapes, fitting, shapesKey, times } from './screen-shapes';

describe('ScreenShapes', () => {
  beforeEach(() => localStorage.removeItem(shapesKey));
  const shapes = () => TestBed.inject(ScreenShapes);

  it('starts from the default shapes', () => {
    expect(shapes().get('home')).toEqual(defaultShapes.home);
  });

  it('keeps each screen as it last was', () => {
    shapes().set('month', { groups: [4, 1], ask: true });
    shapes().set('categories', { count: 0 });
    expect(shapes().get('month')).toEqual({ groups: [4, 1], ask: true });
    expect(shapes().get('categories')).toEqual({ count: 0 });
    expect(shapes().get('months')).toEqual(defaultShapes.months);
  });

  it('ignores what it cannot use', () => {
    localStorage.setItem(shapesKey, '{');
    expect(shapes().get('home')).toEqual(defaultShapes.home);
    localStorage.setItem(
      shapesKey,
      JSON.stringify({
        month: { groups: ['a'] },
        split: { members: -1 },
        home: { pills: 3, push: 'yes', old: true },
      }),
    );
    expect(shapes().get('month')).toEqual(defaultShapes.month);
    expect(shapes().get('split')).toEqual(defaultShapes.split);
    expect(shapes().get('home')).toEqual({ ...defaultShapes.home, pills: 3 });
  });
});

describe('placeholder lists', () => {
  it('stop at what fits on a screen', () => {
    expect(times(3)).toEqual([0, 1, 2]);
    expect(times(400)).toHaveLength(12);
    expect(fitting([5, 0, 6, 8, 2])).toEqual([5, 6, 1]);
  });
});
