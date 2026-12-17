import { normalizeText, tokenize } from '../../shared/text'
import { db } from '../db'
import { makeKey, type Entry } from './catalogue'

export const sources = ['Safety Gate', 'RappelConso'] as const
export type Source = (typeof sources)[number]
type Alert = Entry & {
  date: string
  ref: string
  brand: string
  model: string
  source: Source
  url: string
  fields?: [string, string][]
}
export type Snapshot = { updated: number; rows: Alert[] }

const feeds = {
  'Safety Gate': {
    url: 'https://public.opendatasoft.com/api/explore/v2.1/catalog/datasets/healthref-europe-rapex-fr/exports/json',
    where: "product_category='Véhicules à moteur'",
    select:
      'alert_number,alert_date,product_brand,product_name,product_production_date,alert_type,rapex_url,technical_defect,measures_country,risk_legal_provision,product_recall_code,product_model_type,product_description,alert_description',
    link: /^https:\/\/ec\.europa\.eu\/safety-gate-alerts\/screen\/webReport\/alertDetail\/\d+$/,
  },
  RappelConso: {
    url: 'https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/rappelconso-v2-gtin-espaces/exports/json',
    where: "sous_categorie_produit='automobiles, motos, scooters'",
    select:
      'numero_fiche,date_publication,marque_produit,modeles_ou_references,risques_encourus,lien_vers_la_fiche_rappel,motif_rappel,conduites_a_tenir_par_le_consommateur,description_complementaire_risque,informations_complementaires_publiques',
    link: /^https:\/\/rappel\.conso\.gouv\.fr\/fiche-rappel\/\d+\/(rapex|interne)$/i,
  },
}

const clean = (x: unknown) => (typeof x === 'string' ? x.trim() : '')

export function parseFeed(source: Source, data: unknown): Alert[] {
  if (!Array.isArray(data)) throw new Error('Format inattendu')
  const eu = source === 'Safety Gate'
  const alerts: Alert[] = []
  for (const r of data) {
    if (!r || typeof r !== 'object') continue
    const ref = clean(eu ? r.alert_number : r.numero_fiche).toUpperCase()
    const date = clean(eu ? r.alert_date : r.date_publication).slice(0, 10)
    const url = clean(eu ? r.rapex_url : r.lien_vers_la_fiche_rappel)
    if (!ref || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !feeds[source].link.test(url)) continue
    const brand = clean(eu ? r.product_brand : r.marque_produit)
    const model = clean(eu ? r.product_name : r.modeles_ou_references)
    const period = eu && clean(r.product_production_date)
    const risk = eu && Array.isArray(r.alert_type) ? r.alert_type.map(clean).join(', ') : clean(r.risques_encourus)
    const fields: [string, unknown][] = eu
      ? [
          ['Code de campagne', r.product_recall_code],
          ['Type / homologation', r.product_model_type],
          ['Description', r.product_description],
          ['Défaut technique', r.technical_defect],
          ['Alerte', r.alert_description],
          ['Risque et conformité', r.risk_legal_provision],
          ['Mesures', r.measures_country],
        ]
      : [
          ['Motif du rappel', r.motif_rappel],
          ['Risque', r.description_complementaire_risque],
          ['Conduite à tenir', r.conduites_a_tenir_par_le_consommateur],
          ['Précisions', r.informations_complementaires_publiques],
        ]
    const details: [string, string][] = []
    for (const [label, raw] of fields) {
      const value = Array.isArray(raw) ? raw.map(clean).filter(Boolean).join('\n') : clean(raw)
      if (value) details.push([label, value.replaceAll('|', '\n')])
    }
    alerts.push({
      fields: details,
      id: 'alert-' + ref,
      ref,
      date,
      brand,
      model,
      url,
      source,
      title: [brand, model].filter(Boolean).join(' · ') || ref,
      detail: [risk, period && 'Production ' + period, ref].filter(Boolean).join(' · '),
    })
  }
  return alerts
}

type Merged = Alert & { also?: Alert }
export type Campaign = Merged & { suggested: boolean }

// Une référence RAPEX existe parfois dans les deux exports, avec des dates de publication différentes.
export function campaigns(eu: Alert[], fr: Alert[], brand: string, model: string) {
  const merged = new Map<string, Merged>()
  for (const row of fr) merged.set(row.ref, row)
  for (const row of eu) merged.set(row.ref, { ...row, also: merged.get(row.ref) })
  const make = makeKey(brand)
  const names = make === 'volkswagen' ? ['vw', make] : make === 'mercedes benz' ? ['mercedes'] : [make]
  const modelWord = tokenize(model)[0]
  return [...merged.values()]
    .filter((row) => {
      const makes = ' ' + normalizeText(row.brand + ' ' + (row.also?.brand ?? '')) + ' '
      return !make || names.some((name) => makes.includes(' ' + name + ' '))
    })
    .map((row) => ({
      ...row,
      suggested: !!modelWord && tokenize(row.model + ' ' + (row.also?.model ?? '')).includes(modelWord),
    }))
    .sort((a, b) => Number(b.suggested) - Number(a.suggested) || b.date.localeCompare(a.date))
}

export const feedKey = (source: Source) => 'atelier:v1:' + source
const pending = new Map<Source, Promise<void>>()

async function loadFeed(source: Source, force: boolean) {
  const key = feedKey(source)
  const previous = (await db.meta.get(key))?.value as Snapshot | undefined
  if (!force && previous?.rows[0]?.fields && Date.now() - previous.updated < 86_400_000) return
  const { url, where, select } = feeds[source]
  // Même requête publique pour tous les véhicules, même sans véhicule sélectionné.
  const res = await fetch(url + '?' + new URLSearchParams({ where, select }), {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(30000),
  })
  if (!res.ok) throw new Error(source + ' indisponible')
  const rows = parseFeed(source, await res.json())
  if (!rows.length || (previous && rows.length < previous.rows.length / 2)) throw new Error('Export incomplet')
  await db.meta.put({ key, value: { updated: Date.now(), rows } satisfies Snapshot })
}

export function refresh(source: Source, force: boolean) {
  const current = pending.get(source)
  if (current) return current
  const task = loadFeed(source, force).finally(() => pending.delete(source))
  pending.set(source, task)
  return task
}
