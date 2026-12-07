import { describe, expect, it } from 'vitest'
import type { Presence, ServicePresence } from './elements/types'
import { lecteurPresents } from './presents'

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
