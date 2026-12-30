/**
 * Le flux de contenu d'une page de PDF, lu juste assez pour y retrouver les opérations qui montrent du texte : où elles
 * commencent, où elles finissent, avec quelle police et quelle couleur. Rien n'est interprété (la place des lettres vient
 * de pdf.js, `releve.ts`) : on sait seulement quels octets retirer pour qu'un passage quitte vraiment la page, et tout le
 * reste du flux est gardé tel quel, à l'octet près.
 */

/** Une opération qui montre du texte : `Tj`, `TJ`, `'` ou `"`. */
export interface OpTexte {
  genre: 'texte'
  /** Ses octets, opérandes compris. */
  debut: number
  fin: number
  op: 'Tj' | 'TJ' | "'" | '"'
  /** Les deux premiers opérandes d'un `"` (espace entre les mots, entre les lettres), à garder quand on retire son texte. */
  espaces?: string
  /** Où commence le bloc de texte (`BT`) qui la porte. */
  bloc: number
  /** Le nom de la police en vigueur dans les ressources ; `null` : posée avant ce flux, ou par un état graphique. */
  police: string | null
  /** Les opérations qui ont posé la couleur de remplissage en vigueur, telles quelles ; `null` : celle d'avant ce flux. */
  couleur: string | null
  /** Les marques ouvertes autour d'elle (`BDC`), par leur début : une marque peut répéter le texte dans un `ActualText`. */
  marques: Marque[]
}

/** L'ouverture d'un contenu marqué avec ses propriétés (`/Span <</ActualText …>> BDC`, ou `/OC /MC0 BDC`). */
export interface Marque {
  debut: number
  fin: number
  /** L'étiquette, avec sa barre : `/Span`. */
  etiquette: string
  proprietes: string
}

/** Un objet dessiné par son nom (`/Fm0 Do`) : une image, ou un formulaire qui porte son propre flux. */
export interface OpObjet {
  genre: 'objet'
  debut: number
  fin: number
  nom: string
}

export type OpFlux = OpTexte | OpObjet

const BLANC = new Uint8Array(256)
for (const c of [0, 9, 10, 12, 13, 32]) BLANC[c] = 1
const DELIMITEUR = new Uint8Array(256)
for (const c of '()<>[]{}/%') DELIMITEUR[c.charCodeAt(0)] = 1

const latin1 = (o: Uint8Array, a: number, b: number) => {
  let s = ''
  for (let i = a; i < b; i++) s += String.fromCharCode(o[i]!)
  return s
}

/** Un nom de ressource, ses `#xx` rendus : `/F#31` se dit `F1`. */
const nomLu = (s: string) => s.slice(1).replace(/#([0-9a-f]{2})/gi, (_, h: string) => String.fromCharCode(Number.parseInt(h, 16)))

/** Où finit le jeton qui commence en `i` (déjà hors d'un blanc). */
function finDuJeton(o: Uint8Array, i: number): number {
  const c = o[i]!
  if (c === 0x28) {
    // ( … ) : les parenthèses s'imbriquent, « \ » protège le caractère qui suit.
    let profondeur = 0
    for (let j = i; j < o.length; j++) {
      if (o[j] === 0x5c) j++
      else if (o[j] === 0x28) profondeur++
      else if (o[j] === 0x29 && --profondeur === 0) return j + 1
    }
    return o.length
  }
  if (c === 0x3c) {
    if (o[i + 1] === 0x3c) return i + 2
    const j = o.indexOf(0x3e, i)
    return j < 0 ? o.length : j + 1
  }
  if (c === 0x3e) return o[i + 1] === 0x3e ? i + 2 : i + 1
  if (c === 0x25) {
    let j = i
    while (j < o.length && o[j] !== 10 && o[j] !== 13) j++
    return j
  }
  if (c === 0x2f) {
    let j = i + 1
    while (j < o.length && !BLANC[o[j]!] && !DELIMITEUR[o[j]!]) j++
    return j
  }
  if (DELIMITEUR[c]) return i + 1
  let j = i
  while (j < o.length && !BLANC[o[j]!] && !DELIMITEUR[o[j]!]) j++
  return j
}

/** Après `ID`, les octets d'une image en ligne, jusqu'à son `EI` entre deux blancs. */
function finDImage(o: Uint8Array, i: number): number {
  for (let j = i + 1; j < o.length - 1; j++) {
    if (o[j] !== 0x45 || o[j + 1] !== 0x49 || !BLANC[o[j - 1]!]) continue
    if (j + 2 < o.length && !BLANC[o[j + 2]!]) continue
    // Ce qui suit doit se lire comme du texte : des octets d'image peuvent contenir « EI » par hasard.
    let lisible = true
    for (let k = j + 2; k < Math.min(o.length, j + 12); k++) if (o[k]! > 0x7f || (o[k]! < 0x20 && !BLANC[o[k]!])) lisible = false
    if (lisible) return j + 2
  }
  return o.length
}

interface Etat {
  police: string | null
  couleur: string | null
  /** L'espace de couleur posé par `cs`, que `sc` et `scn` supposent. */
  espace: string
}

/** Les opérations de texte et les objets dessinés d'un flux, dans l'ordre. */
export function lireFlux(o: Uint8Array): OpFlux[] {
  const sortie: OpFlux[] = []
  const pile: Etat[] = []
  let etat: Etat = { police: null, couleur: null, espace: '' }
  let bloc = 0
  /** Les contenus marqués ouverts ; `null` : une marque sans propriétés (`BMC`). */
  const marques: (Marque | null)[] = []
  // Les opérandes en attente : leurs places, au premier rang seulement (un tableau ou un dictionnaire compte pour un).
  let operandes: { debut: number; fin: number }[] = []
  let profondeur = 0
  let i = 0
  while (i < o.length) {
    if (BLANC[o[i]!]) {
      i++
      continue
    }
    const fin = finDuJeton(o, i)
    const c = o[i]!
    if (c === 0x25) {
      i = fin
      continue
    }
    const ouvre = c === 0x5b || (c === 0x3c && o[i + 1] === 0x3c)
    const ferme = c === 0x5d || (c === 0x3e && o[i + 1] === 0x3e)
    if (ouvre) {
      if (profondeur++ === 0) operandes.push({ debut: i, fin })
      i = fin
      continue
    }
    if (ferme) {
      if (profondeur > 0 && --profondeur === 0) operandes[operandes.length - 1]!.fin = fin
      i = fin
      continue
    }
    if (profondeur > 0) {
      i = fin
      continue
    }
    const nombre = (c >= 0x30 && c <= 0x39) || c === 0x2b || c === 0x2d || c === 0x2e
    if (nombre || c === 0x28 || c === 0x3c || c === 0x2f) {
      operandes.push({ debut: i, fin })
      i = fin
      continue
    }
    const op = latin1(o, i, fin)
    if (op === 'true' || op === 'false' || op === 'null') {
      operandes.push({ debut: i, fin })
      i = fin
      continue
    }
    const debut = operandes[0]?.debut ?? i
    const brut = (k: number) => {
      const x = operandes[k]
      return x ? latin1(o, x.debut, x.fin) : ''
    }
    const tout = () => latin1(o, debut, fin)
    let suite = fin
    switch (op) {
      case 'q':
        pile.push(etat)
        etat = { ...etat }
        break
      case 'Q':
        etat = pile.pop() ?? etat
        break
      case 'BT':
        bloc = debut
        break
      case 'Tf':
        etat.police = nomLu(brut(operandes.length - 2))
        break
      case 'gs':
        break
      case 'g':
      case 'rg':
      case 'k':
        etat.couleur = tout()
        etat.espace = ''
        break
      case 'cs':
        etat.espace = tout()
        etat.couleur = etat.espace
        break
      case 'sc':
      case 'scn':
        etat.couleur = etat.espace ? `${etat.espace} ${tout()}` : null
        break
      case 'BMC':
        marques.push(null)
        break
      case 'BDC':
        marques.push({ debut, fin, etiquette: brut(operandes.length - 2), proprietes: brut(operandes.length - 1) })
        break
      case 'EMC':
        marques.pop()
        break
      case 'Tj':
      case 'TJ':
      case "'":
      case '"':
        sortie.push({
          genre: 'texte',
          debut,
          fin,
          op,
          ...(op === '"' ? { espaces: `${brut(0)} Tw ${brut(1)} Tc` } : {}),
          bloc,
          police: etat.police,
          couleur: etat.couleur,
          marques: marques.filter((m) => m !== null),
        })
        break
      case 'Do':
        sortie.push({ genre: 'objet', debut, fin, nom: nomLu(brut(operandes.length - 1)) })
        break
      case 'ID':
        suite = finDImage(o, fin)
        break
    }
    operandes = []
    i = suite
  }
  return sortie
}

/** Un morceau du flux à remplacer : ces octets s'en vont, `par` prend leur place. */
export interface Remplacement {
  debut: number
  fin: number
  par: string
}

/** Le flux, ces morceaux remplacés (ils ne se chevauchent pas). Le reste est repris octet pour octet. */
export function remplacer(o: Uint8Array, remplacements: readonly Remplacement[]): Uint8Array {
  const tries = [...remplacements].sort((a, b) => a.debut - b.debut || a.fin - b.fin)
  const morceaux: Uint8Array[] = []
  let ici = 0
  for (const r of tries) {
    morceaux.push(o.subarray(ici, r.debut), octetsLatin1(r.par))
    ici = r.fin
  }
  morceaux.push(o.subarray(ici))
  return accoler(morceaux)
}

export function octetsLatin1(s: string): Uint8Array {
  const o = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i) & 0xff
  return o
}

export function accoler(morceaux: readonly Uint8Array[]): Uint8Array {
  const sortie = new Uint8Array(morceaux.reduce((n, m) => n + m.length, 0))
  let ici = 0
  for (const m of morceaux) {
    sortie.set(m, ici)
    ici += m.length
  }
  return sortie
}
