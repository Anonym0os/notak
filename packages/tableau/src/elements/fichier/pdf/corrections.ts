import type { CorrectionPage, Fichier } from '../../../coeur/tableau'

/**
 * Les corrections du texte d'un PDF, sans pdf.js ni moteur : ce qui se garde dans l'élément Fichier
 * (`Fichier.corrections`), une entrée par passage, avec le texte d'avant et celui d'après. Deux personnes qui corrigent
 * deux passages gardent chacune la leur ; le fichier d'origine ne change pas. Ce qui vient du document est relu avant de
 * servir : un autre appareil ou une autre version a pu l'écrire.
 */

export interface CorrectionLue extends CorrectionPage {
  cle: string
}

/** Au-delà, ce n'est plus la correction d'un passage. */
export const TEXTE_MAX = 20_000

const nombre = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const texte = (v: unknown): v is string => typeof v === 'string' && v.length <= TEXTE_MAX

function lue(cle: string, brut: unknown): CorrectionLue | null {
  if (!brut || typeof brut !== 'object') return null
  const c = brut as Partial<CorrectionPage>
  if (!Number.isInteger(c.page) || c.page! < 1 || !texte(c.avant) || !texte(c.apres)) return null
  if (!Array.isArray(c.cadre) || c.cadre.length !== 4 || !c.cadre.every((v) => nombre(v) && v >= 0 && v <= 1) || c.cadre[2] <= 0 || c.cadre[3] <= 0) return null
  const styles = Array.isArray(c.styles)
    ? c.styles.filter((s): s is [number, number, number] => Array.isArray(s) && s.length === 3 && s.every((v) => Number.isInteger(v) && v >= 0) && s[1] > s[0])
    : []
  return {
    cle,
    page: c.page!,
    cadre: [c.cadre[0], c.cadre[1], c.cadre[2], c.cadre[3]],
    avant: c.avant,
    apres: c.apres,
    ...(styles.length > 0 ? { styles } : {}),
    ...(typeof c.par?.id === 'string' && typeof c.par.nom === 'string' ? { par: { id: c.par.id, nom: c.par.nom } } : {}),
    ...(nombre(c.date) ? { date: c.date } : {}),
  }
}

/** Les corrections du document dans l'ordre de lecture : page par page, de haut en bas, puis de gauche à droite. */
export function correctionsLues(c: Pick<Fichier, 'corrections'>): CorrectionLue[] {
  return Object.entries(c.corrections ?? {})
    .flatMap(([cle, brut]) => lue(cle, brut) ?? [])
    .sort((a, b) => a.page - b.page || a.cadre[1] - b.cadre[1] || a.cadre[0] - b.cadre[0] || (a.cle < b.cle ? -1 : 1))
}

/** Celles d'une page (1 pour la première), par leur clé. */
export const parCle = (liste: readonly CorrectionLue[], page?: number): Record<string, CorrectionPage> =>
  Object.fromEntries(liste.filter((c) => page === undefined || c.page === page).map(({ cle, ...c }) => [cle, c]))

/** Ces deux cadres désignent le même passage : ils se recouvrent à plus de moitié. */
export function memePassage(a: CorrectionPage['cadre'], b: CorrectionPage['cadre']): boolean {
  const l = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0])
  const h = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1])
  if (l <= 0 || h <= 0) return false
  return (l * h) / (a[2] * a[3] + b[2] * b[3] - l * h) > 0.5
}

/** La correction déjà faite de ce passage. */
export const correctionDuPassage = (liste: readonly CorrectionLue[], page: number, cadre: CorrectionPage['cadre']): CorrectionLue | undefined =>
  liste.find((c) => c.page === page && memePassage(c.cadre, cadre))

/** Le nom d'un passage, tiré de sa place : deux personnes qui corrigent le même au même moment n'en font pas deux corrections. */
export const cleDuPassage = (page: number, cadre: CorrectionPage['cadre']): string => `p${page}-${Math.round(cadre[0] * 1000)}-${Math.round(cadre[1] * 1000)}`

/** Le fichier avec cette correction ; `null` : le passage retrouve son texte d'origine. */
export function poserCorrection(c: Fichier, cle: string, correction: CorrectionPage | null): Fichier {
  if (!correction && !c.corrections?.[cle]) return c
  const { corrections, ...sans } = c
  const suite = { ...corrections }
  if (correction) suite[cle] = correction
  else delete suite[cle]
  return Object.keys(suite).length > 0 ? { ...sans, corrections: suite } : sans
}

/** Un bout de texte gardé, retiré ou ajouté par une correction. */
export interface Ecart {
  genre: 'pareil' | 'retire' | 'ajoute'
  texte: string
}

/** Au-delà, comparer mot à mot coûterait trop : ce qui diffère se montre d'un bloc. */
const CASES_MAX = 250_000

/** Ce qu'une correction change, mot à mot : on voit la virgule ajoutée au milieu d'un long paragraphe. */
export function ecarts(avant: string, apres: string): Ecart[] {
  const mots = (s: string) => s.match(/\s+|[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu) ?? []
  const [a, b] = [mots(avant), mots(apres)]
  let debut = 0
  while (debut < a.length && debut < b.length && a[debut] === b[debut]) debut++
  let fin = 0
  while (fin < a.length - debut && fin < b.length - debut && a[a.length - 1 - fin] === b[b.length - 1 - fin]) fin++
  const [ma, mb] = [a.slice(debut, a.length - fin), b.slice(debut, b.length - fin)]

  const sortie: Ecart[] = []
  const ajouter = (genre: Ecart['genre'], texte: string) => {
    const dernier = sortie[sortie.length - 1]
    if (dernier?.genre === genre) dernier.texte += texte
    else if (texte) sortie.push({ genre, texte })
  }
  ajouter('pareil', a.slice(0, debut).join(''))
  if (ma.length * mb.length > CASES_MAX) {
    ajouter('retire', ma.join(''))
    ajouter('ajoute', mb.join(''))
  } else {
    // La plus longue suite de mots communs, puis ce qu'il y a entre eux : le retiré d'abord, l'ajouté ensuite.
    const n = mb.length + 1
    const t = new Uint32Array((ma.length + 1) * n)
    for (let i = ma.length - 1; i >= 0; i--)
      for (let j = mb.length - 1; j >= 0; j--) t[i * n + j] = ma[i] === mb[j] ? t[(i + 1) * n + j + 1]! + 1 : Math.max(t[(i + 1) * n + j]!, t[i * n + j + 1]!)
    let [i, j] = [0, 0]
    let [retire, ajoute] = ['', '']
    const vider = () => {
      ajouter('retire', retire)
      ajouter('ajoute', ajoute)
      retire = ajoute = ''
    }
    while (i < ma.length || j < mb.length) {
      if (i < ma.length && j < mb.length && ma[i] === mb[j]) {
        // Une espace commune entre deux mots changés ne les sépare pas.
        if (/^\s+$/.test(ma[i]!) && (retire || ajoute) && i + 1 < ma.length && j + 1 < mb.length && ma[i + 1] !== mb[j + 1]) {
          retire += ma[i]
          ajoute += mb[j]
        } else {
          vider()
          ajouter('pareil', ma[i]!)
        }
        i++
        j++
      } else if (j >= mb.length || (i < ma.length && t[(i + 1) * n + j]! >= t[i * n + j + 1]!)) retire += ma[i++]
      else ajoute += mb[j++]
    }
    vider()
  }
  ajouter('pareil', a.slice(a.length - fin).join(''))
  return sortie
}

/** Les mêmes, le texte gardé réduit à ce qui entoure un changement. */
export function abreger(liste: readonly Ecart[], autour = 32): Ecart[] {
  const debut = (s: string) => (s.length > autour + 8 ? `${s.slice(0, autour).replace(/\S*$/, '')}…` : s)
  const fin = (s: string) => (s.length > autour + 8 ? `…${s.slice(-autour).replace(/^\S*/, '')}` : s)
  return liste.map((e, i) => {
    if (e.genre !== 'pareil' || liste.length === 1) return e
    if (i === 0) return { ...e, texte: fin(e.texte) }
    if (i === liste.length - 1) return { ...e, texte: debut(e.texte) }
    return e.texte.length > 2 * autour + 8 ? { ...e, texte: `${debut(e.texte)} ${fin(e.texte)}` } : e
  })
}

/** La liste en clair, pour reporter les corrections dans le document d'origine. */
export function enClair(liste: readonly CorrectionLue[], mots: { page(n: number): string; avant: string; apres: string; retire: string }): string {
  return liste.map((c) => `${mots.page(c.page)}\n${mots.avant} ${c.avant}\n${mots.apres} ${c.apres.trim() ? c.apres : mots.retire}`).join('\n\n')
}
