import { describe, expect, it } from 'vitest'
import { lienPourLApp } from './lienApp'

describe('la page qu’on lit, en lien pour l’app', () => {
  it('la bibliothèque, un dossier, ce qu’il range, une toile, ce qu’on y ouvre en grand', () => {
    for (const suite of ['/', '/?dossier=abcdefgh', '/?dossier=abcdefgh&element=e1', '/t/abcdefgh', '/t/abcdefgh/e/e1', '/t/abcdefgh/e/e1#bloc-7'])
      expect(lienPourLApp(`https://notak.exemple.fr${suite}`), suite).toBe(`notak://notak.exemple.fr${suite}`)
  })

  it('garde le port, et n’accepte une adresse en clair que sur cet ordinateur', () => {
    expect(lienPourLApp('https://notak.exemple.fr:8443/t/abcdefgh')).toBe('notak://notak.exemple.fr:8443/t/abcdefgh')
    expect(lienPourLApp('http://localhost:3005/t/abcdefgh')).toBe('notak://localhost:3005/t/abcdefgh')
    expect(lienPourLApp('http://192.168.1.4:3005/t/abcdefgh')).toBeNull()
  })

  it('laisse tomber le fragment que l’app n’attend pas', () => {
    expect(lienPourLApp('https://notak.exemple.fr/t/abcdefgh#ailleurs')).toBe('notak://notak.exemple.fr/t/abcdefgh')
    expect(lienPourLApp('https://notak.exemple.fr/t/abcdefgh/e/e1#a%20b')).toBe('notak://notak.exemple.fr/t/abcdefgh/e/e1')
  })

  it('un lien visiteur, une invitation à une toile ou à un espace, le dossier d’une fiche', () => {
    for (const suite of ['/p/abcdefghijklmnop', `/invitation#${'k'.repeat(43)}`, '/?invitation=abcdefgh', '/relier?source=crm&cle=societe%3A42&titre=Un%20nom'])
      expect(lienPourLApp(`https://notak.exemple.fr${suite}`), suite).toBe(`notak://notak.exemple.fr${suite}`)
  })

  it('rien pour une page que l’app n’ouvrirait pas', () => {
    for (const suite of ['/espace', '/envoyer', '/bureau/autoriser?user_code=ABCDEFGH', '/?reinitialisation=1&token=abcdefgh', '/relier', '/relier?source=crm', '/p/court', '/p/abcdefghijklmnop?x=1', '/invitation', '/invitation#jeton', '/?invitation=court', '/?dossier=court', '/?dossier=abcdefgh&vue=x', '/?element=e1', '/t/court', '/t/abcdefgh/', '/t/abcdefgh?x=1', '/t/abcdefgh/e/', '/t/abcdefgh/e/e1/x'])
      expect(lienPourLApp(`https://notak.exemple.fr${suite}`), suite).toBeNull()
  })
})
