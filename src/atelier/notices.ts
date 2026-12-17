import { normalizeText } from '../../shared/text'
import type { Entry } from './catalogue'
import catalogue from './notices.json'
import renaultDacia from './renault-dacia.json'

const formatDate = (date: string) => date.split('-').reverse().join('/')

type Notice = NonNullable<Entry['edition']> & {
  brand: string
  model: string
  pdf: string
  sourceId?: number
}
const rows: Notice[] = [...renaultDacia, ...catalogue]

// Le lecteur Citroën dépend de XSLT pour afficher le texte des chapitres.
export function interactiveGuide(brand: string, url: string | undefined, hasXslt: boolean) {
  return brand === 'Citroën' && !hasXslt ? undefined : url
}

export const editions: Entry[] = rows.map(({ brand, model, generation, phase, variant, sourceId, from, to, pdf, web: link }) => {
  const web = interactiveGuide(brand, link, typeof globalThis.XSLTProcessor === 'function')
  const name = [brand === 'DS' ? '' : brand, model, generation, phase && 'phase ' + phase, variant].filter(Boolean).join(' ')
  // Conserver les identifiants des favoris et sélections déjà enregistrés.
  const legacyClio = brand === 'Renault' && model === 'Clio' && generation === 'V' && phase === 2
  const key = legacyClio
    ? 'clio-5-' + from
    : sourceId
      ? brand.toLowerCase() + '-' + sourceId
      : normalizeText(name).replaceAll(' ', '-') + '-' + from
  const period = to ? formatDate(from) + ' au ' + formatDate(to) : 'depuis le ' + formatDate(from)
  return {
    id: 'notice-' + key,
    brand,
    model,
    title: 'Notice ' + name + ' · ' + period,
    detail: brand + ' · ' + (web ? 'PDF et guide interactif' : 'PDF constructeur') + ' · Vérifiez la génération',
    url: pdf,
    embedded: true,
    edition: { from, to, generation, phase, variant, web },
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
    .replace(/\b(c[1-5]|208|2008|308|3008|5008)(?=i{1,3}\b|iv\b|vi?\b)/g, '$1 ')
    .replace(
      /\b(clio|captur|duster|logan|sandero|megane|scenic|twingo|espace|trafic|master|kangoo|kadjar|laguna|koleos)(?=[1-8]\b|i{1,3}\b|iv\b|vi{0,3}\b)/g,
      '$1 ',
    )
    .replace(/\bair cross\b/g, 'aircross')
}

export function isElectricEdition(guide: Entry) {
  return guide.edition?.variant === 'E-Tech électrique' || guide.edition?.variant === 'Z.E.'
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
  // Un chiffre dans « Clio 5 » ou « Mégane 4 » ne désigne pas une R5 ou une R4.
  if (guide.brand === 'Renault' && /^[45]$/.test(expected)) {
    value = value.replace(/^(?:renault ?)?r? ?(?=[45]\b)/, '')
    return value.split(' ')[0] === expected
  }
  if (expected === 'spacetourer' && /\bc4\b/.test(value)) return false
  const parts = (' ' + value + ' ').split(' ' + expected + ' ')
  if (parts.length < 2) return false
  const suffix = parts[1].trim()
  if (/^c[34]$/.test(expected) && /\b(aircross|picasso|cactus|spacetourer|x)\b/.test(suffix)) return false
  // Le portail Renault nomme la seconde phase « Kadjar 2 ».
  if (expected === 'kadjar' && /^(2|ii)\b/.test(suffix)) return edition.phase === 2
  const phase = suffix.match(/\b(?:phase|ph) ?([1-4])\b/)?.[1]
  if (phase && edition.phase && Number(phase) !== edition.phase) return false
  if (expected === 'logan' && /\bmcv\b/.test(suffix) && edition.variant !== 'MCV') return false
  if (expected === 'megane' && /\b(cab|cabriolet|cc)\b/.test(suffix) && edition.variant !== 'Cabriolet') return false
  if (expected === 'kangoo' && /\bbe ?bop\b/.test(suffix) && edition.variant !== 'Be Bop') return false
  if (['kangoo', 'megane', 'scenic', 'twingo'].includes(expected)) {
    if (expected === 'kangoo' && /\bz ?e\b/.test(suffix) && edition.variant !== 'Z.E.') return false
    if (expected === 'kangoo' && /\be ?tech\b/.test(suffix) && edition.variant !== 'E-Tech électrique') return false
    const electric = isElectricEdition(guide)
    if (/\b(electric|electrique|ev|z ?e)\b/.test(suffix) && !electric) return false
    if (/\b(dci|tce|diesel|essence|hybride)\b/.test(suffix) && electric) return false
  }
  if (!edition.generation) return true
  const first = suffix.replace(/^stepway /, '').split(' ')[0]
  const generation = /^[1-8]$/.test(first) ? roman[Number(first)] : roman.includes(first) ? first : ''
  return !generation || generation === edition.generation.toLowerCase()
}
