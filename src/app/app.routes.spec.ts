import { Type } from '@angular/core';
import { Route } from '@angular/router';
import { routes } from './app.routes';

const screens = routes.filter((route) => !route.redirectTo);

describe('routes', () => {
  it('load every screen on demand', () => {
    expect(screens.length).toBeGreaterThan(0);
    for (const route of screens) {
      expect(route.component, route.path).toBeUndefined();
      expect(route.loadComponent, route.path).toBeTypeOf('function');
    }
  });

  it.each(screens.map((route) => [route.path, route] as [string, Route]))(
    '%s resolves to a component',
    async (_, route) => {
      const component = (await route.loadComponent!()) as Type<unknown>;
      expect(component).toBeTypeOf('function');
      expect('ɵcmp' in component).toBe(true);
    },
  );
});
