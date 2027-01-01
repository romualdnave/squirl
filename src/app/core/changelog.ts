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
    version: '1.7.0',
    date: '2027-01-01',
    fr: {
      title: 'Des notifications à relire',
      items: [
        'Une cloche, à côté du profil, ouvre vos notifications des 90 derniers jours, même si elles sont bloquées sur votre téléphone. Les nouveautés de Squirl y sont annoncées aussi.',
        'En préparant un mois, tous les budgets s’ajustent avant de le créer, avec le total et l’écart avec le mois précédent. Une ligne ponctuelle peut être reprise pour ce mois seulement.',
        'Dans un mois, un bandeau sous les chiffres dit ce qu’il reste à verser et ouvre la répartition. « Ajouter une ligne » est maintenant après la dernière catégorie.',
        'Tant que votre part n’est pas entièrement versée, un rappel arrive trois jours après son dernier changement, puis chaque semaine, et le jour où le mois se clôt.',
        'Quand une part est déjà versée, changer la répartition montre d’abord ce qu’il restera à verser ou ce qui est versé en trop, puis demande de confirmer.',
        'Le premier poste d’une ligne s’ajoute depuis « Modifier la ligne », sous le budget.',
      ],
    },
    en: {
      title: 'Notifications to read again',
      items: [
        'A bell, next to the profile, opens your notifications of the last 90 days, even if they are blocked on your phone. What is new in Squirl is announced there too.',
        'When you prepare a month, every budget can be adjusted before it is created, with the total and the difference from the month before. A one-off line can be carried over for this month only.',
        'In a month, a banner under the figures says what is left to pay and opens the split. “Add a line” now comes after the last category.',
        'Until your share is fully paid, a reminder comes three days after it last changed, then every week, and on the day the month closes.',
        'Once a share is paid, changing the split first shows what will be left to pay or is paid too much, then asks you to confirm.',
        'The first item of a line is added from “Edit the line”, under the budget.',
      ],
    },
  },
  {
    version: '1.6.0',
    date: '2026-12-31',
    fr: {
      title: 'Payé, même moins cher que prévu',
      items: [
        'Une ligne qui a coûté moins que son budget peut être marquée comme payée : ajustez le montant avant de toucher « Marquer payé ». Ce qui n’a pas été dépensé reste dans le restant du mois.',
        'Une ligne réglée en plusieurs fois se marque aussi comme payée, sans ajouter de paiement. « Rouvrir » la remet à payer.',
        'Dans une nouvelle ligne, le type se choisit dans une liste, comme la catégorie : le formulaire est plus court.',
        'Le graphique de la trésorerie ne montre plus la barre en pointillé du solde prévu.',
        'Les polices de caractères font maintenant partie de l’application : elle ne les demande plus à Google.',
      ],
    },
    en: {
      title: 'Paid, even for less than planned',
      items: [
        'A line that cost less than its budget can be marked as paid: adjust the amount before you tap “Mark as paid”. What was not spent stays in what is left for the month.',
        'A line paid in several times can be marked as paid too, without adding a payment. “Reopen” makes it to pay again.',
        'In a new line, the kind is chosen in a list, like the category: the form is shorter.',
        'The treasury chart no longer shows the dashed bar of the expected balance.',
        'The fonts are now part of the app: it no longer asks Google for them.',
      ],
    },
  },
  {
    version: '1.5.0',
    date: '2026-12-30',
    fr: {
      title: 'La trésorerie du mois prochain',
      items: [
        'À partir du 20, le graphique de la trésorerie montre en pointillé le solde prévu une fois le mois reporté. Ce qui reste à payer y est compté comme dépensé.',
        'Dans une longue page, la flèche de retour et le profil restent à portée de main : la barre du haut se cache quand vous descendez et revient dès que vous remontez.',
        'Sur iPhone, les boutons du bas, dans un mois et dans la trésorerie, devraient maintenant rester en place pendant le défilement.',
        'Un nouvel écran s’ouvre toujours en haut de la page.',
      ],
    },
    en: {
      title: 'Next month’s treasury',
      items: [
        'From the 20th, the treasury chart shows, with a dashed bar, the balance expected once the month is carried over. What is left to pay is counted as spent.',
        'On a long page, the way back and the profile stay within reach: the top bar hides as you scroll down and returns as soon as you scroll up.',
        'On iPhone, the buttons at the bottom of a month and of the treasury should now stay in place while you scroll.',
        'A new screen always opens at the top of the page.',
      ],
    },
  },
  {
    version: '1.4.0',
    date: '2026-12-30',
    fr: {
      title: 'Le mois prochain à portée de main',
      items: [
        'Le mois en préparation s’ouvre directement depuis l’accueil, juste sous le mois en cours. À partir du 20, c’est aussi là que vous préparez le mois suivant.',
        'Dans chaque écran, une flèche et le titre remplacent le logo en haut de la page : le retour est toujours au même endroit, et le contenu commence plus haut.',
        'L’ordre des catégories est maintenant personnel : quand vous en déplacez une, l’ordre de l’autre membre du foyer ne change pas. Les catégories elles-mêmes restent communes.',
        'Le profil ouvert depuis l’historique de la trésorerie ramène à l’historique, et non plus à l’accueil.',
      ],
    },
    en: {
      title: 'Next month within reach',
      items: [
        'The month being prepared opens straight from the home, just below the current month. From the 20th, that is also where you prepare the next one.',
        'On each screen, an arrow and the title replace the logo at the top of the page: the way back is always in the same place, and the content starts higher.',
        'The order of the categories is now your own: when you move one, the other member’s order does not change. The categories themselves are still shared.',
        'The profile opened from the treasury’s history leads back to the history, no longer to the home.',
      ],
    },
  },
  {
    version: '1.3.2',
    date: '2026-12-29',
    fr: {
      title: 'Une application plus sûre',
      items: [
        'Les notifications sont plus fiables : un problème dans un foyer ne peut plus retarder celles des autres.',
        'Les codes d’invitation sont plus longs, donc plus difficiles à deviner. Un code déjà envoyé reste valable jusqu’à son expiration.',
        'Se déconnecter sans réseau déconnecte bien cet appareil.',
        'Un montant est limité à 1 000 000 €.',
      ],
    },
    en: {
      title: 'A safer app',
      items: [
        'Notifications are more reliable: a problem in one household can no longer delay the others’.',
        'Invitation codes are longer, so harder to guess. A code already sent stays valid until it expires.',
        'Signing out without a network connection does sign this device out.',
        'An amount is limited to €1,000,000.',
      ],
    },
  },
  {
    version: '1.3.1',
    date: '2026-12-29',
    fr: {
      title: 'Une répartition bien alignée',
      items: [
        'Dans la répartition, le pourcentage de chacun reste dans sa carte, aligné avec sa part. Il débordait vers le bord de l’écran depuis la 1.3.0.',
      ],
    },
    en: {
      title: 'A split that lines up',
      items: [
        'In the split, each person’s percentage stays inside its card, in line with their share. Since 1.3.0 it had been running towards the edge of the screen.',
      ],
    },
  },
  {
    version: '1.3.0',
    date: '2026-12-29',
    fr: {
      title: 'Un mois plus lisible, une trésorerie plus simple',
      items: [
        'La vue du mois est plus lisible : tous les montants portent leur devise, le titre et le sous-titre d’une ligne sont alignés avec ses montants, et « Delta » devient « Restant », en vert quand il reste de l’argent et en rouge quand le budget est dépassé.',
        'Dans un mois, touchez le nom d’une catégorie pour replier ses lignes, et touchez-le encore pour les retrouver. Vos catégories s’organisent dans les réglages du foyer.',
        'Touchez un paiement pour voir son détail, puis le modifier : date, libellé, montant, dépense ou remboursement. Une dépense saisie après coup peut aussi recevoir sa vraie date dès l’ajout.',
        'La trésorerie affiche ses trois dernières opérations. Le reste est dans « Tout l’historique », où vous pouvez rechercher une opération et afficher les plus anciennes en haut.',
        'Un seul bouton ajoute une opération en trésorerie : vous choisissez « Retrait » ou « Apport » dans le panneau, et vous pouvez en changer après coup.',
        'Dans la trésorerie, le graphique affiche le solde à la fin de chaque mois au-dessus de sa barre, et les barres ont enfin la bonne hauteur : deux soldes différents pouvaient sembler égaux.',
        'Dans « Tous les mois », à partir de sept mois, vous pouvez rechercher un mois ou une année et afficher les plus anciens en haut.',
        'Les champs de saisie d’un montant affichent « € ».',
        'Quand vous glissez le doigt sur un panneau ouvert en bas de l’écran, la page derrière ne défile plus.',
        'Sur iPhone, le champ « Date » ne dépasse plus de l’écran quand vous ajoutez un apport, un retrait ou une rentrée.',
      ],
    },
    en: {
      title: 'A clearer month, a simpler treasury',
      items: [
        'The month is easier to read: every amount shows its currency, a line’s title and subtitle line up with its amounts, and “Delta” becomes “Left”, in green when money is left and in red when the budget is exceeded.',
        'In a month, touch the name of a category to fold its lines, and touch it again to bring them back. You organise your categories in the household settings.',
        'Tap a payment to see its details, then change it: date, label, amount, expense or refund. An expense entered later can also get its real date as you add it.',
        'The treasury shows its three latest entries. The rest is in “Full history”, where you can search for an entry and show the oldest first.',
        'A single button adds an entry to the treasury: you choose “Withdrawal” or “Deposit” in the panel, and can change it later.',
        'In the treasury, the chart shows the balance at the end of each month above its bar, and the bars now have the right height: two different balances could look equal.',
        'In “All months”, from seven months on, you can search for a month or a year and show the oldest first.',
        'The fields where you type an amount show “€”.',
        'When you slide your finger on a panel open at the bottom of the screen, the page behind no longer scrolls.',
        'On iPhone, the “Date” field no longer runs off the screen when you add a deposit, a withdrawal or money received.',
      ],
    },
  },
  {
    version: '1.2.1',
    date: '2026-12-26',
    fr: {
      title: 'Des mises à jour proposées plus vite',
      items: [
        'Squirl cherche une nouvelle version dès son ouverture, au lieu d’attendre plusieurs secondes : le bandeau « Mettre à jour » s’affiche plus tôt.',
      ],
    },
    en: {
      title: 'Updates offered sooner',
      items: [
        'Squirl looks for a new version as soon as it opens, instead of waiting several seconds: the “Update” banner shows earlier.',
      ],
    },
  },
  {
    version: '1.2.0',
    date: '2026-12-26',
    fr: {
      title: 'Des écrans qui se dessinent tout de suite',
      items: [
        'Pendant le chargement, l’accueil, les mois, la répartition, la trésorerie, « Tous les mois » et les catégories montrent déjà leur mise en page, avec des blocs à la place de vos données.',
        'C’est aussi le cas à l’ouverture de Squirl, qui retient sur l’appareil l’allure de chaque écran pour que rien ne se décale.',
        'Quand un écran ne peut pas se charger, il le dit et propose « Réessayer », au lieu de rester vide.',
        'Les notifications et l’invitation attendent d’être lues avant de s’afficher : plus d’interrupteurs activés à tort le temps du chargement.',
        'Dans les catégories, un nom déjà pris est signalé dès la saisie.',
      ],
    },
    en: {
      title: 'Screens that take shape at once',
      items: [
        'While loading, the home, the months, the split, the treasury, “All months” and the categories already show their layout, with blocks in place of your data.',
        'The same goes when Squirl opens: it remembers on the device what each screen looks like, so that nothing shifts.',
        'When a screen cannot be loaded, it says so and offers “Try again” instead of staying empty.',
        'Notifications and the invitation wait to be read before they show: no more switches wrongly on while loading.',
        'In the categories, a name already taken is pointed out as you type.',
      ],
    },
  },
  {
    version: '1.1.0',
    date: '2026-12-06',
    fr: {
      title: 'Réglages du foyer, invitations et notifications',
      items: [
        'Les réglages du foyer, depuis la roue dentée de l’accueil : son nom, que chacun peut changer et que l’autre appareil affiche aussitôt, les membres, l’invitation, les catégories et « Quitter le foyer ».',
        'Votre profil s’ouvre depuis votre initiale en haut à droite, même sans foyer ; son retour ramène à l’écran d’où vous venez.',
        'Les invitations : on confirme avant de rejoindre un foyer, ou on refuse par « Ce n’est pas pour moi » ; qui invite peut créer un nouveau code ou annuler l’invitation, et il est prévenu d’un refus.',
        'La vérification de l’e-mail rappelle l’adresse pour repérer une faute et permet de la corriger ; le code part seul au 6e chiffre.',
        'Sur l’accueil, « Tous les mois » sous le mois en cours ouvre la liste des mois par année ; « Préparer » le mois suivant passe juste au-dessus de la trésorerie.',
        'Une notification ouvre l’écran sur ce dont elle parle : la ligne de l’opération, ou votre part, mise en évidence.',
        'Dans Profil › Notifications, l’interrupteur s’appelle « Recevoir les notifications », avec la marche à suivre quand elles sont bloquées sur iPhone.',
        'Les volets qui montent du bas de l’écran se ferment en les glissant vers le bas.',
        'Les écrans de connexion ont un nouveau logo, et la langue se choisit en bas à droite.',
        'Corrigé : le bouton « Mettre à jour » sortait de l’écran ; les messages d’une invitation non valable ou d’un code mal saisi.',
      ],
    },
    en: {
      title: 'Household settings, invitations and notifications',
      items: [
        'Household settings, from the cog on the home screen: its name, which either member can change and the other device shows at once, the members, the invitation, the categories and “Leave the household”.',
        'Your profile opens from your initial at the top right, even without a household; its back link returns to the screen you came from.',
        'Invitations: you confirm before joining a household, or decline with “This isn’t for me”; whoever invites can create a new code or cancel the invitation, and hears of a refusal.',
        'Email verification shows the address so a typo can be spotted and corrected; the code is sent as soon as its 6th digit is typed.',
        'On the home screen, “All months” under the current month opens the months by year; “Prepare” the next month now sits just above the treasury.',
        'A notification opens its screen on what it is about: the operation’s line, or your share, highlighted.',
        'In Profile › Notifications, the switch is called “Receive notifications”, with the steps to follow when they are blocked on iPhone.',
        'Panels that slide up from the bottom of the screen close when swiped down.',
        'The sign-in screens have a new logo, and the language is chosen at the bottom right.',
        'Fixed: the “Update” button ran off the screen; the messages for an invitation no longer valid or a mistyped code.',
      ],
    },
  },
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
