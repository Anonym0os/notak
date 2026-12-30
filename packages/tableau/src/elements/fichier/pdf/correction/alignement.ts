import { type PDFContext, PDFArray, PDFDict, PDFHexString, PDFName, type PDFPage, PDFRawStream, PDFStream, PDFString, decodePDFRawStream } from 'pdf-lib'
import { type Marque, type OpObjet, type OpTexte, accoler, lireFlux, octetsLatin1 } from './flux'
import type { Conteneur, Trace } from './releve'

/**
 * Rapproche ce que pdf.js a montré (`releve.ts`) des octets du PDF : le premier texte relevé est la première opération
 * de texte du flux de la page, et ainsi de suite, formulaires compris. Si les comptes ne tombent pas juste, la page ne
 * se corrige pas : on ne retire jamais un octet dont on n'est pas sûr.
 */

export interface FluxAligne {
  octets: Uint8Array
  ressources: PDFDict | undefined
  formulaires: { op: OpObjet; objet: PDFRawStream; flux: FluxAligne }[]
  /** Les noms de tous les objets qu'il dessine. */
  objets: string[]
}

export interface PlaceDeTrace {
  flux: FluxAligne
  op: OpTexte
}

export interface Alignement {
  racine: FluxAligne
  places: ReadonlyMap<Trace, PlaceDeTrace>
}

/** Un flux qu'on ne sait pas décompresser, ou des formulaires qui se contiennent eux-mêmes : la page ne se corrige pas. */
const PROFONDEUR = 12

const FLUX = PDFName.of('Contents')
const RESSOURCES = PDFName.of('Resources')
const OBJETS = PDFName.of('XObject')
const FORMULAIRE = PDFName.of('Form')
const TEXTE_REEL = PDFName.of('ActualText')

const octetsDe = (s: PDFStream): Uint8Array => (s instanceof PDFRawStream ? decodePDFRawStream(s).decode() : s.getContents())

/** Le flux de la page, d'un seul tenant : un PDF peut le découper n'importe où entre deux mots. */
export function fluxDeLaPage(page: PDFPage): Uint8Array {
  const contenu = page.node.lookup(FLUX)
  if (contenu instanceof PDFStream) return octetsDe(contenu)
  if (!(contenu instanceof PDFArray)) return new Uint8Array(0)
  const morceaux: Uint8Array[] = []
  for (let i = 0; i < contenu.size(); i++) {
    const s = contenu.lookup(i)
    if (s instanceof PDFStream) morceaux.push(octetsDe(s), octetsLatin1('\n'))
  }
  return accoler(morceaux)
}

function lire(ctx: PDFContext, octets: Uint8Array, ressources: PDFDict | undefined, conteneur: Conteneur, places: Map<Trace, PlaceDeTrace>, profondeur: number): FluxAligne | null {
  if (profondeur > PROFONDEUR) return null
  const objets = ressources?.lookupMaybe(OBJETS, PDFDict)
  const flux: FluxAligne = { octets, ressources, formulaires: [], objets: [] }
  let rang = 0
  for (const op of lireFlux(octets)) {
    if (op.genre === 'texte') {
      const trace = conteneur.suite[rang++]
      if (trace?.genre !== 'texte') return null
      places.set(trace, { flux, op })
      continue
    }
    flux.objets.push(op.nom)
    const objet = objets?.lookup(PDFName.of(op.nom))
    if (!(objet instanceof PDFRawStream) || objet.dict.lookup(PDFName.of('Subtype')) !== FORMULAIRE) continue
    const dedans = conteneur.suite[rang++]
    if (dedans?.genre !== 'conteneur') return null
    // Un formulaire sans ressources prend celles de la page (les PDF d'avant 1.2).
    const enfant = lire(ctx, octetsDe(objet), objet.dict.lookupMaybe(RESSOURCES, PDFDict) ?? ressources, dedans, places, profondeur + 1)
    if (!enfant) return null
    flux.formulaires.push({ op, objet, flux: enfant })
  }
  return rang === conteneur.suite.length ? flux : null
}

/** L'alignement d'une page ; `null` : elle ne se lit pas assez sûrement pour être corrigée. */
export function aligner(page: PDFPage, racine: Conteneur): Alignement | null {
  try {
    const places = new Map<Trace, PlaceDeTrace>()
    const flux = lire(page.doc.context, fluxDeLaPage(page), page.node.Resources(), racine, places, 0)
    return flux && { racine: flux, places }
  } catch {
    return null
  }
}

/** Les propriétés d'une marque nommée (`/OC /MC0 BDC`), dans les ressources ; `undefined` : elles sont écrites sur place. */
export function proprietesNommees(flux: FluxAligne, m: Marque): PDFDict | undefined {
  if (!m.proprietes.startsWith('/')) return undefined
  const dict = flux.ressources?.lookupMaybe(PDFName.of('Properties'), PDFDict)?.lookup(PDFName.of(m.proprietes.slice(1)))
  return dict instanceof PDFDict ? dict : undefined
}

/** Le texte réel que porte une marque, à la place de ce que montrent ses glyphes ; `null` : aucun. */
export function texteReel(flux: FluxAligne, m: Marque): string | null {
  const nomme = proprietesNommees(flux, m)
  if (nomme) {
    const v = nomme.lookup(TEXTE_REEL)
    return v instanceof PDFString || v instanceof PDFHexString ? v.decodeText() : null
  }
  const hex = /\/ActualText\s*<([0-9a-f\s]*)>/i.exec(m.proprietes)
  if (hex) return PDFHexString.of(hex[1]!.replace(/\s/g, '')).decodeText()
  const litteral = /\/ActualText\s*\(((?:\\[\s\S]|[^\\()])*)\)/.exec(m.proprietes)
  return litteral ? PDFString.of(litteral[1]!).decodeText() : null
}

/** Des lettres d'un usage privé : le glyphe est dans la police, son sens n'est pas dans sa table. */
const PRIVEE = /[\ue000-\uf8ff]/

/**
 * Rend leur sens aux glyphes d'usage privé (un crochet dessiné pour des capitales) quand le PDF le dit à côté, dans
 * l'`ActualText` qui les entoure. Une marque qui couvre plusieurs textes ne dit pas lequel est lequel : on la laisse.
 */
export function nommerLesGlyphes({ places }: Alignement): void {
  const parMarque = new Map<string, Trace[]>()
  const fluxVus = new Map<FluxAligne, number>()
  const cle = (p: PlaceDeTrace, m: Marque) => {
    if (!fluxVus.has(p.flux)) fluxVus.set(p.flux, fluxVus.size)
    return `${fluxVus.get(p.flux)}:${m.debut}`
  }
  for (const [t, p] of places) for (const m of p.op.marques) parMarque.set(cle(p, m), [...(parMarque.get(cle(p, m)) ?? []), t])
  for (const [t, p] of places) {
    if (!PRIVEE.test(t.texte)) continue
    const marque = p.op.marques.find((m) => parMarque.get(cle(p, m))?.length === 1 && texteReel(p.flux, m))
    const vrai = marque && texteReel(p.flux, marque)
    if (!vrai) continue
    const connue = t.glyphes.length === 1 ? t.glyphes[0]!.connue : undefined
    t.texte = vrai
    t.glyphes = connue ? [{ u: vrai, connue }] : [{ u: vrai }]
  }
}
