import { useCallback, useRef, useSyncExternalStore } from 'react'
import { memesPresences } from './coeur/espaceDistant'
import type { Presence, ServicePresence } from './elements/types'

const AUCUN: Presence[] = []
const sansEcoute = () => () => {}

/**
 * Les autres présents sur le tableau, sans leur curseur (`curseur: null`). La liste garde son identité tant que ni leur
 * sélection, ni leur écriture, ni leur nom ne changent : un composant qui la lit ne se refait pas quand un pointeur
 * bouge, dix fois par seconde et par personne. Les curseurs se lisent à part, dans `presence.autres()`.
 */
export function lecteurPresents(presence: ServicePresence | undefined): () => Presence[] {
  let source: Presence[] | null = null
  let resultat = AUCUN
  return () => {
    const liste = presence ? presence.autres() : AUCUN
    if (liste === source) return resultat
    source = liste
    const neuve = liste.map((p) => (p.curseur ? { ...p, curseur: null } : p))
    if (!memesPresences(resultat, neuve, true)) resultat = neuve
    return resultat
  }
}

export function usePresents(presence: ServicePresence | undefined): Presence[] {
  const lecteur = useRef<{ presence: ServicePresence | undefined; lire: () => Presence[] } | null>(null)
  if (!lecteur.current || lecteur.current.presence !== presence) lecteur.current = { presence, lire: lecteurPresents(presence) }
  const lire = lecteur.current.lire
  const ecouter = useCallback((f: () => void) => (presence ? presence.ecouter(f) : sansEcoute()), [presence])
  return useSyncExternalStore(ecouter, lire)
}

/** Les autres avec leur curseur : pour ce qui suit les pointeurs, et seulement lui. */
export function useAutres(presence: ServicePresence | undefined): Presence[] {
  const ecouter = useCallback((f: () => void) => (presence ? presence.ecouter(f) : sansEcoute()), [presence])
  return useSyncExternalStore(ecouter, presence ? presence.autres : () => AUCUN)
}
