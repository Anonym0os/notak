import { unzlibSync } from 'fflate'

/**
 * Une police de secours, lue juste assez pour écrire avec elle dans un PDF : ses tables sorties du WOFF, le glyphe de
 * chaque lettre et sa largeur. Pas de lecteur de polices complet : ni crénage, ni ligatures.
 */
export interface Sfnt {
  /** Le fichier TrueType, tel que le PDF l'embarque. */
  octets: Uint8Array
  /** Unités par cadratin. */
  upm: number
  /** Le glyphe d'une lettre (son point de code). */
  glyphes: ReadonlyMap<number, number>
  /** La largeur de chaque glyphe, en unités de la police. */
  largeurs: readonly number[]
  cadre: [number, number, number, number]
  ascendante: number
  descendante: number
  capitale: number
  penche: number
  /** Ce glyphe a-t-il un dessin ? (une espace n'en a pas) ; `undefined` : on ne sait pas (contours CFF). */
  dessine(glyphe: number): boolean | undefined
}

const vue = (o: Uint8Array) => new DataView(o.buffer, o.byteOffset, o.byteLength)

/** Un WOFF rendu à son TrueType ; un TrueType passe tel quel ; `null` : ni l'un ni l'autre. */
export function versSfnt(o: Uint8Array): Uint8Array | null {
  if (o.length < 12) return null
  const v = vue(o)
  const signature = v.getUint32(0)
  if (signature === 0x00010000 || signature === 0x4f54544f || signature === 0x74727565) return o
  if (signature !== 0x774f4646) return null
  const saveur = v.getUint32(4)
  const n = v.getUint16(12)
  const tables = Array.from({ length: n }, (_, i) => {
    const d = 44 + 20 * i
    const [place, comprime, long] = [v.getUint32(d + 4), v.getUint32(d + 8), v.getUint32(d + 12)]
    const brut = o.subarray(place, place + comprime)
    return { nom: v.getUint32(d), somme: v.getUint32(d + 16), octets: comprime < long ? unzlibSync(brut) : brut }
  })
  const puissance = 2 ** Math.floor(Math.log2(n))
  const total = 12 + 16 * n + tables.reduce((s, t) => s + ((t.octets.length + 3) & ~3), 0)
  const sortie = new Uint8Array(total)
  const w = vue(sortie)
  w.setUint32(0, saveur)
  w.setUint16(4, n)
  w.setUint16(6, puissance * 16)
  w.setUint16(8, Math.log2(puissance))
  w.setUint16(10, n * 16 - puissance * 16)
  let ici = 12 + 16 * n
  tables.forEach((t, i) => {
    const d = 12 + 16 * i
    w.setUint32(d, t.nom)
    w.setUint32(d + 4, t.somme)
    w.setUint32(d + 8, ici)
    w.setUint32(d + 12, t.octets.length)
    sortie.set(t.octets, ici)
    ici += (t.octets.length + 3) & ~3
  })
  return sortie
}

/** Les lettres d'une table `cmap` (formats 4 et 12, ceux des polices d'aujourd'hui). */
function lireCmap(v: DataView, base: number): Map<number, number> {
  const glyphes = new Map<number, number>()
  const n = v.getUint16(base + 2)
  let choisie = -1
  let rang = -1
  for (let i = 0; i < n; i++) {
    const [plateforme, codage] = [v.getUint16(base + 4 + 8 * i), v.getUint16(base + 6 + 8 * i)]
    const place = base + v.getUint32(base + 8 + 8 * i)
    const format = v.getUint16(place)
    const poids = format === 12 ? 3 : format === 4 && (plateforme === 0 || (plateforme === 3 && codage === 1)) ? 2 : -1
    if (poids > rang) [choisie, rang] = [place, poids]
  }
  if (choisie < 0) return glyphes
  if (v.getUint16(choisie) === 12) {
    const groupes = v.getUint32(choisie + 12)
    for (let i = 0; i < groupes; i++) {
      const d = choisie + 16 + 12 * i
      const [a, b, g] = [v.getUint32(d), v.getUint32(d + 4), v.getUint32(d + 8)]
      for (let c = a; c <= b; c++) glyphes.set(c, g + c - a)
    }
    return glyphes
  }
  const segments = v.getUint16(choisie + 6) / 2
  const fins = choisie + 14
  const debuts = fins + 2 * segments + 2
  const ecarts = debuts + 2 * segments
  const places = ecarts + 2 * segments
  for (let i = 0; i < segments; i++) {
    const [a, b] = [v.getUint16(debuts + 2 * i), v.getUint16(fins + 2 * i)]
    const [ecart, place] = [v.getInt16(ecarts + 2 * i), v.getUint16(places + 2 * i)]
    for (let c = a; c <= b && c !== 0xffff; c++) {
      let g = c
      if (place !== 0) {
        g = v.getUint16(places + 2 * i + place + 2 * (c - a))
        if (g === 0) continue
      }
      g = (g + ecart) & 0xffff
      if (g !== 0) glyphes.set(c, g)
    }
  }
  return glyphes
}

/** Les tables d'un TrueType, par leur nom : `[place, longueur]`. */
function tablesDe(o: Uint8Array): Map<string, [number, number]> {
  const v = vue(o)
  const tables = new Map<string, [number, number]>()
  for (let i = 0; i < v.getUint16(4); i++) {
    const d = 12 + 16 * i
    tables.set(String.fromCharCode(o[d]!, o[d + 1]!, o[d + 2]!, o[d + 3]!), [v.getUint32(d + 8), v.getUint32(d + 12)])
  }
  return tables
}

/** Ce glyphe a-t-il un dessin ? Lu dans `loca` ; `undefined` : la police n'a pas ces tables. */
function dessins(o: Uint8Array, tables: Map<string, [number, number]>): (g: number) => boolean | undefined {
  const loca = tables.get('loca')
  const head = tables.get('head')
  if (!loca || !head || !tables.has('glyf')) return () => undefined
  const v = vue(o)
  const long = v.getInt16(head[0] + 50) === 1
  const lire = (i: number) => (long ? v.getUint32(loca[0] + 4 * i) : 2 * v.getUint16(loca[0] + 2 * i))
  const nombre = loca[1] / (long ? 4 : 2) - 1
  return (g) => g < nombre && lire(g + 1) > lire(g)
}

/** Les dessins d'une police embarquée dans un PDF, qui n'a parfois ni `cmap` ni noms ; `undefined` : illisible. */
export function dessinsDe(octets: Uint8Array): ((g: number) => boolean | undefined) | undefined {
  try {
    return dessins(octets, tablesDe(octets))
  } catch {
    return undefined
  }
}

/** Lit une police (WOFF ou TrueType) ; `null` : ce n'en est pas une qu'on sache embarquer. */
export function lireSfnt(fichier: Uint8Array): Sfnt | null {
  try {
    const octets = versSfnt(fichier)
    if (!octets) return null
    const tables = tablesDe(octets)
    const [head, hhea, hmtx, maxp, cmap] = ['head', 'hhea', 'hmtx', 'maxp', 'cmap'].map((n) => tables.get(n)?.[0])
    if (head === undefined || hhea === undefined || hmtx === undefined || maxp === undefined || cmap === undefined) return null
    const v = vue(octets)
    const mesures = v.getUint16(hhea + 34)
    const os2 = tables.get('OS/2')
    const post = tables.get('post')
    const upm = v.getUint16(head + 18)
    return {
      octets,
      upm,
      glyphes: lireCmap(v, cmap),
      largeurs: Array.from({ length: v.getUint16(maxp + 4) }, (_, g) => v.getUint16(hmtx + 4 * Math.min(g, mesures - 1))),
      cadre: [36, 38, 40, 42].map((d) => v.getInt16(head + d)) as Sfnt['cadre'],
      ascendante: v.getInt16(hhea + 4),
      descendante: v.getInt16(hhea + 6),
      capitale: os2 && v.getUint16(os2[0]) >= 2 ? v.getInt16(os2[0] + 88) : Math.round(0.7 * upm),
      penche: post ? v.getInt32(post[0] + 4) / 65536 : 0,
      dessine: dessins(octets, tables),
    }
  } catch {
    return null
  }
}
