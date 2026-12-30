// @vitest-environment jsdom
import { act } from 'react'
import { type Root, createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BandeauApp, DELAI_OUVERTURE_MS } from './BandeauApp'
import { allerA } from './chemin'
import { TELECHARGER_APP } from './lienApp'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_0 like Mac OS X)'
const JETON = 'k'.repeat(43)

let hote: HTMLDivElement
let racine: Root
beforeEach(() => {
  localStorage.clear()
  history.replaceState(null, '', '/t/abcdefgh')
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE)
  hote = document.createElement('div')
  document.body.append(hote)
  racine = createRoot(hote)
})
afterEach(() => {
  act(() => racine.unmount())
  hote.remove()
  vi.useRealTimers()
  vi.restoreAllMocks()
  delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__
})

const monter = (el = <BandeauApp />) => act(() => racine.render(el))
const versLApp = () => hote.querySelector<HTMLAnchorElement>('a[href^="notak:"]')
const bouton = (texte: string) => [...hote.querySelectorAll('button')].find((b) => b.textContent === texte)!

describe('la proposition d’ouvrir l’application', () => {
  it('mène à la page qu’on lit, et la suit quand on en change', () => {
    monter()
    expect(versLApp()?.textContent).toBe('Ouvrir dans l’application')
    expect(versLApp()?.getAttribute('href')).toBe(`notak://${location.host}/t/abcdefgh`)
    act(() => allerA('/?dossier=ijklmnop'))
    expect(versLApp()?.getAttribute('href')).toBe(`notak://${location.host}/?dossier=ijklmnop`)
    act(() => allerA('/envoyer'))
    expect(versLApp()).toBeNull()
  })

  it('vaut pour un lien visiteur, et pour une invitation dont la page a retiré le secret de l’adresse', () => {
    history.replaceState(null, '', '/p/abcdefghijklmnop')
    monter()
    expect(versLApp()?.getAttribute('href')).toBe(`notak://${location.host}/p/abcdefghijklmnop`)
    history.replaceState(null, '', '/invitation')
    monter(<BandeauApp key="i" invitation={JETON} />)
    expect(versLApp()?.getAttribute('href')).toBe(`notak://${location.host}/invitation#${JETON}`)
  })

  it('sur notak.app, ouvre l’app sans lui promettre une toile qu’elle n’a pas', () => {
    monter(<BandeauApp local />)
    expect(versLApp()?.getAttribute('href')).toBe('notak://')
    expect(hote.textContent).toContain('Les toiles de ce navigateur restent ici.')
  })

  it('ne paraît ni dans l’app, ni sur un appareil où elle n’existe pas', () => {
    ;(window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {}
    monter()
    expect(hote.childElementCount).toBe(0)
    delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')
    monter(<BandeauApp key="w" />)
    expect(hote.childElementCount).toBe(0)
  })

  it('« Rester dans le navigateur » la range sept jours, pas davantage', () => {
    vi.useFakeTimers({ now: new Date('2026-12-30T12:00:00Z') })
    monter()
    act(() => bouton('Rester dans le navigateur').click())
    expect(versLApp()).toBeNull()
    vi.setSystemTime(new Date('2027-01-06T11:00:00Z'))
    monter(<BandeauApp key="avant" />)
    expect(versLApp()).toBeNull()
    vi.setSystemTime(new Date('2027-01-06T13:00:00Z'))
    monter(<BandeauApp key="apres" />)
    expect(versLApp()).not.toBeNull()
  })

  it('si rien ne s’ouvre, dit où prendre l’app ; si la page a perdu la main, se tait', () => {
    vi.useFakeTimers()
    const main = vi.spyOn(document, 'hasFocus').mockReturnValue(false)
    monter()
    const toucher = () => act(() => void versLApp()!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
    toucher()
    act(() => void vi.advanceTimersByTime(DELAI_OUVERTURE_MS))
    expect(hote.querySelector(`a[href="${TELECHARGER_APP}"]`)).toBeNull()
    main.mockReturnValue(true)
    toucher()
    act(() => void vi.advanceTimersByTime(DELAI_OUVERTURE_MS))
    expect(hote.querySelector(`a[href="${TELECHARGER_APP}"]`)?.textContent).toBe('Télécharger l’application')
    expect(versLApp()?.textContent).toBe('Réessayer')
  })
})
