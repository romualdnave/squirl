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

  'field.name': 'Prénom',
  'field.email': 'Adresse e-mail',
  'field.password': 'Mot de passe',
  'field.newPassword': 'Nouveau mot de passe',
  'field.code': 'Code reçu par e-mail',
  'field.householdName': 'Nom du foyer',
  'field.inviteCode': "Code d'invitation",
  'field.passwordHint': '8 caractères au moins.',

  'signin.title': 'Connexion',
  'signin.submit': 'Se connecter',
  'signin.forgot': 'Mot de passe oublié ?',
  'signin.noAccount': 'Pas encore de compte ?',
  'signin.toSignup': 'Créer un compte',

  'signup.title': 'Créer un compte',
  'signup.submit': 'Créer mon compte',
  'signup.hasAccount': 'Déjà un compte ?',
  'signup.toSignin': 'Se connecter',

  'verify.title': 'Vérifiez votre e-mail',
  'verify.body': 'Nous avons envoyé un code à 6 chiffres à {email}.',
  'verify.submit': 'Valider',
  'verify.resend': 'Renvoyer le code',
  'verify.resent': 'Un nouveau code vient de partir.',

  'forgot.title': 'Mot de passe oublié',
  'forgot.body':
    'Indiquez votre adresse : nous vous enverrons un code pour choisir un nouveau mot de passe.',
  'forgot.send': 'Recevoir un code',
  'forgot.sent': 'Code envoyé à {email}.',
  'forgot.submit': 'Changer le mot de passe',

  'invite.banner': '{inviter} vous invite à rejoindre le foyer {household}.',
  'invite.bannerNoName': 'Vous êtes invité à rejoindre le foyer {household}.',
  'invite.join': 'Rejoindre le foyer',
  'invite.createAccount': 'Créer mon compte',
  'invite.haveAccount': "J'ai déjà un compte",
  'invite.invalid':
    "Cette invitation n'est plus valable. Demandez un nouveau code à la personne qui vous a invité.",
  'invite.checking': "Vérification de l'invitation…",

  'start.title': 'Bienvenue, {name}',
  'start.body': 'Pour commencer, créez votre foyer ou rejoignez celui de votre conjoint.',
  'start.create': 'Créer un foyer',
  'start.join': 'Rejoindre un foyer',
  'start.joinHint': 'Collez le code ou le lien reçu (par exemple acorn-maple-417).',
  'start.continue': 'Continuer',

  'create.title': 'Créer un foyer',
  'create.defaultName': 'Foyer {name}',
  'create.sectionsTitle': 'Sections proposées',
  'create.sectionsHint': 'Elles rangent les lignes du budget ; vous pourrez les renommer.',
  'create.submit': 'Créer le foyer',
  'create.sections': 'Logement|Factures & banque|Épargne & cagnottes|Vie courante|Enfant',

  'home.hello': 'Bonjour {name}',
  'home.members': 'Membres',
  'home.you': 'vous',
  'home.inviteTitle': 'Inviter votre conjoint',
  'home.inviteBody': "Envoyez-lui ce lien. Il est valable 48 heures et ne sert qu'une fois.",
  'home.inviteCreate': 'Créer une invitation',
  'home.inviteCopy': 'Copier le lien',
  'home.inviteCopied': 'Lien copié',
  'home.inviteCode': 'Code : {code}',
  'home.monthsSoon': 'Les mois du budget arrivent bientôt.',
  'home.signOut': 'Se déconnecter',

  'error.generic': "Quelque chose s'est mal passé. Réessayez.",
  'error.network': 'Connexion impossible. Vérifiez votre réseau.',
  'error.invalidCredentials': 'Adresse e-mail ou mot de passe incorrect.',
  'error.emailNotConfirmed': "Cette adresse n'est pas encore vérifiée.",
  'error.userExists': 'Un compte existe déjà avec cette adresse.',
  'error.badCode': 'Code incorrect ou expiré.',
  'error.weakPassword': 'Mot de passe trop faible : 8 caractères au moins.',
  'error.rateLimit': 'Trop de tentatives. Patientez une minute.',
  'error.alreadyMember': 'Ce compte fait déjà partie d’un foyer.',
  'error.householdFull': 'Ce foyer a déjà deux membres.',
  'error.invalidInvite': "Cette invitation n'est plus valable. Demandez un nouveau code.",
  'error.required': 'Champ obligatoire.',
  'error.email': 'Adresse e-mail invalide.',
  'error.minLength': '{min} caractères au moins.',
  'error.code': '6 chiffres.',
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

  'field.name': 'First name',
  'field.email': 'Email address',
  'field.password': 'Password',
  'field.newPassword': 'New password',
  'field.code': 'Code received by email',
  'field.householdName': 'Household name',
  'field.inviteCode': 'Invitation code',
  'field.passwordHint': 'At least 8 characters.',

  'signin.title': 'Sign in',
  'signin.submit': 'Sign in',
  'signin.forgot': 'Forgot your password?',
  'signin.noAccount': 'No account yet?',
  'signin.toSignup': 'Create an account',

  'signup.title': 'Create an account',
  'signup.submit': 'Create my account',
  'signup.hasAccount': 'Already have an account?',
  'signup.toSignin': 'Sign in',

  'verify.title': 'Check your email',
  'verify.body': 'We sent a 6-digit code to {email}.',
  'verify.submit': 'Confirm',
  'verify.resend': 'Send the code again',
  'verify.resent': 'A new code is on its way.',

  'forgot.title': 'Forgot your password',
  'forgot.body': 'Enter your address: we will send you a code to choose a new password.',
  'forgot.send': 'Get a code',
  'forgot.sent': 'Code sent to {email}.',
  'forgot.submit': 'Change the password',

  'invite.banner': '{inviter} invites you to join the household {household}.',
  'invite.bannerNoName': 'You are invited to join the household {household}.',
  'invite.join': 'Join the household',
  'invite.createAccount': 'Create my account',
  'invite.haveAccount': 'I already have an account',
  'invite.invalid':
    'This invitation is no longer valid. Ask the person who invited you for a new code.',
  'invite.checking': 'Checking the invitation…',

  'start.title': 'Welcome, {name}',
  'start.body': "To begin, create your household or join your partner's.",
  'start.create': 'Create a household',
  'start.join': 'Join a household',
  'start.joinHint': 'Paste the code or the link you received (for example acorn-maple-417).',
  'start.continue': 'Continue',

  'create.title': 'Create a household',
  'create.defaultName': "{name}'s household",
  'create.sectionsTitle': 'Suggested sections',
  'create.sectionsHint': 'They group the budget lines; you can rename them later.',
  'create.submit': 'Create the household',
  'create.sections': 'Housing|Bills & bank|Savings & pots|Daily life|Children',

  'home.hello': 'Hello {name}',
  'home.members': 'Members',
  'home.you': 'you',
  'home.inviteTitle': 'Invite your partner',
  'home.inviteBody': 'Send them this link. It is valid for 48 hours and works once.',
  'home.inviteCreate': 'Create an invitation',
  'home.inviteCopy': 'Copy the link',
  'home.inviteCopied': 'Link copied',
  'home.inviteCode': 'Code: {code}',
  'home.monthsSoon': 'Budget months are coming soon.',
  'home.signOut': 'Sign out',

  'error.generic': 'Something went wrong. Please try again.',
  'error.network': 'Cannot connect. Check your network.',
  'error.invalidCredentials': 'Wrong email address or password.',
  'error.emailNotConfirmed': 'This address is not verified yet.',
  'error.userExists': 'An account already exists with this address.',
  'error.badCode': 'Wrong or expired code.',
  'error.weakPassword': 'Password too weak: at least 8 characters.',
  'error.rateLimit': 'Too many attempts. Wait a minute.',
  'error.alreadyMember': 'This account already belongs to a household.',
  'error.householdFull': 'This household already has two members.',
  'error.invalidInvite': 'This invitation is no longer valid. Ask for a new code.',
  'error.required': 'Required.',
  'error.email': 'Invalid email address.',
  'error.minLength': 'At least {min} characters.',
  'error.code': '6 digits.',
};
