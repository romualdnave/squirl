/** What a release changed, in one language. */
export interface ReleaseNotes {
  title: string;
  items: string[];
}

export interface Release {
  version: string;
  /** "2026-12-04". */
  date: string;
  fr: ReleaseNotes;
  en: ReleaseNotes;
}

/**
 * The patch notes shown under "What's new", newest first. Each release adds an
 * entry here and sets `version` in package.json to the same number.
 *
 * Unlike the rest of the interface, the notes carry both languages in one
 * place: they are written once per release and read as a whole.
 */
export const releases: readonly Release[] = [
  {
    version: '1.0.0',
    date: '2026-12-04',
    fr: {
      title: 'Première version',
      items: [
        'Le budget du mois, partagé à deux : lignes, postes, paiements, remboursements et rentrées.',
        'La répartition du budget au prorata des revenus, à 50/50 ou à la main.',
        'La préparation du mois suivant à partir des commentaires ; un mois se clôt le 5 du mois suivant à minuit, ce qui laisse le temps de saisir les débits de fin de mois.',
        'La trésorerie commune : reports des mois clos, retraits et apports ; si elle passe sous 0, un apport ou une ligne de rattrapage la ramène à 0.',
        '« Part versée » : chacun déclare avoir versé sa part sur le compte commun, avec le reste à verser ou le trop versé si la part change ; un mois clos signale une part non versée.',
        'Des notifications sur le téléphone : une saisie de l’autre, un mois prêt, votre part à verser et ses rappels, le bilan du mois ; à choisir type par type dans Profil › Notifications.',
        'Des catégories à votre main : ajouter, renommer, réordonner, supprimer.',
        'Un foyer prêt avant l’arrivée de votre conjoint : prévoyez sa place, saisissez ses revenus, puis envoyez l’invitation.',
        'Les deux appareils restent synchronisés ; Squirl s’installe sur l’écran d’accueil, en français ou en anglais.',
      ],
    },
    en: {
      title: 'First release',
      items: [
        'The month’s budget, shared by two: lines, items, payments, refunds and income.',
        'The budget split by income, in halves or by hand.',
        'The next month prepared from the comments; a month closes on the 5th of the next one at midnight, leaving time for end-of-month debits.',
        'The shared treasury: carry-overs from closed months, withdrawals and deposits; below 0, a deposit or a catch-up line brings it back.',
        '“Share paid”: each member declares paying their share into the shared account, with what is left or overpaid if the share changes; a closed month shows a share left unpaid.',
        'Notifications on your phone: the other member’s entries, a month ready, your share to pay and its reminders, the month’s review; chosen type by type in Profile › Notifications.',
        'Categories your way: add, rename, reorder, delete.',
        'A household ready before your partner arrives: plan their place, enter their incomes, then invite them.',
        'Both devices stay in step; Squirl installs on the home screen, in French or English.',
      ],
    },
  },
];

export const latestRelease = releases[0].version;

/** Compares "1.2.10" and "1.10.0" number by number. */
export function compareVersions(a: string, b: string): number {
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) {
      return diff;
    }
  }
  return 0;
}

/**
 * Whether a release is newer than the last one read. An account that has
 * never read any (created before the notes existed) has everything to read.
 */
export function isUnread(version: string, lastSeen: string | null): boolean {
  return lastSeen === null || compareVersions(version, lastSeen) > 0;
}
