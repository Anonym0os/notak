/**
 * Passer du navigateur à l'app Notak : la page qu'on lit, en lien `notak://`, que l'app ouvre sur le même serveur
 * (`apps/bureau/src-tauri/src/lien.rs`).
 *
 * Un lien touché dans Messages ou Mail ouvre l'app de lui-même quand elle connaît le domaine du serveur
 * (`apps/serveur/src/lienApp.ts`). Ce passage sert aux autres serveurs, dont l'app ignore le domaine quand elle se
 * construit, et à qui est déjà dans son navigateur : le bandeau de `BandeauApp.tsx`, l'écran de connexion, le menu du
 * compte.
 */
import { dansCoque } from './bureau'
import { navigateurIos } from './serveur/appareil'

/** Les identifiants que `lien.rs` accepte (`tableau`, `element`). */
const TABLEAU = /^[\w-]{8,64}$/
const ELEMENT = /^[\w-]{1,64}$/
/** Les secrets d'un lien visiteur et d'une invitation à une toile (`visiteur`, `invitation`, même fichier). */
const VISITEUR = /^[\w-]{16,64}$/
const INVITATION = /^[\w-]{40,64}$/

/**
 * L'adresse `notak://` de cette page ; `null` si l'app ne l'ouvrirait pas : une page qui n'est pas un lien qu'on donne
 * (l'accord d'une connexion, les réglages d'un espace…), ou un serveur en clair (hors de cet ordinateur, l'app veut du
 * https).
 */
export function lienPourLApp(adresse: string): string | null {
  const u = new URL(adresse)
  const enLocal = u.protocol === 'http:' && u.hostname === 'localhost'
  if (u.protocol !== 'https:' && !enLocal) return null
  const app = (suite: string) => `notak://${u.host}${suite}`

  if (u.pathname === '/') {
    const noms = [...u.searchParams.keys()].join()
    if (noms === '') return app('/')
    const espace = u.searchParams.get('invitation') ?? ''
    if (noms === 'invitation') return TABLEAU.test(espace) ? app(`/?invitation=${espace}`) : null
    const dossier = u.searchParams.get('dossier') ?? ''
    const element = u.searchParams.get('element')
    if (!TABLEAU.test(dossier) || (element !== null && !ELEMENT.test(element))) return null
    if (noms !== 'dossier' && noms !== 'dossier,element') return null
    return app(`/?dossier=${dossier}${element === null ? '' : `&element=${element}`}`)
  }

  if (u.pathname === '/invitation') return !u.search && INVITATION.test(u.hash.slice(1)) ? app(`/invitation${u.hash}`) : null
  // La coque relit chaque paramètre (`relier`, `lien.rs`) : sans la fiche, il n'y a rien à ouvrir.
  if (u.pathname === '/relier') return u.searchParams.get('source') && u.searchParams.get('cle') ? app(`/relier${u.search}`) : null
  const visiteur = /^\/p\/([^/]+)\/?$/.exec(u.pathname)?.[1]
  if (visiteur !== undefined) return !u.search && VISITEUR.test(visiteur) ? app(`/p/${visiteur}`) : null

  const [, t, toile, e, element, ...reste] = u.pathname.split('/')
  if (t !== 't' || !TABLEAU.test(toile ?? '') || reste.length || u.search) return null
  if (e === undefined) return app(`/t/${toile}`)
  if (e !== 'e' || !ELEMENT.test(element ?? '')) return null
  const bloc = u.hash.slice(1)
  return app(`/t/${toile}/e/${element}${ELEMENT.test(bloc) ? `#${bloc}` : ''}`)
}

/** Un Mac, un iPhone ou un iPad : là où l'app existe et répond à `notak://`. */
const appareilApple = () => navigateurIos() || /Macintosh/.test(navigator.userAgent)

/** Notak posé sur l'écran d'accueil ou dans le Dock depuis le navigateur : c'est déjà une application, choisie. */
const installee = () => typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches

/**
 * Ce qu'ouvre « Ouvrir dans l'application » sur cette page ; `null` là où le geste n'a pas lieu d'être, l'app comprise.
 * `invitation` : le jeton que la page a retiré de son adresse (`Invitation.tsx`). `local` : les toiles de ce navigateur,
 * que l'app n'a pas ; le lien la ramène seulement au premier plan (`ramene_seulement`, `lien.rs`).
 */
export function lienPourLAppIci({ invitation = null, local = false }: { invitation?: string | null; local?: boolean } = {}): string | null {
  if (dansCoque() || installee() || !appareilApple()) return null
  if (local) return 'notak://'
  return lienPourLApp(invitation ? `${location.origin}/invitation#${invitation}` : location.href)
}

/** Où prendre l'app, pour qui ne l'a pas. */
export const TELECHARGER_APP = 'https://notak.app/telecharger'

const CLE_NAVIGATEUR = 'notak:app:navigateur'
const NAVIGATEUR_MS = 7 * 24 * 3600_000

/** « Rester dans le navigateur » : la proposition se tait sept jours sur cet appareil. */
export function garderLeNavigateur(maintenant = Date.now()): void {
  try {
    localStorage.setItem(CLE_NAVIGATEUR, String(maintenant))
  } catch {
    // Sans stockage, le choix vaut pour cette page.
  }
}

export function navigateurGarde(maintenant = Date.now()): boolean {
  try {
    const depuis = Number(localStorage.getItem(CLE_NAVIGATEUR) ?? Number.NaN)
    return depuis <= maintenant && maintenant - depuis < NAVIGATEUR_MS
  } catch {
    return false
  }
}
