import { useEffect, useState, useSyncExternalStore } from 'react'
import { useBandeau } from './bandeaux'
import { ecouterAdresse } from './chemin'
import { t } from './langue'
import { TELECHARGER_APP, garderLeNavigateur, lienPourLAppIci, navigateurGarde } from './lienApp'

/** Le temps que le système ouvre l'app : passé ce délai, si la page a encore la main, l'app n'est sans doute pas là. */
export const DELAI_OUVERTURE_MS = 2000

/**
 * « Ouvrir dans l'application », proposé sur chaque page où mène un lien de Notak, dans le navigateur d'un Mac, d'un
 * iPhone ou d'un iPad : une toile, un dossier, un lien visiteur, une invitation, la fiche à relier. Une page web ne sait
 * pas si l'app est installée : si rien ne s'ouvre, le bandeau dit où la prendre. « Rester dans le navigateur » le range
 * pour sept jours ; le menu du compte garde le geste.
 *
 * `invitation` : le jeton de l'invitation affichée, que la page a déjà retiré de l'adresse. `local` : les toiles de ce
 * navigateur (notak.app), que l'app n'a pas ; le lien ne fait alors qu'ouvrir l'app, et le bandeau le dit.
 */
export function BandeauApp({ invitation, local = false }: { invitation?: string | null; local?: boolean }) {
  const bandeau = useBandeau<HTMLElement>()
  const [garde, setGarde] = useState(navigateurGarde)
  const [essais, setEssais] = useState(0)
  const [sansReponse, setSansReponse] = useState(false)
  const lien = useSyncExternalStore(ecouterAdresse, () => lienPourLAppIci({ invitation: invitation ?? null, local }))

  useEffect(() => {
    if (essais === 0) return
    const minuteur = setTimeout(() => {
      if (document.visibilityState === 'visible' && document.hasFocus()) setSansReponse(true)
    }, DELAI_OUVERTURE_MS)
    return () => clearTimeout(minuteur)
  }, [essais])

  if (garde || !lien) return null
  return (
    <aside ref={bandeau} className="bandeau bandeau-app" aria-label={t('app.proposer.titre')}>
      <span role="status">{t(sansReponse ? 'app.proposer.sansReponse' : local ? 'app.proposer.local' : 'app.proposer.page')}</span>
      {sansReponse && (
        <a className="bouton bouton-plein" href={TELECHARGER_APP} target="_blank" rel="noopener noreferrer">
          {t('app.proposer.telecharger')}
        </a>
      )}
      <a className={sansReponse ? 'bouton' : 'bouton bouton-plein'} href={lien} onClick={() => setEssais((n) => n + 1)}>
        {t(sansReponse ? 'app.proposer.reessayer' : local ? 'app.proposer.ouvrir' : 'serveur.versLApp')}
      </a>
      <button
        type="button"
        className="bouton-lien"
        onClick={() => {
          garderLeNavigateur()
          setGarde(true)
        }}
      >
        {t('app.proposer.rester')}
      </button>
    </aside>
  )
}
