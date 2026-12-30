import type { TaillePage } from '../mise'

/**
 * Où est chaque texte d'une page de PDF : pdf.js a lu ses polices, on rejoue ici ses opérations (`getOperatorList`) sans
 * rien dessiner, pour savoir la place, la taille, la couleur et la police de chaque texte montré. Le relevé garde l'ordre
 * du flux de la page, et de ceux des formulaires qu'elle dessine : c'est lui qui désigne, à la réécriture (`ecrire.ts`),
 * les octets à retirer. Les coordonnées sont celles de la page telle qu'elle se montre, en points, y vers le bas.
 */

export type Matrice = readonly [number, number, number, number, number, number]
export const IDENTITE: Matrice = [1, 0, 0, 1, 0, 0]

/** La transformation `b` puis `a` (comme `transform` d'une toile : `a` est celle qui est déjà posée). */
export const composer = (a: Matrice, b: Matrice): Matrice => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
]
export const inverser = (m: Matrice): Matrice | null => {
  const d = m[0] * m[3] - m[1] * m[2]
  if (!Number.isFinite(d) || Math.abs(d) < 1e-12) return null
  return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]
}
export const appliquerA = (m: Matrice, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]

export interface Boite {
  x: number
  y: number
  l: number
  h: number
}

/** Une lettre, ce qu'en dit la police : son code dans le PDF et sa largeur, en fraction de la taille. */
export interface LettreConnue {
  code: number
  largeur: number
}

export interface GlypheVu {
  /** Ce qu'il dit : une lettre, parfois plusieurs (une ligature). */
  u: string
  connue?: LettreConnue
}

/** La police d'un texte, telle que pdf.js la nomme et la charge. */
export interface PoliceLue {
  /** Le nom sous lequel pdf.js la donne au navigateur (`g_d0_f1`). */
  id: string
  /** Son nom dans le PDF, sous-ensemble compris (`ABCDEF+Inter-Medium`). */
  nom: string
  /** Dessinée lettre par lettre (Type 3) : le navigateur n'a pas de fichier de police à montrer. */
  type3: boolean
  verticale: boolean
  ascendante: number
  descendante: number
  /** Ce qu'elle est quand on ne la reconnaît pas à son nom. */
  genre: 'sans' | 'serif' | 'fixe'
  gras: boolean
  italique: boolean
}

/** Une opération de texte de la page. */
export interface Trace {
  genre: 'texte'
  /** Le texte, ses espaces rendus même quand le PDF ne fait qu'écarter les lettres. */
  texte: string
  /** De la première lettre à la dernière, sur la ligne de base. */
  x: number
  y: number
  /** Où finit la dernière lettre visible, et où le texte suivant commencerait. */
  xFin: number
  xSuite: number
  /** La taille à l'écran, en points de la page. */
  taille: number
  police: PoliceLue
  /** `#rrggbb`. */
  couleur: string
  /** L'étirement horizontal et la pente (une fausse italique) : 1 et 0 pour un texte ordinaire. */
  etire: number
  pente: number
  /** Couché dans la page, de gauche à droite, visible, d'une écriture qu'on sait remettre à la ligne : il se corrige. */
  corrigeable: boolean
  /** Montré par le PDF sans être peint : le texte d'un document numérisé, sous son image. */
  invisible: boolean
  /** Peint, tracé, ou les deux (l'opérateur `Tr`) : un faux gras se trace en plus de se peindre. */
  rendu: number
  /** L'espace ajouté entre les lettres, en fraction de la taille (médiane). */
  approche: number
  /** Ce qu'elle avance, en unités de texte (millièmes de la taille) : à garder pour ce qui suit sur la ligne. */
  avance: number
  /** Ses lettres, dans l'ordre, et leur code dans la police ; les espaces que le PDF n'écrit pas n'ont pas de code. */
  glyphes: readonly GlypheVu[]
  /** La transformation en vigueur (sans la matrice du texte), de l'espace local à celui de la page du PDF. */
  matrice: Matrice
  /** Le cadre qui rogne le dessin à cet endroit ; `null` : rien de connu ne rogne. */
  rogne: Boite | null
}

/** La page, ou un formulaire qu'elle dessine : ses textes et ses formulaires, dans l'ordre de son flux. */
export interface Conteneur {
  genre: 'conteneur'
  suite: (Trace | Conteneur)[]
}

export interface Releve {
  taille: TaillePage
  /** De l'espace du PDF à celui de la page montrée. */
  vue: Matrice
  racine: Conteneur
  /** Toutes les traces, dans l'ordre du flux. */
  traces: Trace[]
  /** Les images, les formes et les filets peints, dans l'ordre : ce qui borne un texte. */
  formes: Boite[]
}

/** Ce qu'on demande à une page de pdf.js. */
export interface PageLue {
  getViewport(o: { scale: number }): { width: number; height: number; transform: number[] }
  getOperatorList(o?: object): Promise<{ fnArray: ArrayLike<number>; argsArray: ArrayLike<unknown> }>
  commonObjs: { has(id: string): boolean; get(id: string): unknown }
}

interface Glyphe {
  unicode?: string
  originalCharCode?: number
  width?: number
  isSpace?: boolean
}

interface EtatTexte {
  ctm: Matrice
  rogne: Boite | null
  couleur: string
  police: PoliceLue | null
  matricePolice: number
  taille: number
  sens: number
  lettres: number
  mots: number
  etire: number
  interligne: number
  hausse: number
  rendu: number
}

const SANS_POLICE: PoliceLue = {
  id: '',
  nom: '',
  type3: false,
  verticale: false,
  ascendante: 0.95,
  descendante: -0.25,
  genre: 'sans',
  gras: false,
  italique: false,
}

const nombres = (v: unknown): number[] => {
  if (Array.isArray(v) || ArrayBuffer.isView(v)) return Array.from(v as ArrayLike<number>, Number)
  if (v && typeof v === 'object') return Object.values(v as Record<string, number>).map(Number)
  return []
}
const matriceDe = (v: unknown): Matrice => {
  const n = nombres(v)
  return n.length >= 6 && n.every(Number.isFinite) ? (n.slice(0, 6) as unknown as Matrice) : IDENTITE
}

/** Le cadre droit qui contient `[x0, y0, x1, y1]`, transformé. */
export function boiteTransformee(m: Matrice, x0: number, y0: number, x1: number, y1: number): Boite {
  const p = [appliquerA(m, x0, y0), appliquerA(m, x1, y0), appliquerA(m, x0, y1), appliquerA(m, x1, y1)]
  const xs = p.map((q) => q[0])
  const ys = p.map((q) => q[1])
  const [x, y] = [Math.min(...xs), Math.min(...ys)]
  return { x, y, l: Math.max(...xs) - x, h: Math.max(...ys) - y }
}
export function intersection(a: Boite, b: Boite): Boite {
  const x = Math.max(a.x, b.x)
  const y = Math.max(a.y, b.y)
  return { x, y, l: Math.max(0, Math.min(a.x + a.l, b.x + b.l) - x), h: Math.max(0, Math.min(a.y + a.h, b.y + b.h) - y) }
}
export const contient = (a: Boite, b: Boite, jeu = 0.5) => a.x <= b.x + jeu && a.y <= b.y + jeu && a.x + a.l >= b.x + b.l - jeu && a.y + a.h >= b.y + b.h - jeu

export const mediane = (v: readonly number[]) => {
  if (v.length === 0) return 0
  const t = [...v].sort((a, b) => a - b)
  return t[Math.floor(t.length / 2)]!
}

/** Les écritures qui vont de droite à gauche : on ne sait pas les remettre à la ligne. */
const DROITE_A_GAUCHE = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/
/** Un écart entre deux lettres, en fraction de la taille, au-delà duquel le PDF a voulu une espace. */
export const ECART_DE_MOT = 0.17

/** Rejoue les opérations d'une page. `ops` : les numéros des opérations de pdf.js (`pdfjs.OPS`). */
export async function relever(page: PageLue, ops: Readonly<Record<string, number>>): Promise<Releve> {
  const port = page.getViewport({ scale: 1 })
  const vue = matriceDe(port.transform)
  // Sans les annotations : un champ de formulaire ou un cachet n'est pas dans le flux de la page.
  const { fnArray, argsArray } = await page.getOperatorList({ annotationMode: 0 })
  const racine: Conteneur = { genre: 'conteneur', suite: [] }
  const traces: Trace[] = []
  const formes: Boite[] = []
  const conteneurs: Conteneur[] = [racine]
  const pileFormes: EtatTexte[] = []

  let e: EtatTexte = {
    ctm: IDENTITE,
    rogne: null,
    couleur: '#000000',
    police: null,
    matricePolice: 0.001,
    taille: 0,
    sens: 1,
    lettres: 0,
    mots: 0,
    etire: 1,
    interligne: 0,
    hausse: 0,
    rendu: 0,
  }
  const pile: EtatTexte[] = []
  let texteM: Matrice = IDENTITE
  let [x, y, ligneX, ligneY] = [0, 0, 0, 0]
  let rogneEnAttente = false
  /** Un masque (`SMask`) dessine ses propres formes à côté du flux : on saute ce qu'il porte. */
  let masque = 0
  let groupeDeMasque = false

  const polices = new Map<string, { lue: PoliceLue; matrice: number }>()
  const policeDe = (id: string) => {
    let p = polices.get(id)
    if (!p) {
      const f = (page.commonObjs.has(id) ? page.commonObjs.get(id) : null) as Record<string, unknown> | null
      const matrice = nombres(f?.fontMatrix)[0] || 0.001
      const type3 = f?.isType3Font === true
      const mesure = (v: unknown, repli: number) => (typeof v === 'number' && Number.isFinite(v) && v !== 0 && Math.abs(v) < 3 ? v : repli)
      p = {
        matrice,
        lue: {
          id,
          nom: typeof f?.name === 'string' ? f.name : '',
          type3,
          verticale: f?.vertical === true,
          ascendante: type3 ? 0.95 : mesure(f?.ascent, 0.95),
          descendante: type3 ? -0.25 : mesure(f?.descent, -0.25),
          genre: f?.fallbackName === 'monospace' ? 'fixe' : f?.fallbackName === 'serif' ? 'serif' : 'sans',
          gras: f?.bold === true || f?.black === true,
          italique: f?.italic === true,
        },
      }
      polices.set(id, p)
    }
    return p
  }
  const deplacer = (dx: number, dy: number) => {
    x = ligneX += dx
    y = ligneY += dy
  }

  const montrer = (glyphes: readonly (Glyphe | number | null)[]) => {
    const police = e.police
    const conteneur = conteneurs[conteneurs.length - 1]!
    const etire = e.etire * e.sens
    // De l'espace des lettres (en unités de texte) à la page montrée.
    const m = composer(vue, composer(e.ctm, texteM))
    const vus: GlypheVu[] = []
    const ecarts: number[] = []
    let texte = ''
    let avance = 0
    let visible = 0
    let premiere: number | null = null
    let finPrecedente: number | null = null
    for (const g of glyphes) {
      if (typeof g === 'number') {
        avance -= (g * e.taille) / 1000
        continue
      }
      if (!g) continue
      const largeur = (g.width ?? 0) * e.taille * (e.police ? e.matricePolice : 0.001)
      const u = g.unicode ?? ''
      const blanc = u.trim() === '' && u !== ''
      if (finPrecedente !== null) {
        const ecart = e.taille ? (avance - finPrecedente) / e.taille : 0
        if (ecart > ECART_DE_MOT + Math.max(0, e.lettres / (e.taille || 1)) && !blanc && !/\s$/.test(texte)) {
          texte += ' '
          vus.push({ u: ' ' })
        }
        else if (Math.abs(ecart) < 0.5 && !blanc) ecarts.push(ecart)
      }
      if (premiere === null && !blanc) premiere = avance
      texte += u
      if (u) vus.push(typeof g.originalCharCode === 'number' ? { u, connue: { code: g.originalCharCode, largeur: e.taille ? largeur / e.taille : 0 } } : { u })
      avance += largeur
      if (!blanc) visible = avance
      finPrecedente = avance
      avance += e.lettres + (g.isSpace ? e.mots : 0)
    }
    const place = (a: number) => appliquerA(m, x + a * etire, y + e.hausse)
    const [x0, y0] = place(premiere ?? 0)
    const [x1] = place(Math.max(visible, premiere ?? 0))
    const [xs] = place(avance)
    // La direction de l'écriture et la hauteur d'une lettre, sur la page montrée.
    const sx = m[0] * e.taille * etire
    const sy = m[1] * e.taille * etire
    const hx = m[2] * e.taille * e.sens
    const hy = m[3] * e.taille * e.sens
    const taille = Math.abs(hy) || Math.hypot(hx, hy)
    const droit = !!police && taille > 0 && sx > 0 && Math.abs(sy) < 0.02 * Math.abs(sx) && hy < 0
    const invisible = e.rendu === 3 || e.rendu === 7
    const trace: Trace = {
      genre: 'texte',
      texte,
      x: x0,
      y: y0,
      xFin: x1,
      xSuite: xs,
      taille,
      police: police ?? SANS_POLICE,
      couleur: e.couleur,
      etire: taille ? sx / taille : 1,
      pente: taille ? hx / taille : 0,
      corrigeable: droit && !invisible && !police.verticale && !DROITE_A_GAUCHE.test(texte),
      invisible,
      rendu: e.rendu & 3,
      approche: mediane(ecarts),
      avance: e.taille ? (avance * 1000) / e.taille : 0,
      glyphes: vus,
      matrice: e.ctm,
      rogne: e.rogne,
    }
    conteneur.suite.push(trace)
    traces.push(trace)
    x += avance * etire
  }

  for (let i = 0; i < fnArray.length; i++) {
    const op = fnArray[i]!
    const a = (argsArray[i] ?? []) as unknown[]
    if (op === ops.beginGroup) {
      groupeDeMasque = !!(a[0] as { smask?: unknown } | undefined)?.smask
      continue
    }
    if (op === ops.paintFormXObjectBegin) {
      if (masque > 0 || groupeDeMasque) {
        masque++
        groupeDeMasque = false
        continue
      }
      const neuf: Conteneur = { genre: 'conteneur', suite: [] }
      conteneurs[conteneurs.length - 1]!.suite.push(neuf)
      conteneurs.push(neuf)
      pileFormes.push(e)
      pile.push(e)
      e = { ...e, ctm: composer(e.ctm, a[0] ? matriceDe(a[0]) : IDENTITE) }
      const b = nombres(a[1])
      if (b.length >= 4) {
        const cadre = boiteTransformee(composer(vue, e.ctm), b[0]!, b[1]!, b[2]!, b[3]!)
        e.rogne = e.rogne ? intersection(e.rogne, cadre) : cadre
      }
      continue
    }
    if (op === ops.paintFormXObjectEnd) {
      if (masque > 0) {
        masque--
        continue
      }
      const avant = pileFormes.pop()
      if (avant) {
        // Un formulaire aux « q » et « Q » mal comptés ne dérègle pas ce qui le suit.
        while (pile.length > 0 && pile.pop() !== avant);
        e = avant
        conteneurs.pop()
      }
      continue
    }
    if (masque > 0) continue
    switch (op) {
      case ops.save:
        pile.push(e)
        e = { ...e }
        break
      case ops.restore:
        // Un « Q » de trop dans un formulaire ne remonte pas au-dessus de lui.
        if (pile.length > 0 && pile[pile.length - 1] !== pileFormes[pileFormes.length - 1]) e = pile.pop()!
        break
      case ops.transform:
        e.ctm = composer(e.ctm, matriceDe(a))
        break
      case ops.setFillRGBColor:
        e.couleur = typeof a[0] === 'string' ? a[0] : couleurDe(a)
        break
      case ops.setFillColorN:
      case ops.setFillTransparent:
        break
      case ops.setCharSpacing:
        e.lettres = Number(a[0]) || 0
        break
      case ops.setWordSpacing:
        e.mots = Number(a[0]) || 0
        break
      case ops.setHScale:
        e.etire = (Number(a[0]) || 100) / 100
        break
      case ops.setLeading:
        e.interligne = -(Number(a[0]) || 0)
        break
      case ops.setTextRise:
        e.hausse = Number(a[0]) || 0
        break
      case ops.setTextRenderingMode:
        e.rendu = Number(a[0]) || 0
        break
      case ops.setFont: {
        const p = policeDe(String(a[0]))
        const taille = Number(a[1]) || 0
        e.police = p.lue
        e.matricePolice = p.matrice
        e.taille = Math.abs(taille)
        e.sens = taille < 0 ? -1 : 1
        break
      }
      case ops.setGState:
        for (const [cle, v] of (a[0] ?? []) as [string, unknown][]) {
          if (cle !== 'Font' || !Array.isArray(v)) continue
          const p = policeDe(String(v[0]))
          e.police = p.lue
          e.matricePolice = p.matrice
          e.taille = Math.abs(Number(v[1]) || 0)
        }
        break
      case ops.beginText:
        texteM = IDENTITE
        x = y = ligneX = ligneY = 0
        break
      case ops.setTextMatrix:
        texteM = matriceDe(a.length === 1 ? a[0] : a)
        x = y = ligneX = ligneY = 0
        break
      case ops.moveText:
        deplacer(Number(a[0]) || 0, Number(a[1]) || 0)
        break
      case ops.setLeadingMoveText:
        e.interligne = Number(a[1]) || 0
        deplacer(Number(a[0]) || 0, Number(a[1]) || 0)
        break
      case ops.nextLine:
        deplacer(0, e.interligne)
        break
      case ops.showText:
        montrer((a[0] ?? []) as (Glyphe | number | null)[])
        break
      case ops.clip:
      case ops.eoClip:
        rogneEnAttente = true
        break
      case ops.constructPath: {
        // `[opération, chemin, cadre]` ; après un `clip`, le chemin rogne ce qui suit.
        const c = nombres(a[2])
        const cadre = c.length >= 4 && c.every(Number.isFinite) ? boiteTransformee(composer(vue, e.ctm), c[0]!, c[1]!, c[2]!, c[3]!) : null
        const peinte = a[0] !== ops.endPath
        if (cadre && peinte) formes.push(e.rogne ? intersection(e.rogne, cadre) : cadre)
        if (rogneEnAttente && cadre) e.rogne = e.rogne ? intersection(e.rogne, cadre) : cadre
        rogneEnAttente = false
        break
      }
      case ops.paintImageXObject:
      case ops.paintInlineImageXObject:
      case ops.paintImageMaskXObject:
      case ops.paintImageXObjectRepeat: {
        const cadre = boiteTransformee(composer(vue, e.ctm), 0, 0, 1, 1)
        formes.push(e.rogne ? intersection(e.rogne, cadre) : cadre)
        break
      }
    }
  }
  return { taille: { largeur: port.width, hauteur: port.height }, vue, racine, traces, formes: formes.filter((f) => f.l > 1 || f.h > 1) }
}

/** Trois composantes de 0 à 255 en `#rrggbb` (une version de pdf.js les donne ainsi, une autre en texte). */
function couleurDe(a: readonly unknown[]): string {
  const c = [0, 1, 2].map((i) => Math.max(0, Math.min(255, Math.round(Number(a[i]) || 0))))
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`
}
