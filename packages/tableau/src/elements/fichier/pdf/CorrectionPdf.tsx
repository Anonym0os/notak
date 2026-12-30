import { type KeyboardEvent as ToucheReact, type ReactNode, type SyntheticEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { CorrectionPage, Element as ElementToile, Fichier } from '../../../coeur/tableau'
import { annoncer } from '../../../avis'
import { Bouton, FeuilleBas, enFeuille } from '../../../communs'
import { auDoigt } from '../../../doigt'
import { Icone, ico } from '../../../icones'
import { t } from '../../../langue'
import { AUTEUR_INCONNU, dateLisible } from '../../commentaire/fil'
import type { ContexteToile } from '../../types'
import type { MoteurPdf } from './PagePdf'
import type { EtatEcriture } from './correction/ecrire'
import type { PagePassages, Refus } from './correction/moteur'
import type { Passage, Segment } from './correction/passages'
import { cadreDe, segmentsDe, texteEtStyles } from './correction/texte'
import { peutDessiner } from './DessinPdf'
import { EditeurPassage, type PriseEditeur } from './EditeurPassage'
import { useAtelier, usePagesCorrigees, versionDe } from './atelier'
import { type CorrectionLue, abreger, cleDuPassage, correctionDuPassage, correctionsLues, ecarts, enClair, parCle, poserCorrection } from './corrections'
import type { TaillePage } from './mise'

const garder = (e: SyntheticEvent) => e.stopPropagation()
/** Le temps sans frappe avant de dire ce que le texte écrit a de particulier. */
const APAISEMENT_MS = 180
/** Une page qui ne se redessine pas ne garde pas pour autant le texte qu'on y a posé. */
const FANTOME_MAX_MS = 6000

interface Saisie {
  page: number
  passage: Passage
  cadre: CorrectionPage['cadre']
  cle: string
  /** Le texte à l'ouverture de l'éditeur. */
  depart: Segment[]
  point?: { x: number; y: number }
  feuille: boolean
  /** Le fond de la page sous le passage, le temps que son ancien texte s'en aille. */
  fond: string
}

interface Pas {
  cle: string
  avant: CorrectionPage | null
  apres: CorrectionPage | null
}

/** L'air laissé entre le texte qu'on écrit et ce qui le borde à l'écran. */
const AIR_PX = 14

/** De combien faire monter la page pour voir tout le champ, ou au moins la ligne du curseur quand il est trop haut. */
export function aMonter(champ: { top: number; bottom: number }, ligne: { top: number; bottom: number } | null, vue: { haut: number; bas: number }): number {
  const entier = Math.min(champ.bottom - vue.bas, champ.top - vue.haut)
  return Math.max(0, entier, ligne ? ligne.bottom - vue.bas : 0)
}

/** La ligne où l'on écrit, à l'écran. */
function ligneDuCurseur(champ: HTMLElement): DOMRect | null {
  const choix = window.getSelection()
  if (!choix || choix.rangeCount === 0 || !champ.contains(choix.anchorNode)) return null
  return choix.getRangeAt(0).getClientRects?.()[0] ?? null
}

const memeTexte = (a: readonly Segment[], b: readonly Segment[]) => JSON.stringify(texteEtStyles(a)) === JSON.stringify(texteEtStyles(b))

/** La couleur de la page au bord d'un passage : le fond de l'éditeur, tant que l'ancien texte est encore dessous. */
function fondSous(calque: Element | null, passage: Passage, taille: TaillePage): string {
  const toile = calque?.closest('.notak-pdf-page')?.querySelector<HTMLCanvasElement>('.notak-pdf-image > canvas')
  const ctx = toile?.getContext('2d')
  if (!toile || !ctx) return '#fff'
  const k = toile.width / taille.largeur
  const em = passage.styles[0]!.taille
  const x = Math.max(0, Math.round((passage.cadre.x - 0.3 * em) * k))
  const y = Math.max(0, Math.round((passage.cadre.y + 0.5 * passage.cadre.h) * k))
  try {
    const [r, v, b] = ctx.getImageData(Math.min(x, toile.width - 1), Math.min(y, toile.height - 1), 1, 1).data
    return `rgb(${r} ${v} ${b})`
  } catch {
    return '#fff'
  }
}

/** Ce que dit une page dont le texte ne se corrige pas. */
const REFUS: Record<Refus, 'pdf.corriger.protege' | 'pdf.corriger.illisible' | 'pdf.corriger.image'> = {
  protege: 'pdf.corriger.protege',
  illisible: 'pdf.corriger.illisible',
  'sans-texte': 'pdf.corriger.image',
}

/** Ce qu'une correction a de particulier, en phrases. */
function reserves(etat: EtatEcriture | null, decor: boolean): string[] {
  if (!etat) return []
  return [
    ...(etat.depasse ? [t('pdf.corriger.depasse')] : []),
    ...(etat.absentes ? [t('pdf.corriger.absentes', { lettres: [...etat.absentes].join(' ') })] : []),
    ...(etat.remplacees ? [t('pdf.corriger.police', { lettres: [...etat.remplacees].join(' ') })] : []),
    ...(decor ? [t('pdf.corriger.decor')] : []),
  ]
}

/**
 * Corriger le texte d'un PDF sur la page même : « Corriger » (⇧C), puis un clic sur un texte, et on l'écrit à sa place,
 * dans sa police, à sa taille et à sa couleur. Le texte se remet à la ligne dans son bloc, le reste de la page ne bouge
 * pas. Les corrections vivent dans l'élément (`Fichier.corrections`), une par passage : partagées en direct, elles se
 * montrent à tous sur la page ; qui ne peut pas modifier la toile les lit seulement. La liste les donne en clair (page,
 * avant, après) ; « Rétablir » rend à un passage son texte d'origine. Le fichier déposé, lui, ne change pas.
 */
export function useCorrectionPdf({
  element,
  contexte,
  contenu,
  adresse,
  pret,
  visibles,
  montrer,
}: {
  element: ElementToile<Fichier> | undefined
  contexte: ContexteToile | undefined
  contenu: Fichier
  adresse: string
  pret: { pdfjs: MoteurPdf; doc: PDFDocumentProxy } | null
  /** Les pages près de la vue (1 pour la première). */
  visibles: readonly number[]
  montrer(page: number, y: number): void
}) {
  // Corriger est un droit d'écriture, comme dessiner.
  const autorise = peutDessiner(element, contexte)
  const corrections = useMemo(() => correctionsLues(contenu), [contenu])
  const atelier = useAtelier(adresse, pret)
  const [actif, setActif] = useState(false)
  const [liste, setListe] = useState(false)
  const [saisie, setSaisie] = useState<Saisie | null>(null)
  /** Le texte qu'on vient d'enregistrer, montré à sa place jusqu'à ce que la page corrigée soit dessinée. */
  const [fantome, setFantome] = useState<(Omit<Saisie, 'depart' | 'point'> & { segments: Segment[] }) | null>(null)
  const [jauge, setJauge] = useState<{ etat: EtatEcriture | null; change: boolean }>({ etat: null, change: false })
  const [passe, setPasse] = useState<Pas[]>([])
  const [futur, setFutur] = useState<Pas[]>([])
  const [courante, setCourante] = useState<string | null>(null)
  const [lues, setLues] = useState<ReadonlyMap<number, PagePassages | 'echec' | Refus>>(new Map())
  const editeur = useRef<PriseEditeur>(null)

  // La page où l'on écrit se montre sans le passage : l'éditeur en tient la place.
  const provisoire = useMemo(
    () => (saisie && !saisie.feuille ? { page: saisie.page, cle: saisie.cle, correction: { page: saisie.page, cadre: saisie.cadre, avant: saisie.passage.texte, apres: '' } } : null),
    [saisie],
  )
  const pages = usePagesCorrigees(atelier, corrections, visibles, provisoire)
  /** Le document que montre l'image de chaque page, une fois dessinée. */
  const [posees, setPosees] = useState<ReadonlyMap<number, PDFDocumentProxy>>(new Map())
  const posee = useCallback((page: number, doc: PDFDocumentProxy) => setPosees((m) => (m.get(page) === doc ? m : new Map(m).set(page, doc))), [])
  const montree = (page: number, version: string): boolean => {
    const d = pret && pages.docDe(page, pret.doc)
    return !!d && d.version === version && posees.get(page) === d.doc
  }

  const actuel = (): Fichier => (contexte?.magasin.lire().elements.find((e) => e.id === element?.id)?.contenu as Fichier | undefined) ?? contenu
  const ecrire = (cle: string, correction: CorrectionPage | null): boolean => {
    if (!element || !contexte || !autorise) return false
    const avant = actuel()
    const apres = poserCorrection(avant, cle, correction)
    if (apres === avant) return false
    contexte.magasin.faire([{ type: 'contenu', id: element.id, avant, apres }])
    return true
  }
  const poser = (cle: string, correction: CorrectionPage | null) => {
    const avant = parCle(correctionsLues(actuel()))[cle] ?? null
    if (!ecrire(cle, correction)) return
    setPasse((p) => [...p.slice(-99), { cle, avant, apres: correction }])
    setFutur([])
  }
  const annuler = () => {
    const pas = passe.at(-1)
    if (!pas) return
    ecrire(pas.cle, pas.avant)
    setPasse(passe.slice(0, -1))
    setFutur([...futur, pas])
  }
  const retablir = () => {
    const pas = futur.at(-1)
    if (!pas) return
    ecrire(pas.cle, pas.apres)
    setFutur(futur.slice(0, -1))
    setPasse([...passe, pas])
  }

  // En mode Corriger, les passages des pages montrées se lisent, une fois chacune.
  const vues = visibles.join(',')
  const luesDe = useRef<typeof atelier>(null)
  useEffect(() => {
    if (!actif || !atelier) return
    let vivant = true
    // Un autre document (le PDF rechargé) : ce qu'on a lu du précédent ne vaut plus.
    const neuf = luesDe.current !== atelier
    luesDe.current = atelier
    if (neuf) setLues(new Map())
    for (const page of visibles) {
      const deja = neuf ? undefined : lues.get(page)
      if (deja && deja !== 'echec') continue
      atelier.passages(page).then(
        (p) => vivant && setLues((m) => new Map(m).set(page, p)),
        (e: unknown) => vivant && setLues((m) => new Map(m).set(page, ((e as { refus?: Refus } | null)?.refus ?? 'echec') as Refus | 'echec')),
      )
    }
    return () => {
      vivant = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actif, atelier, vues])

  /** Ferme l'éditeur ; `garde` : ce qu'il contient devient la correction du passage. */
  const conclure = (garde: boolean) => {
    const s = saisie
    if (!s) return
    const segments = (garde && editeur.current?.lire()) || null
    let montres = s.depart
    if (segments && !memeTexte(segments, s.depart)) {
      montres = segments
      const { apres, styles } = texteEtStyles(segments)
      const { id, nom } = contexte?.services.presence?.moi?.() ?? AUTEUR_INCONNU
      const origine = memeTexte(segments, s.passage.segments)
      poser(s.cle, origine ? null : { page: s.page, cadre: s.cadre, avant: s.passage.texte, apres: apres.trim() ? apres : '', ...(styles ? { styles } : {}), par: { id, nom }, date: Date.now() })
    }
    const { depart: _, point: __, ...place } = s
    if (!s.feuille) setFantome({ ...place, segments: montres })
    setSaisie(null)
    setJauge({ etat: null, change: false })
  }
  const conclure_ = useRef(conclure)
  conclure_.current = conclure

  // Le texte posé s'efface quand la page dessinée le porte.
  const fini = !!fantome && montree(fantome.page, pages.versionDe(fantome.page))
  useEffect(() => {
    if (!fantome) return
    if (fini) return setFantome(null)
    const minuterie = setTimeout(() => setFantome(null), FANTOME_MAX_MS)
    return () => clearTimeout(minuterie)
  }, [fantome, fini])

  // Un appui ailleurs que dans l'éditeur ou sa barre enregistre ce qu'on vient d'écrire.
  const enSaisie = !!saisie && !saisie.feuille
  const appui = useRef<Event | null>(null)
  useEffect(() => {
    if (!enSaisie) return
    const dehors = (e: PointerEvent) => {
      if (!(e.target instanceof Element) || e.target.closest('.notak-pdf-correction-champ, .notak-pdf-correction-barre')) return
      appui.current = e
      conclure_.current(true)
    }
    window.addEventListener('pointerdown', dehors, true)
    return () => window.removeEventListener('pointerdown', dehors, true)
  }, [enSaisie])
  // La visionneuse qui se ferme en pleine saisie garde ce qui est écrit, comme le dessin. Avant que l'éditeur ne parte.
  useLayoutEffect(() => () => conclure_.current(true), [])

  // Le texte qu'on écrit reste au-dessus de la barre du mode, que le clavier à l'écran remonte.
  const pied = useRef<HTMLDivElement>(null)
  const degager = () => {
    const champ = editeur.current?.champ
    const vue = champ?.closest('.notak-pdf-defile')
    if (!champ || !vue || !pied.current) return
    const haut = Math.max(vue.getBoundingClientRect().top, window.visualViewport?.offsetTop ?? 0) + AIR_PX
    vue.scrollTop += aMonter(champ.getBoundingClientRect(), ligneDuCurseur(champ), { haut, bas: pied.current.getBoundingClientRect().top - AIR_PX })
  }
  useEffect(() => {
    if (!enSaisie) return
    let retard: ReturnType<typeof setTimeout>
    // Le clavier monte en une fraction de seconde, et Safari déplace la page de son côté : on regarde une fois le calme revenu.
    const bientot = () => {
      clearTimeout(retard)
      retard = setTimeout(degager, 120)
    }
    bientot()
    const racine = new MutationObserver(bientot)
    racine.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'data-clavier'] })
    window.visualViewport?.addEventListener('resize', bientot)
    return () => {
      clearTimeout(retard)
      racine.disconnect()
      window.visualViewport?.removeEventListener('resize', bientot)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enSaisie, saisie?.cle])

  const minuterie = useRef<ReturnType<typeof setTimeout>>(undefined)
  const jauger = () => {
    if (enSaisie) degager()
    clearTimeout(minuterie.current)
    minuterie.current = setTimeout(() => {
      const segments = editeur.current?.lire()
      if (!saisie || !segments || !atelier) return
      const change = !memeTexte(segments, saisie.passage.segments)
      atelier.jauger(saisie.page, saisie.passage, segments).then(
        (etat) => setJauge((j) => (editeur.current ? { etat, change } : j)),
        () => {},
      )
    }, APAISEMENT_MS)
  }
  useEffect(() => {
    if (saisie) jauger()
    return () => clearTimeout(minuterie.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saisie])

  const ouvrir = (page: number, passage: Passage, taille: TaillePage, hote: Element, point?: { x: number; y: number }) => {
    const cadre = cadreDe(passage, taille)
    const deja = correctionDuPassage(corrections, page, cadre)
    setFantome(null)
    setCourante(deja?.cle ?? null)
    setSaisie({
      page,
      passage,
      cadre: deja?.cadre ?? cadre,
      cle: deja?.cle ?? cleDuPassage(page, cadre),
      depart: deja ? segmentsDe(deja, passage.styles.length) : passage.segments,
      ...(point ? { point } : {}),
      feuille: enFeuille(),
      fond: fondSous(hote, passage, taille),
    })
  }

  const quitter = () => {
    conclure(true)
    setActif(false)
    setPasse([])
    setFutur([])
  }
  const basculer = () => {
    if (!autorise) return
    if (actif) quitter()
    else setActif(true)
  }

  /** Ce que le mode Corriger pose sur une page (1 pour la première) : ses passages à cliquer, et l'éditeur ouvert. */
  const calque = (page: number, taille: TaillePage, echelle: number): ReactNode => {
    const p = lues.get(page)
    const lue = p && typeof p === 'object' ? p : null
    const refus = typeof p === 'string' ? p : lue?.refus
    const ici = saisie?.page === page && !saisie.feuille ? saisie : null
    const reste = fantome?.page === page && !fini ? fantome : null
    if (!actif && !ici && !reste) return null
    const etats = pages.etatsDe(page)
    return (
      <div className="notak-pdf-corrections" onPointerDown={actif ? garder : undefined}>
        {actif &&
          lue?.passages.map((passage) => {
            if (ici?.passage === passage || reste?.passage === passage) return null
            const faite = correctionDuPassage(corrections, page, cadreDe(passage, taille))
            const etat = faite && etats.get(faite.cle)
            // Corrigé, le texte peut s'être allongé des deux côtés, ou avoir perdu des lignes : son contour le suit.
            const c = etat?.cadre ?? passage.cadre
            return (
              <button
                key={`${passage.cadre.x}:${passage.cadre.y}`}
                type="button"
                className="notak-pdf-passage"
                data-corrige={faite ? '' : undefined}
                data-depasse={etat?.depasse || undefined}
                data-courante={(faite && faite.cle === courante) || undefined}
                aria-label={t('pdf.corriger.passage', { texte: (faite?.apres || passage.texte).replace(/\s+/g, ' ').slice(0, 120) })}
                title={etat?.depasse ? t('pdf.corriger.depasse') : undefined}
                style={{ left: c.x * echelle - 4, top: c.y * echelle - 2, width: c.l * echelle + 8, height: c.h * echelle + 4 }}
                onClick={(e) => ouvrir(page, passage, taille, e.currentTarget, e.detail > 0 ? { x: e.clientX, y: e.clientY } : undefined)}
              />
            )
          })}
        {actif && refus && (
          <p className="notak-pdf-corrections-refus" role="status">
            {t(refus === 'echec' ? 'pdf.corriger.echec' : REFUS[refus])}
          </p>
        )}
        {reste && <EditeurPassage key={`f-${reste.cle}`} passage={reste.passage} segments={reste.segments} echelle={echelle} page={page} enPlace opaque={null} lectureSeule />}
        {ici && (
          <EditeurPassage
            key={ici.cle}
            prise={editeur}
            passage={ici.passage}
            segments={ici.depart}
            echelle={echelle}
            page={page}
            enPlace
            opaque={provisoire && montree(page, versionDe({ ...parCle(corrections, page), [provisoire.cle]: provisoire.correction })) ? null : ici.fond}
            point={ici.point}
            change={jauger}
            enregistrer={() => conclure(true)}
            abandonner={() => conclure(false)}
            quitter={(vers) => {
              if (!vers.closest('.notak-pdf-correction-barre')) conclure(true)
            }}
          />
        )}
      </div>
    )
  }

  const rendreLOriginal = () => {
    const s = saisie
    if (!s) return
    if (parCle(corrections)[s.cle]) poser(s.cle, null)
    if (!s.feuille) {
      const { depart: _, point: __, ...place } = s
      setFantome({ ...place, segments: s.passage.segments })
    }
    setSaisie(null)
    setJauge({ etat: null, change: false })
  }
  const aDire = saisie ? reserves(jauge.etat, jauge.change && saisie.passage.decor) : []
  // Ce que la barre a de plus à dire la fait monter : la ligne qu'on écrit monte avec elle.
  const combien = aDire.length
  useLayoutEffect(() => {
    if (enSaisie && combien > 0) degager()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [combien, enSaisie])
  const dites = aDire.length > 0 && (
    <ul className="notak-pdf-correction-reserves" role="status">
      {aDire.map((r) => (
        <li key={r}>
          <Icone nom="attention" taille={14} /> {r}
        </li>
      ))}
    </ul>
  )
  const boutonsSaisie = saisie && !saisie.feuille && (
    <>
      <button type="button" className="notak-croquis-texte" title={t('pdf.corriger.retablir.titre')} disabled={!jauge.change && !parCle(corrections)[saisie.cle]} onClick={rendreLOriginal}>
        {t('pdf.corriger.retablir')}
      </button>
      <span className="notak-croquis-espace" />
      <button type="button" className="notak-croquis-texte" title="Esc" onClick={() => conclure(false)}>
        {t('commun.annuler')}
      </button>
      <button type="button" className="notak-croquis-texte notak-croquis-enregistrer" title="⌘↵" onClick={() => conclure(true)}>
        {t('croquis.enregistrer')}
      </button>
    </>
  )
  const enLecture = actif && visibles.some((p) => !lues.has(p)) && lues.size === 0

  const barre = actif && (
    <>
      <div ref={pied} className="notak-pdf-correction-barre" onPointerDown={(e) => e.preventDefault()}>
        {!saisie?.feuille && dites}
        <div className="notak-croquis-barre notak-annotation-barre notak-pdf-barre-dessin" role="toolbar" aria-label={t('pdf.corriger.barre')}>
          {boutonsSaisie || (
            <>
              <span className="notak-pdf-correction-consigne" role="status">
                {t(enLecture ? 'pdf.corriger.lecture' : auDoigt() ? 'pdf.corriger.consigneDoigt' : 'pdf.corriger.consigne')}
              </span>
              <span className="notak-croquis-sep" role="separator" />
              <button type="button" title={`${t('espace.annuler')} (⌘Z)`} aria-label={t('espace.annuler')} disabled={passe.length === 0} onClick={annuler}>
                {ico('annuler')}
              </button>
              <button type="button" title={`${t('espace.retablir')} (⌘⇧Z)`} aria-label={t('espace.retablir')} disabled={futur.length === 0} onClick={retablir}>
                {ico('retablir')}
              </button>
              <button type="button" className="notak-croquis-texte notak-croquis-enregistrer" title="Esc" onClick={quitter}>
                {t('pdf.corriger.terminer')}
              </button>
            </>
          )}
        </div>
      </div>
      {saisie?.feuille && (
        <FeuilleBas
          titre={t('pdf.corriger.feuille', { n: saisie.page })}
          className="notak-pdf-correction-feuille"
          fermer={() => conclure(false)}
          // Un toucher à côté garde ce qui est écrit : seul « Annuler » le jette.
          surVoile={() => conclure(true)}
          pied={
            <div className="notak-pdf-correction-pied">
              <Bouton variante="second" taille="g" onClick={() => conclure(false)}>
                {t('commun.annuler')}
              </Bouton>
              <Bouton variante="principal" taille="g" onClick={() => conclure(true)}>
                {t('croquis.enregistrer')}
              </Bouton>
            </div>
          }
        >
          <EditeurPassage
            key={saisie.cle}
            prise={editeur}
            passage={saisie.passage}
            segments={saisie.depart}
            echelle={1}
            page={saisie.page}
            enPlace={false}
            opaque={null}
            change={jauger}
            enregistrer={() => conclure(true)}
            abandonner={() => conclure(false)}
          />
          {dites}
          {jauge.change && (
            <div className="notak-pdf-correction-origine">
              <p>{`${t('pdf.corrections.avant')} ${saisie.passage.texte}`}</p>
              <Bouton taille="p" onClick={rendreLOriginal}>
                {t('pdf.corriger.retablir')}
              </Bouton>
            </div>
          )}
        </FeuilleBas>
      )}
    </>
  )

  /** Les touches du mode : rend vrai si la touche est prise. */
  const clavier = (e: ToucheReact): boolean => {
    if (!actif) return false
    const cmd = e.metaKey || e.ctrlKey
    const pris = (f: () => void) => {
      e.preventDefault()
      f()
      return true
    }
    if (cmd && e.key.toLowerCase() === 'z') return pris(e.shiftKey ? retablir : annuler)
    if (e.key === 'Escape') return pris(quitter)
    return false
  }

  const copier = async () => {
    const mots = { page: (n: number) => t('pdf.pageN', { n }), avant: t('pdf.corrections.avant'), apres: t('pdf.corrections.apres'), retire: t('pdf.corrections.retire') }
    const fait = await navigator.clipboard?.writeText(enClair(corrections, mots)).then(
      () => true,
      () => false,
    )
    annoncer({ texte: t(fait ? 'pdf.corrections.copiee' : 'pdf.corrections.copieEchec') })
  }
  const aller = (c: CorrectionLue) => {
    setCourante(c.cle)
    montrer(c.page, c.cadre[1])
  }
  const panneau = liste && (
    <aside className="notak-pdf-fils notak-pdf-liste-corrections" aria-label={t('pdf.corrections.titre')} onPointerDown={garder}>
      <div className="notak-pdf-fils-tete">
        <span className="notak-pdf-fils-titre">
          {t('pdf.corrections')} <span className="notak-pdf-fils-compte">{corrections.length}</span>
        </span>
        <button type="button" className="notak-pdf-fils-bouton" aria-label={t('pdf.corrections.copier')} title={t('pdf.corrections.copier')} disabled={corrections.length === 0} onClick={() => void copier()}>
          <Icone nom="copie" taille={16} />
        </button>
        <button type="button" className="notak-pdf-fils-bouton" aria-label={t('pdf.fils.fermer')} title={t('pdf.fils.fermer')} onClick={() => setListe(false)}>
          <Icone nom="fermer" taille={16} />
        </button>
      </div>
      <div className="notak-pdf-fils-corps">
        {corrections.length === 0 && <p className="notak-pdf-fils-vide">{t('pdf.corrections.aucune')}</p>}
        {corrections.length > 0 && (
          <ol className="notak-pdf-fils-liste">
            {corrections.map((c) => (
              <li key={c.cle} data-correction={c.cle} data-courant={courante === c.cle || undefined}>
                <button type="button" className="notak-pdf-fil" onClick={() => aller(c)}>
                  <span className="notak-pdf-fil-ligne">
                    <span className="notak-pdf-fil-page">{t('pdf.pageN', { n: c.page })}</span>
                    {c.par?.nom && <span className="notak-pdf-fil-auteur">{c.par.nom}</span>}
                    {!!c.date && <span className="notak-pdf-fil-date">{dateLisible(c.date)}</span>}
                  </span>
                  <span className="notak-pdf-correction-ecarts">
                    {abreger(ecarts(c.avant, c.apres)).map((e, i) =>
                      e.genre === 'pareil' ? <span key={i}>{e.texte}</span> : e.genre === 'retire' ? <del key={i}>{e.texte}</del> : <ins key={i}>{e.texte}</ins>,
                    )}
                    {!c.apres.trim() && ` ${t('pdf.corrections.retire')}`}
                  </span>
                  {pages.etatsDe(c.page).get(c.cle)?.depasse && (
                    <span className="notak-pdf-correction-trop">
                      <Icone nom="attention" taille={12} /> {t('pdf.corrections.depasse')}
                    </span>
                  )}
                </button>
                {autorise && (
                  <button type="button" className="notak-pdf-fil-rouvrir" title={t('pdf.corriger.retablir.titre')} onClick={() => poser(c.cle, null)}>
                    {t('pdf.corrections.retablir')}
                  </button>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
    </aside>
  )

  return {
    autorise,
    actif,
    basculer,
    quitter,
    /** Il y a des corrections à lire, ou de quoi en faire. */
    visible: autorise || corrections.length > 0,
    nombre: corrections.length,
    liste,
    basculerListe: () => setListe((l) => !l),
    panneau,
    barre,
    calque,
    clavier,
    posee,
    docDe: pages.docDe,
    /** Les corrections gardées, en texte : ce qui change quand le texte d'une page change. */
    version: useMemo(() => versionDe(parCle(corrections)), [corrections]),
    versionDe: pages.versionDe,
    /** Le texte de cette page tel qu'il est corrigé ; `null` : aucune correction, ou elles n'ont pas pu s'écrire. */
    texteDe: (page: number) => (atelier && pages.versionDe(page) !== '' ? atelier.texte(page, parCle(corrections, page)).catch(() => null) : Promise.resolve(null)),
    /** Le passage de cette page où l'on écrit n'y est pas en ce moment : ce que la recherche y a trouvé ne tombe plus juste. */
    enEcriture: (page: number) => provisoire?.page === page,
    /** Cet appui vient de conclure une saisie : il ne fait rien d'autre. */
    vientDEcrire: (e: Event) => appui.current === e,
    /** Le document corrigé, à télécharger ; `restees` : les corrections qui n'ont pas pu s'écrire. */
    fabriquer: async () => {
      if (!atelier) throw new Error('le PDF n’est pas ouvert')
      return atelier.document(corrections)
    },
  }
}
