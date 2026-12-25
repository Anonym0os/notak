import { generateKeyPairSync, verify } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { APP_APPLE } from '../apps/serveur/src/lienApp.ts'
import { EQUIPE, IDENTIFIANT, droitsHorsDuProfil, identifiants, identiteInstalleur, jeton, numeroDeBuild, pathAvecRsyncApple } from './livrer.ts'

describe('la clé App Store Connect', () => {
  it('vient de l’environnement, sinon du fichier, sinon manque', () => {
    expect(identifiants({ APPLE_API_KEY: ' K1 ', APPLE_API_ISSUER: 'E1' }, null, '/m')).toEqual({ cle: 'K1', emetteur: 'E1', chemin: '/m/.appstoreconnect/private_keys/AuthKey_K1.p8' })
    expect(identifiants({}, JSON.stringify({ cle: 'K2', emetteur: 'E2' }), '/m')?.cle).toBe('K2')
    expect(identifiants({ APPLE_API_KEY_PATH: '/ailleurs.p8' }, JSON.stringify({ cle: 'K2', emetteur: 'E2' }), '/m')?.chemin).toBe('/ailleurs.p8')
    expect(identifiants({}, 'pas du json', '/m')).toBeNull()
    expect(identifiants({ APPLE_API_KEY: 'K' }, null, '/m')).toBeNull()
  })
})

describe('le numéro de build', () => {
  it('est l’heure UTC, AAAAMMJJHHMM, et ne fait que croître', () => {
    expect(numeroDeBuild(new Date(Date.UTC(2026, 10, 4, 9, 5)))).toBe('202611040905')
    expect(Number(numeroDeBuild(new Date(Date.UTC(2027, 0, 1))))).toBeGreaterThan(Number(numeroDeBuild(new Date(Date.UTC(2026, 11, 31, 23, 59)))))
  })
})

describe('le certificat de l’installeur du Mac', () => {
  it('se lit dans security find-identity, pour l’équipe seulement', () => {
    const sortie = `  1) AAA "Apple Distribution: Silak (2MLG399MFA)"
  2) BBB "3rd Party Mac Developer Installer: Silak (2MLG399MFA)"
  3) CCC "Mac Installer Distribution: Autre (XXXXXXXXXX)"`
    expect(identiteInstalleur(sortie)).toBe('3rd Party Mac Developer Installer: Silak (2MLG399MFA)')
    expect(identiteInstalleur(sortie, 'XXXXXXXXXX')).toBe('Mac Installer Distribution: Autre (XXXXXXXXXX)')
    expect(identiteInstalleur('  1) AAA "Apple Distribution: Silak (2MLG399MFA)"')).toBeNull()
  })
})

describe('le jeton', () => {
  it('est un JWT ES256 de vingt minutes, que vérifie la clé publique', () => {
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
    const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
    const j = jeton({ cle: 'K', emetteur: 'E', chemin: '' }, pem, 1_000_000_000)
    const [tete, corps, signature] = j.split('.')
    expect(JSON.parse(Buffer.from(tete, 'base64url').toString())).toEqual({ alg: 'ES256', kid: 'K', typ: 'JWT' })
    expect(JSON.parse(Buffer.from(corps, 'base64url').toString())).toEqual({ iss: 'E', iat: 1_000_000, exp: 1_001_200, aud: 'appstoreconnect-v1' })
    expect(verify('sha256', Buffer.from(`${tete}.${corps}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url'))).toBe(true)
  })
})

describe('le PATH des constructions', () => {
  it('met en tête le dossier du rsync d’Apple, une fois, et garde le reste dans son ordre', () => {
    expect(pathAvecRsyncApple('/opt/homebrew/bin:/usr/bin:/bin', '/tmp/r')).toBe('/tmp/r:/opt/homebrew/bin:/usr/bin:/bin')
    expect(pathAvecRsyncApple('/tmp/r:/opt/homebrew/bin', '/tmp/r')).toBe('/tmp/r:/opt/homebrew/bin')
    expect(pathAvecRsyncApple(undefined, '/tmp/r')).toBe('/tmp/r')
  })
})

describe('les droits de l’app et son profil', () => {
  const profil = (...cles: string[]) => `<dict><key>Entitlements</key><dict>${cles.map((c) => `<key>${c}</key><array/>`).join('')}</dict></dict>`

  it('dit les droits que le profil n’accorde pas, et eux seuls', () => {
    const droits = profil('com.apple.security.app-sandbox', 'com.apple.developer.associated-domains', 'com.apple.developer.icloud-services')
    expect(droitsHorsDuProfil(droits, profil('com.apple.developer.icloud-services'))).toEqual(['com.apple.developer.associated-domains'])
    expect(droitsHorsDuProfil(droits, profil('com.apple.developer.icloud-services', 'com.apple.developer.associated-domains'))).toEqual([])
    // Un profil illisible n'accorde rien.
    expect(droitsHorsDuProfil(droits, '')).toHaveLength(2)
  })

  it('le serveur confie ses liens à l’app telle qu’elle est signée et livrée', () => {
    expect(APP_APPLE).toBe(`${EQUIPE}.${IDENTIFIANT}`)
  })

  it('le Mac, l’iPhone et l’iPad demandent le même domaine : celui dont les liens https s’ouvrent dans l’app', () => {
    for (const f of ['Notak.boutique.entitlements', 'gen/apple/notak-bureau_iOS/notak-bureau_iOS.entitlements']) {
      const plist = readFileSync(new URL(`../apps/bureau/src-tauri/${f}`, import.meta.url), 'utf8')
      expect(/<key>com\.apple\.developer\.associated-domains<\/key>\s*<array>\s*<string>([^<]*)<\/string>\s*<\/array>/.exec(plist)?.[1], f).toBe('applinks:notak.silak.fr')
    }
  })
})
