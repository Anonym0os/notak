import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve, sep } from 'node:path'
import type { Plugin } from 'vite'

/**
 * Les ressources de pdf.js que la visionneuse et l'aperçu des cartes demandent (`packages/tableau/src/elements/fichier/
 * pdf/ressources.ts`) : les CMaps, les polices standard et le décodeur JPEG 2000 (`wasm/` : le module WebAssembly, et
 * son repli en JavaScript, le seul que la CSP de Notak laisse tourner), servis sous `/pdfjs/` tels que `pdfjs-dist` les
 * livre. En développement, Vite les sert depuis le paquet ; au build, ils sont copiés dans le dossier construit, donc
 * dans l'image Docker et dans l'app de bureau, qui les a hors ligne. Ni CDN ni réseau tiers.
 *
 * S'y ajoutent, sous `/pdfjs/polices/`, les polices de secours des corrections d'un PDF (`pdf/correction/polices.ts`),
 * libres et tirées des paquets `@fontsource` : une lettre que la police du PDF n'a pas s'écrit dans l'une d'elles.
 */

/** Les dossiers de `pdfjs-dist` publiés, et leur place sous `/pdfjs/`. */
export const DOSSIERS_PDF = ['cmaps', 'standard_fonts', 'wasm'] as const
export const PREFIXE_PDF = '/pdfjs/'

/** Les polices de secours et leurs graisses, comme `GRAISSES` de `pdf/correction/polices.ts` (un essai les compare). */
export const POLICES_PDF: Readonly<Record<string, readonly number[]>> = {
  inter: [400, 500, 600, 700],
  'familjen-grotesk': [400, 500, 600, 700],
  arimo: [400, 700],
  tinos: [400, 700],
  cousine: [400, 700],
  carlito: [400, 700],
  caladea: [400, 700],
}
export const ALPHABETS_PDF = ['latin', 'latin-ext'] as const

const depuisLaToile = createRequire(new URL('../../../packages/tableau/package.json', import.meta.url))

/** Le dossier de `pdfjs-dist`, tel que la toile (`@notak/tableau`) le trouve. */
export function racinePdfjs(): string {
  return dirname(depuisLaToile.resolve('pdfjs-dist/package.json'))
}

/** Chaque police de secours : son nom sous `/pdfjs/polices/`, et sa source sur le disque. */
export function policesPdf(): { nom: string; source: string }[] {
  return Object.entries(POLICES_PDF).flatMap(([famille, graisses]) => {
    const dossier = join(dirname(depuisLaToile.resolve(`@fontsource/${famille}/package.json`)), 'files')
    return ALPHABETS_PDF.flatMap((alphabet) =>
      graisses.flatMap((graisse) =>
        ['normal', 'italic'].map((style) => {
          const nom = `${famille}-${alphabet}-${graisse}-${style}.woff`
          return { nom, source: join(dossier, nom) }
        }),
      ),
    )
  })
}

/** Chaque fichier publié : son chemin dans le site (`pdfjs/cmaps/78-H.bcmap`) et sa source sur le disque. */
export function fichiersPdf(racine = racinePdfjs()): { chemin: string; source: string }[] {
  const dePdfjs = DOSSIERS_PDF.flatMap((dossier) =>
    readdirSync(join(racine, dossier))
      .filter((nom) => statSync(join(racine, dossier, nom)).isFile())
      .sort()
      .map((nom) => ({ chemin: `pdfjs/${dossier}/${nom}`, source: join(racine, dossier, nom) })),
  )
  return [...dePdfjs, ...policesPdf().map(({ nom, source }) => ({ chemin: `pdfjs/polices/${nom}`, source }))]
}

/**
 * Le nom d'une ressource construite. Le travailleur de pdf.js est un `.mjs`, que nginx (notak.app) et d'autres serveurs de
 * fichiers envoient sans dire que c'est du JavaScript : le navigateur le refuse, et aucun PDF ne s'ouvre. Il sort en `.module-….js`.
 */
export const nomDeRessource = ({ names }: { names: readonly string[] }): string => (names.some((n) => n.endsWith('.mjs')) ? 'assets/[name].module-[hash].js' : 'assets/[name]-[hash][extname]')

/** Les types que le serveur de développement annonce ; le repli JS s'importe en module, il lui faut le sien. */
export const TYPES: Record<string, string> = { '.ttf': 'font/ttf', '.woff': 'font/woff', '.pfb': 'application/x-font-type1', '.wasm': 'application/wasm', '.js': 'text/javascript' }

/**
 * Le fichier à servir pour cette adresse (`/pdfjs/cmaps/78-H.bcmap?v=1`), ou `null` : hors de `/pdfjs/`, hors des
 * dossiers publiés, ou qui en sortirait (`..`).
 */
export function fichierDeLAdresse(adresse: string, racine = racinePdfjs()): string | null {
  const chemin = decodeURIComponent(adresse.split(/[?#]/)[0] ?? '')
  if (!chemin.startsWith(PREFIXE_PDF)) return null
  const [dossier, ...reste] = chemin.slice(PREFIXE_PDF.length).split('/')
  if (dossier === 'polices') return (reste.length === 1 && policesPdf().find((p) => p.nom === reste[0])?.source) || null
  if (!(DOSSIERS_PDF as readonly string[]).includes(dossier ?? '') || reste.length !== 1 || !reste[0]) return null
  const base = resolve(racine, dossier!)
  const fichier = resolve(base, reste[0])
  if (!fichier.startsWith(base + sep) || !existsSync(fichier) || !statSync(fichier).isFile()) return null
  return fichier
}

export function ressourcesPdf(racine = racinePdfjs()): Plugin {
  return {
    name: 'notak-ressources-pdf',
    config: () => ({ build: { rolldownOptions: { output: { assetFileNames: nomDeRessource } } } }),
    configureServer(serveur) {
      serveur.middlewares.use((req, res, suite) => {
        const fichier = req.url ? fichierDeLAdresse(req.url, racine) : null
        if (!fichier) return suite()
        const extension = fichier.slice(fichier.lastIndexOf('.'))
        res.setHeader('content-type', TYPES[extension] ?? 'application/octet-stream')
        res.end(readFileSync(fichier))
      })
    },
    generateBundle() {
      for (const { chemin, source } of fichiersPdf(racine)) this.emitFile({ type: 'asset', fileName: chemin, source: readFileSync(source) })
    },
  }
}
