import { readFileSync } from 'node:fs'
import { PDFDocument, PDFName, type PDFPageLeaf, StandardFonts } from 'pdf-lib'
import type { CorrectionPage } from '../../../../coeur/tableau'
import { MoteurCorrection } from './moteur'
import type { Passage, Segment } from './passages'
import { Polices } from './polices'
import { cadreDe, texteEtStyles } from './texte'

/** Pour les essais : un petit livret écrit à la main, opération par opération, et le moteur ouvert dessus par pdf.js lui-même. */

/** pdf.js pour Node, tel que ces essais s'en servent. */
interface PdfjsLecture {
  OPS: Record<string, number>
  getDocument(o: object): { promise: Promise<{ numPages: number; getPage(n: number): Promise<{ getTextContent(): Promise<{ items: { str?: string; hasEOL?: boolean }[] }> }>; getOutline(): Promise<{ title: string }[] | null> }> }
}
const pdfjs = async () => (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as PdfjsLecture
const PAQUETS = decodeURIComponent(new URL('../../../../../node_modules/@fontsource/', import.meta.url).pathname)

/** Les polices de secours, prises dans leurs paquets au lieu d'être demandées à l'application. */
export const policesDuDisque = () => new Polices(async (f) => new Uint8Array(readFileSync(`${PAQUETS}${f.replace(/-latin.*$/, '')}/files/${f}`)))

/**
 * Un PDF d'une page de 400 × 300 points par flux donné. `F1` est Helvetica, `F2` Helvetica gras, `F3` Times ; `change`
 * peut toucher au document avant qu'il s'enregistre. Les flux restent lisibles : on y cherche l'ancien texte.
 */
export async function livret(flux: readonly string[], change?: (doc: PDFDocument, pages: PDFPageLeaf[]) => void | Promise<void>): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const polices = { F1: await doc.embedFont(StandardFonts.Helvetica), F2: await doc.embedFont(StandardFonts.HelveticaBold), F3: await doc.embedFont(StandardFonts.TimesRoman) }
  const pages = flux.map((f) => {
    const page = doc.addPage([400, 300])
    page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.stream(f)))
    for (const [nom, police] of Object.entries(polices)) page.node.setFontDictionary(PDFName.of(nom), police.ref)
    return page.node
  })
  await doc.flush()
  await change?.(doc, pages)
  return doc.save({ useObjectStreams: false })
}

export async function lire(octets: Uint8Array) {
  return (await pdfjs()).getDocument({ data: octets.slice(), verbosity: 0, useSystemFonts: false }).promise
}

export async function moteurDe(octets: Uint8Array): Promise<MoteurCorrection> {
  return MoteurCorrection.ouvrir(async () => octets, await lire(octets), (await pdfjs()).OPS, policesDuDisque())
}

/** Le texte d'une page tel qu'on le cherche et le copie. */
export async function texteDe(octets: Uint8Array, page = 1): Promise<string> {
  const { items } = await (await (await lire(octets)).getPage(page)).getTextContent()
  return items.map((i) => (i.str ?? '') + (i.hasEOL ? '\n' : '')).join('')
}

/** La correction d'un passage, comme l'écran la garde. */
export function corriger(page: number, passage: Passage, apres: string | readonly Segment[]): CorrectionPage {
  return { page, cadre: cadreDe(passage, { largeur: 400, hauteur: 300 }), avant: passage.texte, ...texteEtStyles(typeof apres === 'string' ? [{ texte: apres, style: 0 }] : apres) }
}

/** Les flux de contenu du document, tels qu'ils s'écrivent. */
export async function fluxDe(octets: Uint8Array): Promise<string> {
  const { fluxDeLaPage } = await import('./alignement')
  const doc = await PDFDocument.load(octets)
  return doc.getPages().map((p) => new TextDecoder('latin1').decode(fluxDeLaPage(p))).join('\n')
}
