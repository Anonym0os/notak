import { type ClipboardEvent as CollerReact, type CSSProperties, type KeyboardEvent as ToucheReact, type Ref, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import { t } from '../../../langue'
import { CHEMIN_RESSOURCES_PDF } from './ressources'
import type { Passage, Segment, StyleTexte } from './correction/passages'
import { ALPHABETS, fichierDuRepli, repliDe } from './correction/polices'

/**
 * Le texte d'un passage, qu'on écrit sur la page même : à sa place, dans la police que pdf.js a chargée pour lui (celle
 * de secours pour les lettres qu'elle n'a pas), à sa taille et à sa couleur. Ce n'est qu'une saisie : la page corrigée,
 * elle, est réécrite par le moteur dès qu'on enregistre.
 */

const chargees = new Set<string>()
/** La police de secours d'un style, donnée au navigateur une seule fois. Rend ses noms de famille. */
function famillesDeSecours(style: StyleTexte): string[] {
  const repli = repliDe(style.police)
  return ALPHABETS.map((alphabet) => {
    const fichier = fichierDuRepli(repli, alphabet)
    const famille = `notak-${fichier.replace(/\.woff$/, '')}`
    if (!chargees.has(famille) && typeof FontFace !== 'undefined') {
      chargees.add(famille)
      const police = new FontFace(famille, `url("${new URL(`${CHEMIN_RESSOURCES_PDF}polices/${fichier}`, document.baseURI).href}")`)
      document.fonts.add(police)
      // Hors ligne, la police du système écrit la saisie ; on redemandera à la prochaine.
      police.load().catch(() => chargees.delete(famille))
    }
    return famille
  })
}

let mesureur: CanvasRenderingContext2D | null | undefined
/** L'espace entre deux mots que donne la police au navigateur, en fraction de la taille. */
function espaceDe(familles: string): number | null {
  if (mesureur === undefined) mesureur = document.createElement('canvas').getContext('2d')
  if (!mesureur) return null
  mesureur.font = `100px ${familles}`
  return mesureur.measureText(' ').width / 100
}

/** Ce que le navigateur montre d'un style, à cette échelle. */
function styleCss(style: StyleTexte, echelle: number): CSSProperties {
  const generique = style.police.genre === 'fixe' ? 'monospace' : style.police.genre === 'serif' ? 'serif' : 'sans-serif'
  const familles = [...(style.police.type3 || !style.police.id ? [] : [style.police.id]), ...famillesDeSecours(style)]
  const fontFamily = `${familles.map((f) => `"${f}"`).join(', ')}, ${generique}`
  // Le PDF écarte ses mots à sa façon : la saisie coupe ses lignes aux mêmes endroits en prenant la même espace.
  const espace = style.blanc === undefined ? null : espaceDe(fontFamily)
  return {
    fontFamily,
    wordSpacing: `calc(${espace === null ? 0 : (style.blanc! - espace).toFixed(4)}em + var(--notak-pdf-jeu, 0em))`,
    fontSize: style.taille * echelle,
    color: style.couleur,
    letterSpacing: `${style.approche}em`,
    ...(style.hausse ? { position: 'relative', top: `${-style.hausse}em` } : {}),
  }
}

/** Un style posé sur un élément, à la main. */
const habiller = (el: HTMLElement, style: CSSProperties) => Object.assign(el.style, Object.fromEntries(Object.entries(style).map(([k, v]) => [k, typeof v === 'number' ? `${v}px` : v])))

/** Les morceaux d'un texte, chacun dans son `span`. */
const morceaux = (segments: readonly Segment[]) =>
  segments.map((s) => {
    const span = document.createElement('span')
    span.dataset.style = String(s.style)
    span.textContent = s.texte
    return span
  })

/** Ce qu'on essaie d'ajouter à l'espace des mots, en fraction de la taille : le moins possible d'abord. */
const JEUX = [0, -0.01, 0.01, -0.02, 0.02, -0.03, 0.03, -0.04, -0.05, -0.06, -0.07, -0.08]

/**
 * Le navigateur compte ses lettres à sa façon (son crénage, ses arrondis) : une ligne pleine passerait un mot à la
 * suivante dès qu'on ouvre l'éditeur, sans que rien n'ait changé. Le texte d'origine, posé à part, dit de combien serrer
 * ou écarter les mots pour que ses lignes se coupent là où le PDF les a coupées.
 */
function jeuDe(champ: HTMLElement, passage: Passage, echelle: number): number {
  const copie = champ.cloneNode(false) as HTMLElement
  copie.removeAttribute('contenteditable')
  copie.style.visibility = 'hidden'
  const spans = morceaux(passage.segments)
  for (const span of spans) habiller(span, styleCss(passage.styles[Number(span.dataset.style)] ?? passage.styles[0]!, echelle))
  copie.append(...spans)
  champ.parentElement!.append(copie)
  const plage = document.createRange()
  /** Le haut de la lettre à ce rang du texte. */
  const hautDe = (rang: number): number | null => {
    let reste = rang
    for (const span of spans) {
      const n = span.firstChild as Text | null
      if (n && reste < n.length) {
        plage.setStart(n, reste)
        plage.setEnd(n, reste + 1)
        return plage.getBoundingClientRect().bottom
      }
      reste -= n?.length ?? 0
    }
    return null
  }
  const seuil = 0.4 * passage.interligne * echelle
  let meilleur = 0
  let justes = -1
  for (const jeu of JEUX) {
    copie.style.setProperty('--notak-pdf-jeu', `${jeu}em`)
    let bonnes = 0
    let premiere = hautDe(0) ?? 0
    for (const debut of passage.debuts) {
      const [avant, ici] = [hautDe(passage.texte.slice(0, debut).trimEnd().length - 1), hautDe(debut)]
      if (avant !== null && ici !== null && ici - avant > seuil && avant - premiere < seuil) bonnes++
      premiere = ici ?? premiere
    }
    if (bonnes > justes) [meilleur, justes] = [jeu, bonnes]
    if (bonnes === passage.debuts.length) break
  }
  copie.remove()
  return meilleur
}

/** Le texte écrit dans l'éditeur, chaque morceau dans le style de son `span` ; un retour du navigateur est un « \n ». */
export function lireEditeur(racine: HTMLElement): Segment[] {
  const sortie: Segment[] = []
  const ajouter = (texte: string, style: number) => {
    const dernier = sortie[sortie.length - 1]
    if (dernier && dernier.style === style) dernier.texte += texte
    else if (texte) sortie.push({ texte, style })
  }
  const visiter = (noeud: Node, style: number) => {
    for (const n of noeud.childNodes) {
      if (n.nodeType === 3) ajouter((n.textContent ?? '').replace(/\r\n?/g, '\n'), style)
      else if (n instanceof HTMLElement) {
        const sien = n.dataset.style === undefined ? style : Number(n.dataset.style) || 0
        if (n.tagName === 'BR') ajouter('\n', style)
        else {
          // Un bloc que le navigateur a ouvert de lui-même commence une ligne.
          if ((n.tagName === 'DIV' || n.tagName === 'P') && sortie.length > 0 && !sortie[sortie.length - 1]!.texte.endsWith('\n')) ajouter('\n', sien)
          visiter(n, sien)
        }
      }
    }
  }
  visiter(racine, 0)
  // Le navigateur garde un retour en trop après la dernière ligne, pour y poser le curseur ; une espace en bout de texte
  // ne se voit pas, et n'est pas une correction.
  for (let s = sortie.at(-1); s; s = sortie.at(-1)) {
    s.texte = s.texte.trimEnd()
    if (s.texte !== '') break
    sortie.pop()
  }
  return sortie.filter((s) => s.texte !== '')
}

/** Écrit du texte simple au curseur, ses retours à la ligne compris. */
function inserer(texte: string) {
  texte
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .forEach((ligne, i) => {
      if (i > 0) document.execCommand('insertLineBreak')
      if (ligne) document.execCommand('insertText', false, ligne)
    })
}

/** Le curseur là où l'on a cliqué, ou à la fin du texte. */
function poserCurseur(champ: HTMLElement, point?: { x: number; y: number }) {
  const doc = document as Document & {
    caretPositionFromPoint?(x: number, y: number): { offsetNode: Node; offset: number } | null
    caretRangeFromPoint?(x: number, y: number): Range | null
  }
  const choix = window.getSelection()
  if (!choix) return
  const p = point && doc.caretPositionFromPoint?.(point.x, point.y)
  const vise = point && (p ? { noeud: p.offsetNode, ou: p.offset } : ((r) => r && { noeud: r.startContainer, ou: r.startOffset })(doc.caretRangeFromPoint?.(point.x, point.y)))
  const plage = document.createRange()
  if (vise && champ.contains(vise.noeud)) {
    plage.setStart(vise.noeud, vise.ou)
    plage.collapse(true)
  } else {
    plage.selectNodeContents(champ)
    plage.collapse(false)
  }
  choix.removeAllRanges()
  choix.addRange(plage)
}

export interface PriseEditeur {
  lire(): Segment[]
  champ: HTMLElement | null
}

export function EditeurPassage({
  passage,
  segments,
  echelle,
  page,
  enPlace,
  opaque,
  lectureSeule,
  point,
  prise,
  change,
  enregistrer,
  abandonner,
  quitter,
}: {
  passage: Passage
  /** Le texte de départ : l'éditeur le montre une fois, puis il est à qui écrit. */
  segments: readonly Segment[]
  /** Pixels d'écran par point du PDF. */
  echelle: number
  page: number
  /** Sur la page, à la place du texte ; sinon dans une feuille, à une taille qui se lit. */
  enPlace: boolean
  /** L'ancien texte se voit encore dessous : un fond le couvre. */
  opaque: string | null
  /** Le texte qu'on vient d'enregistrer, le temps que la page se redessine. */
  lectureSeule?: boolean
  point?: { x: number; y: number } | undefined
  prise?: Ref<PriseEditeur>
  change?(): void
  enregistrer?(): void
  abandonner?(): void
  /** Le focus est parti ailleurs dans la page. */
  quitter?(vers: Element): void
}) {
  const champ = useRef<HTMLDivElement>(null)
  const mire = useRef<HTMLSpanElement>(null)
  /** De combien la première ligne de base est sous le haut du champ : elle dépend de la police. `null` : pas mesurée. */
  const [descente, setDescente] = useState<number | null>(null)
  const depart = useRef(segments)
  const curseurPose = useRef(false)
  const em = passage.styles[0]!.taille
  useImperativeHandle(prise, () => ({ lire: () => (champ.current ? lireEditeur(champ.current) : []), champ: champ.current }), [])

  // Le texte est posé à la main : React ne doit pas le reprendre pendant qu'on écrit.
  useLayoutEffect(() => {
    champ.current?.replaceChildren(...morceaux(depart.current))
    curseurPose.current = false
  }, [])
  // Les styles, eux, suivent le zoom.
  useLayoutEffect(() => {
    for (const span of champ.current?.querySelectorAll<HTMLElement>('span[data-style]') ?? []) {
      const s = passage.styles[Number(span.dataset.style) || 0]
      if (s && enPlace) habiller(span, styleCss(s, echelle))
    }
  }, [passage, echelle, enPlace])
  useLayoutEffect(() => {
    if (!enPlace) return
    let vivant = true
    const mesurer = () => {
      const m = mire.current
      const c = champ.current
      if (!vivant || !m || !c) return
      setDescente(m.getBoundingClientRect().bottom - m.parentElement!.getBoundingClientRect().top)
      if (passage.debuts.length > 0) c.style.setProperty('--notak-pdf-jeu', `${jeuDe(c, passage, echelle)}em`)
    }
    mesurer()
    void document.fonts?.ready.then(mesurer)
    return () => {
      vivant = false
    }
  }, [passage, echelle, enPlace])

  // Le curseur va où l'on a cliqué, une fois le champ à sa place : avant, la première ligne tomberait à côté du point.
  useLayoutEffect(() => {
    const c = champ.current
    if (!c || lectureSeule || curseurPose.current || (enPlace && descente === null)) return
    curseurPose.current = true
    c.focus({ preventScroll: enPlace })
    poserCurseur(c, enPlace ? point : undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [descente])

  const touche = (e: ToucheReact) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      abandonner?.()
    } else if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      if (e.metaKey || e.ctrlKey) enregistrer?.()
      else {
        document.execCommand('insertLineBreak')
        change?.()
      }
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault()
      e.stopPropagation()
      enregistrer?.()
    }
  }
  const coller = (e: CollerReact) => {
    e.preventDefault()
    inserer(e.clipboardData.getData('text/plain'))
    change?.()
  }

  const base = styleCss(passage.styles[0]!, echelle)
  const aligne = passage.alignement === 'justifie' ? 'justify' : passage.alignement === 'centre' ? 'center' : passage.alignement === 'droite' ? 'right' : 'left'
  const place: CSSProperties | undefined = enPlace
    ? {
        ...base,
        left: passage.x * echelle,
        top: passage.base * echelle - (descente ?? 0),
        width: (passage.largeur + 0.06 * em) * echelle,
        minHeight: passage.interligne * echelle,
        lineHeight: `${passage.interligne * echelle}px`,
        textIndent: passage.retrait * echelle,
        textAlign: aligne,
        ...(opaque ? { background: opaque, boxShadow: `0 0 0 ${0.2 * em * echelle}px ${opaque}` } : {}),
      }
    : undefined

  return (
    <>
      {enPlace && (
        <div className="notak-pdf-correction-mire" aria-hidden="true" style={{ ...base, lineHeight: `${passage.interligne * echelle}px` }}>
          <span ref={mire} />x
        </div>
      )}
      <div
        ref={champ}
        className={enPlace ? 'notak-pdf-correction-champ' : 'notak-champ notak-pdf-correction-champ-feuille'}
        contentEditable={!lectureSeule}
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={t('pdf.corriger.champ', { n: page })}
        aria-hidden={lectureSeule || undefined}
        spellCheck
        data-fantome={lectureSeule || undefined}
        style={place}
        onInput={change}
        onKeyDown={touche}
        onPaste={coller}
        onDrop={(e) => e.preventDefault()}
        onBeforeInput={(e) => {
          // Ni gras ni italique au clavier : la correction garde le style du texte.
          if ((e.nativeEvent as InputEvent).inputType?.startsWith('format')) e.preventDefault()
        }}
        onBlur={(e) => {
          if (e.relatedTarget instanceof Element) quitter?.(e.relatedTarget)
        }}
      />
    </>
  )
}
