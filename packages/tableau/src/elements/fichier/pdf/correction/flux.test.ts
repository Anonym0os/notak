import { describe, expect, it } from 'vitest'
import { type OpTexte, lireFlux, octetsLatin1, remplacer } from './flux'

const lus = (s: string) => lireFlux(octetsLatin1(s))
const textes = (s: string) => lus(s).filter((o): o is OpTexte => o.genre === 'texte')
const dire = (s: string, o: { debut: number; fin: number }) => s.slice(o.debut, o.fin)

describe('le flux d’une page', () => {
  it('ses opérations de texte, à l’octet près, avec leur police et leur couleur', () => {
    const f = 'q 0.2 g BT /F1 12 Tf (Un \\(deux\\)) Tj 1 0 0 rg [(Tr) -20 (ois)] TJ ET Q BT /F#32 8 Tf <4142> Tj ET'
    const ops = textes(f)
    expect(ops.map((o) => dire(f, o))).toEqual(['(Un \\(deux\\)) Tj', '[(Tr) -20 (ois)] TJ', '<4142> Tj'])
    expect(ops.map((o) => o.police)).toEqual(['F1', 'F1', 'F2'])
    expect(ops[0]!.couleur).toContain('0.2 g')
    expect(ops[1]!.couleur).toContain('1 0 0 rg')
    // Le `Q` rend la couleur d'avant.
    expect(ops[2]!.couleur).toBeNull()
    expect(ops.map((o) => f.slice(o.bloc, o.bloc + 2))).toEqual(['BT', 'BT', 'BT'])
  })

  it('un texte dans une chaîne, un commentaire ou une image en ligne n’est pas une opération', () => {
    expect(textes('BT ((Tj) Tj \\) ET) Tj ET')).toHaveLength(1)
    expect(textes('% (Non) Tj\nBT (Oui) Tj ET')).toHaveLength(1)
    expect(textes('BI /W 4 /H 1 /BPC 8 /CS /G ID (a) Tj EI BT (Oui) Tj ET').map((o) => o.op)).toEqual(['Tj'])
  })

  it('les espaces d’un guillemet double, les marques, les objets dessinés', () => {
    const f = '/Span <</ActualText (Bis)>> BDC BT 3 1 (Mot) " ET EMC /Fm0 Do'
    const [mot, objet] = lus(f) as [OpTexte, { genre: 'objet'; nom: string }]
    expect(mot).toMatchObject({ op: '"', espaces: '3 Tw 1 Tc' })
    expect(mot.marques.map((m) => [m.etiquette, m.proprietes.trim()])).toEqual([['/Span', '<</ActualText (Bis)>>']])
    expect(objet).toMatchObject({ genre: 'objet', nom: 'Fm0' })
  })

  it('des morceaux remplacés, le reste repris tel quel', () => {
    const f = 'BT (Un) Tj (Deux) Tj ET'
    const [un, deux] = textes(f)
    const sortie = remplacer(octetsLatin1(f), [{ ...deux!, par: '(Trois) Tj' }, { ...un!, par: '' }])
    expect(new TextDecoder('latin1').decode(sortie)).toBe('BT  (Trois) Tj ET')
  })
})
