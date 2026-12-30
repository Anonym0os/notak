import { describe, expect, it } from 'vitest'
import { type Gabarit, type Lettre, composer } from './composer'

/** Une police où chaque signe fait dix points, l'espace cinq. */
const lettres = (s: string): Lettre[] => [...s].map((c) => ({ c, style: 0, l: c === ' ' ? 5 : c === '\u00ad' ? 0 : 10, ...(c === '\u00ad' ? { coupee: 10 } : {}) }))
const gabarit = (plus: Partial<Gabarit> = {}): Gabarit => ({
  x: 100, largeur: 100, retrait: 0, base: 50, interligne: 12, limiteBas: 90, cadre: { x: 100, y: 40, l: 100, h: 40 }, nombreDeLignes: 2, alignement: 'gauche', suspend: false, taille: 10, ...plus,
})
const lignes = (g: Gabarit, s: string) => composer(g, lettres(s)).lignes.map((l) => l.lettres.map((x) => x.lettre.c).join('').trimEnd())
const bords = (g: Gabarit, s: string) => composer(g, lettres(s)).lignes.map((l) => [l.lettres[0]!.x, Math.round((l.lettres.at(-1)!.x + l.lettres.at(-1)!.lettre.l) * 100) / 100])

describe('le texte remis à la ligne dans son bloc', () => {
  it('coupe aux espaces, garde l’interligne, dit où commence chaque ligne', () => {
    const c = composer(gabarit(), lettres('abcd efgh ij'))
    expect(c.lignes.map((l) => [l.base, l.debut])).toEqual([[50, 0], [62, 10]])
    expect(c.depasse).toBe(false)
  })

  it('un retour voulu reste ; ceux de la fin n’ajoutent rien', () => {
    expect(lignes(gabarit(), 'ab\ncd\n\n')).toEqual(['ab', 'cd'])
  })

  it('n’isole pas une ponctuation haute, et coupe après un trait d’union ou à une coupure possible', () => {
    expect(lignes(gabarit(), 'abcd efghi !')).toEqual(['abcd', 'efghi !'])
    expect(lignes(gabarit(), 'abcdefg-hijk')).toEqual(['abcdefg-', 'hijk'])
    expect(lignes(gabarit(), 'abcdefg\u00adhijk')[1]).toBe('hijk')
  })

  it('à gauche, au centre, à droite, avec retrait', () => {
    expect(bords(gabarit(), 'abcd')).toEqual([[100, 140]])
    expect(bords(gabarit({ alignement: 'centre' }), 'abcd')).toEqual([[130, 170]])
    expect(bords(gabarit({ alignement: 'droite' }), 'abcd')).toEqual([[160, 200]])
    expect(bords(gabarit({ retrait: 20 }), 'abcd')).toEqual([[120, 160]])
  })

  it('justifié : les lignes pleines vont au bord, la dernière non ; une espace se serre pour garder un mot', () => {
    const g = gabarit({ alignement: 'justifie' })
    expect(bords(g, 'abc def ghij klm')).toEqual([[100, 200], [100, 175]])
    // « abc def gh i » fait 105 points : ses trois espaces serrées de moins de deux points le font tenir.
    expect(lignes(g, 'abc def gh i jklm')).toEqual(['abc def gh', 'i jklm'])
    expect(lignes({ ...g, serre: 2 }, 'abc def gh i jklm')).toEqual(['abc def gh i', 'jklm'])
    expect(bords({ ...g, serre: 2 }, 'abc def gh i jklm')[0]).toEqual([100, 200])
    expect(lignes({ ...g, serre: 1 }, 'abc def gh i jklm')).toEqual(['abc def gh', 'i jklm'])
  })

  it('trop de lignes, ou un mot plus large que le bloc : c’est écrit, et signalé', () => {
    expect(composer(gabarit({ limiteBas: 70 }), lettres('abcd efgh ijkl mnop qrst')).depasse).toBe(true)
    expect(composer(gabarit(), lettres('abcdefghijklmno')).depasse).toBe(true)
  })
})
