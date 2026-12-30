import * as Y from 'yjs'
import { type Fond, lireFond } from './fond'
import type { HorsDocument, Magasin } from './magasin'
import { cleEntre, comparerOrdre } from './ordre'
import { lireElement } from './valider'
import { fusionnerParCles } from './fusion'
import { NOM_ARBRES, aPart, avecDicos, clesEcrites, decouper, dicosEnLigne, ecrireDifference, indexerArbres, sansDicos } from './arbresYjs'
import { type Auteur, type CouleurNote, type Element, type Etiquette, type Id, type Operation, type Tableau, type Trace, ORDRE_MAX, appliquer, inverse } from './tableau'

/** Un élément tel qu'il vit dans le document : l'`Element` entier, plus sa place dans l'empilement. */
export type ElementStocke = Element & { plan: string }

/** Les gestes d'une personne : seuls ceux-là entrent dans son historique. */
export const ORIGINE_GESTE = 'notak:geste'
/** Ce qui s'applique sans historique : un glisser en cours, un retour au point de départ, l'ordre d'empilement. */
export const ORIGINE_LIBRE = 'notak:libre'
/** Ce que l'historique ne voit pas du tout : une correction (`corriger`), un texte ou une ligne créés au besoin. */
const ORIGINE_HORS = 'notak:hors-historique'
/** Où un pas de l'historique garde ce que son geste a fait hors du document (`HorsDocument`). */
const HORS = 'notak:hors-document'

export type MagasinYjs = Magasin & { detruire(): void; texte(id: Id): Y.XmlFragment; ligne(id: Id): Y.Text; trace(id: Id): Trace | undefined }

const sansPlan = (s: ElementStocke): Element => {
  const { plan: _plan, ...element } = s
  return element
}

/** Un pas de l'historique de Yjs, et ce qu'il a écrit ou retiré : des plages d'identifiants, par poste. */
type PasYjs = Y.UndoManager['undoStack'][number]
type Ensemble = PasYjs['deletions']

/** Les entrées du document que désigne cet ensemble. */
function entreesDuPas(doc: Y.Doc, ensemble: Ensemble): Y.Item[] {
  const entrees: Y.Item[] = []
  ensemble.clients.forEach((plages, poste) => {
    const structs = doc.store.clients.get(poste)
    if (!structs) return
    for (const { clock, len } of plages)
      for (let i = Y.findIndexSS(structs, clock); i < structs.length && structs[i]!.id.clock < clock + len; i++) {
        const s = structs[i]!
        if (s instanceof Y.Item) entrees.push(s)
      }
  })
  return entrees
}

/** L'entrée d'une carte racine du document qui porte celle-ci (elle-même, ou la valeur où elle est imbriquée). */
function aLaRacine(entree: Y.Item): Y.Item {
  let e = entree
  while (e.parent instanceof Y.AbstractType && e.parent._item) e = e.parent._item
  return e
}

/**
 * Les nouveaux plans que demande un ordre voulu. `actuel` est l'empilement d'aujourd'hui, du bas vers le haut ;
 * `voulu` celui qu'on veut. Les éléments qui gardent leur ordre relatif (la plus longue suite) ne bougent pas :
 * les autres reçoivent une clé entre leurs voisins. Un id inconnu de `actuel` reçoit aussi un plan.
 */
export function plansPour(actuel: readonly { id: Id; plan: string }[], voulu: readonly Id[]): Map<Id, string> {
  const rang = new Map(actuel.map((e, i) => [e.id, i]))
  const plans = new Map(actuel.map((e) => [e.id, e.plan]))
  // La plus longue suite croissante des rangs actuels, lue dans l'ordre voulu.
  const connus = voulu.flatMap((id, i) => (rang.has(id) ? [{ id, i, r: rang.get(id)! }] : []))
  const queues: number[] = []
  const precedent: number[] = []
  connus.forEach((c, k) => {
    let [bas, haut] = [0, queues.length]
    while (bas < haut) {
      const m = (bas + haut) >> 1
      if (connus[queues[m]!]!.r < c.r) bas = m + 1
      else haut = m
    }
    precedent[k] = bas > 0 ? queues[bas - 1]! : -1
    queues[bas] = k
  })
  const fixes = new Set<Id>()
  for (let k = queues.length ? queues[queues.length - 1]! : -1; k >= 0; k = precedent[k]!) fixes.add(connus[k]!.id)

  const nouveaux = new Map<Id, string>()
  let avant: string | undefined
  voulu.forEach((id, i) => {
    if (fixes.has(id)) {
      avant = plans.get(id)
      return
    }
    const apres = voulu.slice(i + 1).find((x) => fixes.has(x))
    const borne = apres === undefined ? undefined : plans.get(apres)
    if (avant !== undefined && borne !== undefined && avant >= borne) return
    avant = cleEntre(avant, borne)
    nouveaux.set(id, avant)
  })
  return nouveaux
}

/**
 * Le magasin d'un tableau, posé sur un document Yjs :
 * `elements` (id → élément + `plan`) et `meta` (`titre`, `couleur`, `etiquettes`, `fond`, `dossier`, `ordre`).
 * Chaque clé de `meta` s'écrit à part : une version qui en ignore une (`ordre`, d'une app plus ancienne) la laisse.
 * Le document peut être relié à un serveur : le magasin n'en sait rien.
 */
export function creerMagasinYjs(doc: Y.Doc, id?: Id, options: { auteur?(): Auteur | undefined } = {}): MagasinYjs {
  const elements = doc.getMap<ElementStocke>('elements')
  const meta = doc.getMap<unknown>('meta')
  // Le texte des notes, à part des éléments : l'historique du tableau ne le voit pas, chacun a le sien dans l'éditeur.
  const textes = doc.getMap<Y.XmlFragment>('textes')
  // De même pour une ligne simple, comme le titre d'une liste de tâches.
  const lignes = doc.getMap<Y.Text>('lignes')
  // Qui a créé et touché chaque élément : hors de l'historique, comme le texte.
  const traces = doc.getMap<Trace>('traces')
  // Un glisser écrit sans cesse, puis revient au départ et inscrit son geste : tout cela doit tenir dans un seul
  // pas, sinon annuler la création d'un élément déplacé ne l'atteindrait plus. Le temps ne découpe donc rien
  // (captureTimeout infini) ; les pas sont découpés à la main par `stopCapturing`, avant et après chaque geste.
  // Les sujets des cartes mentales, une entrée par sujet (`arbresYjs.ts`) : l'historique les suit comme les éléments.
  const arbres = doc.getMap<unknown>(NOM_ARBRES)
  const index = indexerArbres(arbres)
  const historique = new Y.UndoManager([elements, arbres], {
    trackedOrigins: new Set([ORIGINE_GESTE, ORIGINE_LIBRE]),
    captureTimeout: Number.MAX_SAFE_INTEGER,
  })

  const ecouteurs = new Set<() => void>()
  let cache: Tableau | null = null
  // Un élément inchangé garde le même objet d'une lecture à l'autre : les cartes ne se redessinent pas.
  const reperes = new Map<Id, { brut: ElementStocke; dicos: unknown; element: Element }>()
  /**
   * Une carte mentale telle que la toile la lit : l'élément stocké, plus ses sujets lus dans `arbres`. Une carte
   * écrite avant `arbres` porte encore ses sujets en elle-même : elle se lit telle quelle. De même un fichier joint, avec
   * les corrections de son PDF.
   */
  const assembler = (e: Element, cle: Id): Element => {
    if (!aPart(e.contenu)) return e
    const contenu = avecDicos(e.contenu, index.dicos(cle))
    return contenu === e.contenu ? e : { ...e, contenu }
  }
  /** Un élément tel que la toile peut le lire, ou `undefined` : ce que d'autres ont écrit passe par `lireElement`. */
  const lisible = (cle: Id): ElementStocke | undefined => {
    const brut = elements.get(cle)
    return brut === undefined ? undefined : (lireElement<ElementStocke>(brut, cle) ?? undefined)
  }

  /** Les étiquettes du tableau, lues dans `meta` (un autre client a pu y écrire n'importe quoi). */
  let etiquettesLues: { brut: unknown; liste: Etiquette[] } = { brut: undefined, liste: [] }
  const etiquettesStockees = (): Etiquette[] => {
    const brut = meta.get('etiquettes')
    if (brut === etiquettesLues.brut) return etiquettesLues.liste
    const liste = Array.isArray(brut)
      ? brut.filter((x): x is Etiquette => !!x && typeof x.id === 'string' && typeof x.nom === 'string' && typeof x.couleur === 'string')
      : []
    etiquettesLues = { brut, liste }
    return liste
  }

  /** L'arrière-plan du tableau, lu dans `meta` ; le même objet tant que rien n'y change. */
  let fondLu: { brut: unknown; fond: Fond | undefined } = { brut: undefined, fond: undefined }
  const fondStocke = (): Fond | undefined => {
    const brut = meta.get('fond')
    if (brut !== fondLu.brut) fondLu = { brut, fond: lireFond(brut) }
    return fondLu.fond
  }
  // L'ordre à la main d'un dossier, venu peut-être d'un autre appareil : des textes courts, en nombre borné.
  let ordreLu: { brut: unknown; liste: string[] } = { brut: undefined, liste: [] }
  const ordreStocke = (): string[] => {
    const brut = meta.get('ordre')
    if (brut === ordreLu.brut) return ordreLu.liste
    const liste = Array.isArray(brut) ? brut.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 160).slice(0, ORDRE_MAX) : []
    ordreLu = { brut, liste }
    return liste
  }

  const construire = (): Tableau => {
    const liste: { id: Id; plan: string; element: Element }[] = []
    const vus = new Set<Id>()
    elements.forEach((brut, cle) => {
      let r = reperes.get(cle)
      if (!r || r.brut !== brut || r.dicos !== index.dicos(cle)) {
        // Un élément illisible (abîmé, d'un type inconnu de cette version) reste dans le document, hors de la toile.
        const propre = lireElement<ElementStocke>(brut, cle)
        if (!propre) return
        r = { brut, dicos: index.dicos(cle), element: assembler(sansPlan(propre), cle) }
        reperes.set(cle, r)
      }
      vus.add(cle)
      liste.push({ id: cle, plan: typeof brut.plan === 'string' ? brut.plan : '', element: r.element })
    })
    for (const cle of reperes.keys()) if (!vus.has(cle)) reperes.delete(cle)
    liste.sort((a, b) => comparerOrdre(a.plan, b.plan) || comparerOrdre(a.id, b.id))
    const titre = meta.get('titre')
    const couleur = meta.get('couleur')
    const etiquettes = etiquettesStockees()
    const fond = fondStocke()
    const ordre = ordreStocke()
    return {
      ...(id !== undefined ? { id } : {}),
      titre: typeof titre === 'string' ? titre : '',
      ...(typeof couleur === 'string' ? { couleur: couleur as CouleurNote } : {}),
      ...(etiquettes.length > 0 ? { etiquettes } : {}),
      ...(fond ? { fond } : {}),
      ...(meta.get('dossier') === true ? { dossier: true } : {}),
      ...(ordre.length > 0 ? { ordre } : {}),
      elements: liste.map((l) => l.element),
    }
  }

  const changer = () => {
    cache = null
    for (const f of ecouteurs) f()
  }
  elements.observeDeep(changer)
  arbres.observe(changer)
  meta.observe(changer)
  // Les boutons Annuler et Rétablir suivent les piles : prévenus aussi quand seule une pile change.
  const prevenir = () => {
    for (const f of ecouteurs) f()
  }
  historique.on('stack-item-added', prevenir)
  historique.on('stack-item-popped', prevenir)
  // Un pas défait ou refait défait ou refait aussi ce que son geste a fait ailleurs ; Yjs le range sur l'autre pile sous
  // un pas neuf, qui en reprend la charge.
  historique.on('stack-item-popped', ({ stackItem, type }) => {
    const hors = stackItem.meta.get(HORS) as HorsDocument | undefined
    if (!hors) return
    const pile = type === 'undo' ? historique.redoStack : historique.undoStack
    pile[pile.length - 1]?.meta.set(HORS, hors)
    if (type === 'undo') hors.defaire()
    else hors.faire()
  })
  historique.on('stack-cleared', prevenir)

  const lire = () => (cache ??= construire())

  /**
   * Ce qu'un élément laisse hors de `elements` (son texte, sa ligne, les sujets de sa carte mentale, sa trace) part avec
   * lui quand il quitte le document : pour une autre toile, peut-être privée, ou une corbeille qu'on vide. Resté là, tout
   * membre de cette toile-ci le lirait encore dans son document. Rien ne s'y perd : le contenu de l'élément garde une
   * copie de son texte, d'où l'éditeur repart quand l'élément revient (`textePartage`) ; ses sujets reviennent avec lui,
   * l'historique suivant `arbres`. À appeler dans une transaction.
   */
  const oublier = (id: Id, contenu?: Element['contenu']) => {
    textes.delete(id)
    lignes.delete(id)
    traces.delete(id)
    // Les sujets que la carte porte, ceux écrits dans cette transaction compris, puis tous ceux que l'index lui connaît.
    if (contenu && aPart(contenu)) ecrireDifference(arbres, id, contenu, {})
    for (const k of index.cles(id)) arbres.delete(k)
  }

  /**
   * Scelle une clé : une valeur posée puis retirée dans la même transaction, que personne ne lit (le ramasse-miettes la
   * vide avant qu'elle parte), mais qui se tient après tout ce que la clé a porté. Yjs ne rend jamais une valeur qu'une
   * écriture venue d'ailleurs que de l'historique a recouverte : aucun pas, ici ni chez un autre membre, ne fait plus
   * revenir ce que la clé portait. Retirer seulement ne suffit pas : annuler un pas qui l'a écrite rend la valeur d'avant.
   * À appeler dans une transaction hors historique.
   */
  const sceller = (carte: Y.Map<unknown>, cle: string) => {
    carte.set(cle, null)
    carte.delete(cle)
  }

  /** Ce pas n'a écrit que ces éléments (leur entrée de `elements`, leurs sujets) ; le reste, l'historique ne le suit pas. */
  const neToucheQue = (pas: PasYjs, ids: ReadonlySet<Id>) =>
    [...entreesDuPas(doc, pas.insertions), ...entreesDuPas(doc, pas.deletions)].every((e) => {
      const r = aLaRacine(e)
      if (r.parent === elements) return ids.has(r.parentSub ?? '')
      if (r.parent === arbres) return ids.has(decouper(r.parentSub ?? '')?.[0] ?? '')
      return true
    })

  /** Ce pas a écrit l'un de ces éléments (son entrée de `elements`, ses sujets). */
  const ecritUnDe = (pas: PasYjs, ids: ReadonlySet<Id>) =>
    [...entreesDuPas(doc, pas.insertions), ...entreesDuPas(doc, pas.deletions)].some((e) => {
      const r = aLaRacine(e)
      if (r.parent === elements) return ids.has(r.parentSub ?? '')
      if (r.parent === arbres) return ids.has(decouper(r.parentSub ?? '')?.[0] ?? '')
      return false
    })

  const plusHaut = () => {
    let max: string | undefined
    elements.forEach((s) => {
      const plan = (s as { plan?: unknown } | null)?.plan
      if (typeof plan === 'string' && (max === undefined || comparerOrdre(plan, max) > 0)) max = plan
    })
    return max
  }

  /** Écrit des opérations dans le document ; à appeler dans une transaction. */
  const ecrire = (pas: readonly Operation[]) => {
    let haut: string | undefined
    let calcule = false
    const auDessus = () => {
      if (!calcule) {
        haut = plusHaut()
        calcule = true
      }
      haut = cleEntre(haut, undefined)
      return haut
    }
    for (const op of pas) {
      if (op.type === 'creer') {
        if (elements.has(op.element.id)) continue
        const c = op.element.contenu
        if (aPart(c)) {
          elements.set(op.element.id, { ...op.element, contenu: sansDicos(c), plan: auDessus() })
          ecrireDifference(arbres, op.element.id, {}, c)
        } else elements.set(op.element.id, { ...op.element, plan: auDessus() })
      } else if (op.type === 'supprimer') {
        elements.delete(op.element.id)
        oublier(op.element.id, op.element.contenu)
      } else if (op.type === 'etiquettes') {
        // Les étiquettes vivent dans `meta`, hors de l'historique de Yjs : annuler un geste ne les rend pas.
        if (op.vers.length > 0) meta.set('etiquettes', op.vers)
        else meta.delete('etiquettes')
      } else if (op.type === 'fond') {
        // L'arrière-plan vit lui aussi dans `meta`, hors de l'historique de Yjs.
        if (op.vers) meta.set('fond', op.vers)
        else meta.delete('fond')
      } else {
        const actuel = lisible(op.id)
        if (!actuel) continue
        if (op.type === 'contenu' && aPart(op.apres) && op.avant.type === op.apres.type && actuel.contenu.type === op.apres.type) {
          // Une carte écrite avant `arbres` y range d'abord ses sujets.
          if (dicosEnLigne(actuel.contenu)) ecrireDifference(arbres, op.id, {}, actuel.contenu)
          // Les sujets : seulement ceux que le geste a touchés, chacun sous sa clé.
          ecrireDifference(arbres, op.id, op.avant, op.apres)
          // Le reste du contenu (options, thème) : seulement les champs que le geste a changés.
          const reste = sansDicos(fusionnerParCles(sansDicos(actuel.contenu), sansDicos(op.avant), sansDicos(op.apres), []))
          if (JSON.stringify(reste) !== JSON.stringify(actuel.contenu)) elements.set(op.id, { ...actuel, contenu: reste })
          continue
        }
        const fusionne = op
        const apres = appliquer({ titre: '', elements: [sansPlan(actuel)] }, fusionne).elements[0]!
        // Un déplacement qui n'en est pas un ne réveille personne.
        if (op.type !== 'contenu' && JSON.stringify(apres) === JSON.stringify(sansPlan(actuel))) continue
        elements.set(op.id, { ...apres, plan: actuel.plan })
      }
    }
  }

  const transaction = (f: () => void, origine: string) => doc.transact(f, origine)

  /** Les entrées du document que ces opérations vont remplacer : celle de chaque élément, et celles de ses sujets. */
  const entreesDe = (pas: readonly Operation[]) => {
    const entrees = new Map<Y.Item, { carte: Y.Map<unknown>; cle: string }>()
    const retenir = (carte: Y.Map<unknown>, cle: string) => {
      const entree = carte._map.get(cle)
      if (entree && !entree.deleted) entrees.set(entree, { carte, cle })
    }
    for (const op of pas) {
      if (op.type === 'etiquettes' || op.type === 'fond') continue
      const id = op.type === 'creer' || op.type === 'supprimer' ? op.element.id : op.id
      retenir(elements as Y.Map<unknown>, id)
      for (const cle of index.cles(id)) retenir(arbres, cle)
    }
    return entrees
  }

  /**
   * Chaque entrée écrite d'ici que la correction vient de remplacer lui passe la main, comme Yjs le fait d'une entrée
   * à celle qui la rétablit (`redone`) : le pas qui l'avait écrite (la pose, le geste en cours, un pas défait qu'on
   * peut refaire) retrouve la correction à sa place, l'emporte quand on l'annule et la rend quand on le refait.
   * Annuler un geste commencé avant elle rend donc l'élément d'avant le geste, sans elle : Yjs garde des états
   * entiers, pas des opérations. Une entrée venue d'un autre poste reste à lui : Annuler n'écrase jamais ce qu'un
   * autre a écrit.
   */
  const passerLaMain = (remplacees: Map<Y.Item, { carte: Y.Map<unknown>; cle: string }>) => {
    for (const [ancienne, { carte, cle }] of remplacees) {
      const nouvelle = carte._map.get(cle)
      if (!nouvelle || nouvelle === ancienne || nouvelle.deleted || !ancienne.deleted || ancienne.id.client !== doc.clientID) continue
      ancienne.redone = nouvelle.id
    }
  }

  /** Note, pour chaque élément qu'un geste touche, qui l'a fait et quand (sans nom connu, rien n'est noté). */
  const marquer = (pas: Operation[]) => {
    const par = options.auteur?.()
    if (!par) return
    const maintenant = Date.now()
    for (const op of pas) {
      // Un élément retiré a déjà emporté sa trace (`oublier`).
      if (op.type === 'etiquettes' || op.type === 'fond' || op.type === 'supprimer') continue
      const id = op.type === 'creer' ? op.element.id : op.id
      if (op.type === 'creer') traces.set(id, { par, cree: maintenant, modifiePar: par, modifie: maintenant })
      else traces.set(id, { ...traces.get(id), modifiePar: par, modifie: maintenant })
    }
  }

  // Les origines des mises à jour d'ailleurs (le serveur, un autre onglet), suivies le temps qu'on les écoute.
  let suivis = 0
  const suivies = new Set<unknown>()
  const suivreOrigine = (tr: Y.Transaction) => {
    if (tr.local || tr.origin == null || historique.trackedOrigins.has(tr.origin)) return
    historique.addTrackedOrigin(tr.origin)
    suivies.add(tr.origin)
  }

  return {
    lire,
    suivreLesAutres() {
      // Ce qui précède reste un pas à part.
      historique.stopCapturing()
      if (suivis++ === 0) doc.on('beforeTransaction', suivreOrigine)
      let fini = false
      return () => {
        if (fini) return
        fini = true
        historique.stopCapturing()
        if (--suivis > 0) return
        doc.off('beforeTransaction', suivreOrigine)
        for (const o of suivies) historique.removeTrackedOrigin(o)
        suivies.clear()
      }
    },
    ecouter(f) {
      ecouteurs.add(f)
      return () => ecouteurs.delete(f)
    },
    faire(pas, hors) {
      if (pas.length === 0) return
      historique.stopCapturing()
      const avant = historique.undoStack.length
      transaction(() => {
        ecrire(pas)
        marquer(pas)
      }, ORIGINE_GESTE)
      // Le pas que le geste vient d'ouvrir garde ce qu'il fait ailleurs ; un geste qui n'a rien changé n'en ouvre pas.
      if (hors && historique.undoStack.length > avant) historique.undoStack[historique.undoStack.length - 1]!.meta.set(HORS, hors)
      historique.stopCapturing()
      hors?.faire()
    },
    appliquerSeulement(pas) {
      if (pas.length > 0) transaction(() => ecrire(pas), ORIGINE_LIBRE)
    },
    transferer(pas) {
      if (pas.length === 0) return
      const partants = new Set(pas.flatMap((op) => (op.type === 'supprimer' ? [op.element.id] : [])))
      // Hors historique : ce qui arrive, aucun pas ne le retire ; ce qui part, la clé scellée, aucun pas ne le rend.
      transaction(() => {
        ecrire(pas)
        for (const id of partants) {
          sceller(elements as Y.Map<unknown>, id)
          for (const cle of clesEcrites(arbres, id)) sceller(arbres, cle)
        }
      }, ORIGINE_HORS)
      // Le pas encore ouvert est celui du glisser qui vient de quitter la toile : s'il n'écrivait que ce qui part, il ne
      // ferait plus rien qu'un Annuler pour rien, et il part avec. Sinon il reste, sans plus pouvoir rendre les partants.
      const ouvert = historique.lastChange > 0 ? historique.undoStack.at(-1) : undefined
      if (ouvert && partants.size > 0 && neToucheQue(ouvert, partants)) {
        historique.undoStack.pop()
        prevenir()
      }
      // De même des pas déjà fermés qui n'écrivaient qu'eux (leur création, un déplacement), à annuler ou à rétablir :
      // Yjs les sauterait, mais l'en-tête les compterait encore, et Annuler resterait allumé pour rien.
      if (partants.size > 0) {
        let oublies = false
        for (const pile of [historique.undoStack, historique.redoStack]) {
          for (let i = pile.length - 1; i >= 0; i--) {
            if (!ecritUnDe(pile[i]!, partants) || !neToucheQue(pile[i]!, partants)) continue
            pile.splice(i, 1)
            oublies = true
          }
        }
        if (oublies) prevenir()
      }
      // Ce qui continue (le glisser qui reprend dans l'autre toile, ou ici à l'arrivée) fait un pas neuf.
      historique.stopCapturing()
    },
    inscrire(pas) {
      if (pas.length > 0) {
        // Revenir au début du geste, puis le refaire : le pas contient tout le glisser, et annuler ramène au début.
        transaction(() => ecrire(pas.toReversed().map(inverse)), ORIGINE_LIBRE)
        transaction(() => {
          ecrire(pas)
          marquer(pas)
        }, ORIGINE_GESTE)
      }
      historique.stopCapturing()
    },
    trace(id) {
      return traces.get(id)
    },
    texte(id) {
      const deja = textes.get(id)
      if (deja) return deja
      transaction(() => textes.set(id, new Y.XmlFragment()), ORIGINE_HORS)
      return textes.get(id)!
    },
    ligne(id) {
      const deja = lignes.get(id)
      if (deja) return deja
      transaction(() => lignes.set(id, new Y.Text()), ORIGINE_HORS)
      return lignes.get(id)!
    },
    corriger(pas) {
      if (pas.length === 0) return
      // Toujours hors de l'historique, qui n'en voit rien : ni un pas de plus, ni de quoi vider ce qu'on peut rétablir,
      // ni la fin du geste en cours (un glisser, une saisie), qui continue de s'écrire dans son pas. La passation se
      // fait dans la transaction même : Yjs ne fusionne pas une entrée qui a passé la main.
      transaction(() => {
        const remplacees = entreesDe(pas)
        ecrire(pas)
        passerLaMain(remplacees)
      }, ORIGINE_HORS)
    },
    remplacer(t) {
      transaction(() => {
        if (t.titre !== (meta.get('titre') ?? '')) meta.set('titre', t.titre)
        if (t.couleur !== meta.get('couleur')) {
          if (t.couleur === undefined) meta.delete('couleur')
          else meta.set('couleur', t.couleur)
        }
        const etiquettes = t.etiquettes ?? []
        if (JSON.stringify(etiquettes) !== JSON.stringify(etiquettesStockees())) {
          if (etiquettes.length > 0) meta.set('etiquettes', etiquettes)
          else meta.delete('etiquettes')
        }
        if (JSON.stringify(t.fond) !== JSON.stringify(fondStocke())) {
          if (t.fond) meta.set('fond', t.fond)
          else meta.delete('fond')
        }
        if ((t.dossier === true) !== (meta.get('dossier') === true)) {
          if (t.dossier) meta.set('dossier', true)
          else meta.delete('dossier')
        }
        const ordre = (t.ordre ?? []).slice(0, ORDRE_MAX)
        if (JSON.stringify(ordre) !== JSON.stringify(ordreStocke())) {
          if (ordre.length > 0) meta.set('ordre', ordre)
          else meta.delete('ordre')
        }
        const voulus = new Set(t.elements.map((e) => e.id))
        // Ce que la toile ne sait pas lire n'est pas dans `t` : ce n'est pas une raison de l'effacer.
        for (const cle of [...elements.keys()]) {
          if (voulus.has(cle) || !lisible(cle)) continue
          elements.delete(cle)
          // Un élément retiré emporte son texte, et une carte ses sujets.
          oublier(cle)
        }

        const actuel = [...elements.keys()]
          .flatMap((cle) => {
            const s = lisible(cle)
            return s ? [{ id: cle, plan: s.plan }] : []
          })
          .sort((a, b) => comparerOrdre(a.plan, b.plan) || comparerOrdre(a.id, b.id))
        const plans = plansPour(actuel, t.elements.map((e) => e.id))
        for (const e of t.elements) {
          const brut = lisible(e.id)
          const plan = plans.get(e.id) ?? brut?.plan
          if (plan === undefined) continue
          if (aPart(e.contenu)) {
            // Une carte : ses sujets vont dans `arbres`, l'élément garde le reste (un fichier : ses corrections).
            const avant = brut ? assembler(sansPlan(brut), e.id) : undefined
            ecrireDifference(arbres, e.id, avant?.contenu.type === e.contenu.type ? avant.contenu : {}, e.contenu)
            const stocke = { ...e, contenu: sansDicos(e.contenu) }
            if (!brut || plan !== brut.plan || JSON.stringify(sansPlan(brut)) !== JSON.stringify(stocke)) elements.set(e.id, { ...stocke, plan })
            continue
          }
          const change = !brut || reperes.get(e.id)?.element !== e && JSON.stringify(sansPlan(brut)) !== JSON.stringify(e)
          if (change || plan !== brut?.plan) elements.set(e.id, { ...e, plan })
        }
      }, ORIGINE_LIBRE)
    },
    annuler: () => historique.undo() !== null,
    retablir: () => historique.redo() !== null,
    peutAnnuler: () => historique.undoStack.length > 0,
    peutRetablir: () => historique.redoStack.length > 0,
    detruire() {
      elements.unobserveDeep(changer)
      arbres.unobserve(changer)
      index.detruire()
      meta.unobserve(changer)
      doc.off('beforeTransaction', suivreOrigine)
      historique.destroy()
      ecouteurs.clear()
    },
  }
}
