import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { aFiltrer, filtrerMagasin } from '../../coeur/droitsElements'
import type { EspaceNavigable } from '../../coeur/espace'
import { enLectureSeule } from '../../coeur/magasin'
import type { Element, Fichier, Id } from '../../coeur/tableau'
import type { ContexteToile, Services } from '../types'
import { ModaleFichier } from './ModaleFichier'

/** Ce que l'espace prête à un fichier ouvert hors de sa toile : son magasin, ses droits, la présence. */
export type EspaceDuFichier = Pick<EspaceNavigable, 'magasin' | 'ecouter' | 'lectureSeule' | 'droits' | 'presence' | 'retenir'>

const rien = () => {}

/**
 * Le fichier que range un dossier, ouvert seul par-dessus la bibliothèque : la fenêtre des fichiers (`ModaleFichier`),
 * avec ce que le dossier permet. Un PDF s'y dessine, s'y commente et s'y corrige comme sur une toile, en direct, dans
 * l'élément que le dossier porte. Aucune toile n'est à l'écran : le contexte n'en a que le magasin et les services, et
 * ses gestes de vue ne font rien. `contenu` : ce que la bibliothèque sait déjà du fichier, montré sans attendre que le
 * dossier arrive (ou s'il n'arrive pas : le PDF se lit, sans rien y écrire).
 */
export function ModaleFichierRange({
  espace,
  tableau,
  element,
  contenu,
  adresse,
  services: hote,
  fermer,
}: {
  espace: EspaceDuFichier
  tableau: Id
  element: Id
  contenu: Fichier
  adresse: string
  services?: Services
  fermer(): void
}) {
  useEffect(() => espace.retenir?.(tableau), [espace, tableau])
  const source = useMemo(() => espace.magasin(tableau), [espace, tableau])
  const lectureSeule = useSyncExternalStore(espace.ecouter, () => espace.lectureSeule?.(tableau) ?? false)
  const droits = useSyncExternalStore(espace.ecouter, () => espace.droits?.(tableau) ?? null)
  const presence = useMemo(() => espace.presence?.(tableau), [espace, tableau])

  const services = useMemo<Services>(
    // Un commentateur lit le PDF sans le modifier ; ses fils, eux, s'écrivent (voir `peutCommenter`).
    () => ({ ...hote, ...(presence ? { presence } : {}), lectureSeule: lectureSeule || droits?.role === 'commentaire', ...(droits ? { droits } : {}) }),
    [hote, presence, lectureSeule, droits],
  )
  // Les mêmes gardes que sur la toile : ne passe que ce que ce compte peut écrire, le serveur annulerait le reste.
  const magasin = useMemo(
    () =>
      droits && aFiltrer(droits)
        ? filtrerMagasin(source, () => espace.droits?.(tableau) ?? droits, () => presence?.moi?.()?.id ?? '')
        : lectureSeule
          ? enLectureSeule(source)
          : source,
    [source, espace, tableau, droits, lectureSeule, presence],
  )
  const contexte = useMemo<ContexteToile>(
    () => ({
      magasin,
      services,
      camera: { origine: { x: 0, y: 0 }, echelle: 1 },
      rect: () => null,
      versTableau: (p) => p,
      largeurVue: () => window.innerWidth,
      recevoir: rien,
      centreVue: () => ({ x: 0, y: 0 }),
      selection: new Set(),
      choisir: rien,
      commencerEdition: rien,
      brouillonDe: rien,
      montrer: rien,
      jeter: rien,
      creerSuivant: rien,
      prendrePointEdition: () => null,
      finirEdition: rien,
    }),
    [magasin, services],
  )

  const range = useSyncExternalStore(magasin.ecouter, magasin.lire).elements.find((e) => e.id === element)
  const vivant = range?.contenu.type === 'fichier' && range.corbeille === undefined ? (range as Element<Fichier>) : undefined
  return <ModaleFichier contenu={vivant?.contenu ?? contenu} adresse={adresse} fermer={fermer} {...(vivant ? { element: vivant, contexte } : {})} />
}
