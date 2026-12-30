import { PDFDict, PDFDocument, PDFName, PDFString } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { corriger, fluxDe, lire, livret, moteurDe, texteDe } from './fauxLivret'

/** Un titre, un paragraphe de trois lignes avec un mot en gras, une légende dessous ; un filet et une image de rien. */
const PAGE = `0.1 0.3 0.2 rg BT /F2 18 Tf 40 250 Td (Le potager) Tj ET
q 1 0 0 RG 40 240 m 360 240 l S Q
0 g BT /F1 10 Tf 12 TL 40 210 Td (On garde les graines au sec jusqu'en mars, puis on les) Tj
T* (pose en ) Tj /F2 10 Tf (terrines) Tj /F1 10 Tf (, deux par case, sans jamais les tasser.) Tj
T* (La lev\\351e prend dix jours.) Tj ET
0.5 g BT /F3 8 Tf 40 150 Td (Voir la page 12) Tj ET`

describe('les passages d’une page', () => {
  it('un titre, un paragraphe entier avec ses styles, une légende', async () => {
    const { passages, refus } = await (await moteurDe(await livret([PAGE]))).page(1)
    expect(refus).toBeUndefined()
    expect(passages.map((p) => p.texte)).toEqual(['Le potager', 'On garde les graines au sec jusqu\'en mars, puis on les pose en terrines, deux par case, sans jamais les tasser. La levée prend dix jours.', 'Voir la page 12'])
    const [titre, corps, legende] = passages
    expect(titre!.styles[0]).toMatchObject({ taille: 18, couleur: '#1a4c33' })
    expect(corps!.segments.map((s) => [s.texte.trim(), s.style]).filter(([, style]) => style === 1)).toEqual([['terrines', 1]])
    expect(corps!).toMatchObject({ nombreDeLignes: 3, interligne: 12, plie: true, alignement: 'gauche' })
    // Où commence chaque ligne : l'éditeur coupe aux mêmes endroits.
    expect(corps!.debuts.map((d) => corps!.texte.slice(d, d + 4))).toEqual(['pose', 'La l'])
    expect(legende!.styles[0]!.police.genre).toBe('serif')
    // Le paragraphe peut descendre jusqu'à la légende, pas plus bas.
    expect(corps!.limiteBas).toBeGreaterThan(corps!.cadre.y + corps!.cadre.h)
    expect(corps!.limiteBas).toBeLessThanOrEqual(legende!.cadre.y + 1)
  })

  it('un sous-titre centré le reste quand il s’allonge ; une ligne au bord de sa colonne garde sa gauche', async () => {
    // « Carnet » fait 32,8 points en Helvetica 10, « Le potager » 91 en gras 18 : tous deux centrés sur 200.
    const couverture = 'BT /F2 18 Tf 154 200 Td (Le potager) Tj ET BT /F1 10 Tf 184.7 170 Td (Carnet) Tj ET'
    const m = await moteurDe(await livret([couverture, PAGE]))
    const carnet = (await m.page(1)).passages[1]!
    expect(carnet.alignement).toBe('centre')
    const corrections = { a: corriger(1, carnet, 'Carnet de semis, saison d\'hiver et de printemps') }
    // Son contour à l'écran le suit : il a poussé des deux côtés.
    const ecrit = (await m.pageCorrigee(1, corrections))!.etats.get('a')!.cadre!
    expect(ecrit.x).toBeLessThan(carnet.cadre.x - 50)
    expect(ecrit.x + ecrit.l / 2).toBeCloseTo(carnet.cadre.x + carnet.cadre.l / 2, 0)
    const { octets } = await m.documentCorrige(corrections)
    const relu = (await (await moteurDe(octets)).page(1)).passages[1]!
    expect(relu.nombreDeLignes).toBe(1)
    expect(relu.cadre.x + relu.cadre.l / 2).toBeCloseTo(carnet.cadre.x + carnet.cadre.l / 2, 0)
    expect((await m.page(2)).passages.map((p) => p.alignement)).toEqual(['gauche', 'gauche', 'gauche'])
  })

  it('une page sans texte, ou qui n’a que des puces, le dit', async () => {
    const m = await moteurDe(await livret(['q 1 0 0 rg 40 40 100 100 re f Q', 'BT /F1 10 Tf 40 200 Td (\\225) Tj 0 -14 Td (\\225) Tj ET']))
    expect(await m.page(1)).toMatchObject({ passages: [], refus: 'sans-texte' })
    expect(await m.page(2)).toMatchObject({ passages: [], refus: 'sans-texte' })
  })

  it('un document chiffré se refuse', async () => {
    const octets = await livret([PAGE], (doc) => {
      doc.context.trailerInfo.Encrypt = doc.context.register(doc.context.obj({ Filter: 'Standard', V: 1, R: 2, O: PDFString.of('x'.repeat(32)), U: PDFString.of('x'.repeat(32)), P: -4 }))
    })
    const { MoteurCorrection } = await import('./moteur')
    await expect(MoteurCorrection.ouvrir(async () => octets, { numPages: 1, getPage: async () => null }, {}, null as never)).rejects.toMatchObject({ refus: 'protege' })
    await expect(MoteurCorrection.ouvrir(async () => new Uint8Array([1, 2, 3]), { numPages: 1, getPage: async () => null }, {}, null as never)).rejects.toMatchObject({ refus: 'illisible' })
  })
})

describe('le document corrigé', () => {
  it('porte le nouveau texte, et plus du tout l’ancien ; le reste de la page ne bouge pas', async () => {
    const original = await livret([PAGE, PAGE])
    const intact = original.slice()
    const m = await moteurDe(original)
    const { passages } = await m.page(1)
    const corps = passages[1]!
    const apres = corps.segments.map((s) => ({ ...s, texte: s.texte.replace('graines', 'semences').replace('dix', 'douze') }))
    const { octets, restees } = await m.documentCorrige({ a: corriger(1, corps, apres) })
    expect(restees).toEqual([])
    const texte = (await texteDe(octets)).replace(/\s+/g, ' ')
    expect(texte).toContain('On garde les semences au sec')
    expect(texte).toContain('prend douze jours')
    expect(texte).not.toMatch(/graines|dix jours/)
    // Ni caché dans le flux : la première page ne porte plus que la deuxième d'origine, qui l'a gardé une fois.
    expect((await fluxDe(octets)).match(/graines/g)).toHaveLength(1)
    expect(await texteDe(octets, 2)).toBe(await texteDe(original, 2))
    // Le titre, le filet et la légende sont où ils étaient, à l'octet près.
    for (const garde of ['(Le potager) Tj', 'q 1 0 0 RG 40 240 m 360 240 l S Q', '40 150 Td (Voir la page 12) Tj']) expect(await fluxDe(octets)).toContain(garde)
    // Le fichier d'origine n'a pas changé.
    expect(original).toEqual(intact)

    // Relu, le paragraphe est à sa place, le gras avec lui.
    const relu = (await (await moteurDe(octets)).page(1)).passages[1]!
    expect(relu.cadre.x).toBeCloseTo(corps.cadre.x, 1)
    expect(relu.base).toBeCloseTo(corps.base, 1)
    expect(relu.segments.find((s) => s.style === 1)?.texte.trim()).toBe('terrines')
  })

  it('un texte réécrit tel quel garde ses lignes', async () => {
    const m = await moteurDe(await livret([PAGE]))
    const { passages } = await m.page(1)
    const corrections = Object.fromEntries(passages.map((p, i) => [`c${i}`, corriger(1, p, p.segments)]))
    const page = await m.pageCorrigee(1, corrections)
    const relus = (await (await moteurDe(page!.octets)).page(1)).passages
    expect(relus.map((p) => [p.texte, p.debuts])).toEqual(passages.map((p) => [p.texte, p.debuts]))
    expect([...page!.etats.values()].every((e) => !e.depasse && !e.absentes && !e.remplacees)).toBe(true)
  })

  it('un texte trop long pour sa place est écrit, et signalé', async () => {
    const m = await moteurDe(await livret([PAGE]))
    const corps = (await m.page(1)).passages[1]!
    const long = `${corps.texte} ${'Un voile protège les jeunes plants du froid. '.repeat(6)}`
    expect((await m.jauger(1, corps, [{ texte: long, style: 0 }])).depasse).toBe(true)
    expect((await m.jauger(1, corps, [{ texte: `${corps.texte} Un voile suffit.`, style: 0 }])).depasse).toBe(false)
    const page = await m.pageCorrigee(1, { a: corriger(1, corps, long) })
    expect(page!.etats.get('a')!.depasse).toBe(true)
    expect((await texteDe(page!.octets)).match(/protège/g)).toHaveLength(6)
  })

  it('un passage vidé s’en va', async () => {
    const m = await moteurDe(await livret([PAGE]))
    const legende = (await m.page(1)).passages[2]!
    const { octets } = await m.documentCorrige({ a: corriger(1, legende, '') })
    expect(await texteDe(octets)).not.toContain('page 12')
    expect(await texteDe(octets)).toContain('Le potager')
  })

  it('une lettre que la police n’a pas vient d’une police proche, et c’est dit ; une lettre introuvable aussi', async () => {
    const m = await moteurDe(await livret([PAGE]))
    const titre = (await m.page(1)).passages[0]!
    const etat = await m.jauger(1, titre, [{ texte: 'Le potager de Łódź', style: 0 }])
    expect(etat.absentes).toBe('')
    expect((await m.jauger(1, titre, [{ texte: 'Le potager 菜', style: 0 }])).absentes).toBe('菜')
    const { octets } = await m.documentCorrige({ a: corriger(1, titre, 'Le potager de Łódź') })
    expect(await texteDe(octets)).toContain('Le potager de Łódź')
    // Helvetica a sa pareille, Arimo : rien à dire. Une police sans pareille le dit.
    expect(etat.remplacees).toBe('')
    const rare = await moteurDe(await livret([PAGE], (doc, pages) => doc.context.lookup(pages[0]!.Resources()!.lookup(PDFName.of('Font'), PDFDict).get(PDFName.of('F2')), PDFDict).set(PDFName.of('BaseFont'), PDFName.of('Bodoni-Bold'))))
    expect((await rare.jauger(1, (await rare.page(1)).passages[0]!, [{ texte: 'Le potager de Łódź', style: 0 }])).remplacees).toContain('Ł')
  })

  it('une correction qui ne trouve pas son passage reste de côté, les autres s’écrivent', async () => {
    const m = await moteurDe(await livret([PAGE]))
    const [titre, corps] = (await m.page(1)).passages
    const perdue = { ...corriger(1, corps!, 'Perdue'), cadre: [0.8, 0.9, 0.1, 0.05] as [number, number, number, number] }
    const { octets, restees } = await m.documentCorrige({ a: corriger(1, titre!, 'Le verger'), b: perdue, c: { ...perdue, page: 9 } })
    expect(restees).toEqual(['b', 'c'])
    expect(await texteDe(octets)).toContain('Le verger')
    expect(await m.pageCorrigee(1, { b: perdue })).toBeNull()
  })

  it('l’ancien texte ne survit ni dans un ActualText, ni dans le sommaire', async () => {
    const balise = '/Span <</ActualText (Le potager)>> BDC BT /F2 18 Tf 40 250 Td (Le potager) Tj ET EMC BT /F1 10 Tf 40 200 Td (Suite) Tj ET'
    const octets = await livret([balise], (doc, pages) => {
      const ctx = doc.context
      const [racine, titre] = [ctx.nextRef(), ctx.nextRef()]
      ctx.assign(racine, ctx.obj({ Type: 'Outlines', First: titre, Last: titre, Count: 1 }))
      ctx.assign(titre, ctx.obj({ Title: PDFString.of('Le potager'), Parent: racine, Dest: [doc.getPage(0).ref, 'Fit'] }))
      doc.catalog.set(PDFName.of('Outlines'), racine)
      expect(pages).toHaveLength(1)
    })
    const m = await moteurDe(octets)
    const titre = (await m.page(1)).passages.find((p) => p.texte === 'Le potager')!
    const corrige = (await m.documentCorrige({ a: corriger(1, titre, 'Le verger') })).octets
    expect(await fluxDe(corrige)).not.toContain('potager')
    expect((await (await lire(corrige)).getOutline())!.map((o) => o.title)).toEqual(['Le verger'])
    expect(new TextDecoder('latin1').decode(corrige)).not.toContain('Le potager')
  })
})

describe('la page corrigée à montrer', () => {
  it('est seule dans son document, sans ce qui la relie aux autres', async () => {
    const m = await moteurDe(
      await livret([PAGE, PAGE, PAGE], (doc, pages) => {
        const lien = doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 10, 10], Dest: [doc.getPage(2).ref, 'Fit'] })
        pages[0]!.set(PDFName.of('Annots'), doc.context.obj([doc.context.register(lien)]))
      }),
    )
    const titre = (await m.page(1)).passages[0]!
    const seule = await PDFDocument.load((await m.pageCorrigee(1, { a: corriger(1, titre, 'Le verger') }))!.octets)
    expect(seule.getPageCount()).toBe(1)
    const pages = seule.context.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFDict && o.get(PDFName.of('Type')) === PDFName.of('Page'))
    expect(pages).toHaveLength(1)
  })
})
