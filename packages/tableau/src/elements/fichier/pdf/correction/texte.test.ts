import { describe, expect, it } from 'vitest'
import type { Passage } from './passages'
import { cadreDe, passageDuCadre, segmentsDe, texteEtStyles } from './texte'

const page = { largeur: 400, hauteur: 300 }
const passage = (x: number, y: number, l = 200, h = 40) => ({ cadre: { x, y, l, h } }) as Passage

describe('le texte d’une correction', () => {
  it('garde ses styles, le premier sans l’écrire', () => {
    const segments = [{ texte: 'On sème en ', style: 0 }, { texte: 'mars', style: 1 }, { texte: '.', style: 0 }]
    const garde = texteEtStyles(segments)
    expect(garde).toEqual({ apres: 'On sème en mars.', styles: [[11, 15, 1]] })
    expect(segmentsDe(garde, 2)).toEqual(segments)
    expect(texteEtStyles([{ texte: 'Simple', style: 0 }])).toEqual({ apres: 'Simple' })
  })

  it('un style que le passage n’a plus, ou une plage qui dépasse, ne casse rien', () => {
    expect(segmentsDe({ apres: 'Abc', styles: [[1, 99, 7]] }, 1).map((s) => [s.texte, s.style])).toEqual([['A', 0], ['bc', 0]])
  })

  it('retrouve son passage par sa place, à plus de moitié', () => {
    const [a, b] = [passage(40, 40), passage(40, 90)]
    expect(passageDuCadre(cadreDe(b, page), [a, b], page)).toBe(b)
    expect(passageDuCadre(cadreDe(passage(42, 94), page), [a, b], page)).toBe(b)
    expect(passageDuCadre(cadreDe(passage(40, 200), page), [a, b], page)).toBeNull()
  })
})
