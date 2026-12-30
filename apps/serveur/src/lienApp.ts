/**
 * Le fichier qui confie les liens du serveur à l'app Notak (macOS, iPhone, iPad) : touchée dans Messages ou Mail,
 * l'adresse d'une page s'ouvre dans l'app plutôt que dans le navigateur (un « lien universel » d'Apple).
 *
 * Il en faut les deux moitiés : l'app nomme le domaine dans ses droits (`com.apple.developer.associated-domains`,
 * `apps/bureau/src-tauri/Notak.boutique.entitlements` et `gen/apple`), et le domaine nomme l'app ici. Un serveur dont l'app
 * ne connaît pas le domaine sert ce fichier sans effet : sa page propose « Ouvrir dans l'application », par `notak://`
 * (`apps/web/src/lienApp.ts`).
 *
 * Seulement ce que `apps/bureau/src-tauri/src/lien.rs` sait ouvrir, et chaque lien que Notak donne : une toile (et ce
 * qu'on y ouvre en grand), un dossier, un lien visiteur, une invitation, le dossier d'une fiche. Ni la bibliothèque
 * entière, ni l'accord d'une connexion (`/bureau/autoriser`, qui doit rester dans le navigateur), ni un nouveau mot de
 * passe : ce qui n'est pas nommé reste au navigateur. Une app qui n'est pas reliée à ce serveur lui rend aussi le lien.
 */
export const CHEMIN_ASSOCIATION = '/.well-known/apple-app-site-association'

/** L'identifiant de l'app chez Apple : l'équipe, puis le paquet (`EQUIPE` et `IDENTIFIANT`, `scripts/livrer.ts`). */
export const APP_APPLE = '2MLG399MFA.app.notak.bureau'

export const ASSOCIATION = {
  applinks: {
    details: [
      {
        appIDs: [APP_APPLE],
        components: [
          { '/': '/t/*', comment: 'Une toile, et ce qu’on y ouvre en grand' },
          { '/': '/', '?': { dossier: '?*' }, comment: 'Un dossier de la bibliothèque, et ce qu’il range' },
          { '/': '/p/*', comment: 'Une toile publiée, par un lien visiteur' },
          { '/': '/invitation', '#': '?*', comment: 'Une invitation à une toile' },
          { '/': '/', '?': { invitation: '?*' }, comment: 'Une invitation à un espace' },
          { '/': '/relier', '?': { source: '?*', cle: '?*' }, comment: 'Le dossier de la fiche d’un autre outil' },
        ],
      },
    ],
  },
} as const
