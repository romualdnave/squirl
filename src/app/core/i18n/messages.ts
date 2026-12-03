/**
 * Every string of the interface, in French and English. French is the
 * reference: the English dictionary must have exactly the same keys, which the
 * type below enforces at build time.
 */
export const fr = {
  'app.tagline': 'Le budget mensuel du foyer, à deux.',
  'app.loading': 'Chargement…',
  'config.title': 'Configuration manquante',
  'config.body':
    'Cette version de Squirl a été construite sans connexion à sa base de données. Renseignez les variables suivantes au moment de la compilation :',
  'config.hint': 'Sur GitHub : Settings › Secrets and variables › Actions › Variables.',
  'home.title': 'Bienvenue sur Squirl',
  'home.body': 'Les comptes, le foyer et les mois arrivent bientôt.',
} as const;

export type MessageKey = keyof typeof fr;
export type Messages = Record<MessageKey, string>;

export const en: Messages = {
  'app.tagline': 'The household monthly budget, for two.',
  'app.loading': 'Loading…',
  'config.title': 'Missing configuration',
  'config.body':
    'This build of Squirl has no connection to its database. Set the following variables at build time:',
  'config.hint': 'On GitHub: Settings › Secrets and variables › Actions › Variables.',
  'home.title': 'Welcome to Squirl',
  'home.body': 'Accounts, the household and months are coming soon.',
};
