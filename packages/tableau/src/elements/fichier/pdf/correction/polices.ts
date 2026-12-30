import { CHEMIN_RESSOURCES_PDF } from '../ressources'
import type { PoliceLue } from './releve'
import { type Sfnt, lireSfnt } from './sfnt'

/**
 * Les polices de secours d'une correction. Un PDF n'embarque souvent que les lettres dont il se sert : la première
 * correction qui demande un « w » de plus ne le trouve pas. La même police entière, quand elle est libre (Inter,
 * Familjen Grotesk), ou celle de mêmes largeurs (Arimo pour Arial et Helvetica, Tinos pour Times New Roman, Cousine
 * pour Courier New, Carlito pour Calibri, Caladea pour Cambria), écrit les lettres qui manquent. Une autre police est
 * remplacée par la plus proche des trois genres, et c'est dit. L'application les sert elle-même, sous
 * `/pdfjs/polices/` (`apps/web/pdfjs/plugin.ts`) : ni CDN ni réseau tiers.
 */

export interface Repli {
  /** Le nom du paquet `@fontsource`, et du fichier. */
  famille: string
  graisse: number
  italique: boolean
  /** La même police, ou une de mêmes largeurs et de même dessin : la lettre ajoutée ne se remarque pas. */
  pareille: boolean
}

/** Les graisses servies de chaque famille. Tenu à jour avec `POLICES_PDF` du greffon Vite. */
export const GRAISSES: Readonly<Record<string, readonly number[]>> = {
  inter: [400, 500, 600, 700],
  'familjen-grotesk': [400, 500, 600, 700],
  arimo: [400, 700],
  tinos: [400, 700],
  cousine: [400, 700],
  carlito: [400, 700],
  caladea: [400, 700],
}

const FAMILLES: readonly [RegExp, string][] = [
  [/^inter(display|tight)?$/, 'inter'],
  [/^familjengrotesk$/, 'familjen-grotesk'],
  [/^(arial|helvetica|helveticaneue|arimo|liberationsans|nimbussans?)$/, 'arimo'],
  [/^(times|timesnewroman|tinos|liberationserif|nimbusroman)$/, 'tinos'],
  [/^(courier|couriernew|cousine|liberationmono|nimbusmono)$/, 'cousine'],
  [/^(calibri|carlito)$/, 'carlito'],
  [/^(cambria|caladea)$/, 'caladea'],
]

const POIDS: readonly [RegExp, number][] = [
  [/(extra|ultra)bold/, 800],
  [/(semi|demi)(bold)?/, 600],
  [/black|heavy/, 900],
  [/bold/, 700],
  [/medium/, 500],
  [/(extra|ultra)?light|thin|hairline/, 300],
]

/** La famille, la graisse et l'italique que dit le nom d'une police de PDF (`ABCDEF+Inter24pt-SemiBoldItalic`). */
export function lireNomDePolice(nom: string): { famille: string; graisse: number; italique: boolean } {
  const entier = nom.replace(/^[A-Z]{6}\+/, '')
  const bas = entier.toLowerCase().replace(/[\s_]/g, '')
  const [tete = '', ...suite] = bas.split(/[-,]/)
  const style = suite.join('') || tete
  const italique = /italic|oblique|ital$/.test(style)
  const graisse = POIDS.find(([r]) => r.test(style))?.[1] ?? 400
  const famille = tete
    .replace(/(semi|demi|extra|ultra)?(bold|light)|medium|regular|italic|oblique|black|heavy|roman$/g, '')
    .replace(/\d+pt$|variable(font)?|vf$|psmt$|ps$|mt$|std$|pro$|lt$/g, '')
  return { famille: famille || tete, graisse, italique }
}

/** La police de secours de celle-ci. */
export function repliDe(police: Pick<PoliceLue, 'nom' | 'genre' | 'gras' | 'italique'>): Repli {
  const lu = lireNomDePolice(police.nom)
  const connue = FAMILLES.find(([r]) => r.test(lu.famille))?.[1]
  const famille = connue ?? (police.genre === 'fixe' ? 'cousine' : police.genre === 'serif' ? 'tinos' : 'inter')
  const voulue = lu.graisse === 400 && police.gras ? 700 : lu.graisse
  const graisse = GRAISSES[famille]!.reduce((a, b) => (Math.abs(b - voulue) < Math.abs(a - voulue) || (Math.abs(b - voulue) === Math.abs(a - voulue) && b > a) ? b : a))
  return { famille, graisse, italique: lu.italique || police.italique, pareille: connue !== undefined && Math.abs(graisse - voulue) <= 100 }
}

/** Les alphabets servis, dans l'ordre où on y cherche une lettre. */
export const ALPHABETS = ['latin', 'latin-ext'] as const

/** Le fichier d'une police de secours, sous `/pdfjs/polices/`. */
export const fichierDuRepli = (r: Repli, alphabet: string) => `${r.famille}-${alphabet}-${r.graisse}-${r.italique ? 'italic' : 'normal'}.woff`

export type ChargerPolice = (fichier: string) => Promise<Uint8Array>

/** Va chercher une police auprès de l'application. */
export async function chargerPolice(fichier: string): Promise<Uint8Array> {
  const r = await fetch(new URL(`${CHEMIN_RESSOURCES_PDF}polices/${fichier}`, document.baseURI))
  if (!r.ok) throw new Error(`${fichier} : ${r.status}`)
  return new Uint8Array(await r.arrayBuffer())
}

export interface PoliceDeSecours {
  fichier: string
  sfnt: Sfnt
}

/** Les polices de secours déjà lues. Une police qui manque ne bloque rien : ses lettres seront dites manquantes. */
export class Polices {
  private lues = new Map<string, Promise<PoliceDeSecours | null>>()
  constructor(private charger: ChargerPolice = chargerPolice) {}

  private lire(fichier: string): Promise<PoliceDeSecours | null> {
    let p = this.lues.get(fichier)
    if (!p) {
      p = this.charger(fichier).then(
        (o) => {
          const sfnt = lireSfnt(o)
          return sfnt ? { fichier, sfnt } : null
        },
        () => {
          // Hors ligne aujourd'hui, peut-être pas demain : on redemandera.
          this.lues.delete(fichier)
          return null
        },
      )
      this.lues.set(fichier, p)
    }
    return p
  }

  /** Les polices où chercher les lettres de `texte` qui manquent à `r`, la seconde seulement si la première n'a pas tout. */
  async pour(r: Repli, texte: string): Promise<PoliceDeSecours[]> {
    const sortie: PoliceDeSecours[] = []
    for (const alphabet of ALPHABETS) {
      const p = await this.lire(fichierDuRepli(r, alphabet))
      if (p) sortie.push(p)
      if ([...texte].every((c) => sortie.some((x) => x.sfnt.glyphes.has(c.codePointAt(0)!)))) break
    }
    return sortie
  }
}
