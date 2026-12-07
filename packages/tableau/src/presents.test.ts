import { describe, expect, it } from 'vitest'
import type { Presence, ServicePresence } from './elements/types'
import type { Element } from './coeur/tableau'
import { lecteurPresents, prisParAutres } from './presents'

/** Une présence dont on pose la liste des autres à la main. */
function fausse() {
  let liste: Presence[] = []
  const service: ServicePresence = { signaler() {}, autres: () => liste, ecouter: () => () => {} }
  return { service, poser: (l: Presence[]) => (liste = l) }
}
const geoffrey = (curseur: { x: number; y: number } | null, selection: string[] = []): Presence => ({
  client: 7,
  utilisateur: { id: 'g', nom: 'Geoffrey', couleur: '#f08c00' },
  curseur,
  selection,
  edition: null,
})

describe('les présents sans leur curseur', () => {
  it('gardent la même liste quand seul un pointeur bouge, et en donnent une neuve quand une sélection change', () => {
    const f = fausse()
    const lire = lecteurPresents(f.service)
    f.poser([geoffrey({ x: 1, y: 1 })])
    const premiere = lire()
    expect(premiere[0]!.curseur).toBeNull()
    f.poser([geoffrey({ x: 5, y: 9 })])
    expect(lire()).toBe(premiere)
    f.poser([geoffrey({ x: 5, y: 9 }, ['carte'])])
    const seconde = lire()
    expect(seconde).not.toBe(premiere)
    expect(seconde[0]!.selection).toEqual(['carte'])
  })

  it('sans présence : une liste vide, toujours la même', () => {
    const lire = lecteurPresents(undefined)
    expect(lire()).toEqual([])
    expect(lire()).toBe(lire())
  })
})

describe('ce que la présence d\'un autre interdit', () => {
  const el = (id: string, type: string) => ({ id, contenu: { type } }) as unknown as Element
  const elements = [el('note', 'note'), el('carte', 'arbre'), el('doc', 'document'), el('dessin', 'croquis'), el('lien', 'lien')]

  it('une note choisie ou écrite par un autre reste à lui ; une carte mentale, un document ou un croquis se prennent à plusieurs', () => {
    const pris = prisParAutres([{ ...geoffrey(null, ['note', 'carte', 'doc', 'dessin']), edition: 'lien' }], elements)
    expect([...pris].sort()).toEqual(['lien', 'note'])
  })

  it('personne d\'autre, rien d\'interdit', () => {
    expect(prisParAutres([], elements).size).toBe(0)
  })
})
