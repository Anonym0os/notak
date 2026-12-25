/**
 * Passer du navigateur à l'app Notak : la page qu'on lit, en lien `notak://`, que l'app ouvre sur le même serveur
 * (`apps/bureau/src-tauri/src/lien.rs`).
 *
 * Un lien touché dans Messages ou Mail ouvre l'app de lui-même quand elle connaît le domaine du serveur
 * (`apps/serveur/src/lienApp.ts`). Ce passage sert aux autres serveurs, dont l'app ignore le domaine quand elle se
 * construit, et à qui est déjà dans son navigateur.
 */
import { dansCoque } from './bureau'
import { navigateurIos } from './serveur/appareil'

/** Les identifiants que `lien.rs` accepte (`tableau`, `element`). */
const TABLEAU = /^[\w-]{8,64}$/
const ELEMENT = /^[\w-]{1,64}$/

/**
 * L'adresse `notak://` de cette page ; `null` si l'app ne l'ouvrirait pas : une autre page que la bibliothèque, un dossier
 * ou une toile, ou un serveur en clair (hors de cet ordinateur, l'app veut du https).
 */
export function lienPourLApp(adresse: string): string | null {
  const u = new URL(adresse)
  const enLocal = u.protocol === 'http:' && u.hostname === 'localhost'
  if (u.protocol !== 'https:' && !enLocal) return null
  const app = (suite: string) => `notak://${u.host}${suite}`

  if (u.pathname === '/') {
    const noms = [...u.searchParams.keys()].join()
    if (noms === '') return app('/')
    const dossier = u.searchParams.get('dossier') ?? ''
    const element = u.searchParams.get('element')
    if (!TABLEAU.test(dossier) || (element !== null && !ELEMENT.test(element))) return null
    if (noms !== 'dossier' && noms !== 'dossier,element') return null
    return app(`/?dossier=${dossier}${element === null ? '' : `&element=${element}`}`)
  }

  const [, t, toile, e, element, ...reste] = u.pathname.split('/')
  if (t !== 't' || !TABLEAU.test(toile ?? '') || reste.length || u.search) return null
  if (e === undefined) return app(`/t/${toile}`)
  if (e !== 'e' || !ELEMENT.test(element ?? '')) return null
  const bloc = u.hash.slice(1)
  return app(`/t/${toile}/e/${element}${ELEMENT.test(bloc) ? `#${bloc}` : ''}`)
}

/** Un Mac, un iPhone ou un iPad : là où l'app existe et répond à `notak://`. */
const appareilApple = () => navigateurIos() || /Macintosh/.test(navigator.userAgent)

/** Ce qu'ouvre « Ouvrir dans l'application » sur cette page ; `null` là où le geste n'a pas lieu d'être, l'app comprise. */
export const lienPourLAppIci = (): string | null => (dansCoque() || !appareilApple() ? null : lienPourLApp(location.href))
