import { useEffect, useMemo, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { CorrectionPage } from '../../../coeur/tableau'
import type { EtatEcriture } from './correction/ecrire'
import type { MoteurCorrection, PagePassages } from './correction/moteur'
import type { Passage, Segment } from './correction/passages'
import type { MoteurPdf } from './PagePdf'
import { type CorrectionLue, parCle } from './corrections'
import type { MorceauTexte } from './recherche'
import { optionsDocument } from './ressources'

/** Le texte d'une page, morceau par morceau, comme le calque de texte le découpe. */
export const morceauxDe = (c: { items: readonly unknown[] }): MorceauTexte[] =>
  (c.items as readonly Partial<MorceauTexte>[]).flatMap((it) => (typeof it.str === 'string' ? [{ str: it.str, hasEOL: !!it.hasEOL }] : []))

/**
 * L'atelier des corrections d'un PDF ouvert : le moteur (`correction/`, chargé à la première correction à montrer ou à
 * faire) et les pages corrigées, chacune un petit PDF d'une page que pdf.js dessine comme les autres. Ce qu'on voit est
 * donc ce qui se télécharge.
 */
export class Atelier {
  private moteur_: Promise<MoteurCorrection> | null = null
  private travailleur: InstanceType<MoteurPdf['PDFWorker']> | null = null
  private ouverts = new Set<PDFDocumentProxy>()
  private ferme = false
  constructor(
    private adresse: string,
    private pdfjs: MoteurPdf,
    private doc: PDFDocumentProxy,
  ) {}

  moteur(): Promise<MoteurCorrection> {
    if (!this.moteur_) {
      const octets = () => fetch(this.adresse).then(async (r) => (r.ok ? new Uint8Array(await r.arrayBuffer()) : Promise.reject(new Error(String(r.status)))))
      const p = Promise.all([import('./correction/moteur'), import('./correction/polices')]).then(([{ MoteurCorrection }, { Polices }]) =>
        MoteurCorrection.ouvrir(octets, this.doc, this.pdfjs.OPS, new Polices()),
      )
      this.moteur_ = p
      // Le réseau a manqué : la prochaine demande réessaie.
      p.catch(() => {
        if (this.moteur_ === p) this.moteur_ = null
      })
    }
    return this.moteur_
  }

  async passages(page: number): Promise<PagePassages> {
    return (await this.moteur()).page(page)
  }

  async jauger(page: number, passage: Passage, segments: readonly Segment[]): Promise<EtatEcriture & { bas: number }> {
    return (await this.moteur()).jauger(page, passage, segments)
  }

  /** La page corrigée, ouverte par pdf.js ; `null` : elle se montre telle quelle. */
  async page(page: number, corrections: Readonly<Record<string, CorrectionPage>>): Promise<{ doc: PDFDocumentProxy; etats: Map<string, EtatEcriture> } | null> {
    const corrigee = await (await this.moteur()).pageCorrigee(page, corrections)
    if (!corrigee || this.ferme) return null
    // Un seul travailleur pour toutes les pages corrigées : pdf.js en ouvrirait un par document.
    this.travailleur ??= new this.pdfjs.PDFWorker()
    const doc = await this.pdfjs.getDocument({ data: corrigee.octets, worker: this.travailleur, ...optionsDocument() }).promise
    if (this.ferme) {
      void doc.destroy()
      return null
    }
    this.ouverts.add(doc)
    return { doc, etats: corrigee.etats }
  }

  /** Le texte de la page corrigée, pour la recherche ; `null` : celui de l'original. */
  async texte(page: number, corrections: Readonly<Record<string, CorrectionPage>>): Promise<MorceauTexte[] | null> {
    const corrigee = await this.page(page, corrections)
    if (!corrigee) return null
    try {
      return morceauxDe(await (await corrigee.doc.getPage(1)).getTextContent())
    } finally {
      this.rendre(corrigee.doc)
    }
  }

  /** Rend une page remplacée, un peu après : l'écran la quitte d'abord. */
  rendre(doc: PDFDocumentProxy) {
    setTimeout(() => {
      if (this.ouverts.delete(doc)) void doc.destroy()
    }, 3000)
  }

  async document(corrections: readonly CorrectionLue[]): Promise<{ octets: Uint8Array; restees: string[] }> {
    return (await this.moteur()).documentCorrige(parCle(corrections))
  }

  fermer() {
    this.ferme = true
    for (const d of this.ouverts) void d.destroy()
    this.ouverts.clear()
    this.travailleur?.destroy()
  }
}

/** L'atelier du PDF ouvert ; `null` tant qu'il se charge. */
export function useAtelier(adresse: string, pret: { pdfjs: MoteurPdf; doc: PDFDocumentProxy } | null): Atelier | null {
  const { pdfjs, doc } = pret ?? {}
  const atelier = useMemo(() => (pdfjs && doc ? new Atelier(adresse, pdfjs, doc) : null), [adresse, pdfjs, doc])
  // Fermé un instant après : le mode strict de React démonte et remonte aussitôt, avec le même atelier.
  const vivants = useRef(new WeakSet<Atelier>())
  useEffect(() => {
    if (!atelier) return
    vivants.current.add(atelier)
    return () => {
      vivants.current.delete(atelier)
      setTimeout(() => {
        if (!vivants.current.has(atelier)) atelier.fermer()
      }, 0)
    }
  }, [atelier])
  return atelier
}

interface PageRendue {
  /** Les corrections qu'elle porte, en texte : deux versions pareilles ne se refont pas. */
  version: string
  /** `null` : aucune n'a trouvé sa place, ou la page n'a pas pu se refaire ; l'original se montre. */
  doc: PDFDocumentProxy | null
  etats: ReadonlyMap<string, EtatEcriture>
  echec: boolean
}

const SANS_ETATS: ReadonlyMap<string, EtatEcriture> = new Map()
export const versionDe = (corrections: Readonly<Record<string, CorrectionPage>>): string => {
  const cles = Object.keys(corrections).sort()
  return cles.length === 0 ? '' : JSON.stringify(cles.map((k) => [k, corrections[k]!.cadre, corrections[k]!.apres, corrections[k]!.styles]))
}

/**
 * Les pages corrigées à montrer. `visibles` : les pages dont on a besoin maintenant (1 pour la première) ; `provisoire` :
 * une page montrée autrement que ce qui est gardé, le temps d'une saisie (son passage retiré, l'éditeur à sa place).
 */
export function usePagesCorrigees(atelier: Atelier | null, corrections: readonly CorrectionLue[], visibles: readonly number[], provisoire: { page: number; cle: string; correction: CorrectionPage } | null) {
  const [rendues, setRendues] = useState<ReadonlyMap<number, PageRendue>>(new Map())
  const rendues_ = useRef(rendues)
  rendues_.current = rendues
  /** La version que chaque page doit montrer, et celles qui se préparent. */
  const voulues = useRef(new Map<number, string>())
  const enCours = useRef(new Set<string>())
  const voulue = (page: number): Record<string, CorrectionPage> => {
    const siennes = parCle(corrections, page)
    return provisoire?.page === page ? { ...siennes, [provisoire.cle]: provisoire.correction } : siennes
  }

  useEffect(() => {
    voulues.current.clear()
    enCours.current.clear()
    setRendues((m) => (m.size === 0 ? m : new Map()))
  }, [atelier])

  const vues = visibles.join(',')
  useEffect(() => {
    if (!atelier) return
    for (const page of visibles) {
      const siennes = voulue(page)
      const version = versionDe(siennes)
      voulues.current.set(page, version)
      const demande = `${page}:${version}`
      if (version === '' || rendues_.current.get(page)?.version === version || enCours.current.has(demande)) continue
      enCours.current.add(demande)
      const poser = (r: Omit<PageRendue, 'version'>) => {
        enCours.current.delete(demande)
        // Une autre version est voulue depuis : celle-ci ne sert plus.
        if (voulues.current.get(page) !== version) return void (r.doc && atelier.rendre(r.doc))
        const avant = rendues_.current.get(page)?.doc
        if (avant) atelier.rendre(avant)
        setRendues((m) => new Map(m).set(page, { version, ...r }))
      }
      atelier.page(page, siennes).then(
        (r) => poser({ doc: r?.doc ?? null, etats: r?.etats ?? SANS_ETATS, echec: r === null }),
        () => poser({ doc: null, etats: SANS_ETATS, echec: true }),
      )
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [atelier, vues, corrections, provisoire])

  return {
    /** Le document à montrer pour cette page : l'original, sa version corrigée, ou `null` tant qu'elle se prépare. */
    docDe(page: number, original: PDFDocumentProxy): { doc: PDFDocumentProxy; index: number; version: string } | null {
      if (versionDe(voulue(page)) === '') return { doc: original, index: page - 1, version: '' }
      const r = rendues.get(page)
      if (!r) return null
      return r.doc ? { doc: r.doc, index: 0, version: r.version } : { doc: original, index: page - 1, version: r.version }
    },
    etatsDe: (page: number) => rendues.get(page)?.etats ?? SANS_ETATS,
    echecDe: (page: number) => !!rendues.get(page)?.echec,
    versionDe: (page: number) => versionDe(parCle(corrections, page)),
  }
}
