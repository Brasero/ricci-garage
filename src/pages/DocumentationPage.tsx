import { Manuals } from '../atelier/Manuals'
import { ResourceReader } from '../atelier/ResourceReader'
import {
  lastVehicleKey,
  profileKey,
  vehicleContext,
  MissingDetails,
  VehicleDetails,
  type Profile,
} from '../atelier/VehicleContext'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { brands } from '../../shared/brands'
import type { Vehicle } from '../../shared/types'
import { codes, filterEntries, guides, guidesFor, obdDate, type Entry } from '../atelier/catalogue'
import { campaigns, feedKey, refresh, sources, type Campaign, type Snapshot } from '../atelier/recalls'
import { Icon } from '../components/Icon'
import { useToast } from '../components/Toast'
import { EmptyState, Field, VehiclePicker } from '../components/ui'
import { db } from '../db'

const sections = ['Guides', 'OBD', 'Rappels', 'Favoris'] as const
const favoriteKey = 'atelier:favoris'
const date = (iso: string) => iso.split('-').reverse().join('/')
const pageSize = 20

export default function DocumentationPage({ vehicleId }: { vehicleId?: string }) {
  const { id: routeId } = useParams()
  const fixedId = vehicleId || routeId
  const toast = useToast()
  // Un changement de véhicule dans un autre onglet ne doit pas déplacer une lecture en cours.
  const [selected, setSelected] = useState<string>()
  useEffect(() => {
    if (fixedId) return
    let cancelled = false
    db.meta
      .get(lastVehicleKey)
      .then((row) => {
        if (!cancelled) setSelected(typeof row?.value === 'string' ? row.value : '')
      })
      .catch(() => {
        if (!cancelled) setSelected('')
      })
    return () => {
      cancelled = true
    }
  }, [fixedId])
  const id = fixedId || selected
  const record = useLiveQuery(async () => {
    const original = id ? await db.vehicles.get(id) : undefined
    if (!original || original.deletedAt) return {}
    const profile = (await db.meta.get(profileKey(original.id)))?.value as Profile | undefined
    return { original, vehicle: vehicleContext(original, profile) }
  }, [id])
  async function remember(id: string) {
    try {
      await db.meta.put({ key: lastVehicleKey, value: id })
    } catch {
      toast('Impossible de mémoriser le véhicule sur cet appareil.')
    }
  }
  useEffect(() => {
    if (fixedId && record?.vehicle?.id === fixedId) void remember(fixedId)
  }, [fixedId, record?.vehicle?.id])
  if (id === undefined || !record || (record.vehicle && record.vehicle.id !== id)) return <p role="status">Chargement…</p>
  if (fixedId && !record.vehicle) return <p className="empty">Véhicule introuvable.</p>
  return (
    <Library
      key={record.vehicle?.id}
      vehicle={record.vehicle}
      original={record.original}
      embedded={!!vehicleId}
      choose={
        fixedId
          ? undefined
          : (next) => {
              setSelected(next)
              void remember(next)
            }
      }
    />
  )
}

function Library({
  vehicle,
  original,
  embedded,
  choose,
}: {
  vehicle?: Vehicle
  original?: Vehicle
  embedded: boolean
  choose?: (id: string) => void
}) {
  const [reading, setReading] = useState<Entry | Campaign>()
  const toast = useToast()
  const [section, setSection] = useState<(typeof sections)[number]>('Guides')
  const [brand, setBrand] = useState('')
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(pageSize)
  const [online, setOnline] = useState(navigator.onLine)
  const make = vehicle?.marque ?? brand
  const model = vehicle?.modele ?? ''
  const favorites = useLiveQuery(
    async () => new Set((await db.meta.get(favoriteKey))?.value as string[] | undefined),
    [],
    new Set<string>(),
  )
  const feeds = useLiveQuery(async () => {
    const data = await db.meta.bulkGet(sources.map(feedKey))
    return data.map((item) => item?.value as Snapshot | undefined)
  }, [])
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState<string[]>([])

  useEffect(() => {
    const change = () => setOnline(navigator.onLine)
    window.addEventListener('online', change)
    window.addEventListener('offline', change)
    return () => {
      window.removeEventListener('online', change)
      window.removeEventListener('offline', change)
    }
  }, [])

  async function update(force: boolean) {
    setLoading(true)
    const result = await Promise.allSettled(sources.map((s) => refresh(s, force)))
    setFailed(sources.filter((_, i) => result[i].status === 'rejected'))
    setLoading(false)
  }
  useEffect(() => {
    if (section === 'Rappels' && online) void update(false)
  }, [section, online])

  async function toggle(id: string) {
    try {
      await db.transaction('rw', db.meta, async () => {
        const ids = new Set((await db.meta.get(favoriteKey))?.value as string[] | undefined)
        if (!ids.delete(id)) ids.add(id)
        await db.meta.put({ key: favoriteKey, value: [...ids] })
      })
    } catch {
      toast('Impossible d’enregistrer les favoris sur cet appareil.')
    }
  }

  const alerts = useMemo(
    () =>
      section === 'Rappels' || section === 'Favoris'
        ? campaigns(
            feeds?.[0]?.rows ?? [],
            feeds?.[1]?.rows ?? [],
            section === 'Favoris' ? '' : make,
            section === 'Favoris' ? '' : model,
          )
        : [],
    [feeds, make, model, section],
  )

  const results = useMemo<(Entry | Campaign)[]>(() => {
    if (section === 'Guides') return filterEntries(guidesFor(make, model, vehicle?.miseEnCirculation), query)
    if (section === 'OBD') return filterEntries(codes, query)
    if (section === 'Rappels') return filterEntries(alerts, query)
    return filterEntries(
      [...guides, ...codes, ...alerts].filter((e) => favorites.has(e.id)),
      query,
    )
  }, [section, query, make, model, vehicle?.miseEnCirculation, alerts, favorites])

  function search(text: string) {
    setLimit(pageSize)
    setQuery(text)
  }

  const hasAlerts = feeds?.some(Boolean)
  const contextual = section === 'Guides' || section === 'Rappels'
  return (
    <div className="library">
      {!embedded && (
        <>
          <Link to={!choose && vehicle ? '/vehicules/' + vehicle.id : '/'} className="link">
            <Icon name="arrow-left" size={16} /> {!choose && vehicle ? 'Fiche véhicule' : 'Accueil'}
          </Link>
          <h1>Documentation atelier</h1>
        </>
      )}
      {vehicle && original ? (
        <>
          <VehicleDetails vehicle={vehicle} change={choose ? () => choose('') : undefined} />
          <MissingDetails original={original} vehicle={vehicle} />
        </>
      ) : (
        choose && <VehiclePicker label="Véhicule du garage" value="" onChange={choose} />
      )}
      {reading && <ResourceReader entry={reading} vehicle={vehicle} close={() => setReading(undefined)} online={online} />}
      <div className="segmented tabs" role="group" aria-label="Rubriques">
        {sections.map((s) => (
          <button
            key={s}
            aria-pressed={section === s}
            className={section === s ? 'on' : ''}
            onClick={() => {
              setSection(s)
              search('')
            }}
          >
            {s}
          </button>
        ))}
      </div>
      {!vehicle && contextual && (
        <Field label="Marque">
          <select
            value={brand}
            onChange={(e) => {
              setBrand(e.target.value)
              search('')
            }}
          >
            <option value="">Toutes les marques</option>
            {brands.map((b) => (
              <option key={b}>{b}</option>
            ))}
          </select>
        </Field>
      )}
      <div className="search-wrap">
        <Icon name="search" />
        <input
          type="search"
          className="search"
          value={query}
          aria-label={'Rechercher dans ' + section}
          placeholder={
            section === 'OBD'
              ? 'P0420, débitmètre, sensor…'
              : section === 'Rappels'
                ? 'Modèle, risque, référence…'
                : 'Rechercher dans les ' + section.toLowerCase() + '…'
          }
          onChange={(e) => search(e.target.value)}
        />
      </div>
      {!online && <p className="warning">Hors connexion. Les liens externes nécessitent Internet.</p>}
      {section === 'Guides' && (
        <>
          {vehicle && <Manuals vehicleId={vehicle.id} query={query} />}
          <p>
            Vérifiez la génération et le moteur avant d’utiliser un guide. La date de mise en circulation ne garantit pas le
            millésime.
          </p>
        </>
      )}
      {section === 'OBD' && (
        <p>
          Codes génériques{' '}
          <a href="https://github.com/foerbsnavi/obdex" target="_blank" rel="noreferrer">
            OBDex
          </a>{' '}
          du {date(obdDate)} · CC0. Libellés anglais, traductions françaises partielles. Confirmez le diagnostic avec la méthode
          constructeur.
        </p>
      )}
      {section === 'Favoris' && <p>Toutes les marques · Favoris enregistrés sur cet appareil.</p>}
      {section === 'Rappels' && (
        <>
          <p className="warning">
            Alertes indicatives{make && ' pour la marque ' + make}. Vérifiez la campagne auprès du constructeur avec le VIN, même
            en l’absence de résultat.
          </p>
          <div className="library-feeds">
            <div>
              {sources.map((s, i) => {
                const feed = feeds?.[i]
                return (
                  <div key={s}>
                    {s} · {feed ? 'relevé du ' + new Date(feed.updated).toLocaleDateString('fr-FR') : 'aucun relevé'}
                  </div>
                )
              })}
            </div>
            <button className="btn soft" disabled={loading || !online} onClick={() => void update(true)}>
              <Icon name="refresh" size={16} />
              {loading ? 'Actualisation…' : 'Actualiser'}
            </button>
          </div>
          {failed.length > 0 && (
            <p role="alert">
              Échec de la mise à jour pour {failed.join(' et ')}. Les derniers relevés disponibles sont conservés.
            </p>
          )}
        </>
      )}
      {section === 'Rappels' && !hasAlerts ? (
        <p role="status">
          {loading
            ? 'Chargement des alertes…'
            : online
              ? 'Aucun relevé disponible. Réessayez avec « Actualiser ».'
              : 'Connectez-vous à Internet pour récupérer les alertes.'}
        </p>
      ) : (
        <>
          <div className="section-head">
            <h2 aria-live="polite">
              {results.length.toLocaleString('fr-FR')} résultat{results.length === 1 ? '' : 's'}
            </h2>
          </div>
          {results.slice(0, limit).map((entry) => (
            <article key={entry.id} className="card">
              <div className="card-main">
                {'ref' in entry && (
                  <span className="eyebrow">
                    {date(entry.date)}
                    {entry.suggested && ' · Nom du modèle repéré'}
                  </span>
                )}
                {entry.url ? (
                  <button className="link" onClick={() => setReading(entry)}>
                    {entry.title}
                  </button>
                ) : (
                  <strong>{entry.title}</strong>
                )}
                <span>{entry.detail}</span>
                {entry.url && (
                  <span className="resource-kind">
                    {'ref' in entry
                      ? [entry.source, entry.also?.source].filter(Boolean).join(' + ')
                      : entry.embedded && (!entry.edition || navigator.pdfViewerEnabled)
                        ? 'Lecture intégrée · Internet'
                        : 'Site externe'}
                  </span>
                )}
              </div>
              <button
                type="button"
                className="btn icon-only favorite"
                aria-pressed={favorites.has(entry.id)}
                aria-label={'Favori · ' + entry.title}
                onClick={() => void toggle(entry.id)}
              >
                <Icon name="star" />
              </button>
            </article>
          ))}
          {!results.length && (
            <EmptyState icon={section === 'Favoris' ? 'star' : 'search'}>
              {section === 'Favoris' && !query
                ? 'Utilisez l’étoile pour retrouver un guide, un code ou une alerte ici.'
                : section === 'Guides'
                  ? 'Aucun guide du catalogue dans cette sélection.'
                  : 'Aucun résultat dans cette sélection.'}
            </EmptyState>
          )}
          {limit < results.length && (
            <button className="btn soft big" onClick={() => setLimit(limit + pageSize)}>
              Afficher la suite
            </button>
          )}
        </>
      )}
    </div>
  )
}
