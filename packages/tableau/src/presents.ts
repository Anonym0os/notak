import { useCallback, useRef, useSyncExternalStore } from 'react'
import { memesPresences } from './coeur/espaceDistant'
import type { Element, Id } from './coeur/tableau'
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

/**
 * Les types qu'on écrit à plusieurs : carte mentale, document, croquis. Chacun y écrit en même temps que les autres ;
 * l'autre n'en est pas délogé (pas de croix sur sa pastille), et sa présence n'en interdit rien.
 */
export const ECRITS_A_PLUSIEURS: ReadonlySet<string> = new Set(['arbre', 'document', 'croquis'])

/**
 * Ce qu'un autre a choisi ou écrit en ce moment, et qu'on ne peut donc ni choisir, ni déplacer, ni ouvrir. Un élément
 * écrit à plusieurs n'en est jamais : on le prend en même temps que lui, et sa pastille reste dessus.
 */
export function prisParAutres(autres: readonly Presence[], elements: readonly Element[]): ReadonlySet<Id> {
  const pris = new Set<Id>(autres.flatMap((a) => [...a.selection, ...(a.edition ? [a.edition] : [])]))
  if (pris.size === 0) return pris
  for (const el of elements) if (pris.has(el.id) && ECRITS_A_PLUSIEURS.has(el.contenu.type)) pris.delete(el.id)
  return pris
}
