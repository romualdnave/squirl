import {
  ApplicationConfig,
  inject,
  isDevMode,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
  provideZonelessChangeDetection,
} from '@angular/core';
import {
  PreloadAllModules,
  provideRouter,
  withComponentInputBinding,
  withHashLocation,
  withPreloading,
} from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { routes } from './app.routes';
import { MonthReturn } from './core/month-return';
import { NoticesReturn } from './core/notices-return';
import { ProfileReturn } from './core/profile-return';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZonelessChangeDetection(),
    // GitHub Pages serves a single index.html: hash URLs avoid 404s on reload.
    // Screens load on demand; the others are fetched once the app has started.
    provideRouter(
      routes,
      withHashLocation(),
      withComponentInputBinding(),
      withPreloading(PreloadAllModules),
    ),
    // Follows the screens from the start, so that the profile can lead back.
    provideAppInitializer(() => void inject(ProfileReturn)),
    // Follows them too, so that a month opened from "Tous les mois" leads back to it.
    provideAppInitializer(() => void inject(MonthReturn)),
    // And the notifications, so that what they open leads back to their list.
    provideAppInitializer(() => void inject(NoticesReturn)),
    // Installable app: caches the app shell, never the household's data.
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
  ],
};
