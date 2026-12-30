import { PDFArray, type PDFContext, PDFDict, type PDFDocument, PDFName, PDFNumber, PDFRawStream, type PDFRef, PDFString, decodePDFRawStream } from 'pdf-lib'
import type { PoliceDeSecours } from './polices'
import type { GlypheVu, LettreConnue } from './releve'
import { dessinsDe } from './sfnt'

/** Les polices d'un PDF, vues d'une correction : les lettres qu'on peut y prendre, et celles qu'on ajoute au document. */

/** Une police du document, avec laquelle on peut encore écrire. */
export interface PoliceDuPdf {
  /** Combien d'octets fait un code. */
  octets: 1 | 2
  lettres: Map<string, LettreConnue>
  /** Combien de fois chaque code a dit chaque lettre dans la page. */
  vues: Map<string, Map<number, number>>
}

const nom = (s: string) => PDFName.of(s)
const nombre = (v: unknown): number | undefined => (v instanceof PDFNumber ? v.asNumber() : undefined)

const texteHexa = (h: string) => {
  let s = ''
  for (let i = 0; i + 3 < h.length + (h.length % 4); i += 4) s += String.fromCharCode(Number.parseInt(h.slice(i, i + 4), 16))
  return s
}

/** Une table `ToUnicode` : le texte de chaque code. */
export function lireToUnicode(cmap: string): Map<number, string> {
  const sortie = new Map<number, string>()
  const hexa = (s: string) => s.replace(/\s/g, '')
  for (const [, corps] of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g))
    for (const [, a, b] of corps!.matchAll(/<([0-9a-f\s]+)>\s*<([0-9a-f\s]*)>/gi)) sortie.set(Number.parseInt(hexa(a!), 16), texteHexa(hexa(b!)))
  for (const [, corps] of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g))
    for (const [, a, b, un, liste] of corps!.matchAll(/<([0-9a-f\s]+)>\s*<([0-9a-f\s]+)>\s*(?:<([0-9a-f\s]*)>|\[([^\]]*)\])/gi)) {
      const [debut, fin] = [Number.parseInt(hexa(a!), 16), Number.parseInt(hexa(b!), 16)]
      if (!(fin >= debut) || fin - debut > 0xffff) continue
      if (liste !== undefined) {
        ;[...liste.matchAll(/<([0-9a-f\s]*)>/gi)].forEach((m, i) => debut + i <= fin && sortie.set(debut + i, texteHexa(hexa(m[1]!))))
        continue
      }
      const premier = texteHexa(hexa(un!))
      const tete = premier.slice(0, -1)
      const dernier = premier.charCodeAt(premier.length - 1)
      for (let c = debut; c <= fin; c++) sortie.set(c, tete + String.fromCharCode(dernier + c - debut))
    }
  return sortie
}

/** Les largeurs d'une police composée (`W`), en millièmes. */
function largeursComposees(descendante: PDFDict): (code: number) => number {
  const defaut = nombre(descendante.lookup(nom('DW'))) ?? 1000
  const largeurs = new Map<number, number>()
  const w = descendante.lookup(nom('W'))
  if (w instanceof PDFArray)
    for (let i = 0; i < w.size(); ) {
      const debut = nombre(w.lookup(i)) ?? 0
      const second = w.lookup(i + 1)
      if (second instanceof PDFArray) {
        for (let k = 0; k < second.size(); k++) largeurs.set(debut + k, nombre(second.lookup(k)) ?? defaut)
        i += 2
      } else {
        const fin = nombre(second) ?? debut
        const l = nombre(w.lookup(i + 2)) ?? defaut
        for (let c = debut; c <= Math.min(fin, debut + 0xffff); c++) largeurs.set(c, l)
        i += 3
      }
    }
  return (code) => largeurs.get(code) ?? defaut
}

/** Le dessin de chaque glyphe d'une police composée, quand on peut le vérifier : un code sans dessin n'écrirait rien. */
function dessinsComposes(descendante: PDFDict): ((code: number) => boolean | undefined) | undefined {
  const versGlyphe = descendante.lookup(nom('CIDToGIDMap'))
  if (versGlyphe !== undefined && versGlyphe !== nom('Identity')) return undefined
  const fichier = descendante.lookupMaybe(nom('FontDescriptor'), PDFDict)?.lookup(nom('FontFile2'))
  return fichier instanceof PDFRawStream ? dessinsDe(decodePDFRawStream(fichier).decode()) : undefined
}

/**
 * Ce qu'on peut écrire avec une police du document : ses lettres d'après sa table `ToUnicode`, et leurs largeurs. `null` :
 * ses codes suivent une table qu'on ne sait pas écrire. Les lettres vues dans la page s'y ajoutent (`retenir`).
 */
export function lirePoliceDuPdf(police: PDFDict): PoliceDuPdf | null {
  const genre = police.lookup(nom('Subtype'))
  const composee = genre === nom('Type0')
  if (composee && police.lookup(nom('Encoding')) !== nom('Identity-H')) return null
  const sortie: PoliceDuPdf = { octets: composee ? 2 : 1, lettres: new Map(), vues: new Map() }
  const table = police.lookup(nom('ToUnicode'))
  if (!(table instanceof PDFRawStream)) return sortie
  const octets = decodePDFRawStream(table).decode()
  let texte = ''
  for (const o of octets) texte += String.fromCharCode(o)
  let largeurDe: (code: number) => number | undefined
  let dessine: ((code: number) => boolean | undefined) | undefined
  if (composee) {
    const descendante = police.lookupMaybe(nom('DescendantFonts'), PDFArray)?.lookup(0)
    if (!(descendante instanceof PDFDict)) return sortie
    const l = largeursComposees(descendante)
    largeurDe = (c) => l(c) / 1000
    dessine = dessinsComposes(descendante)
  } else {
    const premier = nombre(police.lookup(nom('FirstChar'))) ?? 0
    const largeurs = police.lookup(nom('Widths'))
    // Une police dessinée (Type 3) compte ses largeurs dans son propre repère.
    const matrice = genre === nom('Type3') ? police.lookupMaybe(nom('FontMatrix'), PDFArray) : undefined
    const echelle = (matrice && nombre(matrice.lookup(0))) || 0.001
    largeurDe = (c) => {
      const l = largeurs instanceof PDFArray && c >= premier && c - premier < largeurs.size() ? nombre(largeurs.lookup(c - premier)) : undefined
      return l === undefined ? undefined : l * echelle
    }
  }
  for (const [code, lettre] of lireToUnicode(texte)) {
    const largeur = largeurDe(code)
    const blanc = lettre.trim() === ''
    if (!lettre || largeur === undefined || (largeur === 0 && !/^\p{M}/u.test(lettre))) continue
    if (!blanc && dessine?.(code) === false) continue
    if (!sortie.lettres.has(lettre)) sortie.lettres.set(lettre, { code, largeur })
  }
  return sortie
}

/** Les lettres vues dans la page passent devant, sous leur code le plus employé : il a déjà servi, sa largeur est mesurée. */
export function retenir(police: PoliceDuPdf, glyphes: readonly GlypheVu[]) {
  for (const { u, connue } of glyphes) {
    if (!connue) continue
    const codes = police.vues.get(u) ?? new Map<number, number>()
    police.vues.set(u, codes)
    const n = (codes.get(connue.code) ?? 0) + 1
    codes.set(connue.code, n)
    if (n >= Math.max(...codes.values())) police.lettres.set(u, connue)
  }
}

const hexa = (n: number, chiffres: number) => n.toString(16).toUpperCase().padStart(chiffres, '0')
export const codeHexa = (code: number, octets: 1 | 2) => hexa(code, 2 * octets)

/** La table `ToUnicode` d'une police de secours : ce qu'on y écrit se cherche et se copie. */
function ecrireToUnicode(glyphes: ReadonlyMap<number, number>): string {
  const parGlyphe = new Map<number, number>()
  for (const [c, g] of glyphes) if (c !== 0xad && (!parGlyphe.has(g) || c === 0x20)) parGlyphe.set(g, c)
  const paires = [...parGlyphe].sort((a, b) => a[0] - b[0]).map(([g, c]) => `<${hexa(g, 4)}> <${[...String.fromCodePoint(c)].flatMap((x) => x.split('')).map((x) => hexa(x.charCodeAt(0), 4)).join('')}>`)
  const blocs: string[] = []
  for (let i = 0; i < paires.length; i += 100) blocs.push(`${Math.min(100, paires.length - i)} beginbfchar\n${paires.slice(i, i + 100).join('\n')}\nendbfchar`)
  return [
    '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap',
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
    '/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange',
    ...blocs,
    'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend',
  ].join('\n')
}

const posees = new WeakMap<PDFContext, Map<string, PDFRef>>()

/** Ajoute une police de secours au document, une seule fois ; ses codes sont ses glyphes (`Identity-H`). */
export function embarquer(doc: PDFDocument, secours: PoliceDeSecours): PDFRef {
  const ctx = doc.context
  const deja = posees.get(ctx) ?? new Map<string, PDFRef>()
  posees.set(ctx, deja)
  const connue = deja.get(secours.fichier)
  if (connue) return connue
  const { sfnt, fichier } = secours
  const k = 1000 / sfnt.upm
  const base = `NOTAKA+${fichier.replace(/\.woff$/, '').replace(/[^a-z0-9-]/gi, '')}`
  const descripteur = ctx.register(
    ctx.obj({
      Type: 'FontDescriptor',
      FontName: base,
      Flags: 4,
      FontBBox: sfnt.cadre.map((v) => Math.round(v * k)),
      ItalicAngle: sfnt.penche,
      Ascent: Math.round(sfnt.ascendante * k),
      Descent: Math.round(sfnt.descendante * k),
      CapHeight: Math.round(sfnt.capitale * k),
      StemV: 80,
      FontFile2: ctx.register(ctx.flateStream(sfnt.octets, { Length1: sfnt.octets.length })),
    }),
  )
  const composee = ctx.register(
    ctx.obj({
      Type: 'Font',
      Subtype: 'CIDFontType2',
      BaseFont: base,
      CIDSystemInfo: { Registry: PDFString.of('Adobe'), Ordering: PDFString.of('Identity'), Supplement: 0 },
      FontDescriptor: descripteur,
      CIDToGIDMap: 'Identity',
      W: [0, sfnt.largeurs.map((l) => Math.round(l * k * 100) / 100)],
    }),
  )
  const ref = ctx.register(
    ctx.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: base, Encoding: 'Identity-H', DescendantFonts: [composee], ToUnicode: ctx.register(ctx.flateStream(ecrireToUnicode(sfnt.glyphes))) }),
  )
  deja.set(fichier, ref)
  return ref
}
