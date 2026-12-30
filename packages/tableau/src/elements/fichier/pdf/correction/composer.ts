import type { Passage } from './passages'

/**
 * Remet à la ligne le texte d'un passage, à sa place : la même largeur, le même interligne, le même alignement que le
 * texte d'avant. Le reste de la page ne bouge pas ; un texte devenu trop long pour sa place est écrit quand même, et
 * signalé (`depasse`), plutôt que réduit en silence.
 */

/** Une lettre à poser : son style et la largeur qu'elle prend, en points, l'espace entre les lettres comprise. */
export interface Lettre {
  c: string
  style: number
  l: number
  /** Pour une coupure possible (U+00AD), la largeur du trait d'union qu'elle montre en bout de ligne. */
  coupee?: number
}

export interface LigneComposee<T extends Lettre> {
  /** Ses lettres, et où chacune commence, en points du bord gauche de la page. */
  lettres: { lettre: T; x: number }[]
  /** Sa ligne de base, en points depuis le haut de la page. */
  base: number
  /** Le rang de sa première lettre dans le texte composé. */
  debut: number
}

export interface Composition<T extends Lettre = Lettre> {
  lignes: LigneComposee<T>[]
  /** Le bas du texte, en points. */
  bas: number
  /** Le texte ne tient plus à sa place : trop de lignes, ou un mot plus large que son bloc. */
  depasse: boolean
}

/** Ce qu'il faut du passage pour composer son texte. */
export type Gabarit = Pick<Passage, 'x' | 'largeur' | 'retrait' | 'base' | 'interligne' | 'limiteBas' | 'cadre' | 'nombreDeLignes' | 'alignement' | 'suspend'> & {
  /** La taille du texte, en points. */
  taille: number
  /** De combien une ligne justifiée peut serrer chacune de ses espaces, en points, pour garder un mot de plus. */
  serre?: number
}

/** Ce qu'une ponctuation en bout de ligne laisse dépasser dans la marge, en part de sa largeur (`Passage.suspend`). */
export const SUSPENDUES: Readonly<Record<string, number>> = { '.': 0.8, ',': 0.8, '-': 0.55, '\u2010': 0.55, '\u00ad': 0.55, ':': 0.3, ';': 0.3, '–': 0.2, '—': 0.2 }

const COUPURE = '\u00ad'
const ESPACE = /^[ \t]$/
/** Les espaces qui ne coupent pas une ligne : « 12 000 € », « Pourquoi ? ». */
const AVANT_PONCTUATION = /^[?!:;»%€]$/

/** Peut-on aller à la ligne après cette lettre ? */
function coupeApres(lettres: readonly Lettre[], i: number): boolean {
  const c = lettres[i]!.c
  const suivante = lettres[i + 1]?.c ?? ''
  if (c === COUPURE) return true
  if (ESPACE.test(c)) return !ESPACE.test(suivante) && !AVANT_PONCTUATION.test(suivante) && lettres[i - 1]?.c !== '«'
  // Un trait d'union entre deux lettres ; pas celui d'un nombre négatif, ni d'un tiret de dialogue.
  return /^[-\u2010]$/.test(c) && /^\p{L}$/u.test(lettres[i - 1]?.c ?? '') && /^\p{L}$/u.test(suivante)
}

/** La ligne telle qu'elle se montre : sans espace en bout, une coupure n'y montre son trait d'union qu'à la fin. */
function montree<T extends Lettre>(lettres: T[]): T[] {
  const nette = sansBlancs(lettres)
  return nette.flatMap((l, i) => (l.c !== COUPURE ? [l] : i === nette.length - 1 && l.coupee !== undefined ? [{ ...l, l: l.coupee }] : []))
}
const large = (lettres: readonly Lettre[]) => lettres.reduce((n, l) => n + l.l, 0)
const sansBlancs = <T extends Lettre>(lettres: T[]): T[] => {
  let fin = lettres.length
  while (fin > 0 && ESPACE.test(lettres[fin - 1]!.c)) fin--
  return lettres.slice(0, fin)
}

/** Ce que cette lettre, en bout de ligne, laisse dans la marge. */
const depassement = (l: Lettre | undefined): number => (l ? (SUSPENDUES[l.c] ?? 0) * (l.coupee ?? l.l) : 0)

/** Les lignes d'un paragraphe (sans retour voulu) : au plus long qui tienne. */
function couper<T extends Lettre>(lettres: T[], largeurDe: (n: number) => number, premiere: number, jeu: number, suspend: boolean, serre: number): { lettres: T[]; debut: number }[] {
  const lignes: { lettres: T[]; debut: number }[] = []
  let debut = 0
  while (debut < lettres.length) {
    const place = largeurDe(premiere + lignes.length)
    let fin = -1
    let l = 0
    let espaces = 0
    let i = debut
    for (; i < lettres.length; i++) {
      const lettre = lettres[i]!
      l += lettre.l
      // Une espace en bout de ligne n'a pas besoin de place.
      const pend = suspend ? depassement(lettre) : 0
      const tient = place + jeu + serre * espaces
      if (ESPACE.test(lettre.c)) espaces++
      if (l - pend > tient && !ESPACE.test(lettre.c)) break
      const avant = suspend && ESPACE.test(lettre.c) && i > debut ? depassement(lettres[i - 1]!) : pend
      if (coupeApres(lettres, i) && l + (lettre.coupee ?? 0) - avant <= tient + (ESPACE.test(lettre.c) ? lettre.l : 0)) fin = i + 1
    }
    if (i >= lettres.length) fin = lettres.length
    // Un mot plus large que la ligne : il la prend seul, et dépasse.
    else if (fin < 0) {
      fin = lettres.length
      for (let k = i; k < lettres.length; k++)
        if (coupeApres(lettres, k)) {
          fin = k + 1
          break
        }
    }
    lignes.push({ lettres: montree(lettres.slice(debut, fin)), debut })
    debut = fin
  }
  return lignes.length > 0 ? lignes : [{ lettres: [], debut: 0 }]
}

/** Compose ces lettres à la place du passage ; un « \n » est un retour à la ligne. */
export function composer<T extends Lettre>(g: Gabarit, lettres: readonly T[]): Composition<T> {
  const paragraphes: T[][] = [[]]
  for (const l of lettres) {
    if (l.c === '\n') paragraphes.push([])
    else paragraphes[paragraphes.length - 1]!.push(l)
  }
  // Les retours en fin de texte n'ajoutent pas de ligne.
  while (paragraphes.length > 1 && paragraphes[paragraphes.length - 1]!.every((l) => ESPACE.test(l.c))) paragraphes.pop()

  const place = (rang: number) => g.largeur - (rang === 0 ? g.retrait : 0)
  const lignes: LigneComposee<T>[] = []
  let tropLarge = false
  const serre = g.alignement === 'justifie' ? (g.serre ?? 0) : 0
  let avant = 0
  for (const p of paragraphes) {
    const coupees = couper(p, place, lignes.length, 0.06 * g.taille, g.suspend, serre)
    const depuis = avant
    avant += p.length + 1
    coupees.forEach(({ lettres: l, debut }, k) => {
      const rang = lignes.length
      const largeur = large(l) - (g.suspend ? depassement(l[l.length - 1]) : 0)
      const reste = place(rang) - largeur
      const espaces = l.filter((x) => ESPACE.test(x.c)).length
      if (reste < -0.1 * g.taille - serre * espaces) tropLarge = true
      // Une ligne justifiée remplit sa largeur, sauf la dernière de son paragraphe.
      const ajout = g.alignement === 'justifie' && k < coupees.length - 1 && espaces > 0 ? Math.max(-serre, reste / espaces) : 0
      let x = g.x + (rang === 0 ? g.retrait : 0)
      if (g.alignement === 'centre') x = g.x + (g.largeur - largeur) / 2
      if (g.alignement === 'droite') x = g.x + g.largeur - largeur
      lignes.push({
        lettres: l.map((lettre) => {
          const ici = x
          x += lettre.l + (ESPACE.test(lettre.c) ? ajout : 0)
          return { lettre, x: ici }
        }),
        base: g.base + rang * g.interligne,
        debut: depuis + debut,
      })
    })
  }
  const bas = g.cadre.y + g.cadre.h + (lignes.length - g.nombreDeLignes) * g.interligne
  const vide = lignes.every((l) => l.lettres.length === 0)
  return { lignes, bas, depasse: !vide && (tropLarge || (lignes.length > g.nombreDeLignes && bas > g.limiteBas + 0.12 * g.taille)) }
}
