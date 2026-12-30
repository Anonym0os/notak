// @vitest-environment jsdom
import { act } from 'react'
import { type Root, createRoot } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { creerMagasin } from '../../coeur/magasin'
import type { DroitsTableau } from '../../coeur/reglesDroits'
import type { Fichier, Tableau } from '../../coeur/tableau'
import { type EspaceDuFichier, ModaleFichierRange } from './ModaleFichierRange'
import { mesuresFausses } from './pdf/fauxPdf'

vi.mock('./apercuPdf', async () => (await import('./pdf/fauxPdf')).moduleFaux)

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let rendre: () => void
beforeAll(() => {
  rendre = mesuresFausses()
})
afterAll(() => rendre())
let racine: Root
let hote: HTMLElement
beforeEach(() => {
  vi.stubGlobal('fetch', async () => new Response(new Uint8Array([37, 80, 68, 70])))
  hote = document.createElement('div')
  document.body.append(hote)
  racine = createRoot(hote)
})
afterEach(() => {
  act(() => racine.unmount())
  hote.remove()
  vi.unstubAllGlobals()
})

const contenu: Fichier = { type: 'fichier', fichier: 'f1', nom: 'carnet.pdf', typeMime: 'application/pdf', taille: 1000 }
const fil = { type: 'commentaire' as const, messages: [{ id: 'm', auteur: { id: 'leo', nom: 'Léo' }, date: 1, texte: 'À relire' }], surPage: { page: 1, x: 0.2, y: 0.2 } }

/** Un dossier dont on règle les droits en cours de route. */
function dossier(role: DroitsTableau['role'] | null, tableau?: Tableau) {
  const magasin = creerMagasin(tableau ?? { titre: 'Jardin', etiquettes: [], dossier: true, elements: [{ id: 'p1', x: 0, y: 0, largeur: 34, contenu: { ...contenu, fils: { a: fil } } }] })
  const ecouteurs = new Set<() => void>()
  let droits: DroitsTableau | null = role && { role, elements: {} }
  const rendu = vi.fn()
  const retenir = vi.fn((_: string) => rendu)
  const espace: EspaceDuFichier = {
    magasin: () => magasin,
    ecouter: (f) => (ecouteurs.add(f), () => void ecouteurs.delete(f)),
    lectureSeule: () => droits?.role === 'lecture',
    droits: () => droits,
    presence: () => ({ moi: () => ({ id: 'ana', nom: 'Ana' }) }) as never,
    retenir,
  }
  const changerRole = (r: DroitsTableau['role']) =>
    act(() => {
      droits = { role: r, elements: {} }
      for (const f of ecouteurs) f()
    })
  return { magasin, espace, changerRole, retenir, rendu }
}
async function ouvrir(espace: EspaceDuFichier, element = 'p1') {
  await act(async () => racine.render(<ModaleFichierRange espace={espace} tableau="jardin" element={element} contenu={contenu} adresse="/api/fichiers/f1" fermer={() => {}} />))
  for (let i = 0; i < 3; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 0))))
}
const outils = () => ['Dessiner sur les pages (⇧D)', 'Épingler un commentaire sur une page (⌥⌘M)', 'Corriger le texte sur les pages (⇧C)'].map((n) => [...document.querySelectorAll('.notak-pdf button')].some((b) => b.getAttribute('aria-label') === n))
const epingles = () => document.querySelectorAll('.notak-pdf-epingle').length

describe('un PDF ouvert depuis un dossier de la bibliothèque', () => {
  it('se dessine, se commente et se corrige, avec les fils que son élément porte', async () => {
    const { espace, retenir, rendu } = dossier('edition')
    await ouvrir(espace)
    expect(outils()).toEqual([true, true, true])
    expect(epingles()).toBe(1)
    // Le dossier reste ouvert tant que la fenêtre l'est.
    expect(retenir).toHaveBeenCalledWith('jardin')
    act(() => racine.render(null))
    expect(rendu).toHaveBeenCalled()
  })

  it('suit les droits du dossier : un commentateur commente seulement, un lecteur lit ; un droit retiré se voit aussitôt', async () => {
    const { espace, changerRole } = dossier('commentaire')
    await ouvrir(espace)
    expect(outils()).toEqual([false, true, false])
    changerRole('edition')
    expect(outils()).toEqual([true, true, true])
    changerRole('lecture')
    expect(outils()).toEqual([false, false, false])
    expect(epingles()).toBe(1)
  })

  it('ce qu’un autre y écrit arrive en direct', async () => {
    const { espace, magasin } = dossier('edition')
    await ouvrir(espace)
    const avant = magasin.lire().elements[0]!.contenu as Fichier
    act(() => magasin.faire([{ type: 'contenu', id: 'p1', avant, apres: { ...avant, fils: { ...avant.fils, b: { ...fil, surPage: { page: 1, x: 0.6, y: 0.6 } } } } }]))
    expect(epingles()).toBe(2)
  })

  it('tant que le dossier n’est pas arrivé, le PDF se lit, sans rien y écrire', async () => {
    const { espace } = dossier(null, { titre: '', etiquettes: [], elements: [] })
    await ouvrir(espace)
    expect(document.querySelector('.notak-pdf-titre')?.textContent).toBe('carnet.pdf')
    expect(outils()).toEqual([false, false, false])
  })
})
