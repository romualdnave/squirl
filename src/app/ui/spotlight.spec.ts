import { SPOTLIGHT, spotlight } from './spotlight';

describe('spotlight', () => {
  afterEach(() => vi.useRealTimers());

  it('scrolls to the element and highlights it a moment', () => {
    vi.useFakeTimers();
    const element = document.createElement('li');
    const scroll = vi.fn();
    element.scrollIntoView = scroll;
    expect(spotlight(element)).toBe(true);
    expect(scroll).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' });
    expect(element.classList).toContain('spotlight');
    vi.advanceTimersByTime(SPOTLIGHT);
    expect(element.classList).not.toContain('spotlight');
  });

  it('does nothing without an element', () => {
    expect(spotlight(null)).toBe(false);
  });
});
