import { Routes } from '@angular/router';
import { signedIn, signedOut, withHousehold, withoutHousehold } from './core/guards';

// Each screen is loaded when its route is first opened, and the others are
// preloaded once the app has started (see app.config.ts): the first load only
// carries the shell and the screen it opens on.
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'home' },
  {
    path: 'signin',
    loadComponent: () => import('./features/account/signin').then((m) => m.SignIn),
    canActivate: [signedOut],
  },
  {
    path: 'signup',
    loadComponent: () => import('./features/account/signup').then((m) => m.SignUp),
    canActivate: [signedOut],
  },
  {
    path: 'verify',
    loadComponent: () => import('./features/account/verify').then((m) => m.Verify),
    canActivate: [signedOut],
  },
  {
    path: 'forgot',
    loadComponent: () => import('./features/account/forgot').then((m) => m.Forgot),
    canActivate: [signedOut],
  },
  {
    path: 'join/:code',
    loadComponent: () => import('./features/household/join').then((m) => m.Join),
  },
  {
    path: 'start',
    loadComponent: () => import('./features/household/start').then((m) => m.Start),
    canActivate: [withoutHousehold],
  },
  {
    path: 'create',
    loadComponent: () => import('./features/household/create').then((m) => m.Create),
    canActivate: [withoutHousehold],
  },
  {
    path: 'home',
    loadComponent: () => import('./features/household/home').then((m) => m.Home),
    canActivate: [withHousehold],
  },
  {
    path: 'months',
    loadComponent: () => import('./features/household/all-months').then((m) => m.AllMonths),
    canActivate: [withHousehold],
  },
  {
    path: 'household',
    loadComponent: () => import('./features/household/settings').then((m) => m.HouseholdSettings),
    canActivate: [withHousehold],
  },
  {
    path: 'month/:key',
    loadComponent: () => import('./features/month/month').then((m) => m.Month),
    canActivate: [withHousehold],
  },
  {
    path: 'month/:key/split',
    loadComponent: () => import('./features/split/split').then((m) => m.Split),
    canActivate: [withHousehold],
  },
  {
    path: 'treasury',
    loadComponent: () => import('./features/treasury/treasury').then((m) => m.Treasury),
    canActivate: [withHousehold],
  },
  {
    path: 'treasury/history',
    loadComponent: () => import('./features/treasury/history').then((m) => m.TreasuryHistory),
    canActivate: [withHousehold],
  },
  {
    path: 'profile',
    loadComponent: () => import('./features/profile/profile').then((m) => m.Profile),
    canActivate: [signedIn],
  },
  {
    path: 'notices',
    loadComponent: () => import('./features/notices/notices').then((m) => m.NoticesPage),
    canActivate: [signedIn],
  },
  {
    path: 'notifications',
    loadComponent: () => import('./features/profile/notifications').then((m) => m.Notifications),
    canActivate: [withHousehold],
  },
  {
    path: 'categories',
    loadComponent: () => import('./features/categories/categories').then((m) => m.CategoriesPage),
    canActivate: [withHousehold],
  },
  {
    path: 'whats-new',
    loadComponent: () => import('./features/profile/whats-new').then((m) => m.WhatsNew),
    canActivate: [signedIn],
  },
  { path: '**', redirectTo: 'home' },
];
