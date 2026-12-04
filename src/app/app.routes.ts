import { Routes } from '@angular/router';
import { signedOut, withHousehold, withoutHousehold } from './core/guards';
import { Forgot } from './features/account/forgot';
import { CategoriesPage } from './features/categories/categories';
import { SignIn } from './features/account/signin';
import { SignUp } from './features/account/signup';
import { Verify } from './features/account/verify';
import { Create } from './features/household/create';
import { Home } from './features/household/home';
import { Join } from './features/household/join';
import { Start } from './features/household/start';
import { Month } from './features/month/month';
import { Profile } from './features/profile/profile';
import { WhatsNew } from './features/profile/whats-new';
import { Split } from './features/split/split';
import { Treasury } from './features/treasury/treasury';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'home' },
  { path: 'signin', component: SignIn, canActivate: [signedOut] },
  { path: 'signup', component: SignUp, canActivate: [signedOut] },
  { path: 'verify', component: Verify, canActivate: [signedOut] },
  { path: 'forgot', component: Forgot, canActivate: [signedOut] },
  { path: 'join/:code', component: Join },
  { path: 'start', component: Start, canActivate: [withoutHousehold] },
  { path: 'create', component: Create, canActivate: [withoutHousehold] },
  { path: 'home', component: Home, canActivate: [withHousehold] },
  { path: 'month/:key', component: Month, canActivate: [withHousehold] },
  { path: 'month/:key/split', component: Split, canActivate: [withHousehold] },
  { path: 'treasury', component: Treasury, canActivate: [withHousehold] },
  { path: 'profile', component: Profile, canActivate: [withHousehold] },
  { path: 'categories', component: CategoriesPage, canActivate: [withHousehold] },
  { path: 'whats-new', component: WhatsNew, canActivate: [withHousehold] },
  { path: '**', redirectTo: 'home' },
];
