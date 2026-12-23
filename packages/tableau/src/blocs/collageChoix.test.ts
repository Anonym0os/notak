// @vitest-environment jsdom
import { TextSelection } from '@tiptap/pm/state'
import { Editor } from '@tiptap/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { NoeudTexte } from '../coeur/tableau'
import { coller } from './collage'
import { MIME_NOTAK } from './copie'
import { poserIds } from './ids'
import { EXTENSIONS_BLOCS } from './schema'
import { blocsChoisis, choisir, parcours } from './selection'

let editeur: Editor | null = null
afterEach(() => {
  editeur?.destroy()
  editeur = null
})

const b = (type: string, text: string, attrs: Record<string, unknown> = {}): NoeudTexte => ({ type, attrs, ...(text ? { content: [{ type: 'text', text }] } : {}) })
const p = (text: string, attrs: Record<string, unknown> = {}) => b('paragraph', text, attrs)

function ouvrir(blocs: NoeudTexte[]): Editor {
  editeur = new Editor({ extensions: EXTENSIONS_BLOCS, content: { type: 'doc', content: blocs } })
  const ids = poserIds(editeur.state)
  if (ids) editeur.view.dispatch(ids)
  return editeur
}

const lire = (ed: Editor) =>
  ((ed.getJSON() as NoeudTexte).content ?? []).map(
    (n) => `${n.type}${n.attrs?.level ?? ''}${n.attrs?.retrait ? `>${n.attrs.retrait}` : ''}${n.attrs?.largeur ? `@${n.attrs.largeur}` : ''}:${(n.content ?? []).map((t) => t.text ?? '').join('')}`,
  )
const id = (ed: Editor, i: number) => ed.state.doc.child(i).attrs.id as string
/** Choisit les blocs de rangs donnés, un à un, comme le rectangle ou ⌘+clic. */
const prendre = (ed: Editor, ...rangs: number[]) => {
  const ids = rangs.map((i) => id(ed, i))
  ed.view.dispatch(choisir(ed.state, { ancre: ids[0]!, tete: ids[ids.length - 1]!, ids }))
}
/** Les rangs des blocs choisis. */
const choisis = (ed: Editor) => {
  const ids = blocsChoisis(ed.state)
  return Array.from({ length: ed.state.doc.childCount }, (_, i) => i).filter((i) => ids.includes(id(ed, i)))
}

/** Un vrai événement du presse-papiers, passé à l'éditeur : c'est tout le chemin de ⌘C, ⌘X et ⌘V qu'on suit. */
function presser(ed: Editor, type: 'copy' | 'cut' | 'paste', donnees: Record<string, string> = {}): Record<string, string> {
  const e = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperty(e, 'clipboardData', {
    value: {
      files: [],
      clearData: () => Object.keys(donnees).forEach((k) => delete donnees[k]),
      setData: (k: string, v: string) => void (donnees[k] = v),
      getData: (k: string) => donnees[k] ?? '',
    },
  })
  ed.view.dom.dispatchEvent(e)
  return donnees
}
const texte = (t: string) => ({ 'text/plain': t })

const page = () => ouvrir([b('heading', 'Titre', { level: 2 }), p('un'), p('deux'), p('trois'), p('fin')])
/** Ce que ⌘C pose quand on a choisi une puce et sa sous-puce. */
const puces = () => {
  const ed = ouvrir([b('puce', 'x'), b('puce', 'y', { retrait: 1 })])
  prendre(ed, 0, 1)
  const d = presser(ed, 'copy')
  ed.destroy()
  return d
}
const avecImage = () => ouvrir([p('a'), { type: 'image', attrs: { fichier: 'f', largeur: 0.5 } }, p('z')])

describe('coller sur des blocs choisis (NOTION.md § 7)', () => {
  it('les blocs collés prennent la place, et deviennent la sélection', () => {
    const d = puces()
    const ed = page()
    prendre(ed, 1, 2, 3)
    presser(ed, 'paste', d)
    expect(lire(ed)).toEqual(['heading2:Titre', 'puce:x', 'puce>1:y', 'paragraph:fin'])
    expect(choisis(ed)).toEqual([1, 2])
  })

  it('un titre remplacé ne laisse pas de titre vide', () => {
    const d = puces()
    const ed = page()
    prendre(ed, 0)
    presser(ed, 'paste', d)
    expect(lire(ed)).toEqual(['puce:x', 'puce>1:y', 'paragraph:un', 'paragraph:deux', 'paragraph:trois', 'paragraph:fin'])
  })

  it('entre deux blocs choisis, ceux qui ne le sont pas restent', () => {
    const d = puces()
    let ed = page()
    prendre(ed, 0, 3)
    presser(ed, 'paste', d)
    expect(lire(ed)).toEqual(['puce:x', 'puce>1:y', 'paragraph:un', 'paragraph:deux', 'paragraph:fin'])
    ed.destroy()
    ed = page()
    prendre(ed, 1, 3)
    presser(ed, 'paste', texte('neuf'))
    expect(lire(ed)).toEqual(['heading2:Titre', 'paragraph:neuf', 'paragraph:deux', 'paragraph:fin'])
  })

  it('une ligne de texte prend la forme du bloc remplacé, qui garde son id', () => {
    const ed = page()
    const avant = id(ed, 0)
    prendre(ed, 0)
    presser(ed, 'paste', texte('Un **autre** titre'))
    expect(lire(ed)[0]).toBe('heading2:Un autre titre')
    expect(ed.state.doc.child(0).child(1).marks[0]?.type.name).toBe('bold')
    expect(id(ed, 0)).toBe(avant)
    expect(choisis(ed)).toEqual([0])
  })

  it('une adresse remplace les blocs, au lieu de faire un lien de leur texte', () => {
    const ed = page()
    prendre(ed, 1, 2)
    presser(ed, 'paste', texte('https://notak.fr'))
    expect(lire(ed)).toEqual(['heading2:Titre', 'paragraph:https://notak.fr', 'paragraph:trois', 'paragraph:fin'])
    expect(ed.state.doc.child(1).child(0).marks[0]?.attrs.href).toBe('https://notak.fr')
  })

  it('le Markdown et une page web deviennent des blocs', () => {
    let ed = page()
    prendre(ed, 1, 2, 3)
    presser(ed, 'paste', texte('# Grand\n\n- puce'))
    expect(lire(ed)).toEqual(['heading2:Titre', 'heading1:Grand', 'puce:puce', 'paragraph:fin'])
    ed.destroy()
    ed = page()
    prendre(ed, 1, 2, 3)
    presser(ed, 'paste', { 'text/html': '<h3>Petit</h3><ul><li>un point</li></ul>', 'text/plain': 'Petit\nun point' })
    expect(lire(ed)).toEqual(['heading2:Titre', 'heading3:Petit', 'puce:un point', 'paragraph:fin'])
    expect(choisis(ed)).toEqual([1, 2])
  })

  it('⌘⇧V colle le texte brut, une ligne par paragraphe', () => {
    const ed = page()
    prendre(ed, 1, 2, 3)
    coller(ed.view, { texte: '# pas un titre\r\n- ni une puce', html: '', notak: '', vscode: '' }, true)
    expect(lire(ed)).toEqual(['heading2:Titre', 'paragraph:# pas un titre', 'paragraph:- ni une puce', 'paragraph:fin'])
  })

  it('les blocs prennent le retrait de celui qu’ils remplacent, dont les enfants partent avec lui', () => {
    const d = puces()
    const ed = ouvrir([b('puce', 'a'), b('puce', 'b', { retrait: 1 }), b('puce', 'c', { retrait: 2 }), b('puce', 'd')])
    prendre(ed, 1)
    presser(ed, 'paste', d)
    expect(lire(ed)).toEqual(['puce:a', 'puce>1:x', 'puce>2:y', 'puce:d'])
  })

  it('un presse-papiers vide laisse les blocs en place, toujours choisis', () => {
    const ed = page()
    const avant = lire(ed)
    prendre(ed, 1, 2)
    presser(ed, 'paste', texte('  \n'))
    expect(lire(ed)).toEqual(avant)
    expect(choisis(ed)).toEqual([1, 2])
  })

  it('un seul ⌘Z rend les blocs remplacés', () => {
    const d = puces()
    const ed = page()
    const avant = lire(ed)
    prendre(ed, 0, 3)
    presser(ed, 'paste', d)
    ed.commands.undo()
    expect(lire(ed)).toEqual(avant)
  })

  it('dans une colonne, une rangée collée y pose ses blocs, et la colonne reste', () => {
    const rangee = (a: string, c: string): NoeudTexte => ({ type: 'colonnes', content: [{ type: 'colonne', content: [p(a)] }, { type: 'colonne', content: [p(c)] }] })
    const ed = ouvrir([rangee('gauche', 'droite'), p('fin')])
    const cible = parcours(ed.state.doc).find((x) => x.texte === 'droite')!.id!
    ed.view.dispatch(choisir(ed.state, { ancre: cible, tete: cible }))
    presser(ed, 'paste', { [MIME_NOTAK]: JSON.stringify({ content: [rangee('un', 'deux')] }) })
    expect(ed.state.doc.child(0).childCount).toBe(2)
    expect(ed.state.doc.child(0).child(1).childCount).toBe(2)
    expect(parcours(ed.state.doc).map((x) => x.texte)).toEqual(['gauche', 'un', 'deux', 'fin'])
    expect(blocsChoisis(ed.state)).toHaveLength(2)
  })
})

describe('une image choisie', () => {
  it('se copie avec sa largeur, et se recolle à l’identique', () => {
    let ed = avecImage()
    prendre(ed, 1)
    const d = presser(ed, 'copy')
    expect(d['text/html']).toContain('data-largeur="0.5"')
    ed.destroy()
    ed = page()
    prendre(ed, 1, 2, 3)
    presser(ed, 'paste', d)
    expect(lire(ed)).toEqual(['heading2:Titre', 'image@0.5:', 'paragraph:fin'])
    expect(choisis(ed)).toEqual([1])
  })

  it('se coupe', () => {
    const ed = avecImage()
    prendre(ed, 1)
    expect(presser(ed, 'cut')[MIME_NOTAK]).toContain('"largeur":0.5')
    expect(lire(ed)).toEqual(['paragraph:a', 'paragraph:z'])
  })

  it('laisse sa place à ce qu’on colle', () => {
    const d = puces()
    let ed = avecImage()
    prendre(ed, 1)
    presser(ed, 'paste', d)
    expect(lire(ed)).toEqual(['paragraph:a', 'puce:x', 'puce>1:y', 'paragraph:z'])
    ed.destroy()
    ed = avecImage()
    prendre(ed, 1)
    presser(ed, 'paste', texte('un mot'))
    expect(lire(ed)).toEqual(['paragraph:a', 'paragraph:un mot', 'paragraph:z'])
    expect(choisis(ed)).toEqual([1])
  })

  it('permet ⌘C et ⌘X, que WebKit refuse sans texte sélectionné ; dans le texte, il décide seul', () => {
    const ed = avecImage()
    const demander = (type: string) => !ed.view.dom.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }))
    expect([demander('beforecopy'), demander('beforecut')]).toEqual([false, false])
    prendre(ed, 1)
    expect([demander('beforecopy'), demander('beforecut')]).toEqual([true, true])
  })
})

describe('coller dans le texte', () => {
  it('tout le texte d’un titre choisi, puis des blocs : le titre ne reste pas vide au-dessus', () => {
    const d = puces()
    const ed = page()
    ed.view.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.state.doc, 1, 6)))
    presser(ed, 'paste', d)
    expect(lire(ed).slice(0, 3)).toEqual(['puce:x', 'puce>1:y', 'paragraph:un'])
  })

  it('un mot copié dans un titre se colle dans la phrase, pas en titre dessous', () => {
    const ed = page()
    ed.view.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.state.doc, 1, 4)))
    const { dom, text } = ed.view.serializeForClipboard(ed.state.selection.content())
    ed.view.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.state.doc, 9)))
    presser(ed, 'paste', { 'text/html': dom.innerHTML, 'text/plain': text })
    expect(lire(ed)).toEqual(['heading2:Titre', 'paragraph:uTitn', 'paragraph:deux', 'paragraph:trois', 'paragraph:fin'])
  })
})
