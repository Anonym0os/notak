import { PDFArray, PDFDict, PDFDocument, PDFName, PDFObjectCopier, PDFPage } from 'pdf-lib'
import type { CorrectionPage } from '../../../../coeur/tableau'
import { aligner, nommerLesGlyphes } from './alignement'
import { type EtatEcriture, balayer, composerPage, corrigerLeSommaire, ecrirePage } from './ecrire'
import { type Passage, type Segment, passagesDe } from './passages'
import type { Polices } from './polices'
import { type PageLue, type Releve, relever } from './releve'
import { passageDuCadre, segmentsDe } from './texte'

/**
 * Le moteur des corrections, chargé quand on en a besoin (avec `pdf-lib`) : les passages d'une page, la page corrigée à
 * montrer, et le document corrigé à télécharger. Il part toujours du fichier d'origine, qu'il ne change pas.
 */

/** Pourquoi un document ou une page ne se corrige pas. */
export type Refus = 'protege' | 'illisible' | 'sans-texte'

export interface PagePassages {
  releve: Releve
  passages: Passage[]
  /** Aucun texte ne s'y corrige : la page est une image, ou son contenu ne se lit pas assez sûrement. */
  refus?: Refus
}

export interface PageCorrigee {
  /** Un PDF d'une seule page. */
  octets: Uint8Array
  etats: Map<string, EtatEcriture>
}

/** Ce qu'on demande au document ouvert par pdf.js. */
export interface DocumentLu {
  numPages: number
  getPage(n: number): Promise<unknown>
}

const RESERVE = { depasse: false, absentes: '', remplacees: '' }

export class MoteurCorrection {
  private pages = new Map<number, Promise<PagePassages>>()
  private constructor(
    private octets: () => Promise<Uint8Array>,
    private source: PDFDocument,
    private lu: DocumentLu,
    private ops: Readonly<Record<string, number>>,
    private polices: Polices,
  ) {}

  /** `octets` relit le fichier : rien ne le garde deux fois en mémoire. Un PDF chiffré lève `protege`. */
  static async ouvrir(octets: () => Promise<Uint8Array>, lu: DocumentLu, ops: Readonly<Record<string, number>>, polices: Polices): Promise<MoteurCorrection> {
    return new MoteurCorrection(octets, await charger(await octets()), lu, ops, polices)
  }

  /** Les passages d'une page (la première est 1), lus une fois. */
  page(numero: number): Promise<PagePassages> {
    let p = this.pages.get(numero)
    if (!p) {
      p = this.lirePage(numero)
      this.pages.set(numero, p)
      p.catch(() => this.pages.delete(numero))
    }
    return p
  }

  private async lirePage(numero: number): Promise<PagePassages> {
    const releve = await relever((await this.lu.getPage(numero)) as PageLue, this.ops)
    const alignement = aligner(this.source.getPage(numero - 1), releve.racine)
    if (!alignement) return { releve, passages: [], refus: releve.traces.some((t) => t.corrigeable) ? 'illisible' : 'sans-texte' }
    nommerLesGlyphes(alignement)
    const passages = passagesDe(releve)
    return { releve, passages, ...(passages.length === 0 ? { refus: 'sans-texte' as const } : {}) }
  }

  /** Les corrections d'une page qui ont trouvé leur passage. */
  private async aEcrire(numero: number, corrections: Readonly<Record<string, CorrectionPage>>) {
    const { releve, passages } = await this.page(numero)
    const trouvees: { cle: string; passage: Passage; segments: Segment[] }[] = []
    for (const [cle, c] of Object.entries(corrections)) {
      const passage = passageDuCadre(c.cadre, passages, releve.taille)
      if (passage && !trouvees.some((t) => t.passage === passage)) trouvees.push({ cle, passage, segments: segmentsDe(c, passage.styles.length) })
    }
    return { releve, trouvees }
  }

  /** Ce que donnerait ce texte à cette place, sans rien écrire. */
  async jauger(numero: number, passage: Passage, segments: readonly Segment[]): Promise<EtatEcriture & { bas: number }> {
    const { releve } = await this.page(numero)
    const r = await composerPage(this.source.getPage(numero - 1), releve, [{ passage, segments }], this.polices)
    const c = r?.compositions[0]
    return c ? { ...c.etat, bas: c.composition.bas } : { ...RESERVE, bas: passage.cadre.y + passage.cadre.h }
  }

  /** La page corrigée, seule dans un petit PDF, pour la montrer ; `null` : aucune correction n'a trouvé sa place. */
  async pageCorrigee(numero: number, corrections: Readonly<Record<string, CorrectionPage>>): Promise<PageCorrigee | null> {
    const { releve, trouvees } = await this.aEcrire(numero, corrections)
    if (trouvees.length === 0) return null
    const doc = await extrairePage(this.source, numero - 1)
    const etats = await ecrirePage(doc.getPage(0), releve, trouvees, this.polices)
    if (!etats) return null
    balayer(doc)
    return { octets: await enregistrer(doc), etats: new Map(trouvees.map((t, i) => [t.cle, etats[i]!])) }
  }

  /** Le document entier, ses corrections écrites. `restees` : celles qui n'ont pas pu l'être. */
  async documentCorrige(corrections: Readonly<Record<string, CorrectionPage>>): Promise<{ octets: Uint8Array; restees: string[] }> {
    const doc = await charger(await this.octets())
    const parPage = new Map<number, Record<string, CorrectionPage>>()
    for (const [cle, c] of Object.entries(corrections)) parPage.set(c.page, { ...parPage.get(c.page), [cle]: c })
    const ecrites = new Set<string>()
    for (const [numero, siennes] of parPage) {
      if (numero > doc.getPageCount()) continue
      const { releve, trouvees } = await this.aEcrire(numero, siennes)
      if (trouvees.length > 0 && (await ecrirePage(doc.getPage(numero - 1), releve, trouvees, this.polices))) for (const t of trouvees) ecrites.add(t.cle)
    }
    corrigerLeSommaire(doc, Object.entries(corrections).flatMap(([cle, c]) => (ecrites.has(cle) ? [c] : [])))
    balayer(doc)
    return { octets: await enregistrer(doc), restees: Object.keys(corrections).filter((c) => !ecrites.has(c)) }
  }
}

/** Un document que `pdf-lib` ne lit pas : chiffré, ou abîmé. */
export class DocumentRefuse extends Error {
  constructor(readonly refus: Refus) {
    super(refus)
  }
}

async function charger(octets: Uint8Array): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(octets, { updateMetadata: false })
  } catch (e) {
    throw new DocumentRefuse(/encrypt/i.test(String(e)) ? 'protege' : 'illisible')
  }
}

const enregistrer = (doc: PDFDocument) => doc.save({ addDefaultPage: false, updateFieldAppearances: false, objectsPerTick: 500 })

/** Une page seule dans un document neuf, sans ce qui la relie aux autres (liens, fils, structure). */
async function extrairePage(source: PDFDocument, index: number): Promise<PDFDocument> {
  const neuf = await PDFDocument.create({ updateMetadata: false })
  const copieur = PDFObjectCopier.for(source.context, neuf.context)
  const page = source.getPage(index).node.clone(source.context)
  for (const cle of ['B', 'StructParents', 'Thumb', 'PieceInfo', 'AA', 'Metadata']) page.delete(PDFName.of(cle))
  const annotations = page.lookupMaybe(PDFName.of('Annots'), PDFArray)
  if (annotations) {
    // Un lien ou une note désigne d'autres pages : gardé tel quel, il les emporterait toutes dans la copie.
    const seules = annotations.asArray().flatMap((a) => {
      const d = source.context.lookup(a)
      if (!(d instanceof PDFDict)) return []
      const copie = d.clone(source.context)
      for (const cle of ['Dest', 'A', 'AA', 'P', 'Popup', 'Parent', 'IRT', 'StructParent']) copie.delete(PDFName.of(cle))
      return [copie]
    })
    page.set(PDFName.of('Annots'), source.context.obj(seules))
  }
  const copie = copieur.copy(page)
  const ref = neuf.context.register(copie)
  neuf.addPage(PDFPage.of(copie, ref, neuf))
  // Les calques masqués du document le restent.
  const calques = source.catalog.get(PDFName.of('OCProperties'))
  if (calques) neuf.catalog.set(PDFName.of('OCProperties'), copieur.copy(calques))
  return neuf
}
