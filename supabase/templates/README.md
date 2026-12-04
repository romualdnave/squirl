# Auth email templates

Supabase Auth sends three emails for Squirl, and each one carries a 6-digit code
that the person types in the app. There are no links: a code works whichever
device the email is read on.

The local stack uses these files directly (`supabase/config.toml`). For the
hosted project, paste each file into **Authentication → Emails → Templates**,
with the subject below. The body picks its language from the `locale` the app
stores in the account's metadata at sign-up (`fr` or `en`), and falls back to
French.

| Template in the dashboard | File                | Subject                                             |
| ------------------------- | ------------------- | --------------------------------------------------- |
| Confirm sign up           | `confirmation.html` | `Votre code Squirl · Your Squirl code`              |
| Reset password            | `recovery.html`     | `Nouveau mot de passe Squirl · New Squirl password` |
| Change email address      | `email_change.html` | `Changement d'adresse Squirl · Squirl email change` |
