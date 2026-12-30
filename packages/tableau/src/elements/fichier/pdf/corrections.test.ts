import { describe, expect, it } from 'vitest'
import type { CorrectionPage, Fichier } from '../../../coeur/tableau'
import { abreger, cleDuPassage, correctionDuPassage, correctionsLues, ecarts, enClair, parCle, poserCorrection } from './corrections'

const pdf: Fichier = { type: 'fichier', fichier: 'f1', nom: 'carnet.pdf', typeMime: 'application/pdf', taille: 1 }
const c = (page: number, y: number, avant = 'Avant', apres = 'Après', plus: Partial<CorrectionPage> = {}): CorrectionPage => ({ page, cadre: [0.1, y, 0.5, 0.1], avant, apres, ...plus })
const lues = (corrections: Record<string, unknown>) => correctionsLues({ corrections: corrections as Fichier['corrections'] & object })

describe('les corrections gardées d’un PDF', () => {
  it('se lisent page par page, de haut en bas', () => {
    expect(lues({ z: c(1, 0.2), a: c(2, 0.1), b: c(1, 0.6) }).map((x) => x.cle)).toEqual(['z', 'b', 'a'])
    expect(correctionsLues({})).toEqual([])
  })

  it('écartent ce qui ne se lit pas : une page, un cadre ou un texte faux', () => {
    const faux = { a: null, b: 'x', c: { ...c(1, 0.1), page: 0 }, d: { ...c(1, 0.1), page: 1.5 }, e: { ...c(1, 0.1), cadre: [0, 0, 2, 0.1] }, f: { ...c(1, 0.1), cadre: [0, 0, 0, 0.1] }, g: { ...c(1, 0.1), apres: 3 }, h: { ...c(1, 0.1), avant: 'x'.repeat(20_001) } }
    expect(lues({ ...faux, bon: c(1, 0.1) }).map((x) => x.cle)).toEqual(['bon'])
    // Un style, un auteur ou une date abîmés s'oublient sans emporter la correction.
    expect(lues({ a: { ...c(1, 0.1), styles: [[0, 2, 1], [3, 3, 1], ['a', 2, 1]], par: { id: 4 }, date: 'hier' } })).toEqual([{ cle: 'a', ...c(1, 0.1), styles: [[0, 2, 1]] }])
  })

  it('un passage déjà corrigé se reconnaît à sa place, pas à sa clé', () => {
    const liste = lues({ a: c(1, 0.2) })
    expect(correctionDuPassage(liste, 1, [0.1, 0.205, 0.5, 0.1])?.cle).toBe('a')
    expect(correctionDuPassage(liste, 1, [0.1, 0.32, 0.5, 0.1])).toBeUndefined()
    expect(correctionDuPassage(liste, 2, [0.1, 0.2, 0.5, 0.1])).toBeUndefined()
    // La même place donne le même nom sur deux appareils.
    expect(cleDuPassage(3, [0.12341, 0.5, 0.1, 0.1])).toBe(cleDuPassage(3, [0.12338, 0.5, 0.2, 0.1]))
  })

  it('se posent et se retirent sans toucher aux autres ; la dernière retirée ne laisse pas de champ vide', () => {
    const une = poserCorrection(pdf, 'a', c(1, 0.1))
    const deux = poserCorrection(une, 'b', c(2, 0.1))
    expect(Object.keys(deux.corrections!)).toEqual(['a', 'b'])
    expect(poserCorrection(deux, 'a', null).corrections).toEqual({ b: c(2, 0.1) })
    expect(poserCorrection(une, 'a', null)).toEqual(pdf)
    expect(poserCorrection(pdf, 'a', null)).toBe(pdf)
    expect(Object.keys(parCle(correctionsLues(deux), 2))).toEqual(['b'])
  })

  it('se donnent en clair : la page, l’ancien texte, le nouveau', () => {
    const mots = { page: (n: number) => `Page ${n}`, avant: 'Avant :', apres: 'Après :', retire: '(texte retiré)' }
    expect(enClair(lues({ a: c(4, 0.1, 'Vingt', 'Trente'), b: c(5, 0.1, 'De trop', '') }), mots)).toBe('Page 4\nAvant : Vingt\nAprès : Trente\n\nPage 5\nAvant : De trop\nAprès : (texte retiré)')
  })
})

describe('ce qu’une correction change', () => {
  const dire = (a: string, b: string) => ecarts(a, b).map((e) => ({ pareil: e.texte, retire: `[-${e.texte}-]`, ajoute: `{+${e.texte}+}` })[e.genre]).join('')
  it('se dit mot à mot', () => {
    expect(dire('On garde les graines au sec.', 'On garde les semences au sec.')).toBe('On garde les [-graines-]{+semences+} au sec.')
    expect(dire('Un voile suffit ensuite', 'Un voile suffit, ensuite')).toBe('Un voile suffit{+,+} ensuite')
    expect(dire('Pareil', 'Pareil')).toBe('Pareil')
    expect(dire('Tout part', '')).toBe('[-Tout part-]')
    expect(dire('Deux vieux pots ici', 'Trois jeunes plants ici')).toBe('[-Deux vieux pots-]{+Trois jeunes plants+} ici')
  })
  it('redonne toujours les deux textes, même trop longs pour se comparer', () => {
    const longs = [Array.from({ length: 900 }, (_, i) => `a${i}`).join(' '), Array.from({ length: 900 }, (_, i) => `b${i}`).join(' ')] as const
    for (const [a, b] of [['un deux trois quatre', 'deux un trois cinq'], ['', 'neuf'], longs] as const) {
      expect(ecarts(a, b).filter((e) => e.genre !== 'ajoute').map((e) => e.texte).join('')).toBe(a)
      expect(ecarts(a, b).filter((e) => e.genre !== 'retire').map((e) => e.texte).join('')).toBe(b)
    }
  })
  it('s’abrège autour du changement', () => {
    const long = 'Les semis demandent peu de place, une lumière franche et de l’eau tiède. '
    const abrege = abreger(ecarts(`${long}Un mot. ${long}`, `${long}Deux mots. ${long}`))
    expect(abrege[0]!.texte.startsWith('…')).toBe(true)
    expect(abrege[0]!.texte.endsWith('tiède. ')).toBe(true)
    expect(abrege.at(-1)!.texte.endsWith('…')).toBe(true)
    expect(abrege.map((e) => e.texte).join('').length).toBeLessThan(110)
  })
})
