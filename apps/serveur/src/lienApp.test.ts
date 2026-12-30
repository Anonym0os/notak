import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Monde, monde } from './essai.ts'
import { ASSOCIATION, CHEMIN_ASSOCIATION } from './lienApp.ts'

let web: string
let avecPage: Monde
let sansPage: Monde
beforeAll(() => {
  web = mkdtempSync(join(tmpdir(), 'notak-web-'))
  writeFileSync(join(web, 'index.html'), '<!doctype html><title>Notak</title>')
  avecPage = monde({ dossierWeb: web })
  sansPage = monde()
})
afterAll(() => {
  avecPage.fermer()
  sansPage.fermer()
  rmSync(web, { recursive: true, force: true })
})

/** Les règles d'Apple, réduites à ce que ce fichier emploie : `*` et `?*` dans un chemin ou un paramètre. */
const correspond = (motif: string, texte: string) =>
  new RegExp(`^${motif.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\?/g, '.').replace(/\*/g, '.*')}$`).test(texte)
const ouverteParLApp = (adresse: string) => {
  const u = new URL(adresse, 'https://notak.exemple.fr')
  return ASSOCIATION.applinks.details[0].components.some(
    (c) => correspond(c['/'], u.pathname) && ('#' in c ? correspond(c['#'], u.hash.slice(1)) : true) && Object.entries('?' in c ? c['?'] : {}).every(([nom, motif]) => correspond(motif, u.searchParams.get(nom) ?? '')),
  )
}

describe('les liens confiés à l’app', () => {
  it('le fichier est servi en JSON, sans compte ni détour, que le serveur porte la page ou non', async () => {
    for (const m of [avecPage, sansPage]) {
      const r = await m.appelerBrut(CHEMIN_ASSOCIATION)
      expect(r.status).toBe(200)
      expect(r.headers.get('content-type')).toContain('application/json')
      expect(await r.json()).toEqual(ASSOCIATION)
    }
  })

  it('une toile, ce qu’on y ouvre en grand, un dossier et ce qu’il range', () => {
    for (const a of ['/t/abcdefgh', '/t/abcdefgh/e/e1', '/t/abcdefgh/e/e1#bloc-7', '/?dossier=abcdefgh', '/?dossier=abcdefgh&element=e1']) expect(ouverteParLApp(a), a).toBe(true)
  })

  it('un lien visiteur, une invitation à une toile ou à un espace, le dossier d’une fiche', () => {
    for (const a of ['/p/abcdefghijklmnop', '/invitation#jeton', '/?invitation=abcdefgh', '/relier?source=crm&cle=c']) expect(ouverteParLApp(a), a).toBe(true)
  })

  it('ni la bibliothèque, ni une connexion, ni un nouveau mot de passe : ils restent au navigateur', () => {
    for (const a of ['/', '/?dossier=', '/?reinitialisation=1&token=abcdefgh', '/invitation', '/relier', '/relier?source=crm', '/bureau/autoriser?user_code=ABCDEFGH', '/api/moi', '/api/auth/callback/google', '/api/public/abcdefghijklmnop'])
      expect(ouverteParLApp(a), a).toBe(false)
  })
})
