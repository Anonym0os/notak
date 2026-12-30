import {
  BullesDecouverte,
  EspaceNotak,
  HoteNotak,
  reglerCapture,
  type ServiceCompte,
  type Services,
  type EspaceDistant,
  type Declaration,
  creerEspaceDistant,
  creerReseauNavigateur,
  type DetailImport,
  EVENEMENT_IMPORT,
  annoncer,
  lettreDe,
} from '@notak/tableau'
import { type ReactNode, StrictMode, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import {
  type Instance,
  type Moi,
  accepterInvitation,
  ecouterSessionFinie,
  lireInstance,
  listerEspaces,
  listerTableaux,
  lireChemin,
  moi as lireMoi,
  noterElementVu,
  rangerToile,
  rechercherPartout,
  reglerCompte,
  seDeconnecter,
  sessionEncoreValide,
} from '../api'
import { importDejaPropose, lireAncienEspace, noterImportPropose } from '../ancien'
import { PagePartage, PageRapide } from '../Arrivees'
import { PageEnvoyer } from '../Envoyer'
import { PageEspaces } from '../Espaces'
import { Activite } from '../Activite'
import { BulleAgent } from '../BulleAgent'
import { Cloche, elementDuFilDemande } from '../Cloche'
import { PageBibliotheque } from '../Bibliotheque'
import { Compte, CompteTelephone } from '../Compte'
import { EcranConnexion } from '../connexion'
import { DroitsElement } from '../DroitsElement'
import { Export } from '../Export'
import { DialogueExport } from '../DialogueExport'
import { Favori } from '../Favori'
import { adressePhoto, apercu, banqueImages, envoyerFichier, fichiers, rapatrier } from '../fichiers'
import { localiser } from '../geocodage'
import { importerEspaceLocal } from '../importLocal'
import { Importer } from '../Importer'
import { devientUneToile, importerFichiers } from '../importation'
import { ecouterImportBureau } from '../importBureau'
import { creerRecents } from '../recents'
import { EcranAttente } from '../PageApp'
import { PagePublique } from '../PagePublique'
import { ApercuInvitation, PageInvitation, jetonInvitation, useInvitation } from '../Invitation'
import { Partage, PartageEnFenetre } from '../Partage'
import { PlusEntete } from '../PlusEntete'
import { PlusTelephone } from '../PlusTelephone'
import { estPageServeur, estServeurDansApp, signalerVie, signalerVieAuRetour } from '../bureau'
import { lancerMisesAJour } from '../MiseAJour'
import { enregistrerServiceWorker, signalerNouvelleVersion } from '../pwa'
import { PageAutoriser } from '../serveur/Autoriser'
import { PageRelier } from '../serveur/Relier'
import { poserLeGuideServeur } from '../serveur/guide'
import { PAGE_AUTORISER } from '../serveur/appareil'
import { BandeauxServeur } from '../serveur/Bandeaux'
import { FichierEnAttente } from '../serveur/FichierEnAttente'
import { FichiersOuverts } from '../serveur/FichiersOuverts'
import { EcranPanne } from '../serveur/EcranPanne'
import { servicesDeLaFenetre } from '../serveur/ouvrirAilleurs'
import { choisirEmplacement } from '../enregistrer'
import { type SurveillanceVersion, surveillerVersionDuServeur } from '../serveur/versionServeur'
import { BoutonSignaler, brancherSignaler } from '../signaler/Signaler'
import { VerrouTableau } from '../Verrou'
import { t, tn } from '../langue'
import { adressePour } from '../adresse'
import { allerA, useChemin } from '../chemin'
import { retenirAdresseDuServeur } from '../naviguer'
import { adresseDuDossier } from '../bibliotheque/modele'
import { BandeauApp } from '../BandeauApp'
import { useBandeau } from '../bandeaux'

/**
 * Les tableaux du compte, pour les citer avec `[[` dans une note : gardés en mémoire, relus au chargement et quand
 * la fenêtre reprend la main (la liste est demandée sans attendre, la note se contente de ce qu'on a).
 */
let tableauxConnus: { id: string; titre: string }[] = []
// Par l'API : refaite à chaque retour sur la fenêtre, une lecture qui répond « non connecté » dit aussi que la session a fini.
const relireTableaux = () =>
  listerTableaux()
    .then((t) => (tableauxConnus = t.map(({ id, titre }) => ({ id, titre }))))
    .catch(() => {})
void relireTableaux()
window.addEventListener('focus', () => void relireTableaux())
/** Ce que les autres viennent de faire sur le tableau ouvert : `Activite` le remplit, la toile le lit. */
const recents = creerRecents()
// Les images d'un autre site, dans une capture d'export : le serveur les relaie, le navigateur refuse de les lire.
reglerCapture({ imageDistante: (adresse) => `/api/image-distante?url=${encodeURIComponent(adresse)}` })

const services = {
  fichiers,
  apercu,
  rapatrier,
  banqueImages,
  rechercherPartout,
  localiser,
  listerTableaux: () => tableauxConnus,
  recemmentModifies: recents.lire,
  ecouterRecemmentModifies: recents.ecouter,
  adressePhoto,
  // Un onglet dans un navigateur ; dans l'app de bureau, qui n'a qu'une fenêtre, un fichier qui s'ouvre dans l'application du système.
  ...servicesDeLaFenetre(),
  // Glissée sur une autre toile, une toile y est rangée sans rien demander, tant que personne n'y gagne l'accès ; sinon
  // ses accès restent ceux d'avant (la bibliothèque, elle, demande).
  toileRangee: (toile: string, dans: string) => void rangerToile(toile, dans, { siPersonne: true }).catch(() => {}),
  // Ce que la toile fabrique (un PDF annoté) s'enregistre comme un export : « Enregistrer sous », ou la feuille de partage.
  choisirEmplacement,
} satisfies Services

/** Ce que la page sait de la version du serveur : la synchronisation qui se rétablit l'invite à la relire (`serveur/versionServeur.ts`). */
let surveillance: SurveillanceVersion | null = null

// Un espace par compte, créé une fois : React peut monter l'application deux fois, pas le réseau.
let ouvert: { id: string; espace: EspaceDistant } | null = null
function espacePour(moi: Moi): EspaceDistant {
  if (ouvert?.id === moi.id) return ouvert.espace
  ouvert?.espace.detruire()
  const cle = `notak:declarations:${moi.id}`
  const espace = creerEspaceDistant({
    racine: moi.racine,
    utilisateur: { id: moi.id, nom: moi.nom, couleur: moi.couleur, ...(moi.photo ? { photo: moi.photo } : {}) },
    reseau: creerReseauNavigateur(moi.id, {
      // Un tableau refusé : un accès retiré, ou une session finie. `/api/moi` le dit, et la page revient à la connexion s'il le faut.
      surRefus: () => void sessionEncoreValide(),
      surConnexion: () => surveillance?.verifier(),
    }),
    memoire: {
      lire() {
        try {
          return JSON.parse(localStorage.getItem(cle) ?? '[]') as Declaration[]
        } catch {
          return []
        }
      },
      ecrire(d) {
        try {
          localStorage.setItem(cle, JSON.stringify(d))
        } catch {
          // Sans stockage, une déclaration perdue au rechargement se refait à la prochaine ouverture.
        }
      },
    },
  })
  ouvert = { id: moi.id, espace }
  return espace
}
function fermerEspace() {
  ouvert?.espace.detruire()
  ouvert = null
}

type Etat =
  | { type: 'chargement' }
  /** `sessionFinie` : on était connecté, et le serveur ne reconnaît plus la session. */
  | { type: 'anonyme'; sessionFinie?: boolean }
  | { type: 'erreur'; erreur: Error }
  | { type: 'connecte'; moi: Moi }

/** L'écran de connexion, quand on arrive par une invitation : elle s'affiche au-dessus, et propose son adresse. */
function ConnexionInvitee({ jeton, instance, surConnexion }: { jeton: string; instance: Instance; surConnexion(m: Moi): void }) {
  const invitation = useInvitation(jeton)
  if (invitation === null) return <EcranAttente />
  return (
    <EcranConnexion
      instance={instance}
      surConnexion={surConnexion}
      invitation={jeton}
      entete={<ApercuInvitation invitation={invitation} />}
      {...(typeof invitation === 'string' ? {} : { email: invitation.email })}
    />
  )
}

function Application() {
  const [etat, setEtat] = useState<Etat>({ type: 'chargement' })
  // Une invitation à une toile (`/invitation#<jeton>`), lue une fois : elle attend qu'on se connecte, puis qu'on l'accepte.
  const [invitation] = useState(jetonInvitation)
  // Une autre invitation, ouverte dans l'app alors que la page en montre déjà une : seul le fragment change, et la page
  // ne se recharge pas d'elle-même.
  useEffect(() => {
    const relire = () => {
      if (location.pathname === '/invitation' && location.hash) location.reload()
    }
    window.addEventListener('hashchange', relire)
    return () => window.removeEventListener('hashchange', relire)
  }, [])
  // Lue une fois : le nom, les inscriptions et les thèmes ne changent qu'au redémarrage du serveur.
  const [instance, setInstance] = useState<Instance | null>(null)
  useEffect(() => void lireInstance().then(setInstance), [])
  // Les liens de l'agent visent l'adresse que le serveur déclare : ils restent dans l'application (`naviguer.ts`).
  useEffect(() => retenirAdresseDuServeur(instance?.adresse), [instance])
  // Dans l'app de bureau, un serveur mis à jour sous la fenêtre ouverte : la page le voit à sa version (pas de service worker ici).
  useEffect(() => {
    if (!instance || !estPageServeur()) return
    const s = surveillerVersionDuServeur({ depart: instance.version ?? null, signaler: signalerNouvelleVersion })
    surveillance = s
    return () => {
      s.arreter()
      if (surveillance === s) surveillance = null
    }
  }, [instance])
  // Une session qui prend fin : retour à la connexion, avec un mot. Ce qu'on a écrit sans réseau reste dans l'appareil (IndexedDB,
  // par compte) : l'espace se ferme sans rien effacer, et la même personne le retrouve en se reconnectant.
  useEffect(
    () =>
      ecouterSessionFinie(() => {
        // Un 401 isolé (une réponse en retard) ne suffit pas : `/api/moi` tranche. Sans réponse, on garde ce qu'on croyait.
        void lireMoi().then(
          (m) => {
            if (!m) setEtat((e) => (e.type === 'connecte' ? { type: 'anonyme', sessionFinie: true } : e))
          },
          () => {},
        )
      }),
    [],
  )
  const lire = useCallback(() => lireMoi().then((m) => setEtat(m ? { type: 'connecte', moi: m } : { type: 'anonyme' })), [])
  useEffect(() => void lire().catch((x: Error) => setEtat({ type: 'erreur', erreur: x })), [lire])
  // Une invitation dans un espace d'équipe (le lien du courriel) s'accepte une fois connecté, puis mène à l'espace.
  useEffect(() => {
    const invitation = new URLSearchParams(location.search).get('invitation')
    if (etat.type !== 'connecte' || !invitation) return
    accepterInvitation(invitation).then(
      (espace) => location.replace(`/espace?espace=${encodeURIComponent(espace)}`),
      (x: Error) => {
        history.replaceState(null, '', location.pathname)
        alert(x.message)
      },
    )
  }, [etat.type])
  // L'espace se ferme une fois l'écran rendu : fermé avant, un dernier rendu le rouvrirait.
  useEffect(() => {
    if (etat.type === 'anonyme') fermerEspace()
  }, [etat.type])
  // `/` est la bibliothèque, et les toiles sont sous `/t/` : on passe de l'une aux autres sans recharger.
  const chemin = useChemin()
  useEffect(() => {
    if (chemin === '/bibliotheque') allerA('/', { remplacer: true })
  }, [chemin])
  // ⌥⌘O ramène à la bibliothèque, d'où qu'on soit : écouté avant la carte ou le document ouverts, qui gardent leurs touches.
  // Alt change `key` sur Mac : la lettre se lit telle qu'elle est marquée, sur toute disposition.
  useEffect(() => {
    if (etat.type !== 'connecte') return
    const touche = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || !e.altKey || e.shiftKey || lettreDe(e) !== 'o') return
      e.preventDefault()
      e.stopPropagation()
      allerA('/')
    }
    window.addEventListener('keydown', touche, true)
    return () => window.removeEventListener('keydown', touche, true)
  }, [etat.type])

  // Le premier écran est là (connecté, connexion ou erreur) : la coque sait la page vivante. Tant qu'il n'y a que l'attente, elle
  // ne le sait pas, et un serveur dont l'API ne répond jamais ramène la fenêtre à l'écran d'accès au bout de 20 s.
  const decide = etat.type !== 'chargement' && instance !== null
  const signale = useRef(false)
  useEffect(() => {
    if (!decide || signale.current) return
    signale.current = true
    if (!estServeurDansApp()) return
    signalerVie()
    // Pour toute la vie de la page : revenue du cache de WebKit par un retour, elle se signale de nouveau.
    signalerVieAuRetour()
  }, [decide])

  if (etat.type === 'chargement' || !instance) return <EcranAttente />
  if (etat.type === 'erreur') {
    return (
      // Un nouvel essai manqué garde l'écran tel quel : il ne repasse pas par l'attente.
      <EcranPanne erreur={etat.erreur} reessayer={lire}>
        <FichierEnAttente />
      </EcranPanne>
    )
  }
  if (etat.type === 'anonyme') {
    // Ce que la personne doit savoir en arrivant ici : sa session a fini, ou elle vient confirmer la connexion de l'app de bureau.
    const notice = etat.sessionFinie
      ? { texte: t('serveur.session.finie'), urgent: true }
      : chemin === PAGE_AUTORISER
        ? { texte: t('serveur.autoriser.connexion') }
        : undefined
    const surConnexion = (m: Moi) => setEtat({ type: 'connecte', moi: m })
    return invitation ? (
      <ConnexionInvitee jeton={invitation} instance={instance} surConnexion={surConnexion} />
    ) : (
      <EcranConnexion instance={instance} surConnexion={surConnexion} {...(notice ? { notice } : {})} />
    )
  }
  if (invitation) {
    return (
      <>
        <PageInvitation jeton={invitation} moi={etat.moi} />
        <BandeauApp invitation={invitation} />
      </>
    )
  }
  // Trois pages légères, sans la toile : le partage vers Notak, la note rapide du téléphone, et les jetons pour envoyer d'ailleurs.
  const proprietes = {
    moi: etat.moi,
    instance,
    changerMoi: (m: Moi) => setEtat({ type: 'connecte', moi: m }),
    deconnexion: async () => {
      await seDeconnecter().catch(() => {})
      setEtat({ type: 'anonyme' })
    },
  }
  const page = (() => {
    if (chemin === '/rapide') return <PageLegere {...proprietes}>{() => <PageRapide espace={espacePour(etat.moi)} fichiers={fichiers} />}</PageLegere>
    if (chemin === '/partage') return <PageLegere {...proprietes}>{() => <PagePartage espace={espacePour(etat.moi)} fichiers={fichiers} />}</PageLegere>
    if (chemin === '/envoyer') return <PageLegere {...proprietes}>{() => <PageEnvoyer adresseDeclaree={instance.adresse} />}</PageLegere>
    if (chemin === '/espace') return <PageLegere {...proprietes}>{() => <PageEspaces />}</PageLegere>
    // Le dossier d'une fiche d'un autre outil (un CRM…), qu'ouvre le bouton de la fiche.
    if (chemin === '/relier') return <PageLegere {...proprietes}>{() => <PageRelier />}</PageLegere>
    // Où l'on confirme la connexion de l'app de bureau (le lien que le navigateur ouvre).
    if (chemin === PAGE_AUTORISER) return <PageLegere {...proprietes}>{() => <PageAutoriser moi={etat.moi} />}</PageLegere>
    return chemin === '/' || chemin === '/bibliotheque' ? <Accueil {...proprietes} /> : <Espace {...proprietes} />
  })()
  return (
    <>
      {page}
      {/* Dans le navigateur, chaque page où mène un lien propose l'app. */}
      <BandeauApp />
      {/* Au-dessus des pages : l'état d'une copie remise à plus tard ne se perd pas quand on change de page. */}
      <FichiersOuverts espace={espacePour(etat.moi)} racine={etat.moi.racine} fichiers={fichiers} ouvrir={(id) => allerA(`/t/${encodeURIComponent(id)}`)} />
      {/* L'agent d'un outil rattaché, de même : sa conversation suit la personne de la bibliothèque à une toile, et l'agent
          peut l'y mener sans perdre le tour en cours. La bulle ne paraît que sur ces vues-là. */}
      <BulleAgent racine={etat.moi.racine} espace={espacePour(etat.moi)} />
    </>
  )
}

type ProprietesEcran = { moi: Moi; instance: Instance; changerMoi(m: Moi): void; deconnexion(): void }

/** Les thèmes que l'instance fournit, impose ou propose. */
const useHabillagesInstance = (instance: Instance) =>
  useMemo(
    () => ({ fournis: instance.habillages, ...(instance.impose ? { impose: instance.impose } : {}), ...(instance.parDefaut ? { parDefaut: instance.parDefaut } : {}) }),
    [instance],
  )

/** La section « Compte » des réglages : photo et couleur. Ce qui change se dit aussitôt aux autres, sur les tableaux ouverts. */
const useCompte = (moi: Moi, changerMoi: (m: Moi) => void) =>
  useMemo<ServiceCompte>(
    () => ({
      nom: moi.nom,
      email: moi.email,
      couleur: moi.couleur,
      photo: moi.photo ? adressePhoto(moi.photo) : null,
      changerCouleur: async (couleur) => changerMoi(await reglerCompte({ couleur })),
      changerPhoto: async (fichier) => changerMoi(await reglerCompte({ photo: fichier ? await envoyerFichier(fichier) : null })),
    }),
    [moi, changerMoi],
  )

/** La page d'accueil : la bibliothèque, dans le thème et avec les réglages de Notak. */
function Accueil({ moi, instance, changerMoi, deconnexion }: ProprietesEcran) {
  const habillages = useHabillagesInstance(instance)
  const compte = useCompte(moi, changerMoi)
  const espace = espacePour(moi)
  return (
    <>
      <HoteNotak compte={compte} habillages={habillages} className="biblio-hote">
        {(fenetres) => (
          <PageBibliotheque
            espace={espace}
            services={services}
            fenetres={fenetres}
            decouvrir={() => poserLeGuideServeur(espace)}
            partage={(tableau, fermer) => <PartageEnFenetre tableau={tableau} moi={moi} fermer={fermer} />}
            importer={(f, dans) => importerFichiers(f, dans, espace, services)}
            compte={
              <>
                <BoutonSignaler />
                <Cloche ouvrir={(id) => allerA(`/t/${encodeURIComponent(id)}`)} />
                <Compte moi={moi} deconnexion={deconnexion} aide={fenetres.aide} />
              </>
            }
            avatar={<Compte moi={moi} deconnexion={deconnexion} aide={fenetres.aide} />}
          />
        )}
      </HoteNotak>
      <BandeauxServeur moi={moi} />
    </>
  )
}

/** Une page légère, sans la toile (note rapide, arrivée d'un partage, Envoyer vers Notak, espaces) : dans le thème de Notak. */
function PageLegere({ moi, instance, changerMoi, children }: ProprietesEcran & { children(): ReactNode }) {
  const habillages = useHabillagesInstance(instance)
  const compte = useCompte(moi, changerMoi)
  return (
    <HoteNotak compte={compte} habillages={habillages} className="app-hote">
      {children}
    </HoteNotak>
  )
}

function Espace({ moi, instance, changerMoi, deconnexion }: ProprietesEcran) {
  const habillages = useHabillagesInstance(instance)
  const espace = espacePour(moi)
  const [adresse] = useState(() => {
    // Chaque carte mentale ou document ouvert en grand entre dans les récents de la bibliothèque, qu'on l'ouvre sur la
    // toile ou qu'on arrive par son adresse.
    const a = adressePour(moi.racine, { accueilAPart: true })
    const ouvert = a.lireElement?.()
    if (ouvert) void noterElementVu(a.lire() ?? moi.racine, ouvert)
    return {
      ...a,
      ecrireElement(tableau: string, element: string | null) {
        a.ecrireElement?.(tableau, element)
        if (element) void noterElementVu(tableau, element)
      },
    }
  })
  const compte = useCompte(moi, changerMoi)
  useEffect(() => {
    espace.changerUtilisateur({ id: moi.id, nom: moi.nom, couleur: moi.couleur, ...(moi.photo ? { photo: moi.photo } : {}) })
  }, [espace, moi])
  // Fichier › Importer… dans Notak de bureau : la toile ouverte prend les fichiers au centre de sa vue ; un `.notak` ou un
  // export Milanote y devient une toile, comme par le bouton « Importer ». Sans toile à l'écran (un document ouvert en
  // grand), ils se posent à la suite sur la toile.
  useEffect(
    () =>
      ecouterImportBureau(async (choisis) => {
        const dans = adresse.lire() ?? moi.racine
        const ordinaires = choisis.filter((f) => !devientUneToile(f))
        const evenement = new CustomEvent<DetailImport>(EVENEMENT_IMPORT, { detail: { fichiers: ordinaires }, cancelable: true })
        if (ordinaires.length > 0) window.dispatchEvent(evenement)
        const restants = evenement.defaultPrevented ? choisis.filter(devientUneToile) : choisis
        if (restants.length === 0) return
        const b = await importerFichiers(restants, dans, espace, services)
        const nombre = b.elements.filter((e) => !e.parent).length + b.toiles.length
        const refus = b.refuses.length ? tn('biblio.import.refuses', b.refuses.length, { noms: b.refuses.map((nom) => t('biblio.import.nom', { nom })).join(', ') }) : ''
        const titre = espace.tableau(dans)?.titre || t('commun.sansTitre')
        annoncer({ texte: [nombre ? tn('biblio.import.fait', nombre, { toile: titre }) : '', refus].filter(Boolean).join(' ') || t('biblio.import.rien') })
      }),
    [adresse, espace, moi.racine],
  )
  // Les droits d'un élément, réglés par le propriétaire du tableau depuis le menu de la toile.
  const [droitsElement, setDroitsElement] = useState<{ tableau: string; element: string } | null>(null)
  const servicesIci = useMemo(() => ({ ...services, reglerDroitsElementDe: (tableau: string, element: string) => setDroitsElement({ tableau, element }) }), [])
  // Les espaces d'équipe du compte : le fil d'une toile rangée dans l'un d'eux part de son nom, pas de « Mon espace ».
  const [equipes, setEquipes] = useState<{ racine: string; nom: string }[]>([])
  useEffect(() => {
    let vivant = true
    listerEspaces().then(
      (l) => vivant && setEquipes(l.filter((e) => !e.personnel).map(({ racine, nom }) => ({ racine, nom }))),
      () => {},
    )
    return () => {
      vivant = false
    }
  }, [])
  return (
    <>
      {droitsElement && <DroitsElement {...droitsElement} fermer={() => setDroitsElement(null)} />}
      <EspaceNotak
        compte={compte}
        habillages={habillages}
        espace={espace}
        services={servicesIci}
        adresse={adresse}
        bibliotheque={() => allerA('/')}
        espacesDEquipe={equipes}
        // Le fil d'une toile ouverte par un lien ou après un rechargement : où le serveur sait qu'elle est rangée.
        rangement={lireChemin}
        // Une notification qui mène au fil d'une page rangée dans un dossier : la liste l'ouvre, et la page son fil.
        dossier={(id, o) => allerA(adresseDuDossier(id, elementDuFilDemande()), o)}
        actions={(courant, ouvrir) => (
          <>
            <BullesDecouverte espace={espace} tableau={courant} compte={moi.id} />
            <Favori tableau={courant} accueil={moi.racine} />
            <PlusEntete>
              <Activite tableau={courant} moi={moi.id} surNouveaux={recents.noter} />
              <Importer espace={espace} tableau={courant} ouvrir={ouvrir} fichiers={fichiers} />
            </PlusEntete>
            <VerrouTableau tableau={courant} accueil={moi.racine} ouvrir={ouvrir} />
          </>
        )}
        actionsTableau={(courant) => <Export tableau={courant} titre={() => espace.tableau(courant)?.titre ?? ''} />}
        partage={(courant) => <Partage tableau={courant} moi={moi} />}
        actionsCompte={(_courant, ouvrir, aide) => (
          <>
            <BoutonSignaler />
            <Cloche ouvrir={ouvrir} />
            <Compte moi={moi} deconnexion={deconnexion} aide={aide} />
          </>
        )}
        // Au téléphone, une ligne : la loupe, « ••• » (le reste, en feuille) et la pastille du compte, cloche comprise.
        // Les bulles et le verrou n'ont pas de bouton : ils restent là, comme au bureau.
        telephone={(courant, ouvrir, { aide, reglages }) => ({
          plus: (
            <>
              <BullesDecouverte espace={espace} tableau={courant} compte={moi.id} />
              <PlusTelephone espace={espace} tableau={courant} moi={moi} ouvrir={ouvrir} fichiers={fichiers} reglages={reglages} surNouveaux={recents.noter} />
              <VerrouTableau tableau={courant} accueil={moi.racine} ouvrir={ouvrir} />
            </>
          ),
          compte: <CompteTelephone moi={moi} deconnexion={deconnexion} aide={aide} ouvrir={ouvrir} />,
        })}
      />
      <BandeauImport moi={moi} espace={espace} />
      <BandeauxServeur moi={moi} />
      <DialogueExport />
    </>
  )
}

/** Une seule fois, à un compte dont l'accueil est vide : reprendre le tableau d'avant les comptes. */
function BandeauImport({ moi, espace }: { moi: Moi; espace: EspaceDistant }) {
  const bandeau = useBandeau<HTMLElement>()
  const [clos, setClos] = useState(() => importDejaPropose(moi.id) || lireAncienEspace() === null)
  const [etat, setEtat] = useState<'attente' | 'cours' | 'echec'>('attente')
  const vide = useSyncExternalStore(
    espace.ecouter,
    () => espace.synchronise(moi.racine) && espace.magasin(moi.racine).lire().elements.length === 0,
  )
  if (clos || !vide) return null

  const fermer = () => {
    noterImportPropose(moi.id)
    setClos(true)
  }
  const importer = async () => {
    setEtat('cours')
    try {
      await importerEspaceLocal(espace, fichiers)
      fermer()
    } catch {
      setEtat('echec')
    }
  }
  return (
    <aside ref={bandeau} className="bandeau" role="status">
      <span>{etat === 'echec' ? t('bandeau.echec') : t('bandeau.attend')}</span>
      <button type="button" className="bouton bouton-plein" disabled={etat === 'cours'} onClick={importer}>
        {etat === 'echec' ? t('bandeau.reessayer') : t('bandeau.importer')}
      </button>
      <button type="button" className="bouton-lien" onClick={fermer}>
        {t('bandeau.nonMerci')}
      </button>
    </aside>
  )
}

/** `/p/<jeton>` : un tableau publié, lu sans compte. */
const publie = /^\/p\/([A-Za-z0-9_-]+)\/?$/.exec(location.pathname)
enregistrerServiceWorker()
// Dans l'app de bureau : la recherche des mises à jour signées (`MiseAJour.tsx`).
if (estPageServeur()) lancerMisesAJour()
// Une page publiée n'a pas d'écran à décider : elle se dit vivante dès le départ (l'application, elle, le fait au premier écran).
if (publie && estServeurDansApp()) {
  signalerVie()
  signalerVieAuRetour()
}
// ⇧⌘S, partout : un bug se signale sans quitter ce qu'on fait (`signaler/Signaler.tsx`).
brancherSignaler()

createRoot(document.getElementById('racine')!).render(
  <StrictMode>
    {publie ? (
      <>
        <PagePublique jeton={publie[1]!} />
        <BandeauApp />
      </>
    ) : (
      <Application />
    )}
  </StrictMode>,
)
