import { BullesDecouverte, type CouleurNote, auDoigt, EspaceNotak, type Id, ErreurNotak, type Services, TYPE_NOTAK, lettreDe } from '@notak/tableau'
import { StrictMode, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { adressePour } from '../adresse'
import { estMobile, vibrer } from '../appareil'
import { dansCoque, estBureau } from '../bureau'
import { ouvrirParLePartage, ouvrirSurLOrdinateur } from '../bureau/ailleurs'
import { choisirEmplacement } from '../enregistrer'
import { DialogueAcces } from '../bureau/FormulaireAcces'
import { ouvrirDialogueAcces } from '../bureau/etat'
import { suivreFichiersOuverts } from '../bureau/ouverts'
import { importDejaPropose, lireAncienEspace, noterImportPropose } from '../ancien'
import { PagePartage, PageRapide } from '../Arrivees'
import { Export, type ExportLocal } from '../Export'
import { DialogueExport } from '../DialogueExport'
import { localiser } from '../geocodage'
import { BandeauMiseAJour, BandeauNouvelleVersion, lancerMisesAJour } from '../MiseAJour'
import { importerEspaceLocal } from '../importLocal'
import { Importer } from '../Importer'
import { EcranAttente } from '../PageApp'
import { PlusEntete } from '../PlusEntete'
import { enregistrerServiceWorker } from '../pwa'
import { t, tn } from '../langue'
import { fabriquerCopie, rouvrirCopie } from '../local/copie'
import { choisirCopie, estCopie, nomDeCopie, rangerCopie } from '../local/enregistrement'
import { BandeauRecu } from '../local/BandeauRecu'
import { type EspaceLocal, espaceLocal, exportLocal, rechercherLocalement } from '../local/espace'
import { fichiersLocaux } from '../local/fichiers'
import { PageDiagnostic } from '../ios/PageDiagnostic'
import { Rangement } from '../local/Rangement'
import { noterVu } from '../local/vus'
import { allerA, useChemin } from '../chemin'
import { adresseDuDossier } from '../bibliotheque/modele'
import { type BilanImport, importerFichiers } from '../importation'
import { BibliothequeApp } from '../local/BibliothequeApp'
import { cheminDansLAppareil } from '../local/bibliotheque'
import { initialiserSynchro } from '../local/synchro'
import { BandeauApp } from '../BandeauApp'
import { useBandeau } from '../bandeaux'

/**
 * L'édition locale, celle de notak.app : pas de compte, pas de serveur. Les tableaux vivent dans ce navigateur
 * (IndexedDB), et l'on en garde des copies dans des fichiers `.notak`, où l'on veut. Pour le travail à plusieurs en
 * temps réel, il y a l'édition serveur, à installer chez soi.
 */

function Application() {
  const [el, setEl] = useState<EspaceLocal | null>(null)
  const [echec, setEchec] = useState(false)
  useEffect(() => {
    espaceLocal().then((e) => {
      setEl(e)
      void initialiserSynchro(e)
    }, () => setEchec(true))
  }, [])
  if (echec) {
    return (
      <main className="connexion" data-tauri-drag-region>
        <div className="connexion-carte">
          <h1>Notak</h1>
          <p className="connexion-erreur">{t('local.indisponible')}</p>
        </div>
      </main>
    )
  }
  if (!el) return <EcranAttente />
  // Le partage vers Notak et la note rapide du téléphone, sans la toile.
  if (location.pathname === '/rapide') return <PageRapide espace={el.espace} fichiers={fichiersLocaux} />
  if (location.pathname === '/partage') return <PagePartage espace={el.espace} fichiers={fichiersLocaux} />
  // Ce que sait faire cette webview, ce qu'envoie un stylet : pour cocher la phase 0 de docs/IOS.md, et un signalement.
  if (location.pathname === '/diagnostic') return <PageDiagnostic />
  return <Espace el={el} />
}

function Espace({ el }: { el: EspaceLocal }) {
  const { espace, index } = el
  // `/` est la bibliothèque : la toile d'accueil a son adresse, comme les autres (`/t/<racine>`), comme sur un serveur.
  const [adresse] = useState(() => adressePour(index.racine(), { accueilAPart: true }))
  const [message, setMessage] = useState<string | null>(null)
  /** Le tableau ouvert, pour le bandeau d'une copie reçue (`courant` n'est qu'une ref : rien ne s'en redessine). */
  const [ouvert, setOuvert] = useState<Id>(() => index.racine())
  const minuteur = useRef<ReturnType<typeof setTimeout>>(undefined)
  const dire = useCallback((texte: string) => {
    setMessage(texte)
    clearTimeout(minuteur.current)
    minuteur.current = setTimeout(() => setMessage(null), 4000)
  }, [])
  /** Un échec se dit aussi aux lecteurs d'écran : la pastille qui porte `message` ne s'annonce pas d'elle-même. */
  const [alerte, setAlerte] = useState<{ n: number; texte: string } | null>(null)
  const alerter = useCallback(
    (texte: string) => {
      dire(texte)
      setAlerte((a) => ({ n: (a?.n ?? 0) + 1, texte }))
    },
    [dire],
  )
  useEffect(() => {
    if (!alerte) return
    const fin = setTimeout(() => setAlerte(null), 6000)
    return () => clearTimeout(fin)
  }, [alerte])
  /** Le tableau ouvert, pour y ranger ce qu'on rouvre. */
  const courant = useRef<Id>(index.racine())
  /** Une copie qui finit de se rouvrir après le départ de la page ne va plus nulle part. */
  const monte = useRef(true)
  useEffect(() => {
    monte.current = true
    return () => {
      monte.current = false
    }
  }, [])
  const ouvrirTableau = useRef<(id: Id) => void>(() => {})

  // L'app s'ouvre sur la bibliothèque, partout : `/`. Une toile a son adresse (`/t/<id>`, un élément en grand
  // `/t/<id>/e/<élément>`) et ne se monte que là ; la maison de son en-tête, ⌥⌘O et le retour ramènent à la
  // bibliothèque. L'ancienne adresse de la bibliothèque du téléphone, `/toiles`, y mène aussi.
  const chemin = useChemin()
  const surLaToile = chemin.startsWith('/t/')
  useEffect(() => {
    if (chemin === '/toiles' || chemin === '/bibliotheque') allerA(`/${location.search}`, { remplacer: true })
  }, [chemin])
  const allerALaBibliotheque = useCallback(() => allerA('/'), [])
  // Le fil d'une toile ouverte par un lien ou après un rechargement : où l'index de l'espace dit qu'elle est rangée.
  const ouEstRangee = useCallback((id: Id) => cheminDansLAppareil(el, id), [el])
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      // Alt change `key` sur Mac : la lettre se lit telle qu'elle est marquée, sur toute disposition.
      if (!(e.metaKey || e.ctrlKey) || !e.altKey || e.shiftKey || lettreDe(e) !== 'o') return
      e.preventDefault()
      e.stopPropagation()
      allerA('/')
    }
    window.addEventListener('keydown', touche, true)
    return () => window.removeEventListener('keydown', touche, true)
  }, [])

  const services = useMemo<Services>(
    () => ({
      fichiers: fichiersLocaux,
      localiser,
      rechercherPartout: (requete) => rechercherLocalement(el, requete),
      listerTableaux: () => index.lister().map((e) => ({ id: e.id, titre: e.titre, ...(e.couleur ? { couleur: e.couleur as CouleurNote } : {}) })),
      // Les tableaux d'une copie reçue n'appellent aucun autre site tant que la personne ne l'a pas permis (`local/copie.ts`).
      contenuExterne: (id) => (index.recu(id) ? 'demander' : undefined),
      permettreContenuExterne: (id) => index.retirerRecu(id),
      ecouterContenuExterne: index.ecouterRecus,
      // Une toile glissée sur une autre y est rangée : l'index le note (la bibliothèque le lit aussi dans les cartes).
      toileRangee: (toile: Id, dans: Id) => index.declarer(toile, '', dans),
      // Ce que la toile fabrique (un PDF annoté) s'enregistre comme un export : « Enregistrer sous », ou la feuille de partage.
      choisirEmplacement,
      ...(estMobile() ? { vibrer: () => vibrer() } : {}),
      // L'app de bureau n'a qu'une fenêtre, et n'en ouvre pas d'autre (`apps/bureau/src-tauri/src/navigation.rs`) : un
      // fichier s'y ouvre dans l'application du système, que son bouton nomme, ou se propose à l'enregistrement. Sur un
      // iPhone ou un iPad, il passe par la feuille de partage (« Ouvrir dans… »).
      ...(estBureau()
        ? ouvrirSurLOrdinateur(alerter)
        : { ouvrirDansOnglet: (id: string) => window.open(`/t/${encodeURIComponent(id)}`, '_blank'), ...(estMobile() ? ouvrirParLePartage() : {}) }),
    }),
    [el, index, alerter],
  )
  const exporter = useMemo<ExportLocal>(
    () => ({
      ...exportLocal(el),
      notak: async (tableau, options) => new Blob([(await fabriquerCopie(el, tableau, options)) as Uint8Array<ArrayBuffer>], { type: TYPE_NOTAK }),
    }),
    [el],
  )

  const enregistrer = useCallback(
    async (nouveau = false) => {
      try {
        dire(t('local.copieEnCours'))
        const octets = await fabriquerCopie(el)
        const r = await rangerCopie(octets, nomDeCopie(index.entree(index.racine())?.titre || 'Notak'), nouveau)
        if (r.ou === 'annule') return setMessage(null)
        index.noterCopie(Date.now())
        // Le navigateur garde mieux ce qu'on lui demande de garder.
        void navigator.storage?.persist?.()
        dire(r.ou === 'fichier' ? t('local.copieDans', { nom: r.nom }) : r.ou === 'partage' ? t('local.copiePartagee') : t('local.copieTelechargee'))
      } catch {
        dire(t('local.copieImpossible'))
      }
    },
    [el, index, dire],
  )

  const rouvrirOctets = useCallback(
    async (octets: Uint8Array): Promise<'fait' | 'recharge'> => {
      try {
        const r = await rouvrirCopie(el, octets, courant.current)
        if (!monte.current) return 'fait'
        // La copie est devenue l'accueil : on repart d'elle.
        if (r.accueil) {
          // Le temps qu'IndexedDB ait tout écrit, puis l'on repart de l'accueil neuf : sa toile.
          await new Promise((fin) => setTimeout(fin, 300))
          location.assign(`/t/${encodeURIComponent(r.tete)}`)
          return 'recharge'
        }
        dire(r.fusion ? tn('local.rouvertFusion', r.tableaux) : tn('local.rouvert', r.tableaux))
        // La copie rouverte se montre : sur la toile ouverte, elle s'ouvre à sa place ; depuis la bibliothèque, aussi.
        if (!r.fusion) {
          if (location.pathname.startsWith('/t/')) ouvrirTableau.current(r.tete)
          else allerA(`/t/${encodeURIComponent(r.tete)}`)
        }
      } catch (e) {
        alerter(e instanceof ErreurNotak ? t('local.pasUneCopie') : t('local.rouvrirImpossible'))
      }
      return 'fait'
    },
    [el, dire, alerter],
  )
  const rouvrirFichier = useCallback(
    async (f: File) => {
      let octets: Uint8Array
      try {
        octets = new Uint8Array(await f.arrayBuffer())
      } catch {
        return alerter(t('local.rouvrirImpossible'))
      }
      await rouvrirOctets(octets)
    },
    [rouvrirOctets, alerter],
  )
  const rouvrir = useCallback(async () => {
    const f = await choisirCopie().catch(() => null)
    if (f) await rouvrirFichier(f)
  }, [rouvrirFichier])

  // Importer sur une toile depuis la bibliothèque : une copie .notak se rouvre (elle garde ses marques de copie reçue),
  // le reste devient des cartes.
  const importerIci = useCallback(
    async (fichiers: File[], dans: Id): Promise<BilanImport> => {
      const [copies, autres] = [fichiers.filter(estCopie), fichiers.filter((f) => !estCopie(f))]
      for (const f of copies) await rouvrirFichier(f)
      return autres.length > 0 ? importerFichiers(autres, dans, espace, { ...services, fichiers: fichiersLocaux }) : { elements: [], toiles: [], refuses: [] }
    },
    [rouvrirFichier, espace, services],
  )

  // Un fichier .notak déposé sur la fenêtre se rouvre, au lieu de devenir une carte « fichier ».
  useEffect(() => {
    const deposer = (e: DragEvent) => {
      const f = [...(e.dataTransfer?.files ?? [])].find(estCopie)
      if (!f) return
      e.preventDefault()
      e.stopPropagation()
      void rouvrirFichier(f)
    }
    window.addEventListener('drop', deposer, true)
    return () => window.removeEventListener('drop', deposer, true)
  }, [rouvrirFichier])

  // L'application installée ouvre les fichiers .notak (manifeste, `file_handlers`).
  useEffect(() => {
    const file = (window as unknown as { launchQueue?: { setConsumer(f: (p: { files: { getFile(): Promise<File> }[] }) => void): void } }).launchQueue
    file?.setConsumer(async (p) => {
      for (const h of p.files) await rouvrirFichier(await h.getFile())
    })
  }, [rouvrirFichier])

  // L'app de bureau ouvre les fichiers .notak (un double clic, « Ouvrir avec… ») : la coque les met en file, on les rouvre.
  useEffect(() => {
    if (!estBureau()) return
    return suivreFichiersOuverts({ rouvrir: (octets) => rouvrirOctets(octets), echec: () => alerter(t('local.rouvrirImpossible')) })
  }, [rouvrirOctets, alerter])

  // Cmd+Maj+S range la copie ailleurs ; Cmd+O rouvre.
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return
      if (e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault()
        void enregistrer(true)
      } else if (!e.shiftKey && e.key.toLowerCase() === 'o') {
        e.preventDefault()
        void rouvrir()
      }
    }
    window.addEventListener('keydown', touche)
    return () => window.removeEventListener('keydown', touche)
  }, [enregistrer, rouvrir])

  const rangement = <Rangement el={el} enregistrer={() => void enregistrer()} rouvrir={() => void rouvrir()} message={message} />
  return (
    <>
      {surLaToile ? (
        <>
          <EspaceNotak
            espace={espace}
            services={services}
            adresse={adresse}
            enregistrer={() => void enregistrer()}
            bibliotheque={allerALaBibliotheque}
            dossier={(id, o) => allerA(adresseDuDossier(id), o)}
            rangement={ouEstRangee}
            actions={(ici, ouvrir, _aide) => {
          courant.current = ici
          ouvrirTableau.current = ouvrir
          return (
            <>
              <SuiviTableau tableau={ici} vers={setOuvert} />
              <BullesDecouverte espace={espace} tableau={ici} compte="local" />
              <PlusEntete>
                <Importer espace={espace} tableau={ici} ouvrir={ouvrir} fichiers={fichiersLocaux} rouvrirNotak={rouvrirFichier} />
                <Export tableau={ici} titre={() => espace.tableau(ici)?.titre ?? ''} local={exporter} />
              </PlusEntete>
              {rangement}
            </>
          )
        }}
          />
          {/* Le mot de la première visite parle de la toile (le dossier de sa barre) : il attend qu'on y soit. */}
          <Accueil el={el} />
          <BandeauRecu index={index} tableau={ouvert} />
        </>
      ) : (
        <BibliothequeApp el={el} services={services} importer={importerIci} rangement={rangement} />
      )}
      <BandeauMiseAJour />
      <BandeauNouvelleVersion />
      <BandeauApp local />
      <DialogueExport />
      {estBureau() && <DialogueAcces />}
      {alerte && (
        <p key={alerte.n} className="sr-seulement" role="alert">
          {alerte.texte}
        </p>
      )}
    </>
  )
}

/** Dit à l'application quel tableau est ouvert : `actions` ne reçoit que cela, pendant le rendu de la toile. */
function SuiviTableau({ tableau, vers }: { tableau: Id; vers(id: Id): void }) {
  useEffect(() => {
    vers(tableau)
    noterVu(tableau)
  }, [tableau, vers])
  return null
}

const CLE_ACCUEILLI = 'notak:local:accueilli'
/** Une fois, à la première visite : la vérité en une ligne, sans rien bloquer. */
function Accueil({ el }: { el: EspaceLocal }) {
  const bandeau = useBandeau<HTMLElement>()
  const [vu, setVu] = useState(() => {
    try {
      return localStorage.getItem(CLE_ACCUEILLI) === '1'
    } catch {
      return true
    }
  })
  // Ensuite seulement, s'il y a lieu : l'espace d'avant les comptes resté dans ce navigateur.
  if (vu) return <BandeauAncien el={el} />
  const fermer = () => {
    try {
      localStorage.setItem(CLE_ACCUEILLI, '1')
    } catch {
      // Sans stockage, on le redira à la prochaine visite.
    }
    setVu(true)
  }
  const bureau = estBureau()
  return (
    <aside ref={bandeau} className={bureau ? 'bandeau bandeau-accueil-bureau' : 'bandeau'} role="status">
      <span>{t(bureau ? 'local.accueilBureau' : dansCoque() ? 'local.accueilApp' : auDoigt() ? 'local.accueilDoigt' : 'local.accueil')}</span>
      {bureau && (
        <>
          <span>{t('bureau.accueil.serveur')}</span>
          <button type="button" className="bouton-lien" onClick={() => void ouvrirDialogueAcces()}>
            {t('bureau.accueil.seConnecter')}
          </button>
        </>
      )}
      <button type="button" className="bouton bouton-plein" onClick={fermer}>
        {t('local.compris')}
      </button>
    </aside>
  )
}

/** Une seule fois, si un espace d'avant les comptes traîne dans ce navigateur et que l'accueil est vide. */
function BandeauAncien({ el }: { el: EspaceLocal }) {
  const bandeau = useBandeau<HTMLElement>()
  const [clos, setClos] = useState(() => importDejaPropose('local') || lireAncienEspace() === null)
  const [etat, setEtat] = useState<'attente' | 'cours' | 'echec'>('attente')
  const { espace } = el
  const racine = espace.racine
  const vide = useSyncExternalStore(espace.ecouter, () => espace.synchronise(racine) && espace.magasin(racine).lire().elements.length === 0)
  if (clos || !vide) return null
  const fermer = () => {
    noterImportPropose('local')
    setClos(true)
  }
  return (
    <aside ref={bandeau} className="bandeau" role="status">
      <span>{etat === 'echec' ? t('bandeau.echec') : t('bandeau.attend')}</span>
      <button
        type="button"
        className="bouton bouton-plein"
        disabled={etat === 'cours'}
        onClick={async () => {
          setEtat('cours')
          try {
            await importerEspaceLocal(espace, fichiersLocaux)
            fermer()
          } catch {
            setEtat('echec')
          }
        }}
      >
        {etat === 'echec' ? t('bandeau.reessayer') : t('bandeau.importer')}
      </button>
      <button type="button" className="bouton-lien" onClick={fermer}>
        {t('bandeau.nonMerci')}
      </button>
    </aside>
  )
}

enregistrerServiceWorker()
// Dans l'app de bureau : la recherche des mises à jour signées (`MiseAJour.tsx`). Sur iOS, c'est l'App Store.
if (!estMobile()) lancerMisesAJour()
createRoot(document.getElementById('racine')!).render(
  <StrictMode>
    <Application />
  </StrictMode>,
)
