import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { poserCorrection } from '../elements/fichier/pdf/corrections'
import { lireTableau } from '../export/contenu'
import { NOM_ARBRES, cleArbre } from './arbresYjs'
import { gesteSurElement } from './droitsElements'
import { type MagasinYjs, creerMagasinYjs } from './magasinYjs'
import type { CorrectionPage, Element, Fichier } from './tableau'

const pdf = (plus: Partial<Fichier> = {}): Element<Fichier> => ({ id: 'p', x: 0, y: 0, largeur: 40, contenu: { type: 'fichier', fichier: 'f', nom: 'carnet.pdf', typeMime: 'application/pdf', taille: 1, ...plus } })
const correction = (page: number, apres: string): CorrectionPage => ({ page, cadre: [0.1, 0.2, 0.5, 0.1], avant: 'Avant', apres })
const fichier = (m: MagasinYjs) => m.lire().elements.find((e) => e.id === 'p')!.contenu as Fichier
const corriger = (m: MagasinYjs, cle: string, c: CorrectionPage | null) => m.faire([{ type: 'contenu', id: 'p', avant: fichier(m), apres: poserCorrection(fichier(m), cle, c) }])

/** Deux appareils ouverts sur le même PDF, qui écrivent sans se voir tant qu'on ne les synchronise pas. */
function deuxAppareils(plus: Partial<Fichier> = {}) {
  const [da, db] = [new Y.Doc(), new Y.Doc()]
  const a = creerMagasinYjs(da)
  a.faire([{ type: 'creer', element: pdf(plus) }])
  Y.applyUpdate(db, Y.encodeStateAsUpdate(da))
  const b = creerMagasinYjs(db)
  const synchroniser = () => {
    const [ua, ub] = [Y.encodeStateAsUpdate(da, Y.encodeStateVector(db)), Y.encodeStateAsUpdate(db, Y.encodeStateVector(da))]
    Y.applyUpdate(db, ua)
    Y.applyUpdate(da, ub)
  }
  return { a, b, da, db, synchroniser }
}

describe('deux personnes corrigent le même PDF au même instant', () => {
  it('deux passages : chacune garde le sien', () => {
    const { a, b, synchroniser } = deuxAppareils()
    corriger(a, 'p1-1', correction(1, 'Écrit par A'))
    corriger(b, 'p2-1', correction(2, 'Écrit par B'))
    synchroniser()
    for (const m of [a, b]) expect(fichier(m).corrections).toEqual({ 'p1-1': correction(1, 'Écrit par A'), 'p2-1': correction(2, 'Écrit par B') })
  })

  it('le même passage : une seule version, la même des deux côtés', () => {
    const { a, b, synchroniser } = deuxAppareils()
    corriger(a, 'p1-1', correction(1, 'A'))
    corriger(b, 'p1-1', correction(1, 'B'))
    synchroniser()
    expect(fichier(a).corrections).toEqual(fichier(b).corrections)
    expect(Object.keys(fichier(a).corrections!)).toEqual(['p1-1'])
  })

  it('l’une dessine pendant que l’autre corrige : le trait et la correction restent', () => {
    const { a, b, synchroniser } = deuxAppareils()
    const traits = { '1': [{ id: 't', couleur: '#ff5757', epaisseur: 0.01, points: [[0.1, 0.1]] as [number, number][] }] }
    a.faire([{ type: 'contenu', id: 'p', avant: fichier(a), apres: { ...fichier(a), annotations: traits } }])
    corriger(b, 'p1-1', correction(1, 'Corrigé'))
    synchroniser()
    for (const m of [a, b]) expect(fichier(m)).toMatchObject({ annotations: traits, corrections: { 'p1-1': correction(1, 'Corrigé') } })
  })

  it('annuler ne défait que sa propre correction', () => {
    const { a, b, synchroniser } = deuxAppareils()
    corriger(a, 'p1-1', correction(1, 'A'))
    corriger(b, 'p2-1', correction(2, 'B'))
    synchroniser()
    a.annuler()
    synchroniser()
    for (const m of [a, b]) expect(Object.keys(fichier(m).corrections!)).toEqual(['p2-1'])
    a.retablir()
    expect(Object.keys(fichier(a).corrections!).sort()).toEqual(['p1-1', 'p2-1'])
  })
})

describe('les corrections dans le document', () => {
  it('ont chacune leur entrée ; l’élément n’en porte rien, et la dernière rendue ne laisse pas de champ', () => {
    const { a, da } = deuxAppareils({ corrections: { 'p1-1': correction(1, 'Venue avec le PDF') } })
    expect(da.getMap(NOM_ARBRES).get(cleArbre('p', 'corrections', 'p1-1'))).toEqual(correction(1, 'Venue avec le PDF'))
    const brut = da.getMap<{ contenu: object }>('elements').get('p')!.contenu
    expect(brut).not.toHaveProperty('corrections')
    // Un fichier n'est pas une carte mentale : pas de `sujets` vide pour lui.
    expect(brut).not.toHaveProperty('sujets')
    corriger(a, 'p1-1', null)
    expect(fichier(a)).not.toHaveProperty('corrections')
    expect(da.getMap(NOM_ARBRES).size).toBe(0)
  })

  it('l’export et le serveur les relisent avec le fichier', () => {
    const { a, da } = deuxAppareils()
    corriger(a, 'p1-1', correction(1, 'Corrigé'))
    expect(lireTableau(da).elements[0]!.contenu).toMatchObject({ type: 'fichier', corrections: { 'p1-1': correction(1, 'Corrigé') } })
  })

  it('partent avec l’élément supprimé, et reviennent avec lui', () => {
    const { a, da } = deuxAppareils({ corrections: { 'p1-1': correction(1, 'Corrigé') } })
    a.faire([{ type: 'supprimer', element: a.lire().elements[0]! }])
    expect(da.getMap(NOM_ARBRES).size).toBe(0)
    a.annuler()
    expect(fichier(a).corrections).toEqual({ 'p1-1': correction(1, 'Corrigé') })
  })

  it('sont un droit d’écriture, pas de commentaire', () => {
    expect(gesteSurElement(pdf(), pdf({ corrections: { 'p1-1': correction(1, 'Corrigé') } }), 'bob')).toBe('ecriture')
  })
})
