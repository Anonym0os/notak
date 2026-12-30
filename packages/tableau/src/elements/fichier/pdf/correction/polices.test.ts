import { describe, expect, it, vi } from 'vitest'
import { ALPHABETS, GRAISSES, Polices, fichierDuRepli, lireNomDePolice, repliDe } from './polices'
import { policesDuDisque } from './fauxLivret'
import { lireSfnt } from './sfnt'

const police = (nom: string, genre: 'sans' | 'serif' | 'fixe' = 'sans') => ({ nom, genre, gras: false, italique: false })

describe('la police qui prend le relais', () => {
  it('se lit dans le nom que le PDF donne à la sienne', () => {
    expect(lireNomDePolice('ABCDEF+Inter24pt-SemiBoldItalic')).toEqual({ famille: 'inter', graisse: 600, italique: true })
    expect(lireNomDePolice('ArialMT')).toMatchObject({ famille: 'arial', graisse: 400 })
    expect(lireNomDePolice('TimesNewRomanPS-BoldMT')).toMatchObject({ famille: 'timesnewroman', graisse: 700 })
  })

  it('est la même, ou celle de mêmes largeurs ; sinon la plus proche du genre, et ce n’est pas la pareille', () => {
    expect(repliDe(police('XXXXXX+Inter-Regular'))).toEqual({ famille: 'inter', graisse: 400, italique: false, pareille: true })
    expect(repliDe(police('Helvetica-Bold'))).toMatchObject({ famille: 'arimo', graisse: 700, pareille: true })
    expect(repliDe(police('Calibri'))).toMatchObject({ famille: 'carlito', pareille: true })
    expect(repliDe(police('Bodoni', 'serif'))).toMatchObject({ famille: 'tinos', pareille: false })
    expect(repliDe(police('Monaco', 'fixe'))).toMatchObject({ famille: 'cousine', pareille: false })
  })

  it('existe dans son paquet, et se lit : ses lettres, leur largeur', async () => {
    const polices = policesDuDisque()
    for (const [famille, graisses] of Object.entries(GRAISSES)) {
      for (const graisse of graisses) expect((await polices.pour({ famille, graisse, italique: false, pareille: true }, 'Été')).length, `${famille} ${graisse}`).toBeGreaterThan(0)
    }
    // L'alphabet étendu ne se demande que s'il le faut.
    const inter = { famille: 'inter', graisse: 400, italique: false, pareille: true }
    expect((await polices.pour(inter, 'abc')).map((p) => p.fichier)).toEqual([fichierDuRepli(inter, ALPHABETS[0])])
    expect(await polices.pour(inter, 'Łódź')).toHaveLength(2)
    expect(lireSfnt(new Uint8Array(40))).toBeNull()
  })

  it('hors ligne, ne bloque rien, et se redemande', async () => {
    const charger = vi.fn(async (): Promise<Uint8Array> => Promise.reject(new Error('hors ligne')))
    const p = new Polices(charger)
    const r = repliDe(police('Arial'))
    expect(await p.pour(r, 'a')).toEqual([])
    const appels = charger.mock.calls.length
    await p.pour(r, 'a')
    expect(charger.mock.calls.length).toBeGreaterThan(appels)
  })
})
