import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { I18n } from '../core/i18n/i18n';
import { CLOSE_DISTANCE, Sheet } from './sheet';

@Component({
  imports: [Sheet],
  template: `
    @if (open()) {
      <sq-sheet heading="Titre" (closed)="closes = closes + 1; open.set(false)">
        <p>Contenu</p>
      </sq-sheet>
    }
  `,
})
class Host {
  readonly open = signal(true);
  closes = 0;
}

/** A touch event at `y`, `at` milliseconds into the gesture. */
function touch(type: string, y: number, at: number): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  const points = type === 'touchend' ? [] : [{ identifier: 1, clientY: y }];
  Object.defineProperty(event, 'touches', { value: points });
  Object.defineProperty(event, 'timeStamp', { value: at });
  return event;
}

function setup() {
  vi.useFakeTimers();
  TestBed.configureTestingModule({ imports: [Host] });
  TestBed.inject(I18n).use('fr');
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const page = fixture.nativeElement as HTMLElement;
  const sheet = () => page.querySelector<HTMLElement>('section.sheet');
  /** Drags from the target down `distance` pixels over `duration` milliseconds. */
  const drag = (target: Element, distance: number, duration: number) => {
    target.dispatchEvent(touch('touchstart', 100, 0));
    const moves = [touch('touchmove', 100 + distance / 2, duration / 2)];
    moves.push(touch('touchmove', 100 + distance, duration));
    for (const move of moves) {
      target.dispatchEvent(move);
    }
    fixture.detectChanges();
    const transform = sheet()?.style.transform;
    target.dispatchEvent(touch('touchend', 0, duration));
    fixture.detectChanges();
    return { transform, prevented: moves.every((move) => move.defaultPrevented) };
  };
  return { fixture, host: fixture.componentInstance, page, sheet, drag };
}

describe('Sheet', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('follows a finger dragging it down, and closes once released far enough', () => {
    const { fixture, host, sheet, drag } = setup();
    const { transform, prevented } = drag(sheet()!.querySelector('h2')!, CLOSE_DISTANCE + 20, 600);
    expect(transform).toBe(`translateY(${CLOSE_DISTANCE + 20}px)`);
    expect(prevented).toBe(true);
    // It slides out first, then closes.
    expect(host.closes).toBe(0);
    vi.advanceTimersByTime(200);
    fixture.detectChanges();
    expect(host.closes).toBe(1);
    expect(sheet()).toBeNull();
  });

  it('closes on a quick flick, even a short one', () => {
    const { fixture, host, sheet, drag } = setup();
    drag(sheet()!.querySelector('.body')!, 40, 50);
    vi.advanceTimersByTime(200);
    fixture.detectChanges();
    expect(host.closes).toBe(1);
  });

  it('goes back into place when released early', () => {
    const { fixture, host, sheet, drag } = setup();
    drag(sheet()!, 40, 600);
    vi.advanceTimersByTime(200);
    fixture.detectChanges();
    expect(host.closes).toBe(0);
    expect(sheet()!.style.transform).toBe('');
  });

  it('lets the content scroll: up, or down while it is not at its top', () => {
    const { fixture, host, sheet, drag } = setup();
    const body = sheet()!.querySelector<HTMLElement>('.body')!;
    Object.defineProperty(body, 'scrollHeight', { value: 900 });
    Object.defineProperty(body, 'clientHeight', { value: 400 });

    const up = drag(body, -200, 600);
    expect(up.transform).toBe('');
    expect(up.prevented).toBe(false);

    body.scrollTop = 30;
    const down = drag(body.querySelector('p')!, 200, 600);
    expect(down.transform).toBe('');
    expect(down.prevented).toBe(false);

    vi.advanceTimersByTime(200);
    fixture.detectChanges();
    expect(host.closes).toBe(0);
  });

  it('keeps a move up from the page behind when its content has nothing to scroll', () => {
    const { sheet, drag } = setup();
    for (const target of ['h2', '.body p']) {
      const up = drag(sheet()!.querySelector(target)!, -200, 600);
      expect(up.transform).toBe('');
      expect(up.prevented).toBe(true);
    }
  });

  it('leaves a move up alone while the keyboard is open, to reach the foot of the sheet', () => {
    vi.stubGlobal('visualViewport', { height: window.innerHeight - 300 });
    const { sheet, drag } = setup();
    expect(drag(sheet()!.querySelector('.body p')!, -200, 600).prevented).toBe(false);
  });
});
