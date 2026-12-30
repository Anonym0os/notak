import { PDFArray, type PDFContext, PDFDict, type PDFDocument, PDFHexString, PDFName, PDFNumber, type PDFObject, type PDFPage, PDFRef, PDFStream, PDFString } from 'pdf-lib'
import { type Alignement, type FluxAligne, aligner, proprietesNommees, texteReel } from './alignement'
import { type Composition, type Lettre, composer } from './composer'
import { type Marque, type Remplacement, accoler, octetsLatin1, remplacer } from './flux'
import type { Passage, Segment, StyleTexte } from './passages'
import { type PoliceDuPdf, codeHexa, embarquer, lirePoliceDuPdf, retenir } from './policePdf'
import { type PoliceDeSecours, type Polices, repliDe } from './polices'
import { type Matrice, type Releve, type Trace, composer as composerMatrices, contient, inverser } from './releve'

/**
 * Écrit des corrections dans un PDF : les octets de l'ancien texte quittent le flux de la page, le nouveau s'écrit à sa
 * place, avec la police du document. Rien n'est recouvert ni masqué : l'ancien texte ne se cherche ni ne se copie plus.
 */

/** Une correction à écrire : le passage de la page, et son nouveau texte (vide : le passage s'en va). */
export interface AEcrire {
  passage: Passage
  segments: readonly Segment[]
}

/** Ce qu'une correction écrite a de particulier, à dire à qui corrige. */
export interface EtatEcriture {
  /** Le texte ne tient plus à sa place : il touche ce qui suit. */
  depasse: boolean
  /** Des lettres qu'aucune police n'a : elles ne sont pas écrites. */
  absentes: string
  /** Des lettres écrites dans une police proche, faute de les trouver dans celle du document. */
  remplacees: string
  /** Où le texte écrit se trouve sur la page, en points ; absent s'il n'en reste rien. */
  cadre?: { x: number; y: number; l: number; h: number }
}

/** Le cadre d'un texte composé : ses lignes en largeur, le haut du passage, et jusqu'où il descend. */
function cadreEcrit(passage: Passage, { lignes, bas }: Composition<LettreAEcrire>): EtatEcriture['cadre'] {
  const pleines = lignes.filter((l) => l.lettres.length > 0)
  if (pleines.length === 0) return undefined
  const x = Math.min(...pleines.map((l) => l.lettres[0]!.x))
  const xFin = Math.max(...pleines.map((l) => l.lettres.at(-1)!.x + l.lettres.at(-1)!.lettre.l))
  return { x, y: passage.cadre.y, l: xFin - x, h: bas - passage.cadre.y }
}

/** D'où vient le dessin d'une lettre. */
interface Glyphe {
  /** Une police du document (son dictionnaire), ou une police de secours. */
  source: { dict: PDFDict; police: PoliceDuPdf } | PoliceDeSecours
  code: number
  octets: 1 | 2
  /** Sa largeur naturelle, en fraction de la taille. */
  largeur: number
}
interface LettreAEcrire extends Lettre {
  glyphe: Glyphe | null
}

/** Les écritures d'une même lettre : la police a souvent l'une sans avoir l'autre. */
const PAREILLES: Readonly<Record<string, string>> = {
  '\u2019': "\u02bc'",
  "'": '\u2019\u02bc',
  '\u02bc': "\u2019'",
  '\u00a0': ' ',
  '\u202f': '\u2009\u00a0 ',
  '\u2009': '\u202f\u00a0 ',
  '\t': ' ',
  '-': '\u2010\u2011\u00ad',
  '\u2010': '-',
  '\u2011': '-\u2010',
  '\u2026': '…',
}
/** Une coupure possible dans un mot : un trait d'union, si la ligne finit là. */
const COUPURE = '\u00ad'
const estBlanc = (c: string) => /^\s$/.test(c)
/** Une espace fine se rend d'un cinquième de cadratin quand la police n'en a pas. */
const FINE = /^[\u202f\u2009]$/

const net = (v: number) => {
  const s = v.toFixed(4).replace(/\.?0+$/, '')
  return s === '-0' ? '0' : s
}

/** Une police du document à la place d'une trace, lue une fois par page. */
class PolicesDeLaPage {
  private lues = new Map<PDFDict, PoliceDuPdf | null>()
  constructor(private alignement: Alignement) {
    for (const [trace] of alignement.places) {
      const d = this.dictDe(trace)
      if (d) {
        const p = this.lire(d)
        if (p) retenir(p, trace.glyphes)
      }
    }
  }
  dictDe(trace: Trace): PDFDict | undefined {
    const place = this.alignement.places.get(trace)
    if (!place?.op.police) return undefined
    const d = place.flux.ressources?.lookupMaybe(PDFName.of('Font'), PDFDict)?.lookup(PDFName.of(place.op.police))
    return d instanceof PDFDict ? d : undefined
  }
  private lire(d: PDFDict): PoliceDuPdf | null {
    let p = this.lues.get(d)
    if (p === undefined) {
      try {
        p = lirePoliceDuPdf(d)
      } catch {
        p = null
      }
      this.lues.set(d, p)
    }
    return p
  }
  de(trace: Trace): { dict: PDFDict; police: PoliceDuPdf } | undefined {
    const dict = this.dictDe(trace)
    const police = dict && this.lire(dict)
    return dict && police ? { dict, police } : undefined
  }
}

function chercher(source: { dict: PDFDict; police: PoliceDuPdf } | undefined, c: string, variantes?: StyleTexte['variantes']): Glyphe | null {
  if (!source) return null
  const particuliere = variantes?.get(c)
  if (particuliere) return { source, code: particuliere.code, octets: source.police.octets, largeur: particuliere.largeur }
  for (const v of [c, ...(PAREILLES[c] ?? '')]) {
    const l = source.police.lettres.get(v)
    if (l) return { source, code: l.code, octets: source.police.octets, largeur: FINE.test(c) && !FINE.test(v) ? 0.2 : l.largeur }
  }
  return null
}
function chercherAilleurs(secours: readonly PoliceDeSecours[], c: string): Glyphe | null {
  for (const v of [c, ...(PAREILLES[c] ?? '')])
    for (const s of secours) {
      const g = s.sfnt.glyphes.get(v.codePointAt(0)!)
      if (g !== undefined) return { source: s, code: g, octets: 2, largeur: FINE.test(c) && !FINE.test(v) ? 0.2 : (s.sfnt.largeurs[g] ?? 0) / s.sfnt.upm }
    }
  return null
}

/** Le texte en lettres, chacune avec le dessin qu'elle aura, et ce qu'il a fallu remplacer. */
async function dessiner(segments: readonly Segment[], styles: readonly StyleTexte[], polices: PolicesDeLaPage, secours: Polices): Promise<{ lettres: LettreAEcrire[]; absentes: string; remplacees: string }> {
  const lettres: LettreAEcrire[] = []
  const absentes = new Set<string>()
  const remplacees = new Set<string>()
  for (const s of segments) {
    const style = styles[s.style] ?? styles[0]!
    const rang = styles[s.style] ? s.style : 0
    const source = polices.de(style.modele)
    const repli = repliDe(style.police)
    const cs = [...s.texte.normalize('NFC')]
    const trouvees = cs.map((c) => (c === '\n' ? null : chercher(source, c === COUPURE ? '-' : c, style.variantes)))
    const manque = cs.some((c, i) => c !== '\n' && !trouvees[i])
    if (manque) {
      const ailleurs = await secours.pour(repli, cs.filter((c, i) => c !== '\n' && !trouvees[i]).join('').replaceAll(COUPURE, '-'))
      if (!repli.pareille) {
        // Dans une police d'un autre dessin, c'est le mot entier qui change : une lettre seule y ferait tache.
        for (let i = 0; i < cs.length; ) {
          let fin = i
          while (fin < cs.length && !/\s/.test(cs[fin]!)) fin++
          const mot = cs.slice(i, fin)
          if (mot.some((_, k) => !trouvees[i + k])) {
            const autres = mot.map((c) => chercherAilleurs(ailleurs, c))
            mot.forEach((c, k) => {
              if (!autres[k]) return
              if (!trouvees[i + k]) remplacees.add(c)
              trouvees[i + k] = autres[k]!
            })
          }
          i = fin + 1
        }
      }
      cs.forEach((c, i) => {
        if (c === '\n' || trouvees[i]) return
        trouvees[i] = chercherAilleurs(ailleurs, c === COUPURE ? '-' : c)
        if (!trouvees[i] && !estBlanc(c)) absentes.add(c)
      })
    }
    cs.forEach((c, i) => {
      const glyphe = trouvees[i] ?? null
      const em = /^[ \u00a0\t]$/.test(c) && style.blanc !== undefined ? style.blanc : (glyphe?.largeur ?? (estBlanc(c) ? 0.25 : 0))
      const l = (em * style.etire + style.approche) * style.taille
      lettres.push(c === COUPURE ? { c, style: rang, glyphe, l: 0, coupee: l } : { c, style: rang, glyphe, l: c === '\n' ? 0 : l })
    })
  }
  return { lettres, absentes: [...absentes].join(''), remplacees: [...remplacees].join('') }
}

const hexaDeCouleur = (c: string) => {
  const n = Number.parseInt(c.slice(1), 16) || 0
  return `${[n >> 16, (n >> 8) & 255, n & 255].map((v) => net(v / 255)).join(' ')} rg`
}

/** Les ressources d'un flux corrigé : une copie, pour ne rien changer aux pages qui partagent les siennes. */
class RessourcesNeuves {
  readonly dict: PDFDict
  private n = 0
  private noms = new Map<PDFRef | PDFDict, string>()
  constructor(
    private ctx: PDFContext,
    origine: PDFDict | undefined,
  ) {
    this.dict = origine ? origine.clone(ctx) : ctx.obj({})
  }
  private copie(genre: string): PDFDict {
    const cle = PDFName.of(genre)
    const la = this.dict.lookupMaybe(cle, PDFDict)
    const d = this.copies.get(genre) ?? (la ? la.clone(this.ctx) : (this.ctx.obj({}) as PDFDict))
    this.copies.set(genre, d)
    this.dict.set(cle, d)
    return d
  }
  private copies = new Map<string, PDFDict>()
  private neuf(d: PDFDict): string {
    for (;;) {
      const nom = `Nk${this.n++}`
      if (!d.has(PDFName.of(nom))) return nom
    }
  }
  /** Le nom d'une police dans ces ressources : celui qu'elle a déjà, ou un neuf. */
  police(ref: PDFRef | PDFDict): string {
    const connu = this.noms.get(ref)
    if (connu) return connu
    const d = this.copie('Font')
    const existant = d.entries().find(([, v]) => v === ref || (v instanceof PDFRef && this.ctx.lookup(v) === ref))
    const nom = existant ? existant[0].decodeText() : this.neuf(d)
    if (!existant) d.set(PDFName.of(nom), ref instanceof PDFDict ? (this.ctx.getObjectRef(ref) ?? ref) : ref)
    this.noms.set(ref, nom)
    return nom
  }
  objet(ref: PDFRef): string {
    const d = this.copie('XObject')
    const nom = this.neuf(d)
    d.set(PDFName.of(nom), ref)
    return nom
  }
  retirerObjet(nom: string) {
    this.copie('XObject').delete(PDFName.of(nom))
  }
}

/** Le nouveau texte, en opérations de PDF. `place` : de la page montrée à l'espace où l'on écrit. */
function operations(doc: PDFDocument, c: Composition<LettreAEcrire>, styles: readonly StyleTexte[], place: Matrice, ressources: RessourcesNeuves, couleurDe: (s: StyleTexte) => string): string {
  const sortie: string[] = []
  let ouvert = -1
  const fermer = () => {
    if (ouvert >= 0) sortie.push('ET Q')
    ouvert = -1
  }
  for (const ligne of c.lignes) {
    for (let i = 0; i < ligne.lettres.length; ) {
      const { lettre, x } = ligne.lettres[i]!
      const s = styles[lettre.style]!
      // Une suite de lettres du même style, dans la même police.
      let fin = i + 1
      while (fin < ligne.lettres.length && ligne.lettres[fin]!.lettre.style === lettre.style && ligne.lettres[fin]!.lettre.glyphe?.source === lettre.glyphe?.source) fin++
      const suite = ligne.lettres.slice(i, fin)
      const suivante = ligne.lettres[fin]?.x
      i = fin
      if (!lettre.glyphe) continue
      if (ouvert !== lettre.style) {
        fermer()
        sortie.push(['q', couleurDe(s), 'BT 0 Tw 100 Tz 0 Ts', `${net((s.approche * s.taille) / s.etire)} Tc ${s.modele.rendu} Tr`].join(' '))
        ouvert = lettre.style
      }
      const source = lettre.glyphe.source
      const nom = ressources.police('sfnt' in source ? embarquer(doc, source) : source.dict)
      const pose: Matrice = [s.etire, 0, s.pente, -1, x, ligne.base - s.hausse * s.taille]
      const m = composerMatrices(place, pose)
      let codes = ''
      const morceaux: string[] = []
      suite.forEach(({ lettre: l, x: ici }, k) => {
        codes += codeHexa(l.glyphe!.code, l.glyphe!.octets)
        const apres = suite[k + 1]?.x ?? suivante
        if (apres === undefined) return
        // Ce que la lettre avance d'elle-même, et ce qu'elle doit avancer (une espace justifiée, un écart du document).
        const ecart = apres - ici - (l.glyphe!.largeur * s.etire + s.approche) * s.taille
        const pas = (-1000 * ecart) / (s.taille * s.etire)
        if (Math.abs(pas) < 0.5) return
        morceaux.push(`<${codes}>${net(pas)}`)
        codes = ''
      })
      if (codes) morceaux.push(`<${codes}>`)
      sortie.push(`/${nomEcrit(nom)} ${net(s.taille)} Tf ${m.map(net).join(' ')} Tm [${morceaux.join('')}] TJ`)
    }
  }
  fermer()
  return sortie.join('\n')
}

/** Un nom de ressource tel qu'il s'écrit dans un flux. */
const nomEcrit = (nom: string) => PDFName.of(nom).toString().slice(1)

/** L'opération de texte retirée : ce qu'elle avançait reste, pour ce qui la suit sur sa ligne. */
function retrait(t: Trace, op: { op: string; espaces?: string }): string {
  const avance = `[${net(-t.avance)}] TJ`
  if (op.op === "'") return `T* ${avance}`
  if (op.op === '"') return `${op.espaces} T* ${avance}`
  return avance
}

/** Une marque sans le texte qu'elle répétait ; son numéro dans la structure du document reste. */
function marqueMuette(flux: FluxAligne, m: Marque): string {
  const nomme = proprietesNommees(flux, m)
  const numero = nomme ? nomme.lookup(PDFName.of('MCID')) : /\/MCID\s+(\d+)/.exec(m.proprietes)?.[1]
  const n = numero instanceof PDFNumber ? numero.asNumber() : numero
  return n === undefined ? `${m.etiquette} BMC` : `${m.etiquette} <</MCID ${String(n)}>> BDC`
}

/** De combien la mise en page serre ses espaces : le moins qui coupe le texte d'origine là où il l'était. */
function serreDe(passage: Passage, origine: readonly LettreAEcrire[]): number {
  const taille = passage.styles[0]!.taille
  const attendus = passage.debuts.map((d) => [...passage.texte.slice(0, d).normalize('NFC')].length)
  let mieux = 0
  let justes = -1
  for (let k = 0; k <= 10; k++) {
    const serre = 0.01 * k * taille
    const debuts = composer({ ...passage, taille, serre }, origine).lignes.slice(1).map((l) => l.debut)
    const bons = attendus.filter((d, i) => debuts[i] === d).length
    if (bons > justes) [mieux, justes] = [serre, bons]
    if (bons === attendus.length) break
  }
  return mieux
}

/** Les corrections d'une page, composées sans rien écrire : ce que l'éditeur annonce pendant qu'on tape. */
export async function composerPage(page: PDFPage, releve: Releve, corrections: readonly AEcrire[], secours: Polices): Promise<{ alignement: Alignement; compositions: { composition: Composition<LettreAEcrire>; etat: EtatEcriture }[] } | null> {
  const alignement = aligner(page, releve.racine)
  if (!alignement) return null
  const polices = new PolicesDeLaPage(alignement)
  const compositions = []
  for (const { passage, segments } of corrections) {
    const { lettres, absentes, remplacees } = await dessiner(segments, passage.styles, polices, secours)
    const taille = passage.styles[0]!.taille
    const serre = passage.alignement === 'justifie' && passage.debuts.length > 0 ? serreDe(passage, (await dessiner(passage.segments, passage.styles, polices, secours)).lettres) : 0
    const composition = composer({ ...passage, taille, serre }, lettres)
    const cadre = cadreEcrit(passage, composition)
    compositions.push({ composition, etat: { depasse: composition.depasse, absentes, remplacees, ...(cadre ? { cadre } : {}) } })
  }
  return { alignement, compositions }
}

/**
 * Écrit ces corrections dans la page. `null` : la page ne s'aligne pas, elle est laissée telle quelle. `releve` : celui
 * de la page d'origine, dont viennent les passages.
 */
export async function ecrirePage(page: PDFPage, releve: Releve, corrections: readonly AEcrire[], secours: Polices): Promise<EtatEcriture[] | null> {
  const compose = await composerPage(page, releve, corrections, secours)
  if (!compose) return null
  const { alignement, compositions } = compose
  const ctx = page.doc.context
  const changes = new Map<FluxAligne, Remplacement[]>()
  const ressources = new Map<FluxAligne, RessourcesNeuves>()
  const changer = (f: FluxAligne, r: Remplacement) => changes.set(f, [...(changes.get(f) ?? []), r])
  const ressourcesDe = (f: FluxAligne) => {
    const r = ressources.get(f) ?? new RessourcesNeuves(ctx, f.ressources)
    ressources.set(f, r)
    return r
  }
  const retirees = new Set<Trace>()
  const marques = new Map<FluxAligne, Set<number>>()
  const numeros = new Set<number>()
  let enFin = ''

  corrections.forEach(({ passage }, i) => {
    const { composition } = compositions[i]!
    for (const t of passage.traces) {
      const place = alignement.places.get(t)
      if (!place || retirees.has(t)) continue
      retirees.add(t)
      changer(place.flux, { debut: place.op.debut, fin: place.op.fin, par: retrait(t, place.op) })
      for (const m of place.op.marques) {
        const n = /\/MCID\s+(\d+)/.exec(m.proprietes)?.[1]
        if (n) numeros.add(Number(n))
        const vues = marques.get(place.flux) ?? new Set()
        marques.set(place.flux, vues)
        if (vues.has(m.debut) || texteReel(place.flux, m) === null) continue
        vues.add(m.debut)
        changer(place.flux, { debut: m.debut, fin: m.fin, par: marqueMuette(place.flux, m) })
      }
    }
    // À la place du dernier texte retiré (un surlignage a pu se peindre entre deux lignes), si rien ne l'y rogne : il
    // garde ainsi son ordre dans la page, sa transparence et sa couleur.
    const siennes = new Set(passage.traces)
    const derniere = releve.traces.findLast((t) => siennes.has(t) && !t.invisible)
    const place = derniere && alignement.places.get(derniere)
    if (!derniere || !place || composition.lignes.every((l) => l.lettres.length === 0)) return
    const gauche = Math.min(...composition.lignes.flatMap((l) => l.lettres.slice(0, 1).map((x) => x.x)))
    const droite = Math.max(...composition.lignes.flatMap((l) => l.lettres.slice(-1).map((x) => x.x + x.lettre.l)))
    const cadre = { x: gauche, y: passage.cadre.y, l: droite - gauche, h: composition.bas - passage.cadre.y }
    const versIci = inverser(composerMatrices(releve.vue, derniere.matrice))
    if (versIci && (!derniere.rogne || contient(derniere.rogne, cadre, 1))) {
      const couleurDe = (s: StyleTexte) => {
        const p = alignement.places.get(s.modele)
        // La couleur telle que le PDF la dit (une quadrichromie le reste) ; à défaut, celle qu'il montre.
        return p?.flux === place.flux && p.op.couleur ? p.op.couleur : hexaDeCouleur(s.couleur)
      }
      changer(place.flux, { debut: place.op.bloc, fin: place.op.bloc, par: `${operations(page.doc, composition, passage.styles, versIci, ressourcesDe(place.flux), couleurDe)}\n` })
    } else {
      const versPage = inverser(releve.vue)
      if (versPage) enFin += `\n${operations(page.doc, composition, passage.styles, versPage, ressourcesDe(alignement.racine), (s) => hexaDeCouleur(s.couleur))}`
    }
  })

  const refaire = (f: FluxAligne): Uint8Array | null => {
    for (const enfant of f.formulaires) {
      const octets = refaire(enfant.flux)
      if (!octets) continue
      const dict = enfant.objet.dict.clone(ctx)
      for (const cle of ['Length', 'Filter', 'DecodeParms', 'PieceInfo', 'LastModified']) dict.delete(PDFName.of(cle))
      const neuf = ctx.flateStream(octets)
      for (const [cle, v] of dict.entries()) if (!neuf.dict.has(cle)) neuf.dict.set(cle, v)
      const r = ressources.get(enfant.flux)
      if (r) neuf.dict.set(PDFName.of('Resources'), r.dict)
      const miennes = ressourcesDe(f)
      changer(f, { debut: enfant.op.debut, fin: enfant.op.fin, par: `/${miennes.objet(ctx.register(neuf))} Do` })
      // L'ancien formulaire ne reste nommé que s'il sert encore ailleurs dans ce flux.
      f.objets.splice(f.objets.indexOf(enfant.op.nom), 1)
      if (!f.objets.includes(enfant.op.nom)) miennes.retirerObjet(enfant.op.nom)
    }
    const r = changes.get(f)
    return r ? remplacer(f.octets, r) : null
  }
  const refait = refaire(alignement.racine)
  if (refait || enFin) {
    const corps = refait ?? alignement.racine.octets
    // Écrit par-dessus la page, dans l'état graphique du départ.
    const flux = enFin ? accoler([octetsLatin1('q\n'), corps, octetsLatin1(`\nQ${enFin}\n`)]) : corps
    page.node.set(PDFName.of('Contents'), ctx.register(ctx.flateStream(flux)))
    const r = ressources.get(alignement.racine)
    if (r) page.node.set(PDFName.of('Resources'), r.dict)
    // Une vignette ou des données de l'application d'origine montreraient encore l'ancien texte.
    for (const cle of ['Thumb', 'PieceInfo', 'LastModified']) page.node.delete(PDFName.of(cle))
    if (numeros.size > 0) taireLaStructure(page, numeros)
  }
  return compositions.map((c) => c.etat)
}

/** L'arbre de structure d'un PDF balisé peut redire un texte (`ActualText`, `Alt`) : on le retire là où il a changé. */
function taireLaStructure(page: PDFPage, numeros: ReadonlySet<number>) {
  const ctx = page.doc.context
  const racine = page.doc.catalog.lookup(PDFName.of('StructTreeRoot'))
  if (!(racine instanceof PDFDict)) return
  const vus = new Set<PDFObject>()
  /** Cet élément porte-t-il un des contenus corrigés de la page ? */
  const visiter = (o: PDFObject | undefined, ici: PDFObject | undefined): boolean => {
    const v = o instanceof PDFRef ? ctx.lookup(o) : o
    if (v instanceof PDFNumber) return ici === page.ref && numeros.has(v.asNumber())
    if (v instanceof PDFArray) {
      let porte = false
      for (const e of v.asArray()) porte = visiter(e, ici) || porte
      return porte
    }
    if (!(v instanceof PDFDict) || vus.has(v)) return false
    vus.add(v)
    const laPage = v.get(PDFName.of('Pg')) ?? ici
    const n = v.lookup(PDFName.of('MCID'))
    if (n instanceof PDFNumber) return laPage === page.ref && numeros.has(n.asNumber())
    const porte = visiter(v.get(PDFName.of('K')), laPage)
    if (porte) for (const cle of ['ActualText', 'E']) v.delete(PDFName.of(cle))
    return porte
  }
  visiter(racine.get(PDFName.of('K')), undefined)
}

const reduit = (s: string) => s.normalize('NFKC').replace(/[\u02bc\u2019]/g, "'").replace(/\s+/g, ' ').trim()

/** Le sommaire du document suit un titre corrigé : une entrée qui portait l'ancien texte prend le nouveau. */
export function corrigerLeSommaire(doc: PDFDocument, textes: readonly { avant: string; apres: string }[]) {
  const nouveau = new Map(textes.filter((t) => t.apres.trim()).map((t) => [reduit(t.avant), reduit(t.apres)]))
  const vus = new Set<PDFDict>()
  const visiter = (premier: unknown) => {
    for (let e = premier; e instanceof PDFDict && !vus.has(e); e = e.lookup(PDFName.of('Next'))) {
      vus.add(e)
      const titre = e.lookup(PDFName.of('Title'))
      const texte = titre instanceof PDFString || titre instanceof PDFHexString ? nouveau.get(reduit(titre.decodeText())) : undefined
      if (texte) e.set(PDFName.of('Title'), PDFHexString.fromText(texte))
      visiter(e.lookup(PDFName.of('First')))
    }
  }
  const sommaire = doc.catalog.lookup(PDFName.of('Outlines'))
  if (sommaire instanceof PDFDict) visiter(sommaire.lookup(PDFName.of('First')))
}

/** Retire du document ce que plus rien ne désigne : sans cela, l'ancien flux d'une page corrigée y resterait. */
export function balayer(doc: PDFDocument) {
  const ctx = doc.context
  const gardes = new Set<PDFRef>()
  const { Root, Info, Encrypt, ID } = ctx.trailerInfo
  const aVoir: (PDFObject | undefined)[] = [Root, Info, Encrypt, ID]
  while (aVoir.length > 0) {
    const o = aVoir.pop()
    if (o instanceof PDFRef) {
      if (gardes.has(o)) continue
      gardes.add(o)
      aVoir.push(ctx.lookup(o))
    } else if (o instanceof PDFDict) for (const [, v] of o.entries()) aVoir.push(v)
    else if (o instanceof PDFArray) aVoir.push(...o.asArray())
    else if (o instanceof PDFStream) aVoir.push(o.dict)
  }
  for (const [ref] of ctx.enumerateIndirectObjects()) if (!gardes.has(ref)) ctx.delete(ref)
}

