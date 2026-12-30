import type { TaillePage } from '../mise'
import { SUSPENDUES } from './composer'
import { type Boite, ECART_DE_MOT, type GlypheVu, type LettreConnue, type PoliceLue, type Releve, type Trace, contient, mediane } from './releve'

/**
 * Les passages d'une page : ce qu'on corrige d'un clic. Un PDF ne connaît ni mot, ni ligne, ni paragraphe, seulement des
 * textes posés à des endroits. On les rassemble en lignes (même hauteur, bout à bout), puis en passages (même style, même
 * bord, interligne régulier), et l'on retient ce qu'il faut pour remettre le texte à la ligne à sa place : la largeur,
 * l'interligne, l'alignement, et jusqu'où il peut descendre sans toucher ce qui suit.
 *
 * Une opération de texte du PDF ne se partage pas : un passage est fait d'opérations entières, qui se retirent entières.
 */

/** Une part de texte d'un même style. */
export interface StyleTexte {
  police: PoliceLue
  taille: number
  couleur: string
  etire: number
  pente: number
  /** L'espace entre les lettres, en fraction de la taille. */
  approche: number
  /** Au-dessus de la ligne de base (un exposant), en fraction de la taille. */
  hausse: number
  /** L'espace entre deux mots, en fraction de la taille, quand le PDF ne fait qu'écarter les lettres. */
  blanc?: number
  /** Des dessins particuliers à ces lettres-là (un exposant de la police, une variante), par la lettre qu'ils disent. */
  variantes?: ReadonlyMap<string, LettreConnue>
  /** Un texte de la page écrit dans ce style : sa police et sa couleur se reprennent à la source. */
  modele: Trace
}

export type Alignement = 'gauche' | 'centre' | 'droite' | 'justifie'

/** Un bout de texte et le rang de son style dans le passage. */
export interface Segment {
  texte: string
  style: number
}

export interface Passage {
  /** Son cadre dans la page, en points : du haut de sa première ligne au bas de la dernière. */
  cadre: Boite
  /** Le texte, en segments ; un « \n » est un retour voulu, ceux de la mise en page n'y sont pas. */
  segments: Segment[]
  texte: string
  styles: StyleTexte[]
  alignement: Alignement
  /** Le bord gauche et la largeur où le texte se remet à la ligne. */
  x: number
  largeur: number
  /** Justifié, sa ponctuation déborde un peu dans la marge, comme dans un livre composé avec soin. */
  suspend: boolean
  /** Le retrait de sa première ligne. */
  retrait: number
  /** La ligne de base de sa première ligne, et l'écart d'une ligne à la suivante. */
  base: number
  interligne: number
  /** Jusqu'où il peut descendre : au-delà, il touche ce qui suit, ou sort de la page. */
  limiteBas: number
  nombreDeLignes: number
  /** Où commence chaque ligne après la première, dans `texte`. */
  debuts: number[]
  /** Une ligne au moins s'est coupée faute de place : la largeur du bloc est connue. */
  plie: boolean
  /** Un filet ou un fond dessiné au ras du texte (soulignement, surlignage) : il ne suivra pas la correction. */
  decor: boolean
  /** Les textes de la page à retirer quand on l'écrit autrement, leurs doublures comprises. */
  traces: Trace[]
}

interface Ligne {
  traces: Trace[]
  x: number
  xFin: number
  y: number
  taille: number
  /** Le style de la ligne : celui de la plupart de ses lettres. */
  cle: string
  /** Une puce ou un numéro la précède : elle ouvre un élément de liste. */
  apresPuce: boolean
}

const HAUTEUR_LIGNE = 1.2
/** Au-delà de cet écart (en fraction de la taille), deux textes d'une même hauteur sont deux colonnes. */
const ECART_DE_COLONNE = 1.05
/** Deux textes pareils, à moins de cet écart : le second double le premier. */
const DOUBLURE = 0.12
const PUCE = /^(?:[•‣◦▪▫●○■□–—*·-]|\(?\d{1,3}[.)]|[a-z][.)])$/i

/** Rien à corriger : du vide, ou les puces d'une liste, posées à part de leur texte. */
const SANS_MOTS = /^[\s•‣◦▪▫●○■□–—*·-]*$/
const arrondi = (v: number, pas: number) => Math.round(v / pas) * pas
const cleDeStyle = (t: Trace) => `${t.police.nom || t.police.id}|${arrondi(t.taille, 0.25)}|${t.couleur}`
/** Le texte tel qu'on l'écrirait au clavier : ligatures défaites, apostrophe ordinaire, sans trait d'union caché. */
const clavier = (s: string) => s.replace(/[\ufb00-\ufb06]/g, (l) => l.normalize('NFKC')).replace(/\u02bc/g, '\u2019')
/** Un filet dressé entre deux textes d'une même hauteur : le bord d'une colonne de tableau. */
const filetEntre = (filets: readonly Boite[], x0: number, x1: number, y: number, taille: number) =>
  filets.some((f) => f.l <= 2.5 && f.h > 0.8 * taille && f.x + f.l / 2 > x0 - 0.1 * taille && f.x + f.l / 2 < x1 + 0.1 * taille && f.y < y - 0.3 * taille && f.y + f.h > y - 0.3 * taille)
/** Un filet couché entre deux lignes : le bord d'une case. Un soulignement est plus près de sa ligne. */
const filetDessous = (filets: readonly Boite[], haut: Ligne, bas: Ligne) =>
  filets.some((f) => f.h <= 2.5 && f.y > haut.y + 0.28 * haut.taille && f.y < bas.y - 0.6 * bas.taille && f.x < haut.xFin && f.x + f.l > haut.x)
const longueur = (s: string) => s.replace(/\s+/g, '').length

/**
 * Un même texte montré deux fois au même endroit (un faux gras, une ombre, le texte caché d'une page numérisée) : sa
 * doublure ne se lit pas, mais elle part avec lui, sinon l'ancien texte resterait sous le nouveau.
 */
function separerDoublures(traces: readonly Trace[]): { lisibles: Trace[]; doublures: Map<Trace, Trace[]> } {
  const lisibles: Trace[] = []
  const doublures = new Map<Trace, Trace[]>()
  const parTexte = new Map<string, Trace[]>()
  const cle = (t: Trace) => t.texte.replace(/\s+/g, '')
  const visibles = traces.filter((t) => t.corrigeable && cle(t) !== '')
  for (const t of [...visibles, ...traces.filter((t) => t.invisible && cle(t) !== '')]) {
    const memes = parTexte.get(cle(t)) ?? []
    const original = memes.find((o) => Math.abs(o.x - t.x) < DOUBLURE * o.taille && Math.abs(o.y - t.y) < DOUBLURE * o.taille)
    if (original) doublures.set(original, [...(doublures.get(original) ?? []), t])
    else if (!t.invisible) {
      lisibles.push(t)
      parTexte.set(cle(t), [...memes, t])
    }
  }
  return { lisibles, doublures }
}

/** Les textes d'une même hauteur, bout à bout : une ligne d'une colonne. */
function enLignes(traces: readonly Trace[], formes: readonly Boite[]): Ligne[] {
  const tries = [...traces].sort((a, b) => a.y - b.y || a.x - b.x)
  // Les rangées : la même ligne de base, à une fraction de lettre près.
  const rangees: Trace[][] = []
  let base = Number.NEGATIVE_INFINITY
  for (const t of tries) {
    if (t.y - base > 0.18 * t.taille) {
      rangees.push([])
      base = t.y
    }
    rangees[rangees.length - 1]!.push(t)
  }
  const lignes: Ligne[] = []
  for (const rangee of rangees) {
    rangee.sort((a, b) => a.x - b.x)
    let courante: Trace[] = []
    const clore = () => {
      if (courante.length > 0) lignes.push(...sansPuce(courante).map((t, i) => ligneDe(t, i > 0)))
      courante = []
    }
    for (const t of rangee) {
      const avant = courante[courante.length - 1]
      if (avant) {
        const em = Math.max(avant.taille, t.taille)
        const ecart = t.x - avant.xFin
        // Deux textes qui se recouvrent (une ombre, un double) ne sont pas une ligne.
        if (ecart > ECART_DE_COLONNE * em || ecart < -0.6 * em || (ecart > 0.2 * em && filetEntre(formes, avant.xFin, t.x, t.y, em))) clore()
      }
      courante.push(t)
    }
    clore()
  }
  return exposants(lignes)
}

/** Une puce ou un numéro en tête de ligne, détaché du texte : à part, pour que la suite s'aligne sur le texte. */
function sansPuce(traces: Trace[]): Trace[][] {
  for (let i = 1; i < Math.min(traces.length, 5); i++) {
    const [avant, t] = [traces[i - 1]!, traces[i]!]
    const ecart = t.x - avant.xFin
    if (ecart > 0.35 * t.taille && PUCE.test(texteDe(traces.slice(0, i)).trim())) return [traces.slice(0, i), traces.slice(i)]
  }
  return [traces]
}

function ligneDe(traces: Trace[], apresPuce: boolean): Ligne {
  const poids = new Map<string, { n: number; t: Trace }>()
  for (const t of traces) {
    const cle = cleDeStyle(t)
    const p = poids.get(cle) ?? { n: 0, t }
    p.n += Math.max(1, longueur(t.texte))
    poids.set(cle, p)
  }
  const [cle, dominante] = [...poids.entries()].reduce((a, b) => (b[1].n > a[1].n ? b : a))
  return { traces, x: traces[0]!.x, xFin: Math.max(...traces.map((t) => t.xFin)), y: dominante.t.y, taille: dominante.t.taille, cle, apresPuce }
}

/** Un exposant ou un indice (petit, juste au bout ou au milieu d'une ligne) rejoint la ligne qu'il touche. */
function exposants(lignes: Ligne[]): Ligne[] {
  const garde: Ligne[] = []
  const petits: Ligne[] = []
  for (const l of lignes) (longueur(texteDe(l.traces)) <= 4 ? petits : garde).push(l)
  for (const p of petits) {
    const hote = garde.find(
      (l) => p.taille < 0.8 * l.taille && Math.abs(l.y - p.y) < 0.6 * l.taille && p.x > l.x && l.traces.some((t) => Math.abs(p.x - t.xFin) < 0.3 * l.taille),
    )
    if (hote) {
      const l = ligneDe([...hote.traces, ...p.traces].sort((a, b) => a.x - b.x), hote.apresPuce)
      garde[garde.indexOf(hote)] = { ...l, y: hote.y, taille: hote.taille, cle: hote.cle }
    } else garde.push(p)
  }
  return garde.sort((a, b) => a.y - b.y || a.x - b.x)
}

/** Le texte de ces traces, une espace où le PDF ne fait qu'écarter. */
function texteDe(traces: readonly Trace[]): string {
  let s = ''
  let avant: Trace | undefined
  for (const t of traces) {
    if (avant && !/\s$/.test(s) && !/^\s/.test(t.texte) && t.x - avant.xFin > (ECART_DE_MOT + Math.max(0, t.approche)) * t.taille) s += ' '
    s += t.texte
    avant = t
  }
  return s
}

const proche = (a: number, b: number, jeu: number) => Math.abs(a - b) <= jeu

/** Cette ligne continue-t-elle ce bloc ? Même style, un interligne plus bas, un bord commun. */
function continue_(bloc: Ligne[], l: Ligne, formes: readonly Boite[]): boolean {
  const derniere = bloc[bloc.length - 1]!
  const em = l.taille
  const dy = l.y - derniere.y
  if (l.apresPuce || l.cle !== derniere.cle || dy < 0.7 * em || dy > 1.75 * em) return false
  if (bloc.length > 1) {
    const pas = (derniere.y - bloc[0]!.y) / (bloc.length - 1)
    if (!proche(dy, pas, 0.12 * em)) return false
  }
  if (Math.min(l.xFin, derniere.xFin) - Math.max(l.x, derniere.x) <= 0) return false
  if (filetDessous(formes, derniere, l)) return false
  const jeu = 0.35 * em
  const premiere = bloc[0]!
  const reference = bloc.length > 1 ? bloc[1]! : premiere
  if (proche(l.x, reference.x, jeu)) return true
  // La première ligne d'un paragraphe en retrait : la suite revient au bord.
  if (bloc.length === 1 && premiere.x - l.x > jeu && premiere.x - l.x < 3.2 * em && premiere.xFin > l.xFin - 4 * em) return true
  const milieu = (x: Ligne) => (x.x + x.xFin) / 2
  const auCentre = [...bloc, l].every((x) => proche(milieu(x), milieu(premiere), jeu))
  const aDroite = [...bloc, l].every((x) => proche(x.xFin, premiere.xFin, jeu))
  return (auCentre || aDroite) && (bloc.length === 1 || !proche(premiere.x, reference.x, jeu))
}

/** Les blocs de lignes d'une page, de haut en bas. */
function enBlocs(lignes: readonly Ligne[], formes: readonly Boite[]): Ligne[][] {
  const blocs: Ligne[][] = []
  for (const l of lignes) {
    let choisi: Ligne[] | undefined
    let ecart = Number.POSITIVE_INFINITY
    for (const b of blocs) {
      if (!continue_(b, l, formes)) continue
      const d = l.y - b[b.length - 1]!.y
      if (d < ecart) [choisi, ecart] = [b, d]
    }
    if (choisi) choisi.push(l)
    else blocs.push([l])
  }
  return blocs
}

/** Une ligne arrive à ce bord au cheveu près, ou le dépasse de sa ponctuation. */
function arrive(l: Ligne, bord: number, cheveu: number): boolean {
  if (proche(l.xFin, bord, cheveu)) return true
  return SUSPENDUES[texteDe(l.traces).trimEnd().slice(-1)] !== undefined && l.xFin > bord && l.xFin < bord + 0.45 * l.taille
}

/** Le bord droit de lignes justifiées : celui des lignes qui ne finissent pas par une ponctuation. */
function bordJustifie(pleines: readonly Ligne[]): number {
  const nettes = pleines.filter((l) => SUSPENDUES[texteDe(l.traces).trimEnd().slice(-1)] === undefined)
  return mediane((nettes.length > 0 ? nettes : pleines).map((l) => l.xFin))
}

/** Un bloc justifié de la page : ses voisins de même bord le sont aussi, même trop courts pour le montrer seuls. */
interface Justifie {
  x: number
  bord: number
  taille: number
}
const justifieDe = (bloc: readonly Ligne[]): Justifie => ({ x: bloc[1]!.x, bord: bordJustifie(bloc.slice(0, -1)), taille: bloc[0]!.taille })

function alignementDe(bloc: readonly Ligne[], voisins: readonly Justifie[] = []): Alignement {
  if (bloc.length < 2) return 'gauche'
  const jeu = 0.3 * bloc[0]!.taille
  const corps = bloc.slice(1)
  const gauche = corps.every((l) => proche(l.x, corps[0]!.x, jeu)) && (corps.length > 1 || proche(bloc[0]!.x, corps[0]!.x, 3.2 * bloc[0]!.taille))
  const pleines = bloc.slice(0, -1)
  // Deux lignes finissent parfois au même endroit par hasard : justifiées, elles y finissent au cheveu près.
  const cheveu = (pleines.length > 2 ? 0.15 : 0.012) * bloc[0]!.taille
  if (gauche && pleines.length > 1 && pleines.every((l) => (pleines.length > 2 ? arrive(l, bordJustifie(pleines), cheveu) : proche(l.xFin, pleines[0]!.xFin, cheveu)))) return 'justifie'
  if (gauche && voisins.some((v) => proche(v.x, corps[0]!.x, jeu) && proche(v.taille, bloc[0]!.taille, 0.05 * v.taille) && pleines.every((l) => arrive(l, v.bord, 0.15 * v.taille)))) return 'justifie'
  if (gauche && proche(bloc[0]!.x, corps[0]!.x, jeu)) return 'gauche'
  const milieu = (l: Ligne) => (l.x + l.xFin) / 2
  if (bloc.every((l) => proche(milieu(l), milieu(bloc[0]!), jeu))) return 'centre'
  if (bloc.every((l) => proche(l.xFin, bloc[0]!.xFin, jeu))) return 'droite'
  return 'gauche'
}

/** La largeur du premier mot d'une ligne, au prorata de ses lettres : les textes du PDF ne se coupent pas aux mots. */
function premierMot(l: Ligne): number {
  const texte = texteDe(l.traces)
  const mot = texte.trimStart().split(/\s/)[0]?.length ?? 0
  return texte.length > 0 ? ((l.xFin - l.x) * mot) / texte.length : 0
}

/** Un mot coupé en bout de ligne garde son trait d'union, sans espace à la suite. */
const COUPE = /[\p{L}\p{N}][-\u00ad\u2010]$/u

/** Un filet sous la ligne ou au travers, un fond à sa hauteur : posé là pour le texte. */
function decore(f: Boite, l: Ligne): boolean {
  if (f.x > l.xFin - 0.2 * l.taille || f.x + f.l < l.x + 0.2 * l.taille) return false
  if (f.l > 1.15 * (l.xFin - l.x) + 0.5 * l.taille) return false
  if (f.h <= 0.15 * l.taille) return f.y > l.y - 0.5 * l.taille && f.y < l.y + 0.28 * l.taille
  return f.h < 1.8 * l.taille && f.y < l.y - 0.5 * l.taille && f.y + f.h > l.y
}

/** Le code ordinaire de chaque lettre de chaque police de la page : celui qui la dessine le plus souvent. */
type Ordinaires = ReadonlyMap<string, ReadonlyMap<string, number>>
function codesOrdinaires(traces: readonly Trace[]): Ordinaires {
  const comptes = new Map<string, Map<string, Map<number, number>>>()
  for (const t of traces)
    for (const g of t.glyphes) {
      if (!g.connue) continue
      const police = comptes.get(t.police.id) ?? new Map<string, Map<number, number>>()
      comptes.set(t.police.id, police)
      const codes = police.get(g.u) ?? new Map<number, number>()
      police.set(g.u, codes.set(g.connue.code, (codes.get(g.connue.code) ?? 0) + 1))
    }
  return new Map([...comptes].map(([id, l]) => [id, new Map([...l].map(([u, codes]) => [u, [...codes].reduce((a, b) => (b[1] > a[1] ? b : a))[0]]))]))
}

/** Le texte d'une trace, coupé là où une lettre a un dessin particulier : ce dessin se garde (« 10² » ne devient pas « 102 »). */
function enParts(t: Trace, ordinaires: Ordinaires): GlypheVu[] {
  const siens = ordinaires.get(t.police.id)
  const parts: GlypheVu[] = []
  for (const g of t.glyphes) {
    const particulier = g.connue && g.u.trim() !== '' && siens?.get(g.u) !== g.connue.code
    const derniere = parts[parts.length - 1]
    if (particulier) parts.push(g)
    else if (derniere && !derniere.connue) derniere.u += g.u
    else parts.push({ u: g.u })
  }
  return parts
}

/** Le bloc, en passage : son texte, ses styles, et sa place. */
function passageDe(bloc: Ligne[], page: TaillePage, formes: readonly Boite[], ordinaires: Ordinaires, voisins: readonly Justifie[]): Omit<Passage, 'limiteBas'> {
  const premiere = bloc[0]!
  const derniere = bloc[bloc.length - 1]!
  const em = premiere.taille
  const alignement = alignementDe(bloc, voisins)
  const bordGauche = Math.min(...bloc.map((l) => l.x))
  const extreme = Math.max(...bloc.map((l) => l.xFin))
  const bordDroit = alignement === 'justifie' ? Math.min(extreme, bordJustifie(bloc.slice(0, -1)) + 0.02 * em) : extreme
  const plein = bordDroit - bordGauche
  const blanc = 0.25 * em

  // Où la mise en page a coupé faute de place, et où le retour est voulu : le mot suivant aurait tenu.
  const coupes = bloc.slice(0, -1).map((l, i) => {
    const suivant = premierMot(bloc[i + 1]!)
    const besoin = l.xFin - (alignement === 'centre' || alignement === 'droite' ? l.x - bordGauche : 0) - bordGauche + blanc + suivant
    return { voulue: besoin < plein - 0.4 * em && alignement !== 'justifie' ? true : alignement === 'justifie' && l.xFin < bordDroit - 1.5 * em, besoin }
  })
  // Une liste sans puce : la plupart de ses lignes reviennent exprès, la plus longue aussi.
  if (coupes.filter((c) => c.voulue).length * 2 >= coupes.length && alignement !== 'justifie')
    coupes.forEach((c, i) => {
      if (/^\p{Lu}/u.test(texteDe(bloc[i + 1]!.traces).trimStart()) && !/[,;:]\s*$/.test(texteDe(bloc[i]!.traces))) c.voulue = coupes.some((d) => d.voulue)
    })
  // La vraie largeur du bloc est entre sa ligne la plus longue et la première qui n'a pas tenu.
  const refus = Math.min(...coupes.filter((c) => !c.voulue).map((c) => c.besoin), Number.POSITIVE_INFINITY)
  const largeur = alignement === 'justifie' ? plein : Number.isFinite(refus) ? plein + Math.max(0.02 * em, Math.min(1.5 * em, 0.7 * (refus - plein))) : plein + 0.05 * em

  const styles: StyleTexte[] = []
  const cles: string[] = []
  const rangDe = (t: Trace, l: Ligne, variante?: { u: string; connue: LettreConnue }) => {
    const hausse = Math.abs(l.y - t.y) > 0.1 * t.taille ? (l.y - t.y) / t.taille : 0
    const cle = `${cleDeStyle(t)}|${arrondi(hausse, 0.05)}|${arrondi(t.pente, 0.05)}|${arrondi(t.etire, 0.05)}${variante ? `|${variante.u}${variante.connue.code}` : ''}`
    let rang = cles.indexOf(cle)
    if (rang < 0) {
      rang = cles.push(cle) - 1
      styles.push({ police: t.police, taille: t.taille, couleur: t.couleur, etire: t.etire, pente: t.pente, approche: 0, hausse, ...(variante ? { variantes: new Map([[variante.u, variante.connue]]) } : {}), modele: t })
    }
    return rang
  }
  // Le style de la ligne la plus lue passe premier : une correction sans style le prend.
  for (const l of bloc) {
    const dominante = l.traces.find((t) => cleDeStyle(t) === l.cle)
    if (dominante) rangDe(dominante, l)
  }
  const segments: Segment[] = []
  const ajouter = (texte: string, style: number) => {
    const dernier = segments[segments.length - 1]
    if (dernier && dernier.style === style) dernier.texte += texte
    else if (texte) segments.push({ texte, style })
  }
  const debuts: number[] = []
  const approches: number[][] = []
  const blancs: number[][] = []
  bloc.forEach((l, i) => {
    let fait = ''
    l.traces.forEach((t, k) => {
      const rang = rangDe(t, l)
      const avant = l.traces[k - 1]
      const parts = enParts(t, ordinaires)
      let texte = clavier(parts[0]?.u ?? '')
      if (avant && !/\s$/.test(fait) && !/^\s/.test(texte) && t.x - avant.xFin > (ECART_DE_MOT + Math.max(0, t.approche)) * t.taille) {
        texte = ` ${texte}`
        ;(blancs[rang] ??= []).push((t.x - avant.xFin) / t.taille)
      }
      parts.forEach((part, j) => {
        const c = j === 0 ? texte : clavier(part.u)
        const net = fait.trim() === '' ? c.trimStart() : c
        fait += net
        ajouter(net, part.connue ? rangDe(t, l, { u: clavier(part.u), connue: part.connue }) : rang)
      })
      const lettre = longueur(t.texte)
      if (lettre > 1) (approches[rang] ??= []).push(...Array.from({ length: lettre - 1 }, () => t.approche))
      else if (avant && avant.police.id === t.police.id && lettre === 1 && !/\s$/.test(avant.texte) && !/^\s/.test(t.texte) && !/\s$/.test(texte.slice(0, 1))) (approches[rang] ??= []).push((t.x - avant.xSuite) / t.taille)
    })
    const dernier = segments[segments.length - 1]
    if (dernier) dernier.texte = dernier.texte.trimEnd()
    if (i === bloc.length - 1) return
    if (coupes[i]!.voulue) ajouter('\n', dernier?.style ?? 0)
    else if (!COUPE.test(fait.trimEnd())) ajouter(' ', dernier?.style ?? 0)
    debuts.push(segments.reduce((n, s) => n + s.texte.length, 0))
  })
  // La moyenne garde aux lignes leur longueur : elle porte le crénage de la police avec l'espacement voulu.
  approches.forEach((v, rang) => {
    const milieu = mediane(v)
    const sages = v.filter((x) => Math.abs(x - milieu) < 0.15)
    if (sages.length >= 3) styles[rang]!.approche = sages.reduce((n, x) => n + x, 0) / sages.length
  })
  // Justifiées, les lignes écartent leurs mots : l'espace ordinaire est parmi les plus serrées.
  blancs.forEach((v, rang) => {
    const s = styles[rang]!
    const t = [...v].sort((a, b) => a - b)
    s.blanc = Math.max(0.1, Math.min(0.45, t[Math.floor(alignement === 'justifie' ? t.length / 8 : t.length / 2)]! - 2 * s.approche))
  })
  const interligne = bloc.length > 1 ? (derniere.y - premiere.y) / (bloc.length - 1) : HAUTEUR_LIGNE * em
  const haut = premiere.y - em * Math.min(1.1, Math.max(0.7, styles[0]!.police.ascendante))
  const bas = derniere.y + em * Math.min(0.4, Math.max(0.15, -styles[0]!.police.descendante))
  const corps = bloc.length > 1 ? bloc[1]!.x : premiere.x
  const retrait = (alignement === 'gauche' || alignement === 'justifie') && premiere.x - corps > 0.35 * em ? premiere.x - corps : 0
  return {
    cadre: { x: bordGauche, y: Math.max(0, haut), l: plein, h: Math.min(page.hauteur, bas) - Math.max(0, haut) },
    segments,
    texte: segments.map((s) => s.texte).join(''),
    styles,
    alignement,
    // La place gagnée se prend du côté où le texte est libre.
    x: bordGauche - (alignement === 'centre' ? (largeur - plein) / 2 : alignement === 'droite' ? largeur - plein : 0),
    largeur,
    suspend: alignement === 'justifie' && extreme > bordDroit + 0.05 * em,
    retrait,
    base: premiere.y,
    interligne,
    nombreDeLignes: bloc.length,
    debuts,
    plie: coupes.some((c) => !c.voulue),
    decor: bloc.some((l) => formes.some((f) => decore(f, l))),
    traces: bloc.flatMap((l) => l.traces),
  }
}

/**
 * Une ligne que rien n'a coupée n'a pas de largeur à elle : elle s'allonge jusqu'à ce qu'elle rencontre un autre texte, le bord de la
 * forme qui la porte, ou la marge de la page. Un nombre aligné à droite dans une colonne s'allonge vers la gauche ; un mot
 * centré dans un bouton, un titre au milieu de sa page ou sous un autre qui partage son axe, des deux côtés.
 */
function elargirLesLignes(passages: Passage[], page: TaillePage, formes: readonly Boite[]) {
  const droite = Math.max(...passages.map((p) => p.cadre.x + p.cadre.l), 0)
  const gauche = Math.min(...passages.map((p) => p.cadre.x), page.largeur)
  // Une couverture n'a que des lignes isolées : la plus large ne dit pas où est la marge.
  const marge = Math.min(gauche, page.largeur - droite, ...(passages.some((p) => p.plie) ? [] : [0.12 * page.largeur]))
  for (const p of passages) {
    if (p.plie) continue
    const em = p.styles[0]!.taille
    const voisins = passages.filter((q) => q !== p && q.cadre.y < p.cadre.y + p.cadre.h && q.cadre.y + q.cadre.h > p.cadre.y)
    const porteuse = porteuseDe(p, page, formes)
    const interieur = porteuse ? Math.max(0.3 * em, Math.min(p.cadre.x - porteuse.x, em)) : 0
    let bordG = porteuse ? porteuse.x + interieur : Math.min(p.cadre.x, marge)
    let bordD = porteuse ? porteuse.x + porteuse.l - interieur : page.largeur - marge
    for (const q of voisins) {
      if (q.cadre.x >= p.cadre.x + p.cadre.l) bordD = Math.min(bordD, q.cadre.x - em)
      else if (q.cadre.x + q.cadre.l <= p.cadre.x) bordG = Math.max(bordG, q.cadre.x + q.cadre.l + em)
    }
    // Une colonne de textes plus bas ou plus haut donne sa largeur à la ligne qui partage son bord.
    const colonne = passages.filter((q) => q !== p && q.plie && Math.abs(q.cadre.x - p.cadre.x) < 0.5 * em && q.cadre.l > p.cadre.l)
    if (colonne.length > 0) bordD = Math.min(bordD, Math.max(...colonne.map((q) => q.x + q.largeur)))
    const [x0, x1] = [p.cadre.x, p.cadre.x + p.cadre.l]
    const seuls = passages.filter((q) => q !== p && q.nombreDeLignes === 1 && Math.abs(q.cadre.y - p.cadre.y) > 0.5 * em)
    const memeDroite = seuls.filter((q) => proche(q.cadre.x + q.cadre.l, x1, 0.15 * em) && !proche(q.cadre.x, x0, 0.5 * em)).length
    const memeGauche = passages.filter((q) => q !== p && proche(q.cadre.x, x0, 0.15 * em)).length
    const axe = (x0 + x1) / 2
    // Seule sur sa rangée, sans voisine à son bord gauche : c'est son axe qu'elle partage, avec la page ou une autre ligne.
    const isolee = !porteuse && voisins.length === 0 && memeGauche === 0
    const memeAxe = () => proche(page.largeur / 2, axe, 0.15 * em) || seuls.some((q) => proche(q.cadre.x + q.cadre.l / 2, axe, 0.15 * em))
    const centre = porteuse ? proche(porteuse.x + porteuse.l / 2, axe, 0.2 * em) && x0 - porteuse.x > 0.2 * em : isolee && memeAxe()
    if (centre || p.alignement === 'centre') {
      const demi = Math.max(p.cadre.l / 2 + 0.05 * em, Math.min(axe - bordG, bordD - axe))
      p.alignement = 'centre'
      p.x = axe - demi
      p.largeur = 2 * demi
    } else if (p.alignement === 'droite' || (p.nombreDeLignes === 1 && memeDroite >= 1 && memeDroite > memeGauche)) {
      p.alignement = 'droite'
      p.x = Math.min(bordG, x0 - 0.05 * em)
      p.largeur = x1 - p.x
    } else p.largeur = Math.max(p.cadre.l + 0.05 * em, bordD - x0)
  }
}

/** La plus petite forme peinte qui porte tout le passage (un bouton, une carte) ; pas la page entière. */
function porteuseDe(p: Pick<Passage, 'cadre'>, page: TaillePage, formes: readonly Boite[]): Boite | undefined {
  const aire = (b: Boite) => b.l * b.h
  let plus: Boite | undefined
  for (const f of formes) {
    if (!contient(f, p.cadre, 1) || aire(f) > 0.45 * page.largeur * page.hauteur) continue
    // Le fond d'un surlignage colle au texte : il ne le borne pas.
    if (f.h < 1.35 * p.cadre.h && f.l < 1.12 * p.cadre.l) continue
    if (!plus || aire(f) < aire(plus)) plus = f
  }
  return plus
}

/** Jusqu'où descend chaque passage : le haut du texte ou de l'image qui le suit, le bas de sa forme, ou de la page. */
function borner(passages: Passage[], page: TaillePage, formes: readonly Boite[]) {
  for (const p of passages) {
    const em = p.styles[0]!.taille
    const bas = p.cadre.y + p.cadre.h
    const [x0, x1] = [p.x, p.x + p.largeur]
    const dessous = (b: Boite) => b.y >= bas - (b.h > 0.15 * em ? 0.35 : 0.02) * em && b.x < x1 - 0.1 * em && b.x + b.l > x0 + 0.1 * em
    let limite = page.hauteur - 0.35 * em
    const porteuse = porteuseDe(p, page, formes)
    if (porteuse) limite = Math.min(limite, porteuse.y + porteuse.h)
    for (const q of passages) if (q !== p && dessous(q.cadre)) limite = Math.min(limite, q.cadre.y)
    // Un filet ou une image plus bas ; pas le fond de la page, ni une forme qui commence au-dessus.
    for (const f of formes) if (dessous(f)) limite = Math.min(limite, f.y)
    p.limiteBas = Math.max(limite, bas)
  }
}

/** Les passages d'une page, dans l'ordre de lecture du relevé (de haut en bas). */
export function passagesDe(releve: Releve): Passage[] {
  const { taille, formes } = releve
  const { lisibles, doublures } = separerDoublures(releve.traces)
  const ordinaires = codesOrdinaires(lisibles)
  const blocs = enBlocs(enLignes(lisibles, formes), formes)
  const justifies = blocs.filter((b) => alignementDe(b) === 'justifie').map(justifieDe)
  const passages = blocs
    .map((b): Passage => ({ ...passageDe(b, taille, formes, ordinaires, justifies), limiteBas: 0 }))
    .filter((p) => !SANS_MOTS.test(p.texte))
  elargirLesLignes(passages, taille, formes)
  borner(passages, taille, formes)
  if (doublures.size > 0) for (const p of passages) p.traces.push(...p.traces.flatMap((t) => doublures.get(t) ?? []))
  return passages
}
