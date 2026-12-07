import * as Y from 'yjs'
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate } from 'y-protocols/awareness'
import { describe, expect, it } from 'vitest'
import { type Connexion, type Reseau, creerEspaceDistant, memesPresences, presenceDe } from './espaceDistant'

const utilisateur = { id: 'u1', nom: 'Samy', couleur: '#2f6feb' }

function faux() {
  const connectes: string[] = []
  const declares: string[] = []
  let echecs = 0
  const reseau: Reseau = {
    connecter(id): Connexion {
      connectes.push(id)
      return { awareness: null, lectureSeule: () => false, refuse: () => false, synchronise: () => true, detruire() {} }
    },
    async declarer(id) {
      if (echecs-- > 0) throw new Error('hors ligne')
      declares.push(id)
    },
  }
  return { reseau, connectes, declares, echouer: (n: number) => (echecs = n) }
}

const attendre = () => new Promise((r) => setTimeout(r, 5))

describe('espace distant', () => {
  it('rend l’id tout de suite et ne se relie au serveur qu’après la déclaration', async () => {
    const f = faux()
    const e = creerEspaceDistant({ racine: 'R', utilisateur, reseau: f.reseau })
    const id = e.creerTableau('Idées', 'R')
    expect(e.tableau(id)?.titre).toBe('Idées')
    expect(f.connectes).not.toContain(id)
    await attendre()
    expect(f.declares).toEqual([id])
    expect(f.connectes).toContain(id)
    e.detruire()
  })

  it('réessaie une déclaration qui échoue', async () => {
    const f = faux()
    f.echouer(2)
    const e = creerEspaceDistant({ racine: 'R', utilisateur, reseau: f.reseau, delaiReprise: 1 })
    const id = e.creerTableau('Idées')
    await attendre()
    await attendre()
    expect(f.declares).toEqual([id])
    e.detruire()
  })

  it('reprend les déclarations restées en route', async () => {
    const f = faux()
    let gardees = [{ id: 'X', titre: 'Resté' }]
    const e = creerEspaceDistant({
      racine: 'R',
      utilisateur,
      reseau: f.reseau,
      memoire: { lire: () => gardees, ecrire: (d) => (gardees = d) },
    })
    await attendre()
    expect(f.declares).toEqual(['X'])
    expect(gardees).toEqual([])
    e.detruire()
  })

  it('tient le chemin des tableaux par lesquels on est entré', () => {
    const e = creerEspaceDistant({ racine: 'R', utilisateur, reseau: faux().reseau })
    e.entrer?.('A', 'R')
    e.entrer?.('B', 'A')
    expect(e.chemin('B')).toEqual(['R', 'A', 'B'])
    expect(e.parent('B')).toBe('A')
    // Revenir en arrière par un renvoi ne retourne pas le chemin.
    e.entrer?.('A', 'B')
    e.entrer?.('R', 'B')
    expect(e.chemin('B')).toEqual(['R', 'A', 'B'])
    expect(e.parent('R')).toBeNull()
    expect(e.chemin('Z')).toEqual(['Z'])
    e.detruire()
  })

  it('prend le chemin où un tableau est rangé, au lieu de celui par lequel on y est venu, et le dit', () => {
    const e = creerEspaceDistant({ racine: 'R', utilisateur, reseau: faux().reseau })
    let n = 0
    e.ecouter(() => n++)
    // Venu de Z (une notification, un lien dans une note) : le chemin appris en naviguant passe par lui.
    e.entrer?.('Z', 'R')
    e.entrer?.('B', 'Z')
    expect(e.chemin('B')).toEqual(['R', 'Z', 'B'])
    e.poserChemin?.('B', ['R', 'A'])
    expect([e.chemin('B'), e.parent('B'), n]).toEqual([['R', 'A', 'B'], 'A', 1])
    // Rien de neuf : personne n'est prévenu.
    e.poserChemin?.('B', ['R', 'A'])
    expect(n).toBe(1)
    // Un partage dont on ne lit pas le haut commence à lui, même si on y était venu d'ailleurs.
    e.entrer?.('P', 'B')
    e.entrer?.('Q', 'P')
    e.poserChemin?.('Q', ['P'])
    expect(e.chemin('Q')).toEqual(['P', 'Q'])
    // Une boucle ne se pose pas.
    e.poserChemin?.('A', ['R', 'A'])
    expect(e.chemin('A')).toEqual(['R', 'A'])
    e.detruire()
  })

  it('lit le titre d’un renvoi dans le document cible', () => {
    const e = creerEspaceDistant({ racine: 'R', utilisateur, reseau: faux().reseau })
    let n = 0
    e.ecouter(() => n++)
    const id = e.creerTableau('Voyage')
    e.renommer(id, 'Voyage 2027')
    expect(e.tableau(id)?.titre).toBe('Voyage 2027')
    expect(n).toBeGreaterThan(0)
    e.detruire()
  })
})

describe('état d’envoi', () => {
  it('dit si ce qu’on a fait est reçu, en route, ou gardé faute de réseau', () => {
    const lien = { enLigne: true, enAttente: false }
    const reseau: Reseau = {
      connecter: (): Connexion => ({
        awareness: null,
        lectureSeule: () => false,
        refuse: () => false,
        synchronise: () => true,
        enLigne: () => lien.enLigne,
        enAttente: () => lien.enAttente,
        detruire() {},
      }),
      declarer: async () => {},
    }
    const e = creerEspaceDistant({ racine: 'R', utilisateur, reseau })
    const rendre = e.retenir!('R')
    expect(e.envoi!('R')).toBe('enregistre')
    lien.enAttente = true
    expect(e.envoi!('R')).toBe('envoi')
    lien.enLigne = false
    expect(e.envoi!('R')).toBe('hors-ligne')
    // Un tableau qu'on n'a pas ouvert n'a pas de lien : rien n'en est parti.
    expect(e.envoi!('X')).toBe('hors-ligne')
    rendre()
    e.detruire()
  })
})

describe('photo et couleur du compte dans la présence', () => {
  it('relit la photo d’un autre client, et l’écarte si elle est vide ou n’est pas du texte', () => {
    const base = { id: 'a', nom: 'A', couleur: '#fff' }
    expect(presenceDe(1, { utilisateur: { ...base, photo: 'f1' } })?.utilisateur).toEqual({ ...base, photo: 'f1' })
    expect(presenceDe(1, { utilisateur: { ...base, photo: '' } })?.utilisateur).toEqual(base)
    expect(presenceDe(1, { utilisateur: { ...base, photo: 7 } })?.utilisateur).toEqual(base)
  })

  it('un compte qui change de couleur ou de photo le dit aussitôt sur ses tableaux ouverts', () => {
    const awareness = new Awareness(new Y.Doc())
    const reseau: Reseau = {
      connecter: (): Connexion => ({ awareness, lectureSeule: () => false, refuse: () => false, synchronise: () => true, detruire() {} }),
      async declarer() {},
    }
    const e = creerEspaceDistant({ racine: 'R', utilisateur, reseau })
    e.retenir?.('R')
    e.magasin('R')
    expect(awareness.getLocalState()?.utilisateur).toEqual(utilisateur)
    e.changerUtilisateur({ ...utilisateur, couleur: '#112233', photo: 'f9' })
    expect(awareness.getLocalState()?.utilisateur).toEqual({ ...utilisateur, couleur: '#112233', photo: 'f9' })
    e.detruire()
  })
})

describe('presenceDe', () => {
  it('garde ce qui est bien formé et écarte le reste', () => {
    expect(presenceDe(3, { utilisateur: { id: 'a', nom: 'A', couleur: '#fff' }, curseur: { x: 1, y: 2 }, selection: ['x', 4], edition: 'x' })).toEqual({
      client: 3,
      utilisateur: { id: 'a', nom: 'A', couleur: '#fff' },
      curseur: { x: 1, y: 2 },
      selection: ['x'],
      edition: 'x',
    })
    expect(presenceDe(3, { curseur: null })).toBeNull()
    expect(presenceDe(3, { utilisateur: { id: 'a', nom: 'A', couleur: '#fff' }, curseur: { x: 'a' }, edition: 4 })).toMatchObject({ curseur: null, edition: null })
  })
})

describe('faire lâcher un élément à quelqu’un', () => {
  it('la demande de A arrive chez B une seule fois, et seulement chez lui', () => {
    const [aa, ab] = [new Awareness(new Y.Doc()), new Awareness(new Y.Doc())]
    // Ce que dit l'un à l'autre, comme le ferait le serveur.
    for (const [de, vers] of [[aa, ab], [ab, aa]] as const)
      de.on('update', ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origine: unknown) => {
        if (origine !== 'distant') applyAwarenessUpdate(vers, encodeAwarenessUpdate(de, [...added, ...updated, ...removed]), 'distant')
      })
    const monter = (awareness: Awareness) => {
      const reseau: Reseau = {
        connecter: (): Connexion => ({ awareness, lectureSeule: () => false, refuse: () => false, synchronise: () => true, detruire() {} }),
        async declarer() {},
      }
      const e = creerEspaceDistant({ racine: 'R', utilisateur, reseau })
      e.retenir?.('R')
      e.magasin('R')
      return { e, presence: e.presence!('R')! }
    }
    const [a, b] = [monter(aa), monter(ab)]
    const recu: string[][] = []
    b.presence.surDeselection!((ids) => recu.push(ids))
    a.presence.forcerDeselection!(ab.clientID, ['n1'])
    expect(recu).toEqual([['n1']])
    // Un autre signal de A (un curseur) ne rejoue pas la demande.
    a.presence.signaler({ curseur: { x: 1, y: 1 } })
    expect(recu).toHaveLength(1)
    // Une demande suivante repart.
    a.presence.forcerDeselection!(ab.clientID, ['n2'])
    expect(recu).toEqual([['n1'], ['n2']])
    a.e.detruire()
    b.e.detruire()
  })

  // Le ticket « Ralentissement du déplacement sur les mindmaps » (02/12/2026) : chaque mouvement de pointeur, le sien
  // comme celui d'un autre, refaisait toute la toile.
  it('son propre curseur ne prévient personne ; celui d’un autre, si, et la liste change alors', () => {
    const [aa, ab] = [new Awareness(new Y.Doc()), new Awareness(new Y.Doc())]
    for (const [de, vers] of [[aa, ab], [ab, aa]] as const)
      de.on('update', ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origine: unknown) => {
        if (origine !== 'distant') applyAwarenessUpdate(vers, encodeAwarenessUpdate(de, [...added, ...updated, ...removed]), 'distant')
      })
    const monter = (awareness: Awareness, u = utilisateur) => {
      const reseau: Reseau = {
        connecter: (): Connexion => ({ awareness, lectureSeule: () => false, refuse: () => false, synchronise: () => true, detruire() {} }),
        async declarer() {},
      }
      const e = creerEspaceDistant({ racine: 'R', utilisateur: u, reseau })
      e.retenir?.('R')
      e.magasin('R')
      return { e, presence: e.presence!('R')! }
    }
    const a = monter(aa)
    const b = monter(ab, { id: 'u2', nom: 'Geoffrey', couleur: '#f08c00' })
    let prevenu = 0
    a.presence.ecouter(() => prevenu++)
    const avant = a.presence.autres()
    expect(avant.map((p) => p.utilisateur.nom)).toEqual(['Geoffrey'])
    for (let i = 0; i < 5; i++) a.presence.signaler({ curseur: { x: i, y: i } })
    a.presence.signaler({ selection: ['n1'] })
    expect(prevenu).toBe(0)
    expect(a.presence.autres()).toBe(avant)
    b.presence.signaler({ curseur: { x: 3, y: 4 } })
    expect(prevenu).toBe(1)
    expect(a.presence.autres()).not.toBe(avant)
    expect(a.presence.autres()[0]!.curseur).toEqual({ x: 3, y: 4 })
    a.e.detruire()
    b.e.detruire()
  })
})

describe('memesPresences', () => {
  const p = (curseur: { x: number; y: number } | null, selection: string[] = []) => ({ client: 1, utilisateur: { id: 'u', nom: 'U', couleur: '#000' }, curseur, selection, edition: null })
  it('compare tout, ou tout sauf les curseurs', () => {
    expect(memesPresences([p({ x: 1, y: 1 })], [p({ x: 1, y: 1 })])).toBe(true)
    expect(memesPresences([p({ x: 1, y: 1 })], [p({ x: 2, y: 1 })])).toBe(false)
    expect(memesPresences([p({ x: 1, y: 1 })], [p(null)], true)).toBe(true)
    expect(memesPresences([p(null, ['a'])], [p(null, ['b'])], true)).toBe(false)
    expect(memesPresences([p(null)], [], true)).toBe(false)
  })
})
