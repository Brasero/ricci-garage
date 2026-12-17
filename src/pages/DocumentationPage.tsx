import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { brands } from '../../shared/brands'
import type { Vehicle } from '../../shared/types'
import { codes, filterEntries, guides, guidesFor, obdDate, type Entry } from '../atelier/catalogue'
import { campaigns, feedKey, refresh, sources, type Campaign, type Snapshot } from '../atelier/recalls'
import { Icon } from '../components/Icon'
import { useToast } from '../components/Toast'
import { EmptyState, Field } from '../components/ui'
import { db } from '../db'

const sections = ['Guides', 'OBD', 'Rappels', 'Favoris'] as const
const favoriteKey = 'atelier:favoris'
const date = (iso: string) => iso.split('-').reverse().join('/')
const pageSize = 20

export default function DocumentationPage() {
  const { id } = useParams()
  const record = useLiveQuery(async () => ({ vehicle: id ? await db.vehicles.get(id) : undefined }), [id])
  if (!record) return <p role="status">Chargement…</p>
  if (id && (!record.vehicle || record.vehicle.deletedAt))
    return (
      <p className="empty">
        Véhicule introuvable. <Link to="/documentation">Toutes les marques</Link>
      </p>
    )
  return <Library key={id} vehicle={record.vehicle} />
}

function Library({ vehicle }: { vehicle?: Vehicle }) {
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

  const results = useMemo(() => {
    if (section === 'Guides') return filterEntries(guidesFor(make, model), query)
    if (section === 'OBD') return filterEntries(codes, query)
    if (section === 'Rappels') return filterEntries(alerts, query)
    return filterEntries(
      [...guides, ...codes, ...alerts].filter((e) => favorites.has(e.id)),
      query,
    )
  }, [section, query, make, model, alerts, favorites])

  function search(text: string) {
    setLimit(pageSize)
    setQuery(text)
  }

  const hasAlerts = feeds?.some(Boolean)
  const contextual = section === 'Guides' || section === 'Rappels'
  return (
    <div className="library">
      <Link to={vehicle ? '/vehicules/' + vehicle.id : '/'} className="link">
        <Icon name="arrow-left" size={16} /> {vehicle ? 'Fiche véhicule' : 'Accueil'}
      </Link>
      <h1>Documentation atelier</h1>
      {vehicle && (
        <div className="card">
          <span className="avatar av-1">
            <Icon name="car" />
          </span>
          <div className="card-main">
            <strong>
              {vehicle.marque} {vehicle.modele}
            </strong>
            <span className="muted">
              {[vehicle.plate, vehicle.motorisationDetail, vehicle.miseEnCirculation?.slice(0, 4)].filter(Boolean).join(' · ')}
            </span>
          </div>
          {vehicle.vin && (
            <button
              className="link"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(vehicle.vin)
                  toast('VIN copié')
                } catch {
                  toast('Copie indisponible. Consultez le VIN sur la fiche véhicule.')
                }
              }}
            >
              Copier le VIN
            </button>
          )}
        </div>
      )}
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
        <p>
          Choisissez la version exacte du véhicule sur le site de la source. Une notice de bord ne couvre pas toutes les
          réparations.
        </p>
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
                <EntryBody entry={entry} />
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

function EntryBody({ entry }: { entry: Entry | Campaign }) {
  if ('ref' in entry) {
    const alert = entry
    return (
      <>
        <span className="eyebrow">
          {date(alert.date)}
          {alert.suggested && ' · Nom du modèle repéré'}
        </span>
        <strong>{alert.title}</strong>
        <span>{alert.detail}</span>
        <div className="library-sources">
          {[alert, alert.also].map(
            (a) =>
              a && (
                <a className="link" key={a.source} href={a.url} target="_blank" rel="noreferrer">
                  {a.source} <Icon name="external" size={14} />
                </a>
              ),
          )}
        </div>
      </>
    )
  }
  return (
    <>
      {entry.url ? (
        <a className="link" href={entry.url} target="_blank" rel="noreferrer">
          {entry.title} <Icon name="external" size={16} />
        </a>
      ) : (
        <strong>{entry.title}</strong>
      )}
      <span>{entry.detail}</span>
    </>
  )
}
