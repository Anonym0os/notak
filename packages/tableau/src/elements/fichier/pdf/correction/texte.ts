import type { CorrectionPage } from '../../../../coeur/tableau'
import type { TaillePage } from '../mise'
import type { Passage, Segment } from './passages'

/** Entre le texte d'une correction, tel qu'il est gardé, et les passages d'une page : sans rien du PDF lui-même. */

/** Le cadre d'un passage, en fractions de sa page. */
export function cadreDe(p: Pick<Passage, 'cadre'>, page: TaillePage): CorrectionPage['cadre'] {
  const net = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 1e4) / 1e4
  return [net(p.cadre.x / page.largeur), net(p.cadre.y / page.hauteur), net(p.cadre.l / page.largeur), net(p.cadre.h / page.hauteur)]
}

/** Le passage que désigne un cadre : celui qui le recouvre le mieux, à plus de moitié. */
export function passageDuCadre(cadre: CorrectionPage['cadre'], passages: readonly Passage[], page: TaillePage): Passage | null {
  const [x, y, l, h] = [cadre[0] * page.largeur, cadre[1] * page.hauteur, cadre[2] * page.largeur, cadre[3] * page.hauteur]
  let mieux: Passage | null = null
  let part = 0.5
  for (const p of passages) {
    const c = p.cadre
    const commun = Math.max(0, Math.min(x + l, c.x + c.l) - Math.max(x, c.x)) * Math.max(0, Math.min(y + h, c.y + c.h) - Math.max(y, c.y))
    const ensemble = l * h + c.l * c.h - commun
    if (ensemble > 0 && commun / ensemble > part) [mieux, part] = [p, commun / ensemble]
  }
  return mieux
}

/** Le nouveau texte d'une correction, en segments ; un style que le passage n'a pas prend le premier. */
export function segmentsDe(c: Pick<CorrectionPage, 'apres' | 'styles'>, nombreDeStyles: number): Segment[] {
  const sortie: Segment[] = []
  let ici = 0
  const ajouter = (fin: number, style: number) => {
    if (fin <= ici) return
    sortie.push({ texte: c.apres.slice(ici, fin), style: style < nombreDeStyles ? style : 0 })
    ici = fin
  }
  for (const [debut, fin, style] of [...(c.styles ?? [])].sort((a, b) => a[0] - b[0])) {
    ajouter(Math.min(debut, c.apres.length), 0)
    ajouter(Math.min(fin, c.apres.length), style)
  }
  ajouter(c.apres.length, 0)
  return sortie
}

/** Des segments en texte et en styles, tels que la correction les garde : le premier style ne s'écrit pas. */
export function texteEtStyles(segments: readonly Segment[]): Pick<CorrectionPage, 'apres' | 'styles'> {
  let apres = ''
  const styles: [number, number, number][] = []
  for (const s of segments) {
    if (!s.texte) continue
    const debut = apres.length
    apres += s.texte
    const dernier = styles[styles.length - 1]
    if (s.style === 0) continue
    if (dernier && dernier[2] === s.style && dernier[1] === debut) dernier[1] = apres.length
    else styles.push([debut, apres.length, s.style])
  }
  return { apres, ...(styles.length > 0 ? { styles } : {}) }
}
