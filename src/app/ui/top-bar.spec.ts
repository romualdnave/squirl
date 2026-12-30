import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { TopBar } from './top-bar';

@Component({
  imports: [TopBar],
  template: `<header [sqTopBar]="active()"></header>`,
})
class Host {
  readonly active = signal(true);
}

@Component({ template: '' })
class Blank {}

describe('TopBar', () => {
  let header: HTMLElement;
  let host: Host;
  let settle: () => Promise<unknown>;

  const scroll = (y: number) => {
    vi.stubGlobal('scrollY', y);
    window.dispatchEvent(new Event('scroll'));
  };
  const shrink = () => Number(header.style.getPropertyValue('--shrink'));
  const away = () => header.classList.contains('away');

  beforeEach(async () => {
    vi.stubGlobal('scrollY', 0);
    vi.stubGlobal('innerHeight', 800);
    vi.stubGlobal(
      'scrollTo',
      vi.fn((_x: number, y: number) => vi.stubGlobal('scrollY', y)),
    );
    vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(2000);
    TestBed.configureTestingModule({
      providers: [provideRouter(['home', 'months'].map((path) => ({ path, component: Blank })))],
    });
    const fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    settle = () => fixture.whenStable();
    await settle();
    header = (fixture.nativeElement as HTMLElement).querySelector('header')!;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('slims down as the page leaves its top', () => {
    expect(shrink()).toBe(0);
    scroll(14);
    expect(shrink()).toBe(0.5);
    expect(away()).toBe(false);
    scroll(500);
    expect(shrink()).toBe(1);
  });

  it('hides going down, and comes back as soon as the page goes up', () => {
    scroll(500);
    expect(away()).toBe(true);
    scroll(498);
    expect(away()).toBe(true);
    scroll(490);
    expect(away()).toBe(false);
    expect(shrink()).toBe(1);
    scroll(600);
    expect(away()).toBe(true);
    scroll(0);
    expect(away()).toBe(false);
    expect(shrink()).toBe(0);
  });

  it('ignores the bounce past the end of the page', () => {
    scroll(1200);
    scroll(1260);
    scroll(1200);
    expect(away()).toBe(true);
  });

  it('leaves an ordinary header alone', async () => {
    host.active.set(false);
    await settle();
    scroll(500);
    expect(away()).toBe(false);
    expect(shrink()).toBe(0);
  });

  it('opens another screen at its top, with the bar shown', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/months');
    expect(window.scrollTo).not.toHaveBeenCalled();
    scroll(500);
    await router.navigateByUrl('/months?q=1');
    expect(window.scrollTo).not.toHaveBeenCalled();
    expect(away()).toBe(true);
    await router.navigateByUrl('/home');
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
    expect(away()).toBe(false);
    expect(shrink()).toBe(0);
  });
});
