// @vitest-environment jsdom
import { act } from 'react'
import { type Root, createRoot } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { type Magasin, creerMagasin } from '../../../coeur/magasin'
import type { DroitsTableau } from '../../../coeur/reglesDroits'
import type { CorrectionPage, Element as ElementToile, Fichier } from '../../../coeur/tableau'
import type { ContexteToile } from '../../types'
import { ModaleFichier } from '../ModaleFichier'
import { aMonter } from './CorrectionPdf'
import { lireEditeur } from './EditeurPassage'
import type { Passage } from './correction/passages'
import { mesuresFausses, octetsFaux } from './fauxPdf'

vi.mock('../apercuPdf', async () => (await import('./fauxPdf')).moduleFaux)

const style = (gras = false) => ({ police: { id: 'f1', nom: 'Inter', genre: 'sans', gras, italique: false, type3: false }, taille: 12, couleur: '#112233', etire: 1, pente: 0, approche: 0, hausse: 0 })
const passage = (texte: string, y: number, plus: Partial<Passage> = {}) =>
  ({
    cadre: { x: 59.5, y, l: 300, h: 40 }, segments: [{ texte, style: 0 }], texte, styles: [style()], alignement: 'gauche', x: 59.5, largeur: 300, suspend: false, retrait: 0,
    base: y + 12, interligne: 14, limiteBas: y + 60, nombreDeLignes: 2, debuts: [], plie: true, decor: false, traces: [], ...plus,
  }) as unknown as Passage
const GRAS = 'On garde les graines au sec.'
const PASSAGES: Record<number, Passage[]> = {
  1: [passage('Les semis d’hiver', 84.2), passage(GRAS, 168.4, { segments: [{ texte: 'On garde ', style: 0 }, { texte: 'les graines', style: 1 }, { texte: ' au sec.', style: 0 }], styles: [style(), style(true)] as never })],
}

/** Le faux moteur : deux passages sur la première page, une image sur la deuxième ; trop long au-delà de 60 signes. */
const moteur = { corriges: [] as Record<string, CorrectionPage>[], restees: [] as string[], refus: null as string | null }
vi.mock('./correction/moteur', () => ({
  MoteurCorrection: {
    ouvrir: async () => {
      if (moteur.refus) throw Object.assign(new Error(moteur.refus), { refus: moteur.refus })
      const etat = (texte: string) => ({ depasse: texte.length > 60, absentes: texte.includes('菜') ? '菜' : '', remplacees: '' })
      return {
        page: async (n: number) => (PASSAGES[n] ? { passages: PASSAGES[n] } : { passages: [], refus: 'sans-texte' }),
        jauger: async (_n: number, _p: Passage, segments: { texte: string }[]) => ({ ...etat(segments.map((s) => s.texte).join('')), bas: 0 }),
        pageCorrigee: async (_n: number, c: Record<string, CorrectionPage>) => ({ octets: octetsFaux(Object.values(c).map((x) => x.apres).join(' / ')), etats: new Map(Object.entries(c).map(([k, x]) => [k, etat(x.apres)])) }),
        documentCorrige: async (c: Record<string, CorrectionPage>) => (moteur.corriges.push(c), { octets: octetsFaux('entier'), restees: moteur.restees }),
      }
    },
  },
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let rendre: () => void
beforeAll(() => {
  rendre = mesuresFausses()
  // Une toile qui se dessine : la page corrigée dit alors qu'elle est prête, et le texte posé dessus s'efface.
  HTMLCanvasElement.prototype.getContext = (() => ({ drawImage() {}, fillRect() {}, clearRect() {}, measureText: () => ({ width: 28 }), getImageData: () => ({ data: [255, 255, 255, 255] }) })) as never
  Range.prototype.getBoundingClientRect ??= () => new DOMRect()
})
afterAll(() => rendre())

let racine: Root
let hote: HTMLElement
beforeEach(() => {
  moteur.corriges = []
  moteur.restees = []
  moteur.refus = null
  vi.stubGlobal('fetch', async () => new Response(new Uint8Array([37, 80, 68, 70])))
  hote = document.createElement('div')
  document.body.append(hote)
  racine = createRoot(hote)
})
afterEach(() => {
  act(() => racine.unmount())
  hote.remove()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const pdf = (plus: Partial<Fichier> = {}): ElementToile<Fichier> => ({ id: 'p1', x: 0, y: 0, largeur: 34, contenu: { type: 'fichier', fichier: 'f1', nom: 'carnet.pdf', typeMime: 'application/pdf', taille: 1000, ...plus } })
const faite = (apres: string, plus: Partial<CorrectionPage> = {}): CorrectionPage => ({ page: 1, cadre: [0.1, 0.2, 0.5042, 0.0475], avant: GRAS, apres, ...plus })
const attendre = (ms = 0) => act(async () => void (await new Promise((r) => setTimeout(r, ms))))

async function ouvrir(element = pdf(), services: Partial<ContexteToile['services']> = {}) {
  const magasin: Magasin = creerMagasin({ titre: '', etiquettes: [], elements: [element] })
  const contexte = { magasin, services: { presence: { moi: () => ({ id: 'ana', nom: 'Ana' }) }, ...services } } as unknown as ContexteToile
  const montrer = () => {
    const el = magasin.lire().elements[0] as ElementToile<Fichier>
    racine.render(<ModaleFichier contenu={el.contenu} adresse="/api/fichiers/f1" element={el} contexte={contexte} fermer={() => {}} />)
  }
  magasin.ecouter(() => act(montrer))
  await act(async () => montrer())
  for (let i = 0; i < 4; i++) await attendre()
  return magasin
}
const CORRIGER = 'Corriger le texte sur les pages (⇧C)'
const LISTE = 'Liste des corrections du PDF'
const bouton = (nom: string) => [...document.querySelectorAll<HTMLButtonElement>('.notak-pdf button')].find((b) => b.getAttribute('aria-label') === nom || b.textContent === nom)
const clic = async (b: HTMLElement | undefined | null) => {
  act(() => b!.click())
  for (let i = 0; i < 4; i++) await attendre()
}
const passagesMontres = () => [...document.querySelectorAll<HTMLButtonElement>('.notak-pdf-passage')]
const champ = () => document.querySelector<HTMLElement>('.notak-pdf-correction-champ:not([data-fantome])')
const corrections = (m: Magasin) => (m.lire().elements[0]!.contenu as Fichier).corrections
const texteDeLaPage = (n = 1) => document.querySelector(`.notak-pdf-page[data-page="${n}"] .notak-pdf-texte`)?.textContent
const touche = (cible: Element, key: string, plus: KeyboardEventInit = {}) => act(() => void cible.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...plus })))
/** Remplace un mot dans l'éditeur, comme on l'y écrit. */
const ecrire = async (de: string, vers: string) => {
  const span = [...champ()!.querySelectorAll('span')].find((s) => s.textContent!.includes(de))!
  span.textContent = span.textContent!.replace(de, vers)
  act(() => void champ()!.dispatchEvent(new Event('input', { bubbles: true })))
  await attendre(200)
}

describe('corriger le texte d’un PDF sur la page', () => {
  it('un clic sur un texte l’ouvre à sa place ; enregistré, il se range en clair et la page le montre', async () => {
    const m = await ouvrir()
    await clic(bouton(CORRIGER))
    expect(passagesMontres().map((b) => b.getAttribute('aria-label'))).toEqual(['Corriger : Les semis d’hiver', `Corriger : ${GRAS}`])
    await clic(passagesMontres()[1])
    expect(champ()!.textContent).toBe(GRAS)
    expect(champ()!.style.color).toBe('rgb(17, 34, 51)')
    await ecrire('graines', 'semences')
    expect(corrections(m)).toBeUndefined()
    await clic(bouton('Enregistrer'))
    const [cle, c] = Object.entries(corrections(m)!)[0]!
    expect(cle).toBe('p1-100-200')
    // Le gras du passage reste sur ses mots.
    expect(c).toMatchObject({ page: 1, avant: GRAS, apres: 'On garde les semences au sec.', styles: [[9, 21, 1]], par: { id: 'ana', nom: 'Ana' } })
    expect(c.cadre[1]).toBeCloseTo(0.2)
    await attendre()
    expect(champ()).toBeNull()
    expect(texteDeLaPage()).toBe('On garde les semences au sec.')
    expect(passagesMontres()[1]!.hasAttribute('data-corrige')).toBe(true)
  })

  it('Échap abandonne ce qu’on écrit ; un texte inchangé ne laisse pas de correction ; ⌘↵ enregistre', async () => {
    const m = await ouvrir()
    await clic(bouton(CORRIGER))
    await clic(passagesMontres()[0])
    await ecrire('hiver', 'automne')
    touche(champ()!, 'Escape')
    expect(champ()).toBeNull()
    expect(corrections(m)).toBeUndefined()
    // Le mode reste ouvert : on corrige la suite.
    await clic(passagesMontres()[0] ?? null)
    await clic(bouton('Enregistrer'))
    expect(corrections(m)).toBeUndefined()
    await attendre()
    await clic(passagesMontres()[0])
    await ecrire('hiver', 'automne')
    touche(champ()!, 'Enter', { metaKey: true })
    expect(Object.values(corrections(m)!).map((c) => c.apres)).toEqual(['Les semis d’automne'])
  })

  it('un texte trop long, ou une lettre que nous n’avons pas, se dit pendant qu’on écrit', async () => {
    await ouvrir()
    await clic(bouton(CORRIGER))
    await clic(passagesMontres()[0])
    expect(document.querySelector('.notak-pdf-correction-reserves')).toBeNull()
    await ecrire('hiver', `hiver ${'très '.repeat(12)}long 菜`)
    const dit = document.querySelector('.notak-pdf-correction-reserves')!.textContent
    expect(dit).toContain('trop long pour sa place')
    expect(dit).toContain('菜')
    await clic(bouton('Enregistrer'))
    await attendre()
    expect(passagesMontres()[0]!.hasAttribute('data-depasse')).toBe(true)
  })

  it('⌘Z du mode défait la dernière correction, ⌘⇧Z la refait ; « Texte d’origine » la retire', async () => {
    const m = await ouvrir()
    await clic(bouton(CORRIGER))
    await clic(passagesMontres()[0])
    await ecrire('hiver', 'automne')
    await clic(bouton('Enregistrer'))
    const racineVisionneuse = document.querySelector('.notak-pdf')!
    touche(racineVisionneuse, 'z', { metaKey: true })
    expect(corrections(m)).toBeUndefined()
    touche(racineVisionneuse, 'z', { metaKey: true, shiftKey: true })
    expect(Object.values(corrections(m)!)).toHaveLength(1)
    await attendre()
    await clic(passagesMontres()[0])
    expect(champ()!.textContent).toBe('Les semis d’automne')
    await clic(bouton('Texte d’origine'))
    expect(corrections(m)).toBeUndefined()
  })

  it('une page sans texte, ou un PDF protégé, le dit', async () => {
    await ouvrir()
    await clic(bouton(CORRIGER))
    expect(document.querySelector('.notak-pdf-page[data-page="2"] .notak-pdf-corrections-refus')?.textContent).toContain('sans doute une image')
    act(() => racine.unmount())
    racine = createRoot(hote)
    moteur.refus = 'protege'
    await ouvrir()
    await clic(bouton(CORRIGER))
    expect(document.querySelector('.notak-pdf-corrections-refus')?.textContent).toContain('protégé')
  })

  it('fermée en pleine saisie, la visionneuse garde ce qui est écrit', async () => {
    const m = await ouvrir()
    await clic(bouton(CORRIGER))
    await clic(passagesMontres()[0])
    await ecrire('hiver', 'automne')
    act(() => racine.render(null))
    expect(Object.values(corrections(m)!).map((c) => c.apres)).toEqual(['Les semis d’automne'])
  })

  it('« Dessiner » et « Corriger » ne sont pas ouverts ensemble', async () => {
    await ouvrir()
    await clic(bouton(CORRIGER))
    await clic(bouton('Dessiner sur les pages (⇧D)'))
    expect(passagesMontres()).toHaveLength(0)
    expect(document.querySelector('.notak-pdf-saisie')).not.toBeNull()
  })
})

describe('au téléphone', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('coarse'), addEventListener() {}, removeEventListener() {} }))
    vi.stubGlobal('innerWidth', 390)
  })
  const feuille = () => document.querySelector<HTMLElement>('.notak-pdf-correction-feuille')
  const boutonDeFeuille = (nom: string) => [...feuille()!.querySelectorAll('button')].find((b) => b.textContent === nom)

  it('la feuille, rangée dans l’espace, garde les touches qu’on y frappe', async () => {
    const espace = document.createElement('div')
    espace.className = 'notak-espace'
    document.body.append(espace)
    onTestFinished(() => espace.remove())
    await ouvrir()
    touche(document.querySelector('.notak-pdf')!, 'C', { shiftKey: true })
    for (let i = 0; i < 4; i++) await attendre()
    await clic(passagesMontres()[0])
    const texte = feuille()!.querySelector<HTMLElement>('[role="textbox"]')!
    expect(espace.contains(texte)).toBe(true)
    touche(texte, 'e')
    expect(document.activeElement).toBe(texte)
  })

  it('le texte s’écrit dans une feuille, l’ancien dessous une fois changé', async () => {
    const m = await ouvrir()
    touche(document.querySelector('.notak-pdf')!, 'C', { shiftKey: true })
    for (let i = 0; i < 4; i++) await attendre()
    await clic(passagesMontres()[0])
    const texte = feuille()!.querySelector<HTMLElement>('[role="textbox"]')!
    expect(document.activeElement).toBe(texte)
    expect(feuille()!.textContent).not.toContain('Avant :')
    texte.firstElementChild!.textContent = 'Les semis de printemps'
    act(() => void texte.dispatchEvent(new Event('input', { bubbles: true })))
    await attendre(200)
    expect(feuille()!.textContent).toContain('Avant : Les semis d’hiver')
    await clic(boutonDeFeuille('Enregistrer'))
    expect(feuille()).toBeNull()
    expect(Object.values(corrections(m)!).map((c) => c.apres)).toEqual(['Les semis de printemps'])
    await clic(passagesMontres()[0])
    await attendre(200)
    await clic(boutonDeFeuille('Texte d’origine'))
    expect(corrections(m)).toBeUndefined()
  })
})

describe('les corrections d’un PDF, lues', () => {
  it('se voient sur la page sans ouvrir le mode, même arrivées d’un autre', async () => {
    const m = await ouvrir()
    expect(texteDeLaPage()).toBe('Page 1 hippopotame')
    const avant = m.lire().elements[0]!.contenu
    act(() => m.faire([{ type: 'contenu', id: 'p1', avant, apres: { ...avant, corrections: { a: faite('Écrit par Léo') } } as Fichier }]))
    for (let i = 0; i < 4; i++) await attendre()
    expect(texteDeLaPage()).toBe('Écrit par Léo')
    expect(texteDeLaPage(2)).toBe('Page 2 hippopotame')
  })

  it('la liste dit la page, l’auteur, ce qui part et ce qui arrive ; « Rétablir » rend le texte d’origine', async () => {
    const m = await ouvrir(pdf({ corrections: { a: faite('On garde les semences au sec.', { par: { id: 'leo', nom: 'Léo' } }), b: faite('', { page: 2 }) } }))
    await clic(bouton(LISTE))
    const lignes = [...document.querySelectorAll<HTMLElement>('.notak-pdf-liste-corrections li')]
    expect(lignes.map((l) => l.dataset.correction)).toEqual(['a', 'b'])
    expect(lignes[0]!.textContent).toContain('Page 1')
    expect(lignes[0]!.textContent).toContain('Léo')
    expect([lignes[0]!.querySelector('del')!.textContent, lignes[0]!.querySelector('ins')!.textContent]).toEqual(['graines', 'semences'])
    expect(lignes[1]!.textContent).toContain('(texte retiré)')
    await clic([...lignes[0]!.querySelectorAll('button')].find((b) => b.textContent === 'Rétablir'))
    expect(Object.keys(corrections(m)!)).toEqual(['b'])
  })

  it('la liste se copie en clair, pour reporter les corrections dans le document source', async () => {
    const ecrit = vi.fn(async (_: string) => {})
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText: ecrit } }))
    await ouvrir(pdf({ corrections: { a: faite('Après') } }))
    await clic(bouton(LISTE))
    await clic(bouton('Copier la liste (page, avant, après)'))
    expect(ecrit).toHaveBeenCalledWith(`Page 1\nAvant : ${GRAS}\nAprès : Après`)
  })

  it('qui ne peut pas écrire les lit sans pouvoir corriger ni rétablir', async () => {
    const droits: DroitsTableau = { role: 'commentaire', elements: {} }
    await ouvrir(pdf({ corrections: { a: faite('Corrigé') } }), { lectureSeule: true, droits })
    expect(texteDeLaPage()).toBe('Corrigé')
    expect(bouton(CORRIGER)).toBeUndefined()
    await clic(bouton(LISTE))
    expect(document.querySelector('.notak-pdf-liste-corrections')!.textContent).not.toContain('Rétablir')
  })
})

describe('le texte qu’on écrit', () => {
  it('monte au-dessus de la barre, sans passer sous le haut de la vue', () => {
    const vue = { haut: 100, bas: 500 }
    expect(aMonter({ top: 200, bottom: 400 }, null, vue)).toBe(0)
    expect(aMonter({ top: 420, bottom: 560 }, null, vue)).toBe(60)
    // Plus haut que la vue : c'est la ligne du curseur qu'on garde.
    expect(aMonter({ top: 150, bottom: 900 }, null, vue)).toBe(50)
    expect(aMonter({ top: 150, bottom: 900 }, { top: 680, bottom: 700 }, vue)).toBe(200)
  })

  it('une espace ou un retour laissés au bout ne comptent pas', () => {
    const champ = document.createElement('div')
    champ.innerHTML = '<span data-style="0">Deux graines </span><span data-style="1">par case  </span><br><span data-style="0"> </span>'
    expect(lireEditeur(champ)).toEqual([
      { texte: 'Deux graines ', style: 0 },
      { texte: 'par case', style: 1 },
    ])
  })
})

describe('télécharger', () => {
  const CORRIGE = 'Télécharger avec les corrections : le PDF où le nouveau texte remplace l’ancien'
  function liens() {
    const vus: { href: string | null; download: string }[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      vus.push({ href: this.getAttribute('href'), download: this.download })
    })
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:corrige', revokeObjectURL: () => {} }))
    return vus
  }

  it('« Télécharger » donne l’original ; le PDF corrigé est un second choix, à son nom', async () => {
    const vus = liens()
    await ouvrir(pdf({ corrections: { a: faite('Corrigé') } }))
    await clic(bouton('Télécharger le PDF d’origine'))
    expect(vus).toEqual([{ href: '/api/fichiers/f1', download: 'carnet.pdf' }])
    await clic(bouton(CORRIGE))
    expect(moteur.corriges).toEqual([{ a: faite('Corrigé') }])
    expect(vus[1]).toEqual({ href: 'blob:corrige', download: 'carnet (corrigé).pdf' })
  })

  it('sans correction, le second choix n’est pas proposé', async () => {
    await ouvrir()
    expect(bouton(CORRIGE)).toBeUndefined()
  })
})
