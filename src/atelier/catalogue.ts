import { brands } from '../../shared/brands'
import { normalizeText, tokenize } from '../../shared/text'
import { summaries } from './obdFrench'
import raw from './obdex.tsv?raw'

const aliases: Record<string, string> = { vw: 'volkswagen', mercedes: 'mercedes benz', 'ds automobiles': 'ds' }
export function makeKey(name: string) {
  const key = normalizeText(name)
  return Object.hasOwn(aliases, key) ? aliases[key] : key
}

export type Entry = {
  id: string
  title: string
  detail: string
  brand?: string
  model?: string
  url?: string
  embedded?: boolean
  edition?: { from: string; to: string }
}

const notices: Record<string, string> = {
  Audi: 'https://ownersmanual.audi.com/home/',
  Citroën: 'https://service.citroen.com/ACddb/index.html',
  Dacia: 'https://www.user-manual.dacia.com/fr/',
  DS: 'https://service.dsautomobiles.com/DSddb/index.html',
  Ford: 'https://www.ford.fr/support/manuels-proprietaire',
  'Mercedes-Benz': 'https://www.mercedes-benz.fr/passengercars/services/manuals.html',
  Opel: 'https://www.opel.fr/owners/manuals.html',
  Peugeot: 'https://public.servicebox.peugeot.com/APddb/index.html',
  Renault: 'https://www.user-manual.renault.com/fr/',
  Seat: 'https://www.seat.fr/proprietaire/my-seat/manuels/',
  Skoda: 'https://www.skoda.fr/apps/manuals/',
  Volkswagen: 'https://www.volkswagen.fr/fr/entretenir-ma-volkswagen/carnet_bord_digital.html',
  Volvo: 'https://www.volvocars.com/fr/support/',
}

const modelGuides = [
  ['Audi', 'A3', 'audi/a3'],
  ['BMW', 'Série 3', 'bmw/3-series'],
  ['Citroën', 'C3', 'citroen/c3'],
  ['Dacia', 'Duster', 'dacia/duster'],
  ['Ford', 'Fiesta', 'ford/fiesta'],
  ['Mercedes-Benz', 'Classe C', 'mercedes-benz/c-class'],
  ['Opel', 'Corsa', 'opel/corsa'],
  ['Peugeot', '208', 'peugeot/208'],
  ['Peugeot', '308', 'peugeot/308'],
  ['Renault', 'Mégane', 'renault/megane'],
  ['Toyota', 'Yaris', 'toyota/yaris'],
  ['Volkswagen', 'Golf', 'vw/golf'],
]

// Périodes de première immatriculation publiées par Renault pour la Clio 5 phase 2.
// https://www.user-manual.renault.com/fr/edition-period/list/model/98
const clioEditions = [
  ['2023-06-02', '2025-03-16', 'Clio_5_ph2_-_1457-3_FRA.pdf'],
  ['2025-03-17', '2025-09-14', 'GUI_NU_REN_BJAPH2_1457_4_0_LHD-RHD_PRNT-fr-FR.pdf'],
  ['2025-09-15', '2026-03-16', 'GUI_NU_REN_BJAPH2_1457_5_0_LHD-RHD_PRNT-fr-FR.pdf'],
  ['2026-03-17', '', 'GUI_NU_REN_BJAPH2_1457_6_0_LHD-RHD_PRNT-fr-FR.pdf'],
]
const formatDate = (date: string) => date.split('-').reverse().join('/')

export const guides: Entry[] = [
  ...clioEditions.map(([from, to, file]) => ({
    id: 'notice-clio-5-' + from,
    brand: 'Renault',
    model: 'Clio',
    title:
      'Notice Renault Clio 5 phase 2 · ' + (to ? formatDate(from) + ' au ' + formatDate(to) : 'depuis le ' + formatDate(from)),
    detail: 'Renault · PDF constructeur · Vérifiez la génération',
    url: 'https://www.user-manual.renault.com/sites/renault/files/' + file,
    embedded: true,
    edition: { from, to },
  })),
  ...Object.entries(notices).map(([brand, url]) => ({
    id: 'notice-' + makeKey(brand),
    title: 'Manuel du véhicule · ' + brand,
    detail: 'Constructeur · Sélection par modèle ou VIN',
    brand,
    embedded: brand === 'Audi',
    url,
  })),
  ...[
    ['3', '2017–2023'],
    ['Y', '2020–2024'],
  ].map(([model, years]) => ({
    id: 'tesla-' + model,
    brand: 'Tesla',
    model: 'Model ' + model,
    title: 'Manuel d’atelier Model ' + model + ' · ' + years,
    detail: 'Tesla · Français (Canada) · Vérifiez le millésime et la version',
    embedded: true,
    url: 'https://service.tesla.com/docs/Model' + model + '/ServiceManual/fr-ca/index.html',
  })),
  {
    id: 'tesla',
    embedded: true,
    brand: 'Tesla',
    title: 'Manuels d’atelier Tesla',
    detail: 'Constructeur · Entretien, réparation et schémas électriques',
    url: 'https://service.tesla.com/fr-FR/',
  },
  {
    id: 'ford-entretien',
    brand: 'Ford',
    title: 'Intervalles d’entretien Ford',
    detail: 'Constructeur · Révision et vidange',
    url: 'https://www.ford.fr/conducteur/entretien-et-maintenance/entretien/intervalles-dentretien',
  },
  {
    id: 'renault-rappels',
    brand: 'Renault',
    title: 'Campagnes de rappel Renault',
    detail: 'Constructeur · Vérification par VIN',
    url: 'https://www.renault.fr/rappel-renault.html',
  },
  {
    id: 'peugeot-rappels',
    brand: 'Peugeot',
    title: 'Campagnes de rappel Peugeot',
    detail: 'Constructeur · Vérification par VIN',
    url: 'https://www.peugeot.fr/tools/campagnes-de-rappel.html',
  },
  {
    id: 'clio',
    brand: 'Renault',
    model: 'Clio',
    title: 'Entretien de la Renault Clio',
    detail: 'AUTODOC · Tutoriels par génération',
    url: 'https://club.auto-doc.fr/manuals/entretien/renault/clio',
  },
  ...modelGuides.map(([brand, model, path]) => ({
    id: 'model-' + path,
    brand,
    model,
    title: brand + ' ' + model,
    detail: 'AUTODOC · Tutoriels de réparation par génération',
    url: 'https://club.auto-doc.fr/manuals/' + path,
  })),
  ...brands
    .filter((b) => !['Tesla', 'DS'].includes(b))
    .map((brand) => ({
      brand,
      id: 'tuto-' + makeKey(brand),
      title: 'Guides de réparation · ' + brand,
      detail: 'AUTODOC · Tutoriels et vidéos par modèle',
      url: 'https://club.auto-doc.fr/manuals/' + (brand === 'Volkswagen' ? 'vw' : makeKey(brand).replaceAll(' ', '-')),
    })),
  {
    id: 'hella',
    title: 'Diagnostic et pannes connues',
    detail: 'Équipementier · HELLA Tech World · Électricité et dépannage',
    url: 'https://www.hella.com/techworld/fr/',
  },
  {
    id: 'zf',
    title: 'Huiles de boîte et lubrifiants',
    detail: 'Équipementier · ZF · Transmission',
    url: 'https://aftermarket.zf.com/fr/portail-aftermarket/notre-catalogue/lubrifiants/',
  },
  {
    id: 'autodoc',
    title: 'Tutoriels multimarques',
    detail: 'AUTODOC · Entretien et réparation',
    url: 'https://club.auto-doc.fr/manuals',
  },
]

const fr: Record<string, string> = {
  P0100: 'Circuit du débitmètre d’air A',
  P0101: 'Débitmètre d’air A, plage ou performance du circuit',
  P0128: 'Température du liquide de refroidissement inférieure au seuil du thermostat',
  P0135: 'Circuit de chauffage de la sonde lambda, banc 1, sonde 1',
  P0171: 'Mélange trop pauvre, banc 1',
  P0172: 'Mélange trop riche, banc 1',
  P0299: 'Pression de suralimentation insuffisante, turbo ou compresseur A',
  P0300: 'Ratés de combustion aléatoires ou sur plusieurs cylindres',
  P0335: 'Circuit du capteur de position du vilebrequin A',
  P0340: 'Circuit du capteur de position d’arbre à cames A, banc 1 ou capteur unique',
  P0380: 'Circuit A de préchauffage',
  P0401: 'Débit EGR A insuffisant',
  P0402: 'Débit EGR A excessif',
  P0420: 'Efficacité du catalyseur sous le seuil, banc 1',
  P0430: 'Efficacité du catalyseur sous le seuil, banc 2',
  P0455: 'Fuite importante du système de récupération des vapeurs de carburant',
  P0456: 'Très petite fuite du système de récupération des vapeurs de carburant',
  P2002: 'Efficacité du filtre à particules diesel (FAP) sous le seuil, banc 1',
  P2463: 'Restriction du filtre à particules diesel (FAP) par accumulation de suie, banc 1',
  U0100: 'Perte de communication avec le calculateur moteur ou groupe motopropulseur A',
}

const [version, ...rows] = raw.trim().split('\n')
export const obdDate = version
export const codes: Entry[] = rows.map((row) => {
  const [id, label] = row.split('\t')
  const cylinder = /^Cylinder (\d+) Misfire Detected$/i.exec(label)
  const translation = fr[id] ?? (cylinder && 'Ratés de combustion détectés sur le cylindre ' + cylinder[1])
  return { id, title: id + ' · ' + (translation || label), detail: translation ? label : 'Libellé anglais · OBDex' }
})

export function filterEntries<T extends Entry>(entries: T[], query: string) {
  const words = tokenize(query.replace(/^\s*([pbcu])[- ]+(?=\d)/i, '$1'))
  if (entries === codes && words.length === 1 && /^[pbcu][0-3][0-9a-f]{3}$/.test(words[0]))
    return entries.filter((e) => e.id === words[0].toUpperCase())
  return words.length
    ? entries.filter((e) => {
        const summary = summaries[e.id]
        const index = normalizeText([e.title, e.detail, summary?.symptoms, summary?.causes].join(' '))
        return words.every((w) => index.includes(w))
      })
    : entries
}

export function guidesFor(brand: string, model: string, registration = '') {
  // Marque et modèle servent à classer les ressources, sans déduire une version du seul millésime.
  const dated = /^\d{4}-\d{2}-\d{2}$/.test(registration)
  const rank = (g: Entry) => (model && g.model ? 4 : 0) + (brand && g.brand ? 2 : 0) + Number(!!g.embedded && !!model)
  return guides
    .filter(
      (g) =>
        (!g.edition || !dated || (registration >= g.edition.from && (!g.edition.to || registration <= g.edition.to))) &&
        (!g.edition || !/\bclio\s*(?:i{1,3}|iv|vi|[1-46](?![.,]\d))\b/i.test(model)) &&
        (!brand || !g.brand || makeKey(g.brand) === makeKey(brand)) &&
        (!model ||
          !g.model ||
          (' ' + normalizeText(model).replace(/^modele /, 'model ') + ' ').includes(' ' + normalizeText(g.model) + ' ')),
    )
    .sort((a, b) => rank(b) - rank(a))
}
