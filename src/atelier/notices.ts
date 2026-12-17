import { normalizeText } from '../../shared/text'
import type { Entry } from './catalogue'
import catalogue from './notices.json'

// Périodes de première immatriculation publiées par Renault pour la Clio 5 phase 2.
// https://www.user-manual.renault.com/fr/edition-period/list/model/98
const clioEditions = [
  ['2023-06-02', '2025-03-16', 'Clio_5_ph2_-_1457-3_FRA.pdf'],
  ['2025-03-17', '2025-09-14', 'GUI_NU_REN_BJAPH2_1457_4_0_LHD-RHD_PRNT-fr-FR.pdf'],
  ['2025-09-15', '2026-03-16', 'GUI_NU_REN_BJAPH2_1457_5_0_LHD-RHD_PRNT-fr-FR.pdf'],
  ['2026-03-17', '', 'GUI_NU_REN_BJAPH2_1457_6_0_LHD-RHD_PRNT-fr-FR.pdf'],
]
const formatDate = (date: string) => date.split('-').reverse().join('/')

type Notice = { brand: string; model: string; generation?: string; from: string; to: string; pdf: string; web?: string }
const rows: Notice[] = [
  ...clioEditions.map(([from, to, file]) => ({
    brand: 'Renault',
    model: 'Clio',
    generation: 'V',
    from,
    to,
    pdf: 'https://www.user-manual.renault.com/sites/renault/files/' + file,
  })),
  ...catalogue,
]

// Le lecteur Citroën dépend de XSLT pour afficher le texte des chapitres.
export function interactiveGuide(brand: string, url: string | undefined, hasXslt: boolean) {
  return brand === 'Citroën' && !hasXslt ? undefined : url
}

export const editions: Entry[] = rows.map(({ brand, model, generation, from, to, pdf, web: link }) => {
  const web = interactiveGuide(brand, link, typeof globalThis.XSLTProcessor === 'function')
  const clio = brand === 'Renault'
  const name = clio ? 'Renault Clio 5 phase 2' : [brand === 'DS' ? '' : brand, model, generation].filter(Boolean).join(' ')
  const period = to ? formatDate(from) + ' au ' + formatDate(to) : 'depuis le ' + formatDate(from)
  return {
    id: clio ? 'notice-clio-5-' + from : 'notice-' + normalizeText(name).replaceAll(' ', '-') + '-' + from,
    brand,
    model,
    title: 'Notice ' + name + ' · ' + period,
    detail: brand + ' · ' + (web ? 'PDF et guide interactif' : 'PDF constructeur') + ' · Vérifiez la génération',
    url: pdf,
    embedded: true,
    edition: { from, to, generation, web },
  }
})

export const preferredKey = (vehicleId: string) => 'atelier:notice:' + vehicleId

export function noticeModels(brand: string) {
  return [...new Set(rows.filter((r) => r.brand === brand).map((r) => r.model))].sort((a, b) =>
    a.localeCompare(b, 'fr', { numeric: true }),
  )
}

const roman = ['', 'i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii']
function modelName(value: string) {
  // Protéger les cylindrées avant de chercher un numéro de génération.
  return normalizeText(value.replace(/(\d)[.,](\d)/g, '$1x$2'))
    .replace(/\be(?=208\b|2008\b|308\b|3008\b|c[34]\b)/g, '')
    .replace(/\bds(?=\d)/g, 'ds ')
    .replace(/\bc ([1-5])\b/g, 'c$1')
    .replace(/\b(c[345])(?=aircross|picasso|cactus|x\b)/g, '$1 ')
    .replace(/\b(c[1-5]|clio|208|2008|308|3008|5008)(?=i{1,3}\b|iv\b|vi?\b)/g, '$1 ')
    .replace(/\bair cross\b/g, 'aircross')
}

export function matchesEdition(guide: Entry, model: string, registration: string) {
  const edition = guide.edition
  if (!edition || !guide.model) return false
  if (/^\d{4}-\d{2}-\d{2}$/.test(registration) && (registration < edition.from || (edition.to && registration > edition.to)))
    return false
  if (!model.trim()) return true
  let value = modelName(model)
  if (guide.brand === 'DS' && /^[3479]\b/.test(value)) value = 'ds ' + value
  const expected = modelName(guide.model)
  if (expected === 'spacetourer' && /\bc4\b/.test(value)) return false
  const parts = (' ' + value + ' ').split(' ' + expected + ' ')
  if (parts.length < 2) return false
  const suffix = parts[1].trim()
  if (/^c[34]$/.test(expected) && /\b(aircross|picasso|cactus|spacetourer|x)\b/.test(suffix)) return false
  if (expected === 'clio' && /\b(?:phase|ph) ?1\b/.test(suffix)) return false
  if (!edition.generation) return true
  const first = suffix.split(' ')[0]
  const generation = /^[1-8]$/.test(first) ? roman[Number(first)] : roman.includes(first) ? first : ''
  return !generation || generation === edition.generation.toLowerCase()
}
